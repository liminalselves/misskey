/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { AgentCharactersRepository, AgentKnowledgeSourcesRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { assertSafeLlmHttpsUrl, describeUnsafeLlmUrlReason, UnsafeLlmUrlError } from '@/misc/validate-llm-endpoint-url.js';
import { knowledgeConfigSchema, knowledgeErrors, loadOwnedKnowledge, packKnowledgeConfig } from './_shared.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'write:chat',
	limit: { duration: ms('1hour'), max: 120 },
	errors: {
		noSuchCharacter: knowledgeErrors.noSuchCharacter,
		notAllowed: knowledgeErrors.notAllowed,
		invalidUrl: { message: 'Invalid knowledge source URL.', code: 'INVALID_URL', id: '3b8e1f4c-6d2a-4f9b-a7c5-0e9d2b1a8f63' },
	},
	res: knowledgeConfigSchema,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		characterId: { type: 'string', format: 'misskey:id' },
		enabled: { type: 'boolean' },
		url: { type: 'string', maxLength: 1024, nullable: true },
		/** 省略=保持原值；空串=清除 */
		authToken: { type: 'string', maxLength: 2048 },
		toolName: { type: 'string', minLength: 1, maxLength: 128 },
		historyCount: { type: 'integer', minimum: 1, maximum: 20 },
		maxTokens: { type: 'integer', minimum: 100, maximum: 8000 },
	},
	required: ['characterId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.agentKnowledgeSourcesRepository)
		private agentKnowledgeSourcesRepository: AgentKnowledgeSourcesRepository,

		private agentService: AgentService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const { source } = await loadOwnedKnowledge(this.agentCharactersRepository, this.agentKnowledgeSourcesRepository, ps.characterId, me.id, true);
			const row = source!;
			if (ps.url !== undefined) {
				const raw = (ps.url ?? '').trim();
				if (raw === '') {
					row.url = null;
				} else {
					try {
						row.url = (await assertSafeLlmHttpsUrl(raw)).href;
					} catch (e) {
						if (e instanceof UnsafeLlmUrlError) throw new ApiError(meta.errors.invalidUrl, { reason: describeUnsafeLlmUrlReason(e.reason) });
						throw e;
					}
				}
			}
			if (ps.authToken !== undefined) row.authToken = ps.authToken.trim() === '' ? null : ps.authToken.trim();
			if (ps.toolName !== undefined) row.toolName = ps.toolName.trim();
			if (ps.historyCount !== undefined) row.historyCount = ps.historyCount;
			if (ps.maxTokens !== undefined) row.maxTokens = ps.maxTokens;
			if (ps.enabled !== undefined) row.enabled = ps.enabled;
			if (row.url == null) row.enabled = false;
			row.updatedAt = new Date();
			await this.agentKnowledgeSourcesRepository.save(row);
			return packKnowledgeConfig(row);
		});
	}
}
