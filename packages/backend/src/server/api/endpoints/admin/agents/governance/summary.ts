/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type { AgentCharactersRepository, AgentDialogueStylesRepository, AgentExternalAuditLogsRepository, AgentImageGenerationsRepository, AgentModelReportsRepository, AgentSessionsRepository, ModerationLogsRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { AgentService } from '@/core/AgentService.js';
import { MetaService } from '@/core/MetaService.js';
import { AgentExternalAuditService } from '@/core/AgentExternalAuditService.js';
import { agentGovernanceLogTypes } from './_utils.js';
import { countPendingReviewSessions } from './external-audit/_review-qualification.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'read:admin',
	limit: { duration: ms('1hour'), max: 120 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		additionalProperties: true,
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.agentDialogueStylesRepository)
		private agentDialogueStylesRepository: AgentDialogueStylesRepository,

		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentExternalAuditLogsRepository)
		private agentExternalAuditLogsRepository: AgentExternalAuditLogsRepository,

		@Inject(DI.agentImageGenerationsRepository)
		private agentImageGenerationsRepository: AgentImageGenerationsRepository,

		@Inject(DI.moderationLogsRepository)
		private moderationLogsRepository: ModerationLogsRepository,

		@Inject(DI.agentModelReportsRepository)
		private agentModelReportsRepository: AgentModelReportsRepository,

		private agentService: AgentService,
		private metaService: MetaService,
		private agentExternalAuditService: AgentExternalAuditService,
	) {
		super(meta, paramDef, async () => {
			this.agentService.assertAgentsEnabled();
			const instance = await this.metaService.fetch(true);
			const externalAuditModels = this.agentExternalAuditService.listConfiguredModels(instance);
			const [
				pendingCharacters,
				pendingStyles,
				bannedCharacters,
				bannedSessions,
				blockedExternalAudits,
				blockedImages,
				recentOperations,
				unresolvedModelReports,
				pendingReviewSessions,
			] = await Promise.all([
				this.agentCharactersRepository.countBy({ reviewStatus: 'pending' }),
				this.agentDialogueStylesRepository.countBy({ reviewStatus: 'pending' }),
				this.agentCharactersRepository.countBy({ moderationBanned: true }),
				this.agentSessionsRepository.countBy({ moderationBanned: true }),
				this.agentExternalAuditLogsRepository.countBy({ status: 'block' }),
				this.agentImageGenerationsRepository.countBy({ isBlocked: true }),
				this.moderationLogsRepository.countBy({ type: In([...agentGovernanceLogTypes]) }),
				this.agentModelReportsRepository.countBy({ resolvedAt: IsNull() }),
				countPendingReviewSessions(this.agentExternalAuditLogsRepository, instance.agentReviewTriggerRules),
			]);

			return {
				pendingCharacters,
				pendingStyles,
				pendingTotal: pendingCharacters + pendingStyles,
				bannedCharacters,
				bannedSessions,
				blockedExternalAudits,
				blockedImages,
				recentOperations,
				unresolvedModelReports,
				pendingReviewSessions,
				autoAiReviewEnabled: instance.agentReviewAutoAiEnabled === true,
				hasExternalAuditModels: externalAuditModels.length > 0,
				externalAuditModelCount: externalAuditModels.length,
			};
		});
	}
}
