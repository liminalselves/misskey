/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { beforeEach, expect, test, vi } from 'vitest';
import { customEmojis, customEmojisMap, fetchCustomEmojis, getCustomEmojiTags, removeCustomEmojis, updateCustomEmojis } from '@/custom-emojis.js';

const { get, set, api } = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), api: vi.fn() }));
vi.mock('@/utility/idb-proxy.js', () => ({ get, set }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: api, misskeyApiGet: api }));

const emoji = { name: 'cat', aliases: ['kitty'], url: '/cat.png', category: null, localOnly: false, isSensitive: false, roleIdsThatCanBeUsedThisEmojiAsReaction: [] };

beforeEach(() => {
	vi.resetAllMocks();
	customEmojis.value = [];
	set.mockResolvedValue(undefined);
	api.mockResolvedValue({ emojis: [emoji] });
});

test('hydrates the lookup and invalidates cached tags on updates and removals', async () => {
	get.mockResolvedValueOnce([emoji]).mockResolvedValueOnce(Date.now());
	await fetchCustomEmojis();
	expect(api).not.toHaveBeenCalled();
	expect(customEmojisMap.get('cat')).toEqual(emoji);
	expect(getCustomEmojiTags()).toEqual(['kitty']);
	updateCustomEmojis([{ ...emoji, aliases: ['kitten'] }]);
	expect(getCustomEmojiTags()).toEqual(['kitten']);
	removeCustomEmojis([emoji]);
	expect(customEmojisMap.size).toBe(0);
	expect(getCustomEmojiTags()).toEqual([]);
});

test('a timestamp without cached emojis cannot suppress a refresh', async () => {
	get.mockResolvedValueOnce(null).mockResolvedValueOnce(Date.now());
	await fetchCustomEmojis();
	expect(api).toHaveBeenCalledOnce();
	expect(customEmojisMap.has('cat')).toBe(true);
});

test('a failed cache write never marks an old cache fresh', async () => {
	set.mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
	await fetchCustomEmojis(true);
	expect(customEmojisMap.has('cat')).toBe(true);
	expect(set).toHaveBeenCalledExactlyOnceWith('emojis', [emoji]);
});
