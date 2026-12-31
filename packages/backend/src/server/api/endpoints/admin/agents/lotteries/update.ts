/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentLotteryService, lotteryErrors } from '@/core/AgentLotteryService.js';
import { adminLotteryResSchema, lotteryPrizeInputParamSchema } from '../../../agents/lotteries/_schemas.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'write:admin',
	errors: {
		noSuchLottery: lotteryErrors.noSuchLottery,
		invalidTimeRange: lotteryErrors.invalidTimeRange,
		invalidPrizeConfig: lotteryErrors.invalidPrizeConfig,
		stopped: lotteryErrors.stopped,
		cannotEditPrizesAfterDraw: lotteryErrors.cannotEditPrizesAfterDraw,
	},
	res: adminLotteryResSchema,
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		lotteryId: { type: 'string', format: 'misskey:id' },
		name: { type: 'string', minLength: 1, maxLength: 120 },
		description: { type: 'string', maxLength: 2000 },
		startsAt: { type: 'string', maxLength: 64, nullable: true },
		endsAt: { type: 'string', minLength: 1, maxLength: 64 },
		prizes: {
			type: 'array',
			minItems: 1,
			maxItems: 50,
			items: lotteryPrizeInputParamSchema,
		},
	},
	required: ['lotteryId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private agentLotteryService: AgentLotteryService,
	) {
		super(meta, paramDef, async (ps) => {
			return this.agentLotteryService.updateLottery(ps.lotteryId, {
				name: ps.name,
				description: ps.description,
				startsAt: ps.startsAt,
				endsAt: ps.endsAt,
				prizes: ps.prizes,
			});
		});
	}
}
