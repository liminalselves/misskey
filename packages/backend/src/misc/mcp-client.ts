/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 最小 MCP 客户端（Streamable HTTP 传输，仅 tools/list 与 tools/call）。
 * 协议版本按 2025-11-25 发起初始化握手，接受服务器回报的任一受支持旧版本；
 * 响应既可能是 application/json，也可能是 text/event-stream（取与请求 id 匹配的那条消息）。
 */

export const MCP_LATEST_PROTOCOL_VERSION = '2025-11-25';
export const MCP_SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_TOOL_LIST_PAGES = 5;

export type McpTool = {
	name: string;
	title?: string;
	description?: string;
	inputSchema?: Record<string, unknown>;
};

export type McpCallToolResult = {
	content?: unknown[];
	structuredContent?: unknown;
	isError?: boolean;
};

export type McpClientErrorKind = 'http' | 'protocol' | 'timeout' | 'aborted' | 'too_large';

export class McpClientError extends Error {
	constructor(public readonly kind: McpClientErrorKind, message: string) {
		super(message);
	}
}

type JsonRpcResponse = {
	jsonrpc: '2.0';
	id?: number | string | null;
	result?: unknown;
	error?: { code: number; message: string };
};

export class McpHttpClient {
	private sessionId: string | null = null;
	private protocolVersion: string = MCP_LATEST_PROTOCOL_VERSION;
	private initPromise: Promise<void> | null = null;
	private nextId = 1;

	constructor(
		private readonly url: string,
		private readonly authToken: string | null,
		private readonly clientInfo: { name: string; version: string },
		private readonly fetchImpl: typeof fetch = fetch,
	) {}

	public async listTools(signal: AbortSignal): Promise<McpTool[]> {
		const tools: McpTool[] = [];
		let cursor: string | undefined;
		for (let page = 0; page < MAX_TOOL_LIST_PAGES; page++) {
			const result = await this.request('tools/list', cursor ? { cursor } : {}, signal) as { tools?: unknown; nextCursor?: unknown };
			if (Array.isArray(result.tools)) {
				for (const t of result.tools) {
					if (t != null && typeof t === 'object' && typeof (t as McpTool).name === 'string') tools.push(t as McpTool);
				}
			}
			if (typeof result.nextCursor !== 'string' || result.nextCursor === '') break;
			cursor = result.nextCursor;
		}
		return tools;
	}

