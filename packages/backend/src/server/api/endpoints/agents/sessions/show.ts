/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { AgentDialogueStylesRepository, AgentSessionsRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { MetaService } from '@/core/MetaService.js';
import { AgentExternalAuditService } from '@/core/AgentExternalAuditService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { normalizeCharacterStickerList } from '@/core/agent-sticker-utils.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
	limit: { duration: ms('1hour'), max: 180 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			id: { type: 'string', format: 'misskey:id' },
			name: { type: 'string' },
			characterId: { type: 'string', format: 'misskey:id' },
			dialogueStyleId: { type: 'string', format: 'misskey:id', nullable: true },
			dialogueStyleUnavailable: { type: 'boolean', optional: true },
			sessionKind: { type: 'string', enum: ['draft_test', 'community'] },
			characterName: { type: 'string' },
			characterPublished: { type: 'boolean', optional: true },
			characterRegexRules: { type: 'array', optional: true, items: { type: 'object' } },
			characterAvatar: { type: 'object', ref: 'DriveFile', nullable: true },
			characterStickers: {
				type: 'array',
				optional: false, nullable: false,
				items: {
					type: 'object',
					optional: false, nullable: false,
					properties: {
						key: { type: 'string', optional: false, nullable: false },
						file: { type: 'object', ref: 'DriveFile', optional: false, nullable: true },
					},
				},
			},
			lastMessageAt: { type: 'string', format: 'date-time', nullable: true },
			createdAt: { type: 'string', format: 'date-time' },
			agentModelId: { type: 'string', nullable: true },
			agentCompressionModelId: { type: 'string', nullable: true },
			agentImageModelId: { type: 'string', nullable: true },
			agentVisionModelId: { type: 'string', nullable: true },
			agentImageSettings: { type: 'object' },
			agentLongMemoryProvider: { type: 'string' },
			agentReplyPending: { type: 'boolean' },
			segmentedOutputEnabled: { type: 'boolean' },
			timeAwarenessEnabled: { type: 'boolean' },
			randomProactiveEnabled: { type: 'boolean' },
			scheduledProactiveEnabled: { type: 'boolean' },
			randomProactiveMinSilenceMinutes: { type: 'integer', nullable: true },
			randomProactiveMaxWindowMinutes: { type: 'integer', nullable: true },
				randomProactiveDaytimeWeight: { type: 'integer', nullable: true },
				randomProactiveRecencyBias: { type: 'integer', nullable: true },
				randomProactiveChainLength: { type: 'integer' },
				randomProactiveLastError: { type: 'object', nullable: true },
				scheduledProactiveLastError: { type: 'object', nullable: true },
			sessionModerationBanned: { type: 'boolean' },
			characterModerationBanned: { type: 'boolean' },
			sessionModerationBannedReason: { type: 'string', nullable: true },
				ruleOverrides: { type: 'object' },
				stickerEnabled: { type: 'boolean' },
				stickerDisabled: { type: 'array', items: { type: 'string' } },
			},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { sessionId: { type: 'string', format: 'misskey:id' } },
	required: ['sessionId'],
} as const;

