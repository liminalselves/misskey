/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type { AgentKnowledgeSourcesRepository, AgentMessagesRepository } from '@/models/_.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';
import type { MiAgentKnowledgeSource } from '@/models/AgentKnowledgeSource.js';
import type { MiMeta } from '@/models/Meta.js';
import { bindThis } from '@/decorators.js';
import { assertSafeLlmHttpsUrl, describeUnsafeLlmUrlReason, UnsafeLlmUrlError } from '@/misc/validate-llm-endpoint-url.js';
import { McpClientError, McpHttpClient, type McpTool } from '@/misc/mcp-client.js';
import {
	buildKnowledgeQuery,
	buildSearchArguments,
	fitKnowledgeItemsToBudget,
	parseFetchResult,
	parseSearchResult,
	type AgentKnowledgeItem,
} from '@/misc/agent-knowledge.js';
import { AgentTokenService } from './AgentTokenService.js';
import { AgentService } from './AgentService.js';

const TOOL_CACHE_TTL_MS = 10 * 60 * 1000;
const CLIENT_CACHE_MAX = 200;
const DEFAULT_TIMEOUT_MS = 3000;

export type AgentKnowledgeConfig = Pick<MiAgentKnowledgeSource, 'url' | 'authToken' | 'toolName' | 'historyCount' | 'maxTokens'>;

type CachedClient = { client: McpHttpClient; tools: McpTool[] | null; toolsAt: number };

export class AgentKnowledgeError extends Error {
	constructor(public readonly code: 'INVALID_URL' | 'TOOL_NOT_FOUND' | 'BAD_TOOL_SCHEMA' | 'TOOL_ERROR' | 'TIMEOUT' | 'UPSTREAM', message: string) {
		super(message);
	}
}

/**
 * 角色外部知识源：每轮回复前按最近消息检索，结果只注入本轮 runtime-directive，不入库、不进压缩。
 * 任何失败都只记日志并返回空结果，不影响正常回复。
 */
