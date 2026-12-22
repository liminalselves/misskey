/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, reactive } from 'vue';
import type { App } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { resolveAgentSessionReviewCall } from '@/utility/agent-session-review.js';
import AgentSessionMessage from '@/pages/chat/agent-session.message.vue';

vi.mock('@/i.js', () => ({ $i: null, ensureSignin: () => ({ id: 'moderator' }) }));
vi.mock('@/i18n.js', () => ({
	i18n: {
		ts: {
			_agents: { imageDrawManualPending: '该图片尚未自动生成', imageDrawManualGenerate: '手动生成' },
		},
	},
}));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false, 'chat.showSenderName': false } } }));
vi.mock('@/instance.js', () => ({ instance: { agentStickerEnabled: false } }));
vi.mock('@/custom-emojis.js', () => ({ customEmojisMap: new Map() }));
vi.mock('@/os.js', () => ({ alert: vi.fn(), toast: vi.fn(), popupMenu: vi.fn(), contextMenu: vi.fn(), form: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(), formatApiError: vi.fn() }));
vi.mock('@/components/global/MkTime.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkA.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkLoading.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkCustomEmoji.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkDeletedFileMedia.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkMediaList.vue', async () => {
	const { defineComponent, h } = await import('vue');
	return {
		default: defineComponent({
			props: ['mediaList'],
			setup: props => () => h('div', (props.mediaList as Array<{ id: string; url: string }>).map(file =>
				h('img', { src: file.url, 'data-file-id': file.id }),
			)),
		}),
	};
});

const api = vi.mocked(misskeyApi);
const statusEndpoint = 'admin/agents/governance/session-review/image-placeholder-status';
const drawResult = {
	id: 'image1',
	messageId: 'message1',
	placeholderIndex: 0,
	status: 'succeeded',
	fileId: 'file1',
	url: 'https://example.com/image.png',
	file: { id: 'file1', url: 'https://example.com/image.png' },
	errorCode: null,
	errorMessage: null,
	tag: 'test image',
	size: 'portrait',
	isBlocked: false,
};

let app: App | undefined;
let host: HTMLElement | undefined;

async function settle() {
	await nextTick();
	await nextTick();
	await nextTick();
}

async function mountMessage(overrides: Partial<InstanceType<typeof AgentSessionMessage>['$props']> = {}) {
	const props = reactive({
		sessionId: 'session1',
		message: { id: 'message1', role: 'assistant', content: '[[agent_draw tag=test image]]', createdAt: '2026-10-07T00:00:00Z' },
		review: true,
		autoDrawEnabled: true,
		autoDrawCount: 1,
		drawModelReady: true,
		liveArrived: false,
		...overrides,
	});
	host = document.createElement('div');
	document.body.append(host);
	app = createApp(defineComponent({ setup: () => () => h(AgentSessionMessage, props) }));
	app.component('MkAvatar', defineComponent(() => () => h('span')));
	app.component('MkA', defineComponent(() => () => h('a')));
	app.mount(host);
	await settle();
	return { host, props };
}

beforeEach(() => {
	api.mockReset();
});
afterEach(() => {
	app?.unmount();
	host?.remove();
	app = undefined;
	host = undefined;
});

