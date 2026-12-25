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
					<div :class="$style.label">本地注册用户</div>
					<div :class="$style.sub">
						<template v-if="todayNewUsers != null">今日新注册 +{{ number(todayNewUsers) }} · </template>含远程 <MkNumber :value="stats.usersCount"/>
					</div>
				</div>
			</MkA>

			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconOnline]"><i class="ti ti-access-point"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="onlineUsersCount"/>
						<span :class="$style.liveDot" aria-hidden="true"></span>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewOnline }}</div>
					<div :class="$style.sub">当前实时在线连接</div>
				</div>
			</div>

			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconActive]"><i class="ti ti-user-check"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber v-if="todayActiveRead != null" :value="todayActiveRead"/>
						<span v-else>—</span>
						<MkNumberDiff v-if="activeReadDiff != null" v-tooltip="i18n.ts.dayOverDayChanges" :class="$style.diff" :value="activeReadDiff"/>
					</div>
					<div :class="$style.label">今日活跃登录</div>
					<div :class="$style.sub">
						<template v-if="todayActiveWrite != null">互动活跃 {{ number(todayActiveWrite) }} 人</template>
						<template v-else>浏览与登录活跃</template>
					</div>
				</div>
			</div>

			<MkA v-if="checkinTodayUsers != null" to="/admin/agents-checkin-reports" class="_panel" :class="[$style.item, $style.linkItem]">
				<div :class="[$style.icon, $style.iconCheckin]"><i class="ti ti-calendar-check"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="checkinTodayUsers"/>
					</div>
					<div :class="$style.label">今日签到人数</div>
					<div :class="$style.sub">本月累计 {{ number(checkinMonthUsers ?? 0) }} 人签到</div>
				</div>
			</MkA>
			<div v-else class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconCheckin]"><i class="ti ti-mood-smile"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="stats.reactionsCount"/>
					</div>
					<div :class="$style.label">累计互动回应</div>
					<div :class="$style.sub">含本地与远程</div>
				</div>
			</div>

			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconNotes]"><i class="ti ti-pencil"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="stats.originalNotesCount"/>
						<MkNumberDiff v-if="notesComparedToThePrevDay != null" v-tooltip="i18n.ts.dayOverDayChanges" :class="$style.diff" :value="notesComparedToThePrevDay"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewNotes }}</div>
					<div :class="$style.sub">
						<template v-if="todayNewNotes != null">今日新帖 +{{ number(todayNewNotes) }} · </template>含远程 <MkNumber :value="stats.notesCount"/>
					</div>
				</div>
			</div>

			<MkA to="/admin/federation" class="_panel" :class="[$style.item, $style.linkItem]">
				<div :class="[$style.icon, $style.iconInstances]"><i class="ti ti-planet"></i></div>
				<div :class="$style.body">
					<div :class="$style.value">
						<MkNumber :value="stats.instances"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewInstances }}</div>
					<div :class="$style.sub">本地表情 {{ number(customEmojis.length) }} 个</div>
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
import { $i } from '@/i.js';
import { customEmojis } from '@/custom-emojis.js';
import { prefer } from '@/preferences.js';
import number from '@/filters/number.js';

const stats = ref<Misskey.entities.StatsResponse | null>(null);
const usersComparedToThePrevDay = ref<number | null>(null);
const todayNewUsers = ref<number | null>(null);
const notesComparedToThePrevDay = ref<number | null>(null);
const todayNewNotes = ref<number | null>(null);
const todayActiveRead = ref<number | null>(null);
const todayActiveWrite = ref<number | null>(null);
const activeReadDiff = ref<number | null>(null);
const checkinTodayUsers = ref<number | null>(null);
const checkinMonthUsers = ref<number | null>(null);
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
			if (seq !== reqSeq) return;
			usersComparedToThePrevDay.value = _stats.originalUsersCount - chart.local.total[1];
			todayNewUsers.value = chart.local.inc[0] ?? 0;
		}).catch(() => {});

		misskeyApiGet('charts/notes', { limit: 2, span: 'day' }).then(chart => {
			if (seq !== reqSeq) return;
			notesComparedToThePrevDay.value = _stats.originalNotesCount - chart.local.total[1];
			todayNewNotes.value = chart.local.inc[0] ?? 0;
		}).catch(() => {});

		misskeyApi('charts/active-users', { limit: 2, span: 'day' }).then(chart => {
			if (seq !== reqSeq) return;
			todayActiveRead.value = chart.read[0] ?? 0;
			todayActiveWrite.value = chart.write[0] ?? 0;
			activeReadDiff.value = (chart.read[0] ?? 0) - (chart.read[1] ?? 0);
		}).catch(() => {});

		if ($i?.isAdmin === true) {
			(misskeyApi as unknown as (ep: string, data: Record<string, unknown>) => Promise<{ overview: { todayUsers: number; monthUsers: number } }>)('admin/agents-checkin-reports', { page: 1, limit: 1 }).then(res => {
				if (seq !== reqSeq) return;
				checkinTodayUsers.value = res.overview.todayUsers;
				checkinMonthUsers.value = res.overview.monthUsers;
			}).catch(() => {
				if (seq === reqSeq) checkinTodayUsers.value = null;
			});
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
.root {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	grid-gap: 12px;

	@media (max-width: 720px) {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	@media (max-width: 460px) {
		grid-template-columns: minmax(0, 1fr);
	}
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

.iconOnline {
	background: #8a00d126;
	color: #c01ac3;
}

.iconActive {
	background: #10b98126;
	color: #10b981;
}

.iconCheckin {
	background: #f59e0b26;
	color: #d97706;
}

.iconNotes {
	background: #86b30026;
	color: #86b300;
}

.iconInstances {
	background: #e96b0026;
	color: #d76d00;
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
	opacity: 0.8;
	margin-top: 2px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.sub {
	font-size: 0.72em;
	opacity: 0.55;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
</style>
