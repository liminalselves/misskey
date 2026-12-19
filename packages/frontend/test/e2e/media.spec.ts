/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures.js';
import { api } from './shared.js';
import { assertOk, BASE_URL, closeUserSetupDialog, registerUser, resetState, signIn } from './utils.js';

test('lightbox opens the selected image and moves to the previous image', async ({ page }) => {
	await resetState();
	await registerUser('admin', 'pass', true);
	const alice = await registerUser('alice', 'alice1234');
	const files = await Promise.all(['192.png', 'with-alpha.png'].map(async name => {
		const contents = await readFile(new URL(`../../../backend/test/resources/${name}`, import.meta.url));
		const form = new FormData();
		form.set('i', alice.token);
		form.set('file', new Blob([contents], { type: 'image/png' }), name);
		const response = await fetch(`${BASE_URL}/api/drive/files/create`, { method: 'POST', body: form });
		assertOk(response.status, '/api/drive/files/create');
		return await response.json() as { id: string; url: string };
	}));
	const { createdNote } = await api(BASE_URL, 'notes/create', {
		i: alice.token,
		text: 'Lightbox test',
		fileIds: files.map(file => file.id),
	});

	await page.setViewportSize({ width: 420, height: 650 });
	await signIn(page, 'alice', 'alice1234');
	await closeUserSetupDialog(page);
	await page.goto(`/notes/${createdNote.id}`);
	await page.getByTitle('with-alpha.png', { exact: true }).first().click();

	const lightboxImage = (url: string) => page.locator(`img[src="${url}"][draggable="false"][alt]`);
	const previous = lightboxImage(createdNote.files[0].url);
	const selected = lightboxImage(createdNote.files[1].url);
	await expect(selected).toBeInViewport();
	await expect.poll(() => selected.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
	await page.keyboard.press('ArrowLeft');
	await expect(previous).toBeInViewport();
	await expect(selected).not.toBeInViewport();
	await page.keyboard.press('Escape');
	await expect(previous).toHaveCount(0);

	await page.goto('/my/drive');
	await expect(page.locator(`[data-drive-file="${files[0].id}"]`)).toBeVisible();
	await expect(page.locator(`[data-drive-file="${files[1].id}"]`)).toBeVisible();
});
