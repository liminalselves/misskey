/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentLotteryService, lotteryErrors } from '@/core/AgentLotteryService.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'write:chat',
	limit: { duration: ms('1min'), max: 10 },
	errors: {
		noSuchLottery: lotteryErrors.noSuchLottery,
		notStarted: lotteryErrors.notStarted,
		ended: lotteryErrors.ended,
		stopped: lotteryErrors.stopped,
		alreadyDrawn: lotteryErrors.alreadyDrawn,
		soldOut: lotteryErrors.soldOut,
		profileMissing: lotteryErrors.profileMissing,
	},
	res: {
		type: 'object',
		optional: false,
		nullable: false,
		properties: {
			winner: {
				type: 'object',
				optional: false,
				nullable: false,
				properties: {
					id: { type: 'string', optional: false, nullable: false },
					drawnAt: { type: 'string', optional: false, nullable: false },
					prizeId: { type: 'string', optional: false, nullable: false },
					tierOrder: { type: 'integer', optional: false, nullable: false },
					tierName: { type: 'string', optional: false, nullable: false },
					prizeLabel: { type: 'string', optional: false, nullable: true },
					creditAmount: { type: 'number', optional: false, nullable: false },
				},
			},
			newBalance: { type: 'number', optional: false, nullable: false },
			remainingPrizes: { type: 'integer', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		lotteryId: { type: 'string', format: 'misskey:id' },
		notifyDelayMs: { type: 'integer', minimum: 0, maximum: 10000, default: 0 },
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
			return this.agentLotteryService.draw(ps.lotteryId, me.id, {
				notifyDelayMs: ps.notifyDelayMs,
			});
		});
	}
}
