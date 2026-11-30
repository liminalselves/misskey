/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { load as loadYaml } from 'js-yaml';
import { ACHIEVEMENT_TYPES } from '@/models/UserProfile.js';
import { AchievementService } from '@/core/AchievementService.js';
import { AgentAchievementService } from '@/core/AgentAchievementService.js';
import {
	AGENT_CHAT_TIERS,
	AGENT_CREDIT_LOW_THRESHOLD,
	AGENT_IMAGE_TIERS,
	beijingDayKey,
	crossedCreditLowThreshold,
	isAgentMidnightChat,
	isAgentNewYearChat,
	isAgentVeteranSession,
	pendingTiers,
	secondsUntilBeijingDayEnd,
	tiersReached,
} from '@/core/agent-achievements.js';

/** Beijing time (UTC+8) to a Date */
function beijing(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): Date {
	return new Date(Date.UTC(y, mo - 1, d, h - 8, mi, s));
}

describe('agent achievement time rules (Beijing time)', () => {
	test('midnight chat covers 03:00 through 04:59 only', () => {
		expect(isAgentMidnightChat(beijing(2026, 11, 29, 2, 59, 59))).toBe(false);
		expect(isAgentMidnightChat(beijing(2026, 11, 29, 3, 0, 0))).toBe(true);
		expect(isAgentMidnightChat(beijing(2026, 11, 29, 4, 59, 59))).toBe(true);
		expect(isAgentMidnightChat(beijing(2026, 11, 29, 5, 0, 0))).toBe(false);
	});

	test('midnight chat is judged in Beijing time, not UTC', () => {
		// 20:00 UTC is 04:00 Beijing; 04:00 UTC is 12:00 Beijing.
		expect(isAgentMidnightChat(new Date(Date.UTC(2026, 10, 28, 20, 0, 0)))).toBe(true);
		expect(isAgentMidnightChat(new Date(Date.UTC(2026, 10, 29, 4, 0, 0)))).toBe(false);
	});

	test('new year chat is the first hour of January 1st Beijing time', () => {
		expect(isAgentNewYearChat(beijing(2027, 1, 1, 0, 0, 0))).toBe(true);
		expect(isAgentNewYearChat(beijing(2027, 1, 1, 0, 59, 59))).toBe(true);
		expect(isAgentNewYearChat(beijing(2027, 1, 1, 1, 0, 0))).toBe(false);
		expect(isAgentNewYearChat(beijing(2026, 12, 31, 23, 59, 59))).toBe(false);
		// 16:30 UTC on Dec 31 is already 00:30 on Jan 1 in Beijing.
		expect(isAgentNewYearChat(new Date(Date.UTC(2026, 11, 31, 16, 30, 0)))).toBe(true);
	});

	test('veteran session needs 100 full days', () => {
		const created = beijing(2026, 1, 1, 12);
		expect(isAgentVeteranSession(created, new Date(created.getTime() + 100 * 86400_000 - 1))).toBe(false);
		expect(isAgentVeteranSession(created, new Date(created.getTime() + 100 * 86400_000))).toBe(true);
	});

	test('day key follows the Beijing date and rolls over at Beijing midnight', () => {
		expect(beijingDayKey(beijing(2026, 11, 29, 23, 59, 59))).toBe('20261129');
		expect(beijingDayKey(beijing(2026, 11, 30, 0, 0, 0))).toBe('20261130');
		expect(beijingDayKey(new Date(Date.UTC(2026, 10, 29, 16, 0, 0)))).toBe('20261130');
	});

	test('counter TTL outlives the Beijing day by an hour margin', () => {
		expect(secondsUntilBeijingDayEnd(beijing(2026, 11, 29, 23, 59, 0))).toBe(60 + 3600);
		expect(secondsUntilBeijingDayEnd(beijing(2026, 11, 29, 0, 0, 0))).toBe(86400 + 3600);
	});
});

