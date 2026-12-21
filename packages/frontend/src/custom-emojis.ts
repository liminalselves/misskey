/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { shallowRef, computed, markRaw, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import { get, set } from '@/utility/idb-proxy.js';

export const customEmojis = shallowRef<Misskey.entities.EmojiSimple[]>([]);
let cachedTags: string[] | null = null;
export const customEmojiCategories = computed<[ ...string[], null ]>(() => {
	const categories = new Set<string>();
	for (const emoji of customEmojis.value) {
		if (emoji.category && emoji.category !== 'null') {
			categories.add(emoji.category);
		}
	}
	return markRaw([...Array.from(categories), null]);
});

export const customEmojisMap = new Map<string, Misskey.entities.EmojiSimple>();
watch(customEmojis, emojis => {
	cachedTags = null;
	customEmojisMap.clear();
	for (const emoji of emojis) {
		customEmojisMap.set(emoji.name, emoji);
	}
}, { flush: 'sync' });

function cacheEmojis(emojis: Misskey.entities.EmojiSimple[]) {
	// A full localStorage fallback must not turn a successful refresh into a boot error.
	return set('emojis', emojis).then(() => true, () => false);
}

export function addCustomEmoji(emoji: Misskey.entities.EmojiSimple) {
	customEmojis.value = [emoji, ...customEmojis.value];
	void cacheEmojis(customEmojis.value);
}

export function updateCustomEmojis(emojis: Misskey.entities.EmojiSimple[]) {
	const updates = new Map(emojis.map(emoji => [emoji.name, emoji]));
	customEmojis.value = customEmojis.value.map(item => updates.get(item.name) ?? item);
	void cacheEmojis(customEmojis.value);
}

export function removeCustomEmojis(emojis: Misskey.entities.EmojiSimple[]) {
	const removed = new Set(emojis.map(emoji => emoji.name));
	customEmojis.value = customEmojis.value.filter(item => !removed.has(item.name));
	void cacheEmojis(customEmojis.value);
}

export async function fetchCustomEmojis(force = false) {
	const now = Date.now();

	let res;
	if (force) {
		res = await misskeyApi('emojis', {});
	} else {
		const [cached, lastFetchedAt] = await Promise.all([get('emojis'), get('lastEmojisFetchedAt')]).catch(() => [null, null]);
		if (Array.isArray(cached)) {
			customEmojis.value = cached;
			if (lastFetchedAt && (now - lastFetchedAt) < 1000 * 60 * 60) return;
		}
		res = await misskeyApiGet('emojis', {});
	}

	customEmojis.value = res.emojis;
	const saved = cacheEmojis(res.emojis).then(async ok => {
		if (ok) await set('lastEmojisFetchedAt', now).catch(() => {});
	});
	// clearCache reloads the page as soon as a forced refresh returns.
	if (force) await saved;
}

export function getCustomEmojiTags() {
	if (cachedTags) return cachedTags;

	const tags = new Set<string>();
	for (const emoji of customEmojis.value) {
		for (const tag of emoji.aliases) {
			tags.add(tag);
		}
	}
	const res = Array.from(tags);
	cachedTags = res;
	return res;
}
