<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<div :class="$style.sectionTitle"><i class="ti ti-database-search"></i> 知识源</div>
	<MkInfo>为角色接入外部检索服务（MCP 服务器）。每轮回复前，系统将最近几条消息发送至该服务检索相关资料，检索结果仅作为本轮背景资料提供给模型，不会保存到会话记录。使用该角色的其他用户的对话内容也会发送至该服务，角色详情页会向其说明。</MkInfo>
	<MkInfo v-if="!siteEnabled" warn>站点当前未启用知识源，配置可以保存，但暂不生效。</MkInfo>

	<div :class="$style.card" class="_gaps">
		<MkSwitch v-model="enabled" :disabled="url.trim() === ''">
			<template #label>启用知识源</template>
			<template #caption>需先填写服务器地址。</template>
		</MkSwitch>
		<MkInput v-model="url" type="url" placeholder="https://example.com/mcp">
			<template #label>服务器地址</template>
			<template #caption>MCP 服务器的 Streamable HTTP 地址，仅支持 HTTPS 公网地址。</template>
		</MkInput>
		<MkInput v-model="authToken" type="password" :placeholder="savedTokenMasked ?? '未设置'">
			<template #label>访问令牌</template>
			<template #caption>以 Bearer 方式发送。{{ savedTokenMasked ? '留空保持已保存的令牌。' : '' }}</template>
		</MkInput>
		<MkSwitch v-if="savedTokenMasked" v-model="clearToken">
			<template #label>清除已保存的令牌</template>
		</MkSwitch>
		<div class="_buttons">
			<MkButton rounded :disabled="url.trim() === '' || connecting" :wait="connecting" @click="connect"><i class="ti ti-plug-connected"></i> 连接并读取工具</MkButton>
		</div>
		<MkSelect v-model="toolName" :items="toolItems">
			<template #label>检索工具</template>
			<template #caption>{{ toolCaption }}</template>
		</MkSelect>
		<FormSplit>
			<MkInput v-model="historyCount" type="number" :min="1" :max="20">
				<template #label>检索参考消息数</template>
				<template #caption>将最近几条消息拼接后作为检索内容，1–20。</template>
			</MkInput>
			<MkInput v-model="maxTokens" type="number" :min="100" :max="8000">
				<template #label>注入上限（Token）</template>
				<template #caption>检索结果超出部分将被截断，100–8000。</template>
			</MkInput>
		</FormSplit>
		<div class="_buttons">
			<MkButton primary rounded :disabled="saving" :wait="saving" @click="save"><i class="ti ti-check"></i> 保存</MkButton>
		</div>
	</div>

	<div :class="$style.card" class="_gaps">
		<div :class="$style.sectionSubtitle">检索测试</div>
		<MkTextarea v-model="testQuery" placeholder="输入一段对话内容">
			<template #label>测试内容</template>
			<template #caption>使用当前填写的地址、令牌与工具检索，结果与实际注入模型的内容一致。</template>
		</MkTextarea>
		<div class="_buttons">
			<MkButton rounded :disabled="url.trim() === '' || testQuery.trim() === '' || testing" :wait="testing" @click="runTest"><i class="ti ti-search"></i> 检索</MkButton>
		</div>
		<template v-if="testItems != null">
			<div v-if="testItems.length === 0" :class="$style.captionText">未检索到相关资料。</div>
			<div v-for="(item, i) in testItems" :key="i" :class="$style.resultItem">
				<div v-if="item.title" :class="$style.resultTitle">{{ item.title }}</div>
				<div :class="$style.resultText">{{ item.text }}</div>
			</div>
		</template>
	</div>
</div>
</template>

<script lang="ts">
export type KnowledgeConfig = {
	allowed: boolean;
	enabled: boolean;
	url: string | null;
	authTokenMasked: string | null;
	toolName: string;
	historyCount: number;
	maxTokens: number;
	siteEnabled?: boolean;
};
</script>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import FormSplit from '@/components/form/split.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';

type ToolRow = { name: string; title: string | null; description: string | null };
type TestResult = { tools: ToolRow[]; items: { title: string; text: string }[] | null };

const props = defineProps<{
	characterId: string;
	initial: KnowledgeConfig;
}>();

const api = misskeyApi as unknown as <T>(endpoint: string, data?: Record<string, unknown>) => Promise<T>;

const siteEnabled = ref(props.initial.siteEnabled === true);
const enabled = ref(props.initial.enabled);
const url = ref(props.initial.url ?? '');
const authToken = ref('');
const clearToken = ref(false);
const savedTokenMasked = ref(props.initial.authTokenMasked);
const toolName = ref(props.initial.toolName);
const historyCount = ref(props.initial.historyCount);
const maxTokens = ref(props.initial.maxTokens);
const tools = ref<ToolRow[] | null>(null);
const connecting = ref(false);
const saving = ref(false);
const testing = ref(false);
const testQuery = ref('');
const testItems = ref<{ title: string; text: string }[] | null>(null);

