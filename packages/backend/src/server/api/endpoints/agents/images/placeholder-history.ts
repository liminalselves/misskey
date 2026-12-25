/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { AgentImageGenerationsRepository, AgentMessagesRepository, AgentSessionsRepository, DriveFilesRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { packAgentImagePlaceholder } from './_pack-placeholder.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			total: { type: 'integer' },
			items: {
				type: 'array',
				items: {
					type: 'object',
					optional: false, nullable: false,
					properties: {
						id: { type: 'string', format: 'misskey:id' },
						messageId: { type: 'string', format: 'misskey:id' },
						placeholderIndex: { type: 'integer' },
						status: { type: 'string' },
						fileId: { type: 'string', nullable: true },
						url: { type: 'string', nullable: true },
						file: { type: 'object', nullable: true, ref: 'DriveFile' },
						errorCode: { type: 'string', nullable: true },
						errorMessage: { type: 'string', nullable: true },
						tag: { type: 'string' },
						size: { type: 'string' },
						isBlocked: { type: 'boolean' },
						autoCleanedAt: { type: 'string', format: 'date-time', nullable: true },
						autoCleanedReason: { type: 'string', nullable: true },
					},
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		sessionId: { type: 'string', format: 'misskey:id' },
		messageId: { type: 'string', format: 'misskey:id' },
		placeholderIndex: { type: 'integer', minimum: 0, maximum: 99 },
		limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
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
		private driveFileEntityService: DriveFileEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const session = await this.agentSessionsRepository.findOneBy({ id: ps.sessionId });
			if (!session || session.userId !== me.id) {
				throw new ApiError({ message: 'No such session.', code: 'NO_SUCH_SESSION', id: '7a81c3e2-4f9b-41b3-b6f0-e3401f2d9b15' });
			}
			const message = await this.agentMessagesRepository.findOneBy({ id: ps.messageId, sessionId: session.id });
			if (!message || message.role !== 'assistant') {
				throw new ApiError({ message: 'No such message.', code: 'NO_SUCH_AGENT_MESSAGE', id: 'b29c4d10-8e7a-491c-a3d2-6f8b0c1d4e2a' });
			}

			const [rows, total] = await this.agentImageGenerationsRepository.findAndCount({
				where: {
					messageId: message.id,
					placeholderIndex: ps.placeholderIndex,
				},
				order: { createdAt: 'DESC' },
				take: ps.limit,
			});

			const items = (await Promise.all(
				rows.map(row => packAgentImagePlaceholder(row, this.driveFilesRepository, this.driveFileEntityService)),
			)).filter((item): item is NonNullable<typeof item> => item != null);

			return { total, items };
		});
	}
}
