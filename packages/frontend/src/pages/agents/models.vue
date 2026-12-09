<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="['_gaps', $style.page]">
	<MkLoading v-if="loading && !hasLoadedOnce"/>
	<MkResult v-else-if="loadError != null && !hasLoadedOnce" type="error" :text="loadError">
		<MkButton primary rounded @click="loadAll()">重试</MkButton>
	</MkResult>
	<template v-else>
		<!-- 工具栏一行：模型种类切换、搜索、时间窗口、排序；吸顶便于长列表里随时改条件（对齐会话页模型 tab） -->
		<div :class="$style.toolbar">
			<div v-if="kindOptions.length > 1" :class="$style.kindSeg" role="tablist" aria-label="模型种类">
				<button
					v-for="k in kindOptions"
					:key="k.key"
					type="button"
					role="tab"
					class="_button"
					:aria-selected="activeKind === k.key"
					:class="[$style.kindSegItem, activeKind === k.key ? $style.kindSegItemActive : '']"
					@click="modelKind = k.key"
				>
					{{ k.label }}
				</button>
			</div>
			<MkInput v-model="modelSearch" type="search" placeholder="搜索模型" :class="$style.searchInput">
				<template #prefix><i class="ti ti-search"></i></template>
			</MkInput>
			<div :class="$style.windowSeg" role="tablist" aria-label="统计时间窗口">
				<button
					v-for="w in usageWindowOptions"
					:key="w.value"
					type="button"
					role="tab"
					class="_button"
					:aria-selected="usageWindow === w.value"
					:title="w.label"
					:class="[$style.windowSegItem, usageWindow === w.value ? $style.windowSegItemActive : '']"
					@click="setUsageWindow(w.value)"
				>
					{{ w.shortLabel }}
				</button>
			</div>
			<button
				type="button"
				class="_button"
				:class="[$style.sortBtn, effectiveSortKey !== 'default' ? $style.sortBtnActive : '']"
				:title="`排序：${currentSortLabel}`"
				@click="openSortMenu"
			>
				<i class="ti ti-arrows-sort"></i><span :class="$style.sortBtnLabel">{{ currentSortLabel }}</span>
			</button>
		</div>

		<!-- 使用量/属性筛选胶囊 -->
		<div :class="$style.filterChips" role="tablist" aria-label="模型筛选">
			<button
				v-for="f in filterChipOptions"
				:key="f.key"
				type="button"
				role="tab"
				class="_button"
				:aria-selected="effectiveFilter === f.key"
				:class="[$style.filterChip, effectiveFilter === f.key ? $style.filterChipActive : '']"
				@click="modelFilter = f.key"
			>
				{{ f.label }}
			</button>
			<button v-if="filtersActive" type="button" class="_textButton" :class="$style.resetBtn" @click="resetFilters">清除筛选</button>
		</div>

		<!-- 辅助信息一行：余额、自定义模型配额为灰色小字，上报入口靠右 -->
		<div :class="$style.metaLine">
			<button type="button" class="_button" :class="$style.metaLink" :title="i18n.ts._agents.myStats" @click="goMyStats">
				余额 <template v-if="creditBalance != null"><MkNumber :value="creditBalance" :tween="false"/></template><template v-else>-</template>
				<i class="ti ti-chevron-right"></i>
			</button>
			<template v-if="activeKind === 'chat' && byokEnabled">
				<span>自定义模型 {{ userModels.length }}/{{ byokMaxUserModels }}</span>
				<button
					type="button"
					class="_button"
					:class="$style.metaLink"
					:disabled="userModels.length >= byokMaxUserModels"
					:title="i18n.ts._agents.byokCustomHint"
					@click="openCreateModel"
				>
					<i class="ti ti-plus"></i> 添加
				</button>
			</template>
			<button type="button" class="_button" :class="[$style.metaLink, $style.reportBtn]" @click="openReportDialog">
				<i class="ti ti-flag"></i> 上报异常
			</button>
		</div>

		<!-- 分组只在对话视图且确有两个以上分组时显示，「全部 / 其他」两项相同时不出现 -->
		<div v-if="activeKind === 'chat' && modelGroupTabs.length > 2" :class="$style.groupTabs" role="tablist">
			<button
				v-for="t in modelGroupTabs"
				:key="t.key"
				type="button"
				role="tab"
				:aria-selected="modelGroupFilter === t.key"
				:class="[$style.groupTab, modelGroupFilter === t.key ? $style.groupTabActive : '']"
				@click="modelGroupFilter = t.key"
			>
				<span :class="$style.groupTabLabel">{{ t.label }}</span>
				<span :class="$style.groupTabCount">{{ t.count }}</span>
			</button>
		</div>

		<MkInfo v-if="kindTotal === 0">{{ activeKind === 'image' ? '管理员还没有配置可用的绘图模型。' : i18n.ts._agents.noDataAvailable }}</MkInfo>
		<MkInfo v-else-if="visibleRows.length === 0 && !showByokEmpty">
			没有符合条件的模型<template v-if="filtersActive">，<button type="button" class="_textButton" @click="resetFilters">清除筛选</button></template>
		</MkInfo>

		<div v-if="visibleRows.length > 0" :class="$style.cardList">
			<div
				v-for="m in visibleRows"
				:key="m.id"
				v-panel
				:class="[$style.card, m.userModel != null && !m.userModel.enabled ? $style.cardDisabled : '']"
			>
				<div :class="$style.cardHead">
					<div :class="$style.cardTitleWrap">
						<div :class="$style.cardTitle">
							{{ m.name }}
							<span v-if="m.isUserModel" :class="$style.badge">{{ i18n.ts._agents.byokCustomBadge }}</span>
							<span v-if="m.providerName" :class="[$style.badge, $style.badgeMuted]">{{ m.providerName }}</span>
							<span v-if="m.userModel != null && !m.userModel.enabled" :class="[$style.badge, $style.badgeWarn]">{{ i18n.ts._agents.byokDisabled }}</span>
						</div>
						<p v-if="m.description" :class="$style.desc">{{ m.description }}</p>
						<div v-else-if="m.userModel != null" :class="$style.monoSub">{{ m.userModel.apiModelName }} · {{ hostOf(m.userModel.baseUrl) }}</div>
						<div :class="$style.chips" role="list">
							<span v-if="m.maxContextTokens != null" :class="$style.chip" :title="i18n.ts._agents.maxContextTokens" role="listitem">
								<i class="ti ti-stack-2" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">{{ i18n.ts._agents.modelRowLabelContext }}</span>
								<span :class="$style.chipVal">{{ formatTokenCountCompact(m.maxContextTokens) }}</span>
							</span>
							<span v-if="m.maxOutputTokensPerCall != null" :class="$style.chip" :title="i18n.ts._agents.maxOutputTokens" role="listitem">
								<i class="ti ti-message-2" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">{{ i18n.ts._agents.modelRowLabelOutput }}</span>
								<span :class="$style.chipVal">{{ formatTokenCountCompact(m.maxOutputTokensPerCall) }}</span>
							</span>
							<span
								v-if="m.billingMode === 'usage'"
								:class="[$style.chip, $style.chipInteractive]"
								:title="i18n.ts._agents.billingUsageDetailTooltip"
								role="listitem"
								tabindex="0"
								@click.stop="openUsagePricingMenu(m, $event)"
								@keydown.enter.stop="openUsagePricingMenu(m, $event)"
							>
								<i class="ti ti-coin" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">{{ i18n.ts._agents.modelRowLabelCost }}</span>
								<span :class="[$style.chipVal, $style.chipValHighlight]">{{ i18n.ts._agents.billingUsageLabel }}</span>
								<i class="ti ti-chevron-down" :class="$style.chipIcon" aria-hidden="true"></i>
							</span>
							<span v-else-if="!m.isUserModel" :class="$style.chip" :title="i18n.ts._agents.modelCostPerCall" role="listitem">
								<i class="ti ti-coin" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">{{ i18n.ts._agents.modelRowLabelCost }}</span>
								<span :class="[$style.chipVal, m.costPerCall === 0 ? $style.chipValHighlight : '']">{{ formatModelCostPerCall(m.costPerCall) }}</span>
							</span>
							<span :class="$style.chip" :title="i18n.ts._agents.successRate1h" role="listitem">
								<i class="ti ti-chart-line" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">{{ i18n.ts._agents.modelRowLabelSuccess1h }}</span>
								<span
									v-if="successRates[m.id] && successRates[m.id].total > 0"
									:class="[
										$style.chipVal,
										(successRates[m.id].success / successRates[m.id].total) >= 0.9
											? $style.successRateHigh
											: ((successRates[m.id].success / successRates[m.id].total) >= 0.7 ? $style.successRateMedium : $style.successRateLow),
									]"
								>
									{{ getSuccessRatePercentage(successRates[m.id].success, successRates[m.id].total) }}% ({{ successRates[m.id].success }}/{{ successRates[m.id].total }})
								</span>
								<span v-else :class="[$style.chipVal, $style.chipValMuted]">{{ i18n.ts._agents.noDataAvailable }}</span>
							</span>
							<span :class="$style.chip" :title="`${usageWindowLabel}全站调用次数`" role="listitem">
								<i class="ti ti-activity" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">{{ usageWindowShortLabel }} 调用</span>
								<span :class="[$style.chipVal, (siteUsage[m.id] ?? 0) === 0 ? $style.chipValMuted : '']">{{ formatUsageCountCompact(siteUsage[m.id] ?? 0) }}</span>
							</span>
							<span v-if="(myUsage[m.id] ?? 0) > 0" :class="$style.chip" :title="`${usageWindowLabel}我的调用次数`" role="listitem">
								<i class="ti ti-user-check" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">我用过</span>
								<span :class="[$style.chipVal, $style.chipValHighlight]">{{ formatUsageCountCompact(myUsage[m.id]) }} 次</span>
							</span>
							<span v-if="m.supportsReferenceImage" :class="$style.chip" role="listitem">
								<i class="ti ti-photo" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipVal">{{ i18n.ts._agents.imageModelReferenceImage }}</span>
							</span>
							<span v-if="m.freeQuota != null" :class="$style.chip" role="listitem">
								<i class="ti ti-gift" :class="$style.chipIcon" aria-hidden="true"></i>
								<span :class="$style.chipKicker">今日免费</span>
								<span :class="$style.chipVal">已用 {{ m.freeQuota.used }} / 共 {{ m.freeQuota.total }} 次</span>
							</span>
						</div>
					</div>
					<div v-if="m.userModel != null" :class="$style.cardActions">
						<MkSwitch
							:modelValue="m.userModel.enabled"
							:noBody="true"
							:title="i18n.ts._agents.byokToggle"
							@update:modelValue="toggleModelEnabled(m.userModel, $event)"
						/>
						<button type="button" class="_button" :class="$style.iconBtn" :title="i18n.ts._agents.edit" @click="openEditModel(m.userModel)">
							<i class="ti ti-pencil"></i>
						</button>
						<button type="button" class="_button" :class="[$style.iconBtn, $style.iconDanger]" :title="i18n.ts._agents.byokDelete" @click="deleteModel(m.userModel)">
							<i class="ti ti-trash"></i>
						</button>
					</div>
				</div>
			</div>
		</div>

		<!-- 只看自定义模型且一个都没有时的添加引导 -->
		<button
			v-if="showByokEmpty"
			type="button"
			class="_button"
			:class="$style.emptyState"
			@click="openCreateModel"
		>
			<i class="ti ti-plus" :class="$style.emptyIcon"></i>
			<span>{{ i18n.ts._agents.byokNoModels }}</span>
			<span :class="$style.emptyHint">{{ i18n.ts._agents.byokCustomHint }}</span>
		</button>
	</template>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkResult from '@/components/global/MkResult.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkNumber from '@/components/MkNumber.vue';
