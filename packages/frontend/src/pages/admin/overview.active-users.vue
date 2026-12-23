<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<div :class="$style.toolbar">
		<div :class="$style.legend">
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
	<div v-show="hasRendered" :class="$style.chartWrap">
		<canvas ref="chartEl"></canvas>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, useTemplateRef, ref } from 'vue';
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

const rangeOptions = [7, 30, 90] as const;
const chartLimit = ref<(typeof rangeOptions)[number]>(7);
const chartEl = useTemplateRef('chartEl');
const fetching = ref(false);
const hasRendered = ref(false);
const error = ref(false);
const latestRead = ref<number | null>(null);
const latestWrite = ref<number | null>(null);

let chartInstance: Chart | null = null;
let disposed = false;
let reqSeq = 0;

const { handler: externalTooltipHandler } = useChartTooltip();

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
		if (disposed || seq !== reqSeq || chartEl.value == null) return;

		latestRead.value = raw.read[0] ?? 0;
		latestWrite.value = raw.write[0] ?? 0;

		const now = new Date();
		const getDate = (ago: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
		const format = (arr: number[]) => arr.map((v, i) => ({ x: getDate(i).getTime(), y: v }));

		const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';
		const colorRead = '#3498db';
		const colorWrite = '#2ecc71';

		if (chartInstance) {
			chartInstance.destroy();
			chartInstance = null;
		}

		chartInstance = new Chart(chartEl.value, {
			type: 'bar',
			data: {
				datasets: [{
					parsing: false,
					label: i18n.ts.adminOverviewRead,
					data: format(raw.read).slice().reverse(),
					pointRadius: 0,
					borderWidth: 0,
					borderJoinStyle: 'round',
					borderRadius: 4,
					backgroundColor: colorRead,
					barPercentage: 0.75,
					categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.55,
					fill: true,
				}, {
					parsing: false,
					label: i18n.ts.adminOverviewWrite,
					data: format(raw.write).slice().reverse(),
					pointRadius: 0,
					borderWidth: 0,
					borderJoinStyle: 'round',
					borderRadius: 4,
					backgroundColor: colorWrite,
					barPercentage: 0.75,
					categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.55,
					fill: true,
				}],
			},
			options: {
				aspectRatio: 2.35,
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
						offset: true,
						time: {
							unit: chartLimit.value > 45 ? 'week' : 'day',
							displayFormats: {
								day: 'M/d',
								week: 'M/d',
								month: 'Y/M',
							},
						},
						grid: {
							display: false,
						},
						ticks: {
							display: true,
							maxRotation: 0,
							autoSkipPadding: 10,
						},
					},
					y: {
						position: 'left',
						suggestedMax: 10,
						grid: {
							display: true,
						},
						ticks: {
							display: true,
						},
					},
				},
				interaction: {
					intersect: false,
					mode: 'index',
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
	gap: 12px;
	font-size: 0.82em;
}

.legendItem {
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

.swatchRead {
	background: #3498db;
}

.swatchWrite {
	background: #2ecc71;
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

.chartWrap {
	position: relative;
}
</style>
