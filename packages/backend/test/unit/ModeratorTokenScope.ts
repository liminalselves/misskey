/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { RoleService } from '@/core/RoleService.js';

// Calls the method on a bare prototype instance so no DI / database is needed
function makeService(isModerator: boolean) {
	const service = Object.create(RoleService.prototype) as RoleService;
	// @bindThis defines getters on the prototype, so override with an own property
	Object.defineProperty(service, 'isModerator', { value: async () => isModerator });
	return service;
}

const me = { id: 'user1' };

describe('RoleService.isModeratorForToken', () => {
	test('session (no token) keeps moderator fallback', async () => {
		expect(await makeService(true).isModeratorForToken(me, null)).toBe(true);
		expect(await makeService(true).isModeratorForToken(me, undefined, 'read:admin:drive')).toBe(true);
		expect(await makeService(false).isModeratorForToken(me, null)).toBe(false);
	});

	test('app token without admin scope does not inherit moderator privileges', async () => {
		const token = { permission: ['read:chat', 'read:drive'] };
		expect(await makeService(true).isModeratorForToken(me, token)).toBe(false);
		expect(await makeService(true).isModeratorForToken(me, token, 'read:admin:drive')).toBe(false);
	});

	test('app token with matching admin scope inherits only when the account is a moderator', async () => {
		const token = { permission: ['read:drive', 'read:admin:drive'] };
		expect(await makeService(true).isModeratorForToken(me, token, 'read:admin:drive')).toBe(true);
		expect(await makeService(false).isModeratorForToken(me, token, 'read:admin:drive')).toBe(false);
		expect(await makeService(true).isModeratorForToken(me, token, 'write:admin:drive')).toBe(false);
	});
});