import MkByokModelDialog from './byok-model-dialog.vue';
import MkByokProviderDialog from './byok-provider-dialog.vue';
import MkModelReportDialog from './model-report-dialog.vue';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import { fetchInstance, instance } from '@/instance.js';
import { useStream } from '@/stream.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { useRouter } from '@/router.js';
import {
	filterModels,
	formatUsageCountCompact,
	matchesModelSearch,
	sortModels,
} from '@/utility/agent-model-sort.js';
import type { AgentModelFilterKey, AgentModelSortKey } from '@/utility/agent-model-sort.js';
import {
	AGENT_MODEL_USAGE_WINDOW_OPTIONS,
	fetchAgentModelUsageStats,
	normalizeAgentModelUsageWindow,
} from '@/utility/agent-model-usage.js';
import type { AgentModelUsageWindow } from '@/utility/agent-model-usage.js';
import type { MenuItem } from '@/types/menu.js';
import type { AgentsByokModelsListResponse } from 'misskey-js/entities.js';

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

/** 三类模型统一的卡片视图模型；对话专属字段在绘图/识图视图下为空 */
type CardRow = {
	id: string;
	name: string;
	description: string | null;
	costPerCall: number;
	billingMode?: 'per_call' | 'usage';
	pricePerMillionInputCacheHitTokens?: number;
	pricePerMillionInputCacheMissTokens?: number;
	pricePerMillionOutputTokens?: number;
	peakPriceMultiplier?: number | null;
	maxContextTokens?: number;
	maxOutputTokensPerCall?: number;
	group?: string | null;
	supportsReferenceImage?: boolean;
	/** 今日免费额度；没有额度为 null */
	freeQuota: { used: number; total: number } | null;
	/** 供属性筛选使用（绘图模型的免费额度随列表下发） */
	freeQuotaTotal?: number;
	isUserModel: boolean;
	/** BYOK 自定义模型的原始记录（管理操作用）；官方模型为 null */
	userModel: UserModel | null;
	providerName: string | null;
};

