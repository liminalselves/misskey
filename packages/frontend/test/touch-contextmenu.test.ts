/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { isTouchContextmenu, longPressedTitle, shouldShowHoverOnLongPress } from '@/utility/touch.js';

function contextmenuEvent(pointerType?: string): MouseEvent {
	return Object.assign(new MouseEvent('contextmenu'), pointerType == null ? {} : { pointerType });
}

// the helper only builds menu data; its dialog, router and os dependencies are irrelevant here and slow to load
vi.mock('@/components/MkReactionUsersDialog.vue', () => ({ default: {} }));
vi.mock('@/router.js', () => ({ mainRouter: { pushByPath: () => {} } }));
vi.mock('@/os.js', () => ({ popup: () => ({ dispose: () => {} }) }));

describe('isTouchContextmenu', () => {
	test('touch long-press is detected by pointerType', () => {
		expect(isTouchContextmenu(contextmenuEvent('touch'))).toBe(true);
	});

	test('mouse right click is not touch', () => {
		expect(isTouchContextmenu(contextmenuEvent('mouse'))).toBe(false);
	});

	test('falls back to the last pointerdown when the event has no pointerType (older iOS/Firefox)', () => {
		window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }));
		expect(isTouchContextmenu(contextmenuEvent())).toBe(true);

		window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse' }));
		expect(isTouchContextmenu(contextmenuEvent())).toBe(false);
	});
});

describe('longPressedTitle', () => {
	test('returns the nearest title up to the menu owner', () => {
		const owner = document.createElement('div');
		owner.title = 'owner';
		const inner = document.createElement('span');
		inner.title = 'inner';
		const leaf = document.createElement('i');
		inner.appendChild(leaf);
		owner.appendChild(inner);
		document.body.appendChild(owner);
		const ev = new MouseEvent('contextmenu', { bubbles: true });
		owner.addEventListener('contextmenu', (e) => {
			expect(longPressedTitle(e)).toBe('inner');
		});
		leaf.dispatchEvent(ev);
		owner.remove();
	});

	test('does not climb above the menu owner', () => {
		const outer = document.createElement('div');
		outer.title = 'outer';
		const owner = document.createElement('div');
		outer.appendChild(owner);
		document.body.appendChild(outer);
		let seen: string | null | undefined;
		owner.addEventListener('contextmenu', (e) => { seen = longPressedTitle(e); });
		owner.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
		expect(seen).toBeNull();
		outer.remove();
	});
});

describe('shouldShowHoverOnLongPress', () => {
	test('ignores mouse right click and prevented events', () => {
		expect(shouldShowHoverOnLongPress(contextmenuEvent('mouse'))).toBe(false);
		const prevented = new MouseEvent('contextmenu', { cancelable: true });
		Object.assign(prevented, { pointerType: 'touch' });
		prevented.preventDefault();
		expect(shouldShowHoverOnLongPress(prevented)).toBe(false);
	});

	test('accepts a touch long-press', () => {
		expect(shouldShowHoverOnLongPress(contextmenuEvent('touch'))).toBe(true);
	});
});

describe('reactionUsersMenuItems', () => {
	const users = Array.from({ length: 35 }, (_, i) => ({ id: `u${i}`, username: `user${i}`, host: null, name: null } as never));

	test('previews at most 10 users and offers the rest behind a row', async () => {
		const { reactionUsersMenuItems, REACTION_USERS_PREVIEW } = await import('@/utility/reaction-users-menu.js');
		const items = reactionUsersMenuItems('回应', users, 35, { users, reaction: '❤' });
		expect(items.filter(i => 'type' in i && i.type === 'user')).toHaveLength(REACTION_USERS_PREVIEW);
		const more = items.at(-1) as { text: string };
		expect(more.text).toContain('+25');
	});

	test('adds no extra row when everyone fits', async () => {
		const { reactionUsersMenuItems } = await import('@/utility/reaction-users-menu.js');
		const few = users.slice(0, 3);
		const items = reactionUsersMenuItems('回应', few, 3, { users: few, reaction: '❤' });
		expect(items).toHaveLength(1 + 3);
	});
});
