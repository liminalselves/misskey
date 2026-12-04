/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { transpileModule } from 'typescript';
import { agentControlPanels, isAgentControlPanel } from '@/utility/agent-control-embed.js';
import { agentSessionReviewEndpointMap, resolveAgentSessionReviewCall } from '@/utility/agent-session-review.js';

describe('agent session stickers panel wiring', () => {
	test('stickers is an embeddable control panel', () => {
		expect(isAgentControlPanel('stickers')).toBe(true);
	});

	test('host script panel whitelist stays in sync with agentControlPanels', () => {
		const source = readFileSync(resolve(__dirname, '../../backend/assets/agent-control-embed.js'), 'utf8');
		const match = source.match(/const panels = new Set\(\[([^\]]+)\]\)/);
		expect(match).not.toBeNull();
		const hostPanels = [...match![1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
		expect([...hostPanels].sort()).toEqual([...agentControlPanels].sort());
	});

	test('review mode mirrors the read endpoint and still rejects the write endpoint', () => {
		expect(agentSessionReviewEndpointMap['agents/sessions/sticker-list']).toBe('admin/agents/governance/session-review/sticker-list');
		expect(resolveAgentSessionReviewCall('agents/sessions/sticker-list', { sessionId: 's1' }, 's1')?.endpoint)
			.toBe('admin/agents/governance/session-review/sticker-list');
		expect(resolveAgentSessionReviewCall('agents/sessions/update', { sessionId: 's1', stickerEnabled: false }, 's1')).toBeNull();
	});
});

// 会话页太大无法整体挂载，沿用 agent-session-scroll 的做法：从源码切出相关片段实际执行
describe('stickers tab visibility on the session page', () => {
	const source = readFileSync(resolve(process.cwd(), 'src/pages/chat/agent-session.vue'), 'utf8');
	const start = source.indexOf('const showStickersTab = computed');
	const end = source.indexOf('/** 仅因未选对话风格而禁用输入时');
	const script = transpileModule(`${source.slice(start, end)}\nreturn { showStickersTab };`, {}).outputText;

	function setup(options: { agentStickerEnabled: boolean; review: boolean; embedded: boolean; tab: string }) {
		const instance = reactive({ agentStickerEnabled: options.agentStickerEnabled });
		const isReviewMode = ref(options.review);
		const isEmbeddedControl = ref(options.embedded);
		const tab = ref(options.tab);
		const state = { computed, watch, instance, isReviewMode, isEmbeddedControl, tab };
		const result = new Function(...Object.keys(state), script)(...Object.values(state)) as { showStickersTab: { value: boolean } };
		return { ...result, instance, tab, isReviewMode };
	}

	test('the source slice is found', () => {
		expect(start).toBeGreaterThan(0);
		expect(end).toBeGreaterThan(start);
	});

	test('hidden for users when the site switch is off, shown when it is on', () => {
		expect(setup({ agentStickerEnabled: false, review: false, embedded: false, tab: 'chat' }).showStickersTab.value).toBe(false);
		expect(setup({ agentStickerEnabled: true, review: false, embedded: false, tab: 'chat' }).showStickersTab.value).toBe(true);
	});

	test('reviewers still see it so they can inspect the session as configured', () => {
		expect(setup({ agentStickerEnabled: false, review: true, embedded: false, tab: 'chat' }).showStickersTab.value).toBe(true);
	});

	test('a user sitting on the tab is sent back to the chat when the admin turns the feature off', async () => {
		const state = setup({ agentStickerEnabled: true, review: false, embedded: false, tab: 'stickers' });
		state.instance.agentStickerEnabled = false;
		await nextTick();
		expect(state.tab.value).toBe('chat');
	});

	test('other tabs and the embedded panel are left alone', async () => {
		const other = setup({ agentStickerEnabled: true, review: false, embedded: false, tab: 'rules' });
		other.instance.agentStickerEnabled = false;
		await nextTick();
		expect(other.tab.value).toBe('rules');
		const embedded = setup({ agentStickerEnabled: true, review: false, embedded: true, tab: 'stickers' });
		embedded.instance.agentStickerEnabled = false;
		await nextTick();
		expect(embedded.tab.value).toBe('stickers');
	});
});
