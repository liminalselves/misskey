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

function instanceMeta(models: unknown[], defaultModelId: string | null) {
	return { agentVisionModels: models, agentVisionDefaultModelId: defaultModelId } as never;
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
		const meta = instanceMeta([model('a'), model('b')], 'a');
		expect((await service.assertConfigured(meta, 'b')).id).toBe('b');
	});

	test('falls back to the instance default when the selected model was removed', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a')], 'a');
		expect((await service.assertConfigured(meta, 'removed-model')).id).toBe('a');
	});

	test('falls back to the instance default when the selected model config became unusable', async () => {
		mockPublicDns();
		const service = createService();
		const broken = model('broken', { apiUrl: 'not a url at all' });
		const meta = instanceMeta([model('a'), broken], 'a');
		expect((await service.assertConfigured(meta, 'broken')).id).toBe('a');
	});

	test('keeps the explicit disabled error instead of silently falling back', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a'), model('b', { enabled: false })], 'a');
		await expect(service.assertConfigured(meta, 'b')).rejects.toMatchObject({ code: 'AGENT_VISION_DISABLED' });
	});

	test('throws notConfigured when nothing usable exists site-wide', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([], null);
		await expect(service.assertConfigured(meta, 'removed-model')).rejects.toMatchObject({ code: 'AGENT_VISION_NOT_CONFIGURED' });
	});

	test('throws notConfigured when the only fallback is the broken model itself', async () => {
		mockPublicDns();
		const service = createService();
		const broken = model('broken', { apiUrl: '' });
		const meta = instanceMeta([broken], 'broken');
		await expect(service.assertConfigured(meta, 'broken')).rejects.toMatchObject({ code: 'AGENT_VISION_NOT_CONFIGURED' });
	});

	test('empty selection resolves the default or first usable model', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([model('a'), model('b')], 'b');
		expect((await service.assertConfigured(meta, null)).id).toBe('b');
		const noDefault = instanceMeta([model('a'), model('b')], null);
		expect((await service.assertConfigured(noDefault, undefined)).id).toBe('a');
	});

	test('empty selection without any usable model throws notConfigured', async () => {
		mockPublicDns();
		const service = createService();
		const meta = instanceMeta([], null);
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
		const meta = instanceMeta([model('a', { apiKey: '', apiKeys: ['  '] })], 'a');
		await expect(service.assertConfigured(meta, null)).rejects.toMatchObject({ code: 'AGENT_VISION_NOT_CONFIGURED' });
	});
});
