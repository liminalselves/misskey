<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div :class="$style.header">
		<div :class="$style.titleWrap">
			<i class="ti ti-robot" :class="$style.titleIcon"></i>
			<span :class="$style.title">智能体运营概览</span>
			<span :class="$style.subtitle">模型调用 · 计费消耗 · 延迟健康 · 签到发放</span>
		</div>
		<div :class="$style.headerActions">
			<div v-if="isAdmin" :class="$style.ranges">
				<button
					v-for="opt in rangeOptions"
					:key="opt.key"
					type="button"
					class="_button"
					:class="[$style.rangeBtn, range === opt.key ? $style.rangeBtnActive : '']"
					@click="setRange(opt.key)"
				>
					{{ opt.label }}
				</button>
			</div>
			<MkA to="/admin/agents-settings?view=reports" class="_button" :class="$style.detailLink">
				完整报表 <i class="ti ti-arrow-right"></i>
			</MkA>
		</div>
	</div>

	<div v-if="!isAdmin" class="_panel" :class="$style.nonAdmin">
		<i class="ti ti-lock"></i>
		<span>模型用量与计费报表仅管理员可见；待审队列、外审复审与模型健康状态已展示在上方提醒条与下方监控卡片。</span>
	</div>

	<template v-else>
		<div v-if="summaryLoading && !summaryData" class="_panel" :class="$style.loadingBox">
			<MkLoading mini/>
		</div>
		<MkError v-else-if="summaryError && !summaryData" @retry="refresh"/>
		<template v-else-if="summaryData">
			<!-- KPI 卡片 -->
			<div :class="$style.kpiGrid">
				<div class="_panel" :class="$style.kpiCard">
					<div :class="$style.kpiTop">
						<span :class="$style.kpiLabel"><i class="ti ti-activity"></i> AI 请求总数</span>
						<span
							v-if="reqDelta != null"
							:class="[$style.delta, reqDelta >= 0 ? $style.deltaPos : $style.deltaNeg]"
						>{{ formatDelta(reqDelta) }}</span>
					</div>
					<div :class="$style.kpiValue">{{ number(summaryData.current.total) }}</div>
					<div :class="$style.kpiSub">
						成功 {{ number(summaryData.current.success) }} · 失败 {{ number(summaryData.current.failed) }} · 免费 {{ number(summaryData.current.freeCalls) }}
					</div>
				</div>

				<div class="_panel" :class="$style.kpiCard">
					<div :class="$style.kpiTop">
						<span :class="$style.kpiLabel"><i class="ti ti-circle-check"></i> 请求成功率</span>
						<span
							v-if="successRate != null"
							:class="[
								$style.statusPill,
								successRate >= 98 ? $style.pillOk : successRate >= 95 ? $style.pillWarn : $style.pillErr,
							]"
						>{{ successRate >= 98 ? '健康' : successRate >= 95 ? '波动' : '告警' }}</span>
					</div>
					<div :class="$style.kpiValue">{{ successRate != null ? `${successRate.toFixed(1)}%` : '—' }}</div>
					<div :class="$style.kpiSub">
						中止 {{ number(summaryData.current.aborted) }} · 进行中 {{ number(summaryData.current.pending) }}
					</div>
				</div>

				<div class="_panel" :class="$style.kpiCard">
					<div :class="$style.kpiTop">
						<span :class="$style.kpiLabel"><i class="ti ti-coins"></i> 计费额度消耗</span>
						<span
							v-if="creditsDelta != null"
							:class="[$style.delta, creditsDelta >= 0 ? $style.deltaPos : $style.deltaNeg]"
						>{{ formatDelta(creditsDelta) }}</span>
					</div>
					<div :class="$style.kpiValue">{{ formatCredits(summaryData.current.credits) }}</div>
					<div :class="$style.kpiSub">
						付费调用 {{ number(summaryData.current.paidCalls) }} 次
					</div>
				</div>

				<div class="_panel" :class="$style.kpiCard">
					<div :class="$style.kpiTop">
						<span :class="$style.kpiLabel"><i class="ti ti-users"></i> 活跃 AI 用户</span>
						<span
							v-if="usersDelta != null"
							:class="[$style.delta, usersDelta >= 0 ? $style.deltaPos : $style.deltaNeg]"
						>{{ formatDelta(usersDelta) }}</span>
					</div>
					<div :class="$style.kpiValue">{{ number(summaryData.current.users) }}</div>
					<div :class="$style.kpiSub">
						人均 {{ avgCallsPerUser }} 次调用
					</div>
				</div>

				<div class="_panel" :class="$style.kpiCard">
					<div :class="$style.kpiTop">
						<span :class="$style.kpiLabel"><i class="ti ti-clock"></i> P95 响应耗时</span>
					</div>
					<div :class="$style.kpiValue">{{ formatMs(summaryData.current.p95Ms) }}</div>
					<div :class="$style.kpiSub">
						平均 {{ formatMs(summaryData.current.avgMs) }} · P50 {{ formatMs(summaryData.current.p50Ms) }}
					</div>
				</div>

				<div class="_panel" :class="$style.kpiCard">
					<div :class="$style.kpiTop">
						<span :class="$style.kpiLabel"><i class="ti ti-cpu"></i> Token 吞吐量</span>
					</div>
					<div :class="$style.kpiValue">{{ formatCompact(totalTokens) }}</div>
					<div :class="$style.kpiSub">
						输入 {{ formatCompact(summaryData.current.promptTokens) }} · 输出 {{ formatCompact(summaryData.current.completionTokens) }}
						<span v-if="cacheHitRate != null"> · 缓存 {{ cacheHitRate.toFixed(0) }}%</span>
					</div>
				</div>
			</div>

			<!-- 趋势图 + 热门模型排行 -->
			<div :class="$style.middleGrid">
				<div class="_panel" :class="$style.chartPanel">
					<div :class="$style.panelHead">
						<span :class="$style.panelTitle"><i class="ti ti-chart-line"></i> 调用趋势</span>
						<div :class="$style.metricTabs">
							<button
								v-for="m in chartMetrics"
								:key="m.key"
								type="button"
								class="_button"
								:class="[$style.metricBtn, activeMetric === m.key ? $style.metricBtnActive : '']"
								@click="selectMetric(m.key)"
							>
								{{ m.label }}
							</button>
						</div>
					</div>
					<div :class="$style.chartWrap">
						<canvas ref="chartEl"></canvas>
					</div>
				</div>

				<div class="_panel" :class="$style.modelsPanel">
					<div :class="$style.panelHead">
						<span :class="$style.panelTitle"><i class="ti ti-podium"></i> 模型表现 Top 6</span>
						<MkA to="/admin/agents-settings?view=models" class="_link" :class="$style.panelLink">配置模型</MkA>
					</div>
					<div v-if="modelsLoading && topModels.length === 0" :class="$style.miniLoading">
						<MkLoading mini/>
					</div>
					<div v-else-if="topModels.length === 0" :class="$style.emptySmall">
						当前时间窗暂无模型调用记录
					</div>
					<div v-else :class="$style.modelList">
						<div v-for="row in topModels" :key="row.modelId" :class="$style.modelRow">
							<div :class="$style.modelInfo">
								<div :class="$style.modelNameLine">
									<span :class="$style.modelName" :title="row.name">{{ row.name }}</span>
									<span :class="$style.catBadge">{{ categoryLabel(row.category) }}</span>
								</div>
								<div :class="$style.modelMeta">
									{{ number(row.m.total) }} 次 · 耗时 {{ formatMs(row.m.p95Ms ?? row.m.avgMs) }} · {{ formatCredits(row.m.credits) }} 额度
								</div>
							</div>
							<span
								:class="[
									$style.modelRate,
									row.rate == null ? $style.pillNeutral : row.rate >= 98 ? $style.pillOk : row.rate >= 95 ? $style.pillWarn : $style.pillErr,
								]"
							>{{ row.rate != null ? `${row.rate.toFixed(1)}%` : '—' }}</span>
						</div>
					</div>
				</div>
			</div>

			<!-- 签到与额度发放速览 -->
			<div v-if="checkinOverview" class="_panel" :class="$style.checkinBar">
				<div :class="$style.checkinItem">
					<span :class="$style.checkinLabel"><i class="ti ti-calendar-check"></i> 今日签到</span>
					<b :class="$style.checkinVal">{{ number(checkinOverview.todayUsers) }} 人</b>
				</div>
				<div :class="$style.checkinItem">
					<span :class="$style.checkinLabel"><i class="ti ti-gift"></i> 今日发放额度</span>
					<b :class="$style.checkinVal">{{ formatCredits(checkinOverview.todayReward) }}</b>
				</div>
				<div :class="$style.checkinItem">
					<span :class="$style.checkinLabel"><i class="ti ti-calendar-month"></i> 本月签到</span>
					<b :class="$style.checkinVal">{{ number(checkinOverview.monthUsers) }} 人 · {{ formatCredits(checkinOverview.monthReward) }}</b>
				</div>
				<div :class="$style.checkinItem">
					<span :class="$style.checkinLabel"><i class="ti ti-history"></i> 累计补签消耗</span>
					<b :class="$style.checkinVal">{{ formatCredits(checkinOverview.totalMakeupCost) }}</b>
				</div>
				<MkA to="/admin/agents-checkin-reports" class="_link" :class="$style.checkinLink">
					签到报表 <i class="ti ti-arrow-right"></i>
				</MkA>
			</div>
		</template>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import { Chart } from 'chart.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { useChartTooltip } from '@/composables/use-chart-tooltip.js';
