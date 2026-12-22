/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import {
	AgentReferenceImageCache,
	agentImageErrors,
	classifyAgentImageUpstreamHttpError,
	invokeAgentImageApiKeys,
	resolveAgentImageTimeouts,
	resolveDriveCleanupAction,
} from '@/core/AgentImageService.js';
import { AgentImageCleanupService } from '@/daemons/AgentImageCleanupService.js';
import { ApiError } from '@/server/api/error.js';

describe('resolveAgentImageTimeouts', () => {
	test('uses defaults when meta fields are missing or invalid', () => {
		expect(resolveAgentImageTimeouts(null)).toEqual({
			requestTimeoutSeconds: 180,
			downloadTimeoutSeconds: 60,
			requestTimeoutMs: 180_000,
			downloadTimeoutMs: 60_000,
			staleGenerationMs: 270_000,
		});
		expect(resolveAgentImageTimeouts({
			agentImageRequestTimeoutSeconds: Number.NaN,
			agentImageDownloadTimeoutSeconds: -5,
		})).toEqual({
			requestTimeoutSeconds: 180,
			downloadTimeoutSeconds: 60,
			requestTimeoutMs: 180_000,
			downloadTimeoutMs: 60_000,
			staleGenerationMs: 270_000,
		});
	});

	test('clamps global timeout settings to allowed bounds', () => {
		expect(resolveAgentImageTimeouts({
			agentImageRequestTimeoutSeconds: 5,
			agentImageDownloadTimeoutSeconds: 999,
		})).toEqual({
			requestTimeoutSeconds: 10,
			downloadTimeoutSeconds: 300,
			requestTimeoutMs: 10_000,
			downloadTimeoutMs: 300_000,
			staleGenerationMs: 340_000,
		});
		expect(resolveAgentImageTimeouts({
			agentImageRequestTimeoutSeconds: 120,
			agentImageDownloadTimeoutSeconds: 45,
		})).toEqual({
			requestTimeoutSeconds: 120,
			downloadTimeoutSeconds: 45,
			requestTimeoutMs: 120_000,
			downloadTimeoutMs: 45_000,
			staleGenerationMs: 195_000,
		});
	});
});

describe('classifyAgentImageUpstreamHttpError', () => {
	test('classifies HTTP 429 as rate limited', () => {
		const err = classifyAgentImageUpstreamHttpError(429, 'Upstream returned HTTP 429: too many requests');
		expect(err.code).toBe(agentImageErrors.rateLimited.code);
	});

	test('classifies safety/policy refusals as content blocked', () => {
		for (const status of [400, 403, 422]) {
			const err = classifyAgentImageUpstreamHttpError(status, 'Request rejected by safety filter / content_policy');
			expect(err.code).toBe(agentImageErrors.contentBlocked.code);
		}
	});

	test('falls back to upstreamFailed for generic server errors', () => {
		const err = classifyAgentImageUpstreamHttpError(502, 'Bad gateway');
		expect(err.code).toBe(agentImageErrors.upstreamFailed.code);
	});
});

describe('invokeAgentImageApiKeys time budget and classification', () => {
	test('stops retrying when the total time budget is exhausted', async () => {
		let currentTime = 1_000;
		const invoke = vi.fn(async () => {
			currentTime += 60_000;
			throw new ApiError(agentImageErrors.timeout, { diagnostic: 'timed out' });
		});
		await expect(invokeAgentImageApiKeys(['k1', 'k2', 'k3'], invoke, {
			deadlineMs: 50_000,
			now: () => currentTime,
		})).rejects.toMatchObject({ code: agentImageErrors.timeout.code });
		expect(invoke).toHaveBeenCalledTimes(1);
	});

	test('retries next key on 429 rate limit within budget', async () => {
		const invoke = vi.fn(async (key: string) => {
			if (key === 'k1') throw new ApiError(agentImageErrors.rateLimited, { diagnostic: 'HTTP 429' });
			return key;
		});
		await expect(invokeAgentImageApiKeys(['k1', 'k2'], invoke, { deadlineMs: Date.now() + 30_000 })).resolves.toBe('k2');
		expect(invoke).toHaveBeenCalledTimes(2);
	});

	test('does not retry next key on content blocked or cancelled errors', async () => {
		const blockedInvoke = vi.fn(async () => { throw new ApiError(agentImageErrors.contentBlocked); });
		await expect(invokeAgentImageApiKeys(['k1', 'k2'], blockedInvoke)).rejects.toMatchObject({ code: agentImageErrors.contentBlocked.code });
		expect(blockedInvoke).toHaveBeenCalledTimes(1);

		const controller = new AbortController();
		controller.abort();
		const cancelledInvoke = vi.fn(async () => 'ok');
		await expect(invokeAgentImageApiKeys(['k1', 'k2'], cancelledInvoke, { signal: controller.signal })).rejects.toMatchObject({ code: agentImageErrors.cancelled.code });
		expect(cancelledInvoke).not.toHaveBeenCalled();
	});
});