describe('Agent session image review', () => {
	test('reads an existing image through the review endpoint without generation controls', async () => {
		api.mockResolvedValue(drawResult as never);
		const { host } = await mountMessage();

		expect(api).toHaveBeenCalledExactlyOnceWith(statusEndpoint, { sessionId: 'session1', messageId: 'message1', placeholderIndex: 0 });
		expect(host.querySelector('img[data-file-id="file1"]')?.getAttribute('src')).toBe(drawResult.url);
		expect(host.textContent).not.toContain('该图片尚未自动生成');
		expect(host.textContent).not.toContain('手动生成');
		expect(host.querySelector('button[title="重新生成"]')).toBeNull();
	});

	test('shows an ungenerated placeholder but never starts generation, including setting changes and new arrivals', async () => {
		api.mockResolvedValue(null as never);
		const { host, props } = await mountMessage({ liveArrived: true, autoDrawEnabled: false });
		expect(host.textContent).toContain('该图片尚未自动生成');
		expect(host.textContent).not.toContain('手动生成');

		props.autoDrawEnabled = true;
		props.autoDrawCount = 3;
		await settle();
		props.message = { ...props.message, id: 'message2' };
		await settle();

		expect(api.mock.calls.every(([endpoint]) => String(endpoint) === statusEndpoint)).toBe(true);
		expect(host.querySelector('button[title="重新生成"]')).toBeNull();
		expect(host.textContent).not.toContain('手动生成');
	});

	test('does not misreport a failed status read as an ungenerated image', async () => {
		api.mockRejectedValue({ code: 'NO_SUCH_SESSION' });
		const { host } = await mountMessage();

		expect(host.textContent).toContain('图片状态读取失败');
		expect(host.textContent).not.toContain('该图片尚未自动生成');
		expect(host.textContent).not.toContain('手动生成');
		expect(host.querySelector('button[title="重新生成"]')).toBeNull();
	});

	test('does not expose blocked images or regeneration controls', async () => {
		api.mockResolvedValue({ ...drawResult, status: 'blocked', isBlocked: true, file: null, url: null } as never);
		const { host } = await mountMessage();

		expect(host.textContent).toContain('图片已被审核封禁');
		expect(host.querySelector('img')).toBeNull();
		expect(host.querySelector('button[title="重新生成"]')).toBeNull();
	});

	test('preserves manual generation in the user session', async () => {
		api.mockResolvedValueOnce(null as never).mockResolvedValueOnce(drawResult as never);
		const { host } = await mountMessage({ review: false });
		const button = Array.from(host.querySelectorAll('button')).find(item => item.textContent?.includes('手动生成'));
		expect(button).toBeDefined();
		button!.click();
		await settle();

		expect(api.mock.calls.map(([endpoint]) => endpoint)).toEqual(['agents/images/placeholder-status', 'agents/images/generate-placeholder']);
		expect(host.querySelector('img[data-file-id="file1"]')).not.toBeNull();
	});

	test('preserves automatic generation only for new messages in the user session', async () => {
		api.mockResolvedValue(drawResult as never);
		await mountMessage({ review: false, liveArrived: true });
		expect(api.mock.calls.map(([endpoint]) => endpoint)).toEqual(['agents/images/generate-placeholder']);
	});

	test('maps only status/history reads, never generation writes or cancel', () => {
		expect(resolveAgentSessionReviewCall('agents/images/placeholder-status', { sessionId: 'session1' }, 'session1')?.endpoint).toBe(statusEndpoint);
		expect(resolveAgentSessionReviewCall('agents/images/placeholder-history', { sessionId: 'session1' }, 'session1')?.endpoint).toBe('admin/agents/governance/session-review/image-placeholder-history');
		expect(resolveAgentSessionReviewCall('agents/images/generate-placeholder', { sessionId: 'session1' }, 'session1')).toBeNull();
		expect(resolveAgentSessionReviewCall('agents/images/cancel-placeholder', { sessionId: 'session1' }, 'session1')).toBeNull();
	});

	test('polls async generation until completed and supports cancellation', async () => {
		vi.useFakeTimers();
		try {
			api.mockResolvedValueOnce({ ...drawResult, id: 'gen-async', status: 'generating', fileId: null, url: null, file: null } as never)
				.mockResolvedValueOnce({ ...drawResult, id: 'gen-async', status: 'succeeded' } as never);
			const { host } = await mountMessage({ review: false, liveArrived: true });
			expect(api).toHaveBeenCalledWith('agents/images/generate-placeholder', expect.objectContaining({ async: true }));
			expect(host.querySelector('button[title="取消生成"]')).not.toBeNull();

			await vi.advanceTimersByTimeAsync(2000);
			await settle();
			expect(api).toHaveBeenCalledWith('agents/images/placeholder-status', { sessionId: 'session1', messageId: 'message1', placeholderIndex: 0 });
			expect(host.querySelector('img[data-file-id="file1"]')).not.toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	test('calls cancel-placeholder when user clicks cancel while generating', async () => {
		api.mockResolvedValueOnce({ ...drawResult, id: 'gen-cancel', status: 'generating', fileId: null, url: null, file: null } as never)
			.mockResolvedValueOnce({ ...drawResult, id: 'gen-cancel', status: 'failed', errorCode: 'AGENT_IMAGE_CANCELLED', fileId: null, url: null, file: null } as never);
		const { host } = await mountMessage({ review: false, liveArrived: true });
		const cancelBtn = host.querySelector('button[title="取消生成"]') as HTMLButtonElement | null;
		expect(cancelBtn).not.toBeNull();
		cancelBtn!.click();
		await settle();
		expect(api).toHaveBeenCalledWith('agents/images/cancel-placeholder', {
			sessionId: 'session1',
			messageId: 'message1',
			placeholderIndex: 0,
			generationId: 'gen-cancel',
		});
		expect(host.textContent).toContain('已取消生成');
	});

	test('loads placeholder history and lets user switch between versions', async () => {
		const older = { ...drawResult, id: 'image0', fileId: 'file0', url: 'https://example.com/old.png', file: { id: 'file0', url: 'https://example.com/old.png' } };
		api.mockResolvedValueOnce(drawResult as never)
			.mockResolvedValueOnce({ total: 2, items: [drawResult, older] } as never);
		const { host } = await mountMessage({ review: false });
		const historyBtn = host.querySelector('button[title="历史版本"]') as HTMLButtonElement | null;
		expect(historyBtn).not.toBeNull();
		historyBtn!.click();
		await settle();
		expect(api).toHaveBeenCalledWith('agents/images/placeholder-history', { sessionId: 'session1', messageId: 'message1', placeholderIndex: 0, limit: 20 });
		expect(host.textContent).toContain('2/2');
		const prevBtn = host.querySelector('button[title="上一版本"]') as HTMLButtonElement | null;
		expect(prevBtn).not.toBeNull();
		prevBtn!.click();
		await settle();
		expect(host.textContent).toContain('1/2');
		expect(host.querySelector('img[data-file-id="file0"]')).not.toBeNull();
	});

	test('shows contextual error actions based on error code', async () => {
		api.mockResolvedValueOnce({
			...drawResult,
			status: 'failed',
			errorCode: 'AGENT_IMAGE_CONTENT_BLOCKED',
			errorMessage: 'Blocked by safety filter',
			file: null,
			url: null,
		} as never);
		const { host } = await mountMessage({ review: false });
		expect(host.textContent).toContain('内容被安全拦截');
		expect(host.textContent).toContain('修改提示词重绘');
		expect(host.textContent).toContain('技术详情');
		expect(host.querySelector('details')?.textContent).toContain('AGENT_IMAGE_CONTENT_BLOCKED');
		expect(host.querySelector('button[title="重新生成"]')).toBeNull();
	});
});
