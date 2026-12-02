/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { AgentCharactersRepository, AgentKnowledgeSourcesRepository } from '@/models/_.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';
import type { MiAgentKnowledgeSource } from '@/models/AgentKnowledgeSource.js';
import { ApiError } from '@/server/api/error.js';

export const knowledgeErrors = {
	noSuchCharacter: { message: 'No such character.', code: 'NO_SUCH_CHARACTER', id: '5d3f0a2e-8c1b-4e7a-9b6d-2f4a1c8e7b30' },
	notAllowed: { message: 'This character is not allowed to use an external knowledge source.', code: 'KNOWLEDGE_NOT_ALLOWED', id: '9a1e6c4b-2d7f-4b3a-8e5c-1f0d7a9b6c21' },
	failed: { message: 'Knowledge source request failed.', code: 'KNOWLEDGE_SOURCE_FAILED', id: 'c7b2e9d1-4a6f-4c8e-b3d5-7e1a2f9c0b44' },
} as const;

/** 仅角色作者可读写；未进白名单时 requireAllowed 拒绝。 */
export async function loadOwnedKnowledge(
	agentCharactersRepository: AgentCharactersRepository,
	agentKnowledgeSourcesRepository: AgentKnowledgeSourcesRepository,
	characterId: string,
	userId: string,
	requireAllowed: boolean,
): Promise<{ character: MiAgentCharacter; source: MiAgentKnowledgeSource | null }> {
	const character = await agentCharactersRepository.findOneBy({ id: characterId });
	if (!character || character.userId !== userId) throw new ApiError(knowledgeErrors.noSuchCharacter);
	const source = await agentKnowledgeSourcesRepository.findOneBy({ characterId });
	if (requireAllowed && source?.allowed !== true) throw new ApiError(knowledgeErrors.notAllowed);
	return { character, source };
}

export function maskToken(token: string | null): string | null {
	if (!token) return null;
	return token.length <= 8 ? '••••' : `${token.slice(0, 3)}••••${token.slice(-4)}`;
}

export const knowledgeConfigSchema = {
	type: 'object',
	optional: false, nullable: false,
	properties: {
		allowed: { type: 'boolean', optional: false, nullable: false },
		enabled: { type: 'boolean', optional: false, nullable: false },
		url: { type: 'string', optional: false, nullable: true },
		authTokenMasked: { type: 'string', optional: false, nullable: true },
		toolName: { type: 'string', optional: false, nullable: false },
		historyCount: { type: 'integer', optional: false, nullable: false },
		maxTokens: { type: 'integer', optional: false, nullable: false },
	},
} as const;

export function packKnowledgeConfig(source: MiAgentKnowledgeSource | null) {
	return {
		allowed: source?.allowed === true,
		enabled: source?.enabled === true,
		url: source?.url ?? null,
		authTokenMasked: maskToken(source?.authToken ?? null),
		toolName: source?.toolName ?? 'search',
		historyCount: source?.historyCount ?? 3,
		maxTokens: source?.maxTokens ?? 1500,
	};
}
