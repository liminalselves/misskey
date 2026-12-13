/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import MkForkChangelogRelease from './MkForkChangelogRelease.vue';
import type { StoryObj } from '@storybook/vue3';
import type { ForkChangelogRelease } from '../../lib/fork-changelog.js';

const sampleRelease: ForkChangelogRelease = {
	version: '2026.11.1-liminalselves.2',
	baseVersion: '2026.11.1',
	forkRevision: 2,
	notes: ['合并上游至 2026.11.1'],
	groups: [
		{
			title: '更新',
			kind: 'feature',
			items: [
				{ text: '支持 **Markdown** 与 `行内代码` 渲染，详见 [更新日志](https://misskey.liminalselves.top)。', kind: null, children: ['支持缩进子条目展示'] },
			],
		},
		{
			title: '修复',
			kind: 'fix',
			items: [
				{ text: '修复更新日志弹窗内列表无法完整展示与滚动的问题。', kind: null, children: [] },
			],
		},
	],
};

export const Default = {
	render(args) {
		return {
			components: { MkForkChangelogRelease },
			setup() {
				return { args };
			},
			template: '<MkForkChangelogRelease v-bind="args" />',
		};
	},
	args: {
		release: sampleRelease,
		compact: false,
	},
} satisfies StoryObj<typeof MkForkChangelogRelease>;

export const Compact = {
	...Default,
	args: {
		...Default.args,
		compact: true,
	},
} satisfies StoryObj<typeof MkForkChangelogRelease>;
