/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { AgentSessionsRepository, UsersRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { AgentService } from '@/core/AgentService.js';
import { MetaService } from '@/core/MetaService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { normalizeCharacterStickerList } from '@/core/agent-sticker-utils.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';
import { loadSessionForReview } from './_utils.js';

// 镜像 agents/sessions/show 的返回结构，供审查页以用户侧聊天 UI 渲染；
// 差异仅两点：不做属主校验、不执行 pending 自愈写库（只读承诺），另附属主 UserLite。
export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'read:admin',
	limit: { duration: ms('1hour'), max: 180 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		additionalProperties: true,
		properties: {
			user: { type: 'object', ref: 'UserLite', nullable: true },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { sessionId: { type: 'string', format: 'misskey:id' } },
	required: ['sessionId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private agentService: AgentService,
		private driveFileEntityService: DriveFileEntityService,
		private userEntityService: UserEntityService,
		private metaService: MetaService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const instance = await this.metaService.fetch(true);
			const row = await loadSessionForReview(this.agentSessionsRepository, ps.sessionId);
			const owner = await this.usersRepository.findOneBy({ id: row.userId });
			const packedOwner = owner ? await this.userEntityService.pack(owner, me, { schema: 'UserLite' }) : null;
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
			const stickerFileIds = [...new Set(characterStickerRows.map(s => s.fileId))];
			const stickerFileMap = stickerFileIds.length > 0
				? await this.driveFileEntityService.packManyByIdsMap(stickerFileIds, { withDeleted: true })
				: new Map();
			const characterStickers = characterStickerRows.map(sticker => ({
				key: sticker.key,
				file: stickerFileMap.get(sticker.fileId) ?? null,
			}));
			return {
				user: packedOwner,
				id: row.id,
				name: row.name,
				characterId: row.characterId,
				dialogueStyleId: row.dialogueStyleId,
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
