/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { vi, describe, test, expect, beforeEach, afterEach } from 'vitest';
import { AgentModelUsageService } from '@/core/AgentModelUsageService.js';
import SuccessRatesEndpoint from '@/server/api/endpoints/agents/models/success-rates.js';
import UsageStatsEndpoint from '@/server/api/endpoints/agents/models/usage-stats.js';
import FreeQuotaEndpoint from '@/server/api/endpoints/agents/models/free-quota.js';
import ImageModelsListEndpoint from '@/server/api/endpoints/agents/images/models/list.js';
import type { MiMeta } from '@/models/Meta.js';
import type { MiLocalUser } from '@/models/User.js';

function createMockRedis() {
	const store = new Map<string, string>();
	const setCalls: Array<{ key: string; value: string; exFlag?: string; ttl?: number }> = [];
	const get = vi.fn(async (key: string) => store.get(key) ?? null);
	const set = vi.fn(async (key: string, value: string, exFlag?: string, ttl?: number) => {
		store.set(key, value);
		setCalls.push({ key, value, exFlag, ttl });
		return 'OK';
	});
	const mget = vi.fn(async (...keys: string[]) => keys.map(k => store.get(k) ?? null));
	return { store, setCalls, get, set, mget };
}

type CapturedQbCall = {
	selects: unknown[][];
	wheres: unknown[][];
	andWheres: unknown[][];
	groupBys: unknown[][];
};

function createServiceWithQb(getRawManyImpl: (callIndex: number, captured: CapturedQbCall) => Promise<unknown[]>) {
	const redis = createMockRedis();
	const capturedCalls: CapturedQbCall[] = [];
	let callIndex = 0;

	const createQueryBuilder = vi.fn(() => {
		const idx = callIndex++;
		const captured: CapturedQbCall = {
			selects: [],
			wheres: [],
			andWheres: [],
			groupBys: [],
		};
		capturedCalls.push(captured);
		const qb = {
			select: vi.fn((...args: unknown[]) => {
				captured.selects.push(args);
				return qb;
			}),
			addSelect: vi.fn((...args: unknown[]) => {
				captured.selects.push(args);
				return qb;
			}),
			where: vi.fn((...args: unknown[]) => {
				captured.wheres.push(args);
				return qb;
			}),
			andWhere: vi.fn((...args: unknown[]) => {
				captured.andWheres.push(args);
				return qb;
			}),
			groupBy: vi.fn((...args: unknown[]) => {
				captured.groupBys.push(args);
				return qb;
			}),
			getRawMany: vi.fn(() => getRawManyImpl(idx, captured)),
		};
		return qb;
	});

	const service = new AgentModelUsageService(
		{ createQueryBuilder } as never,
		{} as never,
		redis as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
	);

	return { service, redis, createQueryBuilder, capturedCalls };
}

const fakeAgentService = {
	assertAgentsEnabled: vi.fn(),
} as never;

async function flushMicrotasks(rounds = 8): Promise<void> {
	for (let i = 0; i < rounds; i++) {
		await Promise.resolve();
	}
}

