/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import type { App } from 'vue';
import AgentSessionStickersPanel from '@/pages/chat/agent-session.stickers.vue';
import type { SessionStickerList } from '@/pages/chat/agent-session.stickers.vue';

const popups = vi.hoisted(() => ({ calls: [] as Array<{ props: any; events: any; disposed: boolean }> }));

vi.mock('@/os.js', () => ({
	popup: (_component: unknown, props: unknown, events: unknown) => {
		const entry = { props, events, disposed: false };
		popups.calls.push(entry as never);
		return { dispose: () => { entry.disposed = true; } };
	},
}));
vi.mock('@/custom-emojis.js', () => ({
	customEmojisMap: new Map([['happy', { name: 'happy', url: '/emoji/happy.png', category: '开心', aliases: [] }]]),
}));
vi.mock('@/pages/chat/agent-session.stickers.preview.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', async () => {
	const { h } = await import('vue');
	return { default: { props: ['warn'], setup: (_p: unknown, { slots }: any) => () => h('div', { 'data-info': '1' }, slots.default?.()) } };
});
vi.mock('@/components/MkSwitch.vue', async () => {
	const { h } = await import('vue');
	return {
		default: {
			props: ['modelValue', 'disabled', 'noBody'],
			emits: ['update:modelValue'],
			setup: (props: { modelValue: boolean; disabled: boolean }, { emit, slots }: any) => () => h('button', {
				disabled: props.disabled,
				'data-switch': props.modelValue ? 'on' : 'off',
				onClick: () => emit('update:modelValue', !props.modelValue),
			}, slots.label?.()),
		},
	};
});
vi.mock('@/components/MkInput.vue', async () => {
	const { h } = await import('vue');
	return { default: { props: ['modelValue'], emits: ['update:modelValue'], setup: (props: { modelValue: string }, { emit }: any) => () => h('input', { 'data-search': '1', value: props.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value) }) } };
});
vi.mock('@/components/MkButton.vue', async () => {
	const { h } = await import('vue');
	return { default: { emits: ['click'], setup: (_p: unknown, { emit, slots }: any) => () => h('button', { 'data-retry': '1', onClick: () => emit('click') }, slots.default?.()) } };
});
vi.mock('@/components/global/MkResult.vue', async () => {
	const { h } = await import('vue');
	return { default: { props: ['type', 'text'], setup: (props: { type: string; text?: string }, { slots }: any) => () => h('div', { 'data-result': props.type }, [props.text, slots.default?.()]) } };
});
vi.mock('@/components/global/MkLoading.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkDeletedFileMedia.vue', () => ({ default: { render: () => h('span', { 'data-deleted': '1' }) } }));
vi.mock('@/pages/agents/control-embed-loading.vue', () => ({ default: { render: () => null } }));

function makeData(): SessionStickerList {
	return {
		siteEnabled: true,
		emojis: [
			{ name: 'happy', description: '开心的猫', enabled: true },
			{ name: 'cry', description: '大哭', enabled: false },
		],
		characterStickers: [
			{ key: 'smug', description: '得意', file: { id: 'f1', type: 'image/png', url: '/full.png', thumbnailUrl: '/thumb.png', isDeleted: false } as never, enabled: true },
		],
	};
}

