/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { AgentSessionsRepository, AgentCharactersRepository, AgentMessagesRepository } from '@/models/_.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentMessageNotifyService } from '@/core/AgentMessageNotifyService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { agentPreviewText } from '@/core/agent-preview-text.js';

function previewText(s: string, max = 220): string {
	return agentPreviewText(s, { maxLength: max });
}

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	prohibitMoved: true,
	kind: 'read:chat',
	// Chat overview polls this every 10s per open tab, plus stream-event refreshes.
	limit: { duration: ms('1hour'), max: 3600 },
	res: {
		type: 'array',
		optional: false, nullable: false,
		items: {
			type: 'object',
			optional: false, nullable: false,
			properties: {
				id: { type: 'string', format: 'misskey:id' },
				name: { type: 'string' },
				characterId: { type: 'string', format: 'misskey:id' },
				dialogueStyleId: { type: 'string', format: 'misskey:id', nullable: true },
				sessionKind: { type: 'string', enum: ['draft_test', 'community'] },
				lastMessageAt: { type: 'string', format: 'date-time' },
				characterName: { type: 'string' },
				characterSummary: { type: 'string', nullable: true },
				characterAvatar: { type: 'object', ref: 'DriveFile', nullable: true },
				lastMessagePreview: { type: 'string' },
				lastMessageRole: { type: 'string', enum: ['user', 'assistant', 'system'] },
				hasUnread: { type: 'boolean' },
				// 未读条数：已读为 0；有未读但条数未知（存量数据无计数）为 null
				unreadCount: { type: 'number', nullable: true },
				sessionModerationBanned: { type: 'boolean' },
				characterModerationBanned: { type: 'boolean' },
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 100 },
		untilId: { type: 'string', format: 'misskey:id', nullable: true },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		private agentService: AgentService,
		private agentMessageNotifyService: AgentMessageNotifyService,
		private driveFileEntityService: DriveFileEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const limit = ps.limit ?? 100;
			const qb = this.agentSessionsRepository.createQueryBuilder('s')
				.where('s.userId = :userId', { userId: me.id })
				.andWhere('s.lastMessageAt IS NOT NULL')
				.select(['s.id', 's.name', 's.characterId', 's.dialogueStyleId', 's.sessionKind', 's.lastMessageAt', 's.moderationBanned'])
				.orderBy('s.lastMessageAt', 'DESC')
				.addOrderBy('s.id', 'DESC')
				.take(limit);
			if (ps.untilId != null) {
				// (lastMessageAt, id) 复合游标：列表按最近消息时间排序，同刻并列按 id 决胜
				const cursor = await this.agentSessionsRepository.findOne({
					where: { id: ps.untilId, userId: me.id },
					select: { id: true, lastMessageAt: true },
				});
				if (cursor?.lastMessageAt == null) return [];
				qb.andWhere('(s.lastMessageAt < :cursorAt OR (s.lastMessageAt = :cursorAt AND s.id < :cursorId))', {
					cursorAt: cursor.lastMessageAt,
					cursorId: cursor.id,
				});
			}
			const rows = await qb.getMany();
			if (rows.length === 0) return [];

			const charIds = [...new Set(rows.map(r => r.characterId))];
			const chars = await this.agentCharactersRepository.find({
				where: { id: In(charIds) },
				select: { id: true, name: true, summary: true, avatarFileId: true, publishedSnapshot: true, publishedVersion: true, moderationBanned: true },
			});
			const charMap = new Map(chars.map(c => [c.id, c]));

			const sessionIds = rows.map(r => r.id);
			// One index probe per session on ("sessionId", "id" DESC). DISTINCT ON would read
			// every message of every listed session before keeping the newest one.
			const lastRows = await this.agentMessagesRepository.query(
				`SELECT s."sessionId", m."content", m."role"
				 FROM unnest($1::varchar[]) AS s("sessionId")
				 CROSS JOIN LATERAL (
					SELECT "content", "role"
					FROM "agent_message"
					WHERE "sessionId" = s."sessionId" AND "isInternal" = false
					ORDER BY "id" DESC
					LIMIT 1
				 ) AS m`,
				[sessionIds],
			) as { sessionId: string; content: string; role: 'user' | 'assistant' | 'system' }[];
			const lastMap = new Map(lastRows.map(r => [r.sessionId, r]));

			const communityCharIdsMissingSnap = [...new Set(rows
				.filter(r => r.sessionKind === 'community')
				.map(r => charMap.get(r.characterId))
				.filter((ch): ch is NonNullable<typeof ch> => ch != null && ch.publishedSnapshot == null)
				.map(ch => ch.id))];
			const fallbackSnapMap = new Map<string, Awaited<ReturnType<AgentService['resolvePublishedCharacterSnapshot']>>>();
			if (communityCharIdsMissingSnap.length > 0) {
				await Promise.all(communityCharIdsMissingSnap.map(async id => {
					const ch = charMap.get(id);
					if (ch) {
						fallbackSnapMap.set(id, await this.agentService.resolvePublishedCharacterSnapshot(ch as MiAgentCharacter));
					}
				}));
			}

			const communityDisplayFor = (ch: NonNullable<ReturnType<typeof charMap.get>>) => {
				if (ch.publishedSnapshot != null) {
					return this.agentService.characterPlazaDisplayFields(ch as MiAgentCharacter);
				}
				const snap = fallbackSnapMap.get(ch.id);
				if (snap) {
					return { name: snap.name, summary: snap.summary, avatarFileId: snap.avatarFileId };
				}
				return { name: ch.name, summary: null, avatarFileId: null };
			};

			const avatarIds = [...new Set(rows.map(r => {
				const ch = charMap.get(r.characterId);
				if (!ch) return null;
				return r.sessionKind === 'community' ? communityDisplayFor(ch).avatarFileId : ch.avatarFileId;
			}).filter((id): id is string => id != null))];
			const avatarPacked = avatarIds.length > 0
				? await this.driveFileEntityService.packManyByIdsMap(avatarIds, {})
				: new Map();
			// 首页顺带清孤儿未读标记；已打开的客户端靠 agentRead 同步导航栏黄点
			if (ps.untilId == null && await this.agentMessageNotifyService.pruneOrphanUnread(me.id) > 0) {
				await this.agentMessageNotifyService.emitAgentRead(me.id);
			}
			const unreadCounts = await this.agentMessageNotifyService.unreadCountMap(me.id);

			return rows.map(r => {
				const ch = charMap.get(r.characterId);
				const last = lastMap.get(r.id);
				const d = ch
					? (r.sessionKind === 'community'
						? communityDisplayFor(ch)
						: { name: ch.name, summary: ch.summary, avatarFileId: ch.avatarFileId })
					: { name: '', summary: null, avatarFileId: null };
				const avatarFileId = d.avatarFileId;
				return {
					id: r.id,
					name: r.name,
					characterId: r.characterId,
					dialogueStyleId: r.dialogueStyleId,
					sessionKind: r.sessionKind,
					lastMessageAt: r.lastMessageAt!.toISOString(),
					characterName: d.name,
					characterSummary: d.summary,
					characterAvatar: avatarFileId ? avatarPacked.get(avatarFileId) ?? null : null,
					lastMessagePreview: last ? previewText(last.content) : '',
					lastMessageRole: last?.role ?? 'assistant',
					hasUnread: unreadCounts.has(r.id),
					unreadCount: unreadCounts.has(r.id) ? (unreadCounts.get(r.id) ?? null) : 0,
					sessionModerationBanned: r.moderationBanned,
					characterModerationBanned: ch?.moderationBanned ?? false,
				};
			});
		});
	}
}