// Covers vision, LLM, memory lookup and local work; serial audit failover adds its own budget.
const AGENT_REPLY_PENDING_BASE_STALE_MS = ms('5min');

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentDialogueStylesRepository)
		private agentDialogueStylesRepository: AgentDialogueStylesRepository,

		private agentService: AgentService,
		private driveFileEntityService: DriveFileEntityService,
		private metaService: MetaService,
		private agentExternalAuditService: AgentExternalAuditService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const instance = await this.metaService.fetch(true);
			const row = await this.agentSessionsRepository.findOneBy({ id: ps.sessionId });
			if (!row || row.userId !== me.id) {
				throw new ApiError({ message: 'No such session.', code: 'NO_SUCH_SESSION', id: 'a5b6c7d8-e9f0-1234-8901-345678901234' });
			}
				if (row.agentReplyPending && Date.now() - row.updatedAt.getTime() > AGENT_REPLY_PENDING_BASE_STALE_MS + this.agentExternalAuditService.getAuditTimeoutBudgetMs(instance)) {
					const healed = await this.agentSessionsRepository.update({
						id: row.id, agentReplyPending: true, updatedAt: row.updatedAt,
					}, { agentReplyPending: false });
					if (healed.affected === 1) row.agentReplyPending = false;
				}
			let dialogueStyleUnavailable = false;
			if (row.dialogueStyleId != null) {
				const styleRow = await this.agentDialogueStylesRepository.findOneBy({ id: row.dialogueStyleId });
				let styleUsable = styleRow != null;
				if (styleRow) {
					try {
						await this.agentService.assertCanUseDialogueStyle(me.id, styleRow, {
							forNewSession: false,
							sessionDialogueStyleId: row.dialogueStyleId,
							sessionKind: row.sessionKind,
						});
						this.agentService.assertSessionStylePolicy({ sessionKind: row.sessionKind, style: styleRow, userId: me.id });
					} catch {
						styleUsable = false;
					}
				}
				if (!styleUsable) {
					await this.agentService.reapDeadDialogueStyle(row.id, row.dialogueStyleId);
					row.dialogueStyleId = null;
					dialogueStyleUnavailable = true;
				}
			}
			const characterRow = await this.agentService.loadCharacterForAgentSessionOrThrow(row);
			const characterPublished = this.agentService.isListedOnPlazaCharacter(characterRow as MiAgentCharacter);
			let characterDisplay: { name: string; avatarFileId: string | null };
			let characterStickerRows: ReturnType<typeof normalizeCharacterStickerList>;
			let characterRegexRules: ReturnType<AgentService['normalizeRegexRules']>;
			if (row.sessionKind === 'community') {
				const snap = await this.agentService.resolvePublishedCharacterSnapshot(characterRow as MiAgentCharacter);
				if (snap) {
					characterDisplay = { name: snap.name, avatarFileId: snap.avatarFileId };
					characterStickerRows = snap.stickers;
					characterRegexRules = snap.regexRules;
				} else {
					// 快照完全缺失时绝不泄漏未发布草稿的表情或正则，仅保留名称作为展示占位
					characterDisplay = { name: characterRow.name, avatarFileId: null };
					characterStickerRows = [];
					characterRegexRules = [];
				}
			} else {
				characterDisplay = { name: characterRow.name, avatarFileId: characterRow.avatarFileId };
				characterStickerRows = normalizeCharacterStickerList(characterRow.stickers);
				characterRegexRules = this.agentService.normalizeRegexRules(characterRow.regexRules);
			}
			const characterAvatar = characterDisplay.avatarFileId
				? await this.driveFileEntityService.pack(characterDisplay.avatarFileId, {})
					.catch(() => null)
				: null;
			// 表情文件批量打包：一次 packManyByIdsMap 替代逐条 pack 的 N+1 查询
			const stickerFileIds = [...new Set(characterStickerRows.map(s => s.fileId))];
			const stickerFileMap = stickerFileIds.length > 0
				? await this.driveFileEntityService.packManyByIdsMap(stickerFileIds, { withDeleted: true })
				: new Map();
			const characterStickers = characterStickerRows.map(sticker => ({
				key: sticker.key,
				file: stickerFileMap.get(sticker.fileId) ?? null,
			}));
			return {
				id: row.id,
				name: row.name,
				characterId: row.characterId,
				dialogueStyleId: row.dialogueStyleId,
				dialogueStyleUnavailable,
				sessionKind: row.sessionKind,
				characterName: characterDisplay.name,
				characterPublished,
				characterRegexRules,
				characterAvatar,
				characterStickers: characterStickers.filter(s => s.file != null),
				lastMessageAt: row.lastMessageAt ? row.lastMessageAt.toISOString() : null,
				createdAt: row.createdAt.toISOString(),
				agentModelId: row.agentModelId,
				agentCompressionModelId: row.agentCompressionModelId,
				agentImageModelId: row.agentImageModelId,
				agentVisionModelId: row.agentVisionModelId,
				agentImageSettings: { autoDraw: true, autoDrawCount: instance.agentImageMaxPerReply, ...(row.agentImageSettings ?? {}) },
				agentLongMemoryProvider: row.agentLongMemoryProvider,
				agentReplyPending: row.agentReplyPending,
				segmentedOutputEnabled: row.segmentedOutputEnabled,
				timeAwarenessEnabled: row.timeAwarenessEnabled,
				randomProactiveEnabled: row.randomProactiveEnabled,
				scheduledProactiveEnabled: row.scheduledProactiveEnabled,
				randomProactiveMinSilenceMinutes: row.randomProactiveMinSilenceMinutes,
					randomProactiveMaxWindowMinutes: row.randomProactiveMaxWindowMinutes,
					randomProactiveDaytimeWeight: row.randomProactiveDaytimeWeight,
					randomProactiveRecencyBias: row.randomProactiveRecencyBias,
					randomProactiveChainLength: row.randomProactiveChainLength,
					randomProactiveLastError: row.randomProactiveLastError,
					scheduledProactiveLastError: row.scheduledProactiveLastError,
				sessionModerationBanned: row.moderationBanned,
				characterModerationBanned: characterRow.moderationBanned,
				sessionModerationBannedReason: row.moderationBannedReason ?? null,
				ruleOverrides: row.ruleOverrides ?? {},
					stickerEnabled: row.stickerEnabled !== false,
					stickerDisabled: row.stickerDisabled ?? [],
				};
		});
	}
}
