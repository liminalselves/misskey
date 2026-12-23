<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<div :class="$style.toolbar">
		<div v-if="mode === 'notes'" :class="$style.summary">
			<span :class="$style.statItem">
				<span :class="[$style.swatch, $style.swatchNormal]"></span>
				原创 <b>{{ number(notesSummary.normal) }}</b>
			</span>
			<span :class="$style.statItem">
				<span :class="[$style.swatch, $style.swatchReply]"></span>
				回复 <b>{{ number(notesSummary.reply) }}</b>
			</span>
			<span :class="$style.statItem">
				<span :class="[$style.swatch, $style.swatchRenote]"></span>
				转发 <b>{{ number(notesSummary.renote) }}</b>
			</span>
			<span :class="$style.totalBadge">
				共 {{ number(notesSummary.total) }} 帖
			</span>
		</div>
		<div v-else :class="$style.summary">
			<span :class="$style.statItem">
				<span :class="[$style.swatch, $style.swatchDrive]"></span>
				新增文件 <b>{{ number(driveSummary.files) }}</b>
			</span>
			<span :class="$style.totalBadge">
				新增体积 {{ bytes(driveSummary.bytes, 1) }}
			</span>
		</div>

		<div :class="$style.controls">
			<div :class="$style.segmented">
				<button
					type="button"
					class="_button"
					:class="[$style.segBtn, mode === 'notes' ? $style.segBtnActive : '']"
					@click="setMode('notes')"
				>
					发帖趋势
				</button>
				<button
					type="button"
					class="_button"
					:class="[$style.segBtn, mode === 'drive' ? $style.segBtnActive : '']"
					@click="setMode('drive')"
				>
					媒体上传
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
		<span v-if="mode === 'notes'" :class="$style.footerMeta">日均发帖 {{ avgDailyNotes }} 条 · 含附件 {{ number(notesSummary.withFile) }} 条</span>
		<span v-else :class="$style.footerMeta">日均上传 {{ avgDailyFiles }} 个文件</span>
		<MkA to="/admin/files" class="_link">文件管理 <i class="ti ti-arrow-right"></i></MkA>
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
import bytes from '@/filters/bytes.js';

initChart();

const rangeOptions = [7, 30, 90] as const;
const chartLimit = ref<(typeof rangeOptions)[number]>(30);
const mode = ref<'notes' | 'drive'>('notes');
const chartEl = useTemplateRef('chartEl');
const fetching = ref(false);
const hasRendered = ref(false);
const error = ref(false);

type NotesChartRaw = {
	local: {
		inc: number[];
		diffs: {
			normal: number[];
			reply: number[];
			renote: number[];
			withFile: number[];
		};
	};
};

type DriveChartRaw = {
	local: {
		incCount: number[];
		incSize: number[]; // kilobytes
	};
};

const notesRaw = ref<NotesChartRaw | null>(null);
const driveRaw = ref<DriveChartRaw | null>(null);
let chartInstance: Chart | null = null;
let disposed = false;
let reqSeq = 0;

const { handler: externalTooltipHandler } = useChartTooltip();

const notesSummary = computed(() => {
	const d = notesRaw.value?.local;
	if (!d) return { total: 0, normal: 0, reply: 0, renote: 0, withFile: 0 };
	const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
	return {
		total: sum(d.inc),
		normal: sum(d.diffs.normal),
		reply: sum(d.diffs.reply),
		renote: sum(d.diffs.renote),
		withFile: sum(d.diffs.withFile),
	};
});

const avgDailyNotes = computed(() => {
	const days = notesRaw.value?.local.inc.length ?? 0;
	if (days <= 0) return '0';
	return (notesSummary.value.total / days).toFixed(1);
});

const driveSummary = computed(() => {
	const d = driveRaw.value?.local;
	if (!d) return { files: 0, bytes: 0 };
	const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
	return {
		files: sum(d.incCount),
		bytes: sum(d.incSize) * 1024,
	};
});

const avgDailyFiles = computed(() => {
	const days = driveRaw.value?.local.incCount.length ?? 0;
	if (days <= 0) return '0';
	return (driveSummary.value.files / days).toFixed(1);
});

function renderChart() {
	if (disposed || !chartEl.value) return;

	const now = new Date();
	const getDate = (ago: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
	const format = (arr: number[]) => arr.map((v, i) => ({ x: getDate(i).getTime(), y: v })).reverse();
	const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';

	chartInstance?.destroy();
	chartInstance = null;

	if (mode.value === 'notes') {
		if (!notesRaw.value) return;
		const d = notesRaw.value.local.diffs;
		chartInstance = new Chart(chartEl.value, {
			type: 'bar',
			data: {
				datasets: [{
					parsing: false,
					label: '原创',
					data: format(d.normal),
					backgroundColor: '#86b300',
					borderRadius: 3,
					barPercentage: 0.8,
					categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.7,
				}, {
					parsing: false,
					label: '回复',
					data: format(d.reply),
					backgroundColor: '#3b82f6',
					borderRadius: 3,
					barPercentage: 0.8,
					categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.7,
				}, {
					parsing: false,
					label: '转发',
					data: format(d.renote),
					backgroundColor: '#f59e0b',
					borderRadius: 3,
					barPercentage: 0.8,
					categoryPercentage: chartLimit.value > 30 ? 0.85 : 0.7,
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
						beginAtZero: true,
						suggestedMax: 10,
						grid: { display: true },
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
					},
				},
			},
			plugins: [chartVLine(vLineColor)],
		});
	} else {
		if (!driveRaw.value) return;
		const driveColor = '#8b5cf6';
		chartInstance = new Chart(chartEl.value, {
			type: 'line',
			data: {
				datasets: [{
					parsing: false,
					label: '新增文件数',
					data: format(driveRaw.value.local.incCount),
					tension: 0.3,
					pointRadius: 0,
					borderWidth: 2,
					borderColor: driveColor,
					backgroundColor: alpha(driveColor, 0.2),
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
						beginAtZero: true,
						suggestedMax: 5,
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

function setMode(next: 'notes' | 'drive') {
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
		const [nRes, dRes] = await Promise.all([
			misskeyApiGet('charts/notes', { limit: chartLimit.value, span: 'day' }),
			misskeyApiGet('charts/drive', { limit: chartLimit.value, span: 'day' }),
		]);
		if (disposed || seq !== reqSeq) return;
		notesRaw.value = nRes;
		driveRaw.value = dRes;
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

.swatchNormal {
	background: #86b300;
}

.swatchReply {
	background: #3b82f6;
}

.swatchRenote {
	background: #f59e0b;
}

.swatchDrive {
	background: #8b5cf6;
}

.totalBadge {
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
</style>