describe('resolveDriveCleanupAction', () => {
	const MiB = 1024 * 1024;

	test('returns insufficient when capacity is zero', () => {
		expect(resolveDriveCleanupAction({
			capacityBytes: 0,
			usageBytes: 0,
			thresholdBytes: 50 * MiB,
			requiredBytes: 0,
			mode: 'preflight',
		})).toBe('insufficient');
	});

	test('returns ok when free space exceeds threshold', () => {
		expect(resolveDriveCleanupAction({
			capacityBytes: 200 * MiB,
			usageBytes: 100 * MiB,
			thresholdBytes: 50 * MiB,
			requiredBytes: 2 * MiB,
			mode: 'store',
		})).toBe('ok');
	});

	test('defers cleanup in preflight when free space is above hard floor', () => {
		expect(resolveDriveCleanupAction({
			capacityBytes: 200 * MiB,
			usageBytes: 165 * MiB,
			thresholdBytes: 50 * MiB,
			requiredBytes: 0,
			mode: 'preflight',
		})).toBe('defer');
	});

	test('runs sync cleanup when free space is below hard floor or requiredBytes do not fit', () => {
		expect(resolveDriveCleanupAction({
			capacityBytes: 200 * MiB,
			usageBytes: 190 * MiB,
			thresholdBytes: 50 * MiB,
			requiredBytes: 0,
			mode: 'preflight',
		})).toBe('sync');
		expect(resolveDriveCleanupAction({
			capacityBytes: 200 * MiB,
			usageBytes: 199 * MiB,
			thresholdBytes: 50 * MiB,
			requiredBytes: 5 * MiB,
			mode: 'store',
		})).toBe('sync');
		expect(resolveDriveCleanupAction({
			capacityBytes: 200 * MiB,
			usageBytes: 170 * MiB,
			thresholdBytes: 50 * MiB,
			requiredBytes: 5 * MiB,
			mode: 'store',
		})).toBe('defer');
	});
});

describe('AgentReferenceImageCache', () => {
	test('supports TTL expiry and LRU eviction', () => {
		const cache = new AgentReferenceImageCache(1_000, 2, 100);
		const img = (text: string) => ({ contentType: 'image/png', data: Buffer.from(text) });

		cache.set('a', img('12345'), 0);
		cache.set('b', img('67890'), 100);
		expect(cache.get('a', 200)?.data.toString()).toBe('12345'); // refresh 'a'
		cache.set('c', img('abcde'), 300); // evicts 'b'
		expect(cache.get('b', 350)).toBeNull();
		expect(cache.get('a', 350)?.data.toString()).toBe('12345');
		expect(cache.get('a', 1_500)).toBeNull(); // expired
	});

	test('evicts entries to stay within byte limit', () => {
		const cache = new AgentReferenceImageCache(10_000, 10, 10);
		cache.set('a', { contentType: 'image/png', data: Buffer.alloc(6) }, 0);
		cache.set('b', { contentType: 'image/png', data: Buffer.alloc(6) }, 1);
		expect(cache.get('a', 2)).toBeNull();
		expect(cache.get('b', 2)?.data.length).toBe(6);
	});
});

describe('AgentImageCleanupService', () => {
	test('recovers stale generating rows and publishes stream updates', async () => {
		const staleRow = {
			id: 'gen1',
			userId: 'u1',
			sessionId: 's1',
			messageId: 'm1',
			placeholderIndex: 0,
			status: 'generating',
			updatedAt: new Date(Date.now() - 600_000),
		};
		const repo = {
			find: vi.fn(async () => [staleRow]),
			update: vi.fn(async () => ({ affected: 1 })),
		};
		const metaService = {
			fetch: vi.fn(async () => ({ agentImageRequestTimeoutSeconds: 180, agentImageDownloadTimeoutSeconds: 60 })),
		};
		const globalEventService = {
			publishMainStream: vi.fn(),
		};
		const service = new AgentImageCleanupService(
			repo as never,
			metaService as never,
			globalEventService as never,
			{ getLogger: () => ({ info: vi.fn(), error: vi.fn() }) } as never,
		);

		const recovered = await service.cleanup();
		expect(recovered).toBe(1);
		expect(repo.update).toHaveBeenCalledTimes(1);
		expect(globalEventService.publishMainStream).toHaveBeenCalledWith('u1', 'agentImageGenerationUpdated', {
			sessionId: 's1',
			messageId: 'm1',
			placeholderIndex: 0,
			generationId: 'gen1',
			status: 'failed',
		});
	});
});