@Injectable()
export class AgentKnowledgeService {
	private logger = new Logger('AgentKnowledgeService');
	private clients = new Map<string, CachedClient>();

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.agentKnowledgeSourcesRepository)
		private agentKnowledgeSourcesRepository: AgentKnowledgeSourcesRepository,

		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		private agentTokenService: AgentTokenService,
		private agentService: AgentService,
	) {}

	/** 站点开关 + 白名单 + 作者开关 + 已填地址 全部满足时返回生效配置。 */
	@bindThis
	public async resolveActiveSource(instance: MiMeta, characterId: string): Promise<MiAgentKnowledgeSource | null> {
		if (instance.agentKnowledgeEnabled !== true) return null;
		const row = await this.agentKnowledgeSourcesRepository.findOneBy({ characterId });
		if (row == null || !row.allowed || !row.enabled || !row.url) return null;
		return row;
	}

	@bindThis
	public resolveTimeoutMs(instance: MiMeta): number {
		const raw = Number(instance.agentKnowledgeTimeoutMs);
		return Number.isFinite(raw) ? Math.max(500, Math.min(15000, Math.trunc(raw))) : DEFAULT_TIMEOUT_MS;
	}

	/**
	 * 发送路径用：texts 为最近消息（旧→新，已做 aiInvisible 正则），取最后 historyCount 条拼成检索文本。
	 * 失败一律返回空数组。
	 */
	@bindThis
	public async retrieveForTurn(params: {
		instance: MiMeta;
		source: AgentKnowledgeConfig;
		texts: string[];
		signal?: AbortSignal;
		logContext?: Record<string, unknown>;
	}): Promise<AgentKnowledgeItem[]> {
		const count = Math.max(1, Math.min(20, Math.trunc(params.source.historyCount)));
		const query = buildKnowledgeQuery(params.texts.slice(-count));
		if (query.length === 0) return [];
		try {
			return await this.search({ ...params, query });
		} catch (e) {
			if (params.signal?.aborted) return [];
			this.logger.warn(`knowledge retrieval skipped: ${e instanceof Error ? e.message : String(e)}`, params.logContext);
			return [];
		}
	}

	/**
	 * 发送/主动消息路径的一站式入口：未启用时立即返回空；否则取会话最近可见消息
	 * （跳过内部触发消息，可追加尚未入库的本轮用户文本），做 aiInvisible 正则后检索。
	 */
	@bindThis
	public async retrieveForSession(params: {
		instance: MiMeta;
		character: Pick<MiAgentCharacter, 'id' | 'regexRules'>;
		sessionId: string;
		excludeMessageIds?: string[];
		extraUserText?: string;
		signal?: AbortSignal;
	}): Promise<{ active: boolean; items: AgentKnowledgeItem[] }> {
		const source = await this.resolveActiveSource(params.instance, params.character.id).catch(() => null);
		if (source == null) return { active: false, items: [] };
		try {
			const count = Math.max(1, Math.min(20, Math.trunc(source.historyCount)));
			const rows = await this.agentMessagesRepository.find({
				where: { sessionId: params.sessionId, isInternal: false },
				order: { id: 'DESC' },
				take: count + (params.excludeMessageIds?.length ?? 0),
				select: { id: true, role: true, content: true, imageRecognitionDescription: true },
			});
			const exclude = new Set(params.excludeMessageIds ?? []);
			const recent = rows
				.filter(m => !exclude.has(m.id) && (m.role === 'user' || m.role === 'assistant'))
				.reverse()
				.map(m => ({
					role: m.role as 'user' | 'assistant',
					text: [m.imageRecognitionDescription ?? '', m.content].filter(t => t.trim().length > 0).join('\n'),
				}));
			if (params.extraUserText != null && params.extraUserText.trim().length > 0) recent.push({ role: 'user', text: params.extraUserText });
			const filtered = await this.agentService.applyRegexRulesBatch(this.agentService.normalizeRegexRules(params.character.regexRules), 'aiInvisible', recent);
			const items = await this.retrieveForTurn({
				instance: params.instance,
				source,
				texts: filtered,
				signal: params.signal,
				logContext: { characterId: params.character.id, sessionId: params.sessionId },
			});
			return { active: true, items };
		} catch (e) {
			if (!params.signal?.aborted) this.logger.warn(`knowledge retrieval skipped: ${e instanceof Error ? e.message : String(e)}`, { characterId: params.character.id });
			return { active: true, items: [] };
		}
	}

	/** 测试用：列出服务器工具。 */
	@bindThis
	public async listTools(params: { instance: MiMeta; url: string; authToken: string | null }): Promise<McpTool[]> {
		const url = await this.assertUrl(params.url);
		return await this.withTimeout(this.resolveTimeoutMs(params.instance) * 3, undefined, async signal => {
			const cached = this.getClient(url, params.authToken);
			return await this.loadTools(cached, signal, true);
		});
	}

	/** 测试与发送路径共用：检索并按预算截断。失败抛 AgentKnowledgeError。 */
	@bindThis
	public async search(params: { instance: MiMeta; source: AgentKnowledgeConfig; query: string; signal?: AbortSignal; timeoutMs?: number }): Promise<AgentKnowledgeItem[]> {
		const url = await this.assertUrl(params.source.url ?? '');
		const timeoutMs = params.timeoutMs ?? this.resolveTimeoutMs(params.instance);
		const items = await this.withTimeout(timeoutMs, params.signal, async signal => {
			const cached = this.getClient(url, params.source.authToken);
			const tools = await this.loadTools(cached, signal, false);
			const tool = tools.find(t => t.name === params.source.toolName);
			if (tool == null) throw new AgentKnowledgeError('TOOL_NOT_FOUND', `Tool not found: ${params.source.toolName}`);
			const args = buildSearchArguments(tool, params.query);
			if (args == null) throw new AgentKnowledgeError('BAD_TOOL_SCHEMA', 'Tool has no string parameter for the query');
			const result = await cached.client.callTool(tool.name, args, signal);
			if (result.isError === true) throw new AgentKnowledgeError('TOOL_ERROR', 'Tool returned an error');
			const parsed = parseSearchResult(result);
			if (parsed.needFetch.length === 0) return parsed.items;
			if (!tools.some(t => t.name === 'fetch')) return [];
			const fetched = await Promise.all(parsed.needFetch.map(async ref => {
				const r = await cached.client.callTool('fetch', { id: ref.id }, signal).catch(() => null);
				return r == null || r.isError === true ? null : parseFetchResult(r, ref.title);
			}));
			return fetched.filter((x): x is AgentKnowledgeItem => x != null);
		});
		const maxTokens = Math.max(100, Math.min(8000, Math.trunc(params.source.maxTokens)));
		return fitKnowledgeItemsToBudget(
			items,
			maxTokens,
			text => this.agentTokenService.countUnifiedTokens(text),
			(text, limit) => this.agentTokenService.truncateTextToTokenLimit(text, limit),
		);
	}

	private async assertUrl(raw: string): Promise<string> {
		try {
			return (await assertSafeLlmHttpsUrl(raw)).href;
		} catch (e) {
			if (e instanceof UnsafeLlmUrlError) throw new AgentKnowledgeError('INVALID_URL', describeUnsafeLlmUrlReason(e.reason));
			throw e;
		}
	}

	private getClient(url: string, authToken: string | null): CachedClient {
		const key = `${url}\n${authToken ?? ''}`;
		let cached = this.clients.get(key);
		if (cached == null) {
			if (this.clients.size >= CLIENT_CACHE_MAX) {
				const oldest = this.clients.keys().next().value;
				if (oldest !== undefined) this.clients.delete(oldest);
			}
			cached = {
				client: new McpHttpClient(url, authToken, { name: 'misskey-agents', version: this.config.version }),
				tools: null,
				toolsAt: 0,
			};
			this.clients.set(key, cached);
		}
		return cached;
	}

	private async loadTools(cached: CachedClient, signal: AbortSignal, force: boolean): Promise<McpTool[]> {
		if (!force && cached.tools != null && Date.now() - cached.toolsAt < TOOL_CACHE_TTL_MS) return cached.tools;
		const tools = await cached.client.listTools(signal);
		cached.tools = tools;
		cached.toolsAt = Date.now();
		return tools;
	}

	private async withTimeout<T>(timeoutMs: number, external: AbortSignal | undefined, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
		const ac = new AbortController();
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			ac.abort();
		}, timeoutMs);
		const onExternal = () => ac.abort();
		if (external) {
			if (external.aborted) ac.abort();
			else external.addEventListener('abort', onExternal, { once: true });
		}
		try {
			return await run(ac.signal);
		} catch (e) {
			if (timedOut) throw new AgentKnowledgeError('TIMEOUT', `Knowledge source timed out after ${timeoutMs}ms`);
			if (e instanceof AgentKnowledgeError) throw e;
			if (e instanceof McpClientError) throw new AgentKnowledgeError('UPSTREAM', e.message);
			throw e;
		} finally {
			clearTimeout(timer);
			external?.removeEventListener('abort', onExternal);
		}
	}
}
