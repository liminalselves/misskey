/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type { MiMeta } from '@/models/Meta.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { AgentService } from '@/core/AgentService.js';

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'read:admin',
	limit: { duration: ms('1hour'), max: 120 },
	res: { type: 'array', optional: false, nullable: false, items: { type: 'object', additionalProperties: true } },
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
	required: [],
} as const;

/** 治理页 AI 生图筛选用：列出站点配置的绘图模型（id + 显示名），不含密钥等配置。 */
@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.meta)
		private serverSettings: MiMeta,

		private agentService: AgentService,
	) {
		super(meta, paramDef, async () => {
			this.agentService.assertAgentsEnabled();
			const models = Array.isArray(this.serverSettings.agentImageModels) ? this.serverSettings.agentImageModels : [];
			return models
				.filter(m => typeof m.id === 'string')
				.map(m => ({
					id: m.id,
					name: typeof m.name === 'string' && m.name.trim() !== '' ? m.name.trim() : m.id,
				}));
		});
	}
}