	public async callTool(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<McpCallToolResult> {
		const result = await this.request('tools/call', { name, arguments: args }, signal);
		if (result == null || typeof result !== 'object') throw new McpClientError('protocol', 'tools/call returned no result object');
		return result as McpCallToolResult;
	}

	private async request(method: string, params: Record<string, unknown>, signal: AbortSignal): Promise<unknown> {
		await this.ensureInitialized(signal);
		try {
			return await this.rpc(method, params, signal);
		} catch (e) {
			// 会话被服务器回收（404 + 曾持有 session id）：重新握手一次后重试
			if (e instanceof McpClientError && e.kind === 'http' && e.message.startsWith('HTTP 404') && this.sessionId != null) {
				this.sessionId = null;
				this.initPromise = null;
				await this.ensureInitialized(signal);
				return await this.rpc(method, params, signal);
			}
			throw e;
		}
	}

	private ensureInitialized(signal: AbortSignal): Promise<void> {
		if (this.initPromise == null) {
			this.initPromise = this.initialize(signal).catch(e => {
				this.initPromise = null;
				throw e;
			});
		}
		return this.initPromise;
	}

	private async initialize(signal: AbortSignal): Promise<void> {
		const result = await this.rpc('initialize', {
			protocolVersion: MCP_LATEST_PROTOCOL_VERSION,
			capabilities: {},
			clientInfo: this.clientInfo,
		}, signal, true) as { protocolVersion?: unknown; capabilities?: { tools?: unknown } };
		const version = typeof result.protocolVersion === 'string' ? result.protocolVersion : '';
		if (!(MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(version)) {
			throw new McpClientError('protocol', `Unsupported MCP protocol version: ${version || '(none)'}`);
		}
		this.protocolVersion = version;
		await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' }, signal, false);
	}

	private async rpc(method: string, params: Record<string, unknown>, signal: AbortSignal, isInit = false): Promise<unknown> {
		const id = this.nextId++;
		const res = await this.post({ jsonrpc: '2.0', id, method, params }, signal, isInit);
		const message = await readJsonRpcResponse(res, id, signal);
		if (message.error) throw new McpClientError('protocol', `${method} failed: ${message.error.code} ${truncate(String(message.error.message ?? ''), 300)}`);
		if (message.result == null || typeof message.result !== 'object') throw new McpClientError('protocol', `${method} returned no result`);
		return message.result;
	}

	private async post(body: unknown, signal: AbortSignal, isInit: boolean): Promise<Response> {
		const headers: Record<string, string> = {
			'Content-Type': 'application/json',
			'Accept': 'application/json, text/event-stream',
		};
		if (!isInit) headers['MCP-Protocol-Version'] = this.protocolVersion;
		if (this.sessionId != null) headers['Mcp-Session-Id'] = this.sessionId;
		if (this.authToken) headers['Authorization'] = `Bearer ${this.authToken}`;
		let res: Response;
		try {
			res = await this.fetchImpl(this.url, {
				method: 'POST',
				// 禁止跟随重定向：校验过的 URL 经 302 跳向内网即构成 SSRF 旁路
				redirect: 'error',
				headers,
				body: JSON.stringify(body),
				signal,
			});
		} catch (e) {
			if (signal.aborted) throw abortError(signal);
			throw new McpClientError('http', `Request failed: ${e instanceof Error ? e.message : String(e)}`);
		}
		if (isInit) {
			const sid = res.headers.get('mcp-session-id');
			if (sid) this.sessionId = sid;
		}
		if (!res.ok) {
			await res.body?.cancel().catch(() => {});
			throw new McpClientError('http', `HTTP ${res.status}`);
		}
		return res;
	}
}

function abortError(signal: AbortSignal): McpClientError {
	const reason = signal.reason;
	if (reason instanceof McpClientError) return reason;
	return new McpClientError('aborted', 'Request aborted');
}

function truncate(s: string, n: number): string {
	return s.length > n ? `${s.slice(0, n)}…` : s;
}

async function readJsonRpcResponse(res: Response, id: number, signal: AbortSignal): Promise<JsonRpcResponse> {
	const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
	if (res.body == null) throw new McpClientError('protocol', 'Empty response body');
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let total = 0;
	let buffer = '';
	const isSse = contentType.includes('text/event-stream');
	try {
		while (true) {
			if (signal.aborted) throw abortError(signal);
			const { done, value } = await reader.read();
			if (value) {
				total += value.byteLength;
				if (total > MAX_RESPONSE_BYTES) throw new McpClientError('too_large', 'Response too large');
				buffer += decoder.decode(value, { stream: true });
			}
			if (isSse) {
				const found = takeSseMessage(buffer, id, done);
				if (found.message) return found.message;
				buffer = found.rest;
			}
			if (done) break;
		}
	} finally {
		reader.cancel().catch(() => {});
	}
	if (isSse) throw new McpClientError('protocol', 'Event stream ended without a response');
	return pickJsonRpcResponse(parseJson(buffer), id);
}

/** 从已缓冲的 SSE 文本中取出与 id 匹配的 JSON-RPC 响应；未完结的尾部事件留待下一块数据。 */
export function takeSseMessage(buffer: string, id: number, done: boolean): { message: JsonRpcResponse | null; rest: string } {
	const normalized = buffer.replace(/\r\n?/g, '\n');
	const events = normalized.split('\n\n');
	const rest = done ? '' : events.pop() ?? '';
	for (const event of events) {
		const data = event.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).replace(/^ /, '')).join('\n');
		if (data === '') continue;
		let parsed: unknown;
		try {
			parsed = JSON.parse(data);
		} catch {
			continue;
		}
		const message = matchResponse(parsed, id);
		if (message) return { message, rest: '' };
	}
	return { message: null, rest };
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		throw new McpClientError('protocol', 'Response is not valid JSON');
	}
}

function pickJsonRpcResponse(parsed: unknown, id: number): JsonRpcResponse {
	const message = matchResponse(parsed, id);
	if (!message) throw new McpClientError('protocol', 'No JSON-RPC response matching the request id');
	return message;
}

function matchResponse(parsed: unknown, id: number): JsonRpcResponse | null {
	const list = Array.isArray(parsed) ? parsed : [parsed];
	for (const item of list) {
		if (item != null && typeof item === 'object' && (item as JsonRpcResponse).id === id && ('result' in item || 'error' in item)) {
			return item as JsonRpcResponse;
		}
	}
	return null;
}
