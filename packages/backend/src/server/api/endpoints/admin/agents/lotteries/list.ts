/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentLotteryService } from '@/core/AgentLotteryService.js';
import { adminLotteryResSchema } from '../../../agents/lotteries/_schemas.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	requireAdmin: true,
	secure: true,
	kind: 'read:admin',
	res: {
		type: 'object',
		optional: false,
		nullable: false,
		properties: {
			items: { type: 'array', optional: false, nullable: false, items: adminLotteryResSchema },
			total: { type: 'integer', optional: false, nullable: false },
			page: { type: 'integer', optional: false, nullable: false },
			pageSize: { type: 'integer', optional: false, nullable: false },
			serverNow: { type: 'string', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		status: { type: 'string', enum: ['all', 'active', 'scheduled', 'ended', 'stopped'], default: 'all' },
		page: { type: 'integer', minimum: 1, default: 1 },
		pageSize: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private agentLotteryService: AgentLotteryService,
	) {
		super(meta, paramDef, async (ps) => {
			return this.agentLotteryService.listAdminLotteries({
				status: ps.status,
				page: ps.page,
				pageSize: ps.pageSize,
			});
		});
	}
}