type ModelKind = 'chat' | 'image' | 'vision';

const loading = ref(false);
const hasLoadedOnce = ref(false);
const loadError = ref<string | null>(null);
const userModels = ref<UserModel[]>([]);
const imageModels = ref<AgentImageModel[]>([]);
const visionModels = ref<AgentVisionModel[]>([]);
const successRates = ref<Record<string, SuccessRateRow>>({});
const siteUsage = ref<Record<string, number>>({});
const myUsage = ref<Record<string, number>>({});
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
const officialModels = computed<OfficialModelLite[]>(() => {
	const raw = (instance as Record<string, unknown>).agentModels;
	return Array.isArray(raw) ? raw as OfficialModelLite[] : [];
});

function quotaOf(id: string): { used: number; total: number } | null {
	const q = freeQuota.value[id];
	return q != null && q.total > 0 ? q : null;
}

/** 官方 + 自定义合并后的对话模型（与聊天界面模型 tab 口径一致：官方在前，自定义在后） */
const chatRows = computed<CardRow[]>(() => {
	const official: CardRow[] = officialModels.value.map(m => ({
		...m,
		freeQuota: quotaOf(m.id),
		isUserModel: false,
		userModel: null,
		providerName: null,
	}));
	const custom: CardRow[] = userModels.value.map(m => ({
		id: m.id,
		name: m.name,
		description: null,
		maxContextTokens: m.maxContextTokens,
		maxOutputTokensPerCall: m.maxOutputTokensPerCall,
		costPerCall: 0,
		billingMode: 'per_call',
		group: null,
		freeQuota: null,
		isUserModel: true,
		userModel: m,
		providerName: providerNameOf(m),
	}));
	return [...official, ...custom];
});

