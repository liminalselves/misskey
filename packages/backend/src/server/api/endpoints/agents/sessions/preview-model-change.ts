/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { AgentCharactersRepository, AgentDialogueStylesRepository, AgentSessionsRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { MetaService } from '@/core/MetaService.js';
import { AgentCompressionMemoryService } from '@/core/AgentCompressionMemoryService.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
	limit: { duration: ms('1hour'), max: 120 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			willInvalidateCompression: { type: 'boolean' },
			historyBudgetTokensBefore: { type: 'number' },
			historyBudgetTokensAfter: { type: 'number' },
			stickyCount: { type: 'number' },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		sessionId: { type: 'string', format: 'misskey:id' },
		agentModelId: { type: 'string', nullable: true, maxLength: 64 },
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
		@Inject(DI.agentDialogueStylesRepository)
		private agentDialogueStylesRepository: AgentDialogueStylesRepository,
		private agentService: AgentService,
		private metaService: MetaService,
		private agentCompressionMemoryService: AgentCompressionMemoryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const row = await this.agentSessionsRepository.findOneBy({ id: ps.sessionId });
			if (!row || row.userId !== me.id) {
				throw new ApiError({ message: 'No such session.', code: 'NO_SUCH_SESSION', id: 'a1a1a1a1-b2b2-b2b2-b2b2-111111111111' });
			}
			const characterRow = await this.agentService.loadCharacterForAgentSessionOrThrow(row);
			this.agentService.assertAgentUserSessionChatAllowed(characterRow, row);
			if (!row.dialogueStyleId) {
				return {
					willInvalidateCompression: false,
					historyBudgetTokensBefore: 0,
					historyBudgetTokensAfter: 0,
					stickyCount: 0,
				};
			}
			const styleRow = await this.agentDialogueStylesRepository.findOneBy({ id: row.dialogueStyleId });
			if (!styleRow) {
				await this.agentService.reapDeadDialogueStyle(row.id, row.dialogueStyleId);
				throw new ApiError({
					message: 'This dialogue style is not available.',
					code: 'STYLE_NOT_AVAILABLE',
					id: '78024d19-eb5f-4848-a335-112db8b64001',
				});
			}
			try {
				await this.agentService.assertCanUseDialogueStyle(me.id, styleRow, {
					forNewSession: false,
					sessionDialogueStyleId: row.dialogueStyleId,
					sessionKind: row.sessionKind,
				});
			} catch (e) {
				if (e instanceof ApiError && e.code === 'STYLE_NOT_AVAILABLE') {
					await this.agentService.reapDeadDialogueStyle(row.id, row.dialogueStyleId);
				}
				throw e;
			}
			this.agentService.assertSessionStylePolicy({ sessionKind: row.sessionKind, style: styleRow, userId: me.id });
			const character = await this.agentService.resolveEffectiveCharacterForSession(characterRow, row);
			const style = this.agentService.effectiveStyleForSession(styleRow, row);
			const instanceMeta = await this.metaService.fetch(true);
			const newMid = ps.agentModelId === undefined || ps.agentModelId === '' ? null : ps.agentModelId;
			if (newMid) {
				await this.agentService.resolveModelApiNameForUser(instanceMeta, newMid, me.id);
			}
			const r = await this.agentCompressionMemoryService.previewModelChangeForCompression({
				session: row,
				newAgentModelId: newMid,
				instanceMeta,
				character,
				style,
			});
			if (!r.compressionProvider) {
				return {
					willInvalidateCompression: false,
					historyBudgetTokensBefore: r.historyBudgetBefore,
					historyBudgetTokensAfter: r.historyBudgetAfter,
					stickyCount: r.stickyCount,
				};
			}
			return {
				willInvalidateCompression: r.willInvalidateCompression,
				historyBudgetTokensBefore: r.historyBudgetBefore,
				historyBudgetTokensAfter: r.historyBudgetAfter,
				stickyCount: r.stickyCount,
			};
		});
	}
}
