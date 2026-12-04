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
import { stickerListRes } from './_sticker-list-res.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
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
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const session = await this.agentSessionsRepository.findOneBy({ id: ps.sessionId });
			if (!session || session.userId !== me.id) {
				throw new ApiError({ message: 'No such session.', code: 'NO_SUCH_SESSION', id: '5154f722-803d-44a1-abec-f9ecb4cee902' });
			}
			const characterRow = await this.agentCharactersRepository.findOneBy({ id: session.characterId });
			if (!characterRow) {
				throw new ApiError({ message: 'No such character.', code: 'NO_SUCH_CHARACTER', id: '08426599-e8e5-465c-bbd1-9cf01c75db55' });
			}
			this.agentService.assertAgentUserSessionChatAllowed(characterRow, session);
			this.agentService.assertSessionCharacterPolicy({
				sessionKind: session.sessionKind,
				character: characterRow,
				userId: me.id,
			});

			const instance = await this.metaService.fetch(true);
			// 与注入同源：社区会话走发布快照，测试会话跟随草稿
			const character = this.agentService.effectiveCharacterForLlm(characterRow, session.sessionKind === 'community');
			const list = await this.agentStickerService.listForSession(instance, session, character);
			return { siteEnabled: instance.agentStickerEnabled === true, ...list };
		});
	}
}
