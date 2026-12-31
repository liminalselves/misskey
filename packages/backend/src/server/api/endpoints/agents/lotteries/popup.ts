/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { MetaService } from '@/core/MetaService.js';
import { AgentLotteryService } from '@/core/AgentLotteryService.js';
import { publicLotteryResSchema } from './_schemas.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:chat',
	res: {
		type: 'object',
		optional: false,
		nullable: false,
		properties: {
			lottery: { ...publicLotteryResSchema, nullable: true },
			serverNow: { type: 'string', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private metaService: MetaService,
		private agentLotteryService: AgentLotteryService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const instance = await this.metaService.fetch(true);
			if (!instance.agentFeatureEnabled) {
				return { lottery: null, serverNow: new Date().toISOString() };
			}
			return this.agentLotteryService.getPopupLotteryForUser(me.id);
		});
	}
}
