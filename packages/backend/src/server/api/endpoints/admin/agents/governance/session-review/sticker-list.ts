/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { AgentCharactersRepository, AgentSessionsRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentStickerService } from '@/core/AgentStickerService.js';
import { MetaService } from '@/core/MetaService.js';
import { stickerListRes } from '../../../../agents/sessions/_sticker-list-res.js';
import { loadSessionForReview } from './_utils.js';

// 镜像 agents/sessions/sticker-list；跳过面向用户的封禁/策略断言（审查视角）
export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'read:admin',
	limit: { duration: ms('1hour'), max: 180 },
	res: stickerListRes,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		sessionId: { type: 'string', format: 'misskey:id' },
	},
	required: ['sessionId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		private agentService: AgentService,
		private agentStickerService: AgentStickerService,
		private metaService: MetaService,
	) {
		super(meta, paramDef, async (ps, _me) => {
			this.agentService.assertAgentsEnabled();
			const session = await loadSessionForReview(this.agentSessionsRepository, ps.sessionId);
			const characterRow = await this.agentCharactersRepository.findOneBy({ id: session.characterId });
			if (!characterRow) {
				throw new ApiError({ message: 'No such character.', code: 'NO_SUCH_CHARACTER', id: 'dec80bd7-fa3b-47f0-9af2-1642fd8f4b19' });
			}
			const instance = await this.metaService.fetch(true);
			const character = this.agentService.effectiveCharacterForLlm(characterRow, session.sessionKind === 'community');
			const list = await this.agentStickerService.listForSession(instance, session, character);
			return { siteEnabled: instance.agentStickerEnabled === true, ...list };
		});
	}
}
