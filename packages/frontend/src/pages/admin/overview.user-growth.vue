<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<div :class="$style.toolbar">
		<div :class="$style.summary">
			<span :class="$style.statItem">
				<span :class="[$style.swatch, $style.swatchInc]"></span>
				新注册 <b>{{ number(periodInc) }}</b>
			</span>
			<span :class="$style.statItem">
				<span :class="[$style.swatch, $style.swatchDec]"></span>
				注销 <b>{{ number(periodDec) }}</b>
			</span>
			<span :class="$style.netBadge">
				净增 {{ netGrowth >= 0 ? `+${number(netGrowth)}` : number(netGrowth) }}
			</span>
		</div>
		<div :class="$style.controls">
			<div :class="$style.segmented">
				<button
					type="button"
					class="_button"
					:class="[$style.segBtn, mode === 'daily' ? $style.segBtnActive : '']"
					@click="setMode('daily')"
				>
					每日增减
				</button>
				<button
					type="button"
					class="_button"
					:class="[$style.segBtn, mode === 'total' ? $style.segBtnActive : '']"
					@click="setMode('total')"
				>
					累计总量
				</button>
			</div>
			<div :class="$style.segmented">
				<button
					v-for="opt in rangeOptions"
					:key="opt"
					type="button"
					class="_button"
					:class="[$style.segBtn, chartLimit === opt ? $style.segBtnActive : '']"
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

	<div :class="$style.footer">
		<span :class="$style.footerMeta">日均新注册 {{ avgDailyInc }} 人</span>
		<div :class="$style.footerLinks">
			<MkA to="/admin/invites" class="_link">邀请码管理</MkA>
			<MkA to="/admin/users" class="_link">全部用户 <i class="ti ti-arrow-right"></i></MkA>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import { Chart } from 'chart.js';
import { misskeyApiGet } from '@/utility/misskey-api.js';
import { store } from '@/store.js';
import { useChartTooltip } from '@/composables/use-chart-tooltip.js';
import { chartVLine } from '@/utility/chart-vline.js';
import { alpha } from '@/utility/color.js';
import { initChart } from '@/utility/init-chart.js';
import number from '@/filters/number.js';

initChart();

const rangeOptions = [7, 30, 90] as const;
const chartLimit = ref<(typeof rangeOptions)[number]>(30);
const mode = ref<'daily' | 'total'>('daily');
const chartEl = useTemplateRef('chartEl');
const fetching = ref(false);
const hasRendered = ref(false);
const error = ref(false);

type UsersChartRaw = {
	local: {
		total: number[];
		inc: number[];
		dec: number[];
	};
};

const rawData = ref<UsersChartRaw | null>(null);
let chartInstance: Chart | null = null;
let disposed = false;
let reqSeq = 0;

const { handler: externalTooltipHandler } = useChartTooltip();

const periodInc = computed(() => rawData.value ? rawData.value.local.inc.reduce((a, b) => a + b, 0) : 0);
const periodDec = computed(() => rawData.value ? rawData.value.local.dec.reduce((a, b) => a + b, 0) : 0);
const netGrowth = computed(() => periodInc.value - periodDec.value);
const avgDailyInc = computed(() => {
	const days = rawData.value?.local.inc.length ?? 0;
	if (days <= 0) return '0';
	return (periodInc.value / days).toFixed(1);
});

