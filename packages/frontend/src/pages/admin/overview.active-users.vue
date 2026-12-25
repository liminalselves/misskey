<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<div :class="$style.toolbar">
		<div v-if="viewMode === 'activity'" :class="$style.legend">
			<span :class="$style.legendItem">
				<span :class="[$style.swatch, $style.swatchRead]"></span>
				{{ i18n.ts.adminOverviewRead }}
				<b v-if="latestRead != null">{{ number(latestRead) }}</b>
			</span>
			<span :class="$style.legendItem">
				<span :class="[$style.swatch, $style.swatchWrite]"></span>
				{{ i18n.ts.adminOverviewWrite }}
				<b v-if="latestWrite != null">{{ number(latestWrite) }}</b>
			</span>
			<span :class="$style.avgBadge">日均 {{ avgDau }}</span>
		</div>
		<div v-else :class="$style.legend">
			<span :class="$style.legendItem">
				<span :class="[$style.swatch, $style.swatchNew]"></span>
				30天内新用户
				<b v-if="latestWithinMonth != null">{{ number(latestWithinMonth) }}</b>
			</span>
			<span :class="$style.legendItem">
				<span :class="[$style.swatch, $style.swatchOld]"></span>
				老用户
				<b v-if="latestOutsideMonth != null">{{ number(latestOutsideMonth) }}</b>
			</span>
		</div>

		<div :class="$style.controls">
			<div :class="$style.ranges">
				<button
					type="button"
					class="_button"
					:class="[$style.rangeBtn, viewMode === 'activity' ? $style.rangeBtnActive : '']"
					@click="setViewMode('activity')"
				>
					读/写活跃
				</button>
				<button
					type="button"
					class="_button"
					:class="[$style.rangeBtn, viewMode === 'cohort' ? $style.rangeBtnActive : '']"
					@click="setViewMode('cohort')"
				>
					新老构成
				</button>
			</div>
			<div :class="$style.ranges">
				<button
					v-for="opt in rangeOptions"
					:key="opt"
					type="button"
					class="_button"
					:class="[$style.rangeBtn, chartLimit === opt ? $style.rangeBtnActive : '']"
					@click="setRange(opt)"
				>
					{{ opt }}天
				</button>
			</div>
		</div>
	</div>

	<MkLoading v-if="fetching && !hasRendered"/>
	<MkError v-else-if="error && !hasRendered" @retry="refresh"/>
	<div v-show="hasRendered" :class="$style.chartWrap">
		<canvas ref="chartEl"></canvas>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, useTemplateRef, ref } from 'vue';
import { Chart } from 'chart.js';
import gradient from 'chartjs-plugin-gradient';
import { misskeyApi } from '@/utility/misskey-api.js';
import { store } from '@/store.js';
import { useChartTooltip } from '@/composables/use-chart-tooltip.js';
import { chartVLine } from '@/utility/chart-vline.js';
import { initChart } from '@/utility/init-chart.js';
import { i18n } from '@/i18n.js';
import number from '@/filters/number.js';

initChart();

type ActiveUsersRaw = {
	read: number[];
	write: number[];
	registeredWithinMonth: number[];
	registeredOutsideMonth: number[];
};

const rangeOptions = [7, 30, 90] as const;
const chartLimit = ref<(typeof rangeOptions)[number]>(30);
const viewMode = ref<'activity' | 'cohort'>('activity');
const chartEl = useTemplateRef('chartEl');
const fetching = ref(false);
const hasRendered = ref(false);
const error = ref(false);
const rawData = ref<ActiveUsersRaw | null>(null);

let chartInstance: Chart | null = null;
let disposed = false;
let reqSeq = 0;

const { handler: externalTooltipHandler } = useChartTooltip();

const latestRead = computed(() => rawData.value?.read[0] ?? null);
const latestWrite = computed(() => rawData.value?.write[0] ?? null);
const latestWithinMonth = computed(() => rawData.value?.registeredWithinMonth[0] ?? null);
const latestOutsideMonth = computed(() => rawData.value?.registeredOutsideMonth[0] ?? null);
const avgDau = computed(() => {
	const arr = rawData.value?.read;
	if (!arr || arr.length === 0) return '0';
	return (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1);
});

