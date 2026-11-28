/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import 'reflect-metadata';
import { describe, expect, test, vi } from 'vitest';
import { AgentModelPruneService } from '@/core/AgentModelPruneService.js';
import type { MiMeta } from '@/models/Meta.js';
import UpdateMeta from '@/server/api/endpoints/admin/update-meta.js';

const owner = { id: 'owner1' };
const URL_LLM = 'https://llm.example.com/v1';
const URL_IMG = 'https://img.example.com/v1/images/generations';
const URL_VIS = 'https://vision.example.com/v1';

/** `query`：模拟「数据库里仍被引用的模型 id」查询 */
function setup(query: (sql: string, params: unknown[]) => Promise<unknown[]>, overrides: Partial<MiMeta> = {}) {
	// 已存配置里带上同样的 URL：保存时 URL 校验对「未变更的 URL」只做语法检查，测试不发真实 DNS
	const instance = {
		agentLlmModels: [{ baseUrl: URL_LLM }],
		agentImageModels: [{ apiUrl: URL_IMG }],
		agentVisionModels: [{ apiUrl: URL_VIS }],
		agentDefaultModelId: null,
		agentCompressionDefaultModelId: null,
		agentVisionDefaultModelId: null,
		agentByokProviders: [],
		agentOpenaiCompatibleBaseUrl: null,
		...overrides,
	} as unknown as MiMeta;
	const update = vi.fn(async (patch: Partial<MiMeta>) => Object.assign(instance, patch));
	const endpoint = new UpdateMeta(
		instance,
		{ fetch: async () => instance, update } as never,
		{ log: async () => {} } as never,
		{} as never,
		{ publishBroadcastStream: () => {} } as never,
		{ recordChanges: async () => {} } as never,
		{} as never,
		new AgentModelPruneService({ query } as never),
	);
	return { endpoint, update };
}

function referencing(referenced: string[]) {
	return async (_sql: string, params: unknown[]) => {
		const ids = new Set(params[0] as string[]);
		return referenced.filter(id => ids.has(id)).map(id => ({ id }));
	};
}

const llm = (id: string, unlisted = false) => ({
	id, name: id, apiModelName: 'm', baseUrl: URL_LLM, apiKey: 'k', maxContextTokens: 8192, maxOutputTokensPerCall: 2048, unlisted,
});
const image = (id: string, enabled = true) => ({ id, name: id, provider: 'openai', enabled, apiModelName: 'm', apiUrl: URL_IMG, apiKey: 'k' });
const vision = (id: string, enabled = true) => ({ id, name: id, enabled, apiUrl: URL_VIS, apiKey: 'k', apiModelName: 'v' });

describe('admin/update-meta drops unreferenced unlisted models', () => {
	test('chat / image / vision: unreferenced unlisted removed; referenced unlisted and listed kept', async () => {
		const { endpoint, update } = setup(referencing(['llm-used', 'img-used', 'vis-used']));
		await endpoint.exec({
			agentLlmModels: [llm('llm-on'), llm('llm-used', true), llm('llm-unused', true)],
			agentImageModels: [image('img-on'), image('img-used', false), image('img-unused', false)],
			agentVisionModels: [vision('vis-on'), vision('vis-used', false), vision('vis-unused', false)],
		}, owner as never, null);
		const patch = update.mock.calls[0][0] as Partial<MiMeta>;
		expect(patch.agentLlmModels?.map(m => m.id)).toEqual(['llm-on', 'llm-used']);
		expect(patch.agentImageModels?.map(m => m.id)).toEqual(['img-on', 'img-used']);
		expect(patch.agentVisionModels?.map(m => m.id)).toEqual(['vis-on', 'vis-used']);
	});

	test('an unlisted chat model still set as the compression default is never dropped', async () => {
		const { endpoint, update } = setup(referencing([]), { agentCompressionDefaultModelId: 'llm-cmp' });
		await endpoint.exec({ agentLlmModels: [llm('llm-on'), llm('llm-cmp', true), llm('llm-unused', true)] }, owner as never, null);
		const patch = update.mock.calls[0][0] as Partial<MiMeta>;
		expect(patch.agentLlmModels?.map(m => m.id)).toEqual(['llm-on', 'llm-cmp']);
	});

	test('a failed reference lookup rejects the save instead of deleting anything', async () => {
		const { endpoint, update } = setup(async () => { throw new Error('db down'); });
		await expect(endpoint.exec({ agentLlmModels: [llm('llm-on'), llm('llm-unused', true)] }, owner as never, null)).rejects.toThrow('db down');
		expect(update).not.toHaveBeenCalled();
	});
});
