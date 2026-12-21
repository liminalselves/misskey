/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from './fixtures.js';
import { api } from './shared.js';
import { BASE_URL, closeUserSetupDialog, registerUser, resetState, signIn } from './utils.js';

test('a narrow timeline can scroll through several pages without duplicate notes', async ({ page }) => {
	await resetState();
	await registerUser('admin', 'pass', true);
	const alice = await registerUser('alice', 'alice1234');
	for (let start = 0; start < 50; start += 10) {
		await Promise.all(Array.from({ length: 10 }, (_, index) => api(BASE_URL, 'notes/create', {
			i: alice.token,
			text: `Pagination note ${start + index}`,
		})));
	}

	await page.setViewportSize({ width: 375, height: 667 });
	await signIn(page, 'alice', 'alice1234');
	await closeUserSetupDialog(page);
	await page.goto('/timeline');

	const notes = page.locator('[data-scroll-anchor]').filter({ hasText: /Pagination note \d+/ });
	const more = page.getByRole('button', { name: 'Load more', exact: true });
	await expect(notes).toHaveCount(15);
	await more.scrollIntoViewIfNeeded();
	await expect(notes).toHaveCount(45);
	await more.scrollIntoViewIfNeeded();
	await expect(notes).toHaveCount(50);

	const ids = await notes.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-scroll-anchor')));
	expect(new Set(ids).size).toBe(50);
});
