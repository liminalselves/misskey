<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="fetching && moderators.length === 0"/>
		<MkError v-else-if="error && moderators.length === 0" @retry="refresh"/>
		<div v-else class="_panel" :class="$style.panel">
			<div :class="$style.grid">
				<MkA
					v-for="user in moderators"
					:key="user.id"
					v-tooltip="tooltipText(user)"
					:class="$style.user"
					:to="`/admin/user/${user.id}`"
				>
					<MkAvatar :user="user" :class="$style.avatar" indicator/>
					<span :class="$style.roleBadge">{{ isAdminUser(user.id) ? '管理员' : '版主' }}</span>
				</MkA>
			</div>
			<div :class="$style.footer">
				<span :class="$style.count">共 {{ moderators.length }} 位管理员/版主</span>
				<MkA to="/admin/roles" class="_link" :class="$style.moreLink">
					管理角色 <i class="ti ti-arrow-right"></i>
				</MkA>
			</div>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { prefer } from '@/preferences.js';

const moderators = ref<Misskey.entities.UserDetailed[]>([]);
const adminIds = ref<Set<string>>(new Set());
const fetching = ref(false);
const error = ref(false);
let reqSeq = 0;

function isAdminUser(id: string): boolean {
	return adminIds.value.has(id);
}

function tooltipText(user: Misskey.entities.UserDetailed): string {
	const name = user.name ? `${user.name} (@${user.username})` : `@${user.username}`;
	const role = isAdminUser(user.id) ? '管理员' : '版主';
	return `${name} · ${role}`;
}

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	fetching.value = true;
	error.value = false;
	try {
		const [allStaff, admins] = await Promise.all([
			misskeyApi('admin/show-users', {
				sort: '+lastActiveDate',
				state: 'adminOrModerator',
				limit: 30,
			}),
			misskeyApi('admin/show-users', {
				sort: '+lastActiveDate',
				state: 'admin',
				limit: 30,
			}).catch(() => [] as Misskey.entities.UserDetailed[]),
		]);
		if (seq === reqSeq) {
			moderators.value = allStaff;
			adminIds.value = new Set(admins.map(u => u.id));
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

onMounted(() => {
	void refresh();
});
</script>

<style lang="scss" module>
.panel {
	padding: 14px;
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(56px, 1fr));
	grid-gap: 12px;
}

.user {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	text-decoration: none;

	&:hover {
		text-decoration: none;
	}
}

.avatar {
	width: 42px;
	height: 42px;
}

.roleBadge {
	font-size: 0.68em;
	padding: 1px 6px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	color: var(--MI_THEME-fg);
	opacity: 0.8;
	white-space: nowrap;
}

.footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-top: 12px;
	padding-top: 10px;
	border-top: 0.5px solid var(--MI_THEME-divider);
	font-size: 0.82em;
}

.count {
	opacity: 0.65;
}

.moreLink {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}
</style>
