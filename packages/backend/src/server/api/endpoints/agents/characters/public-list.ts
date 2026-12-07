/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { In, type SelectQueryBuilder } from 'typeorm';
import * as Redis from 'ioredis';
import type { AgentCharactersRepository, AgentMessagesRepository, AgentPlazaReviewsRepository, AgentSessionsRepository, UsersRepository } from '@/models/_.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';
import type { MiLocalUser } from '@/models/User.js';
import type { Packed } from '@/misc/json-schema.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { QueryService } from '@/core/QueryService.js';
import { AgentService } from '@/core/AgentService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { weightedRandomSample } from '@/core/agent-plaza-sampling.js';
import {
	batchPlazaRatingsByCharacterIds,
	batchCommunitySessionCountByCharacterIds,
	batchCommunityAssistantReplyCountByCharacterIds,
	cachedPlazaQuery,
} from '@/core/agent-plaza-display-stats.js';

const PLAZA_CACHE_TTL_SEC = 30;

type RawCharacterPlazaRow = {
	id: string;
	userId: string;
	name: string;
	summary: string | null;
	avatarFileId: string | null;
	hasWorldbook: boolean | string;
	publishedVersion: number | null;
	createdAt: Date | string;
	updatedAt: Date | string;
	conv_count?: string | number;
	rating_avg?: string | number | null;
	rating_cnt?: string | number;
};

type CachedPublicCharacterItem = {
	id: string;
	userId: string;
	name: string;
	summary: string | null;
	createdAt: string;
	updatedAt: string;
	publishedVersion: number | null;
	hasWorldbook: boolean;
	avatar: Packed<'DriveFile'> | null;
	rating: { average: number | null; count: number };
	conversationCount: number;
	aiReplyCount: number;
};

