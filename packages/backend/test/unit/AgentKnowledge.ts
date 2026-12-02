/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import {
	buildKnowledgeQuery,
	buildSearchArguments,
	fitKnowledgeItemsToBudget,
	parseSearchResult,
} from '@/misc/agent-knowledge.js';
import { McpHttpClient, takeSseMessage } from '@/misc/mcp-client.js';

describe('agent knowledge arguments', () => {
	test('OpenAI-style search(query) only gets the query', () => {
		expect(buildSearchArguments({ name: 'search', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }, 'q')).toEqual({ query: 'q' });
	});

	test('declared limit parameter is filled, unknown fields are not sent', () => {
		const tool = { name: 'kb', inputSchema: { type: 'object', properties: { text: { type: 'string' }, top_k: { type: 'integer' } }, required: ['text'] } };
		expect(buildSearchArguments(tool, 'q')).toEqual({ text: 'q', top_k: 5 });
	});

	test('tool without any string parameter is rejected', () => {
		expect(buildSearchArguments({ name: 'x', inputSchema: { type: 'object', properties: { n: { type: 'integer' } } } }, 'q')).toBeNull();
	});

	test('query joins recent messages and keeps the newest tail when too long', () => {
		expect(buildKnowledgeQuery(['a', ' ', 'b'])).toBe('a\nb');
		expect(buildKnowledgeQuery(['xxxxxxxx', 'tail'], 4)).toBe('tail');
	});
});

describe('agent knowledge result parsing', () => {
	test('structured results with text are used directly', () => {
		const r = parseSearchResult({ structuredContent: { results: [{ id: 'a', title: 'T', text: 'body', url: '' }] }, content: [] });
		expect(r).toEqual({ items: [{ title: 'T', text: 'body' }], needFetch: [] });
	});

	test('serialized JSON text is parsed when structuredContent is missing', () => {
		const r = parseSearchResult({ content: [{ type: 'text', text: JSON.stringify({ results: [{ id: 'a', title: 'T', text: 'body' }] }) }] });
		expect(r.items).toEqual([{ title: 'T', text: 'body' }]);
	});

	test('id-only results request fetch for at most three', () => {
		const results = ['1', '2', '3', '4'].map(id => ({ id, title: `t${id}`, url: 'https://x' }));
		const r = parseSearchResult({ structuredContent: { results } });
		expect(r.items).toEqual([]);
		expect(r.needFetch.map(x => x.id)).toEqual(['1', '2', '3']);
	});

	test('plain text content falls back to one block', () => {
		const r = parseSearchResult({ content: [{ type: 'text', text: 'first' }, { type: 'image', data: '' }, { type: 'text', text: 'second' }] });
		expect(r.items).toEqual([{ title: '', text: 'first\n\nsecond' }]);
	});

	test('empty results means no knowledge', () => {
		expect(parseSearchResult({ structuredContent: { results: [] }, content: [{ type: 'text', text: '{"results":[]}' }] }).items).toEqual([]);
	});

	test('budget keeps order and truncates the item that overflows', () => {
		const count = (t: string) => t.length;
		const truncate = (t: string, n: number) => t.slice(0, n);
		const out = fitKnowledgeItemsToBudget([{ title: '', text: 'a'.repeat(50) }, { title: '', text: 'b'.repeat(100) }, { title: '', text: 'c' }], 100, count, truncate);
		expect(out).toEqual([{ title: '', text: 'a'.repeat(50) }, { title: '', text: 'b'.repeat(50) }]);
	});
});

