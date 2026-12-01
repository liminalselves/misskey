<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="['_gaps_m', $style.page]">
	<MkLoading v-if="loading"/>
	<template v-else>
		<!-- 概览：余额 / 官方模型数 / 自定义模型配额 -->
		<div :class="$style.overview">
			<button v-panel type="button" class="_button" :class="[$style.overviewItem, $style.overviewLink]" @click="goMyStats">
				<span :class="$style.overviewLabel"><i class="ti ti-coin"></i>{{ i18n.ts._agents.myStatsCreditBalance }}</span>
				<span :class="$style.overviewValue"><MkNumber v-if="creditBalance != null" :value="creditBalance" :tween="false"/><template v-else>-</template></span>
				<i class="ti ti-chevron-right" :class="$style.overviewArrow"></i>
			</button>
			<div v-panel :class="$style.overviewItem">
				<span :class="$style.overviewLabel"><i class="ti ti-cpu"></i>{{ i18n.ts._agents.modelsTabOfficial }}</span>
				<span :class="$style.overviewValue">{{ officialModels.length }}</span>
			</div>
			<div v-if="byokEnabled" v-panel :class="$style.overviewItem">
				<span :class="$style.overviewLabel"><i class="ti ti-key"></i>{{ i18n.ts._agents.modelsTabCustom }}</span>
				<span :class="$style.overviewValue">{{ userModels.length }}/{{ byokMaxUserModels }}</span>
				<button type="button" class="_button" :class="$style.overviewInfo" :aria-label="i18n.ts._agents.byokCustomHint" @click="openByokHint">
					<i class="ti ti-info-circle"></i>
				</button>
			</div>
		</div>

		<!-- 对话模型 -->
		<section :class="$style.section">
			<header :class="$style.sectionHead">
				<i class="ti ti-messages" :class="$style.sectionIcon" aria-hidden="true"></i>
				<h3 :class="$style.sectionTitle">对话模型</h3>
				<span :class="$style.sectionCount">{{ allModels.length }}</span>
				<span :class="$style.sectionSpacer"></span>
				<button type="button" class="_button" :class="$style.reportBtn" aria-label="上报异常" @click="openReportDialog">
					<i class="ti ti-flag"></i><span :class="$style.reportText">上报异常</span>
				</button>
			</header>

			<MkInfo v-if="!byokEnabled">{{ i18n.ts._agents.byokDisabledHint }}</MkInfo>

			<div v-if="modelGroupTabs.length > 1 || byokEnabled" :class="$style.toolbar">
				<div v-if="modelGroupTabs.length > 1" :class="$style.groupTabs" role="tablist">
					<button
						v-for="t in modelGroupTabs"
						:key="t.key"
						type="button"
						role="tab"
						:aria-selected="modelGroupFilter === t.key"
						:class="[$style.groupTab, modelGroupFilter === t.key ? $style.groupTabActive : '']"
						@click="modelGroupFilter = t.key"
					>
						<span>{{ t.label }}</span>
						<span :class="$style.groupTabCount">{{ t.count }}</span>
					</button>
				</div>
				<MkButton v-if="byokEnabled" primary rounded small :disabled="userModels.length >= byokMaxUserModels" :class="$style.addBtn" @click="openCreateModel">
					<i class="ti ti-plus"></i> {{ i18n.ts._agents.byokAddModel }}
				</MkButton>
			</div>

			<MkInfo v-if="visibleModels.length === 0">{{ i18n.ts._agents.noDataAvailable }}</MkInfo>
			<div v-else :class="$style.cardGrid">
				<XModelCard
					v-for="m in visibleModels"
					:key="m.id"
					:name="m.name"
					:description="m.description"
					:subline="m.userModel != null ? `${m.userModel.apiModelName} · ${hostOf(m.userModel.baseUrl)}` : null"
					:badges="badgesOf(m)"
					:stats="chatStats(m)"
					:dimmed="m.userModel != null && !m.userModel.enabled"
					@statClick="(_s, ev) => openUsagePricingMenu(m, ev)"
				>
					<template v-if="m.userModel != null" #actions>
						<span :class="$style.toggleLabel">
							<MkSwitch
								:modelValue="m.userModel.enabled"
								:noBody="true"
								:title="i18n.ts._agents.byokToggle"
								@update:modelValue="toggleModelEnabled(m.userModel, $event)"
							/>
							<span>{{ m.userModel.enabled ? '已启用' : i18n.ts._agents.byokDisabled }}</span>
						</span>
						<button type="button" class="_button" :class="$style.iconBtn" :title="i18n.ts._agents.edit" :aria-label="i18n.ts._agents.edit" @click="openEditModel(m.userModel)">
							<i class="ti ti-pencil"></i>
						</button>
						<button type="button" class="_button" :class="[$style.iconBtn, $style.iconDanger]" :title="i18n.ts._agents.byokDelete" :aria-label="i18n.ts._agents.byokDelete" @click="deleteModel(m.userModel)">
							<i class="ti ti-trash"></i>
						</button>
					</template>
				</XModelCard>
			</div>

			<!-- 自定义模型为空时的引导（自定义模型均归入「其他」分组） -->
			<button
				v-if="byokEnabled && userModels.length === 0 && (modelGroupFilter === '__all__' || modelGroupFilter === '__none__')"
				type="button"
				class="_button"
				:class="$style.emptyState"
				@click="openCreateModel"
			>
				<i class="ti ti-plus" :class="$style.emptyIcon"></i>
				<span>{{ i18n.ts._agents.byokNoModels }}</span>
				<span :class="$style.emptyHint">{{ i18n.ts._agents.byokCustomHint }}</span>
			</button>
		</section>

		<!-- 绘图模型 -->
		<section :class="$style.section">
			<header :class="$style.sectionHead">
				<i class="ti ti-photo" :class="$style.sectionIcon" aria-hidden="true"></i>
				<h3 :class="$style.sectionTitle">绘图模型</h3>
				<span :class="$style.sectionCount">{{ imageModels.length }}</span>
				<span :class="$style.sectionSpacer"></span>
				<button type="button" class="_button" :class="$style.reportBtn" aria-label="上报异常" @click="openReportDialog">
					<i class="ti ti-flag"></i><span :class="$style.reportText">上报异常</span>
				</button>
			</header>
			<MkInfo v-if="imageModels.length === 0">管理员尚未配置可用的绘图模型。</MkInfo>
			<div v-else :class="$style.cardGrid">
				<XModelCard
					v-for="m in imageModels"
					:key="m.id"
					:name="m.name"
					:description="m.description"
					:badges="m.supportsReferenceImage ? [{ text: i18n.ts._agents.imageModelReferenceImage, tone: 'accent' }] : []"
					:stats="imageStats(m)"
				/>
			</div>
		</section>

		<!-- 识图模型：用户在会话「模型」页签内为会话选用，此处仅作总览 -->
		<section v-if="visionModels.length > 0" :class="$style.section">
			<header :class="$style.sectionHead">
				<i class="ti ti-eye" :class="$style.sectionIcon" aria-hidden="true"></i>
				<h3 :class="$style.sectionTitle">识图模型</h3>
				<span :class="$style.sectionCount">{{ visionModels.length }}</span>
			</header>
			<div :class="$style.cardGrid">
				<XModelCard
					v-for="m in visionModels"
					:key="m.id"
					:name="m.name"
					:description="m.description ?? null"
					:stats="visionStats(m)"
				/>
			</div>
		</section>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkButton from '@/components/MkButton.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkNumber from '@/components/MkNumber.vue';
