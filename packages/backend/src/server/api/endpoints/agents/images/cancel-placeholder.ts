/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { AgentImageGenerationsRepository, AgentMessagesRepository, AgentSessionsRepository, DriveFilesRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentImageService, agentImageErrors } from '@/core/AgentImageService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { meta as statusMeta } from './placeholder-status.js';
import { packAgentImagePlaceholder } from './_pack-placeholder.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	prohibitMoved: true,
	kind: 'write:chat',
	res: statusMeta.res,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		sessionId: { type: 'string', format: 'misskey:id' },
		messageId: { type: 'string', format: 'misskey:id' },
		placeholderIndex: { type: 'integer', minimum: 0, maximum: 99 },
		generationId: { type: 'string', nullable: true, format: 'misskey:id' },
	},
	required: ['sessionId', 'messageId', 'placeholderIndex'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		@Inject(DI.agentImageGenerationsRepository)
		private agentImageGenerationsRepository: AgentImageGenerationsRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		private agentService: AgentService,
		private agentImageService: AgentImageService,
		private globalEventService: GlobalEventService,
		private driveFileEntityService: DriveFileEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const session = await this.agentSessionsRepository.findOneBy({ id: ps.sessionId });
			if (!session || session.userId !== me.id) {
				throw new ApiError({ message: 'No such session.', code: 'NO_SUCH_SESSION', id: '4f3575b0-044c-401d-bd6e-c9d89c3b8e4c' });
			}
			const message = await this.agentMessagesRepository.findOneBy({ id: ps.messageId, sessionId: session.id });
			if (!message || message.role !== 'assistant') {
				throw new ApiError({ message: 'No such message.', code: 'NO_SUCH_AGENT_MESSAGE', id: '6d5f1c2e-9438-420e-bc52-880f270e5a8d' });
			}

			const target = ps.generationId
				? await this.agentImageGenerationsRepository.findOneBy({
					id: ps.generationId,
					sessionId: session.id,
					messageId: message.id,
					placeholderIndex: ps.placeholderIndex,
				})
				: await this.agentImageGenerationsRepository.findOne({
					where: {
						sessionId: session.id,
						messageId: message.id,
						placeholderIndex: ps.placeholderIndex,
					},
					order: { createdAt: 'DESC' },
				});
			if (!target) return null;

			if (target.status === 'pending' || target.status === 'generating') {
				const now = new Date();
				await this.agentImageGenerationsRepository.update(
					{
						id: target.id,
						status: In(['pending', 'generating']),
					},
					{
						status: 'failed',
						errorCode: agentImageErrors.cancelled.code,
						errorMessage: null,
						updatedAt: now,
					},
				);
				this.agentImageService.cancelGeneration(target.id);
				const updated = await this.agentImageGenerationsRepository.findOneBy({ id: target.id }) ?? target;
				this.globalEventService.publishMainStream(updated.userId, 'agentImageGenerationUpdated', {
					sessionId: updated.sessionId,
					messageId: updated.messageId,
					placeholderIndex: updated.placeholderIndex,
					generationId: updated.id,
					status: updated.status,
				});
				return await packAgentImagePlaceholder(updated, this.driveFilesRepository, this.driveFileEntityService);
			}

			return await packAgentImagePlaceholder(target, this.driveFilesRepository, this.driveFileEntityService);
		});
	}
}
