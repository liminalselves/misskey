/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentModelUsageService } from '@/core/AgentModelUsageService.js';
import type { ModelSuccessAndUsage } from '@/core/AgentModelUsageService.js';

const USAGE_WINDOWS = ['1h', '24h', '7d'] as const;
type UsageWindow = typeof USAGE_WINDOWS[number];

const WINDOW_MS: Record<UsageWindow, number> = {
	'1h': 60 * 60 * 1000,
	'24h': 24 * 60 * 60 * 1000,
	'7d': 7 * 24 * 60 * 60 * 1000,
};

const SITE_CACHE_TTL_SEC: Record<UsageWindow, number> = {
	'1h': 60,
	'24h': 60,
	'7d': 180,
};

const MY_CACHE_TTL_SEC = 60;

function rowsToUsageMap(rows: ModelSuccessAndUsage[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const r of rows) {
		if (r.total > 0) {
			out[r.modelId] = r.total;
		}
	}
	return out;
}

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	kind: 'read:account',
	limit: { duration: ms('1min'), max: 60 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			window: {
				type: 'string',
				enum: USAGE_WINDOWS,
				optional: false, nullable: false,
			},
			siteUsage: {
				type: 'object',
				optional: false, nullable: false,
				additionalProperties: {
					type: 'integer',
					optional: false, nullable: false,
				},
			},
			myUsage: {
				type: 'object',
				optional: false, nullable: false,
				additionalProperties: {
					type: 'integer',
					optional: false, nullable: false,
				},
			},
		},
		required: ['window', 'siteUsage', 'myUsage'],
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		window: { type: 'string', enum: USAGE_WINDOWS, default: '24h' },
		includeMine: { type: 'boolean', default: true },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private agentService: AgentService,
		private agentModelUsageService: AgentModelUsageService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();

			const window: UsageWindow = ps.window ?? '24h';
			const includeMine = ps.includeMine ?? true;
			const nowMinuteMs = Math.floor(Date.now() / 60_000) * 60_000;
			const since = new Date(nowMinuteMs - WINDOW_MS[window]);

			const [siteUsage, myUsage] = await Promise.all([
				this.agentModelUsageService.cachedJson(
					`agent:models:usageStats:site:${window}`,
					SITE_CACHE_TTL_SEC[window],
					async () => rowsToUsageMap(await this.agentModelUsageService.aggregateModelSuccessAndUsage({
						since,
						includeByok: false,
					})),
				),
				includeMine
					? this.agentModelUsageService.cachedJson(
						`agent:models:usageStats:user:${me.id}:${window}`,
						MY_CACHE_TTL_SEC,
						async () => rowsToUsageMap(await this.agentModelUsageService.aggregateModelSuccessAndUsage({
							since,
							userId: me.id,
							includeByok: true,
						})),
					)
					: Promise.resolve<Record<string, number>>({}),
			]);

			return {
				window,
				siteUsage,
				myUsage,
			};
		});
	}
}