function selectCharacterDisplayColumns(q: SelectQueryBuilder<MiAgentCharacter>): SelectQueryBuilder<MiAgentCharacter> {
	return q
		.select('c.id', 'id')
		.addSelect('c.userId', 'userId')
		.addSelect(`COALESCE(c."publishedSnapshot"->>'name', c.name)`, 'name')
		.addSelect(`COALESCE(c."publishedSnapshot"->>'summary', c.summary)`, 'summary')
		.addSelect(`CASE WHEN c."publishedSnapshot" IS NOT NULL THEN NULLIF(c."publishedSnapshot"->>'avatarFileId', '') ELSE c."avatarFileId" END`, 'avatarFileId')
		.addSelect(`EXISTS (
			SELECT 1 FROM jsonb_array_elements(
				CASE
					WHEN c."publishedSnapshot" IS NOT NULL AND jsonb_typeof(c."publishedSnapshot"->'worldbook') = 'array' THEN c."publishedSnapshot"->'worldbook'
					WHEN c."publishedSnapshot" IS NULL AND jsonb_typeof(c."worldbook") = 'array' THEN c."worldbook"
					ELSE '[]'::jsonb
				END
			) AS wb
			WHERE (wb->>'enabled') IS DISTINCT FROM 'false'
			  AND btrim(COALESCE(wb->>'title', '')) <> ''
			  AND btrim(COALESCE(wb->>'content', '')) <> ''
		)`, 'hasWorldbook')
		.addSelect('c.publishedVersion', 'publishedVersion')
		.addSelect('c.createdAt', 'createdAt')
		.addSelect('c.updatedAt', 'updatedAt');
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
				createdAt: { type: 'string', format: 'date-time' },
				updatedAt: { type: 'string', format: 'date-time' },
				publishedVersion: { type: 'integer', nullable: true },
				hasWorldbook: { type: 'boolean' },
				user: { type: 'object', ref: 'UserLite' },
				avatar: { type: 'object', ref: 'DriveFile', nullable: true },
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
		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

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
		private driveFileEntityService: DriveFileEntityService,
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
					'agentPlaza:chars:v1:recommended:candidates',
					PLAZA_CACHE_TTL_SEC,
					async () => {
						const scoreExpr = [
							`((COALESCE(rt.avg, 0) * COALESCE(rt.cnt, 0) + 3.5 * 5) / (COALESCE(rt.cnt, 0) + 5)) * 10`,
							`LN(1 + COALESCE(ct.cnt, 0)) * 2`,
							`(1 / (1 + (EXTRACT(EPOCH FROM (NOW() - c.updatedAt)) / 86400))) * 1`,
						].join(' + ');
						const raw = await this.buildScoredQuery()
							.select('c.id', 'id')
							.addSelect(`(${scoreExpr})`, 'recommended_score')
							.orderBy('recommended_score', 'DESC')
							.addOrderBy('c.id', 'DESC')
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

				const pickedRows = await selectCharacterDisplayColumns(
					this.agentCharactersRepository.createQueryBuilder('c')
						.where('c.isPublished = true')
						.andWhere('c.moderationBanned = false')
						.andWhere('c.id IN (:...ids)', { ids: pickedIds }),
				).getRawMany<RawCharacterPlazaRow>();
				const rowById = new Map(pickedRows.map(r => [r.id, r]));
				const orderedRows = pickedIds.map(id => rowById.get(id)).filter((r): r is RawCharacterPlazaRow => r != null);
				const publicItems = await this.packPublicCharacterRows(orderedRows, false);
				return await this.attachUsers(publicItems, me);
			}

			const fetchPublicPage = async (): Promise<CachedPublicCharacterItem[]> => {
				if (sort === 'latest') {
					let q = selectCharacterDisplayColumns(
						this.agentCharactersRepository.createQueryBuilder('c')
							.where('c.isPublished = true')
							.andWhere('c.moderationBanned = false'),
					).orderBy('c.updatedAt', 'DESC').addOrderBy('c.id', 'DESC');
					if (ps.sinceId || ps.untilId) {
						q = this.queryService.makePaginationQuery(q, ps.sinceId ?? null, ps.untilId ?? null);
					} else {
						q = q.offset(offset);
					}
					const rows = await q.limit(limit).getRawMany<RawCharacterPlazaRow>();
					return await this.packPublicCharacterRows(rows, false);
				}

				let q = selectCharacterDisplayColumns(this.buildScoredQuery())
					.addSelect('COALESCE(ct.cnt, 0)', 'conv_count')
					.addSelect('rt.avg', 'rating_avg')
					.addSelect('COALESCE(rt.cnt, 0)', 'rating_cnt')
					.offset(offset);
				if (sort === 'heat') {
					q = q.orderBy('conv_count', 'DESC').addOrderBy('c.updatedAt', 'DESC').addOrderBy('c.id', 'DESC');
				} else {
					q = q.orderBy('COALESCE(rt.avg, 0)', 'DESC').addOrderBy('rating_cnt', 'DESC').addOrderBy('c.updatedAt', 'DESC').addOrderBy('c.id', 'DESC');
				}
				const rows = await q.limit(limit).getRawMany<RawCharacterPlazaRow>();
				return await this.packPublicCharacterRows(rows, true);
			};

			const canCache = !ps.sinceId && !ps.untilId;
			const publicItems = canCache
				? await cachedPlazaQuery(
					this.redisClient,
					this.inflight,
					`agentPlaza:chars:v1:${sort}:${offset}:${limit}`,
					PLAZA_CACHE_TTL_SEC,
					fetchPublicPage,
				)
				: await fetchPublicPage();

			return await this.attachUsers(publicItems, me);
		});
	}

	private buildScoredQuery(): SelectQueryBuilder<MiAgentCharacter> {
		return this.agentCharactersRepository.createQueryBuilder('c')
			.where('c.isPublished = true')
			.andWhere('c.moderationBanned = false')
			.leftJoin(qb => qb
				.select('r.characterId', 'character_id')
				.addSelect('AVG(r.stars)', 'avg')
				.addSelect('COUNT(*)', 'cnt')
				.from('agent_plaza_review', 'r')
				.where('r.characterId IS NOT NULL')
				.groupBy('r.characterId'), 'rt', 'rt.character_id = c.id')
			.leftJoin(qb => qb
				.select('s.characterId', 'character_id')
				.addSelect('COUNT(*)', 'cnt')
				.from('agent_session', 's')
				.where('s.sessionKind = :kind', { kind: 'community' })
				.groupBy('s.characterId'), 'ct', 'ct.character_id = c.id');
	}

	private async packPublicCharacterRows(rows: RawCharacterPlazaRow[], hasInlineStats: boolean): Promise<CachedPublicCharacterItem[]> {
		if (rows.length === 0) return [];
		const avatarIds = [...new Set(rows.map(r => r.avatarFileId).filter((id): id is string => id != null && id !== ''))];
		const charIds = rows.map(r => r.id);

		const [avatarMap, aiReplies, ratings, convs] = await Promise.all([
			avatarIds.length > 0 ? this.driveFileEntityService.packManyByIdsMap(avatarIds, {}) : Promise.resolve(new Map()),
			batchCommunityAssistantReplyCountByCharacterIds(this.agentMessagesRepository, charIds),
			hasInlineStats ? Promise.resolve(null) : batchPlazaRatingsByCharacterIds(this.agentPlazaReviewsRepository, charIds),
			hasInlineStats ? Promise.resolve(null) : batchCommunitySessionCountByCharacterIds(this.agentSessionsRepository, charIds),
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
				createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : new Date(String(r.createdAt)).toISOString(),
				updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : new Date(String(r.updatedAt)).toISOString(),
				publishedVersion: r.publishedVersion ?? null,
				hasWorldbook: r.hasWorldbook === true || r.hasWorldbook === 'true' || r.hasWorldbook === 't',
				avatar: r.avatarFileId ? avatarMap.get(r.avatarFileId) ?? null : null,
				rating,
				conversationCount,
				aiReplyCount: aiReplies.get(r.id) ?? 0,
			};
		});
	}

	private async attachUsers(items: CachedPublicCharacterItem[], me: MiLocalUser) {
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