const imageRows = computed<CardRow[]>(() => imageModels.value.map(m => ({
	id: m.id,
	name: m.name,
	description: m.description,
	costPerCall: m.costPerCall,
	supportsReferenceImage: m.supportsReferenceImage,
	freeQuota: (m.freeQuotaTotal ?? 0) > 0 ? { used: m.freeQuotaUsed ?? 0, total: m.freeQuotaTotal ?? 0 } : null,
	freeQuotaTotal: m.freeQuotaTotal,
	isUserModel: false,
	userModel: null,
	providerName: null,
})));

const visionRows = computed<CardRow[]>(() => visionModels.value.map(m => ({
	id: m.id,
	name: m.name,
	description: m.description ?? null,
	costPerCall: m.costPerCall,
	freeQuota: null,
	isUserModel: false,
	userModel: null,
	providerName: null,
})));

/** 模型种类切换：绘图/识图没有模型时不出现对应分段 */
const modelKind = ref<ModelKind>('chat');
const kindOptions = computed<ReadonlyArray<{ key: ModelKind; label: string }>>(() => {
	const items: Array<{ key: ModelKind; label: string }> = [{ key: 'chat', label: '对话' }];
	if (imageModels.value.length > 0) items.push({ key: 'image', label: '绘图' });
	if (visionModels.value.length > 0) items.push({ key: 'vision', label: '识图' });
	return items;
});
const activeKind = computed<ModelKind>(() => kindOptions.value.some(k => k.key === modelKind.value) ? modelKind.value : 'chat');

const kindRows = computed<CardRow[]>(() => {
	switch (activeKind.value) {
		case 'image': return imageRows.value;
		case 'vision': return visionRows.value;
		default: return chatRows.value;
	}
});
const kindTotal = computed(() => kindRows.value.length);

/** 分组筛选：'__all__' 全部、'__none__' 其他（无分组）、其余为分组名；只作用于对话视图 */
const modelGroupFilter = ref<string>('__all__');
const modelSearch = ref('');
const modelFilter = ref<AgentModelFilterKey>('all');

const MODEL_SORT_STORAGE_KEY = 'agentModelSortKey';
const MODEL_USAGE_WINDOW_STORAGE_KEY = 'agentModelUsageWindow';

const sortOptions: ReadonlyArray<{ value: AgentModelSortKey; label: string }> = [
	{ value: 'default', label: '默认排序' },
	{ value: 'siteUsageDesc', label: '全站使用量：高到低' },
	{ value: 'siteUsageAsc', label: '全站使用量：低到高' },
	{ value: 'myUsageDesc', label: '我的使用量：高到低' },
	{ value: 'successDesc', label: '成功率最高' },
	{ value: 'priceAsc', label: '价格最低' },
	{ value: 'priceDesc', label: '价格最高' },
	{ value: 'contextDesc', label: '上下文最长' },
	{ value: 'outputDesc', label: '输出最长' },
];
const validSortKeys = new Set<string>(sortOptions.map(o => o.value));