import { chartVLine } from '@/utility/chart-vline.js';
import { initChart } from '@/utility/init-chart.js';
import { alpha } from '@/utility/color.js';
import { store } from '@/store.js';
import { $i } from '@/i.js';
import number from '@/filters/number.js';

initChart();

type RangeKey = '24h' | '7d' | '30d';
type MetricKey = 'total' | 'credits' | 'users' | 'failed';

type ReportMetrics = {
	total: number;
	success: number;
	failed: number;
	aborted: number;
	pending: number;
	freeCalls: number;
	paidCalls: number;
	credits: number;
	users: number;
	promptTokens: number;
	completionTokens: number;
	cacheHitTokens: number;
	avgMs: number | null;
	p50Ms: number | null;
	p95Ms: number | null;
};

type SummaryResponse = {
	since: string;
	until: string;
	bucket: 'hour' | 'day' | 'week';
	current: ReportMetrics;
	previous: ReportMetrics;
	series: { t: string; m: ReportMetrics }[];
};

type ModelCatalogItem = {
	id: string;
	name: string;
	category: 'llm' | 'image' | 'vision' | 'byok' | 'unassigned' | 'deleted';
	state: 'active' | 'unlisted' | 'disabled' | 'deleted';
};

type ModelsResponse = {
	catalog: ModelCatalogItem[];
	rows: { modelId: string; m: ReportMetrics }[];
};

