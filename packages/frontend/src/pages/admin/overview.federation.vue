<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<MkLoading v-if="fetching && !hasData"/>
	<MkError v-else-if="error && !hasData" @retry="refresh"/>
	<div v-else :class="$style.root">
		<div v-if="topSubInstancesForPie && topPubInstancesForPie" :class="$style.pies">
			<div class="_panel" :class="$style.pie">
				<div :class="$style.pieTitle">{{ i18n.ts.adminOverviewSub }}</div>
				<XPie :data="topSubInstancesForPie" :class="$style.chart"/>
				<div :class="$style.pieSubTitle">{{ i18n.ts.adminOverviewTop10 }}</div>
			</div>
			<div class="_panel" :class="$style.pie">
				<div :class="$style.pieTitle">{{ i18n.ts.adminOverviewPub }}</div>
				<XPie :data="topPubInstancesForPie" :class="$style.chart"/>
				<div :class="$style.pieSubTitle">{{ i18n.ts.adminOverviewTop10 }}</div>
			</div>
		</div>
		<div :class="$style.items">
			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconSub]"><i class="ti ti-world-download"></i></div>
				<div :class="$style.body">
					<div v-if="federationSubActive != null" :class="$style.value">
						{{ number(federationSubActive) }}
						<MkNumberDiff v-if="federationSubActiveDiff != null" v-tooltip="i18n.ts.dayOverDayChanges" :class="$style.diff" :value="federationSubActiveDiff"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewSub }}</div>
				</div>
			</div>
			<div class="_panel" :class="$style.item">
				<div :class="[$style.icon, $style.iconPub]"><i class="ti ti-world-upload"></i></div>
				<div :class="$style.body">
					<div v-if="federationPubActive != null" :class="$style.value">
						{{ number(federationPubActive) }}
						<MkNumberDiff v-if="federationPubActiveDiff != null" v-tooltip="i18n.ts.dayOverDayChanges" :class="$style.diff" :value="federationPubActiveDiff"/>
					</div>
					<div :class="$style.label">{{ i18n.ts.adminOverviewPub }}</div>
				</div>
			</div>
		</div>
		<MkA to="/admin/federation" :class="$style.moreLink" class="_link">
			管理联邦实例 <i class="ti ti-arrow-right"></i>
		</MkA>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import XPie from './overview.pie.vue';
import type { InstanceForPie } from './overview.pie.vue';
import * as os from '@/os.js';
import { misskeyApiGet } from '@/utility/misskey-api.js';
import number from '@/filters/number.js';
import MkNumberDiff from '@/components/MkNumberDiff.vue';
import { i18n } from '@/i18n.js';

const topSubInstancesForPie = ref<InstanceForPie[] | null>(null);
const topPubInstancesForPie = ref<InstanceForPie[] | null>(null);
const federationPubActive = ref<number | null>(null);
const federationPubActiveDiff = ref<number | null>(null);
const federationSubActive = ref<number | null>(null);
const federationSubActiveDiff = ref<number | null>(null);
const fetching = ref(false);
const error = ref(false);
let reqSeq = 0;

const hasData = computed(() => federationPubActive.value != null || federationSubActive.value != null);

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	fetching.value = true;
	error.value = false;
	try {
		const chart = await misskeyApiGet('charts/federation', { limit: 2, span: 'day' });
		if (seq !== reqSeq) return;
		federationPubActive.value = chart.pubActive[0];
		federationPubActiveDiff.value = chart.pubActive[0] - chart.pubActive[1];
		federationSubActive.value = chart.subActive[0];
		federationSubActiveDiff.value = chart.subActive[0] - chart.subActive[1];

		misskeyApiGet('federation/stats', { limit: 10 }).then(res => {
			if (seq !== reqSeq) return;
			topSubInstancesForPie.value = [
				...res.topSubInstances.map(x => ({
					name: x.host,
					color: x.themeColor,
					value: x.followersCount,
					onClick: () => {
						os.pageWindow(`/instance-info/${x.host}`);
					},
				})),
				{ name: i18n.ts.other, color: '#80808080', value: res.otherFollowersCount },
			];
			topPubInstancesForPie.value = [
				...res.topPubInstances.map(x => ({
					name: x.host,
					color: x.themeColor,
					value: x.followingCount,
					onClick: () => {
						os.pageWindow(`/instance-info/${x.host}`);
					},
				})),
				{ name: i18n.ts.other, color: '#80808080', value: res.otherFollowingCount },
			];
		}).catch(() => {
			// 统计图失败不影响主内容展示
		});
	} catch {
		if (seq === reqSeq) error.value = true;
	} finally {
		if (seq === reqSeq) fetching.value = false;
	}
}

defineExpose({ refresh });

onMounted(() => {
	void refresh();
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.pies {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(180px, 100%), 1fr));
	grid-gap: 10px;
}

.pie {
	position: relative;
	padding: 12px;
}

.pieTitle {
	position: absolute;
	top: 14px;
	left: 16px;
	font-size: 0.85em;
	font-weight: 600;
}

.chart {
	max-height: 150px;
}

.pieSubTitle {
	position: absolute;
	bottom: 12px;
	right: 16px;
	font-size: 0.78em;
	opacity: 0.65;
}

.items {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(180px, 100%), 1fr));
	grid-gap: 10px;
}

.item {
	display: flex;
	align-items: center;
	box-sizing: border-box;
	padding: 12px;
	gap: 12px;
}

.icon {
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	flex-shrink: 0;
	border-radius: 10px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}

.iconSub {
	background: #d5ba0026;
	color: #dfc300;
}

.iconPub {
	background: #00cf2326;
	color: #00cd5b;
}

.body {
	min-width: 0;
	flex: 1;
}

.value {
	display: flex;
	align-items: baseline;
	gap: 6px;
	font-size: 1.15em;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.diff {
	font-size: 0.68em;
	font-weight: 500;
}

.label {
	font-size: 0.8em;
	opacity: 0.65;
}

.moreLink {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
	gap: 4px;
	font-size: 0.84em;
}
</style>
