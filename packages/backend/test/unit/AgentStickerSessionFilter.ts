/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, test, expect, vi } from 'vitest';
import { AgentStickerService, AGENT_STICKER_FILTER_NONE } from '@/core/AgentStickerService.js';
import {
	normalizeStickerDisabledIds,
	stripBlockedStickerTokensForLlm,
	AGENT_STICKER_USER_PLACEHOLDER,
	AGENT_STICKER_ASSISTANT_EMPTY_PLACEHOLDER,
	AGENT_SESSION_STICKER_DISABLED_MAX,
} from '@/core/agent-sticker-utils.js';
import type { AgentStickerBlockRule } from '@/core/agent-sticker-utils.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';
import type { MiMeta } from '@/models/Meta.js';

const noBlock: AgentStickerBlockRule = { allCharacterTags: false, characterKeys: new Set(), emojiNames: new Set() };

describe('normalizeStickerDisabledIds', () => {
	test('keeps valid ids once, drops junk and non-arrays', () => {
		expect(normalizeStickerDisabledIds(['emoji:happy', 'character:smug', 'emoji:happy', 'emoji:', 'character:a b', 1, null, 'other:x']))
			.toEqual(['emoji:happy', 'character:smug']);
		expect(normalizeStickerDisabledIds(undefined)).toEqual([]);
		expect(normalizeStickerDisabledIds('emoji:happy')).toEqual([]);
	});

	test('caps the list length', () => {
		const many = Array.from({ length: AGENT_SESSION_STICKER_DISABLED_MAX + 50 }, (_, i) => `emoji:e${i}`);
		expect(normalizeStickerDisabledIds(many)).toHaveLength(AGENT_SESSION_STICKER_DISABLED_MAX);
	});
});

describe('stripBlockedStickerTokensForLlm', () => {
	test('is a no-op when nothing is blocked', () => {
		const text = ':happy: [[agent_sticker key=smug]]';
		expect(stripBlockedStickerTokensForLlm(text, noBlock, 'assistant')).toBe(text);
	});

	test('feature off: removes every character tag from assistant text and tidies blank lines', () => {
		const rule: AgentStickerBlockRule = { allCharacterTags: true, characterKeys: new Set(), emojiNames: new Set() };
		expect(stripBlockedStickerTokensForLlm('好的\n[[agent_sticker key=smug]]\n\n再见', rule, 'assistant')).toBe('好的\n\n再见');
	});

	test('only listed keys / emoji names are removed; others and plain colons stay', () => {
		const rule: AgentStickerBlockRule = { allCharacterTags: false, characterKeys: new Set(['smug']), emojiNames: new Set(['happy']) };
		const text = '时间 12:30:45 :happy: :cry: [[agent_sticker key=smug]] [[agent_sticker key=shy]]';
		expect(stripBlockedStickerTokensForLlm(text, rule, 'assistant')).toBe('时间 12:30:45  :cry:  [[agent_sticker key=shy]]');
	});

	test('user text gets a neutral placeholder instead of vanishing', () => {
		const rule: AgentStickerBlockRule = { allCharacterTags: false, characterKeys: new Set(), emojiNames: new Set(['happy']) };
		expect(stripBlockedStickerTokensForLlm('今天:happy:', rule, 'user')).toBe(`今天${AGENT_STICKER_USER_PLACEHOLDER}`);
	});

	test('assistant message that becomes empty never reaches the model as empty content', () => {
		const rule: AgentStickerBlockRule = { allCharacterTags: true, characterKeys: new Set(), emojiNames: new Set() };
		const out = stripBlockedStickerTokensForLlm('[[agent_sticker key=smug]]', rule, 'assistant');
		expect(out).toBe(AGENT_STICKER_ASSISTANT_EMPTY_PLACEHOLDER);
		expect(out).not.toContain('表情');
	});
});

function createService(overrides: { emojiRows?: { name: string; agentDescription: string }[]; localNames?: string[] } = {}) {
	const queryBuilder = {
		select: vi.fn().mockReturnThis(),
		where: vi.fn().mockReturnThis(),
		andWhere: vi.fn().mockReturnThis(),
		orderBy: vi.fn().mockReturnThis(),
		take: vi.fn().mockReturnThis(),
		getMany: vi.fn(async () => overrides.emojiRows ?? []),
	};
	const emojis = { createQueryBuilder: vi.fn(() => queryBuilder) };
	const customEmoji = { localEmojisCache: { fetch: vi.fn(async () => new Map((overrides.localNames ?? []).map(n => [n, {}]))) } };
	const driveFileEntity = { packManyByIdsMap: vi.fn(async (ids: string[]) => new Map(ids.map(id => [id, { id }]))) };
	// 构造参数顺序：config、redis、emojis、driveFiles、userProfiles、vision、usage、customEmoji、httpRequest、driveFileEntity
	const service = new AgentStickerService(
		undefined as never, undefined as never, emojis as never, undefined as never, undefined as never,
		undefined as never, undefined as never, customEmoji as never, undefined as never, driveFileEntity as never,
	);
	return { service, queryBuilder, customEmoji };
}

