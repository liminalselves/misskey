/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { misskeyApi } from '@/utility/misskey-api.js';

function normalizeUsageMap(raw: unknown): Record<string, number> {
	if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return {};
	const out: Record<string, number> = {};
	for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
		const n = Number(value);
		if (Number.isFinite(n) && n > 0) {
			out[key] = Math.trunc(n);
		}
	}
	return out;
}

/**
 * 拉取「热门」排序所用的全站模型调用次数（近 24 小时）；请求异常时降级为空映射，不打断模型列表渲染。
 */
export async function fetchAgentModelHotUsage(): Promise<Record<string, number>> {
	try {
		const res = await (misskeyApi as unknown as (
			endpoint: string,
			data: { window: '24h'; includeMine: boolean },
		) => Promise<{ siteUsage?: unknown } | null>)(
			'agents/models/usage-stats',
			{ window: '24h', includeMine: false },
		);
		return normalizeUsageMap(res?.siteUsage);
	} catch {
		return {};
	}
}
