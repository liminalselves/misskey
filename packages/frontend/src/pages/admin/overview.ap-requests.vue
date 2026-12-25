<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<div :class="$style.toolbar">
		<div :class="$style.summary">
			<span :class="$style.summaryItem">
				<span :class="[$style.swatch, $style.swatchIn]"></span>
				{{ i18n.ts.adminOverviewIn }}
				<b>{{ number(summary.inboxTotal) }}</b>
			</span>
			<span :class="$style.summaryItem">
				<span :class="[$style.swatch, $style.swatchSucc]"></span>
				{{ i18n.ts.adminOverviewOutSuccess }}
				<b>{{ number(summary.deliverSucceeded) }}</b>
			</span>
			<span :class="$style.summaryItem">
				<span :class="[$style.swatch, $style.swatchFail]"></span>
				{{ i18n.ts.adminOverviewOutFail }}
				<b>{{ number(summary.deliverFailed) }}</b>
			</span>
			<span v-if="summary.successRate != null" :class="$style.rateBadge">
				成功率 {{ summary.successRate.toFixed(1) }}%
			</span>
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

	<MkLoading v-if="fetching && !hasRendered"/>
	<MkError v-else-if="error && !hasRendered" @retry="refresh"/>
	<div v-show="hasRendered" :class="$style.charts">
		<div :class="$style.chart">
			<canvas ref="chartEl2"></canvas>
		</div>
		<div :class="$style.chart">
			<canvas ref="chartEl"></canvas>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, useTemplateRef, ref } from 'vue';
import { Chart } from 'chart.js';
import gradient from 'chartjs-plugin-gradient';
import isChromatic from 'chromatic';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useChartTooltip } from '@/composables/use-chart-tooltip.js';
import { chartVLine } from '@/utility/chart-vline.js';
import { store } from '@/store.js';
import { alpha } from '@/utility/color.js';
import { initChart } from '@/utility/init-chart.js';
import { i18n } from '@/i18n.js';
import number from '@/filters/number.js';

initChart();

const rangeOptions = [14, 50, 90] as const;
const chartLimit = ref<(typeof rangeOptions)[number]>(50);
const chartEl = useTemplateRef('chartEl');
const chartEl2 = useTemplateRef('chartEl2');
const fetching = ref(false);
const hasRendered = ref(false);
const error = ref(false);
const summary = ref<{
	inboxTotal: number;
	deliverSucceeded: number;
	deliverFailed: number;
	successRate: number | null;
}>({
	inboxTotal: 0,
	deliverSucceeded: 0,
	deliverFailed: 0,
	successRate: null,
});

let chartInstance1: Chart | null = null;
let chartInstance2: Chart | null = null;
let disposed = false;
let reqSeq = 0;