import XModelCard from './model-card.vue';
import MkByokModelDialog from './byok-model-dialog.vue';
import MkByokProviderDialog from './byok-provider-dialog.vue';
import MkModelReportDialog from './model-report-dialog.vue';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { useRouter } from '@/router.js';
import type { MenuItem } from '@/types/menu.js';
import type { AgentsByokModelsListResponse } from 'misskey-js/entities.js';
import type { ModelCardBadge, ModelCardStat } from './model-card.vue';

const router = useRouter();

type OfficialModelLite = {
	id: string;
	name: string;
	description: string | null;
	maxContextTokens: number;
	maxOutputTokensPerCall: number;
	costPerCall: number;
	billingMode?: 'per_call' | 'usage';
	pricePerMillionInputCacheHitTokens?: number;
	pricePerMillionInputCacheMissTokens?: number;
	pricePerMillionOutputTokens?: number;
	peakPriceMultiplier?: number | null;
	/** 所属分组名（来自 MetaLite agentModels.group）；null/无 表示未分组（归入「其他」） */
	group?: string | null;
};

type UserModel = AgentsByokModelsListResponse[number];

type ByokProvider = {
	id: string;
	name: string;
	description?: string | null;
	baseUrl: string;
	apiModelName?: string | null;
	maxContextTokens?: number | null;
	maxOutputTokensPerCall?: number | null;
};

