/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { App } from 'vue';
import MkNote from '@/components/MkNote.vue';

const pushByPath = vi.fn();

vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath }) }));
vi.mock('@/preferences.js', () => ({
	prefer: {
		s: {
			showNoteActionsOnlyHover: false,
			skipNoteRender: false,
			useStickyIcons: false,
			showReactionsCount: true,
			showClipButtonInNoteFooter: false,
		},
	},
}));
vi.mock('@/i18n.js', () => ({
	i18n: {
		ts: {
			pinnedNote: '置顶',
			renotedBy: '转发',
			deletedNote: '已删除',
			private: '私密',
			showMore: '展开',
			showLess: '收起',
			more: '更多',
			_visibility: {},
		},
		tsx: { translatedFrom: () => '' },
	},
}));
vi.mock('@/composables/use-note.js', async () => {
	const { ref } = await import('vue');
	return {
		useNote: (params: { note: Record<string, unknown> }) => ({
			appearNote: params.note,
			$appearNote: params.note,
			isRenote: ref(false),
			renoteCollapsed: ref(false),
			showContent: ref(true),
			collapsed: ref(false),
			isLong: ref(false),
			hardMuted: ref(false),
			hideByPlugin: ref(false),
			muted: ref(false),
			showTicker: ref(false),
			parsed: ref([]),
			urls: ref([]),
			translating: ref(false),
			translation: ref(null),
			canRenote: ref(true),
			showRenoteMenu: vi.fn(),
			reply: vi.fn(),
			renote: vi.fn(),
			toggleReact: vi.fn(),
			react: vi.fn(),
			clip: vi.fn(),
			showMenu: vi.fn(),
			onContextmenu: vi.fn(),
			reactViaMfmEmoji: vi.fn(),
			blur: vi.fn(),
		}),
	};
});
vi.mock('@/utility/url-preview.js', () => ({ isEnabledUrlPreview: false }));
vi.mock('@/utility/get-agents-plaza-review-meta.js', () => ({ getAgentsPlazaReviewMeta: () => null }));
vi.mock('@/components/MkNoteSub.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkNoteHeader.vue', () => ({
	default: defineComponent({ setup: () => () => h('header', { 'data-test-header': 'true' }, 'header blank') }),
}));
vi.mock('@/components/MkNoteSimple.vue', () => ({
	default: defineComponent({ setup: () => () => h('div', { 'data-test-quote': 'true' }, 'quoted note') }),
}));
vi.mock('@/components/MkReactionsViewer.vue', () => ({
	default: defineComponent({
		setup: () => () => h('div', { 'data-test-reactions-row': 'true' }, [
			h('button', { 'data-test-reaction-btn': 'true' }, '1'),
		]),
	}),
}));
vi.mock('@/components/MkMediaList.vue', () => ({
	default: defineComponent({
		setup: () => () => h('div', { 'data-test-media-wrapper': 'true' }, [
			h('div', { 'data-note-interactive': '', 'data-test-media-item': 'true' }, 'img'),
		]),
	}),
}));
vi.mock('@/components/MkCwButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkPoll.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkUrlPreview.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInstanceTicker.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkNoteAgentsPlazaReview.vue', () => ({ default: { render: () => null } }));

let app: App | undefined;
let host: HTMLElement | undefined;

const sampleNote = {
	id: 'note-123',
	text: 'hello world',
	user: { id: 'u1', username: 'alice', name: 'Alice' },
	userId: 'u1',
	createdAt: '2026-12-22T00:00:00Z',
	files: [{ id: 'f1', type: 'image/png' }],
	reactions: { '❤️': 1 },
	reactionEmojis: {},
	myReaction: null,
	reactionAcceptance: null,
	reactionCount: 1,
	repliesCount: 0,
	renoteCount: 0,
	renoteId: 'q1',
	renote: { id: 'q1' },
};

beforeEach(() => {
	pushByPath.mockReset();
	host = document.createElement('div');
	document.body.append(host);
	app = createApp(defineComponent({
		setup: () => () => h(MkNote, { note: sampleNote as never }),
	}));
	app.directive('hotkey', {});
	app.directive('user-preview', {});
	app.component('MkAvatar', defineComponent(() => () => h('div', { 'data-test-avatar': 'true' })));
	// eslint-disable-next-line vue/multi-word-component-names
	app.component('Mfm', defineComponent(() => () => h('span', 'hello world')));
	app.component('MkA', defineComponent((_, { slots }) => () => h('a', slots.default?.())));
	app.component('MkUserName', defineComponent(() => () => h('span')));
	app.component('MkTime', defineComponent(() => () => h('time')));
	app.component('MkLoading', defineComponent(() => () => h('span')));
	// eslint-disable-next-line vue/multi-word-component-names
	app.component('I18n', defineComponent((_, { slots }) => () => h('span', slots.user?.())));
	app.mount(host);
});

afterEach(() => {
	app?.unmount();
	host?.remove();
	app = undefined;
	host = undefined;
});

describe('MkNote click-to-open hit area', () => {
	test('opens note when clicking blank space in reactions row, media wrapper, or header', async () => {
		await nextTick();
		(host!.querySelector('[data-test-reactions-row="true"]') as HTMLElement).click();
		expect(pushByPath).toHaveBeenCalledTimes(1);
		expect(pushByPath).toHaveBeenLastCalledWith('/notes/note-123', 'forcePage');

		(host!.querySelector('[data-test-media-wrapper="true"]') as HTMLElement).click();
		expect(pushByPath).toHaveBeenCalledTimes(2);

		(host!.querySelector('[data-test-header="true"]') as HTMLElement).click();
		expect(pushByPath).toHaveBeenCalledTimes(3);
	});

	test('does not open outer note when clicking a reaction button, media item, or quote card', async () => {
		await nextTick();
		(host!.querySelector('[data-test-reaction-btn="true"]') as HTMLElement).click();
		(host!.querySelector('[data-test-media-item="true"]') as HTMLElement).click();
		(host!.querySelector('[data-test-quote="true"]') as HTMLElement).click();
		expect(pushByPath).not.toHaveBeenCalled();
	});
});
