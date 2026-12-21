/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from './fixtures.js';
import { registerUser, resetState } from './utils.js';

test.use({ serviceWorkers: 'block' });

test('visitor chart waits for the viewport and recovers from a failed request', async ({ page }) => {
	await resetState();
	await registerUser('admin', 'pass', true);
	await page.setViewportSize({ width: 375, height: 330 });

	let requests = 0;
	let shouldFail = true;
	await page.route('**/api/charts/active-users', async route => {
		requests++;
		if (shouldFail) {
			await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE' } } });
		} else {
			await route.continue();
		}
	});

	await page.goto('/');
	await expect(page.getByTestId('signin')).toBeVisible();
	const chart = page.getByTestId('visitor-activity-chart');
	await expect(chart).not.toBeInViewport();
	expect(requests).toBe(0);

	await chart.scrollIntoViewIfNeeded();
	const retry = chart.getByRole('button', { name: 'Retry' });
	await expect.poll(() => requests).toBe(1);
	await expect(retry).toBeVisible();

	shouldFail = false;
	await retry.click();
	await expect(chart.locator('canvas')).toBeVisible();
	await expect(retry).toHaveCount(0);
	expect(requests).toBe(2);
});