type CheckinOverview = {
	totalReward: number;
	todayReward: number;
	todayUsers: number;
	monthReward: number;
	monthUsers: number;
	totalMakeupCost: number;
};

const rangeOptions: { key: RangeKey; label: string; ms: number }[] = [
	{ key: '24h', label: '24小时', ms: 24 * 60 * 60 * 1000 },
	{ key: '7d', label: '7天', ms: 7 * 24 * 60 * 60 * 1000 },
	{ key: '30d', label: '30天', ms: 30 * 24 * 60 * 60 * 1000 },
];

const chartMetrics: { key: MetricKey; label: string; color: string }[] = [
	{ key: 'total', label: '请求数', color: '#3b82f6' },
	{ key: 'credits', label: '扣费', color: '#f59e0b' },
	{ key: 'users', label: '用户', color: '#10b981' },
	{ key: 'failed', label: '失败', color: '#ef4444' },
];

const isAdmin = computed(() => $i?.isAdmin === true);
const range = ref<RangeKey>('24h');
const activeMetric = ref<MetricKey>('total');

const summaryData = ref<SummaryResponse | null>(null);
const summaryLoading = ref(false);
const summaryError = ref(false);

const modelsData = ref<ModelsResponse | null>(null);
const modelsLoading = ref(false);

