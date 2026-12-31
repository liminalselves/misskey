/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentLotteryService, lotteryErrors } from '@/core/AgentLotteryService.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'write:admin',
	errors: {
		noSuchLottery: lotteryErrors.noSuchLottery,
		alreadyStoppedOrEnded: lotteryErrors.alreadyStoppedOrEnded,
	},
	res: {
		type: 'object',
		optional: false,
		nullable: false,
		properties: {
			stoppedAt: { type: 'string', optional: false, nullable: false },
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
		private agentLotteryService: AgentLotteryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			return this.agentLotteryService.stopLottery(ps.lotteryId, me.id);
		});
	}
}
