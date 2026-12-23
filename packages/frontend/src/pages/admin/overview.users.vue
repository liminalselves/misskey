<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="fetching && newUsers.length === 0"/>
		<MkError v-else-if="error && newUsers.length === 0" @retry="refresh"/>
		<div v-else-if="newUsers.length === 0" class="_panel" :class="$style.empty">
			<i class="ti ti-users"></i>
			<span>暂无新注册用户</span>
		</div>
		<div v-else :class="$style.content">
			<div :class="$style.users">
				<MkA v-for="user in newUsers" :key="user.id" :to="`/admin/user/${user.id}`" :class="$style.user">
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
import { ref } from 'vue';
import * as Misskey from 'misskey-js';
import { useInterval } from '@@/js/use-interval.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import { prefer } from '@/preferences.js';

const newUsers = ref<Misskey.entities.UserDetailed[]>([]);
const fetching = ref(false);
const error = ref(false);
let reqSeq = 0;

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	fetching.value = true;
	error.value = false;
	try {
		const res = await misskeyApi('admin/show-users', {
			limit: 6,
			sort: '+createdAt',
			origin: 'local',
		});
		if (seq === reqSeq) {
			newUsers.value = res;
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
	width: 100%;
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