const checkinOverview = ref<CheckinOverview | null>(null);

const chartEl = useTemplateRef('chartEl');
const { handler: externalTooltipHandler } = useChartTooltip();
let chartInstance: Chart | null = null;
let disposed = false;
let reqSeq = 0;

function calcDelta(cur: number, prev: number): number | null {
	if (!Number.isFinite(cur) || !Number.isFinite(prev)) return null;
	if (prev <= 0) return cur > 0 ? null : 0;
	return ((cur - prev) / prev) * 100;
}

const reqDelta = computed(() => summaryData.value ? calcDelta(summaryData.value.current.total, summaryData.value.previous.total) : null);
const creditsDelta = computed(() => summaryData.value ? calcDelta(summaryData.value.current.credits, summaryData.value.previous.credits) : null);
const usersDelta = computed(() => summaryData.value ? calcDelta(summaryData.value.current.users, summaryData.value.previous.users) : null);

const successRate = computed(() => {
	const cur = summaryData.value?.current;
	if (!cur) return null;
	const denom = cur.total - cur.pending;
	if (denom <= 0) return null;
	return (cur.success / denom) * 100;
});

const avgCallsPerUser = computed(() => {
	const cur = summaryData.value?.current;
	if (!cur || cur.users <= 0) return '0';
	return (cur.total / cur.users).toFixed(1);
});

const totalTokens = computed(() => {
	const cur = summaryData.value?.current;
	if (!cur) return 0;
	return cur.promptTokens + cur.completionTokens;
});

const cacheHitRate = computed(() => {
	const cur = summaryData.value?.current;
	if (!cur || cur.promptTokens <= 0) return null;
	return Math.min(100, (cur.cacheHitTokens / cur.promptTokens) * 100);
});

const topModels = computed(() => {
	const data = modelsData.value;
	if (!data) return [];
	const catMap = new Map(data.catalog.map(c => [c.id, c]));
	return [...data.rows]
		.filter(r => r.m.total > 0)
		.sort((a, b) => b.m.total - a.m.total)
		.slice(0, 6)
		.map(r => {
			const cat = catMap.get(r.modelId);
			const denom = r.m.total - r.m.pending;
			return {
				modelId: r.modelId,
				name: cat?.name ?? r.modelId,
				category: cat?.category ?? 'llm',
				m: r.m,
				rate: denom > 0 ? (r.m.success / denom) * 100 : null,
			};
		});
});

function categoryLabel(cat: ModelCatalogItem['category']): string {
	switch (cat) {
		case 'llm': return '对话';
		case 'image': return '生图';
		case 'vision': return '识图';
		case 'byok': return 'BYOK';
		case 'deleted': return '已删';
		default: return '未分配';
	}
}

function formatDelta(val: number): string {
	const sign = val > 0 ? '+' : '';
	return `${sign}${val.toFixed(1)}%`;
}

function formatCredits(val: number): string {
	if (!Number.isFinite(val)) return '0';
	if (Math.abs(val) >= 1000) return number(Math.round(val));
	return val.toFixed(2).replace(/\.?0+$/, '');
}

function formatMs(val: number | null): string {
	if (val == null || !Number.isFinite(val)) return '—';
	if (val >= 1000) return `${(val / 1000).toFixed(2)}s`;
	return `${Math.round(val)}ms`;
}