describe('credit-low threshold crossing', () => {
	test('fires only when the balance crosses from at-or-above to below the threshold', () => {
		expect(AGENT_CREDIT_LOW_THRESHOLD).toBe(0.5);
		expect(crossedCreditLowThreshold(10, 0.4)).toBe(true);
		expect(crossedCreditLowThreshold(0.5, 0.49)).toBe(true);
		expect(crossedCreditLowThreshold(1.2, -0.3)).toBe(true);
	});

	test('does not fire for balances that were already below the threshold', () => {
		expect(crossedCreditLowThreshold(0.3, 0.1)).toBe(false);
		expect(crossedCreditLowThreshold(0, -1)).toBe(false);
		expect(crossedCreditLowThreshold(-2, -3)).toBe(false);
	});

	test('does not fire while the balance stays at or above the threshold', () => {
		expect(crossedCreditLowThreshold(10, 9)).toBe(false);
		expect(crossedCreditLowThreshold(1, 0.5)).toBe(false);
	});

	test('tolerates floating point noise when the pre-deduction balance is reconstructed', () => {
		// 0.7 - 0.2 reconstructs to 0.49999999999999994 + 0.2 style drift around the line
		const after = 0.3;
		const cost = 0.2;
		expect(crossedCreditLowThreshold(after + cost - 1e-12, after)).toBe(true);
	});

	test('ignores non-finite balances', () => {
		expect(crossedCreditLowThreshold(Number.NaN, 0)).toBe(false);
		expect(crossedCreditLowThreshold(1, Number.POSITIVE_INFINITY)).toBe(false);
	});
});

describe('cumulative tiers', () => {
	test('tiers are ascending so grant order equals notification order', () => {
		for (const tiers of [AGENT_CHAT_TIERS, AGENT_IMAGE_TIERS]) {
			const counts = tiers.map(t => t.count);
			expect(counts).toEqual([...counts].sort((a, b) => a - b));
		}
	});

	test('reaching a tier also reaches every lower tier', () => {
		expect(tiersReached(AGENT_CHAT_TIERS, 0).map(t => t.type)).toEqual([]);
		expect(tiersReached(AGENT_CHAT_TIERS, 1).map(t => t.type)).toEqual(['agentFirstChat']);
		expect(tiersReached(AGENT_CHAT_TIERS, 100).map(t => t.type)).toEqual(['agentFirstChat', 'agentChat100']);
		expect(tiersReached(AGENT_CHAT_TIERS, 5000).map(t => t.type)).toEqual(['agentFirstChat', 'agentChat100', 'agentChat1000']);
	});

	test('pending tiers skip the ones already held', () => {
		expect(pendingTiers(AGENT_CHAT_TIERS, new Set(['agentFirstChat'])).map(t => t.type)).toEqual(['agentChat100', 'agentChat1000']);
		expect(pendingTiers(AGENT_CHAT_TIERS, new Set(['agentFirstChat', 'agentChat100', 'agentChat1000']))).toEqual([]);
	});
});

function createAgentService(opts: { claimed?: string[]; count?: number; redisEval?: (script: string, ...args: unknown[]) => unknown } = {}) {
	const achievements = { create: vi.fn(async () => {}) };
	const profiles = { findOne: vi.fn(async () => ({ achievements: (opts.claimed ?? []).map(name => ({ name, unlockedAt: 1 })) })) };
	const usageLogs = { countBy: vi.fn(async () => opts.count ?? 0) };
	const redis = { eval: vi.fn(async (script: string, ...args: unknown[]) => opts.redisEval ? opts.redisEval(script, ...args) : 1) };
	const service = new AgentAchievementService(profiles as never, usageLogs as never, redis as never, achievements as never);
	const granted = () => achievements.create.mock.calls.map(c => (c as unknown as [string, string])[1]);
	return { service, achievements, profiles, usageLogs, redis, granted };
}

const baseCtx = {
	userId: 'user-1',
	sessionId: 'session-1',
	characterId: 'char-1',
	sessionCreatedAt: beijing(2026, 11, 29, 12),
	at: beijing(2026, 11, 29, 12),
};