const instance = { agentStickerEnabled: true, agentStickerMaxPerMessage: 3, agentEmojiPromptMaxCount: 200 } as MiMeta;
const character = { stickers: [
	{ key: 'smug', fileId: 'f1', description: '得意' },
	{ key: 'shy', fileId: 'f2', description: '害羞' },
] } as unknown as MiAgentCharacter;

describe('AgentStickerService session filter', () => {
	test('resolveSessionFilter: enabled session derives block rule from the disabled list without touching the emoji cache', async () => {
		const { service, customEmoji } = createService();
		const filter = await service.resolveSessionFilter({ stickerEnabled: true, stickerDisabled: ['emoji:happy', 'character:smug'] });
		expect(filter.enabled).toBe(true);
		expect(filter.blockRule.allCharacterTags).toBe(false);
		expect([...filter.blockRule.emojiNames]).toEqual(['happy']);
		expect([...filter.blockRule.characterKeys]).toEqual(['smug']);
		expect(customEmoji.localEmojisCache.fetch).not.toHaveBeenCalled();
	});

	test('resolveSessionFilter: a disabled session blocks every local emoji name and all character tags', async () => {
		const { service } = createService({ localNames: ['happy', 'cry'] });
		const filter = await service.resolveSessionFilter({ stickerEnabled: false, stickerDisabled: [] });
		expect(filter.enabled).toBe(false);
		expect(filter.blockRule.allCharacterTags).toBe(true);
		expect([...filter.blockRule.emojiNames].sort()).toEqual(['cry', 'happy']);
	});

	test('buildSystemBlocks: session switch off injects nothing and does not query emojis', async () => {
		const { service, queryBuilder } = createService({ emojiRows: [{ name: 'happy', agentDescription: '开心' }] });
		const filter = await service.resolveSessionFilter({ stickerEnabled: false, stickerDisabled: [] });
		const result = await service.buildSystemBlocks(instance, character, filter);
		expect(result).toEqual({ block: '', emojiList: [], stickerKeys: [] });
		expect(queryBuilder.getMany).not.toHaveBeenCalled();
	});

	test('buildSystemBlocks: disabled character stickers are left out of the prompt and key list', async () => {
		const { service } = createService();
		const filter = await service.resolveSessionFilter({ stickerEnabled: true, stickerDisabled: ['character:smug'] });
		const result = await service.buildSystemBlocks(instance, character, filter);
		expect(result.stickerKeys).toEqual(['shy']);
		expect(result.block).toContain('shy');
		expect(result.block).not.toContain('smug');
	});

	test('buildSystemBlocks: all character stickers disabled and no emoji means no block', async () => {
		const { service } = createService();
		const filter = await service.resolveSessionFilter({ stickerEnabled: true, stickerDisabled: ['character:smug', 'character:shy'] });
		expect((await service.buildSystemBlocks(instance, character, filter)).block).toBe('');
	});

	test('buildSystemBlocks: disabled emoji are excluded in SQL before the limit so the quota is refilled', async () => {
		const { service, queryBuilder } = createService({ emojiRows: [{ name: 'cry', agentDescription: '大哭' }] });
		const filter = await service.resolveSessionFilter({ stickerEnabled: true, stickerDisabled: ['emoji:happy'] });
		const result = await service.buildSystemBlocks(instance, character, filter);
		expect(queryBuilder.andWhere).toHaveBeenCalledWith('emoji.name NOT IN (:...excludedNames)', { excludedNames: ['happy'] });
		expect(result.emojiList).toEqual([{ name: 'cry', description: '大哭' }]);
		expect(result.block).toContain(':cry:');
	});

	test('buildSystemBlocks: default filter keeps prior behaviour', async () => {
		const { service } = createService();
		const result = await service.buildSystemBlocks(instance, character, AGENT_STICKER_FILTER_NONE);
		expect(result.stickerKeys).toEqual(['smug', 'shy']);
	});

	test('enforceReplyLimits: blocked emoji names are removed even when the model still emits them', () => {
		const { service } = createService();
		const out = service.enforceReplyLimits('a :happy: b :cry: c', {
			enabled: true, max: 3, emojiNames: new Set(['cry']), stickerKeys: new Set(), blockedEmojiNames: new Set(['happy']),
		});
		expect(out).toBe('a  b :cry: c');
	});

	test('enforceReplyLimits: session switch off removes local emoji codes and character tags alike', () => {
		const { service } = createService();
		const out = service.enforceReplyLimits(':happy: x [[agent_sticker key=smug]]', {
			enabled: false, max: 3, emojiNames: new Set(), stickerKeys: new Set(), blockedEmojiNames: new Set(['happy']),
		});
		expect(out).toBe(' x ');
	});

	test('listForSession: marks each entry with its enabled state and keeps site-listed items', async () => {
		const { service } = createService({ emojiRows: [{ name: 'happy', agentDescription: '开心' }, { name: 'cry', agentDescription: '大哭' }] });
		const list = await service.listForSession(instance, { stickerDisabled: ['emoji:cry', 'character:shy'] }, character);
		expect(list.emojis).toEqual([
			{ name: 'happy', description: '开心', enabled: true },
			{ name: 'cry', description: '大哭', enabled: false },
		]);
		expect(list.characterStickers.map(s => [s.key, s.enabled])).toEqual([['smug', true], ['shy', false]]);
		expect(list.characterStickers[0].file).toEqual({ id: 'f1' });
	});
});
