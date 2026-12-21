/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { preprocessCSS, resolveConfig } from 'vite';
import { legacyBrowserCss } from '../../frontend-builder/legacy-browser-css.js';

test('legacy overflow preserves scroll axes and only width queries get a media fallback', async () => {
	const config = await resolveConfig({
		configFile: false,
		css: { postcss: { plugins: [legacyBrowserCss()] } },
	}, 'build');
	const { code } = await preprocessCSS(`
		.page { overflow: clip; overflow-y: scroll; }
		@container (max-width: 450px) { .note { overflow-x: clip !important; } }
		@container style(--a: b) { .header { color: red; } }
		@container left (min-width: 500px) { .column { display: flex; } }
	`, 'legacy.css', config);
	const css = code.replace(/\s+/g, '');
	expect(css).toContain('@supportsnot(overflow:clip){.page{overflow:hidden;overflow-y:scroll;}}');
	expect(css).toContain('@supportsnot(container-type:inline-size){@media(max-width:450px)');
	expect(css.match(/overflow-x:hidden!important/g)).toHaveLength(2);
	expect(css.match(/@media/g)).toHaveLength(1);
	expect(css.match(/@container/g)).toHaveLength(3);
});
