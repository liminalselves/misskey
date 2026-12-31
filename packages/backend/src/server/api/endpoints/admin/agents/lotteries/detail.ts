/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentLotteryService, lotteryErrors } from '@/core/AgentLotteryService.js';
import { adminLotteryResSchema } from '../../../agents/lotteries/_schemas.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'read:admin',
	errors: {
		noSuchLottery: lotteryErrors.noSuchLottery,
	},
	res: {
		type: 'object',
		optional: false,
		nullable: false,
		properties: {
			lottery: adminLotteryResSchema,
			records: {
				type: 'object',
				optional: false,
				nullable: false,
				properties: {
					items: {
						type: 'array',
						optional: false,
						nullable: false,
						items: {
							type: 'object',
							optional: false,
							nullable: false,
							properties: {
								id: { type: 'string', optional: false, nullable: false },
								userId: { type: 'string', optional: false, nullable: false },
								user: { type: 'object', ref: 'UserLite', optional: false, nullable: true },
								enteredAt: { type: 'string', optional: false, nullable: true },
								drawnAt: { type: 'string', optional: false, nullable: false },
								prizeId: { type: 'string', optional: false, nullable: true },
								tierOrder: { type: 'integer', optional: false, nullable: false },
								tierName: { type: 'string', optional: false, nullable: false },
								prizeLabel: { type: 'string', optional: false, nullable: true },
								creditAmount: { type: 'number', optional: false, nullable: false },
								usageLogId: { type: 'string', optional: false, nullable: true },
							},
						},
					},
					total: { type: 'integer', optional: false, nullable: false },
					page: { type: 'integer', optional: false, nullable: false },
					pageSize: { type: 'integer', optional: false, nullable: false },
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
		page: { type: 'integer', minimum: 1, default: 1 },
		pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
		tierOrder: { type: 'integer', minimum: 1, maximum: 100, nullable: true },
		query: { type: 'string', maxLength: 128, nullable: true },
	},
	required: ['lotteryId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private agentLotteryService: AgentLotteryService,
	) {
		super(meta, paramDef, async (ps) => {
			return this.agentLotteryService.getAdminLotteryDetail({
				lotteryId: ps.lotteryId,
				page: ps.page,
				pageSize: ps.pageSize,
				tierOrder: ps.tierOrder,
				query: ps.query,
			});
		});
	}
}