type SuccessRateRow = { total: number; success: number; failed: number; aborted: number };

/** 绘图模型（生图）：来自 agents/images/models/list，本页只用到展示字段，口径与生图 tab 一致 */
type AgentImageModel = {
	id: string;
	name: string;
	description: string | null;
	supportsReferenceImage: boolean;
	costPerCall: number;
	freeQuotaUsed?: number;
	freeQuotaTotal?: number;
};

/** 识图模型：来自 agents/vision-models/list，仅展示用 */
type AgentVisionModel = {
	id: string;
	name: string;
	description?: string | null;
	costPerCall: number;
};

/** 列表卡片统一视图模型：官方模型与 BYOK 自定义模型合并展示 */
type ModelRow = {
	id: string;
	name: string;
	description: string | null;
	maxContextTokens: number;
	maxOutputTokensPerCall: number;
	costPerCall: number;
	billingMode?: 'per_call' | 'usage';
	pricePerMillionInputCacheHitTokens?: number;
	pricePerMillionInputCacheMissTokens?: number;
	pricePerMillionOutputTokens?: number;
	peakPriceMultiplier?: number | null;
	group?: string | null;
	isUserModel: boolean;
	/** BYOK 自定义模型的原始记录（管理操作用）；官方模型为 null */
	userModel: UserModel | null;
};

const loading = ref(true);
const officialModels = ref<OfficialModelLite[]>([]);
const userModels = ref<UserModel[]>([]);
const imageModels = ref<AgentImageModel[]>([]);
const visionModels = ref<AgentVisionModel[]>([]);
const successRates = ref<Record<string, SuccessRateRow>>({});
const creditBalance = ref<number | null>(null);
// 等待提供商弹窗关闭后再打开表单弹窗时暂存的选择；undefined 表示未选择
let pendingProvider: ByokProvider | null | undefined = undefined;
const freeQuota = ref<Record<string, { used: number; total: number }>>({});

const byokEnabled = computed(() => (instance as Record<string, unknown>).agentByokEnabled === true);
const byokMaxUserModels = computed(() => {
	const v = (instance as Record<string, unknown>).agentByokMaxUserModels;
	return typeof v === 'number' && v > 0 ? v : 20;
});
const providers = computed<ByokProvider[]>(() => {
	const raw = (instance as Record<string, unknown>).agentByokProviders;
	if (!raw || !Array.isArray(raw)) return [];
	return raw as ByokProvider[];
});

/** 官方 + 自定义合并后的模型列表（与聊天界面模型 tab 口径一致：官方在前，自定义在后） */
const allModels = computed<ModelRow[]>(() => {
	const official: ModelRow[] = officialModels.value.map(m => ({ ...m, isUserModel: false, userModel: null }));
	const custom: ModelRow[] = userModels.value.map(m => ({
		id: m.id,
		name: m.name,
		description: null,
		maxContextTokens: m.maxContextTokens,
		maxOutputTokensPerCall: m.maxOutputTokensPerCall,
		costPerCall: 0,
		billingMode: 'per_call',
		group: null,
		isUserModel: true,
		userModel: m,
	}));
	return [...official, ...custom];
});

/** 分组筛选：'__all__' 全部、'__none__' 其他（无分组）、其余为分组名 */
const modelGroupFilter = ref<string>('__all__');

type ModelGroupTab = { key: string; label: string; count: number };

/** 分组导航：全部 / 各分组（按站点分组顺序，仅显示有模型者）/ 其他 */
const modelGroupTabs = computed<ModelGroupTab[]>(() => {
	const models = allModels.value;
	const tabs: ModelGroupTab[] = [{ key: '__all__', label: i18n.ts._agents.modelGroupAll, count: models.length }];
	const rawGroups = (instance as Record<string, unknown>).agentLlmModelGroups;
	const groupOrder = Array.isArray(rawGroups) ? rawGroups.filter((g): g is string => typeof g === 'string') : [];
	for (const g of groupOrder) {
		const count = models.filter(m => m.group === g).length;
		if (count > 0) tabs.push({ key: g, label: g, count });
	}
	const ungrouped = models.filter(m => !m.group);
	if (ungrouped.length > 0) {
		tabs.push({ key: '__none__', label: i18n.ts._agents.modelGroupOther, count: ungrouped.length });
	}
	return tabs;
});