describe('AgentModelUsageService lightweight aggregation & concurrency gate', () => {
	test('aggregateModelSuccessAndUsage avoids distinct user and duration aggregates and applies filters', async () => {
		const { service, capturedCalls } = createServiceWithQb(async () => [
			{ modelId: 'm-1', total: 10, success: 8, failed: 1, aborted: 1 },
		]);

		const since = new Date('2026-12-01T00:00:00.000Z');
		const until = new Date('2026-12-02T00:00:00.000Z');
		const rows = await service.aggregateModelSuccessAndUsage({
			since,
			until,
			userId: 'user-1',
			includeByok: false,
		});

		expect(rows).toEqual([
			{ modelId: 'm-1', total: 10, success: 8, failed: 1, aborted: 1 },
		]);

		const captured = capturedCalls[0]!;
		const selectSql = captured.selects.map(args => String(args[0])).join(' ');
		expect(selectSql).not.toMatch(/DISTINCT/i);
		expect(selectSql).not.toMatch(/AVG\s*\(/i);
		expect(captured.andWheres).toEqual(expect.arrayContaining([
			['log.usageKind NOT IN (:...nonModelKinds)', {
				nonModelKinds: expect.arrayContaining(['checkin', 'admin_reward', 'admin_compensation', 'credit_migration']),
			}],
			['log.modelId IS NOT NULL'],
			['log.userId = :uid', { uid: 'user-1' }],
			['log.requestedAt < :until', { until }],
			['log.modelId NOT LIKE :byokPrefix', { byokPrefix: 'u%' }],
		]));
	});

	test('concurrency gate caps active queries at 2 per process and releases slots on error', async () => {
		let active = 0;
		let maxActive = 0;
		const resolvers: Array<{ resolve: (rows: unknown[]) => void; reject: (err: Error) => void }> = [];

		const { service } = createServiceWithQb(idx => new Promise((resolve, reject) => {
			active++;
			maxActive = Math.max(maxActive, active);
			resolvers[idx] = {
				resolve: (rows) => {
					active--;
					resolve(rows);
				},
				reject: (err) => {
					active--;
					reject(err);
				},
			};
		}));

		const since = new Date('2026-12-01T00:00:00.000Z');
		const p0 = service.aggregateModelSuccessAndUsage({ since });
		const p1 = service.aggregateModelSuccessAndUsage({ since });
		const p2 = service.aggregateModelSuccessAndUsage({ since });
		const p3 = service.aggregateModelSuccessAndUsage({ since });
		const p4 = service.aggregateModelSuccessAndUsage({ since });

		await flushMicrotasks();
		expect(active).toBe(2);
		expect(maxActive).toBe(2);
		expect(resolvers.filter(Boolean)).toHaveLength(2);

		resolvers[0]!.reject(new Error('boom'));
		await expect(p0).rejects.toThrow('boom');
		await flushMicrotasks();
		expect(maxActive).toBe(2);
		expect(resolvers.filter(Boolean)).toHaveLength(3);

		resolvers[1]!.resolve([{ modelId: 'm-1', total: 1, success: 1, failed: 0, aborted: 0 }]);
		await flushMicrotasks();
		expect(maxActive).toBe(2);
		expect(resolvers.filter(Boolean)).toHaveLength(4);

		resolvers[2]!.resolve([]);
		await flushMicrotasks();
		expect(resolvers.filter(Boolean)).toHaveLength(5);

		resolvers[3]!.resolve([]);
		resolvers[4]!.resolve([]);

		await expect(Promise.all([p1, p2, p3, p4])).resolves.toHaveLength(4);
		expect(active).toBe(0);
	});
});

describe('agents/models/success-rates caching and coalescing', () => {
	beforeEach(() => {
		vi.useFakeTimers().setSystemTime(new Date('2026-12-07T12:34:45.000Z'));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('minute-aligns cache key, coalesces inflight calls, and caches in Redis for 60s', async () => {
		let resolveDb!: (rows: unknown[]) => void;
		const { service, redis, createQueryBuilder } = createServiceWithQb(
			() => new Promise(resolve => { resolveDb = resolve; }),
		);
		const endpoint = new SuccessRatesEndpoint(fakeAgentService, service);

		// Concurrent unaligned windowMs values quantize to the same 60-minute key.
		const req1 = endpoint.exec({ windowMs: 60 * 60 * 1000 }, { id: 'u1' } as MiLocalUser, null);
		const req2 = endpoint.exec({ windowMs: 60 * 60 * 1000 + 12_000 }, { id: 'u2' } as MiLocalUser, null);

		await Promise.resolve();
		expect(createQueryBuilder).toHaveBeenCalledTimes(1);

		resolveDb([
			{ modelId: 'm-alpha', total: 12, success: 11, failed: 1, aborted: 0 },
		]);

		const [res1, res2] = await Promise.all([req1, req2]);
		expect(res1).toEqual({
			windowMs: 3_600_000,
			rates: [{ modelId: 'm-alpha', total: 12, success: 11, failed: 1, aborted: 0 }],
		});
		expect(res2.rates).toEqual(res1.rates);

		const minuteMs = Math.floor(Date.now() / 60_000) * 60_000;
		expect(redis.setCalls).toHaveLength(1);
		expect(redis.setCalls[0]).toMatchObject({
			key: `agent:models:successRates:3600000:${minuteMs}`,
			exFlag: 'EX',
			ttl: 60,
		});

		// Subsequent request within the same minute hits Redis without DB query.
		const res3 = await endpoint.exec({}, { id: 'u3' } as MiLocalUser, null);
		expect(res3).toEqual(res1);
		expect(createQueryBuilder).toHaveBeenCalledTimes(1);
	});
});

describe('agents/models/usage-stats endpoint', () => {
	beforeEach(() => {
		vi.useFakeTimers().setSystemTime(new Date('2026-12-07T12:00:30.000Z'));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('caches shared siteUsage and per-user myUsage with expected TTLs, BYOK split, and inflight coalescing', async () => {
		let pendingResolvers: Array<() => void> = [];
		const { service, redis, createQueryBuilder, capturedCalls } = createServiceWithQb(async (_idx, captured) => {
			await new Promise<void>(resolve => pendingResolvers.push(resolve));
			const hasUser = captured.andWheres.some(w => String(w[0]).includes('log.userId = :uid'));
			if (hasUser) {
				return [
					{ modelId: 'm-chat', total: 4, success: 4, failed: 0, aborted: 0 },
					{ modelId: 'u-byok-1', total: 7, success: 7, failed: 0, aborted: 0 },
				];
			}
			return [
				{ modelId: 'm-chat', total: 42, success: 40, failed: 2, aborted: 0 },
				{ modelId: 'img-1', total: 5, success: 5, failed: 0, aborted: 0 },
			];
		});
		const endpoint = new UsageStatsEndpoint(fakeAgentService, service);

		// Two different users request default 24h simultaneously -> siteUsage coalesced to 1 query; myUsage 1 per user.
		const pA = endpoint.exec({}, { id: 'user-a' } as MiLocalUser, null);
		const pB = endpoint.exec({ window: '24h', includeMine: true }, { id: 'user-b' } as MiLocalUser, null);

		// Flush microtasks for Redis misses to queue DB queries and release gate slots until all 3 finish.
		await flushMicrotasks();
		expect(pendingResolvers.length).toBeGreaterThanOrEqual(2);
		while (pendingResolvers.length > 0) {
			const batch = pendingResolvers;
			pendingResolvers = [];
			for (const r of batch) r();
			await flushMicrotasks();
		}

		const [resA, resB] = await Promise.all([pA, pB]);
		expect(resA).toEqual({
			window: '24h',
			siteUsage: { 'm-chat': 42, 'img-1': 5 },
			myUsage: { 'm-chat': 4, 'u-byok-1': 7 },
		});
		expect(resB).toEqual(resA);
		// 1 siteUsage + 2 myUsage = 3 DB queries total (siteUsage was coalesced!).
		expect(createQueryBuilder).toHaveBeenCalledTimes(3);

		const siteCall = capturedCalls.find(c => !c.andWheres.some(w => String(w[0]).includes('userId')))!;
		expect(siteCall.andWheres).toContainEqual(['log.modelId NOT LIKE :byokPrefix', { byokPrefix: 'u%' }]);

		const myCall = capturedCalls.find(c => c.andWheres.some(w => String(w[0]).includes('userId')))!;
		expect(myCall.andWheres).not.toContainEqual(['log.modelId NOT LIKE :byokPrefix', { byokPrefix: 'u%' }]);

		expect(redis.setCalls).toEqual(expect.arrayContaining([
			expect.objectContaining({ key: 'agent:models:usageStats:site:24h', ttl: 60 }),
			expect.objectContaining({ key: 'agent:models:usageStats:user:user-a:24h', ttl: 60 }),
			expect.objectContaining({ key: 'agent:models:usageStats:user:user-b:24h', ttl: 60 }),
		]));
	});

	test('uses 180s TTL for 7d siteUsage and skips myUsage query when includeMine=false', async () => {
		const { service, redis, createQueryBuilder } = createServiceWithQb(async () => [
			{ modelId: 'm-chat', total: 100, success: 99, failed: 1, aborted: 0 },
		]);
		const endpoint = new UsageStatsEndpoint(fakeAgentService, service);

		const res = await endpoint.exec({ window: '7d', includeMine: false }, { id: 'user-a' } as MiLocalUser, null);
		expect(res).toEqual({
			window: '7d',
			siteUsage: { 'm-chat': 100 },
			myUsage: {},
		});
		expect(createQueryBuilder).toHaveBeenCalledTimes(1);
		expect(redis.setCalls).toEqual([
			expect.objectContaining({ key: 'agent:models:usageStats:site:7d', ttl: 180 }),
		]);
	});

	test('rejects invalid window via AJV schema', async () => {
		const { service } = createServiceWithQb(async () => []);
		const endpoint = new UsageStatsEndpoint(fakeAgentService, service);
		await expect(endpoint.exec({ window: '30d' }, { id: 'user-a' } as MiLocalUser, null)).rejects.toMatchObject({
			code: 'INVALID_PARAM',
		});
	});
});

describe('Batch Redis MGET for free quota endpoints', () => {
	beforeEach(() => {
		vi.useFakeTimers().setSystemTime(new Date('2026-12-07T04:00:00.000Z'));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test('free-quota endpoint fetches all active LLM quotas via a single Redis MGET', async () => {
		const { service, redis } = createServiceWithQb(async () => []);
		// 2026-12-07T04:00:00Z = 2026-12-07 12:00 Beijing -> dateKey 20261207
		redis.store.set('agent:freeQuota:user-1:m-1:20261207', '3');
		redis.store.set('agent:freeQuota:user-1:m-3:20261207', '1');

		const metaService = {
			fetch: vi.fn(async () => ({
				agentLlmModels: [
					{ id: 'm-1', name: 'M1', baseUrl: 'https://a.example/v1', apiKey: 'k', apiModelName: 'a', maxContextTokens: 8192, maxOutputTokensPerCall: 1024, unlisted: false, dailyFreeQuota: 10 },
					{ id: 'm-2', name: 'M2', baseUrl: 'https://b.example/v1', apiKey: 'k', apiModelName: 'b', maxContextTokens: 8192, maxOutputTokensPerCall: 1024, unlisted: false, dailyFreeQuota: 0 },
					{ id: 'm-3', name: 'M3', baseUrl: 'https://c.example/v1', apiKey: 'k', apiModelName: 'c', maxContextTokens: 8192, maxOutputTokensPerCall: 1024, unlisted: false, dailyFreeQuota: 5 },
					{ id: 'm-unlisted', name: 'Hidden', baseUrl: 'https://d.example/v1', apiKey: 'k', apiModelName: 'd', maxContextTokens: 8192, maxOutputTokensPerCall: 1024, unlisted: true, dailyFreeQuota: 5 },
				],
			} as unknown as MiMeta)),
		};

		const endpoint = new FreeQuotaEndpoint(metaService as never, fakeAgentService, service);
		const res = await endpoint.exec({}, { id: 'user-1' } as MiLocalUser, null);

		expect(res).toEqual([
			{ modelId: 'm-1', freeQuotaUsed: 3, freeQuotaTotal: 10 },
			{ modelId: 'm-3', freeQuotaUsed: 1, freeQuotaTotal: 5 },
		]);
		expect(redis.get).not.toHaveBeenCalled();
		expect(redis.mget).toHaveBeenCalledTimes(1);
		expect(redis.mget).toHaveBeenCalledWith(
			'agent:freeQuota:user-1:m-1:20261207',
			'agent:freeQuota:user-1:m-3:20261207',
		);
	});

	test('images/models/list endpoint fetches image model free quotas via a single Redis MGET', async () => {
		const { service, redis } = createServiceWithQb(async () => []);
		redis.store.set('agent:freeQuota:user-2:img-a:20261207', '2');

		const metaService = {
			fetch: vi.fn(async () => ({}) as MiMeta),
		};
		const agentImageService = {
			listAvailableImageModels: vi.fn(() => [
				{ id: 'img-a', name: 'Img A', provider: 'openai', costPerCall: 1, dailyFreeQuota: 5 },
				{ id: 'img-b', name: 'Img B', provider: 'openai', costPerCall: 2, dailyFreeQuota: 0 },
				{ id: 'img-c', name: 'Img C', provider: 'openai', costPerCall: 3, dailyFreeQuota: 8 },
			]),
		};

		const endpoint = new ImageModelsListEndpoint(metaService as never, agentImageService as never, service);
		const res = await endpoint.exec({}, { id: 'user-2' } as MiLocalUser, null);

		expect(res.map((r: { id: string; freeQuotaUsed: number; freeQuotaTotal: number }) => ({
			id: r.id,
			freeQuotaUsed: r.freeQuotaUsed,
			freeQuotaTotal: r.freeQuotaTotal,
		}))).toEqual([
			{ id: 'img-a', freeQuotaUsed: 2, freeQuotaTotal: 5 },
			{ id: 'img-b', freeQuotaUsed: 0, freeQuotaTotal: 0 },
			{ id: 'img-c', freeQuotaUsed: 0, freeQuotaTotal: 8 },
		]);
		expect(redis.get).not.toHaveBeenCalled();
		expect(redis.mget).toHaveBeenCalledTimes(1);
		expect(redis.mget).toHaveBeenCalledWith(
			'agent:freeQuota:user-2:img-a:20261207',
			'agent:freeQuota:user-2:img-c:20261207',
		);
	});
});
