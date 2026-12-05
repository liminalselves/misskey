/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { isTouchContextmenu } from '@/utility/touch.js';

function contextmenuEvent(pointerType?: string): MouseEvent {
	return Object.assign(new MouseEvent('contextmenu'), pointerType == null ? {} : { pointerType });
}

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