/** 按当前分组筛选后的模型列表 */
const visibleModels = computed(() => {
	const models = allModels.value;
	if (modelGroupFilter.value === '__all__') return models;
	if (modelGroupFilter.value === '__none__') return models.filter(m => !m.group);
	return models.filter(m => m.group === modelGroupFilter.value);
});

/** 模型列表行内展示用（无单位后缀，缩短数字） */
function formatTokenCountCompact(value: unknown): string {
	const n = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(n)) {
		return '—';
	}
	const t = Math.max(0, Math.trunc(n));
	if (t >= 1_000_000) {
		const m = t / 1_000_000;
		const s = m >= 10 ? String(Math.round(m)) : String(Math.round(m * 10) / 10).replace(/\.0$/, '');
		return `${s}M`;
	}
	if (t >= 1000) {
		const k = t / 1000;
		const rounded = k >= 100 ? Math.round(k) : Math.round(k * 10) / 10;
		const s = String(rounded).replace(/\.0$/, '');
		return `${s}k`;
	}
	return String(t);
}

function formatModelCostPerCall(value: unknown): string {
	const n = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(n) || n < 0) {
		return '—';
	}
	if (n === 0) {
		return i18n.ts._agents.modelCostPerCallValueFree;
	}
	return n.toLocaleString();
}

function hostOf(baseUrl: string): string {
	try {
		return new URL(baseUrl).host;
	} catch {
		return baseUrl;
	}
}

function providerNameOf(m: UserModel): string | null {
	if (!m.providerId) return null;
	return providers.value.find(p => p.id === m.providerId)?.name ?? null;
}

function providerNameOfRow(m: ModelRow): string | null {
	return m.userModel != null ? providerNameOf(m.userModel) : null;
}

function getSuccessRatePercentage(success: number, total: number): string {
	if (total === 0) return '—';
	const percentage = (success / total) * 100;
	return Math.round(percentage).toFixed(0);
}

function getSuccessRateClass(success: number, total: number): string {
	if (total === 0) return '';
	const percentage = (success / total) * 100;
	if (percentage >= 90) return 'successRateHigh';
	if (percentage >= 70) return 'successRateMedium';
	return 'successRateLow';
}

function badgesOf(m: ModelRow): ModelCardBadge[] {
	const list: ModelCardBadge[] = [];
	if (m.isUserModel) list.push({ text: i18n.ts._agents.byokCustomBadge, tone: 'accent' });
	const provider = providerNameOfRow(m);
	if (provider) list.push({ text: provider });
	if (m.userModel != null && !m.userModel.enabled) list.push({ text: i18n.ts._agents.byokDisabled, tone: 'warn' });
	return list;
}

function successRateStat(modelId: string): ModelCardStat {
	const r = successRates.value[modelId];
	const base = { key: 'success', icon: 'ti ti-chart-line', label: i18n.ts._agents.modelRowLabelSuccess1h, title: i18n.ts._agents.successRate1h };
	if (!r || r.total <= 0) return { ...base, value: '—', tone: 'muted' };
	const cls = getSuccessRateClass(r.success, r.total);
	return {
		...base,
		value: `${getSuccessRatePercentage(r.success, r.total)}%`,
		sub: `${r.success}/${r.total}`,
		tone: cls === 'successRateHigh' ? 'high' : cls === 'successRateMedium' ? 'medium' : 'low',
	};
}

function costStat(costPerCall: unknown): ModelCardStat {
	const n = typeof costPerCall === 'number' ? costPerCall : Number(costPerCall);
	return {
		key: 'cost',
		icon: 'ti ti-coin',
		label: i18n.ts._agents.modelRowLabelCost,
		title: i18n.ts._agents.modelCostPerCall,
		value: formatModelCostPerCall(costPerCall),
		tone: Number.isFinite(n) && n === 0 ? 'free' : undefined,
	};
}

