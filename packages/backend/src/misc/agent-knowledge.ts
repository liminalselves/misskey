/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { McpCallToolResult, McpTool } from './mcp-client.js';

/**
 * 角色知识源（MCP 检索工具）的参数构造与结果解析。
 * 约定参考 OpenAI ChatGPT 连接器的 search/fetch：search(query) → { results: [{ id, title, url, text? }] }，
 * fetch(id) → { id, title, text, url }；同时兼容只返回纯文本 content 的任意检索工具。
 */

export type AgentKnowledgeItem = {
	title: string;
	text: string;
};

export const AGENT_KNOWLEDGE_QUERY_MAX_CHARS = 1000;
export const AGENT_KNOWLEDGE_RESULT_LIMIT = 5;
export const AGENT_KNOWLEDGE_FETCH_LIMIT = 3;

const LIMIT_PARAM_NAMES = ['limit', 'top_k', 'topK', 'k', 'max_results', 'maxResults', 'count', 'num_results', 'n'];

type SchemaProp = { type?: unknown };

function schemaProperties(tool: McpTool): Record<string, SchemaProp> {
	const props = tool.inputSchema?.properties;
	return props != null && typeof props === 'object' ? props as Record<string, SchemaProp> : {};
}

function isType(prop: SchemaProp | undefined, type: string): boolean {
	if (prop == null) return false;
	return prop.type === type || (Array.isArray(prop.type) && prop.type.includes(type));
}

/** 检索文本落在哪个参数：优先 query，其次第一个必填 string，最后第一个 string；无 schema 时默认 query。 */
export function resolveQueryParamName(tool: McpTool): string | null {
	const props = schemaProperties(tool);
	const names = Object.keys(props);
	if (names.length === 0) return 'query';
	if ('query' in props) return 'query';
	const required = Array.isArray(tool.inputSchema?.required) ? tool.inputSchema.required as unknown[] : [];
	const requiredString = required.find((n): n is string => typeof n === 'string' && isType(props[n], 'string'));
	if (requiredString) return requiredString;
	return names.find(n => isType(props[n], 'string')) ?? null;
}

/** 只填工具 schema 声明过的参数：检索文本 + 可选的条数参数，不发送服务器不认识的字段。 */
export function buildSearchArguments(tool: McpTool, query: string): Record<string, unknown> | null {
	const queryParam = resolveQueryParamName(tool);
	if (queryParam == null) return null;
	const args: Record<string, unknown> = { [queryParam]: query };
	const props = schemaProperties(tool);
	const limitParam = LIMIT_PARAM_NAMES.find(n => n !== queryParam && (isType(props[n], 'integer') || isType(props[n], 'number')));
	if (limitParam) args[limitParam] = AGENT_KNOWLEDGE_RESULT_LIMIT;
	return args;
}

/** 最近几条消息（旧→新）拼成检索文本，超长时保留最新的尾部。 */
export function buildKnowledgeQuery(texts: string[], maxChars = AGENT_KNOWLEDGE_QUERY_MAX_CHARS): string {
	const joined = texts.map(t => t.trim()).filter(t => t.length > 0).join('\n');
	if (joined.length <= maxChars) return joined;
	let start = joined.length - maxChars;
	const code = joined.charCodeAt(start);
	if (code >= 0xDC00 && code <= 0xDFFF) start++;
	return joined.slice(start);
}

type ResultRow = { id: string | null; title: string; text: string | null };

function asString(v: unknown): string | null {
	return typeof v === 'string' && v.trim().length > 0 ? v : null;
}

function rowFromObject(o: Record<string, unknown>): ResultRow {
	return {
		id: asString(o.id) ?? (typeof o.id === 'number' ? String(o.id) : null),
		title: asString(o.title) ?? asString(o.name) ?? '',
		text: asString(o.text) ?? asString(o.content) ?? asString(o.snippet) ?? asString(o.chunk) ?? null,
	};
}