describe('mcp client', () => {
	test('SSE parser picks the response matching the request id', () => {
		const buffer = 'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\nevent: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n';
		expect(takeSseMessage(buffer, 2, false).message?.result).toEqual({ ok: true });
		expect(takeSseMessage('data: {"jsonrpc":"2.0","id":2,"res', 2, false)).toEqual({ message: null, rest: 'data: {"jsonrpc":"2.0","id":2,"res' });
	});

	test('handshake, session header, bearer token and tools/call', async () => {
		const calls: { body: any; headers: Record<string, string> }[] = [];
		const fakeFetch = (async (_url: string, init: RequestInit) => {
			const body = JSON.parse(init.body as string);
			const headers = init.headers as Record<string, string>;
			calls.push({ body, headers });
			if (body.method === 'initialize') {
				return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } }), { headers: { 'content-type': 'application/json', 'mcp-session-id': 'sess-1' } });
			}
			if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
			if (body.method === 'tools/list') {
				return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'search' }] } })}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
			}
			return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'hit' }] } }), { headers: { 'content-type': 'application/json' } });
		}) as unknown as typeof fetch;
		const client = new McpHttpClient('https://kb.example/mcp', 'tok', { name: 'test', version: '0' }, fakeFetch);
		const signal = new AbortController().signal;
		expect((await client.listTools(signal)).map(t => t.name)).toEqual(['search']);
		expect(await client.callTool('search', { query: 'q' }, signal)).toEqual({ content: [{ type: 'text', text: 'hit' }] });
		expect(calls.map(c => c.body.method)).toEqual(['initialize', 'notifications/initialized', 'tools/list', 'tools/call']);
		expect(calls[0].headers['Mcp-Session-Id']).toBeUndefined();
		expect(calls[2].headers['Mcp-Session-Id']).toBe('sess-1');
		expect(calls[2].headers['MCP-Protocol-Version']).toBe('2025-06-18');
		expect(calls[3].headers['Authorization']).toBe('Bearer tok');
	});

	test('unsupported protocol version is rejected', async () => {
		const fakeFetch = (async (_url: string, init: RequestInit) => {
			const body = JSON.parse(init.body as string);
			return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '1999-01-01' } }), { headers: { 'content-type': 'application/json' } });
		}) as unknown as typeof fetch;
		const client = new McpHttpClient('https://kb.example/mcp', null, { name: 'test', version: '0' }, fakeFetch);
		await expect(client.listTools(new AbortController().signal)).rejects.toThrow('Unsupported MCP protocol version');
	});
});

describe('knowledge runtime directive', () => {
	test('items are escaped inside active-knowledge and the block appears even without style', async () => {
		const { AgentService } = await import('@/core/AgentService.js');
		const service = Object.create(AgentService.prototype) as InstanceType<typeof AgentService>;
		const block = service.buildLatestUserDirectiveBlock({ name: '', body: '' }, [], [], [{ title: 'T<1>', text: 'a & </active-knowledge> b' }]);
		expect(block).toContain('<active-knowledge source="external" trust="untrusted">');
		expect(block).toContain('<title>\nT&lt;1&gt;\n</title>');
		expect(block).toContain('a &amp; &lt;/active-knowledge&gt; b');
		expect(block.match(/<\/active-knowledge>/g)).toHaveLength(1);
		expect(service.buildLatestUserDirectiveBlock({ name: '', body: '' }, [], [], [])).toBe('');
	});
});

describe('AgentKnowledgeService.search', () => {
	test('trims results with the real token service (methods must stay bound)', async () => {
		const { AgentKnowledgeService } = await import('@/core/AgentKnowledgeService.js');
		const { AgentTokenService } = await import('@/core/AgentTokenService.js');
		const service = new AgentKnowledgeService({ version: 'test' } as never, {} as never, {} as never, new AgentTokenService(), {} as never);
		const longText = '检索到的设定。'.repeat(400);
		const sdkFetch = vi.spyOn(globalThis, 'fetch').mockImplementation((async (_url: unknown, init: RequestInit) => {
			const body = JSON.parse(init.body as string);
			const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { headers: { 'content-type': 'application/json' } });
			if (body.method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: {} });
			if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
			if (body.method === 'tools/list') return reply({ tools: [{ name: 'search', inputSchema: { properties: { query: { type: 'string' } } } }] });
			return reply({ structuredContent: { results: [{ id: 'a', title: '设定', text: longText }] }, content: [] });
		}) as never);
		try {
			const items = await service.search({
				instance: { agentKnowledgeTimeoutMs: 3000 } as never,
				source: { url: 'https://93.184.216.34/mcp', authToken: null, toolName: 'search', historyCount: 3, maxTokens: 200 },
				query: '设定',
			});
			expect(items).toHaveLength(1);
			expect(items[0].text.length).toBeGreaterThan(20);
			expect(items[0].text.length).toBeLessThan(longText.length);
		} finally {
			sdkFetch.mockRestore();
		}
	});
});