function freeQuotaStat(used: number, total: number): ModelCardStat {
	return {
		key: 'quota',
		icon: 'ti ti-gift',
		label: i18n.ts._agents.modelChipFreeQuota,
		value: `${used}/${total}`,
		sub: i18n.ts._agents.byokFreeQuotaUsed,
	};
}

function chatStats(m: ModelRow): ModelCardStat[] {
	const list: ModelCardStat[] = [
		{ key: 'context', icon: 'ti ti-stack-2', label: i18n.ts._agents.modelRowLabelContext, title: i18n.ts._agents.maxContextTokens, value: formatTokenCountCompact(m.maxContextTokens) },
		{ key: 'output', icon: 'ti ti-message-2', label: i18n.ts._agents.modelRowLabelOutput, title: i18n.ts._agents.maxOutputTokens, value: formatTokenCountCompact(m.maxOutputTokensPerCall) },
	];
	if (m.billingMode === 'usage') {
		list.push({ key: 'cost', icon: 'ti ti-coin', label: i18n.ts._agents.modelRowLabelCost, title: i18n.ts._agents.billingUsageDetailTooltip, value: i18n.ts._agents.billingUsageLabel, tone: 'accent', interactive: true });
	} else {
		list.push(costStat(m.costPerCall));
	}
	list.push(successRateStat(m.id));
	const q = freeQuota.value[m.id];
	if (q && q.total > 0) list.push(freeQuotaStat(q.used, q.total));
	return list;
}

function imageStats(m: AgentImageModel): ModelCardStat[] {
	const list: ModelCardStat[] = [costStat(m.costPerCall), successRateStat(m.id)];
	if ((m.freeQuotaTotal ?? 0) > 0) list.push(freeQuotaStat(m.freeQuotaUsed ?? 0, m.freeQuotaTotal ?? 0));
	return list;
}

function visionStats(m: AgentVisionModel): ModelCardStat[] {
	return [costStat(m.costPerCall), successRateStat(m.id)];
}

/** 高峰时段判定（仅展示提示用，与后端结算口径一致：北京时间 9:00～12:00、14:00～18:00） */
function isBeijingPeakTimeNow(): boolean {
	const h = (new Date().getUTCHours() + 8) % 24;
	return (h >= 9 && h < 12) || (h >= 14 && h < 18);
}

/** 按量计费明细弹窗：三档单价 + 峰谷与当前状态 + 兜底（均为展示项） */
function openUsagePricingMenu(m: ModelRow, ev: MouseEvent | KeyboardEvent) {
	if (m.billingMode !== 'usage') return;
	const price = (v: number | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? v : 0).toLocaleString();
	const peak = typeof m.peakPriceMultiplier === 'number' && m.peakPriceMultiplier > 1 ? m.peakPriceMultiplier : null;
	const inPeak = peak != null && isBeijingPeakTimeNow();
	const noop = () => {};
	const t = i18n.ts._agents;
	const items: MenuItem[] = [
		{ type: 'label', text: t.billingUsageDetailTitle },
		{ type: 'button', text: `${t.billingInputCacheHit} ${price(m.pricePerMillionInputCacheHitTokens)}`, action: noop },
		{ type: 'button', text: `${t.billingInputCacheMiss} ${price(m.pricePerMillionInputCacheMissTokens)}`, action: noop },
		{ type: 'button', text: `${t.billingOutput} ${price(m.pricePerMillionOutputTokens)}`, action: noop },
	];
	if (peak != null) {
		items.push(
			{ type: 'divider' },
			{
				type: 'button',
				icon: inPeak ? 'ti ti-sun' : 'ti ti-moon',
				text: i18n.tsx._agents.billingPeakShort({ mult: peak, state: inPeak ? t.billingPeakState : t.billingOffPeakState }),
				caption: t.billingPeakCaption,
				action: noop,
			},
		);
	}
	if (typeof m.costPerCall === 'number' && m.costPerCall > 0) {
		items.push({ type: 'button', icon: 'ti ti-shield', text: `${t.billingFallbackPerCall} ${m.costPerCall.toLocaleString()}`, caption: t.billingFallbackCaption, action: noop });
	}
	os.popupMenu(items, ev.currentTarget ?? ev.target);
}