/** 从 structuredContent（或兼容用的 JSON 文本）里取 results 列表；不是该形状时返回 null。 */
export function extractResultRows(structured: unknown): ResultRow[] | null {
	let list: unknown = null;
	if (Array.isArray(structured)) list = structured;
	else if (structured != null && typeof structured === 'object') {
		const o = structured as Record<string, unknown>;
		list = Array.isArray(o.results) ? o.results : Array.isArray(o.items) ? o.items : Array.isArray(o.documents) ? o.documents : null;
		// fetch 风格的单文档对象
		if (list == null && asString(o.text) != null) list = [o];
	}
	if (!Array.isArray(list)) return null;
	return list
		.filter((x): x is Record<string, unknown> => x != null && typeof x === 'object')
		.map(rowFromObject)
		.slice(0, AGENT_KNOWLEDGE_RESULT_LIMIT);
}

export function textBlocksOf(result: McpCallToolResult): string[] {
	if (!Array.isArray(result.content)) return [];
	return result.content
		.filter((c): c is { type: string; text: string } => c != null && typeof c === 'object' && (c as { type?: unknown }).type === 'text' && typeof (c as { text?: unknown }).text === 'string')
		.map(c => c.text)
		.filter(t => t.trim().length > 0);
}

/** structuredContent 优先；缺失时尝试把 text 块当 JSON 解析（MCP 规范建议附带的序列化副本）。 */
export function structuredOf(result: McpCallToolResult): unknown {
	if (result.structuredContent !== undefined && result.structuredContent !== null) return result.structuredContent;
	const blocks = textBlocksOf(result);
	if (blocks.length !== 1) return null;
	const t = blocks[0].trim();
	if (!t.startsWith('{') && !t.startsWith('[')) return null;
	try {
		return JSON.parse(t);
	} catch {
		return null;
	}
}

/**
 * 解析检索工具的返回：
 * 1. results 条目带正文 → 直接使用；
 * 2. 条目只有 id 且服务器有 fetch 工具 → 交由调用方 fetch 前几条（返回 needFetch）；
 * 3. 都不符合 → content 的全部文本作为一整块资料。
 */
export function parseSearchResult(result: McpCallToolResult): { items: AgentKnowledgeItem[]; needFetch: { id: string; title: string }[] } {
	const rows = extractResultRows(structuredOf(result));
	if (rows != null) {
		const items = rows.filter(r => r.text != null).map(r => ({ title: r.title, text: r.text! }));
		if (items.length > 0) return { items, needFetch: [] };
		const needFetch = rows.filter(r => r.id != null).map(r => ({ id: r.id!, title: r.title })).slice(0, AGENT_KNOWLEDGE_FETCH_LIMIT);
		if (needFetch.length > 0) return { items: [], needFetch };
		if (rows.length === 0) return { items: [], needFetch: [] };
	}
	const text = textBlocksOf(result).join('\n\n').trim();
	return { items: text.length > 0 ? [{ title: '', text }] : [], needFetch: [] };
}

export function parseFetchResult(result: McpCallToolResult, fallbackTitle: string): AgentKnowledgeItem | null {
	const rows = extractResultRows(structuredOf(result));
	const row = rows?.find(r => r.text != null);
	if (row) return { title: row.title || fallbackTitle, text: row.text! };
	const text = textBlocksOf(result).join('\n\n').trim();
	return text.length > 0 ? { title: fallbackTitle, text } : null;
}

/** 按 token 上限截取条目：依序累加，超出时截断当前条并停止。 */
export function fitKnowledgeItemsToBudget(items: AgentKnowledgeItem[], maxTokens: number, count: (text: string) => number, truncate: (text: string, maxTokens: number) => string): AgentKnowledgeItem[] {
	const out: AgentKnowledgeItem[] = [];
	let remaining = Math.max(0, Math.trunc(maxTokens));
	for (const item of items) {
		if (remaining <= 0) break;
		const title = item.title.trim();
		const text = item.text.trim();
		const cost = count(title) + count(text);
		if (cost <= remaining) {
			out.push({ title, text });
			remaining -= cost;
			continue;
		}
		const room = remaining - count(title);
		if (room > 20) out.push({ title, text: truncate(text, room) });
		break;
	}
	return out;
}
