/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentService } from '@/core/AgentService.js';
import { MetaService } from '@/core/MetaService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'write:admin',
	limit: { duration: ms('1hour'), max: 120 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			ok: { type: 'boolean', optional: false, nullable: false },
			autoAiReviewEnabled: { type: 'boolean', optional: false, nullable: false },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		enabled: { type: 'boolean' },
	},
	required: ['enabled'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private agentService: AgentService,
		private metaService: MetaService,
		private moderationLogService: ModerationLogService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const beforeMeta = await this.metaService.fetch(true);
			const beforeEnabled = beforeMeta.agentReviewAutoAiEnabled === true;
			const updated = await this.metaService.update({ agentReviewAutoAiEnabled: ps.enabled });
			const afterEnabled = updated.agentReviewAutoAiEnabled === true;
			if (beforeEnabled !== afterEnabled) {
				await this.moderationLogService.logSafely(me, 'updateServerSettings', {
					before: { agentReviewAutoAiEnabled: beforeEnabled },
					after: { agentReviewAutoAiEnabled: afterEnabled },
				});
			}
			return { ok: true, autoAiReviewEnabled: afterEnabled };
		});
	}
}
