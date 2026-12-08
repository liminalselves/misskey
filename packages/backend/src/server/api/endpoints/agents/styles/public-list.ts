/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { In, type SelectQueryBuilder } from 'typeorm';
import * as Redis from 'ioredis';
import type { AgentDialogueStylesRepository, AgentMessagesRepository, AgentPlazaReviewsRepository, AgentSessionsRepository, UsersRepository } from '@/models/_.js';
import type { MiAgentDialogueStyle } from '@/models/AgentDialogueStyle.js';
import type { MiLocalUser } from '@/models/User.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { QueryService } from '@/core/QueryService.js';
import { AgentService } from '@/core/AgentService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { agentPreviewText } from '@/core/agent-preview-text.js';
import { weightedRandomSample } from '@/core/agent-plaza-sampling.js';
import {
	batchPlazaRatingsByStyleIds,
	batchCommunitySessionCountByStyleIds,
	batchCommunityAssistantReplyCountByStyleIds,
	cachedPlazaQuery,
} from '@/core/agent-plaza-display-stats.js';

const PLAZA_CACHE_TTL_SEC = 30;

type RawStylePlazaRow = {
	id: string;
	userId: string;
	name: string;
	summary: string | null;
	bodyHead: string;
	promptOpenSourced: boolean;
	publishedVersion: number | null;
	createdAt: Date | string;
	updatedAt: Date | string;
	conv_count?: string | number;
	rating_avg?: string | number | null;
	rating_cnt?: string | number;
};

type CachedPublicStyleItem = {
	id: string;
	userId: string;
	name: string;
	summary: string | null;
	bodyPreview: string;
	createdAt: string;
	updatedAt: string;
	publishedVersion: number | null;
	rating: { average: number | null; count: number };
	conversationCount: number;
	aiReplyCount: number;
};