function formatCompact(val: number): string {
	if (!Number.isFinite(val) || val <= 0) return '0';
	if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`;
	if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
	if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
	return String(Math.round(val));
}

function renderChart() {
	if (disposed || !chartEl.value || !summaryData.value) return;
	const meta = chartMetrics.find(m => m.key === activeMetric.value) ?? chartMetrics[0];
	const vLineColor = store.s.darkMode ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.2)';
	const points = summaryData.value.series.map(pt => ({
		x: new Date(pt.t).getTime(),
		y: pt.m[meta.key],
	}));

	chartInstance?.destroy();
	chartInstance = new Chart(chartEl.value, {
		type: 'line',
		data: {
			datasets: [{
				parsing: false,
				label: meta.label,
				data: points,
				tension: 0.3,
				pointRadius: 0,
				borderWidth: 2,
				borderColor: meta.color,
				backgroundColor: alpha(meta.color, 0.2),
				fill: true,
			}],
		},
		options: {
			aspectRatio: 2.8,
			maintainAspectRatio: true,
			layout: { padding: { left: 0, right: 6, top: 4, bottom: 0 } },
			scales: {
				x: {
					type: 'time',
					time: {
						unit: summaryData.value.bucket === 'hour' ? 'hour' : 'day',
						displayFormats: {
							hour: 'HH:mm',
							day: 'M/d',
							week: 'M/d',
						},
					},
					grid: { display: false },
					ticks: { maxRotation: 0, autoSkipPadding: 14 },
				},
				y: {
					beginAtZero: true,
					suggestedMax: 5,
					grid: { display: true },
				},
			},
			interaction: {
				intersect: false,
				mode: 'index',
			},
			elements: {
				point: {
					hoverRadius: 4,
					hoverBorderWidth: 2,
				},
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

function selectMetric(key: MetricKey) {
	if (activeMetric.value === key) return;
	activeMetric.value = key;
	renderChart();
}

function setRange(key: RangeKey) {
	if (range.value === key) return;
	range.value = key;
	void refresh();
}

async function refresh(): Promise<void> {
	if (!isAdmin.value) return;
	const seq = ++reqSeq;
	const opt = rangeOptions.find(o => o.key === range.value) ?? rangeOptions[0];
	// Round to the minute to maximize backend Redis cache hit rate
	const untilMs = Math.floor(Date.now() / 60_000) * 60_000;
	const sinceMs = untilMs - opt.ms;
	const params = {
		since: new Date(sinceMs).toISOString(),
		until: new Date(untilMs).toISOString(),
	};

	summaryLoading.value = true;
	summaryError.value = false;
	modelsLoading.value = true;

	const api = misskeyApi as unknown as <T>(ep: string, data: Record<string, unknown>) => Promise<T>;

	const summaryPromise = api<SummaryResponse>('admin/agents/reports/summary', params)
		.then(async res => {
			if (seq !== reqSeq || disposed) return;
			summaryData.value = res;
			await nextTick();
			renderChart();
		})
		.catch(() => {
			if (seq === reqSeq && !disposed) summaryError.value = true;
		})
		.finally(() => {
			if (seq === reqSeq && !disposed) summaryLoading.value = false;
		});

	const modelsPromise = api<ModelsResponse>('admin/agents/reports/models', params)
		.then(res => {
			if (seq === reqSeq || disposed) return;
			modelsData.value = res;
		})
		.catch(() => {
			// 模型排行失败不阻塞 KPI 与趋势
		})
		.finally(() => {
			if (seq === reqSeq && !disposed) modelsLoading.value = false;
		});

	const checkinPromise = api<{ overview: CheckinOverview }>('admin/agents-checkin-reports', { page: 1, limit: 1 })
		.then(res => {
			if (seq === reqSeq || disposed) return;
			checkinOverview.value = res.overview;
		})
		.catch(() => {
			// 签到报表未启用或失败时静默隐藏
		});

	await Promise.allSettled([summaryPromise, modelsPromise, checkinPromise]);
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
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.header {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.titleWrap {
	display: flex;
	align-items: baseline;
	gap: 8px;
	flex-wrap: wrap;
}

.titleIcon {
	color: var(--MI_THEME-accent);
	font-size: 1.15em;
	align-self: center;
}

.title {
	font-size: 1.05em;
	font-weight: 700;
}

.subtitle {
	font-size: 0.8em;
	opacity: 0.6;
}

.headerActions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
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

.detailLink {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 5px 10px;
	font-size: 0.8em;
	border-radius: 8px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	text-decoration: none;

	&:hover {
		text-decoration: none;
		filter: brightness(1.04);
	}
}

.nonAdmin {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 12px 14px;
	font-size: 0.88em;
	opacity: 0.78;
}

.loadingBox {
	display: flex;
	align-items: center;
	justify-content: center;
	min-height: 90px;
}

.kpiGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(185px, 100%), 1fr));
	gap: 10px;
}

.kpiCard {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 12px 14px;
	min-width: 0;
}

.kpiTop {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 6px;
}

.kpiLabel {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 0.78em;
	opacity: 0.7;
	white-space: nowrap;
}

.kpiValue {
	font-size: 1.32em;
	font-weight: 700;
	line-height: 1.2;
	font-variant-numeric: tabular-nums;
}

.kpiSub {
	font-size: 0.72em;
	opacity: 0.58;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.delta {
	font-size: 0.72em;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}

.deltaPos {
	color: var(--MI_THEME-success);
}

.deltaNeg {
	color: var(--MI_THEME-error);
}

.statusPill,
.modelRate {
	display: inline-flex;
	align-items: center;
	padding: 1px 7px;
	border-radius: 999px;
	font-size: 0.72em;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	flex-shrink: 0;
}

.pillOk {
	background: color-mix(in srgb, var(--MI_THEME-success) 16%, transparent);
	color: var(--MI_THEME-success);
}

.pillWarn {
	background: color-mix(in srgb, var(--MI_THEME-warn) 18%, transparent);
	color: var(--MI_THEME-warn);
}

.pillErr {
	background: color-mix(in srgb, var(--MI_THEME-error) 16%, transparent);
	color: var(--MI_THEME-error);
}

.pillNeutral {
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	color: var(--MI_THEME-fg);
}

.middleGrid {
	display: grid;
	grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
	gap: 12px;
	align-items: stretch;
}

.chartPanel,
.modelsPanel {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 14px;
	min-width: 0;
}

.panelHead {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.panelTitle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.9em;
	font-weight: 600;
}

.panelLink {
	font-size: 0.78em;
}

.metricTabs {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	padding: 2px;
	border-radius: 7px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
}

.metricBtn {
	padding: 3px 8px;
	font-size: 0.74em;
	border-radius: 5px;
	opacity: 0.72;

	&:hover {
		opacity: 1;
	}
}

.metricBtnActive {
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-accent);
	font-weight: 600;
	opacity: 1;
}

.chartWrap {
	position: relative;
	flex: 1;
	min-height: 180px;
}

.miniLoading {
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 24px 0;
}

.emptySmall {
	padding: 24px 0;
	text-align: center;
	font-size: 0.85em;
	opacity: 0.6;
}

.modelList {
	display: flex;
	flex-direction: column;
}

.modelRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 7px 0;
	border-bottom: 0.5px solid var(--MI_THEME-divider);

	&:last-child {
		border-bottom: none;
	}
}

.modelInfo {
	min-width: 0;
	flex: 1;
}

.modelNameLine {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.modelName {
	font-size: 0.86em;
	font-weight: 600;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.catBadge {
	font-size: 0.66em;
	padding: 1px 5px;
	border-radius: 4px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	opacity: 0.78;
	flex-shrink: 0;
}

.modelMeta {
	font-size: 0.74em;
	opacity: 0.6;
	margin-top: 2px;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.checkinBar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 14px 22px;
	padding: 10px 14px;
	font-size: 0.84em;
}

.checkinItem {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-variant-numeric: tabular-nums;
}

.checkinLabel {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	opacity: 0.68;
}

.checkinVal {
	font-weight: 700;
}

.checkinLink {
	margin-left: auto;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.9em;
}

@media (max-width: 900px) {
	.middleGrid {
		grid-template-columns: minmax(0, 1fr);
	}

	.checkinLink {
		margin-left: 0;
	}
}
</style>
