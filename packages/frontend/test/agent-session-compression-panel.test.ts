/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { App } from 'vue';
import CompressionPanel from '@/pages/chat/agent-session.compression.vue';
import type { CompressionOverviewPayload } from '@/pages/chat/agent-session.compression.vue';
import { fetchCompressionOverviewShared, parseCompressionOverviewError } from '@/pages/chat/agent-session.compression-overview.js';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(), formatApiError: (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)) }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { _agents: { compressionOverviewLoadFailed: '总览未能加载。', compressionOverviewRetry: '重试加载' }, reload: '刷新' } } }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false } } }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/components/global/MkLoading.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/agents/control-embed-loading.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({
	default: {
		emits: ['click'],
		setup(_props: unknown, { slots, emit }: { slots: { default?: () => unknown }; emit: (ev: 'click') => void }) {
			return () => h('button', { type: 'button', onClick: () => emit('click') }, slots.default?.());
		},
	},
}));
vi.mock('@/components/MkTextarea.vue', () => ({ default: { render: () => null } }));

let app: App | undefined;
let host: HTMLElement | undefined;

function overview(preview: CompressionOverviewPayload['injectionPreview']): CompressionOverviewPayload {
	return {
		historyBudgetTokens: 1000, t1Tokens: 800, t2Tokens: 900, t1Ratio: 0.8, t2Ratio: 0.9,
		messages: [], stickies: [], injectionPreview: preview,
	};
}

async function settle() {
	await Promise.resolve();
	await Promise.resolve();
	await nextTick();
	await nextTick();
	await nextTick();
}

beforeEach(() => { vi.mocked(misskeyApi).mockReset(); });
afterEach(() => {
	app?.unmount();
	host?.remove();
	app = undefined;
	host = undefined;
});

describe('Compression injection preview panel', () => {
	test('exposes the editable limit only in the admin compression tab', () => {
		const admin = readFileSync(resolve(process.cwd(), 'src/pages/admin/agents-settings.vue'), 'utf8');
		const compressionTab = admin.match(/<MkFolder v-if="activeLeaf === 'compression'"[\s\S]*?<\/MkFolder>/)?.[0];
		expect(compressionTab).toContain('v-model="form.state.agentCompressionInjectMaxChars"');
		const session = readFileSync(resolve(process.cwd(), 'src/pages/chat/agent-session.vue'), 'utf8');
		expect(session).not.toContain('agentCompressionInjectMaxChars');
		expect(session).not.toContain('saveCompressionInjectLimit');
	});

	test.each([false, true])('renders and refreshes the server preview with review=%s', async review => {
		vi.mocked(misskeyApi).mockResolvedValue(overview({
			maxChars: 4000, eligibleCount: 12, eligibleChars: 15000, willInjectCount: 4, willInjectChars: 3998, maxTokens: 4000, willInjectTokens: 3998,
		}) as never);
		host = document.createElement('div');
		document.body.append(host);
		app = createApp(CompressionPanel, { sessionId: 's1', moderationLocked: review, review });
		app.mount(host);
		await settle();
		expect(misskeyApi).toHaveBeenCalledExactlyOnceWith(
			review ? 'admin/agents/governance/session-review/compression-overview' : 'agents/sessions/compression-overview',
			{ sessionId: 's1' },
		);
		host.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
		await settle();
		expect(host.textContent).toContain('预计注入 4/12 条 · 3998/4000 字符');
		expect(host.textContent).toContain('首条可能只保留部分');

		vi.mocked(misskeyApi).mockResolvedValue(overview(null) as never);
		host.querySelector<HTMLButtonElement>('button[title="刷新"]')!.click();
		await settle();
		expect(host.textContent).not.toContain('预计注入');
		expect(vi.mocked(misskeyApi).mock.calls.every(([endpoint]) => endpoint.endsWith('compression-overview'))).toBe(true);
	});

	test.each([false, true])('shows model-unavailable guidance and gates action button with review=%s', async review => {
		vi.mocked(misskeyApi).mockRejectedValue({
			code: 'AGENTS_MODEL_UNAVAILABLE',
			message: 'The model selected for this session is no longer available.',
		});
		const onOpenModelSettings = vi.fn();
		host = document.createElement('div');
		document.body.append(host);
		app = createApp(CompressionPanel, {
			sessionId: 's-unavail',
			moderationLocked: review,
			review,
			onOpenModelSettings,
		});
		app.mount(host);
		await settle();
		expect(host.textContent).toContain('总览未能加载。');
		expect(host.textContent).toContain('当前会话所选对话模型已不可用');
		const modelBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes('前往选择模型'));
		if (review) {
			expect(modelBtn).toBeUndefined();
		} else {
			expect(modelBtn).toBeDefined();
			modelBtn!.click();
			expect(onOpenModelSettings).toHaveBeenCalledTimes(1);
		}
	});

	test('parseCompressionOverviewError formats rate limit and generic errors', () => {
		expect(parseCompressionOverviewError({ code: 'RATE_LIMIT_EXCEEDED', message: 'rate limit' })).toEqual({
			code: 'RATE_LIMIT_EXCEEDED',
			message: '请求过于频繁，请稍后再试。',
			isModelUnavailable: false,
		});
		expect(parseCompressionOverviewError({ code: 'INTERNAL_ERROR', message: 'boom' })).toEqual({
			code: 'INTERNAL_ERROR',
			message: 'boom',
			isModelUnavailable: false,
		});
	});

	test('fetchCompressionOverviewShared deduplicates concurrent in-flight requests', async () => {
		let resolveReq!: (v: CompressionOverviewPayload) => void;
		vi.mocked(misskeyApi).mockImplementation(() => new Promise(resolve => { resolveReq = resolve; }) as never);
		const p1 = fetchCompressionOverviewShared<CompressionOverviewPayload>('s-dedup', false);
		const p2 = fetchCompressionOverviewShared<CompressionOverviewPayload>('s-dedup', false);
		expect(misskeyApi).toHaveBeenCalledTimes(1);
		const payload = overview(null);
		resolveReq(payload);
		expect(await Promise.all([p1, p2])).toEqual([payload, payload]);

		vi.mocked(misskeyApi).mockResolvedValueOnce(payload as never);
		await fetchCompressionOverviewShared<CompressionOverviewPayload>('s-dedup', false);
		expect(misskeyApi).toHaveBeenCalledTimes(2);
	});
});
