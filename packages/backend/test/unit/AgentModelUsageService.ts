/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest';
import { AgentModelUsageService } from '@/core/AgentModelUsageService.js';
import { AgentService } from '@/core/AgentService.js';
import { MiAgentModelUsageLog } from '@/models/AgentModelUsageLog.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import type { MiMeta } from '@/models/Meta.js';

/** dailyFreeQuota=2 的按次计费模型（id 不能以 BYOK 前缀 u 开头） */
const instance = {
	agentLlmModels: [{
		id: 'model-a',
		name: 'Model A',
		baseUrl: 'https://example.com',
		apiKey: 'sk-test',
		apiModelName: 'model-a',
		maxContextTokens: 8192,
		maxOutputTokensPerCall: 2048,
		costPerCall: 1,
		billingMode: 'per_call',
		dailyFreeQuota: 2,
	}],
} as unknown as MiMeta;

type ServiceOptions = {
	/** Lua INCR 返回值（当日已用计数 + 1） */
	evalResult?: number;
	/** 结算条件更新命中行数（0 表示日志已被结算过） */
	updateAffected?: number;
	/** 事务失败（模拟 DB 故障） */
	txError?: Error;
	/** 扣费后事务内读到的余额；缺省为 100 */
	balanceAfter?: number;
};

function createService(opts: ServiceOptions = {}) {
	const updates: Array<[unknown, unknown, Record<string, unknown>]> = [];
	const em = {
		update: vi.fn(async (target: unknown, criteria: unknown, patch: Record<string, unknown>) => {
			updates.push([target, criteria, patch]);
			return { affected: opts.updateAffected ?? 1, raw: [], generatedMaps: [] };
		}),
		decrement: vi.fn(async () => ({ affected: 1, raw: [], generatedMaps: [] })),
		findOne: vi.fn(async () => ({ agentCreditBalance: opts.balanceAfter ?? 100 })),
	};
	const achievements = {
		onCreditDeducted: vi.fn(async () => undefined),
		onImageGenerated: vi.fn(async () => undefined),
	};
	const db = {
		transaction: vi.fn(async (cb: (em: unknown) => Promise<unknown>) => {
			if (opts.txError) throw opts.txError;
			return await cb(em);
		}),
	};
	const redis = {
		eval: vi.fn(async (..._args: unknown[]) => opts.evalResult ?? 1),
		decr: vi.fn(async () => 0),
		incr: vi.fn(async () => 1),
		get: vi.fn(async () => null),
		zrem: vi.fn(async () => 1),
	};
	const service = new AgentModelUsageService(
		{ insertOne: vi.fn(async (row: Record<string, unknown>) => row) } as never,
		{} as never,
		redis as never,
		db as never,
		{ gen: vi.fn(() => 'log-id') } as never,
		{ getUserFacingModelCostPerCall: vi.fn(() => 1) } as never,
		achievements as never,
	);
	return { service, redis, em, db, updates, achievements };
}

function createLog(): MiAgentModelUsageLog {
	return {
		id: 'log-1',
		requestedAt: new Date('2026-09-21T04:00:00.000Z'),
		completedAt: null,
		durationMs: null,
		userId: 'user-1',
		sessionId: null,
		characterId: null,
		dialogueStyleId: null,
		modelId: 'model-a',
		modelApiName: 'model-a',
		usageKind: 'chat',
		status: 'pending',
		errorCode: null,
		cost: 0,
		promptTokens: null,
		completionTokens: null,
	} as MiAgentModelUsageLog;
}