function goMyStats() {
	router.push('/agents', { query: { view: 'my-stats' } });
}

/** 上报模型异常：对话框内可选对话 + 绘图全部模型 */
function openReportDialog() {
	const { dispose } = os.popup(MkModelReportDialog, {
		chatModels: allModels.value.map(m => ({ id: m.id, name: m.name })),
		imageModels: imageModels.value.map(m => ({ id: m.id, name: m.name })),
	}, {
		closed: () => { dispose(); },
	});
}

function openByokHint() {
	os.alert({ type: 'info', text: i18n.ts._agents.byokCustomHint });
}

async function loadAll() {
	loading.value = true;
	try {
		const raw = (instance as Record<string, unknown>).agentModels;
		officialModels.value = Array.isArray(raw) ? raw as OfficialModelLite[] : [];
		if (byokEnabled.value) {
			userModels.value = await misskeyApi('agents/byok/models/list', {});
		} else {
			userModels.value = [];
		}
		const [imageRows, visionRes, rateRes, quotaRes] = await Promise.all([
			misskeyApi('agents/images/models/list' as Parameters<typeof misskeyApi>[0], {} as any).catch(() => [] as AgentImageModel[]) as Promise<AgentImageModel[]>,
			misskeyApi('agents/vision-models/list' as Parameters<typeof misskeyApi>[0], {} as any).catch(() => ({ models: [] as AgentVisionModel[] })) as Promise<{ models: AgentVisionModel[] }>,
			misskeyApi('agents/models/success-rates', { windowMs: 60 * 60 * 1000 }).catch(() => ({ rates: [] as { modelId: string; total: number; success: number; failed: number; aborted: number }[] })),
			misskeyApi('agents/models/free-quota', {}).catch(() => [] as { modelId: string; freeQuotaUsed: number; freeQuotaTotal: number }[]),
		]);
		imageModels.value = Array.isArray(imageRows) ? imageRows : [];
		visionModels.value = Array.isArray(visionRes.models) ? visionRes.models : [];
		const ratesMap: Record<string, SuccessRateRow> = {};
		for (const r of rateRes.rates) ratesMap[r.modelId] = { total: r.total, success: r.success, failed: r.failed, aborted: r.aborted };
		successRates.value = ratesMap;
		const quotaMap: Record<string, { used: number; total: number }> = {};
		for (const q of quotaRes) quotaMap[q.modelId] = { used: q.freeQuotaUsed, total: q.freeQuotaTotal };
		freeQuota.value = quotaMap;
		void loadCreditBalance();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		loading.value = false;
	}
}

async function loadCreditBalance() {
	try {
		const r = await misskeyApi('agents/credit-balance' as any, {}) as { creditBalance: number };
		creditBalance.value = r.creditBalance;
	} catch {
		creditBalance.value = null;
	}
}

function openCreateModel() {
	if (providers.value.length === 0) {
		openModelDialog(null);
		return;
	}
	const { dispose } = os.popup(MkByokProviderDialog, {
		providers: providers.value,
	}, {
		// 先记录选择，等提供商弹窗完全关闭后再打开表单弹窗，避免两个弹窗重叠
		selected: (provider: ByokProvider | null) => {
			pendingProvider = provider;
		},
		closed: () => {
			dispose();
			const p = pendingProvider;
			pendingProvider = undefined;
			if (p !== undefined) {
				openModelDialog(p);
			}
		},
	});
}

function openModelDialog(provider: ByokProvider | null) {
	const { dispose } = os.popup(MkByokModelDialog, {
		provider,
		model: null,
		existingNames: [
			...officialModels.value.map(m => m.name),
			...userModels.value.map(m => m.name),
		],
	}, {
		closed: () => { dispose(); loadAll(); },
	});
}

function openEditModel(m: UserModel) {
	const { dispose } = os.popup(MkByokModelDialog, {
		provider: null,
		model: m,
		existingNames: [
			...officialModels.value.map(x => x.name),
			...userModels.value.filter(x => x.id !== m.id).map(x => x.name),
		],
	}, {
		closed: () => { dispose(); loadAll(); },
	});
}

async function toggleModelEnabled(m: UserModel, enabled: boolean) {
	try {
		await misskeyApi('agents/byok/models/update', { modelId: m.id, enabled });
		m.enabled = enabled;
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
		loadAll();
	}
}

