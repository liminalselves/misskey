/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { AgentCharactersRepository, AgentKnowledgeSourcesRepository, UsersRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';

/** 知识源白名单：只列 allowed=true 的角色，附作者与配置状态（不含地址与令牌） */
export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireAdmin: true,
	kind: 'read:admin',
	limit: { duration: ms('1hour'), max: 600 },
	res: { type: 'array', optional: false, nullable: false, items: { type: 'object', additionalProperties: true } },
} as const;

export const paramDef = {
	type: 'object',
	properties: {},
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentKnowledgeSourcesRepository)
		private agentKnowledgeSourcesRepository: AgentKnowledgeSourcesRepository,

		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private userEntityService: UserEntityService,
	) {
		super(meta, paramDef, async () => {
			const rows = await this.agentKnowledgeSourcesRepository.find({ where: { allowed: true }, order: { updatedAt: 'DESC' } });
			if (rows.length === 0) return [];
			const characters = await this.agentCharactersRepository.find({
				where: { id: In(rows.map(r => r.characterId)) },
				select: { id: true, name: true, userId: true, avatarFileId: true, isPublished: true },
			});
			const characterMap = new Map(characters.map(c => [c.id, c]));
			const users = await this.usersRepository.findBy({ id: In([...new Set(characters.map(c => c.userId))]) });
			const packedUsers = new Map((await this.userEntityService.packMany(users, null)).map(u => [u.id, u]));
			return rows.flatMap(r => {
				const c = characterMap.get(r.characterId);
				if (c == null) return [];
				return [{
					characterId: r.characterId,
					characterName: c.name,
					avatarFileId: c.avatarFileId,
					isPublished: c.isPublished,
					user: packedUsers.get(c.userId) ?? null,
					enabled: r.enabled,
					configured: r.url != null,
					allowedAt: r.updatedAt.toISOString(),
				}];
			});
		});
	}
}
