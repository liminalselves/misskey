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
import { ModerationLogService } from '@/core/ModerationLogService.js';

/** 加入/移出知识源白名单；移出只置 allowed=false，作者配置保留，重新加入即恢复 */
export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireAdmin: true,
	kind: 'write:admin',
	limit: { duration: ms('1hour'), max: 300 },
	errors: {
		noSuchCharacter: { message: 'No such character.', code: 'NO_SUCH_CHARACTER', id: 'e2a7c4f1-9b3d-4a8e-b6c2-5d1f0e7a3b98' },
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		characterId: { type: 'string', format: 'misskey:id' },
		allowed: { type: 'boolean' },
	},
	required: ['characterId', 'allowed'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentKnowledgeSourcesRepository)
		private agentKnowledgeSourcesRepository: AgentKnowledgeSourcesRepository,

		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		private moderationLogService: ModerationLogService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const character = await this.agentCharactersRepository.findOne({ where: { id: ps.characterId }, select: { id: true, name: true } });
			if (character == null) throw new ApiError(meta.errors.noSuchCharacter);
			const now = new Date();
			const existing = await this.agentKnowledgeSourcesRepository.findOneBy({ characterId: ps.characterId });
			if (existing == null) {
				if (!ps.allowed) return;
				await this.agentKnowledgeSourcesRepository.insert({ characterId: ps.characterId, createdAt: now, updatedAt: now, allowed: true });
			} else {
				if (existing.allowed === ps.allowed) return;
				await this.agentKnowledgeSourcesRepository.update({ characterId: ps.characterId }, { allowed: ps.allowed, updatedAt: now });
			}
			this.moderationLogService.log(me, 'updateServerSettings', {
				before: { agentKnowledgeAllowed: { characterId: character.id, name: character.name, allowed: !ps.allowed } },
				after: { agentKnowledgeAllowed: { characterId: character.id, name: character.name, allowed: ps.allowed } },
			});
		});
	}
}