const toolItems = computed(() => {
	const names = new Set((tools.value ?? []).map(t => t.name));
	names.add(toolName.value);
	return [...names].map(name => {
		const t = tools.value?.find(x => x.name === name);
		return { label: t?.title ? `${t.title}（${name}）` : name, value: name };
	});
});

const toolCaption = computed(() => {
	if (tools.value == null) return '连接后可从服务器提供的工具中选择；默认使用 search。';
	const t = tools.value.find(x => x.name === toolName.value);
	if (t == null) return '服务器未提供该工具，请重新选择。';
	const desc = (t.description ?? '').replace(/\s+/g, ' ').trim();
	return desc.length > 120 ? `${desc.slice(0, 120)}…` : desc;
});

function tokenParam(): Record<string, unknown> {
	if (clearToken.value) return { authToken: '' };
	return authToken.value.trim() !== '' ? { authToken: authToken.value.trim() } : {};
}

async function test(query: string): Promise<TestResult> {
	return await api<TestResult>('agents/characters/knowledge/test', {
		characterId: props.characterId,
		url: url.value.trim(),
		toolName: toolName.value,
		maxTokens: Number(maxTokens.value),
		query,
		...tokenParam(),
	});
}

function describeError(err: unknown): string {
	const info = (err as { info?: { reason?: string; detail?: string } }).info;
	switch (info?.reason) {
		case 'INVALID_URL': return `服务器地址不可用：${info.detail ?? ''}`;
		case 'TIMEOUT': return '服务器响应超时。';
		case 'TOOL_NOT_FOUND': return '服务器未提供所选的检索工具。';
		case 'BAD_TOOL_SCHEMA': return '所选工具没有可用于检索内容的文本参数。';
		case 'TOOL_ERROR': return '检索工具返回了错误。';
		case 'UPSTREAM': return `无法与服务器通信：${info.detail ?? ''}`;
		default: return (err as { message?: string }).message ?? '请求失败。';
	}
}

async function connect() {
	connecting.value = true;
	try {
		const res = await test('');
		tools.value = res.tools;
		if (!res.tools.some(t => t.name === toolName.value) && res.tools.length > 0) {
			toolName.value = res.tools.find(t => t.name === 'search')?.name ?? res.tools[0].name;
		}
		os.toast(`已连接，服务器提供 ${res.tools.length} 个工具`);
	} catch (err) {
		os.alert({ type: 'error', text: describeError(err) });
	} finally {
		connecting.value = false;
	}
}

async function runTest() {
	testing.value = true;
	try {
		const res = await test(testQuery.value.trim());
		tools.value = res.tools;
		testItems.value = res.items ?? [];
	} catch (err) {
		os.alert({ type: 'error', text: describeError(err) });
	} finally {
		testing.value = false;
	}
}

async function save() {
	const hc = Number(historyCount.value);
	const mt = Number(maxTokens.value);
	if (!Number.isInteger(hc) || hc < 1 || hc > 20) return os.alert({ type: 'error', text: '检索参考消息数须为 1–20 的整数。' });
	if (!Number.isInteger(mt) || mt < 100 || mt > 8000) return os.alert({ type: 'error', text: '注入上限须为 100–8000 的整数。' });
	saving.value = true;
	try {
		const res = await api<KnowledgeConfig>('agents/characters/knowledge/update', {
			characterId: props.characterId,
			enabled: enabled.value && url.value.trim() !== '',
			url: url.value.trim() === '' ? null : url.value.trim(),
			toolName: toolName.value,
			historyCount: hc,
			maxTokens: mt,
			...tokenParam(),
		});
		enabled.value = res.enabled;
		url.value = res.url ?? '';
		savedTokenMasked.value = res.authTokenMasked;
		authToken.value = '';
		clearToken.value = false;
		os.toast('知识源设置已保存');
	} catch (err) {
		const info = (err as { code?: string; info?: { reason?: string } });
		os.alert({ type: 'error', text: info.code === 'INVALID_URL' ? `服务器地址不可用：${info.info?.reason ?? ''}` : describeError(err) });
	} finally {
		saving.value = false;
	}
}

onMounted(() => {
	if (url.value.trim() !== '') {
		// 后台读取工具列表用于下拉描述；失败不打扰作者
		test('').then(res => { tools.value = res.tools; }).catch(() => {});
	}
});
</script>

<style lang="scss" module>
.sectionTitle {
	font-size: 1.1em;
	font-weight: bold;
}

.sectionSubtitle {
	font-weight: bold;
}

.card {
	padding: 16px;
	border-radius: 10px;
	background: var(--MI_THEME-panel);
	border: solid 0.5px var(--MI_THEME-divider);
}

.captionText {
	font-size: 0.9em;
	opacity: 0.7;
}

.resultItem {
	padding: 10px 12px;
	border-radius: 8px;
	background: var(--MI_THEME-bg);
}

.resultTitle {
	font-weight: bold;
	margin-bottom: 4px;
}

.resultText {
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	font-size: 0.9em;
}
</style>