const { handler: externalTooltipHandler } = useChartTooltip();
const { handler: externalTooltipHandler2 } = useChartTooltip();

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
		const raw = await misskeyApi('charts/ap-request', { limit: chartLimit.value, span: 'day' });
		if (disposed || seq !== reqSeq || chartEl.value == null || chartEl2.value == null) return;

		const inboxTotal = raw.inboxReceived.reduce((a, b) => a + b, 0);
		const deliverSucceeded = raw.deliverSucceeded.reduce((a, b) => a + b, 0);
		const deliverFailed = raw.deliverFailed.reduce((a, b) => a + b, 0);
		const outTotal = deliverSucceeded + deliverFailed;
		summary.value = {
			inboxTotal,
			deliverSucceeded,
			deliverFailed,
			successRate: outTotal > 0 ? (deliverSucceeded / outTotal) * 100 : null,
		};

		const now = isChromatic() ? new Date('2024-08-31T10:00:00Z') : new Date();
		const getDate = (ago: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
		const format = (arr: number[]) => arr.map((v, i) => ({ x: getDate(i).getTime(), y: v }));
		const formatMinus = (arr: number[]) => arr.map((v, i) => ({ x: getDate(i).getTime(), y: -v }));

		const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';
		const succColor = '#87e000';
		const failColor = '#ff4400';

		chartInstance1?.destroy();
		chartInstance1 = null;
		chartInstance2?.destroy();
		chartInstance2 = null;

		chartInstance1 = new Chart(chartEl.value, {
			type: 'line',
			data: {
				datasets: [{
					parsing: false,
					label: i18n.ts.adminOverviewOutSuccess,
					data: format(raw.deliverSucceeded).slice().reverse(),
					tension: 0.3,
					pointRadius: 0,
					borderWidth: 2,
					borderColor: succColor,
					borderJoinStyle: 'round',
					borderRadius: 4,
					backgroundColor: alpha(succColor, 0.35),
					fill: true,
					clip: 8,
				}, {
					parsing: false,
					label: i18n.ts.adminOverviewOutFail,
					data: formatMinus(raw.deliverFailed).slice().reverse(),
					tension: 0.3,
					pointRadius: 0,
					borderWidth: 2,
					borderColor: failColor,
					borderJoinStyle: 'round',
					borderRadius: 4,
					backgroundColor: alpha(failColor, 0.35),
					fill: true,
					clip: 8,
				}],
			},
			options: {
				aspectRatio: 3.2,
				layout: {
					padding: {
						left: 0,
						right: 8,
						top: 0,
						bottom: 0,
					},
				},
				scales: {
					x: {
						type: 'time',
						stacked: true,
						offset: false,
						time: {
							unit: chartLimit.value > 60 ? 'week' : 'day',
						},
						grid: {
							display: true,
						},
						ticks: {
							display: true,
							maxRotation: 0,
							autoSkipPadding: 16,
						},
						min: getDate(chartLimit.value).getTime(),
					},
					y: {
						position: 'left',
						suggestedMax: 10,
						grid: {
							display: true,
						},
						ticks: {
							display: true,
							callback: (value) => (value as number) < 0 ? -value : value,
						},
					},
				},
				interaction: {
					intersect: false,
					mode: 'index',
				},
				elements: {
					point: {
						hoverRadius: 5,
						hoverBorderWidth: 2,
					},
				},
				plugins: {
					legend: {
						display: false,
					},
					tooltip: {
						enabled: false,
						mode: 'index',
						animation: {
							duration: 0,
						},
						external: externalTooltipHandler,
						callbacks: {
							label: context => `${context.dataset.label}: ${Math.abs(context.parsed.y)}`,
						},
					},
					...({
						gradient,
					}),
				},
			},
			plugins: [chartVLine(vLineColor)],
		});

		chartInstance2 = new Chart(chartEl2.value, {
			type: 'bar',
			data: {
				datasets: [{
					parsing: false,
					label: i18n.ts.adminOverviewIn,
					data: format(raw.inboxReceived).slice().reverse(),
					tension: 0.3,
					pointRadius: 0,
					borderWidth: 0,
					borderJoinStyle: 'round',
					borderRadius: 4,
					backgroundColor: '#0cc2d6',
					barPercentage: 0.8,
					categoryPercentage: 0.9,
					fill: true,
					clip: 8,
				}],
			},
			options: {
				aspectRatio: 6,
				layout: {
					padding: {
						left: 0,
						right: 8,
						top: 0,
						bottom: 0,
					},
				},
				scales: {
					x: {
						type: 'time',
						offset: false,
						time: {
							unit: 'day',
							displayFormats: {
								day: 'M/d',
								month: 'Y/M',
							},
						},
						grid: {
							display: false,
						},
						ticks: {
							display: false,
							maxRotation: 0,
							autoSkipPadding: 16,
						},
						min: getDate(chartLimit.value).getTime(),
					},
					y: {
						position: 'left',
						suggestedMax: 10,
						grid: {
							display: true,
						},
					},
				},
				interaction: {
					intersect: false,
					mode: 'index',
				},
				elements: {
					point: {
						hoverRadius: 5,
						hoverBorderWidth: 2,
					},
				},
				plugins: {
					legend: {
						display: false,
					},
					tooltip: {
						enabled: false,
						mode: 'index',
						animation: {
							duration: 0,
						},
						external: externalTooltipHandler2,
					},
					...({
						gradient,
					}),
				},
			},
			plugins: [chartVLine(vLineColor)],
		});

		hasRendered.value = true;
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
	chartInstance1?.destroy();
	chartInstance2?.destroy();
	chartInstance1 = null;
	chartInstance2 = null;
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
	gap: 10px;
	margin-bottom: 12px;
}

.summary {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 12px;
	font-size: 0.82em;
}

.summaryItem {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	opacity: 0.85;
	font-variant-numeric: tabular-nums;
}

.swatch {
	width: 10px;
	height: 10px;
	border-radius: 3px;
}

.swatchIn {
	background: #0cc2d6;
}

.swatchSucc {
	background: #87e000;
}

.swatchFail {
	background: #ff4400;
}

.rateBadge {
	padding: 2px 8px;
	border-radius: 999px;
	font-size: 0.9em;
	font-weight: 600;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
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
	padding: 4px 10px;
	font-size: 0.78em;
	border-radius: 6px;
	opacity: 0.7;

	&:hover {
		opacity: 1;
	}
}

.rangeBtnActive {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	opacity: 1;
}

.charts {
	display: flex;
	flex-direction: column;
}

.chart {
	padding: 8px 0;

	&:first-child {
		border-bottom: 0.5px solid var(--MI_THEME-divider);
		padding-bottom: 14px;
	}

	&:last-child {
		padding-top: 14px;
	}
}
</style>
