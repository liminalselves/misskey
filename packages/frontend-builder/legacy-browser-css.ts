/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { CSSOptions } from 'vite';

/** Oldest engines accepted by check-browser.js; Vite also uses it as the CSS minify target. */
export const legacyBrowserTargets = ['chrome90', 'firefox89', 'safari15'];

// Use the PostCSS types bundled with Vite so the two clients share its plugin API.
type PostcssOptions = Exclude<CSSOptions['postcss'], string | undefined>;
type PostcssPlugin = Extract<NonNullable<PostcssOptions['plugins']>[number], { postcssPlugin: string }>;

const clipProps = new Set(['overflow', 'overflow-x', 'overflow-y']);

/**
 * Keep fallbacks next to their source so CSS modules and the cascade apply to both.
 */
export function legacyBrowserCss(): PostcssPlugin {
	// Adding overflow fallbacks below a container makes PostCSS visit it again.
	const expanded = new WeakSet<object>();
	return {
		postcssPlugin: 'misskey-legacy-browser-css',
		AtRule(rule, { atRule }) {
			// Approximate anonymous width queries on older mobile engines. Named and
			// style queries cannot be expressed in terms of the viewport.
			if (rule.name !== 'container' || !/^\((min|max)-width:\s*\d+px\)$/.test(rule.params)) return;
			if (expanded.has(rule)) return;
			expanded.add(rule);
			const supports = atRule({ name: 'supports', params: 'not (container-type: inline-size)' });
			supports.append(rule.clone({ name: 'media' }));
			rule.after(supports);
		},
		Rule(rule, { atRule }) {
			const declarations = rule.nodes.filter(node => node.type === 'decl').filter(node => clipProps.has(node.prop));
			if (!declarations.some(node => /(^|\s)clip(\s|$)/.test(node.value))) return;
			if (rule.parent?.type === 'atrule' && rule.parent.params === 'not (overflow: clip)') return;

			// Replay both axes in order. A trailing overflow:hidden alone would
			// override overflow-y:scroll on the main page and prevent scrolling.
			const fallback = rule.clone();
			fallback.removeAll();
			fallback.append(...declarations.map(node => node.clone({ value: node.value.replace(/(^|\s)clip(?=\s|$)/g, '$1hidden') })));
			const supports = atRule({ name: 'supports', params: 'not (overflow: clip)' });
			supports.append(fallback);
			rule.after(supports);
		},
	};
}
legacyBrowserCss.postcss = true;