describe('AgentModelUsageService report exclusions', () => {
	test('excludes rewards and compensation from model call totals', async () => {
		const qb = {
			select: vi.fn().mockReturnThis(),
			addSelect: vi.fn().mockReturnThis(),
			where: vi.fn().mockReturnThis(),
			andWhere: vi.fn().mockReturnThis(),
			groupBy: vi.fn().mockReturnThis(),
			getRawMany: async () => [],
			getRawOne: async () => ({}),
		};
		const service = new AgentModelUsageService({ createQueryBuilder: () => qb } as never,
			{} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
		const since = new Date('2026-10-01');
		await service.aggregateByModel({ since });
		expect(qb.andWhere).toHaveBeenCalledTimes(1);
		for (const call of qb.andWhere.mock.calls) {
			expect(call).toEqual(['log.usageKind NOT IN (:...nonModelKinds)', {
				nonModelKinds: expect.arrayContaining(['checkin', 'admin_reward', 'admin_compensation', 'credit_migration']),
			}]);
		}
	});
});

describe('AgentModelUsageService finishLog atomicity', () => {
	beforeEach(() => {
		vi.useFakeTimers().setSystemTime(new Date('2026-09-21T04:00:00.000Z'));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test.each([
		['per_call', 'success', 2, true, 1],
		['per_call', 'success', 2, false, 1],
		['per_call', 'aborted', 2, false, 1],
		['per_call', 'success', 5, true, 1],
		['usage', 'success', 2, true, 2],
		['usage', 'success', 5, true, 1],
		['usage', 'success', 2, false, 2],
		['usage', 'success', 5, false, 1],
	] as const)('%s / %s / UTC hour %i / usage %s: charges %s', async (billingMode, status, hour, withUsage, expectedCost) => {
		vi.setSystemTime(new Date(Date.UTC(2026, 9, 17, hour)));
		const pricedInstance = {
			...instance,
			agentLlmModels: [{
				...instance.agentLlmModels![0]!,
				billingMode,
				dailyFreeQuota: 0,
				peakPriceMultiplier: 2,
				pricePerMillionInputCacheHitTokens: 1,
				pricePerMillionInputCacheMissTokens: 1,
				pricePerMillionOutputTokens: 1,
			}],
		};
		const { service, em, updates } = createService();
		const log = createLog();

		await service.finishLog(log, pricedInstance, {
			status,
			...(withUsage ? { promptTokens: 500_000, completionTokens: 500_000 } : {}),
		});

		expect(log.cost).toBe(expectedCost);
		expect(updates[0]![2]).toMatchObject({ status, cost: expectedCost });
		expect(em.decrement).toHaveBeenCalledTimes(1);
		expect(em.decrement).toHaveBeenCalledWith(MiUserProfile, { userId: log.userId }, 'agentCreditBalance', expectedCost);
	});

	test('paid call: settles log and decrements balance in the same transaction', async () => {
		const { service, redis, em, updates } = createService({ evalResult: 3 });

		const log = createLog();
		await service.finishLog(log, instance, { status: 'success', costOverride: 5 });

		// 超出免费额度：INCR 后回滚计数
		expect(redis.eval).toHaveBeenCalledTimes(1);
		expect(redis.decr).toHaveBeenCalledTimes(1);
		// 条件结算：仅 status='pending' 的日志命中
		expect(updates.length).toBe(1);
		expect(updates[0]![0]).toBe(MiAgentModelUsageLog);
		expect(updates[0]![1]).toEqual({ id: 'log-1', status: 'pending' });
		expect(updates[0]![2]).toMatchObject({ status: 'success', cost: 5 });
		expect(em.decrement).toHaveBeenCalledWith(MiUserProfile, { userId: 'user-1' }, 'agentCreditBalance', 5);
		expect(log.cost).toBe(5);
	});

	test('free-quota call: no charge, free snapshot persisted, no compensation', async () => {
		const { service, redis, em, updates } = createService({ evalResult: 1 });

		const log = createLog();
		await service.finishLog(log, instance, { status: 'success', costOverride: 5 });

		expect(log.cost).toBe(0);
		expect(log.usedFreeQuota).toBe(true);
		expect(log.freeQuotaUsedAtCall).toBe(1);
		expect(log.freeQuotaTotalAtCall).toBe(2);
		expect(updates[0]![2]).toMatchObject({ cost: 0, usedFreeQuota: true, freeQuotaTotalAtCall: 2 });
		expect(em.decrement).not.toHaveBeenCalled();
		expect(redis.decr).not.toHaveBeenCalled();
		// INCR 与 EXPIRE 必须在同一段 Lua 中原子执行
		const script = String(redis.eval.mock.calls[0]![0]);
		expect(script).toContain("redis.call('INCR', KEYS[1])");
		expect(script).toContain("redis.call('EXPIRE', KEYS[1], ARGV[1])");
		expect(redis.eval.mock.calls[0]![1]).toBe(1);
		expect(redis.eval.mock.calls[0]![2]).toBe('agent:freeQuota:user-1:model-a:20260921');
	});

	test('retry on an already-settled log: no double charge and the taken free slot is returned', async () => {
		const { service, redis, em } = createService({ evalResult: 1, updateAffected: 0 });

		const log = createLog();
		await service.finishLog(log, instance, { status: 'success', costOverride: 5 });

		expect(em.decrement).not.toHaveBeenCalled();
		// 免费额度位补偿归还
		expect(redis.decr).toHaveBeenCalledTimes(1);
	});

	test('db failure after consuming a free slot: rejects and compensates the quota', async () => {
		const { service, redis, em } = createService({ evalResult: 1, txError: new Error('db down') });

		const log = createLog();
		await expect(service.finishLog(log, instance, { status: 'success', costOverride: 5 })).rejects.toThrow('db down');

		expect(log).toMatchObject({ status: 'pending', cost: 0, completedAt: null });
		expect(log.usedFreeQuota).not.toBe(true);
		expect(em.decrement).not.toHaveBeenCalled();
		expect(redis.decr).toHaveBeenCalledTimes(1);

		const retry = createService({ evalResult: 3 });
		await retry.service.finishLog(log, instance, { status: 'success', costOverride: 5 });
		expect(retry.updates[0]![2]).toMatchObject({ cost: 5, usedFreeQuota: false, freeQuotaUsedAtCall: null, freeQuotaTotalAtCall: null });
		expect(log).toMatchObject({ status: 'success', cost: 5, usedFreeQuota: false });
	});

	describe('achievement hooks', () => {
		test('a paid call reports the balance around its own deduction', async () => {
			const { service, achievements } = createService({ evalResult: 3, balanceAfter: 0.4 });
			await service.finishLog(createLog(), instance, { status: 'success', costOverride: 5 });
			expect(achievements.onCreditDeducted).toHaveBeenCalledWith('user-1', 5.4, 0.4);
		});

		test('a free-quota call deducts nothing and reports nothing', async () => {
			const { service, achievements } = createService({ evalResult: 1 });
			await service.finishLog(createLog(), instance, { status: 'success', costOverride: 5 });
			expect(achievements.onCreditDeducted).not.toHaveBeenCalled();
		});

		test('a duplicate settlement reports nothing', async () => {
			const { service, achievements } = createService({ evalResult: 3, updateAffected: 0 });
			await service.finishLog(createLog(), instance, { status: 'success', costOverride: 5 });
			expect(achievements.onCreditDeducted).not.toHaveBeenCalled();
			expect(achievements.onImageGenerated).not.toHaveBeenCalled();
		});

		test('a failed call reports nothing', async () => {
			const { service, achievements } = createService();
			await service.finishLog(createLog(), instance, { status: 'failed', errorCode: 'X' });
			expect(achievements.onCreditDeducted).not.toHaveBeenCalled();
			expect(achievements.onImageGenerated).not.toHaveBeenCalled();
		});

		test('non-model credits never count', async () => {
			const { service, achievements } = createService({ evalResult: 3, balanceAfter: 0.1 });
			const log = { ...createLog(), usageKind: 'admin_compensation' } as MiAgentModelUsageLog;
			await service.finishLog(log, instance, { status: 'success', costOverride: 5 });
			expect(achievements.onCreditDeducted).not.toHaveBeenCalled();
		});

		test('a successful image generation reports once, an aborted one does not', async () => {
			const success = createService({ evalResult: 3 });
			await success.service.finishLog({ ...createLog(), usageKind: 'image_generation' } as MiAgentModelUsageLog, instance, { status: 'success', costOverride: 1 });
			expect(success.achievements.onImageGenerated).toHaveBeenCalledWith('user-1');

			const aborted = createService({ evalResult: 3 });
			await aborted.service.finishLog({ ...createLog(), usageKind: 'image_generation' } as MiAgentModelUsageLog, instance, { status: 'aborted' });
			expect(aborted.achievements.onImageGenerated).not.toHaveBeenCalled();
		});

		test('a failing achievement service cannot break settlement', async () => {
			const { service, achievements } = createService({ evalResult: 3, balanceAfter: 0.1 });
			achievements.onCreditDeducted.mockRejectedValueOnce(new Error('achievement down'));
			const log = createLog();
			await expect(service.finishLog(log, instance, { status: 'success', costOverride: 5 })).resolves.toBeUndefined();
			expect(log.status).toBe('success');
		});
	});

	test('failed call: no quota interaction, no charge', async () => {
		const { service, redis, em, updates } = createService();

		const log = createLog();
		await service.finishLog(log, instance, { status: 'failed', errorCode: 'X' });

		expect(redis.eval).not.toHaveBeenCalled();
		expect(em.decrement).not.toHaveBeenCalled();
		expect(updates[0]![2]).toMatchObject({ status: 'failed', cost: 0, errorCode: 'X' });
	});
});

describe('AgentModelUsageService default model resolution in prechecks', () => {
	function createPrecheckService(opts: { balance?: number; freeUsed?: string | null } = {}) {
		const userProfilesRepository = {
			findOneBy: vi.fn(async () => ({ agentCreditBalance: opts.balance ?? 0 })),
		};
		const redis = {
			get: vi.fn(async () => opts.freeUsed ?? null),
		};
		const realAgentService = Object.create(AgentService.prototype) as AgentService;
		const service = new AgentModelUsageService(
			{} as never,
			userProfilesRepository as never,
			redis as never,
			{} as never,
			{ gen: vi.fn(() => 'log-id') } as never,
			realAgentService,
				{} as never,
		);
		return { service, userProfilesRepository, redis };
	}

	test('modelId === null on per_call default model preserves dailyFreeQuota and checks balance after exhaustion', async () => {
		const meta = {
			agentDefaultModelId: 'model-a',
			agentLlmModels: instance.agentLlmModels,
		} as unknown as MiMeta;

		const withQuota = createPrecheckService({ balance: 0, freeUsed: '1' });
		await expect(withQuota.service.hasFreeQuotaRemaining('user-1', null, meta)).resolves.toBe(true);
		await expect(withQuota.service.canAffordModelCall(meta, null, 'user-1')).resolves.toBe(true);
		expect(withQuota.redis.get).toHaveBeenCalledWith(expect.stringContaining(':user-1:model-a:'));

		const exhaustedLowBalance = createPrecheckService({ balance: 0.5, freeUsed: '2' });
		await expect(exhaustedLowBalance.service.hasFreeQuotaRemaining('user-1', null, meta)).resolves.toBe(false);
		await expect(exhaustedLowBalance.service.canAffordModelCall(meta, null, 'user-1')).resolves.toBe(false);

		const exhaustedSufficient = createPrecheckService({ balance: 1, freeUsed: '2' });
		await expect(exhaustedSufficient.service.canAffordModelCall(meta, null, 'user-1')).resolves.toBe(true);
	});

	test('modelId === null on usage default model enforces positive balance even when agentDefaultModelId is unset', async () => {
		const usageInstance = {
			agentDefaultModelId: null,
			agentLlmModels: [{
				...instance.agentLlmModels![0]!,
				id: 'usage-first',
				billingMode: 'usage',
				costPerCall: 0,
				dailyFreeQuota: 0,
				pricePerMillionInputCacheHitTokens: 0.1,
				pricePerMillionInputCacheMissTokens: 1,
				pricePerMillionOutputTokens: 2,
			}],
		} as unknown as MiMeta;

		const zeroBalance = createPrecheckService({ balance: 0 });
		await expect(zeroBalance.service.canAffordModelCall(usageInstance, null, 'user-1')).resolves.toBe(false);

		const negativeBalance = createPrecheckService({ balance: -0.5 });
		await expect(negativeBalance.service.canAffordModelCall(usageInstance, null, 'user-1')).resolves.toBe(false);

		const positiveBalance = createPrecheckService({ balance: 0.01 });
		await expect(positiveBalance.service.canAffordModelCall(usageInstance, null, 'user-1')).resolves.toBe(true);
	});

	test('BYOK modelId bypasses prechecks without querying Redis or balance', async () => {
		const { service, userProfilesRepository, redis } = createPrecheckService({ balance: 0 });
		await expect(service.canAffordModelCall(instance, 'u123456', 'user-1')).resolves.toBe(true);
		expect(redis.get).not.toHaveBeenCalled();
		expect(userProfilesRepository.findOneBy).not.toHaveBeenCalled();
	});
});

describe('AgentModelUsageService inflight cap', () => {
	const params = { userId: 'user-1', modelId: 'model-a', modelApiName: 'model-a', usageKind: 'chat' as const };

	test('rejects startLog when the per-user inflight slots are full', async () => {
		const { service, redis } = createService({ evalResult: 0 });
		await expect(service.startLog(params)).rejects.toMatchObject({ code: 'AGENT_TOO_MANY_INFLIGHT_CALLS' });
		expect(redis.eval).toHaveBeenCalledTimes(1);
	});

	test('does not track non-user-initiated kinds', async () => {
		const { service, redis } = createService({ evalResult: 0 });
		await expect(service.startLog({ ...params, usageKind: 'compression' })).resolves.toBeDefined();
		expect(redis.eval).not.toHaveBeenCalled();
	});

	test('finishLog releases the inflight slot', async () => {
		const { service, redis } = createService();
		const log = createLog();
		await service.finishLog(log, {} as MiMeta, { status: 'failed' });
		expect(redis.zrem).toHaveBeenCalledWith('agent:inflight:user-1', 'log-1');
	});
});
