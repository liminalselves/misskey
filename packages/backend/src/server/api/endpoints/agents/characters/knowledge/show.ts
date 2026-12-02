/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { AgentCharactersRepository, AgentKnowledgeSourcesRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { AgentService } from '@/core/AgentService.js';
import { MetaService } from '@/core/MetaService.js';
import { knowledgeConfigSchema, loadOwnedKnowledge, packKnowledgeConfig } from './_shared.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
	limit: { duration: ms('1hour'), max: 600 },
	res: {
		...knowledgeConfigSchema,
		properties: {
			...knowledgeConfigSchema.properties,
			siteEnabled: { type: 'boolean', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		characterId: { type: 'string', format: 'misskey:id' },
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
		private metaService: MetaService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const { source } = await loadOwnedKnowledge(this.agentCharactersRepository, this.agentKnowledgeSourcesRepository, ps.characterId, me.id, false);
			const instance = await this.metaService.fetch();
			return { ...packKnowledgeConfig(source), siteEnabled: instance.agentKnowledgeEnabled === true };
		});
	}
}
