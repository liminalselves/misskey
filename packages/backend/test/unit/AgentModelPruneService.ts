/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { AgentModelPruneService } from '@/core/AgentModelPruneService.js';

function createService(referenced: string[]) {
	const query = vi.fn(async (_sql: string, params: unknown[]) => {
		const ids = new Set((params[0] as string[]));
		return referenced.filter(id => ids.has(id)).map(id => ({ id }));
	});
	return { service: new AgentModelPruneService({ query } as never), query };
}

const unlisted = (m: { id: string; off?: boolean }) => m.off === true;

describe('AgentModelPruneService.pruneUnreferenced', () => {
	test('removes unlisted models that nothing references', async () => {
		const { service } = createService([]);
		const models = [{ id: 'a' }, { id: 'b', off: true }, { id: 'c', off: true }];
		const result = await service.pruneUnreferenced(models, unlisted);
		expect(result.kept.map(m => m.id)).toEqual(['a']);
		expect(result.pruned.map(m => m.id)).toEqual(['b', 'c']);
	});

	test('keeps unlisted models that are still referenced', async () => {
		const { service } = createService(['b']);
		const models = [{ id: 'a' }, { id: 'b', off: true }, { id: 'c', off: true }];
		const result = await service.pruneUnreferenced(models, unlisted);
		expect(result.kept.map(m => m.id)).toEqual(['a', 'b']);
		expect(result.pruned.map(m => m.id)).toEqual(['c']);
	});

	test('never touches listed models and never queries when nothing is unlisted', async () => {
		const { service, query } = createService([]);
		const models = [{ id: 'a' }, { id: 'b' }];
		const result = await service.pruneUnreferenced(models, unlisted);
		expect(result.kept).toEqual(models);
		expect(query).not.toHaveBeenCalled();
	});

	test('alwaysKeep protects unlisted models even without references', async () => {
		const { service, query } = createService([]);
		const models = [{ id: 'a', off: true }];
		const result = await service.pruneUnreferenced(models, unlisted, new Set(['a']));
		expect(result.kept.map(m => m.id)).toEqual(['a']);
		expect(query).not.toHaveBeenCalled();
	});

	test('a failing reference lookup aborts instead of deleting', async () => {
		const service = new AgentModelPruneService({ query: async () => { throw new Error('db down'); } } as never);
		await expect(service.pruneUnreferenced([{ id: 'a', off: true }], unlisted)).rejects.toThrow('db down');
	});

	test('reference lookup covers every table that stores a model id', async () => {
		const { service, query } = createService([]);
		await service.findReferencedIds(['x']);
		const sql = String(query.mock.calls[0][0]);
		for (const table of ['agent_session', 'agent_model_usage_log', 'agent_image_generation', 'agent_session_compression_sticky', 'agent_model_report']) {
			expect(sql).toContain(`"${table}"`);
		}
		for (const column of ['agentModelId', 'agentCompressionModelId', 'agentImageModelId', 'agentVisionModelId', 'imageModelId', 'lastModelId']) {
			expect(sql).toContain(`"${column}"`);
		}
	});
});
