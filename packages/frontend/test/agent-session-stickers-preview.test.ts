/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import type { App } from 'vue';
import AgentSessionStickersPreview from '@/pages/chat/agent-session.stickers.preview.vue';
import type { StickerPreviewItem } from '@/pages/chat/agent-session.stickers.preview.vue';

vi.mock('@/components/MkModalWindow.vue', async () => {
	const { h } = await import('vue');
	return {
		default: {
			setup: (_props: unknown, { slots }: any) => () => h('div', { 'data-modal': '1' }, [
				h('header', slots.header?.()),
				h('main', slots.default?.()),
				slots.footer ? h('footer', { 'data-footer': '1' }, slots.footer()) : null,
			]),
		},
	};
});
vi.mock('@/components/MkDeletedFileMedia.vue', () => ({ default: { render: () => h('span', { 'data-deleted': '1' }) } }));

function makeItem(partial: Partial<StickerPreviewItem> = {}): StickerPreviewItem {
	return {
		id: 'character:smug',
		title: 'smug',
		kindLabel: '角色专属表情包',
		usageLabel: '',
		usage: null,
		category: null,
		description: '得意',
		imageUrl: '/full.png',
		file: { id: 'f1', type: 'image/png', size: 2048, isDeleted: false, properties: { width: 128, height: 96 } } as never,
		enabled: true,
		...partial,
	};
}

describe('agent session sticker preview', () => {
	let app: App | null = null;
	let root: HTMLElement;

	function mount(item: StickerPreviewItem, sessionEnabled = true) {
		const props = reactive({ item, sessionEnabled });
		root = document.createElement('div');
		document.body.appendChild(root);
		app = createApp(defineComponent({ setup: () => () => h(AgentSessionStickersPreview, props) }));
		app.directive('panel', {});
		app.mount(root);
		return props;
	}

	afterEach(() => {
		app?.unmount();
		app = null;
		root.remove();
	});

	test('is read-only: it has no switch and no footer', async () => {
		mount(makeItem());
		await nextTick();
		expect(root.querySelector('input[type="checkbox"]')).toBeNull();
		expect(root.querySelector('[data-footer]')).toBeNull();
		expect(root.textContent).not.toContain('允许智能体使用');
	});

	test('shows the details of a character sticker, including size and file weight', async () => {
		mount(makeItem());
		await nextTick();
		const text = root.textContent ?? '';
		expect(text).toContain('角色专属表情包');
		expect(text).toContain('128 × 96');
		expect(text).toContain('2KB');
		expect(text).toContain('得意');
		expect(root.querySelector('img')?.getAttribute('src')).toBe('/full.png');
	});

	test('shows the input format and category of a site emoji', async () => {
		mount(makeItem({ id: 'emoji:happy', title: ':happy:', kindLabel: '站点表情', usageLabel: '输入格式', usage: ':happy:', category: '开心', file: null, imageUrl: '/emoji/happy.png' }));
		await nextTick();
		const text = root.textContent ?? '';
		expect(text).toContain('输入格式');
		expect(text).toContain('开心');
		expect(text).not.toContain('尺寸与大小');
	});

	test('states plainly whether the item is enabled, and follows a change of the item', async () => {
		const props = mount(makeItem());
		await nextTick();
		expect(root.textContent).toContain('已启用');
		props.item = makeItem({ enabled: false });
		await nextTick();
		expect(root.textContent).toContain('已禁用');
	});

	test('explains when the session switch is off', async () => {
		mount(makeItem(), false);
		await nextTick();
		expect(root.textContent).toContain('本会话已关闭表情包功能，暂不生效');
	});

	test('falls back for a missing description and a deleted image', async () => {
		mount(makeItem({ description: '', imageUrl: null, file: { id: 'f1', type: 'image/png', size: 1, isDeleted: true, properties: {} } as never }));
		await nextTick();
		expect(root.textContent).toContain('暂无');
		expect(root.querySelector('[data-deleted]')).not.toBeNull();
	});

	test('wording is formal and free of internal terms', async () => {
		mount(makeItem({ description: '' }), false);
		await nextTick();
		const text = root.textContent ?? '';
		for (const banned of ['提示词', '标记符', '注入', 'token', 'agent_sticker']) expect(text).not.toContain(banned);
		for (const colloquial of ['一下', '马上', '别', '咱', '啦', '呢', '吧', '哦', '就行', '搜索', '眼中']) expect(text).not.toContain(colloquial);
	});
});
