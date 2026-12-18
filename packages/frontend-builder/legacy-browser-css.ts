/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** Oldest engines accepted by check-browser.js; Vite also uses it as the CSS minify target. */
export const legacyBrowserTargets = ['chrome90', 'firefox89', 'safari15'];

type CssNode = {
	type: string;
	prop?: string;
	value?: string;
	important?: boolean;
	parent?: CssNode;
	nodes?: CssNode[];
	clone(overrides?: Record<string, unknown>): CssNode;
	removeAll?(): void;
	append?(...nodes: CssNode[]): void;
	after?(node: CssNode): void;
};

type PostcssApi = {
	atRule(props: { name: string; params: string }): CssNode;
};

const clipProps = new Set(['overflow', 'overflow-x', 'overflow-y']);

/**
 * Safari before 16 ignores overflow: clip and keeps the content overflowing,
 * so emit an equivalent hidden fallback guarded by @supports.
 */
export function overflowClipFallback() {
	return {
		postcssPlugin: 'misskey-overflow-clip-fallback',
		Rule(rule: CssNode, { atRule }: PostcssApi) {
			const declarations = (rule.nodes ?? []).filter(node =>
				node.type === 'decl' && clipProps.has(node.prop ?? '') && /\bclip\b/.test(node.value ?? ''));
			if (declarations.length === 0) return;
			if (rule.parent?.type === 'atrule' && (rule.parent as CssNode & { params?: string }).params === 'not (overflow: clip)') return;

			const fallback = rule.clone();
			fallback.removeAll!();
			fallback.append!(...declarations.map(node => node.clone({ value: node.value!.replace(/\bclip\b/g, 'hidden') })));
			const supports = atRule({ name: 'supports', params: 'not (overflow: clip)' });
			supports.append!(fallback);
			rule.after!(supports);
		},
	};
}
overflowClipFallback.postcss = true;
