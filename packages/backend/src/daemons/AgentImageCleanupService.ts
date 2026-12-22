/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { LessThan } from 'typeorm';
import { bindThis } from '@/decorators.js';
import { DI } from '@/di-symbols.js';
import type { AgentImageGenerationsRepository } from '@/models/_.js';
import { MetaService } from '@/core/MetaService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { resolveAgentImageTimeouts } from '@/core/AgentImageService.js';
import { LoggerService } from '@/core/LoggerService.js';
import type Logger from '@/logger.js';

const CLEANUP_INTERVAL_MS = ms('2min');
const MAX_RECOVER_PER_TICK = 200;

@Injectable()
export class AgentImageCleanupService implements OnApplicationShutdown {
	private intervalId: NodeJS.Timeout | null = null;
	private running = false;
	private logger: Logger;

	constructor(
		@Inject(DI.agentImageGenerationsRepository)
		private agentImageGenerationsRepository: AgentImageGenerationsRepository,

		private metaService: MetaService,
		private globalEventService: GlobalEventService,
		loggerService: LoggerService,
	) {
		this.logger = loggerService.getLogger('agent-image-cleanup');
	}

	@bindThis
	public start(): void {
		if (this.intervalId) return;
		const tick = async () => {
			if (this.running) return;
			this.running = true;
			try {
				await this.cleanup();
			} catch (error) {
				this.logger.error(error instanceof Error ? error : String(error));
			} finally {
				this.running = false;
			}
		};

		void tick();
		this.intervalId = setInterval(() => void tick(), CLEANUP_INTERVAL_MS);
	}

	public async cleanup(): Promise<number> {
		const meta = await this.metaService.fetch(true);
		const { staleGenerationMs } = resolveAgentImageTimeouts(meta);
		const cutoff = new Date(Date.now() - staleGenerationMs);
		const staleRows = await this.agentImageGenerationsRepository.find({
			where: {
				status: 'generating',
				updatedAt: LessThan(cutoff),
			},
			order: { updatedAt: 'ASC' },
			take: MAX_RECOVER_PER_TICK,
		});
		if (staleRows.length === 0) return 0;

		const now = new Date();
		let recovered = 0;
		for (const row of staleRows) {
			const res = await this.agentImageGenerationsRepository.update(
				{ id: row.id, status: 'generating', updatedAt: LessThan(cutoff) },
				{
					status: 'failed',
					errorCode: 'AGENT_IMAGE_GENERATION_INTERRUPTED',
					errorMessage: 'Image generation timed out or was interrupted.',
					updatedAt: now,
				},
			);
			if ((res.affected ?? 0) > 0) {
				recovered++;
				this.globalEventService.publishMainStream(row.userId, 'agentImageGenerationUpdated', {
					sessionId: row.sessionId,
					messageId: row.messageId,
					placeholderIndex: row.placeholderIndex,
					generationId: row.id,
					status: 'failed',
				});
			}
		}
		if (recovered > 0) {
			this.logger.info(`Recovered ${recovered} stale image generation task(s).`);
		}
		return recovered;
	}

	@bindThis
	public dispose(): void {
		if (this.intervalId) {
			clearInterval(this.intervalId);
			this.intervalId = null;
		}
	}

	@bindThis
	public onApplicationShutdown(): void {
		this.dispose();
	}
}