describe('AgentAchievementService.onChatReplied', () => {
	test('the first visible reply grants "agentFirstChat" only', async () => {
		const { service, granted, usageLogs } = createAgentService({ count: 1 });
		await service.onChatReplied(baseCtx);
		expect(granted()).toEqual(['agentFirstChat']);
		expect(usageLogs.countBy).toHaveBeenCalledWith({ userId: 'user-1', usageKind: 'chat', status: 'success' });
	});

	test('does not count again once every chat tier is held', async () => {
		const { service, granted, usageLogs } = createAgentService({ claimed: ['agentFirstChat', 'agentChat100', 'agentChat1000'], count: 9999 });
		await service.onChatReplied(baseCtx);
		expect(usageLogs.countBy).not.toHaveBeenCalled();
		expect(granted()).toEqual([]);
	});

	test('catches up on skipped tiers for existing users', async () => {
		const { service, granted } = createAgentService({ count: 150 });
		await service.onChatReplied(baseCtx);
		expect(granted()).toEqual(['agentFirstChat', 'agentChat100']);
	});

	test('time-of-day achievements are judged at the moment the user message arrived', async () => {
		const { service, granted } = createAgentService({ claimed: ['agentFirstChat'], count: 5 });
		await service.onChatReplied({ ...baseCtx, at: beijing(2026, 11, 29, 3, 30) });
		expect(granted()).toEqual(['agentMidnightChat']);
	});

	test('new year chat and veteran session are granted independently', async () => {
		const { service, granted } = createAgentService({ claimed: ['agentFirstChat'], count: 5 });
		await service.onChatReplied({ ...baseCtx, at: beijing(2027, 1, 1, 0, 10), sessionCreatedAt: beijing(2026, 6, 1) });
		expect(granted()).toEqual(['agentNewYearChat', 'agentVeteranSession']);
	});

	test('marathon needs 100 replies in one session on one Beijing day', async () => {
		const below = createAgentService({ claimed: ['agentFirstChat'], count: 5, redisEval: (script, ...args) => script.includes('INCR') ? 99 : 1 });
		await below.service.onChatReplied(baseCtx);
		expect(below.granted()).not.toContain('agentChatMarathon');

		const reached = createAgentService({ claimed: ['agentFirstChat'], count: 5, redisEval: (script, ...args) => script.includes('INCR') ? 100 : 1 });
		await reached.service.onChatReplied(baseCtx);
		expect(reached.granted()).toContain('agentChatMarathon');
		const incrCall = reached.redis.eval.mock.calls.find(c => String(c[0]).includes('INCR'))!;
		expect(incrCall[2]).toBe('agent:achv:turns:session-1:20261129');
		expect(incrCall[3]).toBe(secondsUntilBeijingDayEnd(baseCtx.at));
	});

	test('many characters needs 5 distinct characters on one Beijing day', async () => {
		const reached = createAgentService({ claimed: ['agentFirstChat'], count: 5, redisEval: script => script.includes('SADD') ? 5 : 1 });
		await reached.service.onChatReplied(baseCtx);
		expect(reached.granted()).toContain('agentManyCharacters');
		const saddCall = reached.redis.eval.mock.calls.find(c => String(c[0]).includes('SADD'))!;
		expect(saddCall[2]).toBe('agent:achv:chars:user-1:20261129');
		expect(saddCall[3]).toBe('char-1');

		const below = createAgentService({ claimed: ['agentFirstChat'], count: 5, redisEval: script => script.includes('SADD') ? 4 : 1 });
		await below.service.onChatReplied(baseCtx);
		expect(below.granted()).not.toContain('agentManyCharacters');
	});

	test('skips counters for achievements already held', async () => {
		const { service, redis } = createAgentService({ claimed: ['agentFirstChat', 'agentChatMarathon', 'agentManyCharacters'], count: 5 });
		await service.onChatReplied(baseCtx);
		expect(redis.eval).not.toHaveBeenCalled();
	});

	test('a failing check never prevents the others and never rejects', async () => {
		const { service, granted } = createAgentService({
			claimed: ['agentFirstChat'],
			count: 5,
			redisEval: () => { throw new Error('redis down'); },
		});
		await expect(service.onChatReplied({ ...baseCtx, at: beijing(2026, 11, 29, 4, 0) })).resolves.toBeUndefined();
		expect(granted()).toEqual(['agentMidnightChat']);
	});

	test('a profile lookup failure resolves quietly', async () => {
		const { service, profiles, achievements } = createAgentService();
		profiles.findOne.mockRejectedValueOnce(new Error('db down'));
		await expect(service.onChatReplied(baseCtx)).resolves.toBeUndefined();
		expect(achievements.create).not.toHaveBeenCalled();
	});
});