function renderChart() {
	if (disposed || !chartEl.value || !rawData.value) return;

	const now = new Date();
	const getDate = (ago: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
	const format = (arr: number[]) => arr.map((v, i) => ({ x: getDate(i).getTime(), y: v })).reverse();
	const formatNeg = (arr: number[]) => arr.map((v, i) => ({ x: getDate(i).getTime(), y: -v })).reverse();

	const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';
	const incColor = '#10b981';
	const decColor = '#ef4444';
	const totalColor = '#3b82f6';

	chartInstance?.destroy();
	chartInstance = null;

	if (mode.value === 'daily') {
		chartInstance = new Chart(chartEl.value, {
			type: 'bar',
			data: {
				datasets: [{
					parsing: false,
					label: '新注册',
					data: format(rawData.value.local.inc),
					borderWidth: 0,
					borderRadius: 4,
					backgroundColor: incColor,
					barPercentage: 0.78,
					categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.65,
				}, {
					parsing: false,
					label: '注销',
					data: formatNeg(rawData.value.local.dec),
					borderWidth: 0,
					borderRadius: 4,
					backgroundColor: decColor,
					barPercentage: 0.78,
					categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.65,
				}],
			},
			options: {
				aspectRatio: 2.35,
				layout: { padding: { left: 0, right: 8, top: 0, bottom: 0 } },
				scales: {
					x: {
						type: 'time',
						stacked: true,
						offset: true,
						time: {
							unit: chartLimit.value > 45 ? 'week' : 'day',
							displayFormats: { day: 'M/d', week: 'M/d' },
						},
						grid: { display: false },
						ticks: { maxRotation: 0, autoSkipPadding: 10 },
					},
					y: {
						stacked: true,
						suggestedMax: 5,
						grid: { display: true },
						ticks: {
							callback: (v) => Math.abs(Number(v)),
						},
					},
				},
				interaction: { intersect: false, mode: 'index' },
				plugins: {
					legend: { display: false },
					tooltip: {
						enabled: false,
						mode: 'index',
						animation: { duration: 0 },
						external: externalTooltipHandler,
						callbacks: {
							label: ctx => `${ctx.dataset.label}: ${Math.abs(ctx.parsed.y)}`,
						},
					},
				},
			},
			plugins: [chartVLine(vLineColor)],
		});
	} else {
		chartInstance = new Chart(chartEl.value, {
			type: 'line',
			data: {
				datasets: [{
					parsing: false,
					label: '累计本地用户',
					data: format(rawData.value.local.total),
					tension: 0.3,
					pointRadius: 0,
					borderWidth: 2,
					borderColor: totalColor,
					backgroundColor: alpha(totalColor, 0.2),
					fill: true,
				}],
			},
			options: {
				aspectRatio: 2.35,
				layout: { padding: { left: 0, right: 8, top: 0, bottom: 0 } },
				scales: {
					x: {
						type: 'time',
						time: {
							unit: chartLimit.value > 45 ? 'week' : 'day',
							displayFormats: { day: 'M/d', week: 'M/d' },
						},
						grid: { display: false },
						ticks: { maxRotation: 0, autoSkipPadding: 10 },
					},
					y: {
						grid: { display: true },
					},
				},
				interaction: { intersect: false, mode: 'index' },
				elements: {
					point: { hoverRadius: 4, hoverBorderWidth: 2 },
				},
				plugins: {
					legend: { display: false },
					tooltip: {
						enabled: false,
						mode: 'index',
						animation: { duration: 0 },
						external: externalTooltipHandler,
					},
				},
			},
			plugins: [chartVLine(vLineColor)],
		});
	}

	hasRendered.value = true;
}

function setMode(next: 'daily' | 'total') {
	if (mode.value === next) return;
	mode.value = next;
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
		const raw = await misskeyApiGet('charts/users', { limit: chartLimit.value, span: 'day' });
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
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.summary {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px;
	font-size: 0.82em;
}

.statItem {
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

.swatchInc {
	background: #10b981;
}

.swatchDec {
	background: #ef4444;
}

.netBadge {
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

.segmented {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	padding: 2px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
}

.segBtn {
	padding: 3px 9px;
	font-size: 0.76em;
	border-radius: 6px;
	opacity: 0.72;

	&:hover {
		opacity: 1;
	}
}

.segBtnActive {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	opacity: 1;
}

.chartWrap {
	position: relative;
}

.footer {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding-top: 6px;
	border-top: 0.5px solid var(--MI_THEME-divider);
	font-size: 0.8em;
}

.footerMeta {
	opacity: 0.65;
	font-variant-numeric: tabular-nums;
}

.footerLinks {
	display: inline-flex;
	align-items: center;
	gap: 12px;
}
</style>
