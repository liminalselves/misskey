<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="fetching && stats == null"/>
		<MkError v-else-if="error && stats == null" @retry="refresh"/>
		<div v-else-if="stats != null" :class="$style.root">
			<MkA to="/admin/users" class="_panel" :class="[$style.item, $style.linkItem]">
				<div :class="[$style.icon, $style.iconUsers]"><i class="ti ti-users"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="stats.originalUsersCount"/>
						<MkNumberDiff v-if="usersComparedToThePrevDay != null" v-tooltip="i18n.ts.dayOverDayChanges" :class="$style.diff" :value="usersComparedToThePrevDay"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewUsers }}</div>
					<div :class="$style.sub">含远程 <MkNumber :value="stats.usersCount"/></div>
				</div>
			</MkA>

			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconNotes]"><i class="ti ti-pencil"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="stats.originalNotesCount"/>
						<MkNumberDiff v-if="notesComparedToThePrevDay != null" v-tooltip="i18n.ts.dayOverDayChanges" :class="$style.diff" :value="notesComparedToThePrevDay"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewNotes }}</div>
					<div :class="$style.sub">含远程 <MkNumber :value="stats.notesCount"/></div>
				</div>
			</div>

			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconOnline]"><i class="ti ti-access-point"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="onlineUsersCount"/>
						<span :class="$style.liveDot" aria-hidden="true"></span>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewOnline }}</div>
					<div :class="$style.sub">实时在线人数</div>
				</div>
			</div>

			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconReactions]"><i class="ti ti-mood-smile"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="stats.reactionsCount"/>
					</div>
					<div :class="$style.label">累计互动回应</div>
					<div :class="$style.sub">含本地与远程</div>
				</div>
			</div>

			<MkA to="/admin/federation" class="_panel" :class="[$style.item, $style.linkItem]">
				<div :class="[$style.icon, $style.iconInstances]"><i class="ti ti-planet"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="stats.instances"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewInstances }}</div>
					<div :class="$style.sub">查看联邦列表</div>
				</div>
			</MkA>

			<MkA to="/admin/emojis" class="_panel" :class="[$style.item, $style.linkItem]">
				<div :class="[$style.icon, $style.iconEmojis]"><i class="ti ti-icons"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="customEmojis.length"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewCustomEmojis }}</div>
					<div :class="$style.sub">管理本地表情</div>
				</div>
			</MkA>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { misskeyApi, misskeyApiGet } from '@/utility/misskey-api.js';
import MkNumberDiff from '@/components/MkNumberDiff.vue';
import MkNumber from '@/components/MkNumber.vue';
import { i18n } from '@/i18n.js';
import { customEmojis } from '@/custom-emojis.js';
import { prefer } from '@/preferences.js';

const stats = ref<Misskey.entities.StatsResponse | null>(null);
const usersComparedToThePrevDay = ref<number | null>(null);
const notesComparedToThePrevDay = ref<number | null>(null);
const onlineUsersCount = ref(0);
const fetching = ref(false);
const error = ref(false);
let reqSeq = 0;

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	fetching.value = true;
	error.value = false;
	try {
		const [_stats, _onlineUsersCount] = await Promise.all([
			misskeyApi('stats', {}),
			misskeyApiGet('get-online-users-count').then(res => res.count),
		]);
		if (seq !== reqSeq) return;
		stats.value = _stats;
		onlineUsersCount.value = _onlineUsersCount;

		misskeyApiGet('charts/users', { limit: 2, span: 'day' }).then(chart => {
			if (seq === reqSeq) {
				usersComparedToThePrevDay.value = _stats.originalUsersCount - chart.local.total[1];
			}
		}).catch(() => {
			// 日同比加载失败不阻塞主统计展示
		});

		misskeyApiGet('charts/notes', { limit: 2, span: 'day' }).then(chart => {
			if (seq === reqSeq) {
				notesComparedToThePrevDay.value = _stats.originalNotesCount - chart.local.total[1];
			}
		}).catch(() => {
			// 日同比加载失败不阻塞主统计展示
		});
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
.root {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(185px, 100%), 1fr));
	grid-gap: 12px;
}

.item {
	display: flex;
	align-items: center;
	box-sizing: border-box;
	padding: 12px 14px;
	gap: 12px;
	min-width: 0;
}

.linkItem {
	text-decoration: none;
	transition: transform 0.12s ease;

	&:hover {
		text-decoration: none;
		transform: translateY(-1px);
	}
}

.icon {
	display: grid;
	place-items: center;
	width: 44px;
	height: 44px;
	flex-shrink: 0;
	border-radius: 10px;
	font-size: 1.2em;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}

.iconUsers {
	background: #0088d726;
	color: #3d96c1;
}

.iconNotes {
	background: #86b30026;
	color: #86b300;
}

.iconInstances {
	background: #e96b0026;
	color: #d76d00;
}

.iconEmojis {
	background: #d5ba0026;
	color: #dfc300;
}

.iconOnline {
	background: #8a00d126;
	color: #c01ac3;
}

.iconReactions {
	background: #e5393522;
	color: #e53935;
}

.body {
	min-width: 0;
	flex: 1;
}

.value {
	display: flex;
	align-items: baseline;
	gap: 6px;
	font-size: 1.22em;
	font-weight: 700;
	line-height: 1.2;
	font-variant-numeric: tabular-nums;
}

.diff {
	font-size: 0.65em;
	font-weight: 500;
}

.liveDot {
	width: 7px;
	height: 7px;
	border-radius: 999px;
	background: var(--MI_THEME-success);
	align-self: center;
	flex-shrink: 0;
}

.label {
	font-size: 0.82em;
	opacity: 0.78;
	margin-top: 2px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.sub {
	font-size: 0.72em;
	opacity: 0.5;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
</style>
