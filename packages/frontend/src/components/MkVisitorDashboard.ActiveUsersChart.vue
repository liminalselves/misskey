<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<MkLoading v-if="fetching"/>
	<MkError v-if="fetchError" @retry="renderChart"/>
	<div v-show="!fetching && !fetchError" :class="$style.root">
		<canvas ref="chartEl"></canvas>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted, useTemplateRef, ref, nextTick } from 'vue';
import { Chart } from 'chart.js';
import tinycolor from 'tinycolor2';
import MkError from '@/components/global/MkError.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { themeManager } from '@/theme.js';
import { store } from '@/store.js';
import { useChartTooltip } from '@/composables/use-chart-tooltip.js';
import { chartVLine } from '@/utility/chart-vline.js';
import { initChart } from '@/utility/init-chart.js';

initChart();

const chartEl = useTemplateRef('chartEl');
let chartInstance: Chart | null = null;
const chartLimit = 30;
const fetching = ref(false);
const fetchError = ref(false);
const abortController = new AbortController();

const { handler: externalTooltipHandler } = useChartTooltip();

async function renderChart() {
	if (fetching.value) return;

	fetching.value = true;
	fetchError.value = false;
	const raw = await misskeyApi('charts/active-users', { limit: chartLimit, span: 'day' }, undefined, abortController.signal).catch(() => null).finally(() => {
		fetching.value = false;
	});
	if (abortController.signal.aborted) return;
	if (raw == null) {
		fetchError.value = true;
		return;
	}

	const now = new Date();
	const getDate = (ago: number) => {
		const y = now.getFullYear();
		const m = now.getMonth();
		const d = now.getDate();

		return new Date(y, m, d - ago);
	};

	const format = (arr: number[]) => {
		return arr.map((v, i) => ({
			x: getDate(i).getTime(),
			y: v,
		}));
	};

	await nextTick();

	const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';

	const accent = tinycolor(themeManager.currentCompiledTheme!.accent).toHexString();

	if (chartEl.value == null) return;

	chartInstance = new Chart(chartEl.value, {
		type: 'bar',
		data: {
			datasets: [{
				parsing: false,
				label: 'Read',
				data: format(raw.read).reverse(),
				pointRadius: 0,
				borderWidth: 0,
				borderJoinStyle: 'round',
				borderRadius: 4,
				backgroundColor: accent,
				barPercentage: 0.5,
				categoryPercentage: 1,
				fill: true,
			}],
		},
		options: {
			aspectRatio: 2.5,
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
						stepSize: 1,
						display: true,
						maxRotation: 0,
						autoSkipPadding: 8,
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
						//mirror: true,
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
			},
		},
		plugins: [chartVLine(vLineColor)],
	});
}

onMounted(() => {
	renderChart();
});

onUnmounted(() => {
	abortController.abort();
	chartInstance?.destroy();
});
</script>

<style lang="scss" module>
.root {
	padding: 20px;
}
</style>
