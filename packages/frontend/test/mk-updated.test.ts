/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { render } from '@testing-library/vue';
import { defineComponent } from 'vue';
import { tokenizeInlineMarkdown } from '@/utility/inline-markdown.js';

vi.mock(import('@@/js/config.js'), async (importOriginal) => {
	const actual = await importOriginal();
	return {
		...actual,
		version: '2026.11.1-liminalselves.2',
		host: 'misskey.example.com',
	};
});

vi.mock('virtual:fork-changelog', () => ({
	forkChangelog: [
		{
			version: '2026.11.1-liminalselves.2',
			baseVersion: '2026.11.1',
			forkRevision: 2,
			notes: ['合并上游至 `2026.11.1`，支持 **加粗** 与 *斜体*。'],
			groups: [
				{
					title: '更新',
					kind: 'feature',
					items: [
						{ text: '支持 `code`、~~删除线~~ 与 [链接](https://example.com)', kind: null, children: ['缩进子条目内容'] },
						{ text: '第二条更新内容', kind: null, children: [] },
						{ text: '第三条更新内容', kind: null, children: [] },
					],
				},
				{
					title: '优化',
					kind: 'improve',
					items: [
						{ text: '第四条优化内容 `agent_model_usage_log`', kind: null, children: [] },
					],
				},
				{
					title: '修复',
					kind: 'fix',
					items: [
						{ text: '第五条修复内容', kind: null, children: [] },
					],
				},
			],
		},
	],
}));

vi.mock('@/utility/confetti.js', () => ({
	confetti: vi.fn(),
}));

vi.mock('@/router.js', () => ({
	mainRouter: {
		push: vi.fn(),
	},
}));

vi.mock('@/components/MkModal.vue', () => ({
	default: defineComponent({
		name: 'MkModal',
		props: ['preferType', 'zPriority'],
		emits: ['click', 'closed'],
		setup(_props, { slots, expose }) {
			expose({ close: vi.fn() });
			return () => slots.default?.({});
		},
	}),
}));

vi.mock('@/components/MkSparkle.vue', () => ({
	default: defineComponent({
		name: 'MkSparkle',
		setup(_props, { slots }) {
			return () => slots.default?.({});
		},
	}),
}));

const { default: MkUpdated } = await import('@/components/MkUpdated.vue');
const { default: MkForkChangelogRelease } = await import('@/components/MkForkChangelogRelease.vue');

describe('tokenizeInlineMarkdown', () => {
	test('tokenizes code, strong, em, strike, and safe links while preserving literal underscores', () => {
		const tokens = tokenizeInlineMarkdown(
			'支持 `agent_model_usage_log`、**加粗**、*斜体*、~~废弃~~ 与 [官网](https://example.com) 及 [xss](javascript:alert(1))',
		);
		expect(tokens).toEqual([
			{ type: 'text', text: '支持 ' },
			{ type: 'code', text: 'agent_model_usage_log' },
			{ type: 'text', text: '、' },
			{ type: 'strong', text: '加粗' },
			{ type: 'text', text: '、' },
			{ type: 'em', text: '斜体' },
			{ type: 'text', text: '、' },
			{ type: 'strike', text: '废弃' },
			{ type: 'text', text: ' 与 ' },
			{ type: 'link', text: '官网', href: 'https://example.com' },
			{ type: 'text', text: ' 及 [xss](javascript:alert(1))' },
		]);
	});
});

describe('MkUpdated', () => {
	test('renders full release notes, all groups, nested children, and inline markdown without truncating to 3 items', () => {
		const { container, getByText } = render(MkUpdated);

		expect(getByText('✨2026.11.1-liminalselves.2🚀')).toBeTruthy();
		// Notes and inline markdown
		expect(container.querySelector('code')?.textContent).toBe('2026.11.1');
		expect(container.querySelector('b')?.textContent).toBe('加粗');
		expect(container.querySelector('em')?.textContent).toBe('斜体');
		expect(container.querySelector('s')?.textContent).toBe('删除线');
		const link = container.querySelector('a._link') as HTMLAnchorElement | null;
		expect(link?.getAttribute('href')).toBe('https://example.com');

		// All groups and items beyond the previous 3-item limit
		expect(getByText('更新')).toBeTruthy();
		expect(getByText('优化')).toBeTruthy();
		expect(getByText('修复')).toBeTruthy();
		expect(getByText('缩进子条目内容')).toBeTruthy();
		expect(getByText('第五条修复内容')).toBeTruthy();
		expect(getByText('查看本站更新日志')).toBeTruthy();
	});
});

describe('MkForkChangelogRelease', () => {
	test('renders item kind tag when item kind differs from group kind', () => {
		const { getByText } = render(MkForkChangelogRelease, {
			props: {
				release: {
					version: '2026.11.1-liminalselves.2',
					baseVersion: '2026.11.1',
					forkRevision: 2,
					notes: [],
					groups: [
						{
							title: '更新内容',
							kind: 'other',
							items: [
								{ text: '紧急修复某问题', kind: 'fix', children: [] },
							],
						},
					],
				},
			},
		});

		expect(getByText('修复')).toBeTruthy();
		expect(getByText('紧急修复某问题')).toBeTruthy();
	});
});
