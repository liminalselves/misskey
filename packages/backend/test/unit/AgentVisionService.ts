/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import dns from 'node:dns/promises';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AgentVisionService, resolveAgentVisionModelApiKeys } from '@/core/AgentVisionService.js';

// assertConfigured 仅触碰 assertSafeLlmHttpsUrl 的 DNS 校验；URL 一律用公网主机名，
// lookup 统一 mock 为公网地址，需「不可用」的用例用无效 URL 格式绕开 DNS。

function createService() {
	return new AgentVisionService(undefined as never, undefined as never, undefined as never, undefined as never, undefined as never);
}

function model(id: string, overrides: Record<string, unknown> = {}) {
	return {
		id,
		name: id,
		apiUrl: 'https://vision.example.com/v1',
		apiKey: 'key',
		apiModelName: 'vision-1',
		costPerCall: 0,
		enabled: true,
		...overrides,
	} as never;
}

function instanceMeta(models: unknown[]) {
	return { agentVisionModels: models } as never;
}

function mockPublicDns() {
	return vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '8.8.8.8', family: 4 }] as never);
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('AgentVisionService.assertConfigured', () => {
	test('returns the selected model when it exists and is usable', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a'), model('b')]);
		expect((await service.assertConfigured(meta, 'b')).id).toBe('b');
	});

	// 与对话模型同一口径：显式选择的模型已下架/失效/不存在时直接报错，不做静默回退
	test('rejects when the selected model was removed: no silent fallback', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a')]);
		await expect(service.assertConfigured(meta, 'removed-model')).rejects.toMatchObject({ code: 'AGENT_VISION_DISABLED' });
	});

	test('rejects when the selected model config became unusable instead of silently falling back', async () => {
		mockPublicDns();
		const service = createService();
		const broken = model('broken', { apiUrl: 'not a url at all' });
		const meta = instanceMeta([model('a'), broken]);
		await expect(service.assertConfigured(meta, 'broken')).rejects.toMatchObject({ code: 'AGENT_VISION_DISABLED' });
	});

	test('rejects explicitly unlisted models', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a'), model('b', { enabled: false })]);
		await expect(service.assertConfigured(meta, 'b')).rejects.toMatchObject({ code: 'AGENT_VISION_DISABLED' });
	});

	test('rejects a removed selection even when nothing usable exists site-wide', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([]);
		await expect(service.assertConfigured(meta, 'removed-model')).rejects.toMatchObject({ code: 'AGENT_VISION_DISABLED' });
	});

	test('rejects when the only model is unusable', async () => {
		mockPublicDns();
		const service = createService();
		const broken = model('broken', { apiUrl: '' });
		const meta = instanceMeta([broken]);
		await expect(service.assertConfigured(meta, 'broken')).rejects.toMatchObject({ code: 'AGENT_VISION_DISABLED' });
	});

	test('empty selection resolves the first usable model in admin order', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a'), model('b')]);
		expect((await service.assertConfigured(meta, null)).id).toBe('a');
		expect((await service.assertConfigured(meta, undefined)).id).toBe('a');
		const reordered = instanceMeta([model('b'), model('a')]);
		expect((await service.assertConfigured(reordered, null)).id).toBe('b');
	});

	test('empty selection without any usable model throws notConfigured', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([]);
		await expect(service.assertConfigured(meta, null)).rejects.toMatchObject({ code: 'AGENT_VISION_NOT_CONFIGURED' });
	});
});

describe('resolveAgentVisionModelApiKeys', () => {
	test('uses only the first key unless multi-key is enabled', () => {
		const keys = { apiKey: 'a', apiKeys: ['a', 'b', 'b', ' c '] };
		expect(resolveAgentVisionModelApiKeys({ ...keys, multiKeyEnabled: false })).toEqual(['a']);
		expect(resolveAgentVisionModelApiKeys({ ...keys, multiKeyEnabled: true })).toEqual(['a', 'b', 'c']);
	});

	test('falls back to the legacy single apiKey', () => {
		expect(resolveAgentVisionModelApiKeys({ apiKey: 'legacy' })).toEqual(['legacy']);
	});
});

describe('AgentVisionService key availability', () => {
	test('a model with only blank keys is not usable', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a', { apiKey: '', apiKeys: ['  '] })]);
		await expect(service.assertConfigured(meta, null)).rejects.toMatchObject({ code: 'AGENT_VISION_NOT_CONFIGURED' });
	});
});
