/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentLotteryService, lotteryErrors } from '@/core/AgentLotteryService.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'write:chat',
	errors: {
		noSuchLottery: lotteryErrors.noSuchLottery,
	},
	res: {
		type: 'object',
		optional: false,
		nullable: false,
		properties: {
			ok: { type: 'boolean', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		lotteryId: { type: 'string', format: 'misskey:id' },
	},
	required: ['lotteryId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private agentService: AgentService,
		private agentLotteryService: AgentLotteryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			return this.agentLotteryService.markDismissed(ps.lotteryId, me.id);
		});
	}
}
