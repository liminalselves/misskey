/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentLotteryService, lotteryErrors } from '@/core/AgentLotteryService.js';
import { publicLotteryResSchema } from './_schemas.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
	errors: {
		noSuchLottery: lotteryErrors.noSuchLottery,
	},
	res: {
		type: 'object',
		optional: false,
		nullable: false,
		properties: {
			lottery: publicLotteryResSchema,
			recentWinners: {
				type: 'array',
				optional: false,
				nullable: false,
				items: {
					type: 'object',
					optional: false,
					nullable: false,
					properties: {
						id: { type: 'string', optional: false, nullable: false },
						drawnAt: { type: 'string', optional: false, nullable: false },
						tierOrder: { type: 'integer', optional: false, nullable: false },
						tierName: { type: 'string', optional: false, nullable: false },
						prizeLabel: { type: 'string', optional: false, nullable: true },
						creditAmount: { type: 'number', optional: false, nullable: false },
						user: { type: 'object', ref: 'UserLite', optional: false, nullable: true },
					},
				},
			},
			serverNow: { type: 'string', optional: false, nullable: false },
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
			return this.agentLotteryService.showPublicLottery(ps.lotteryId, me.id);
		});
	}
}
