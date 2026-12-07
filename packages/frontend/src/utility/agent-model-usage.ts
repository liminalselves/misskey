/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { misskeyApi } from '@/utility/misskey-api.js';

export type AgentModelUsageWindow = '1h' | '24h' | '7d';

export type AgentModelUsageStats = {
	window: AgentModelUsageWindow;
	siteUsage: Record<string, number>;
	myUsage: Record<string, number>;
};

export const AGENT_MODEL_USAGE_WINDOW_OPTIONS: ReadonlyArray<{
	value: AgentModelUsageWindow;
	label: string;
	shortLabel: string;
}> = [
	{ value: '1h', label: '近 1 小时', shortLabel: '1h' },
	{ value: '24h', label: '近 24 小时', shortLabel: '24h' },
	{ value: '7d', label: '近 7 天', shortLabel: '7d' },
];

export function normalizeAgentModelUsageWindow(raw: unknown): AgentModelUsageWindow {
	if (raw === '1h' || raw === '7d' || raw === '24h') return raw;
	return '24h';
}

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
 * 拉取模型调用次数统计（全站与当前用户）；端点未就绪或请求异常时安全降级为空映射，不打断模型列表渲染。
 */
export async function fetchAgentModelUsageStats(options: {
	window?: AgentModelUsageWindow;
	includeMine?: boolean;
} = {}): Promise<AgentModelUsageStats> {
	const windowKey = normalizeAgentModelUsageWindow(options.window);
	const includeMine = options.includeMine !== false;
	try {
		const res = await (misskeyApi as unknown as (
			endpoint: string,
			data: { window: AgentModelUsageWindow; includeMine: boolean },
		) => Promise<Partial<AgentModelUsageStats>>)(
			'agents/models/usage-stats',
			{ window: windowKey, includeMine },
		);
		return {
			window: normalizeAgentModelUsageWindow(res?.window ?? windowKey),
			siteUsage: normalizeUsageMap(res?.siteUsage),
			myUsage: includeMine ? normalizeUsageMap(res?.myUsage) : {},
		};
	} catch {
		return {
			window: windowKey,
			siteUsage: {},
			myUsage: {},
		};
	}
}