describe('agent session stickers panel', () => {
	let app: App | null = null;
	let root: HTMLElement;
	let state: { data: SessionStickerList | null; enabled: boolean; saving: boolean; review: boolean };
	let emitted: Array<[string, ...unknown[]]>;

	function mount() {
		state = reactive({ data: makeData(), enabled: true, saving: false, review: false });
		emitted = [];
		root = document.createElement('div');
		document.body.appendChild(root);
		app = createApp(defineComponent({
			setup: () => () => h(AgentSessionStickersPanel, {
				loading: false,
				listLoading: false,
				data: state.data,
				enabled: state.enabled,
				saving: state.saving,
				review: state.review,
				onToggleEnabled: (v: boolean) => emitted.push(['toggleEnabled', v]),
				onToggleItem: (id: string, v: boolean) => emitted.push(['toggleItem', id, v]),
				onSetMany: (ids: string[], v: boolean) => emitted.push(['setMany', ids, v]),
				onReload: () => emitted.push(['reload']),
			}),
		}));
		app.directive('panel', {});
		app.mount(root);
	}

	beforeEach(() => { popups.calls.length = 0; });
	afterEach(() => {
		app?.unmount();
		app = null;
		root.remove();
	});

	test('the open button and the switch are separate controls, so toggling never opens the preview', async () => {
		mount();
		await nextTick();
		const cards = [...root.querySelectorAll('button[aria-label^="查看"]')];
		expect(cards).toHaveLength(3);
		const switches = [...root.querySelectorAll('button[data-switch]')].filter(b => !b.closest('button[aria-label]'));
		expect(switches.length).toBeGreaterThanOrEqual(4);
		// 逐项开关：第 2 个是角色专属 smug（第 1 个是总开关）
		(switches[1] as HTMLButtonElement).click();
		expect(emitted).toContainEqual(['toggleItem', 'character:smug', false]);
		expect(popups.calls).toHaveLength(0);
	});

	test('clicking a character sticker opens a preview carrying its details', async () => {
		mount();
		await nextTick();
		(root.querySelector('button[aria-label="查看表情包 smug"]') as HTMLButtonElement).click();
		await nextTick();
		expect(popups.calls).toHaveLength(1);
		const item = popups.calls[0].props.item;
		expect(item).toMatchObject({ id: 'character:smug', title: 'smug', kindLabel: '角色专属表情包', description: '得意', imageUrl: '/full.png', enabled: true });
	});

	test('clicking a site emoji opens a preview with its usage text and category', async () => {
		mount();
		await nextTick();
		(root.querySelector('button[aria-label="查看表情 happy"]') as HTMLButtonElement).click();
		await nextTick();
		expect(popups.calls[0].props.item).toMatchObject({ id: 'emoji:happy', title: ':happy:', kindLabel: '站点表情', usage: ':happy:', category: '开心', imageUrl: '/emoji/happy.png', description: '开心的猫' });
	});

	test('the preview follows the list: a rolled-back switch and a saving state reach the open dialog', async () => {
		mount();
		await nextTick();
		(root.querySelector('button[aria-label="查看表情 happy"]') as HTMLButtonElement).click();
		await nextTick();
		const props = popups.calls[0].props;
		expect(props.item.enabled).toBe(true);
		state.data!.emojis[0].enabled = false;
		state.saving = true;
		await nextTick();
		expect(props.item.enabled).toBe(false);
		expect(props.disabled).toBe(true);
		expect(props.disabledReason).toBe('正在保存，请稍候。');
	});

	test('the preview switch emits the same event as the list switch', async () => {
		mount();
		await nextTick();
		(root.querySelector('button[aria-label="查看表情 cry"]') as HTMLButtonElement | null)?.click();
		await nextTick();
		popups.calls[0].events.toggle('emoji:cry', true);
		expect(emitted).toContainEqual(['toggleItem', 'emoji:cry', true]);
	});

	test('the preview closes by itself when its item disappears from the list', async () => {
		mount();
		await nextTick();
		(root.querySelector('button[aria-label="查看表情包 smug"]') as HTMLButtonElement).click();
		await nextTick();
		expect(popups.calls[0].disposed).toBe(false);
		state.data = { ...makeData(), characterStickers: [] };
		await nextTick();
		await nextTick();
		expect(popups.calls[0].disposed).toBe(true);
	});

	test('review mode locks every switch and explains it in the preview', async () => {
		mount();
		state.review = true;
		await nextTick();
		expect([...root.querySelectorAll('button[data-switch]')].every(b => (b as HTMLButtonElement).disabled)).toBe(true);
		(root.querySelector('button[aria-label="查看表情 happy"]') as HTMLButtonElement).click();
		await nextTick();
		expect(popups.calls[0].props.disabled).toBe(true);
		expect(popups.calls[0].props.disabledReason).toBe('审查模式下仅可查看，不可修改。');
	});

	test('bulk actions on a filtered list only touch the visible emoji', async () => {
		mount();
		await nextTick();
		const search = root.querySelector('input[data-search]') as HTMLInputElement;
		search.value = '哭';
		search.dispatchEvent(new Event('input'));
		await nextTick();
		const bulk = [...root.querySelectorAll('button')].find(b => b.textContent === '禁用筛选结果') as HTMLButtonElement;
		expect(bulk).toBeTruthy();
		bulk.click();
		expect(emitted).toContainEqual(['setMany', ['emoji:cry'], false]);
	});

	test('user-facing wording is formal and free of internal terms', async () => {
		mount();
		state.data = { ...makeData(), siteEnabled: false };
		await nextTick();
		// 面板可见文字（含弹窗的状态与锁定原因）既不出现内部术语，也不使用口语化说法
		const texts = [root.textContent ?? ''];
		(root.querySelector('button[aria-label="查看表情 happy"]') as HTMLButtonElement).click();
		state.review = true;
		await nextTick();
		texts.push(String(popups.calls[0].props.disabledReason ?? ''));
		const text = texts.join('\n');
		for (const banned of ['提示词', '标记符', '注入', 'token', 'agent_sticker']) expect(text).not.toContain(banned);
		for (const colloquial of ['一下', '马上', '别', '咱', '啦', '呢', '吧', '哦', '就行', '搜索']) expect(text).not.toContain(colloquial);
	});

	test('a site-level shutdown shows a plain explanation', async () => {
		mount();
		state.data = { ...makeData(), siteEnabled: false };
		await nextTick();
		expect(root.textContent).toContain('站点管理员已关闭表情包功能，以下设置暂不生效。');
	});
});