describe('AgentAchievementService other triggers', () => {
	test('image tiers count only successful image generations', async () => {
		const { service, granted, usageLogs } = createAgentService({ count: 100 });
		await service.onImageGenerated('user-1');
		expect(usageLogs.countBy).toHaveBeenCalledWith({ userId: 'user-1', usageKind: 'image_generation', status: 'success' });
		expect(granted()).toEqual(['agentImage1', 'agentImage100']);
	});

	test('credit low is granted only on a crossing', async () => {
		const crossing = createAgentService();
		await crossing.service.onCreditDeducted('user-1', 1.2, 0.4);
		expect(crossing.granted()).toEqual(['agentCreditLow']);

		const alreadyLow = createAgentService();
		await alreadyLow.service.onCreditDeducted('user-1', 0.3, 0.1);
		expect(alreadyLow.achievements.create).not.toHaveBeenCalled();
	});

	test('grant swallows downstream failures', async () => {
		const { service, achievements } = createAgentService();
		achievements.create.mockRejectedValueOnce(new Error('boom'));
		await expect(service.grant('user-1', 'agentAbort')).resolves.toBeUndefined();
	});
});

describe('AchievementService.create', () => {
	function createService(affected: number) {
		const qb = {
			update: vi.fn().mockReturnThis(),
			set: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			andWhere: vi.fn().mockReturnThis(),
			setParameters: vi.fn().mockReturnThis(),
			execute: vi.fn(async () => ({ affected })),
		};
		const notifications = { createNotification: vi.fn() };
		const service = new AchievementService({ createQueryBuilder: () => qb } as never, notifications as never);
		return { service, qb, notifications };
	}

	test('appends atomically with one conditional UPDATE and notifies', async () => {
		const { service, qb, notifications } = createService(1);
		await service.create('user-1', 'agentAbort');
		expect(qb.execute).toHaveBeenCalledTimes(1);
		const patch = (qb.set.mock.calls[0]![0] as { achievements: () => string }).achievements();
		expect(patch).toContain('"achievements" ||');
		expect(qb.andWhere.mock.calls[0]![0]).toContain('@>');
		expect(qb.setParameters).toHaveBeenCalledWith(expect.objectContaining({ name: 'agentAbort' }));
		expect(notifications.createNotification).toHaveBeenCalledWith('user-1', 'achievementEarned', { achievement: 'agentAbort' });
	});

	test('stays silent when the achievement is already held', async () => {
		const { service, notifications } = createService(0);
		await service.create('user-1', 'agentAbort');
		expect(notifications.createNotification).not.toHaveBeenCalled();
	});

	test('ignores unknown names without touching the database', async () => {
		const { service, qb } = createService(1);
		await service.create('user-1', 'notAnAchievement' as never);
		expect(qb.execute).not.toHaveBeenCalled();
	});
});

describe('agent achievement registry', () => {
	const agentTypes = ACHIEVEMENT_TYPES.filter(t => t.startsWith('agent'));

	test('every agent achievement is registered exactly once', () => {
		expect(new Set(ACHIEVEMENT_TYPES).size).toBe(ACHIEVEMENT_TYPES.length);
		expect(agentTypes).toHaveLength(23);
	});

	test.each(['ja-JP', 'zh-CN', 'en-US'])('%s locale has a title and description for every achievement', lang => {
		const file = fileURLToPath(new URL(`../../../../locales/${lang}.yml`, import.meta.url));
		const yaml = loadYaml(readFileSync(file, 'utf-8')) as { _achievements: { _types: Record<string, { title?: string; description?: string; flavor?: string }> } };
		for (const type of ACHIEVEMENT_TYPES) {
			const entry = yaml._achievements._types[`_${type}`];
			expect(entry?.title, `${lang} ${type} title`).toBeTruthy();
			expect(entry?.description, `${lang} ${type} description`).toBeTruthy();
		}
	});

	test('frontend badge table covers every achievement', () => {
		const file = fileURLToPath(new URL('../../../frontend/src/utility/achievements.ts', import.meta.url));
		const src = readFileSync(file, 'utf-8');
		const typesBlock = src.slice(src.indexOf('export const ACHIEVEMENT_TYPES'), src.indexOf('export const ACHIEVEMENT_BADGES'));
		const badgesBlock = src.slice(src.indexOf('export const ACHIEVEMENT_BADGES'));
		for (const type of ACHIEVEMENT_TYPES) {
			expect(typesBlock, `frontend ACHIEVEMENT_TYPES ${type}`).toContain(`'${type}'`);
			expect(badgesBlock, `frontend ACHIEVEMENT_BADGES ${type}`).toContain(`'${type}': {`);
		}
	});
});
