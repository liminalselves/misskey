/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { formatApiError, misskeyApi } from '@/utility/misskey-api.js';

const MODEL_UNAVAILABLE_ERROR_CODES = new Set([
	'AGENTS_MODEL_UNAVAILABLE',
	'AGENTS_MODEL_NOT_CONFIGURED',
	'NO_SUCH_AGENT_USER_MODEL',
	'AGENT_USER_MODEL_DISABLED',
	'AGENT_USER_MODEL_MISCONFIGURED',
	'AGENT_BYOK_DISABLED',
]);

export type CompressionOverviewLoadError = {
	code: string | null;
	message: string;
	isModelUnavailable: boolean;
};

export function parseCompressionOverviewError(err: unknown): CompressionOverviewLoadError {
	const code = err != null && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
		? (err as { code: string }).code
		: null;
	if (code != null && MODEL_UNAVAILABLE_ERROR_CODES.has(code)) {
		return {
			code,
			message: '当前会话所选对话模型已不可用，请前往「模型」标签重新选择后再试。',
			isModelUnavailable: true,
		};
	}
	if (code === 'RATE_LIMIT_EXCEEDED') {
		return {
			code,
			message: '请求过于频繁，请稍后再试。',
			isModelUnavailable: false,
		};
	}
	return {
		code,
		message: formatApiError(err),
		isModelUnavailable: false,
	};
}

const inflightOverviewRequests = new Map<string, Promise<unknown>>();

/**
 * 便签区与消息分段区在同一次挂载/刷新时会同时拉取同一会话的 compression-overview；
 * 复用在途 Promise 避免同一时刻重复发两次相同请求（同时减轻 120/h 限流压力）。
 */
export function fetchCompressionOverviewShared<T>(sessionId: string, review: boolean): Promise<T> {
	const key = `${review ? 'review' : 'user'}:${sessionId}`;
	const existing = inflightOverviewRequests.get(key);
	if (existing) return existing as Promise<T>;
	const endpoint = (review
		? 'admin/agents/governance/session-review/compression-overview'
		: 'agents/sessions/compression-overview') as 'agents/sessions/compression-overview';
	const req = misskeyApi(endpoint, { sessionId } as any)
		.finally(() => {
			if (inflightOverviewRequests.get(key) === req) {
				inflightOverviewRequests.delete(key);
			}
		});
	inflightOverviewRequests.set(key, req);
	return req as Promise<T>;
}