function renderChart() {
	if (disposed || !chartEl.value || !rawData.value) return;

	const now = new Date();
	const getDate = (ago: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
	const format = (arr: number[]) => arr.map((v, i) => ({ x: getDate(i).getTime(), y: v })).reverse();

	const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';
	const isCohort = viewMode.value === 'cohort';

	const datasets = isCohort ? [{
		parsing: false as const,
		label: '30天内新用户',
		data: format(rawData.value.registeredWithinMonth),
		borderWidth: 0,
		borderRadius: 4,
		backgroundColor: '#f59e0b',
		barPercentage: 0.78,
		categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.65,
	}, {
		parsing: false as const,
		label: '老用户',
		data: format(rawData.value.registeredOutsideMonth),
		borderWidth: 0,
		borderRadius: 4,
		backgroundColor: '#6366f1',
		barPercentage: 0.78,
		categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.65,
	}] : [{
		parsing: false as const,
		label: i18n.ts.adminOverviewRead,
		data: format(rawData.value.read),
		borderWidth: 0,
		borderRadius: 4,
		backgroundColor: '#3498db',
		barPercentage: 0.75,
		categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.6,
	}, {
		parsing: false as const,
		label: i18n.ts.adminOverviewWrite,
		data: format(rawData.value.write),
		borderWidth: 0,
		borderRadius: 4,
		backgroundColor: '#2ecc71',
		barPercentage: 0.75,
		categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.6,
	}];

	chartInstance?.destroy();
	chartInstance = new Chart(chartEl.value, {
		type: 'bar',
		data: { datasets },
		options: {
			aspectRatio: 2.35,
			layout: {
				padding: { left: 0, right: 8, top: 0, bottom: 0 },
			},
			scales: {
				x: {
					type: 'time',
					stacked: isCohort,
					offset: true,
					time: {
						unit: chartLimit.value > 45 ? 'week' : 'day',
						displayFormats: {
							day: 'M/d',
							week: 'M/d',
							month: 'Y/M',
						},
					},
					grid: { display: false },
					ticks: { display: true, maxRotation: 0, autoSkipPadding: 10 },
				},
				y: {
					position: 'left',
					stacked: isCohort,
					suggestedMax: 10,
					grid: { display: true },
					ticks: { display: true },
				},
			},
			interaction: {
				intersect: false,
				mode: 'index',
			},
			plugins: {
				legend: { display: false },
				tooltip: {
					enabled: false,
					mode: 'index',
					animation: { duration: 0 },
					external: externalTooltipHandler,
				},
				...({ gradient }),
			},
		},
		plugins: [chartVLine(vLineColor)],
	});

	hasRendered.value = true;
}

function setViewMode(next: 'activity' | 'cohort') {
	if (viewMode.value === next) return;
	viewMode.value = next;
	renderChart();
}

function setRange(days: (typeof rangeOptions)[number]) {
	if (chartLimit.value === days) return;
	chartLimit.value = days;
	void refresh();
}

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	fetching.value = true;
	error.value = false;
	try {
		const raw = await misskeyApi('charts/active-users', { limit: chartLimit.value, span: 'day' });
		if (disposed || seq !== reqSeq) return;
		rawData.value = raw;
		renderChart();
	} catch {
		if (!disposed && seq === reqSeq) error.value = true;
	} finally {
		if (!disposed && seq === reqSeq) fetching.value = false;
	}
}

defineExpose({ refresh });

onMounted(() => {
	void refresh();
});

onUnmounted(() => {
	disposed = true;
	chartInstance?.destroy();
	chartInstance = null;
});
</script>

<style lang="scss" module>
.root {
	padding: 16px;
}

.toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 12px;
}

.legend {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	font-size: 0.82em;
}

.legendItem {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	opacity: 0.88;
	font-variant-numeric: tabular-nums;
}

.swatch {
	width: 10px;
	height: 10px;
	border-radius: 3px;
}

.swatchRead {
	background: #3498db;
}

.swatchWrite {
	background: #2ecc71;
}

.swatchNew {
	background: #f59e0b;
}

.swatchOld {
	background: #6366f1;
}

.avgBadge {
	padding: 1px 8px;
	border-radius: 999px;
	font-size: 0.88em;
	font-weight: 600;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
}

.controls {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.ranges {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	padding: 2px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
}

.rangeBtn {
	padding: 3px 9px;
	font-size: 0.76em;
	border-radius: 6px;
	opacity: 0.72;

	&:hover {
		opacity: 1;
	}
}

.rangeBtnActive {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	opacity: 1;
}

.chartWrap {
	position: relative;
}
</style>
