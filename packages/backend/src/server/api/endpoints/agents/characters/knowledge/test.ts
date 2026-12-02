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
import { AgentKnowledgeError, AgentKnowledgeService } from '@/core/AgentKnowledgeService.js';
import { MetaService } from '@/core/MetaService.js';
import { knowledgeErrors, loadOwnedKnowledge } from './_shared.js';

/**
 * 作者测试知识源：可传未保存的地址/令牌（令牌省略则用已存值）。
 * query 为空时只连接并列出工具；否则再按选定工具检索，返回与实际注入一致的条目。
 */
export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'write:chat',
	limit: { duration: ms('1hour'), max: 120 },
	errors: {
		noSuchCharacter: knowledgeErrors.noSuchCharacter,
		notAllowed: knowledgeErrors.notAllowed,
		failed: knowledgeErrors.failed,
	},
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			tools: {
				type: 'array', optional: false, nullable: false,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						name: { type: 'string', optional: false, nullable: false },
						title: { type: 'string', optional: false, nullable: true },
						description: { type: 'string', optional: false, nullable: true },
					},
				},
			},
			items: {
				type: 'array', optional: false, nullable: true,
				items: {
					type: 'object', optional: false, nullable: false,
					properties: {
						title: { type: 'string', optional: false, nullable: false },
						text: { type: 'string', optional: false, nullable: false },
					},
				},
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		characterId: { type: 'string', format: 'misskey:id' },
		url: { type: 'string', minLength: 1, maxLength: 1024 },
		authToken: { type: 'string', maxLength: 2048 },
		toolName: { type: 'string', minLength: 1, maxLength: 128 },
		maxTokens: { type: 'integer', minimum: 100, maximum: 8000 },
		query: { type: 'string', maxLength: 2000 },
	},
	required: ['characterId', 'url'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.agentKnowledgeSourcesRepository)
		private agentKnowledgeSourcesRepository: AgentKnowledgeSourcesRepository,

		private agentService: AgentService,
		private agentKnowledgeService: AgentKnowledgeService,
		private metaService: MetaService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const { source } = await loadOwnedKnowledge(this.agentCharactersRepository, this.agentKnowledgeSourcesRepository, ps.characterId, me.id, true);
			const instance = await this.metaService.fetch();
			const authToken = ps.authToken !== undefined ? (ps.authToken.trim() || null) : (source?.authToken ?? null);
			try {
				const tools = await this.agentKnowledgeService.listTools({ instance, url: ps.url, authToken });
				const query = (ps.query ?? '').trim();
				const items = query.length === 0 ? null : await this.agentKnowledgeService.search({
					instance,
					source: {
						url: ps.url,
						authToken,
						toolName: ps.toolName ?? source?.toolName ?? 'search',
						historyCount: 1,
						maxTokens: ps.maxTokens ?? source?.maxTokens ?? 1500,
					},
					query,
					timeoutMs: this.agentKnowledgeService.resolveTimeoutMs(instance) * 3,
				});
				return {
					tools: tools.map(t => ({ name: t.name, title: t.title ?? null, description: t.description ?? null })),
					items,
				};
			} catch (e) {
				if (e instanceof AgentKnowledgeError) throw new ApiError(knowledgeErrors.failed, { reason: e.code, detail: e.message.slice(0, 300) });
				throw e;
			}
		});
	}
}
