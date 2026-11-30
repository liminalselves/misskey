/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { bindThis } from '@/decorators.js';
import { DI } from '@/di-symbols.js';
import type { AgentModelUsageLogsRepository, UserProfilesRepository } from '@/models/_.js';
import type { AgentModelUsageKind } from '@/models/AgentModelUsageLog.js';
import type { MiAgentSession } from '@/models/AgentSession.js';
import type { MiUser } from '@/models/User.js';
import { AchievementService } from '@/core/AchievementService.js';
import {
	AGENT_CHAT_MARATHON_TURNS,
	AGENT_CHAT_TIERS,
	AGENT_IMAGE_TIERS,
	AGENT_MANY_CHARACTERS_PER_DAY,
	beijingDayKey,
	crossedCreditLowThreshold,
	isAgentMidnightChat,
	isAgentNewYearChat,
	isAgentVeteranSession,
	pendingTiers,
	secondsUntilBeijingDayEnd,
	tiersReached,
} from '@/core/agent-achievements.js';
import type { AgentAchievementType, AgentCountTier } from '@/core/agent-achievements.js';

/** INCR and EXPIRE in one step so a crash between them cannot leave a counter without a TTL. */
const INCR_WITH_TTL = `
local v = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[1])
return v
`;

const SADD_WITH_TTL = `
redis.call('SADD', KEYS[1], ARGV[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return redis.call('SCARD', KEYS[1])
`;

export type AgentChatRepliedContext = {
	userId: MiUser['id'];
	sessionId: MiAgentSession['id'];
	characterId: MiAgentSession['characterId'];
	sessionCreatedAt: Date;
	/** When the user's message was received; used for every time-of-day rule. */
	at: Date;
};

/**
 * Grants the fork's agent achievements. Every public method resolves even when the
 * underlying work fails: an achievement must never break the request that triggered it.
 *
 * Callers run this after the main work has been committed and do not await it.
 */
@Injectable()
export class AgentAchievementService {
	private readonly logger = new Logger(AgentAchievementService.name);

	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.agentModelUsageLogsRepository)
		private agentModelUsageLogsRepository: AgentModelUsageLogsRepository,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		private achievementService: AchievementService,
	) {}

	/** Idempotent; a single conditional UPDATE when the achievement is already held. */
	@bindThis
	public async grant(userId: MiUser['id'], type: AgentAchievementType): Promise<void> {
		try {
			await this.achievementService.create(userId, type);
		} catch (err) {
			this.logFailure(`grant ${type}`, err);
		}
	}

	/** A visible assistant reply was persisted for a user message. */
	@bindThis
	public async onChatReplied(ctx: AgentChatRepliedContext): Promise<void> {
		try {
			const claimed = await this.loadClaimed(ctx.userId);
			const granted: AgentAchievementType[] = [];

			if (!claimed.has('agentMidnightChat') && isAgentMidnightChat(ctx.at)) granted.push('agentMidnightChat');
			if (!claimed.has('agentNewYearChat') && isAgentNewYearChat(ctx.at)) granted.push('agentNewYearChat');
			if (!claimed.has('agentVeteranSession') && isAgentVeteranSession(ctx.sessionCreatedAt, ctx.at)) granted.push('agentVeteranSession');

			await this.step('chat tiers', async () => {
				granted.push(...await this.reachedPendingTiers(ctx.userId, AGENT_CHAT_TIERS, claimed, 'chat'));
			});
			await this.step('chat marathon', async () => {
				if (claimed.has('agentChatMarathon')) return;
				const turns = await this.redisClient.eval(
					INCR_WITH_TTL, 1,
					`agent:achv:turns:${ctx.sessionId}:${beijingDayKey(ctx.at)}`,
					secondsUntilBeijingDayEnd(ctx.at),
				) as number;
				if (turns >= AGENT_CHAT_MARATHON_TURNS) granted.push('agentChatMarathon');
			});
			await this.step('many characters', async () => {
				if (claimed.has('agentManyCharacters')) return;
				const characters = await this.redisClient.eval(
					SADD_WITH_TTL, 1,
					`agent:achv:chars:${ctx.userId}:${beijingDayKey(ctx.at)}`,
					ctx.characterId,
					secondsUntilBeijingDayEnd(ctx.at),
				) as number;
				if (characters >= AGENT_MANY_CHARACTERS_PER_DAY) granted.push('agentManyCharacters');
			});

			for (const type of granted) await this.grant(ctx.userId, type);
		} catch (err) {
			this.logFailure('onChatReplied', err);
		}
	}

	/** An image generation call settled successfully. */
	@bindThis
	public async onImageGenerated(userId: MiUser['id']): Promise<void> {
		try {
			const claimed = await this.loadClaimed(userId);
			for (const tier of await this.reachedPendingTiers(userId, AGENT_IMAGE_TIERS, claimed, 'image_generation')) {
				await this.grant(userId, tier);
			}
		} catch (err) {
			this.logFailure('onImageGenerated', err);
		}
	}

	/** A paid model call deducted credit; both balances are those around this single deduction. */
	@bindThis
	public async onCreditDeducted(userId: MiUser['id'], balanceBefore: number, balanceAfter: number): Promise<void> {
		if (!crossedCreditLowThreshold(balanceBefore, balanceAfter)) return;
		await this.grant(userId, 'agentCreditLow');
	}

	private async reachedPendingTiers(
		userId: MiUser['id'],
		tiers: readonly AgentCountTier[],
		claimed: ReadonlySet<string>,
		usageKind: AgentModelUsageKind,
	): Promise<AgentAchievementType[]> {
		const pending = pendingTiers(tiers, claimed);
		if (pending.length === 0) return [];
		const total = await this.agentModelUsageLogsRepository.countBy({ userId, usageKind, status: 'success' });
		return tiersReached(pending, total).map(t => t.type);
	}

	private async loadClaimed(userId: MiUser['id']): Promise<Set<string>> {
		const profile = await this.userProfilesRepository.findOne({ where: { userId }, select: { achievements: true } });
		return new Set((profile?.achievements ?? []).map(a => a.name));
	}

	/** Runs one independent check so its failure cannot hide the others. */
	private async step(label: string, task: () => Promise<void>): Promise<void> {
		try {
			await task();
		} catch (err) {
			this.logFailure(label, err);
		}
	}

	private logFailure(label: string, err: unknown): void {
		this.logger.warn(`Agent achievement ${label} failed: ${err instanceof Error ? err.message : String(err)}`);
	}
}
