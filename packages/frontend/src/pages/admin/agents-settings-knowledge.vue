<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkFolder :defaultOpen="true">
	<template #icon><i class="ti ti-list-check"></i></template>
	<template #label>可使用知识源的角色</template>
	<template #suffix>{{ rows.length }}</template>
	<div class="_gaps">
		<MkInfo>加入后，该角色的作者可在角色编辑页的「知识源」标签中配置检索服务器。移出后检索立即停止，作者的配置会保留，重新加入即可恢复。</MkInfo>
		<MkInput v-model="query" type="search" placeholder="输入角色名称或角色 ID 以添加">
			<template #prefix><i class="ti ti-search"></i></template>
		</MkInput>
		<div v-if="query.trim() !== ''" :class="$style.list">
			<MkLoading v-if="searching && candidates.length === 0"/>
			<div v-else-if="candidates.length === 0" :class="$style.empty">未找到匹配的角色</div>
			<div v-for="c in candidates" :key="c.characterId" :class="$style.row">
				<div :class="$style.main">
					<div :class="$style.name">{{ c.characterName }}</div>
					<div :class="$style.meta"><MkUserAcctInline :user="c.user" fallback="-"/><span>{{ c.isPublished ? '已发布' : '未发布' }}</span></div>
				</div>
				<MkButton v-if="c.allowed" small rounded disabled>已加入</MkButton>
				<MkButton v-else small rounded primary :disabled="busyId === c.characterId" @click="setAllowed(c.characterId, true)"><i class="ti ti-plus"></i> 加入</MkButton>
			</div>
		</div>

		<MkLoading v-if="loading && rows.length === 0"/>
		<MkResult v-else-if="loadError && rows.length === 0" type="error" text="白名单加载失败"><MkButton rounded @click="load">重试</MkButton></MkResult>
		<div v-else-if="rows.length === 0" :class="$style.empty">暂无角色</div>
		<div v-else :class="$style.list">
			<div v-for="r in rows" :key="r.characterId" :class="$style.row">
				<div :class="$style.main">
					<div :class="$style.name">{{ r.characterName }}</div>
					<div :class="$style.meta">
						<MkUserAcctInline :user="r.user" fallback="-"/>
						<span>{{ r.isPublished ? '已发布' : '未发布' }}</span>
						<span>{{ !r.configured ? '作者未配置' : r.enabled ? '检索中' : '作者已停用' }}</span>
					</div>
				</div>
				<MkButton small rounded danger :disabled="busyId === r.characterId" @click="setAllowed(r.characterId, false)">移出</MkButton>
			</div>
		</div>
	</div>
</MkFolder>
</template>

<script lang="ts" setup>
import { onMounted, ref, watch } from 'vue';
import type * as Misskey from 'misskey-js';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInput from '@/components/MkInput.vue';
import MkResult from '@/components/global/MkResult.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkUserAcctInline from '@/components/MkUserAcctInline.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import * as os from '@/os.js';

type AllowedRow = {
	characterId: string;
	characterName: string;
	isPublished: boolean;
	user: Misskey.entities.UserLite | null;
	enabled: boolean;
	configured: boolean;
};
type CandidateRow = {
	characterId: string;
	characterName: string;
	isPublished: boolean;
	user: Misskey.entities.UserLite | null;
	allowed: boolean;
};

const api = misskeyApi as unknown as <T>(endpoint: string, data?: Record<string, unknown>) => Promise<T>;

const rows = ref<AllowedRow[]>([]);
const loading = ref(false);
const loadError = ref(false);
const query = ref('');
const candidates = ref<CandidateRow[]>([]);
const searching = ref(false);
const busyId = ref<string | null>(null);
let searchSeq = 0;
let searchTimer: number | null = null;

async function load() {
	loading.value = true;
	try {
		rows.value = await api<AllowedRow[]>('admin/agents/knowledge/list');
		loadError.value = false;
	} catch {
		loadError.value = true;
	} finally {
		loading.value = false;
	}
}

async function search() {
	const q = query.value.trim();
	const seq = ++searchSeq;
	if (q === '') {
		candidates.value = [];
		return;
	}
	searching.value = true;
	try {
		const res = await api<CandidateRow[]>('admin/agents/knowledge/search-characters', { query: q });
		if (seq === searchSeq) candidates.value = res;
	} catch {
		if (seq === searchSeq) candidates.value = [];
	} finally {
		if (seq === searchSeq) searching.value = false;
	}
}

watch(query, () => {
	if (searchTimer != null) window.clearTimeout(searchTimer);
	searchTimer = window.setTimeout(search, 350);
});

async function setAllowed(characterId: string, allowed: boolean) {
	busyId.value = characterId;
	try {
		await os.apiWithDialog('admin/agents/knowledge/allow' as Parameters<typeof misskeyApi>[0], { characterId, allowed } as never);
		const c = candidates.value.find(x => x.characterId === characterId);
		if (c) c.allowed = allowed;
		await load();
	} finally {
		busyId.value = null;
	}
}

onMounted(load);
</script>

<style lang="scss" module>
.list {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.row {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 14px;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: solid 0.5px var(--MI_THEME-divider);
}

.main {
	flex: 1;
	min-width: 0;
}

.name {
	font-weight: bold;
	overflow-wrap: anywhere;
}

.meta {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 12px;
	margin-top: 2px;
	font-size: 0.85em;
	opacity: 0.75;
}

.empty {
	padding: 16px;
	text-align: center;
	opacity: 0.7;
}
</style>
