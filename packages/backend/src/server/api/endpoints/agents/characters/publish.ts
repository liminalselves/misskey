/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MiAgentCharacter } from '@/models/AgentCharacter.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { MetaService } from '@/core/MetaService.js';
import { AgentExternalAuditService } from '@/core/AgentExternalAuditService.js';
import { AgentLibraryAiReviewService } from '@/core/AgentLibraryAiReviewService.js';
import { withLockedAgentCharacter } from '../_with-agent-lock.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	prohibitMoved: true,
	kind: 'write:chat',
	limit: { duration: ms('1hour'), max: 60 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			id: { type: 'string', format: 'misskey:id' },
			isPublished: { type: 'boolean' },
			reviewStatus: { type: 'string' },
			publishedVersion: { type: 'integer', nullable: true },
			updatedAt: { type: 'string', format: 'date-time' },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: { characterId: { type: 'string', format: 'misskey:id' } },
	required: ['characterId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db)
		private db: DataSource,

		private agentService: AgentService,
		private metaService: MetaService,
		private agentExternalAuditService: AgentExternalAuditService,
		private agentLibraryAiReviewService: AgentLibraryAiReviewService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const instance = await this.metaService.fetch(true);
			const shouldAutoAiReview =
				instance.agentReviewAutoAiEnabled === true
				&& this.agentExternalAuditService.listConfiguredModels(instance).length > 0;
			const result = await withLockedAgentCharacter(this.db, ps.characterId, async (row, manager) => {
				if (!row || row.userId !== me.id) {
					throw new ApiError({ message: 'No such character.', code: 'NO_SUCH_CHARACTER', id: '6728c360-15aa-4802-9082-2f148a355842' });
				}
				this.agentService.assertAgentCharacterNotModerationBanned(row);
				if (row.reviewStatus === 'pending') {
					throw new ApiError({
						message: 'This character is already pending review.',
						code: 'AGENT_REVIEW_PENDING',
						id: 'f0a1b2c3-d4e5-6789-0123-456789abcdef',
					});
				}
				if (row.publishedVersion != null && this.agentService.isCharacterContentUnchangedFromPublished(row)) {
					throw new ApiError({
						message: 'Character content is unchanged from the published version; nothing to submit for update.',
						code: 'AGENT_PUBLISH_NO_CONTENT_CHANGE',
						id: 'a7b8c9d0-e1f2-3456-789a-bcdef0123456',
					});
				}
				const nextDraftRevision = (row.draftRevision ?? 1) + 1;
				row.reviewStatus = 'pending';
				row.draftRevision = nextDraftRevision;
				row.reviewAiSuggestion = shouldAutoAiReview
					? this.agentLibraryAiReviewService.createPendingSuggestion(nextDraftRevision)
					: null;
				// 审核中不覆盖已批准的 publishedSnapshot：广场卡片与社区会话在审核期间应继续使用上一已上线快照，
				// 待审内容（当前 row 的草稿字段）由管理端 review/resolve 在通过时再重建快照。首次发布时 publishedVersion 为 null、
				// isPublished 为 false，草稿不会进入广场或社区，因此无需提前写入快照。
				row.updatedAt = new Date();
				this.agentService.syncCharacterListedFlag(row);
				await manager.save(MiAgentCharacter, row);
				return {
					draftRevision: nextDraftRevision,
					payload: {
						id: row.id,
						isPublished: row.isPublished,
						reviewStatus: row.reviewStatus,
						publishedVersion: row.publishedVersion,
						updatedAt: row.updatedAt.toISOString(),
					},
				};
			});
			if (shouldAutoAiReview) {
				this.agentLibraryAiReviewService.scheduleAutoReview({
					kind: 'character',
					targetId: result.payload.id,
					expectedRevision: result.draftRevision,
				});
			}
			return result.payload;
		});
	}
}
