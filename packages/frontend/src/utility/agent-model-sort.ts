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
	| 'hotDesc';

export type AgentModelSortKey = ModelSortKey;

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

/** 稳定排序，不修改入参；默认顺序保持后端/分组给出的原序。siteUsage 为「热门」所用的全站调用次数。 */
export function sortModels<T extends SortableModel>(
	list: T[],
	key: ModelSortKey,
	rates: SuccessRates = {},
	siteUsage: UsageMap = {},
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
		case 'hotDesc':
			// 全站调用次数高到低；没有调用的模型保持原序排在最后
			sorted.sort((a, b) => usageCount(siteUsage, b.id) - usageCount(siteUsage, a.id));
			break;
	}
	return sorted;
}

/** 空白分词，每个词都须命中名称、简介或分组（不区分大小写） */
export function matchesModelSearch(m: { name: string; description?: string | null; group?: string | null }, query: string): boolean {
	const tokens = query.toLowerCase().split(/\s+/).filter(t => t !== '');
	if (tokens.length === 0) return true;
	const haystack = `${m.name}\n${m.description ?? ''}\n${m.group ?? ''}`.toLowerCase();
	return tokens.every(t => haystack.includes(t));
}
