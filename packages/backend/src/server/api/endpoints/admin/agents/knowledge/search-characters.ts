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
import { escapeIlikePattern } from '../governance/_utils.js';

/** 白名单添加用：按角色名模糊或角色 id 精确查找，标注是否已在白名单 */
export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireAdmin: true,
	kind: 'read:admin',
	limit: { duration: ms('1hour'), max: 1200 },
	res: { type: 'array', optional: false, nullable: false, items: { type: 'object', additionalProperties: true } },
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		query: { type: 'string', minLength: 1, maxLength: 128 },
	},
	required: ['query'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.agentKnowledgeSourcesRepository)
		private agentKnowledgeSourcesRepository: AgentKnowledgeSourcesRepository,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private userEntityService: UserEntityService,
	) {
		super(meta, paramDef, async (ps) => {
			const q = ps.query.trim();
			const characters = await this.agentCharactersRepository.createQueryBuilder('c')
				.select(['c.id', 'c.name', 'c.userId', 'c.avatarFileId', 'c.isPublished'])
				.where('c.id = :id OR c.name ILIKE :name', { id: q, name: `%${escapeIlikePattern(q)}%` })
				.orderBy('c.updatedAt', 'DESC')
				.limit(20)
				.getMany();
			if (characters.length === 0) return [];
			const allowedRows = await this.agentKnowledgeSourcesRepository.find({ where: { characterId: In(characters.map(c => c.id)), allowed: true }, select: { characterId: true } });
			const allowed = new Set(allowedRows.map(r => r.characterId));
			const users = await this.usersRepository.findBy({ id: In([...new Set(characters.map(c => c.userId))]) });
			const packedUsers = new Map((await this.userEntityService.packMany(users, null)).map(u => [u.id, u]));
			return characters.map(c => ({
				characterId: c.id,
				characterName: c.name,
				avatarFileId: c.avatarFileId,
				isPublished: c.isPublished,
				user: packedUsers.get(c.userId) ?? null,
				allowed: allowed.has(c.id),
			}));
		});
	}
}
