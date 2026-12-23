<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div class="_panel" :class="$style.statusPanel">
		<div :class="$style.metric">
			<div :class="$style.metricLabel">{{ i18n.ts.adminOverviewProcess }}</div>
			<div :class="$style.metricValue">{{ number(activeSincePrevTick) }}</div>
		</div>
		<div :class="$style.metric">
			<div :class="$style.metricLabel">{{ i18n.ts.active }}</div>
			<div :class="$style.metricValue">{{ number(active) }}</div>
		</div>
		<div :class="$style.metric">
			<div :class="$style.metricLabel">{{ i18n.ts.adminOverviewWaiting }}</div>
			<div :class="$style.metricValue">{{ number(waiting) }}</div>
		</div>
		<div :class="$style.metric">
			<div :class="$style.metricLabel">{{ i18n.ts.delayed }}</div>
			<div :class="[$style.metricValue, delayed > 0 ? $style.metricWarn : '']">{{ number(delayed) }}</div>
		</div>
	</div>
	<div :class="$style.charts">
		<div class="_panel" :class="$style.chart">
			<div :class="$style.chartTitle">{{ i18n.ts.adminOverviewProcess }}</div>
			<XChart ref="chartProcess" type="process"/>
		</div>
		<div class="_panel" :class="$style.chart">
			<div :class="$style.chartTitle">{{ i18n.ts.active }}</div>
			<XChart ref="chartActive" type="active"/>
		</div>
		<div class="_panel" :class="$style.chart">
			<div :class="$style.chartTitle">{{ i18n.ts.delayed }}</div>
			<XChart ref="chartDelayed" type="delayed"/>
		</div>
		<div class="_panel" :class="$style.chart">
			<div :class="$style.chartTitle">{{ i18n.ts.adminOverviewWaiting }}</div>
			<XChart ref="chartWaiting" type="waiting"/>
		</div>
	</div>
	<MkA to="/admin/federation-job-queue" :class="$style.moreLink" class="_link">
		查看队列详情 <i class="ti ti-arrow-right"></i>
	</MkA>
</div>
</template>

<script lang="ts" setup>
import { markRaw, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import XChart from './overview.queue.chart.vue';
import type { ApQueueDomain } from '@/pages/admin/federation-job-queue.vue';
import number from '@/filters/number.js';
import { useStream } from '@/stream.js';
import { genId } from '@/utility/id.js';
import { i18n } from '@/i18n.js';

const connection = markRaw(useStream().useChannel('queueStats'));

const activeSincePrevTick = ref(0);
const active = ref(0);
const delayed = ref(0);
const waiting = ref(0);
const chartProcess = useTemplateRef('chartProcess');
const chartActive = useTemplateRef('chartActive');
const chartDelayed = useTemplateRef('chartDelayed');
const chartWaiting = useTemplateRef('chartWaiting');

const props = defineProps<{
	domain: ApQueueDomain;
}>();

function onStats(stats: Misskey.entities.QueueStats) {
	activeSincePrevTick.value = stats[props.domain].activeSincePrevTick;
	active.value = stats[props.domain].active;
	delayed.value = stats[props.domain].delayed;
	waiting.value = stats[props.domain].waiting;

	chartProcess.value?.pushData(stats[props.domain].activeSincePrevTick);
	chartActive.value?.pushData(stats[props.domain].active);
	chartDelayed.value?.pushData(stats[props.domain].delayed);
	chartWaiting.value?.pushData(stats[props.domain].waiting);
}

function onStatsLog(statsLog: Misskey.entities.QueueStatsLog) {
	const dataProcess: Misskey.entities.QueueStats[ApQueueDomain]['activeSincePrevTick'][] = [];
	const dataActive: Misskey.entities.QueueStats[ApQueueDomain]['active'][] = [];
	const dataDelayed: Misskey.entities.QueueStats[ApQueueDomain]['delayed'][] = [];
	const dataWaiting: Misskey.entities.QueueStats[ApQueueDomain]['waiting'][] = [];

	for (const stats of [...statsLog].reverse()) {
		dataProcess.push(stats[props.domain].activeSincePrevTick);
		dataActive.push(stats[props.domain].active);
		dataDelayed.push(stats[props.domain].delayed);
		dataWaiting.push(stats[props.domain].waiting);
	}

	chartProcess.value?.setData(dataProcess);
	chartActive.value?.setData(dataActive);
	chartDelayed.value?.setData(dataDelayed);
	chartWaiting.value?.setData(dataWaiting);
}

function refresh() {
	connection.send('requestLog', {
		id: genId(),
		length: 100,
	});
}

defineExpose({ refresh });

onMounted(() => {
	connection.on('stats', onStats);
	connection.on('statsLog', onStatsLog);
	refresh();
});

onUnmounted(() => {
	connection.off('stats', onStats);
	connection.off('statsLog', onStatsLog);
	connection.dispose();
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.statusPanel {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	padding: 10px 8px;
}

.metric {
	text-align: center;
	min-width: 0;
}

.metricLabel {
	font-size: 0.76em;
	opacity: 0.65;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.metricValue {
	font-size: 1.05em;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	margin-top: 2px;
}

.metricWarn {
	color: var(--MI_THEME-warn);
}

.charts {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 10px;
}

.chart {
	min-width: 0;
	padding: 12px;
}

.chartTitle {
	font-size: 0.8em;
	opacity: 0.78;
	margin-bottom: 4px;
}

.moreLink {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
	gap: 4px;
	font-size: 0.84em;
}
</style>