function loadStoredSortKey(): AgentModelSortKey {
	try {
		const raw = window.localStorage.getItem(MODEL_SORT_STORAGE_KEY);
		if (raw != null && validSortKeys.has(raw)) return raw as AgentModelSortKey;
	} catch { /* ignore */ }
	return 'default';
}

function loadStoredUsageWindow(): AgentModelUsageWindow {
	try {
		return normalizeAgentModelUsageWindow(window.localStorage.getItem(MODEL_USAGE_WINDOW_STORAGE_KEY));
	} catch {
		return '24h';
	}
}

const modelSortKey = ref<AgentModelSortKey>(loadStoredSortKey());
const usageWindow = ref<AgentModelUsageWindow>(loadStoredUsageWindow());
const usageWindowOptions = AGENT_MODEL_USAGE_WINDOW_OPTIONS;

watch(modelSortKey, (v) => {
	try {
		window.localStorage.setItem(MODEL_SORT_STORAGE_KEY, v);
	} catch { /* ignore */ }
});

watch(usageWindow, (v) => {
	try {
		window.localStorage.setItem(MODEL_USAGE_WINDOW_STORAGE_KEY, v);
	} catch { /* ignore */ }
});

const usageWindowLabel = computed(() => usageWindowOptions.find(o => o.value === usageWindow.value)?.label ?? '近 24 小时');
const usageWindowShortLabel = computed(() => usageWindowOptions.find(o => o.value === usageWindow.value)?.shortLabel ?? '24h');

/** 筛选胶囊按种类给出：免费额度只有对话/绘图有，BYOK 只有对话有 */
const filterChipOptions = computed<ReadonlyArray<{ key: AgentModelFilterKey; label: string }>>(() => {
	const items: Array<{ key: AgentModelFilterKey; label: string }> = [
		{ key: 'all', label: '全部' },
		{ key: 'mineUsed', label: '我用过' },
		{ key: 'sitePopular', label: '热门(有调用)' },
	];
	if (activeKind.value !== 'vision') items.push({ key: 'freeQuota', label: '免费额度' });
	if (activeKind.value === 'chat' && (byokEnabled.value || userModels.value.length > 0)) {
		items.push({ key: 'byok', label: 'BYOK' });
	}
	return items;
});

/** 当前视图实际生效的筛选：所选筛选在该种类下不存在时按「全部」处理，切回后恢复 */
const effectiveFilter = computed<AgentModelFilterKey>(() =>
	filterChipOptions.value.some(f => f.key === modelFilter.value) ? modelFilter.value : 'all',
);

/** 当前视图可用的排序项：绘图/识图没有上下文/输出两个维度 */
const kindSortOptions = computed(() => activeKind.value === 'chat'
	? sortOptions
	: sortOptions.filter(o => o.value !== 'contextDesc' && o.value !== 'outputDesc'));

const effectiveSortKey = computed<AgentModelSortKey>(() =>
	kindSortOptions.value.some(o => o.value === modelSortKey.value) ? modelSortKey.value : 'default',
);

const currentSortLabel = computed(() => kindSortOptions.value.find(o => o.value === effectiveSortKey.value)?.label ?? '默认排序');

/** 排序菜单用普通按钮项：点选后自动关闭，当前项以 active 高亮 */
function openSortMenu(ev: MouseEvent) {
	os.popupMenu(kindSortOptions.value.map(item => ({
		text: item.label,
		active: effectiveSortKey.value === item.value,
		action: () => { modelSortKey.value = item.value; },
	})), ev.currentTarget ?? ev.target);
}

/** 只看自定义模型且一个都没有：用添加引导代替「没有符合条件」提示 */
const showByokEmpty = computed(() =>
	activeKind.value === 'chat' && byokEnabled.value && userModels.value.length === 0 && effectiveFilter.value === 'byok',
);

const filtersActive = computed(() =>
	modelSearch.value.trim() !== ''
	|| effectiveFilter.value !== 'all'
	|| (activeKind.value === 'chat' && modelGroupFilter.value !== '__all__'),
);

function resetFilters() {
	modelSearch.value = '';
	modelFilter.value = 'all';
	modelGroupFilter.value = '__all__';
}

type ModelGroupTab = { key: string; label: string; count: number };

