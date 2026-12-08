/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type ModelSortKey =
	| 'default'
	| 'priceAsc'
	| 'priceDesc'
	| 'successDesc'
	| 'contextDesc'
	| 'outputDesc'
	| 'siteUsageDesc'
	| 'siteUsageAsc'
	| 'myUsageDesc';

export type AgentModelSortKey = ModelSortKey;

export type AgentModelFilterKey = 'all' | 'mineUsed' | 'sitePopular' | 'freeQuota' | 'byok';

export type SortableModel = {
	id: string;
	costPerCall?: number;
	billingMode?: 'per_call' | 'usage';
	pricePerMillionOutputTokens?: number;
	maxContextTokens?: number;
	maxOutputTokensPerCall?: number;
};

export type SuccessRates = Partial<Record<string, { success: number; total: number }>>;

export type UsageMap = Partial<Record<string, number>>;

export type SortModelsOptions = {
	siteUsage?: UsageMap;
	myUsage?: UsageMap;
};

export type FilterableModel = {
	id: string;
	isUserModel?: boolean;
	freeQuotaTotal?: number;
};

export type ModelFilterContext = {
	siteUsage?: UsageMap;
	myUsage?: UsageMap;
	freeQuota?: Partial<Record<string, { used: number; total: number }>>;
};

function usageCount(usage: UsageMap | undefined, id: string): number {
	const raw = usage?.[id];
	if (typeof raw !== 'number' && typeof raw !== 'string') return 0;
	const n = Number(raw);
	return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

/**
 * 价格排序键：先按次计费（单次点数，免费=0），按量计费的模型单价口径不同、无法与单次点数直接比较，
 * 一律排在按次之后，彼此按每百万输出 token 单价比较。
 */
function priceRank(m: SortableModel): [number, number] {
	if (m.billingMode === 'usage') return [1, Number(m.pricePerMillionOutputTokens ?? 0) || 0];
	return [0, Number(m.costPerCall) || 0];
}

/** 近 1 小时成功率；没有调用数据返回 null（无论升降序都排在最后） */
function successRatio(rates: SuccessRates, id: string): { rate: number; total: number } | null {
	const r = rates[id];
	if (r == null || r.total <= 0) return null;
	return { rate: r.success / r.total, total: r.total };
}

/** 稳定排序，不修改入参；默认顺序保持后端/分组给出的原序。 */
export function sortModels<T extends SortableModel>(
	list: T[],
	key: ModelSortKey,
	rates: SuccessRates = {},
	usage?: SortModelsOptions,
): T[] {
	if (key === 'default') return list;
	const sorted = [...list];
	switch (key) {
		case 'priceAsc':
		case 'priceDesc': {
			const dir = key === 'priceAsc' ? 1 : -1;
			sorted.sort((a, b) => {
				const [ga, pa] = priceRank(a);
				const [gb, pb] = priceRank(b);
				return ga !== gb ? (ga - gb) * dir : (pa - pb) * dir;
			});
			break;
		}
		case 'successDesc':
			sorted.sort((a, b) => {
				const ra = successRatio(rates, a.id);
				const rb = successRatio(rates, b.id);
				if (ra == null || rb == null) return ra == null ? (rb == null ? 0 : 1) : -1;
				return rb.rate - ra.rate || rb.total - ra.total;
			});
			break;
		case 'contextDesc':
			sorted.sort((a, b) => (Number(b.maxContextTokens) || 0) - (Number(a.maxContextTokens) || 0));
			break;
		case 'outputDesc':
			sorted.sort((a, b) => (Number(b.maxOutputTokensPerCall) || 0) - (Number(a.maxOutputTokensPerCall) || 0));
			break;
		case 'siteUsageDesc':
			sorted.sort((a, b) => usageCount(usage?.siteUsage, b.id) - usageCount(usage?.siteUsage, a.id));
			break;
		case 'siteUsageAsc':
			sorted.sort((a, b) => usageCount(usage?.siteUsage, a.id) - usageCount(usage?.siteUsage, b.id));
			break;
		case 'myUsageDesc':
			sorted.sort((a, b) => usageCount(usage?.myUsage, b.id) - usageCount(usage?.myUsage, a.id));
			break;
	}
	return sorted;
}

/** 判断单个模型是否命中属性/使用量筛选 */
export function matchesModelFilter(
	m: FilterableModel,
	filter: AgentModelFilterKey,
	ctx: ModelFilterContext = {},
): boolean {
	switch (filter) {
		case 'all':
			return true;
		case 'mineUsed':
			return usageCount(ctx.myUsage, m.id) > 0;
		case 'sitePopular':
			return usageCount(ctx.siteUsage, m.id) > 0;
		case 'freeQuota':
			return (Number(ctx.freeQuota?.[m.id]?.total ?? m.freeQuotaTotal) || 0) > 0;
		case 'byok':
			return m.isUserModel === true;
	}
}

/** 按属性/使用量筛选模型列表（选择「全部」时原样返回入参引用） */
export function filterModels<T extends FilterableModel>(
	list: T[],
	filter: AgentModelFilterKey,
	ctx: ModelFilterContext = {},
): T[] {
	if (filter === 'all') return list;
	return list.filter(m => matchesModelFilter(m, filter, ctx));
}

/** 紧凑展示调用次数（如 1200 -> 1.2k、1500000 -> 1.5M） */
export function formatUsageCountCompact(value: unknown): string {
	if (value == null || value === '') return '—';
	const n = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(n) || n < 0) return '—';
	const t = Math.trunc(n);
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

/** 空白分词，每个词都须命中名称、简介或分组（不区分大小写） */
export function matchesModelSearch(m: { name: string; description?: string | null; group?: string | null }, query: string): boolean {
	const tokens = query.toLowerCase().split(/\s+/).filter(t => t !== '');
	if (tokens.length === 0) return true;
	const haystack = `${m.name}\n${m.description ?? ''}\n${m.group ?? ''}`.toLowerCase();
	return tokens.every(t => haystack.includes(t));
}