async function deleteModel(m: UserModel) {
	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.ts._agents.byokDeleteConfirm,
	});
	if (canceled) return;
	try {
		await misskeyApi('agents/byok/models/delete', { modelId: m.id });
		loadAll();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

onMounted(loadAll);
</script>

<style lang="scss" module>
.page {
	--MI_SPACER-w: 100%;
	--gap: 12px;
}

/* 概览：自适应列数，窄屏两列 */
.overview {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
	gap: 10px;
}

.overviewItem {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 4px;
	min-width: 0;
	padding: 12px 14px;
	border-radius: var(--MI-radius);
	border: solid 1px var(--MI_THEME-divider);
	color: inherit;
	text-align: start;
}

.overviewLink {
	transition: border-color 0.15s ease;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
	}
}

.overviewLabel {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 0.8em;
	opacity: 0.7;
	white-space: nowrap;
}

.overviewValue {
	font-size: 1.3em;
	font-weight: 700;
	line-height: 1.2;
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
}

.overviewArrow {
	position: absolute;
	top: 12px;
	right: 12px;
	font-size: 0.9em;
	opacity: 0.45;
}

.overviewInfo {
	position: absolute;
	top: 4px;
	right: 4px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 36px;
	height: 36px;
	opacity: 0.55;

	&:hover {
		opacity: 1;
	}
}

.section {
	display: flex;
	flex-direction: column;
	gap: var(--gap);
	min-width: 0;
}

.sectionHead {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.sectionIcon {
	color: var(--MI_THEME-accent);
}

.sectionTitle {
	margin: 0;
	font-size: 1.05em;
	font-weight: 700;
	white-space: nowrap;
}

.sectionCount {
	padding: 1px 9px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 700;
	background: color-mix(in srgb, var(--MI_THEME-accent) 12%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
}

.sectionSpacer {
	flex: 1;
}

.reportBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 5px;
	min-width: 36px;
	min-height: 36px;
	padding: 0 12px;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	font-size: 0.85em;
	white-space: nowrap;
	opacity: 0.85;

	&:hover {
		opacity: 1;
		border-color: var(--MI_THEME-accent);
		color: var(--MI_THEME-accent);
	}
}

/* 分组筛选：单行横向滚动，不换行 */
.toolbar {
	display: flex;
	align-items: center;
	gap: 8px 12px;
	min-width: 0;
}

.groupTabs {
	display: flex;
	flex: 1;
	gap: 6px;
	min-width: 0;
	overflow-x: auto;
	scrollbar-width: none;
	-webkit-overflow-scrolling: touch;

	&::-webkit-scrollbar {
		display: none;
	}
}

.groupTab {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: 6px;
	min-height: 36px;
	padding: 0 14px;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
	white-space: nowrap;
	cursor: pointer;
	transition: border-color 0.15s, background 0.15s;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
	}
}

.groupTabActive {
	border-color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.groupTabCount {
	font-size: 0.82em;
	opacity: 0.7;
}

.addBtn {
	flex-shrink: 0;
}

/* 卡片网格：宽屏多列，窄屏单列 */
.cardGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
	gap: var(--gap);
	min-width: 0;
}

.toggleLabel {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	margin-right: auto;
	font-size: 0.85em;
	opacity: 0.85;
}

.iconBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 36px;
	height: 36px;
	border-radius: 8px;
	opacity: 0.75;

	&:hover {
		opacity: 1;
		background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	}
}

.iconDanger {
	color: var(--MI_THEME-error);
}

.emptyState {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 8px;
	width: 100%;
	padding: 28px 16px;
	border: dashed 1px var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.9em;
	transition: border-color 0.15s ease, color 0.15s ease;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
		color: var(--MI_THEME-accent);
	}
}

.emptyIcon {
	font-size: 1.4em;
}

.emptyHint {
	max-width: 32em;
	font-size: 0.82em;
	line-height: 1.5;
	opacity: 0.7;
	text-align: center;
}

@media (max-width: 500px) {
	.overviewLink {
		grid-column: 1 / -1;
	}

	.toolbar {
		flex-direction: column;
		align-items: stretch;
	}

	.addBtn {
		width: 100%;
	}

	.reportText {
		display: none;
	}

	.reportBtn {
		padding: 0;
	}
}
</style>
