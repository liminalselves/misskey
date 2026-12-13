/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MiAgentDialogueStyle } from '@/models/AgentDialogueStyle.js';
import { MiAgentSession } from '@/models/AgentSession.js';
import { MiAgentPublishedVersion } from '@/models/AgentPublishedVersion.js';
import { MiAgentPlazaReview } from '@/models/AgentPlazaReview.js';
import { MiAgentUserStyleSubscription } from '@/models/AgentUserStyleSubscription.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { withLockedAgentStyle } from '../_with-agent-lock.js';

export const meta = {
	tags: ['agents'], requireCredential: true, prohibitMoved: true, kind: 'write:chat',
	limit: { duration: ms('1hour'), max: 30 },
	res: { type: 'object', optional: false, nullable: false, properties: { success: { type: 'boolean' } } },
} as const;
export const paramDef = { type: 'object', properties: { styleId: { type: 'string', format: 'misskey:id' } }, required: ['styleId'] } as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.db) private db: DataSource,
		private agentService: AgentService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			return withLockedAgentStyle(this.db, ps.styleId, async (row, manager) => {
				if (!row || row.userId !== me.id) throw new ApiError({ message: 'No such style.', code: 'NO_SUCH_STYLE', id: 'b4c5d6e7-f8a9-0123-7890-234567890123' });
					const inUse = await manager.existsBy(MiAgentSession, { dialogueStyleId: row.id })
						|| await manager.existsBy(MiAgentSession, { plazaStatsDialogueStyleId: row.id });
					if (inUse) {
						throw new ApiError({ message: 'This style is used by existing sessions. Unpublish it instead.', code: 'AGENT_STYLE_IN_USE', id: '0b3ba169-ac07-47ed-8120-065982b548fe', kind: 'client', httpStatusCode: 409 });
					}
					await manager.delete(MiAgentUserStyleSubscription, { styleId: row.id });
					await manager.delete(MiAgentPublishedVersion, { kind: 'style', targetId: row.id });
				await manager.delete(MiAgentPlazaReview, { styleId: row.id });
				await manager.delete(MiAgentDialogueStyle, { id: row.id });
				return { success: true };
			});
		});
	}
}
