/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentLibraryAiReviewService, libraryAiReviewErrors } from '@/core/AgentLibraryAiReviewService.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'write:admin',
	limit: { duration: ms('1hour'), max: 120 },
	errors: libraryAiReviewErrors,
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			reviewAiSuggestion: {
				type: 'object',
				optional: false, nullable: true,
				additionalProperties: true,
			},
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		kind: { type: 'string', enum: ['character', 'style'] },
		id: { type: 'string', format: 'misskey:id' },
	},
	required: ['kind', 'id'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private agentService: AgentService,
		private agentLibraryAiReviewService: AgentLibraryAiReviewService,
	) {
		super(meta, paramDef, async (ps) => {
			this.agentService.assertAgentsEnabled();
			const reviewAiSuggestion = await this.agentLibraryAiReviewService.runManualReview({
				kind: ps.kind,
				targetId: ps.id,
			});
			return { reviewAiSuggestion };
		});
	}
}
