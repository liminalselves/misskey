/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import type { App } from 'vue';
import AgentsModelsPage from '@/pages/agents/models.vue';
import { misskeyApi } from '@/utility/misskey-api.js';

vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(), formatApiError: (e: unknown) => String(e) }));
vi.mock('@/instance.js', () => ({
	fetchInstance: vi.fn(async () => undefined),
	instance: {
		agentByokEnabled: true,
		agentByokMaxUserModels: 10,
		agentByokProviders: [],
		agentLlmModelGroups: ['gemini'],
		agentModels: [
			{
				id: 'chat-1',
				name: 'Chat Model A',
				description: 'desc',
				maxContextTokens: 128000,
				maxOutputTokensPerCall: 8192,
				costPerCall: 1,
				group: 'gemini',
			},
		],
	},
}));
vi.mock('@/stream.js', () => ({ useStream: () => ({ on: vi.fn(), off: vi.fn() }) }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/utility/agent-model-usage.js', () => ({ fetchAgentModelHotUsage: vi.fn(async () => ({})) }));
vi.mock('@/os.js', () => ({ alert: vi.fn(), confirm: vi.fn(), popup: vi.fn(), popupMenu: vi.fn() }));
vi.mock('@/i18n.js', () => ({
	i18n: {
		ts: {
			_agents: {
				myStats: '我的用量',
				myStatsCreditBalance: '余额',
				modelsTabOfficial: '官方模型',
				modelsTabCustom: '我的自定义模型',
				byokCustomHint: '提示',
				byokDisabledHint: '已关闭',
				byokAddModel: '添加自定义模型',
				byokCustomBadge: '自定义',
				byokDisabled: '已停用',
				byokNoModels: '暂无自定义模型',
				byokToggle: '切换启用',
				byokDelete: '删除',
				byokDeleteConfirm: '确认删除',
				byokFreeQuotaUsed: '已用',
				edit: '编辑',
				noDataAvailable: '暂无数据',
				modelGroupAll: '全部',
				modelGroupOther: '其他',
				maxContextTokens: '上下文',
				maxOutputTokens: '输出上限',
				modelCostPerCall: '费用',
				modelCostPerCallValueFree: '免费',
				modelRowLabelContext: '上下文',
				modelRowLabelOutput: '输出上限',
				modelRowLabelCost: '费用',
				modelRowLabelSuccess1h: '成功率(1h)',
				modelChipFreeQuota: '免费额度',
				successRate1h: '成功率(1h)',
				imageModelReferenceImage: '支持参考图',
			},
		},
		tsx: { _agents: { billingPeakShort: () => '' } },
	},
}));
vi.mock('@/components/global/MkLoading.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/global/MkResult.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', () => ({
	default: defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }),
}));
vi.mock('@/components/MkInput.vue', () => ({
	default: defineComponent({
		props: ['modelValue', 'placeholder'],
		emits: ['update:modelValue'],
		setup: (props, { emit }) => () => h('input', {
			value: props.modelValue,
			placeholder: props.placeholder,
			onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value),
		}),
	}),
}));
vi.mock('@/components/MkButton.vue', () => ({
	default: defineComponent({
		props: ['disabled'],
		emits: ['click'],
		setup: (props, { slots, emit }) => () => h('button', {
			disabled: props.disabled,
			onClick: (e: MouseEvent) => emit('click', e),
		}, slots.default?.()),
	}),
}));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkNumber.vue', () => ({
	default: defineComponent({
		props: ['value'],
		setup: props => () => h('span', String(props.value)),
	}),
}));
vi.mock('@/components/MkChipScroller.vue', () => ({
	default: defineComponent({ setup: (_, { slots }) => () => h('div', { 'data-chip-scroller': 'true' }, slots.default?.()) }),
}));
vi.mock('@/pages/agents/byok-model-dialog.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/agents/byok-provider-dialog.vue', () => ({ default: { render: () => null } }));
vi.mock('@/pages/agents/model-report-dialog.vue', () => ({ default: { render: () => null } }));

const api = vi.mocked(misskeyApi);
let app: App | undefined;
let host: HTMLElement | undefined;

async function settle() {
	for (let i = 0; i < 6; i++) await nextTick();
}

beforeEach(() => {
	api.mockReset();
	api.mockImplementation((async (endpoint: string) => {
		if (endpoint === 'agents/byok/models/list') return [];
		if (endpoint === 'agents/images/models/list') {
			return [{ id: 'img-1', name: 'Image Model X', description: 'img', supportsReferenceImage: true, costPerCall: 5 }];
		}
		if (endpoint === 'agents/vision-models/list') {
			return { models: [{ id: 'vis-1', name: 'Vision Model V', description: 'vis', costPerCall: 2 }] };
		}
		if (endpoint === 'agents/models/success-rates') return { rates: [] };
		if (endpoint === 'agents/models/free-quota') return [];
		if (endpoint === 'agents/credit-balance') return { creditBalance: 10913 };
		return null;
	}) as typeof misskeyApi);
});

afterEach(() => {
	app?.unmount();
	host?.remove();
	app = undefined;
	host = undefined;
});

describe('Agents models page layout', () => {
	test('switches between chat, vision, and image models and keeps add button out of chip scroller', async () => {
		host = document.createElement('div');
		document.body.append(host);
		app = createApp(defineComponent({ setup: () => () => h(AgentsModelsPage) }));
		app.directive('panel', {});
		app.mount(host);
		await settle();

		expect(host.textContent).toContain('10913');
		expect(host.textContent).toContain('Chat Model A');
		expect(host.textContent).not.toContain('Vision Model V');
		expect(host.textContent).not.toContain('Image Model X');

		// Add custom model button must NOT sit inside the horizontal chip scroller
		const scroller = host.querySelector('[data-chip-scroller="true"]');
		expect(scroller).not.toBeNull();
		expect(scroller!.textContent).not.toContain('添加自定义模型');
		expect(host.querySelector('button[title="添加自定义模型"]')).not.toBeNull();

		const tabs = Array.from(host.querySelectorAll<HTMLButtonElement>('button[role="tab"]'));
		const visionTab = tabs.find(b => b.textContent?.trim() === '识图');
		const imageTab = tabs.find(b => b.textContent?.trim() === '生图');
		expect(visionTab).toBeDefined();
		expect(imageTab).toBeDefined();

		visionTab!.click();
		await settle();
		expect(host.textContent).toContain('Vision Model V');
		expect(host.textContent).not.toContain('Chat Model A');
		expect(host.querySelector('button[title="添加自定义模型"]')).toBeNull();

		imageTab!.click();
		await settle();
		expect(host.textContent).toContain('Image Model X');
		expect(host.textContent).toContain('支持参考图');
		expect(host.textContent).not.toContain('Vision Model V');
	});
});
