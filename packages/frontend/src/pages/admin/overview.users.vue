<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div :class="$style.tabs">
		<button
			type="button"
			class="_button"
			:class="[$style.tabBtn, tab === 'new' ? $style.tabBtnActive : '']"
			@click="setTab('new')"
		>
			最新注册
		</button>
		<button
			type="button"
			class="_button"
			:class="[$style.tabBtn, tab === 'active' ? $style.tabBtnActive : '']"
			@click="setTab('active')"
		>
			最近活跃登录
		</button>
	</div>

	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="fetching && currentList.length === 0"/>
		<MkError v-else-if="error && currentList.length === 0" @retry="refresh"/>
		<div v-else-if="currentList.length === 0" class="_panel" :class="$style.empty">
			<i class="ti ti-users"></i>
			<span>{{ tab === 'new' ? '暂无新注册用户' : '暂无最近活跃用户' }}</span>
		</div>
		<div v-else :class="$style.content">
			<div :class="$style.users">
				<MkA v-for="user in currentList" :key="user.id" :to="`/admin/user/${user.id}`" :class="$style.user">
					<MkUserCardMini :user="user"/>
				</MkA>
			</div>
			<MkA to="/admin/users" :class="$style.moreLink" class="_link">
				查看全部用户 <i class="ti ti-arrow-right"></i>
			</MkA>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { useInterval } from '@@/js/use-interval.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import { prefer } from '@/preferences.js';

const tab = ref<'new' | 'active'>('new');
const newUsers = ref<Misskey.entities.UserDetailed[]>([]);
const activeUsers = ref<Misskey.entities.UserDetailed[]>([]);
const fetching = ref(false);
const error = ref(false);
let reqSeq = 0;

const currentList = computed(() => tab.value === 'new' ? newUsers.value : activeUsers.value);

function setTab(next: 'new' | 'active') {
	if (tab.value === next) return;
	tab.value = next;
	if (currentList.value.length === 0) {
		void refresh();
	}
}

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	fetching.value = true;
	error.value = false;
	try {
		const [recentCreated, recentActive] = await Promise.all([
			misskeyApi('admin/show-users', {
				limit: 6,
				sort: '+createdAt',
				origin: 'local',
			}),
			misskeyApi('admin/show-users', {
				limit: 6,
				sort: '+lastActiveDate',
				origin: 'local',
			}),
		]);
		if (seq === reqSeq) {
			newUsers.value = recentCreated;
			activeUsers.value = recentActive;
		}
	} catch {
		if (seq === reqSeq) {
			error.value = true;
		}
	} finally {
		if (seq === reqSeq) {
			fetching.value = false;
		}
	}
}

defineExpose({ refresh });

useInterval(refresh, 1000 * 60, {
	immediate: true,
	afterMounted: true,
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 10px;
	width: 100%;
}

.tabs {
	display: inline-flex;
	align-self: flex-start;
	align-items: center;
	gap: 2px;
	padding: 2px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
}

.tabBtn {
	padding: 4px 12px;
	font-size: 0.8em;
	border-radius: 6px;
	opacity: 0.72;

	&:hover {
		opacity: 1;
	}
}

.tabBtnActive {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	opacity: 1;
}

.content {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.empty {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 20px 12px;
	font-size: 0.9em;
	opacity: 0.65;
}

.users {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr));
	grid-gap: 10px;
}

.user:hover {
	text-decoration: none;
}

.moreLink {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
	gap: 4px;
	font-size: 0.84em;
}
</style>