function selectStyleDisplayColumns(q: SelectQueryBuilder<MiAgentDialogueStyle>): SelectQueryBuilder<MiAgentDialogueStyle> {
	return q
		.select('s.id', 'id')
		.addSelect('s.userId', 'userId')
		.addSelect(`COALESCE(s."publishedSnapshot"->>'name', s.name)`, 'name')
		.addSelect(`COALESCE(s."publishedSnapshot"->>'summary', s.summary)`, 'summary')
		.addSelect(`CASE WHEN s."promptOpenSourced" = true THEN LEFT(COALESCE(s."publishedSnapshot"->>'body', s.body), 2000) ELSE '' END`, 'bodyHead')
		.addSelect('s.promptOpenSourced', 'promptOpenSourced')
		.addSelect('s.publishedVersion', 'publishedVersion')
		.addSelect('s.createdAt', 'createdAt')
		.addSelect('s.updatedAt', 'updatedAt');
}

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
	limit: { duration: ms('1hour'), max: 120 },
	res: {
		type: 'array',
		optional: false, nullable: false,
		items: {
			type: 'object',
			optional: false, nullable: false,
			properties: {
				id: { type: 'string', format: 'misskey:id' },
				userId: { type: 'string', format: 'misskey:id' },
				name: { type: 'string' },
				summary: { type: 'string', nullable: true },
				bodyPreview: { type: 'string' },
				createdAt: { type: 'string', format: 'date-time' },
				updatedAt: { type: 'string', format: 'date-time' },
				publishedVersion: { type: 'integer', nullable: true },
				user: { type: 'object', ref: 'UserLite' },
				rating: {
					type: 'object',
					optional: false, nullable: false,
					properties: {
						average: { type: 'number', nullable: true },
						count: { type: 'number' },
					},
					required: ['average', 'count'],
				},
				conversationCount: { type: 'integer' },
				aiReplyCount: { type: 'integer' },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
		sinceId: { type: 'string', format: 'misskey:id', nullable: true },
		untilId: { type: 'string', format: 'misskey:id', nullable: true },
		offset: { type: 'integer', minimum: 0, default: 0 },
		sort: { type: 'string', enum: ['recommended', 'heat', 'rating', 'latest'], default: 'recommended' },
		excludeIds: { type: 'array', items: { type: 'string', format: 'misskey:id' }, default: [] },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	private readonly inflight = new Map<string, Promise<unknown>>();

	constructor(
		@Inject(DI.agentDialogueStylesRepository)
		private agentDialogueStylesRepository: AgentDialogueStylesRepository,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.agentPlazaReviewsRepository)
		private agentPlazaReviewsRepository: AgentPlazaReviewsRepository,

		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		private queryService: QueryService,
		private agentService: AgentService,
		private userEntityService: UserEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const limit = ps.limit ?? 30;
			const sort = ps.sort ?? 'recommended';
			const offset = ps.offset ?? 0;

			if (sort === 'recommended') {
				const candidates = await cachedPlazaQuery(
					this.redisClient,
					this.inflight,
					'agentPlaza:styles:v1:recommended:candidates',
					PLAZA_CACHE_TTL_SEC,
					async () => {
						const scoreExpr = [
							`((COALESCE(rt.avg, 0) * COALESCE(rt.cnt, 0) + 3.5 * 5) / (COALESCE(rt.cnt, 0) + 5)) * 10`,
							`LN(1 + COALESCE(ct.cnt, 0)) * 2`,
							`(1 / (1 + (EXTRACT(EPOCH FROM (NOW() - s.updatedAt)) / 86400))) * 1`,
						].join(' + ');
						const raw = await this.buildScoredQuery()
							.select('s.id', 'id')
							.addSelect(`(${scoreExpr})`, 'recommended_score')
							.orderBy('recommended_score', 'DESC')
							.addOrderBy('s.id', 'DESC')
							.offset(0)
							.limit(1200)
							.getRawMany<{ id: string; recommended_score: string | number }>();
						return raw.map(r => ({
							id: r.id,
							score: typeof r.recommended_score === 'string' ? Number(r.recommended_score) : (r.recommended_score ?? 0),
						}));
					},
				);

				const exclude = new Set(ps.excludeIds ?? []);
				const available = candidates.filter(x => !exclude.has(x.id));
				if (available.length === 0) return [];
				const pickedIds = weightedRandomSample(available, Math.min(limit, available.length)).map(x => x.id);

				const pickedRows = await selectStyleDisplayColumns(
					this.agentDialogueStylesRepository.createQueryBuilder('s')
						.where('s.isPublished = true')
						.andWhere('s.id IN (:...ids)', { ids: pickedIds }),
				).getRawMany<RawStylePlazaRow>();
				const rowById = new Map(pickedRows.map(r => [r.id, r]));
				const orderedRows = pickedIds.map(id => rowById.get(id)).filter((r): r is RawStylePlazaRow => r != null);
				const publicItems = await this.packPublicStyleRows(orderedRows, false);
				return await this.attachUsers(publicItems, me);
			}

			const fetchPublicPage = async (): Promise<CachedPublicStyleItem[]> => {
				if (sort === 'latest') {
					let q = selectStyleDisplayColumns(
						this.agentDialogueStylesRepository.createQueryBuilder('s')
							.where('s.isPublished = true'),
					).orderBy('s.updatedAt', 'DESC').addOrderBy('s.id', 'DESC');
					if (ps.sinceId || ps.untilId) {
						q = this.queryService.makePaginationQuery(q, ps.sinceId ?? null, ps.untilId ?? null);
					} else {
						q = q.offset(offset);
					}
					const rows = await q.limit(limit).getRawMany<RawStylePlazaRow>();
					return await this.packPublicStyleRows(rows, false);
				}

				let q = selectStyleDisplayColumns(this.buildScoredQuery())
					.addSelect('COALESCE(ct.cnt, 0)', 'conv_count')
					.addSelect('rt.avg', 'rating_avg')
					.addSelect('COALESCE(rt.cnt, 0)', 'rating_cnt')
					.offset(offset);
				if (sort === 'heat') {
					q = q.orderBy('conv_count', 'DESC').addOrderBy('s.updatedAt', 'DESC').addOrderBy('s.id', 'DESC');
				} else {
					q = q.orderBy('COALESCE(rt.avg, 0)', 'DESC').addOrderBy('rating_cnt', 'DESC').addOrderBy('s.updatedAt', 'DESC').addOrderBy('s.id', 'DESC');
				}
				const rows = await q.limit(limit).getRawMany<RawStylePlazaRow>();
				return await this.packPublicStyleRows(rows, true);
			};

			const canCache = !ps.sinceId && !ps.untilId;
			const publicItems = canCache
				? await cachedPlazaQuery(
					this.redisClient,
					this.inflight,
					`agentPlaza:styles:v1:${sort}:${offset}:${limit}`,
					PLAZA_CACHE_TTL_SEC,
					fetchPublicPage,
				)
				: await fetchPublicPage();

			return await this.attachUsers(publicItems, me);
		});
	}

	private buildScoredQuery(): SelectQueryBuilder<MiAgentDialogueStyle> {
		const styleKeyExpr = 'COALESCE(ss.plazaStatsDialogueStyleId, ss.dialogueStyleId)';
		return this.agentDialogueStylesRepository.createQueryBuilder('s')
			.where('s.isPublished = true')
			.leftJoin(qb => qb
				.select('r.styleId', 'style_id')
				.addSelect('AVG(r.stars)', 'avg')
				.addSelect('COUNT(*)', 'cnt')
				.from('agent_plaza_review', 'r')
				.where('r.styleId IS NOT NULL')
				.groupBy('r.styleId'), 'rt', 'rt.style_id = s.id')
			.leftJoin(qb => qb
				.select(styleKeyExpr, 'style_key')
				.addSelect('COUNT(*)', 'cnt')
				.from('agent_session', 'ss')
				.where('ss.sessionKind = :kind', { kind: 'community' })
				.andWhere(`${styleKeyExpr} IS NOT NULL`)
				.groupBy(styleKeyExpr), 'ct', 'ct.style_key = s.id');
	}

	private async packPublicStyleRows(rows: RawStylePlazaRow[], hasInlineStats: boolean): Promise<CachedPublicStyleItem[]> {
		if (rows.length === 0) return [];
		const styleIds = rows.map(r => r.id);
		const [aiReplies, ratings, convs] = await Promise.all([
			batchCommunityAssistantReplyCountByStyleIds(this.agentMessagesRepository, styleIds),
			hasInlineStats ? Promise.resolve(null) : batchPlazaRatingsByStyleIds(this.agentPlazaReviewsRepository, styleIds),
			hasInlineStats ? Promise.resolve(null) : batchCommunitySessionCountByStyleIds(this.agentSessionsRepository, styleIds),
		]);

		return rows.map(r => {
			let rating: { average: number | null; count: number };
			let conversationCount: number;
			if (hasInlineStats) {
				const cnt = Number(r.rating_cnt ?? 0);
				const rawAvg = r.rating_avg != null ? Number(r.rating_avg) : null;
				rating = {
					count: Number.isFinite(cnt) ? cnt : 0,
					average: cnt > 0 && rawAvg != null && Number.isFinite(rawAvg) ? Math.round(rawAvg * 100) / 100 : null,
				};
				const cc = Number(r.conv_count ?? 0);
				conversationCount = Number.isFinite(cc) ? cc : 0;
			} else {
				rating = ratings!.get(r.id) ?? { average: null, count: 0 };
				conversationCount = convs!.get(r.id) ?? 0;
			}
			return {
				id: r.id,
				userId: r.userId,
				name: r.name,
				summary: r.summary ?? null,
				bodyPreview: r.promptOpenSourced === true ? agentPreviewText(r.bodyHead ?? '', { maxLength: 200 }) : '',
				createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : new Date(String(r.createdAt)).toISOString(),
				updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : new Date(String(r.updatedAt)).toISOString(),
				publishedVersion: r.publishedVersion ?? null,
				rating,
				conversationCount,
				aiReplyCount: aiReplies.get(r.id) ?? 0,
			};
		});
	}

	private async attachUsers(items: CachedPublicStyleItem[], me: MiLocalUser) {
		if (items.length === 0) return [];
		const userIds = [...new Set(items.map(i => i.userId))];
		const users = await this.usersRepository.findBy({ id: In(userIds) });
		const packedUsers = await this.userEntityService.packMany(users, me, { schema: 'UserLite' });
		const userById = new Map(packedUsers.map(u => [u.id, u]));
		return items.flatMap(item => {
			const user = userById.get(item.userId);
			if (!user) return [];
			return [{ ...item, user }];
		});
	}
}
