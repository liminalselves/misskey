/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { createMediaGalleryScope } from '@/utility/media-gallery-scope.js';
import type { MediaGalleryMember } from '@/utility/media-gallery-scope.js';

function makeEl(rect: { top: number; left?: number; width?: number; height?: number }, connected = true): HTMLElement {
	const el = document.createElement('div');
	if (connected) document.body.appendChild(el);
	el.getBoundingClientRect = () => ({
		top: rect.top, left: rect.left ?? 0, width: rect.width ?? 100, height: rect.height ?? 100,
		bottom: rect.top + (rect.height ?? 100), right: (rect.left ?? 0) + (rect.width ?? 100), x: rect.left ?? 0, y: rect.top, toJSON: () => ({}),
	});
	return el;
}

function member(el: HTMLElement | null, tag: string): MediaGalleryMember {
	return { getEl: () => el, build: () => ({ contents: [{ id: tag, type: 'image', url: `/${tag}` }], revealedIds: [] }) };
}

describe('media gallery scope', () => {
	test('sorts members by visual position, not registration order', () => {
		const scope = createMediaGalleryScope();
		// column-reverse 时间线：后注册的（较新的消息）在版面上更靠下，先注册的反而在下方，须按位置而非登记顺序
		scope.register(member(makeEl({ top: 300 }), 'newest'));
		scope.register(member(makeEl({ top: 100 }), 'oldest'));
		scope.register(member(makeEl({ top: 200 }), 'middle'));
		expect(scope.sortedMembers().map(m => m.build().contents[0].id)).toEqual(['oldest', 'middle', 'newest']);
	});

	test('skips detached, hidden and unmounted members', () => {
		const scope = createMediaGalleryScope();
		scope.register(member(makeEl({ top: 100 }), 'visible'));
		scope.register(member(makeEl({ top: 50, width: 0, height: 0 }), 'hidden'));
		scope.register(member(makeEl({ top: 10 }, false), 'detached'));
		scope.register(member(null, 'unmounted'));
		expect(scope.sortedMembers().map(m => m.build().contents[0].id)).toEqual(['visible']);
	});

	test('unregister removes the member', () => {
		const scope = createMediaGalleryScope();
		const off = scope.register(member(makeEl({ top: 100 }), 'a'));
		scope.register(member(makeEl({ top: 200 }), 'b'));
		off();
		expect(scope.sortedMembers().map(m => m.build().contents[0].id)).toEqual(['b']);
	});
});