/** 分组导航：全部 / 各分组（按站点分组顺序，仅显示有模型者）/ 其他 */
const modelGroupTabs = computed<ModelGroupTab[]>(() => {
	const models = chatRows.value;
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

/** 当前种类下按分组、属性、搜索词筛选并排序后的卡片 */
const visibleRows = computed<CardRow[]>(() => {
	let rows = kindRows.value;
	if (activeKind.value === 'chat' && modelGroupFilter.value !== '__all__') {
		rows = modelGroupFilter.value === '__none__'
			? rows.filter(m => !m.group)
			: rows.filter(m => m.group === modelGroupFilter.value);
	}
	const filtered = filterModels(rows, effectiveFilter.value, {
		siteUsage: siteUsage.value,
		myUsage: myUsage.value,
		freeQuota: freeQuota.value,
	}).filter(m => matchesModelSearch(m, modelSearch.value));
	return sortModels(filtered, effectiveSortKey.value, successRates.value, {
		siteUsage: siteUsage.value,
		myUsage: myUsage.value,
	});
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

function getSuccessRatePercentage(success: number, total: number): string {
	if (total === 0) return '—';
	const percentage = (success / total) * 100;
	return Math.round(percentage).toFixed(0);
}

/** 高峰时段判定（仅展示提示用，与后端结算口径一致：北京时间 9:00～12:00、14:00～18:00） */
function isBeijingPeakTimeNow(): boolean {
	const h = (new Date().getUTCHours() + 8) % 24;
	return (h >= 9 && h < 12) || (h >= 14 && h < 18);
}

/** 按量计费明细弹窗：三档单价 + 峰谷与当前状态 + 兜底（均为展示项） */
function openUsagePricingMenu(m: CardRow, ev: MouseEvent | KeyboardEvent) {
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
		chatModels: chatRows.value.map(m => ({ id: m.id, name: m.name })),
		imageModels: imageModels.value.map(m => ({ id: m.id, name: m.name })),
	}, {
		closed: () => { dispose(); },
	});
}

let loadAllSeq = 0;
let usageStatsSeq = 0;

async function refreshUsageStats() {
	const seq = ++usageStatsSeq;
	const stats = await fetchAgentModelUsageStats({ window: usageWindow.value, includeMine: true });
	if (seq !== usageStatsSeq) return;
	siteUsage.value = stats.siteUsage;
	myUsage.value = stats.myUsage;
}

function setUsageWindow(next: AgentModelUsageWindow) {
	if (usageWindow.value === next) return;
	usageWindow.value = next;
	void refreshUsageStats();
}

async function loadAll(opts: { silent?: boolean } = {}) {
	const seq = ++loadAllSeq;
	const uSeq = ++usageStatsSeq;
	if (!opts.silent && !hasLoadedOnce.value) {
		loading.value = true;
	}
	loadError.value = null;
	const initialByokEnabled = byokEnabled.value;
	try {
		const [
			,
			byokRows,
			imageRes,
			visionRes,
			rateRes,
			quotaRes,
			usageRes,
		] = await Promise.all([
			fetchInstance(true),
			initialByokEnabled
				? misskeyApi('agents/byok/models/list', {})
				: Promise.resolve([] as UserModel[]),
			misskeyApi('agents/images/models/list' as Parameters<typeof misskeyApi>[0], {} as any).catch(() => null as AgentImageModel[] | null) as Promise<AgentImageModel[] | null>,
			misskeyApi('agents/vision-models/list' as Parameters<typeof misskeyApi>[0], {} as any).catch(() => null as { models: AgentVisionModel[] } | null) as Promise<{ models: AgentVisionModel[] } | null>,
			misskeyApi('agents/models/success-rates', { windowMs: 60 * 60 * 1000 }).catch(() => null as { rates: { modelId: string; total: number; success: number; failed: number; aborted: number }[] } | null),
			misskeyApi('agents/models/free-quota', {}).catch(() => null as { modelId: string; freeQuotaUsed: number; freeQuotaTotal: number }[] | null),
			fetchAgentModelUsageStats({ window: usageWindow.value, includeMine: true }),
			loadCreditBalance(),
		]);
		if (seq !== loadAllSeq) return;
		if (!initialByokEnabled && byokEnabled.value) {
			userModels.value = await misskeyApi('agents/byok/models/list', {});
			if (seq !== loadAllSeq) return;
		} else {
			userModels.value = Array.isArray(byokRows) ? byokRows : [];
		}
		if (Array.isArray(imageRes)) imageModels.value = imageRes;
		if (visionRes && Array.isArray(visionRes.models)) visionModels.value = visionRes.models;
		if (rateRes && Array.isArray(rateRes.rates)) {
			const ratesMap: Record<string, SuccessRateRow> = {};
			for (const r of rateRes.rates) ratesMap[r.modelId] = { total: r.total, success: r.success, failed: r.failed, aborted: r.aborted };
			successRates.value = ratesMap;
		}
		if (Array.isArray(quotaRes)) {
			const quotaMap: Record<string, { used: number; total: number }> = {};
			for (const q of quotaRes) quotaMap[q.modelId] = { used: q.freeQuotaUsed, total: q.freeQuotaTotal };
			freeQuota.value = quotaMap;
		}
		if (uSeq === usageStatsSeq) {
			siteUsage.value = usageRes.siteUsage;
			myUsage.value = usageRes.myUsage;
		}
		hasLoadedOnce.value = true;
	} catch (e) {
		if (seq !== loadAllSeq) return;
		if (!hasLoadedOnce.value) {
			loadError.value = formatApiError(e);
		} else if (!opts.silent) {
			os.alert({ type: 'error', text: formatApiError(e) });
		}
	} finally {
		if (seq === loadAllSeq) loading.value = false;
	}
}

async function refreshImageModelsOnly() {
	try {
		const [rows, usageRes] = await Promise.all([
			misskeyApi('agents/images/models/list' as Parameters<typeof misskeyApi>[0], {} as any) as Promise<AgentImageModel[]>,
			fetchAgentModelUsageStats({ window: usageWindow.value, includeMine: true }),
		]);
		if (Array.isArray(rows)) imageModels.value = rows;
		siteUsage.value = usageRes.siteUsage;
		myUsage.value = usageRes.myUsage;
	} catch { /* ignore */ }
}

const stream = useStream();

function onAgentModelsChanged(payload: { kind: 'chat' | 'image' }) {
	if (payload.kind === 'chat') {
		void loadAll({ silent: true });
	} else if (payload.kind === 'image') {
		void refreshImageModelsOnly();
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
	if (userModels.value.length >= byokMaxUserModels.value) return;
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

onMounted(() => {
	stream.on('agentModelsChanged', onAgentModelsChanged);
	void loadAll();
});

onBeforeUnmount(() => {
	stream.off('agentModelsChanged', onAgentModelsChanged);
});
</script>

<style lang="scss" module>
.page {
	--MI_SPACER-w: 100%;
}

/* 工具栏：切换、搜索、时间窗口、排序固定一行；吸顶（对齐会话页模型 tab） */
.toolbar {
	position: sticky;
	top: var(--MI-stickyTop, 0px);
	z-index: 2;
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 0;
	background: var(--MI_THEME-bg);
}

.kindSeg {
	display: inline-flex;
	flex-shrink: 0;
	padding: 3px;
	border-radius: 999px;
	background: var(--MI_THEME-panel);
}

.kindSegItem {
	padding: 6px 12px;
	border-radius: 999px;
	font-size: 0.88em;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.kindSegItemActive {
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	font-weight: 600;

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

.searchInput {
	flex: 1 1 0;
	min-width: 0;
}

.windowSeg {
	display: inline-flex;
	flex-shrink: 0;
	padding: 3px;
	border-radius: 999px;
	background: var(--MI_THEME-panel);
	border: solid 1px var(--MI_THEME-divider);
}

.windowSegItem {
	padding: 4px 9px;
	border-radius: 999px;
	font-size: 0.82em;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.windowSegItemActive {
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	font-weight: 600;

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

.sortBtn {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: 5px;
	height: 36px;
	padding: 0 8px;
	border-radius: 8px;
	font-size: 0.88em;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover {
		color: var(--MI_THEME-fg);
		background: var(--MI_THEME-panelHighlight);
	}
}

.sortBtnActive {
	color: var(--MI_THEME-accent);

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

/* 窄屏：种类、时间窗口、排序留在第一行，搜索框独占第二行 */
@container (max-width: 450px) {
	.toolbar {
		flex-wrap: wrap;
	}

	.searchInput {
		order: 1;
		flex-basis: 100%;
	}

	.sortBtnLabel {
		display: none;
	}

	.sortBtn {
		width: 36px;
		justify-content: center;
		padding: 0;
	}
}

.filterChips {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.4em;
}

.filterChip {
	display: inline-flex;
	align-items: center;
	padding: 0.26em 0.72em;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: 0.84em;
	white-space: nowrap;
	transition: border-color 0.15s, background 0.15s, color 0.15s;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
	}
}

.filterChipActive {
	border-color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.resetBtn {
	margin-left: 0.2em;
	font-size: 0.84em;
}

/* 辅助信息行：灰色小字，上报入口靠右 */
.metaLine {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 14px;
	padding: 0 2px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.metaLink {
	display: inline-flex;
	align-items: center;
	gap: 3px;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover:not(:disabled) {
		color: var(--MI_THEME-accent);
	}

	&:disabled {
		opacity: 0.5;
		cursor: default;
	}
}

.reportBtn {
	margin-left: auto;
}

/* 分组胶囊：单行横向滚动 */
.groupTabs {
	display: flex;
	gap: 0.4em;
	overflow-x: auto;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

.groupTab {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.45em;
	padding: 0.32em 0.8em;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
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

.groupTabLabel {
	white-space: nowrap;
}

.groupTabCount {
	padding: 0 0.45em;
	border-radius: 999px;
	font-size: 0.82em;
	line-height: 1.5;
	background: color-mix(in srgb, var(--MI_THEME-fg) 12%, transparent);
	opacity: 0.75;
}

/* 模型卡片（对齐会话页模型 tab 的卡片设计） */
.cardList {
	display: grid;
	/* 防止子项 min-content 把轨道撑出容器 */
	grid-template-columns: minmax(0, 1fr);
	min-width: 0;
	gap: 0.75em;
}

.card {
	min-width: 0;
	padding: 0.5em 0.65em;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: calc(var(--MI-radius) * 0.92);
	background: linear-gradient(155deg, color-mix(in srgb, var(--MI_THEME-panel) 88%, transparent), var(--MI_THEME-panel));
	transition: border-color 0.15s ease;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 35%, var(--MI_THEME-divider));
	}
}

.cardDisabled {
	opacity: 0.65;
}

.cardHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75em;
}

.cardTitleWrap {
	min-width: 0;
	flex: 1;
}

.cardTitle {
	font-size: 0.95em;
	font-weight: 700;
	line-height: 1.25;
	word-break: break-word;
}

.badge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	height: 20px;
	padding: 0 8px;
	margin-left: 6px;
	border-radius: 999px;
	font-size: 0.74em;
	font-weight: 700;
	line-height: 1;
	vertical-align: middle;
	white-space: nowrap;
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-accent) 34%, var(--MI_THEME-divider));
}

.badgeMuted {
	background: color-mix(in srgb, var(--MI_THEME-fg) 7%, var(--MI_THEME-panel));
	color: var(--MI_THEME-fg);
	border-color: var(--MI_THEME-divider);
}

.badgeWarn {
	background: color-mix(in srgb, var(--MI_THEME-warn) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-warn);
	border-color: color-mix(in srgb, var(--MI_THEME-warn) 34%, var(--MI_THEME-divider));
}

.desc {
	margin: 0;
	padding-top: 0.2em;
	font-size: 0.82em;
	line-height: 1.4;
	opacity: 0.78;
	overflow-wrap: anywhere;
	white-space: pre-line;
}

.monoSub {
	padding-top: 0.2em;
	font-size: 0.78em;
	font-family: monospace;
	color: var(--MI_THEME-fgTransparentWeak);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.chips {
	display: flex;
	flex-wrap: wrap;
	align-items: stretch;
	gap: 0.4em 0.45em;
	margin-top: 0.45em;
	font-size: 0.78em;
	line-height: 1.25;
	min-width: 0;
}

.chip {
	display: inline-flex;
	align-items: center;
	gap: 0.32em 0.4em;
	min-height: 1.85em;
	padding: 0.28em 0.55em 0.28em 0.42em;
	border-radius: 8px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 85%, var(--MI_THEME-accent) 4%);
	background: color-mix(in srgb, var(--MI_THEME-bg) 38%, var(--MI_THEME-panel));
	box-shadow: 0 1px 0 color-mix(in srgb, var(--MI_THEME-fg) 4%, transparent);
}

.chipIcon {
	font-size: 0.95em;
	opacity: 0.48;
	flex-shrink: 0;
	line-height: 1;
}

.chipKicker {
	font-weight: 600;
	opacity: 0.58;
	white-space: nowrap;
	flex-shrink: 0;
}

.chipVal {
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	min-width: 0;
	white-space: nowrap;
}

.chipValHighlight {
	color: color-mix(in srgb, var(--MI_THEME-success, #22c55e) 88%, var(--MI_THEME-fg) 12%);
}

.chipValMuted {
	font-weight: 600;
	opacity: 0.52;
}

.chipInteractive {
	cursor: pointer;

	&:hover {
		opacity: 0.8;
	}
}

.successRateHigh {
	color: var(--MI_THEME-success, #84cc16);
}

.successRateMedium {
	color: var(--MI_THEME-warn, #f59e0b);
}

.successRateLow {
	color: var(--MI_THEME-error, #ef4444);
}

.cardActions {
	flex-shrink: 0;
	display: flex;
	align-items: center;
	gap: 2px;
}

.iconBtn {
	opacity: 0.75;
	padding: 6px;

	&:hover {
		opacity: 1;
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
	box-sizing: border-box;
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
	font-size: 0.82em;
	line-height: 1.5;
	opacity: 0.7;
	max-width: 32em;
}
</style>
