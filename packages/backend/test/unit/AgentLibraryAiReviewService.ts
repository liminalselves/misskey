/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	buildLibraryReviewContent,
	mapDecisionToLibraryReviewSuggestion,
	parseOpenAiLibraryReviewSuggestion,
} from '@/core/AgentLibraryAiReviewService.js';
import { AgentExternalAuditService } from '@/core/AgentExternalAuditService.js';
import type { MiAgentCharacter } from '@/models/AgentCharacter.js';
import type { MiAgentDialogueStyle } from '@/models/AgentDialogueStyle.js';
import type { MiAgentExternalAuditModel, MiMeta } from '@/models/Meta.js';
import { serializeReviewAiSuggestion } from '@/server/api/endpoints/admin/agents/governance/_utils.js';

vi.mock('@/misc/validate-llm-endpoint-url.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@/misc/validate-llm-endpoint-url.js')>();
	return {
		...actual,
		assertSafeLlmHttpsUrl: vi.fn(async (raw: string) => new URL(raw)),
	};
});

const { AgentLibraryAiReviewService } = await import('@/core/AgentLibraryAiReviewService.js');
const { default: CharacterPublish } = await import('@/server/api/endpoints/agents/characters/publish.js');
const { default: StylePublish } = await import('@/server/api/endpoints/agents/styles/publish.js');
const { default: GovernanceSummary } = await import('@/server/api/endpoints/admin/agents/governance/summary.js');
const { default: SetAutoAi } = await import('@/server/api/endpoints/admin/agents/governance/review/set-auto-ai.js');
const { default: AiReviewEndpoint } = await import('@/server/api/endpoints/admin/agents/governance/review/ai-review.js');
const { default: ReviewList } = await import('@/server/api/endpoints/admin/agents/governance/review/list.js');
const { default: ReviewDetail } = await import('@/server/api/endpoints/admin/agents/governance/review/detail.js');

function createAgentServiceStub() {
	return {
		assertAgentsEnabled: vi.fn(),
		assertAgentCharacterNotModerationBanned: vi.fn((c: MiAgentCharacter) => {
			if (c.moderationBanned) {
				const err = new Error('This character has been suspended by moderators.') as Error & { code: string };
				err.code = 'AGENT_CHARACTER_MODERATION_BANNED';
				throw err;
			}
		}),
		isCharacterContentUnchangedFromPublished: vi.fn(() => false),
		isStyleContentUnchangedFromPublished: vi.fn(() => false),
		syncCharacterListedFlag: vi.fn(),
		syncStyleListedFlag: vi.fn(),
		exampleTurnsFromStored: vi.fn((raw: string) => {
			if (!raw) return [];
			try {
				const parsed = JSON.parse(raw) as { turns?: Array<{ role: 'user' | 'assistant'; content: string }> };
				return Array.isArray(parsed.turns) ? parsed.turns : [];
			} catch {
				return [];
			}
		}),
		normalizeWorldbookEntries: vi.fn((raw: unknown) => Array.isArray(raw) ? raw : []),
		normalizeRules: vi.fn((raw: unknown) => Array.isArray(raw) ? raw : []),
		normalizeRegexRules: vi.fn((raw: unknown) => Array.isArray(raw) ? raw : []),
		parseCharacterSnapshot: vi.fn(() => null),
		parseStyleSnapshot: vi.fn(() => null),
	};
}

function makeCharacter(overrides: Partial<MiAgentCharacter> = {}): MiAgentCharacter {
	return {
		id: 'char1',
		createdAt: new Date('2026-12-01T00:00:00.000Z'),
		updatedAt: new Date('2026-12-01T00:00:00.000Z'),
		userId: 'user1',
		user: null,
		name: '测试角色',
		summary: '温柔可靠的助手',
		personality: '理性而温和',
		background: '来自星海图书馆',
		speakingStyle: '简练礼貌',
		greeting: '你好，有什么可以帮您？',
		exampleDialogue: JSON.stringify({ v: 1, turns: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好！' }] }),
		forbiddenBehavior: '不要编造事实',
		worldbook: [{ id: 'wb1', title: '图书馆', content: '藏有万卷书', keywords: ['书'], triggerMode: 'keyword', priority: 10, enabled: true, revision: 1 }],
		regexRules: [],
		rules: [{ id: 'r1', name: '礼貌回复', content: '保持礼貌', disabledContent: '', description: '基础规则', type: 'persistent', defaultEnabled: true }],
		draftRevision: 3,
		isPublished: false,
		reviewStatus: 'pending',
		publishedVersion: null,
		publishedSnapshot: null,
		reviewRejectReason: null,
		reviewRejectMessage: null,
		reviewInternalNote: null,
		avatarFileId: null,
		referenceImageFileId: null,
		referenceImageFileIds: [],
		moderationBanned: false,
		promptOpenSourced: false,
		stickers: [{ key: 'wave', fileId: 'file1', description: '挥手打招呼' }],
		reviewAiSuggestion: null,
		...overrides,
	};
}

function makeStyle(overrides: Partial<MiAgentDialogueStyle> = {}): MiAgentDialogueStyle {
	return {
		id: 'style1',
		createdAt: new Date('2026-12-01T00:00:00.000Z'),
		updatedAt: new Date('2026-12-01T00:00:00.000Z'),
		userId: 'user1',
		user: null,
		name: '古风文风',
		body: '用典雅书面语对话。',
		summary: '古风叙述',
		isPublished: false,
		reviewStatus: 'pending',
		publishedVersion: null,
		publishedSnapshot: null,
		reviewRejectReason: null,
		reviewRejectMessage: null,
		reviewInternalNote: null,
		draftRevision: 2,
		promptOpenSourced: true,
		reviewAiSuggestion: null,
		...overrides,
	};
}

function makeMeta(models: MiAgentExternalAuditModel[], overrides: Partial<MiMeta> = {}): MiMeta {
	return {
		agentExternalAuditEnabled: false,
		agentReviewAutoAiEnabled: true,
		agentExternalAuditTimeoutMs: 5000,
		agentExternalAuditSystemPrompt: null,
		agentExternalAuditRules: [
			{ id: 'violence', name: '暴力伤害', reason: '内容包含暴力指导', criteria: '提供暴力方法', enabled: true },
		],
		agentExternalAuditOtherRule: { reason: '其他高风险内容', criteria: '其他明显高风险' },
		agentExternalAuditModels: models,
		agentReviewTriggerRules: [],
		...overrides,
	} as MiMeta;
}

function createRepoMock<T extends { id: string; reviewStatus: string; draftRevision: number; reviewAiSuggestion: unknown }>(row: T | null) {
	const updates: Array<{ set: Record<string, unknown>; wheres: Array<[string, Record<string, unknown>]> }> = [];
	const repo = {
		findOneBy: vi.fn(async () => row),
		createQueryBuilder: vi.fn(() => {
			const record = { set: {} as Record<string, unknown>, wheres: [] as Array<[string, Record<string, unknown>]> };
			const qb = {
				update: vi.fn(() => qb),
				set: vi.fn((vals: Record<string, unknown>) => {
					record.set = vals;
					return qb;
				}),
				where: vi.fn((sql: string, params: Record<string, unknown>) => {
					record.wheres.push([sql, params]);
					return qb;
				}),
				andWhere: vi.fn((sql: string, params: Record<string, unknown>) => {
					record.wheres.push([sql, params]);
					return qb;
				}),
				execute: vi.fn(async () => {
					updates.push(record);
					if (row && record.set.reviewAiSuggestion !== undefined) {
						const expectedStatus = record.wheres.find(([, p]) => 'reviewStatus' in p)?.[1].reviewStatus;
						const expectedRev = record.wheres.find(([, p]) => 'draftRevision' in p)?.[1].draftRevision;
						const previous = record.wheres.find(([, p]) => 'previousSuggestion' in p)?.[1].previousSuggestion;
						const stored = row.reviewAiSuggestion == null ? null : JSON.stringify(row.reviewAiSuggestion);
						if (row.reviewStatus === expectedStatus && row.draftRevision === expectedRev && previous === stored) {
							row.reviewAiSuggestion = record.set.reviewAiSuggestion;
							return { affected: 1 };
						}
					}
					return { affected: 0 };
				}),
			};
			return qb;
		}),
	};
	return { repo, updates };
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('AgentLibraryAiReviewService helpers', () => {
	test('formats character and style review content cleanly', () => {
		const agentService = createAgentServiceStub();
		const charContent = buildLibraryReviewContent(agentService as never, 'character', makeCharacter());
		expect(charContent).toContain('[角色名称]\n测试角色');
		expect(charContent).toContain('[世界书]\n- 图书馆 [keyword] 关键词: 书');
		expect(charContent).toContain('[行为规则]\n- 礼貌回复 [persistent]');
		expect(charContent).toContain('[专属表情包描述]\n- wave: 挥手打招呼');

		const styleContent = buildLibraryReviewContent(agentService as never, 'style', makeStyle());
		expect(styleContent).toContain('[条目类型] 对话文风');
		expect(styleContent).toContain('[文风正文]\n用典雅书面语对话。');
	});

	test('parses OpenAI JSON response, preserves detailed summary, and caps excessively long summary at 2000 chars', () => {
		const detailedSummary = '整体是群像科幻角色扮演设定，叙事规则与世界观较完整。'.repeat(10);
		const parsedDetailed = parseOpenAiLibraryReviewSuggestion(`分析如下：\n{"riskLevel":"medium","recommendation":"caution","summary":"${detailedSummary}","matchedRules":["暴力伤害","暴力伤害",""]}`);
		expect(parsedDetailed).not.toBeNull();
		expect(parsedDetailed!.riskLevel).toBe('medium');
		expect(parsedDetailed!.recommendation).toBe('caution');
		expect(parsedDetailed!.summary).toBe(detailedSummary);
		expect(parsedDetailed!.matchedRules).toEqual(['暴力伤害']);

		const excessiveSummary = '风险提示：'.repeat(500);
		const parsedExcessive = parseOpenAiLibraryReviewSuggestion(`{"riskLevel":"high","recommendation":"reject_suggested","summary":"${excessiveSummary}","matchedRules":[]}`);
		expect(parsedExcessive).not.toBeNull();
		expect(parsedExcessive!.summary).not.toBeNull();
		expect(parsedExcessive!.summary!.length).toBeLessThanOrEqual(2000);
		expect(parsedExcessive!.summary!.endsWith('...')).toBe(true);
	});

	test('maps decision allow and block with confidence thresholds', () => {
		const allow = mapDecisionToLibraryReviewSuggestion({
			action: 'allow', ruleId: null, category: null, reason: null, confidence: 0.95,
		});
		expect(allow).toMatchObject({ riskLevel: 'low', recommendation: 'approve_suggested', matchedRules: [] });
		expect(allow.summary).toContain('95%');

		const medium = mapDecisionToLibraryReviewSuggestion({
			action: 'block', ruleId: 'violence', category: '暴力伤害', reason: '疑似擦边', confidence: 0.65,
		});
		expect(medium).toMatchObject({ riskLevel: 'medium', recommendation: 'caution', matchedRules: ['暴力伤害'] });
		expect(medium.summary).toContain('65%');

		const high = mapDecisionToLibraryReviewSuggestion({
			action: 'block', ruleId: 'violence', category: '暴力伤害', reason: '明确违规', confidence: 0.92,
		});
		expect(high).toMatchObject({ riskLevel: 'high', recommendation: 'reject_suggested', matchedRules: ['暴力伤害'] });
		expect(high.summary).toContain('92%');
	});

	test('serializeReviewAiSuggestion returns null on stale draftRevision', () => {
		const suggestion = {
			status: 'completed' as const,
			draftRevision: 2,
			recommendation: 'approve_suggested' as const,
			riskLevel: 'low' as const,
			summary: 'ok',
			matchedRules: [],
			modelId: 'm1',
			modelName: 'M1',
			provider: 'openai',
			errorMessage: null,
			reviewedAt: '2026-12-07T00:00:00.000Z',
		};
		expect(serializeReviewAiSuggestion(suggestion, 2)).toEqual(suggestion);
		expect(serializeReviewAiSuggestion(suggestion, 3)).toBeNull();
	});
});

describe('AgentLibraryAiReviewService execution and failover', () => {
	function setupOpenAiReview() {
		const meta = makeMeta([
			{ id: 'm1', name: 'OpenAI', provider: 'openai', apiModelName: 'audit-model', baseUrl: 'https://api.example.com/v1', apiKey: 'k1', priority: 1, enabled: true },
		]);
		const row = makeCharacter();
		const service = new AgentLibraryAiReviewService(
			createRepoMock(row).repo as never,
			createRepoMock(null).repo as never,
			{ fetch: vi.fn(async () => meta) } as never,
			createAgentServiceStub() as never,
			new AgentExternalAuditService({} as never, {} as never, {} as never, {} as never),
		);
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected audit request'));
		return { meta, row, fetchSpy, run: () => service.runManualReview({ kind: 'character', targetId: row.id }) };
	}

	test('persists manual review progress before contacting the model and only runs one request for the same draft', async () => {
		const { row, fetchSpy, run } = setupOpenAiReview();
		let complete!: (response: Response) => void;
		fetchSpy.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));

		const first = run();
		const duplicate = run();
		await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
		const packed = serializeReviewAiSuggestion(row.reviewAiSuggestion, row.draftRevision);
		expect(packed).toMatchObject({ status: 'pending', draftRevision: row.draftRevision });
		expect(packed).not.toHaveProperty('pendingUntil');
		await expect(duplicate).resolves.toEqual(packed);
		await expect(run()).resolves.toEqual(packed);
		complete(Response.json({ choices: [{ message: { content: '{"riskLevel":"low"}' } }] }));
		await expect(first).resolves.toMatchObject({ status: 'completed' });
		expect(row.reviewAiSuggestion?.status).toBe('completed');
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	test('displays expired progress as retryable and does not let the old task overwrite the retry', async () => {
		const { row, fetchSpy, run } = setupOpenAiReview();
		let complete!: (response: Response) => void;
		fetchSpy.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
		const first = run();
		await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
		vi.spyOn(Date, 'now').mockReturnValue(row.reviewAiSuggestion!.pendingUntil!);
		expect(serializeReviewAiSuggestion(row.reviewAiSuggestion, row.draftRevision)).toMatchObject({ status: 'failed' });

		fetchSpy.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"riskLevel":"high"}' } }] }));
		const second = await run();
		expect(second).toMatchObject({ status: 'completed', riskLevel: 'high' });
		complete(Response.json({ choices: [{ message: { content: '{"riskLevel":"low"}' } }] }));
		await expect(first).resolves.toEqual(second);
		expect(row.reviewAiSuggestion).toEqual(second);
	});

	test('retries a reasoning-only completion truncated by the token limit and persists the final review', async () => {
		const { row, fetchSpy, run } = setupOpenAiReview();
		fetchSpy
			.mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: 'length', message: {
				content: null,
				reasoning_content: '{"riskLevel":"low","recommendation":"approve_suggested"}',
			} }] }))
			.mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: 'stop', message: {
				content: '{"riskLevel":"high","recommendation":"reject_suggested","summary":"最终审核建议"}',
			} }] }));

		const result = await run();
		expect(result).toMatchObject({ status: 'completed', modelId: 'm1', recommendation: 'reject_suggested', summary: '最终审核建议' });
		expect(row.reviewAiSuggestion).toEqual(result);
		expect(fetchSpy).toHaveBeenCalledTimes(2);
		const [[firstUrl, first], [retryUrl, retry]] = fetchSpy.mock.calls;
		expect(retryUrl).toBe(firstUrl);
		const firstBody = JSON.parse(String(first?.body));
		const retryBody = JSON.parse(String(retry?.body));
		expect(retryBody.max_tokens).toBeGreaterThan(firstBody.max_tokens);
		expect(retryBody).toEqual({ ...firstBody, max_tokens: retryBody.max_tokens });
		expect(retry?.signal).toBe(first?.signal);
	});

	test.each([false, true])('limits retry to one and preserves fallback (backup enabled: %s)', async (withBackup) => {
		const { meta, fetchSpy, run } = setupOpenAiReview();
		const backupUrl = 'https://audit.example.com/v1/systemone';
		if (withBackup) {
			meta.agentExternalAuditModels.push({ id: 'm2', name: 'JEV Backup', provider: 'jev-decision', apiModelName: 'jev', baseUrl: backupUrl, apiKey: 'k2', priority: 2, enabled: true });
		}
		const lengthResponse = () => Response.json({ choices: [{ finish_reason: 'length', message: { content: '{"riskLevel":' } }] });
		fetchSpy
			.mockResolvedValueOnce(lengthResponse())
			.mockResolvedValueOnce(lengthResponse())
			.mockResolvedValueOnce(Response.json({ answers: { content_safety: { choice: 'allow', confidence: 0.95 } } }));

		await expect(run()).resolves.toMatchObject(withBackup
			? { status: 'completed', modelId: 'm2' }
			: { status: 'failed', errorMessage: 'AI review model reached its output token limit before completing the review.' });
		expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([
			'https://api.example.com/v1/chat/completions',
			'https://api.example.com/v1/chat/completions',
			...(withBackup ? [backupUrl] : []),
		]);
	});

	test.each([
		{ payload: null, errorMessage: 'AI review model returned no final response text.' },
		{ payload: { choices: [{ finish_reason: 'stop', message: { content: ' ', reasoning_content: '{"riskLevel":"low"}' } }] }, errorMessage: 'AI review model returned no final response text.' },
		{ payload: { choices: [{ finish_reason: 'content_filter', message: { content: null } }] }, errorMessage: 'AI review model filtered or refused the response.' },
		{ payload: { choices: [{ finish_reason: 'stop', message: { content: null, refusal: 'private upstream details' } }] }, errorMessage: 'AI review model filtered or refused the response.' },
	])('reports $errorMessage without retrying', async ({ payload, errorMessage }) => {
		const { fetchSpy, run } = setupOpenAiReview();
		fetchSpy.mockResolvedValueOnce(Response.json(payload));

		await expect(run()).resolves.toMatchObject({ status: 'failed', recommendation: null, errorMessage });
		expect(fetchSpy).toHaveBeenCalledTimes(1);
	});

	test('shares the model timeout across the initial request and retry', async () => {
		const { meta, fetchSpy, run } = setupOpenAiReview();
		meta.agentExternalAuditTimeoutMs = 1000;
		vi.useFakeTimers();
		try {
			fetchSpy
				.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => {
					resolve(Response.json({ choices: [{ finish_reason: 'length', message: { content: null } }] }));
				}, 800)))
				.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
					const signal = init?.signal;
					signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
				}));
			const result = run();
			await vi.advanceTimersByTimeAsync(800);
			expect(fetchSpy).toHaveBeenCalledTimes(2);
			await vi.advanceTimersByTimeAsync(200);
			expect(fetchSpy.mock.calls[1][1]?.signal?.aborted).toBe(true);
			await expect(result).resolves.toMatchObject({ status: 'failed', errorMessage: 'Request timed out after 1000ms' });
		} finally {
			vi.useRealTimers();
		}
	});

	test('works independently of agentExternalAuditEnabled and fails over across openai, aliyun-decision, and jev-decision', async () => {
		const models: MiAgentExternalAuditModel[] = [
			{ id: 'm1', name: 'OpenAI Primary', provider: 'openai', apiModelName: 'gpt-4o-mini', baseUrl: 'https://api.example.com/v1', apiKey: 'k1', priority: 1, enabled: true },
			{ id: 'm2', name: 'JEV Backup', provider: 'jev-decision', apiModelName: 'jev-1.13.0', baseUrl: 'https://pool.futureppo.top/v1/systemone', apiKey: 'k2', priority: 2, enabled: true },
		];
		const meta = makeMeta(models, { agentExternalAuditEnabled: false });
		const charRow = makeCharacter({ draftRevision: 4 });
		const charRepo = createRepoMock(charRow);
		const styleRepo = createRepoMock(null);
		const auditLogInsert = vi.fn();
		const externalAudit = new AgentExternalAuditService({ insertOne: auditLogInsert } as never, {} as never, {} as never, {} as never);
		const service = new AgentLibraryAiReviewService(
			charRepo.repo as never,
			styleRepo.repo as never,
			{ fetch: vi.fn(async () => meta) } as never,
			createAgentServiceStub() as never,
			externalAudit,
		);

		const calls: Array<{ url: string; body: any }> = [];
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: string | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body ?? '{}'));
			calls.push({ url: String(url), body });
			if (calls.length === 1) {
				return new Response(JSON.stringify({ error: 'rate limit' }), { status: 500 });
			}
			return new Response(JSON.stringify({
				answers: { content_safety: { choice: 'violence', confidence: 0.88 } },
			}), { status: 200, headers: { 'content-type': 'application/json' } });
		}) as never);

		const result = await service.runManualReview({ kind: 'character', targetId: 'char1' });
		expect(fetchSpy).toHaveBeenCalledTimes(2);
		expect(calls[0].url).toBe('https://api.example.com/v1/chat/completions');
		expect(calls[1].url).toBe('https://pool.futureppo.top/v1/systemone');
		expect(calls[1].body.state).toHaveProperty('用户侧');
		expect(calls[1].body.state).toHaveProperty('模型侧');
		expect(result).toMatchObject({
			status: 'completed',
			draftRevision: 4,
			recommendation: 'reject_suggested',
			riskLevel: 'high',
			matchedRules: ['暴力伤害'],
			modelId: 'm2',
			modelName: 'JEV Backup',
			provider: 'jev-decision',
		});
		expect(auditLogInsert).not.toHaveBeenCalled();
		expect(charRow.reviewAiSuggestion).toEqual(result);
	});

	test('handles aliyun-decision DataInspectionFailed 400 and supports openai completion', async () => {
		const aliyunMeta = makeMeta([
			{ id: 'ali', name: 'Aliyun', provider: 'aliyun-decision', apiModelName: 'qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/systemone', apiKey: 'k1', priority: 1, enabled: true },
		]);
		const styleRow = makeStyle({ draftRevision: 5 });
		const styleRepo = createRepoMock(styleRow);
		const externalAudit = new AgentExternalAuditService({} as never, {} as never, {} as never, {} as never);
		const service = new AgentLibraryAiReviewService(
			createRepoMock(null).repo as never,
			styleRepo.repo as never,
			{ fetch: vi.fn(async () => aliyunMeta) } as never,
			createAgentServiceStub() as never,
			externalAudit,
		);

		vi.spyOn(globalThis, 'fetch').mockImplementationOnce((async (_url: string | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body ?? '{}'));
			expect(typeof body.state).toBe('string');
			return new Response(JSON.stringify({ code: 'DataInspectionFailed', message: 'blocked' }), { status: 400 });
		}) as never);

		const res = await service.runManualReview({ kind: 'style', targetId: 'style1' });
		expect(res).toMatchObject({
			status: 'completed',
			draftRevision: 5,
			riskLevel: 'high',
			recommendation: 'reject_suggested',
			provider: 'aliyun-decision',
		});
	});

	test('does not publish AI suggestions for a draft revision that changed during review', async () => {
		const meta = makeMeta([
			{ id: 'm1', name: 'OpenAI', provider: 'openai', apiModelName: 'gpt', baseUrl: 'https://api.example.com/v1', apiKey: 'k1', priority: 1, enabled: true },
		]);
		const charRow = makeCharacter({ draftRevision: 3 });
		const charRepo = createRepoMock(charRow);
		const externalAudit = new AgentExternalAuditService({} as never, {} as never, {} as never, {} as never);
		const service = new AgentLibraryAiReviewService(
			charRepo.repo as never,
			createRepoMock(null).repo as never,
			{ fetch: vi.fn(async () => meta) } as never,
			createAgentServiceStub() as never,
			externalAudit,
		);

		vi.spyOn(globalThis, 'fetch').mockImplementationOnce((async () => {
			// Simulate row revision advancing while request was in flight
			charRow.draftRevision = 4;
			return new Response(JSON.stringify({ choices: [{ message: { content: 'not json' } }] }), { status: 200 });
		}) as never);

		await expect(service.runManualReview({ kind: 'character', targetId: 'char1' })).rejects.toMatchObject({ code: 'NO_SUCH_REVIEW' });
		expect(serializeReviewAiSuggestion(charRow.reviewAiSuggestion, charRow.draftRevision)).toBeNull();
	});

	test('scheduleAutoReview deduplicates and bounds concurrency', async () => {
		const meta = makeMeta([
			{ id: 'm1', name: 'OpenAI', provider: 'openai', apiModelName: 'gpt', baseUrl: 'https://api.example.com/v1', apiKey: 'k1', priority: 1, enabled: true },
		]);
		const rows = new Map<string, MiAgentCharacter>([
			['c1', makeCharacter({ id: 'c1', draftRevision: 2 })],
			['c2', makeCharacter({ id: 'c2', draftRevision: 2 })],
			['c3', makeCharacter({ id: 'c3', draftRevision: 2 })],
		]);
		const charRepo = {
			findOneBy: vi.fn(async ({ id }: { id: string }) => rows.get(id) ?? null),
			createQueryBuilder: vi.fn(() => {
				let targetId = '';
				let val: unknown = null;
				const qb = {
					update: vi.fn(() => qb),
					set: vi.fn((s: Record<string, unknown>) => { val = s.reviewAiSuggestion; return qb; }),
					where: vi.fn((_sql: string, p: Record<string, unknown>) => { targetId = String(p.id); return qb; }),
					andWhere: vi.fn(() => qb),
					execute: vi.fn(async () => {
						const row = rows.get(targetId);
						if (row) row.reviewAiSuggestion = val as any;
						return { affected: 1 };
					}),
				};
				return qb;
			}),
		};
		const externalAudit = new AgentExternalAuditService({} as never, {} as never, {} as never, {} as never);
		const service = new AgentLibraryAiReviewService(
			charRepo as never,
			createRepoMock(null).repo as never,
			{ fetch: vi.fn(async () => meta) } as never,
			createAgentServiceStub() as never,
			externalAudit,
		);

		let activeFetch = 0;
		let maxConcurrent = 0;
		vi.spyOn(globalThis, 'fetch').mockImplementation((async () => {
			activeFetch++;
			maxConcurrent = Math.max(maxConcurrent, activeFetch);
			await new Promise(r => setTimeout(r, 20));
			activeFetch--;
			return new Response(JSON.stringify({
				choices: [{ message: { content: '{"riskLevel":"low","recommendation":"approve_suggested","summary":"通过建议","matchedRules":[]}' } }],
			}), { status: 200 });
		}) as never);

		service.scheduleAutoReview({ kind: 'character', targetId: 'c1', expectedRevision: 2 });
		service.scheduleAutoReview({ kind: 'character', targetId: 'c1', expectedRevision: 2 }); // duplicate
		service.scheduleAutoReview({ kind: 'character', targetId: 'c2', expectedRevision: 2 });
		service.scheduleAutoReview({ kind: 'character', targetId: 'c3', expectedRevision: 2 });

		await vi.waitFor(() => {
			expect(rows.get('c1')?.reviewAiSuggestion?.status).toBe('completed');
			expect(rows.get('c2')?.reviewAiSuggestion?.status).toBe('completed');
			expect(rows.get('c3')?.reviewAiSuggestion?.status).toBe('completed');
		});
		expect(maxConcurrent).toBeLessThanOrEqual(2);
		expect(globalThis.fetch).toHaveBeenCalledTimes(3);
	});
});

describe('Publish and Governance Review Endpoints', () => {
	test('character publish blocks moderationBanned characters and schedules auto AI review when enabled', async () => {
		const bannedRow = makeCharacter({ moderationBanned: true, reviewStatus: 'draft' });
		const dbBanned = {
			transaction: vi.fn(async (cb: (m: any) => Promise<unknown>) => cb({
				findOne: vi.fn(async () => bannedRow),
				save: vi.fn(),
			})),
		};
		const scheduleAutoReview = vi.fn();
		const aiService = {
			createPendingSuggestion: vi.fn((rev: number) => ({ status: 'pending', draftRevision: rev })),
			scheduleAutoReview,
		};
		const meta = makeMeta([{ id: 'm1', name: 'M1', provider: 'openai', apiModelName: 'gpt', baseUrl: 'https://api.example.com/v1', apiKey: 'k1', priority: 1, enabled: true }]);
		const externalAudit = new AgentExternalAuditService({} as never, {} as never, {} as never, {} as never);

		const epBanned = new CharacterPublish(
			dbBanned as never,
			createAgentServiceStub() as never,
			{ fetch: vi.fn(async () => meta) } as never,
			externalAudit,
			aiService as never,
		);
		await expect(epBanned.exec({ characterId: 'char1' }, { id: 'user1' } as never, null)).rejects.toMatchObject({
			code: 'AGENT_CHARACTER_MODERATION_BANNED',
		});
		expect(scheduleAutoReview).not.toHaveBeenCalled();

		const okRow = makeCharacter({ moderationBanned: false, reviewStatus: 'draft', draftRevision: 1 });
		const dbOk = {
			transaction: vi.fn(async (cb: (m: any) => Promise<unknown>) => cb({
				findOne: vi.fn(async () => okRow),
				save: vi.fn(async () => okRow),
			})),
		};
		const epOk = new CharacterPublish(
			dbOk as never,
			createAgentServiceStub() as never,
			{ fetch: vi.fn(async () => meta) } as never,
			externalAudit,
			aiService as never,
		);
		const res = await epOk.exec({ characterId: 'char1' }, { id: 'user1' } as never, null);
		expect(res.reviewStatus).toBe('pending');
		expect(okRow.draftRevision).toBe(2);
		expect(okRow.reviewAiSuggestion).toMatchObject({ status: 'pending', draftRevision: 2 });
		expect(scheduleAutoReview).toHaveBeenCalledWith({ kind: 'character', targetId: 'char1', expectedRevision: 2 });
	});

	test('style publish schedules auto AI review after commit', async () => {
		const styleRow = makeStyle({ reviewStatus: 'draft', draftRevision: 1 });
		const db = {
			transaction: vi.fn(async (cb: (m: any) => Promise<unknown>) => cb({
				findOne: vi.fn(async () => styleRow),
				save: vi.fn(async () => styleRow),
			})),
		};
		const scheduleAutoReview = vi.fn();
		const aiService = {
			createPendingSuggestion: vi.fn((rev: number) => ({ status: 'pending', draftRevision: rev })),
			scheduleAutoReview,
		};
		const meta = makeMeta([{ id: 'm1', name: 'M1', provider: 'openai', apiModelName: 'gpt', baseUrl: 'https://api.example.com/v1', apiKey: 'k1', priority: 1, enabled: true }]);
		const externalAudit = new AgentExternalAuditService({} as never, {} as never, {} as never, {} as never);

		const ep = new StylePublish(
			db as never,
			createAgentServiceStub() as never,
			{ fetch: vi.fn(async () => meta) } as never,
			externalAudit,
			aiService as never,
		);
		const res = await ep.exec({ styleId: 'style1' }, { id: 'user1' } as never, null);
		expect(res.reviewStatus).toBe('pending');
		expect(styleRow.draftRevision).toBe(2);
		expect(scheduleAutoReview).toHaveBeenCalledWith({ kind: 'style', targetId: 'style1', expectedRevision: 2 });
	});

	test('governance summary, set-auto-ai, ai-review, list, and detail endpoints work properly', async () => {
		const meta = makeMeta([
			{ id: 'm1', name: 'M1', provider: 'openai', apiModelName: 'gpt', baseUrl: 'https://api.example.com/v1', apiKey: 'k1', priority: 1, enabled: true },
		], { agentReviewAutoAiEnabled: true });
		const externalAudit = new AgentExternalAuditService({} as never, {} as never, {} as never, {} as never);

		const summaryEp = new GovernanceSummary(
			{ countBy: vi.fn(async () => 1) } as never,
			{ countBy: vi.fn(async () => 2) } as never,
			{ countBy: vi.fn(async () => 0) } as never,
			{ countBy: vi.fn(async () => 0) } as never,
			{ countBy: vi.fn(async () => 0) } as never,
			{ countBy: vi.fn(async () => 0) } as never,
			{ countBy: vi.fn(async () => 0) } as never,
			createAgentServiceStub() as never,
			{ fetch: vi.fn(async () => meta) } as never,
			externalAudit,
		);
		const summary = await summaryEp.exec({}, { id: 'mod' } as never, null);
		expect(summary).toMatchObject({
			autoAiReviewEnabled: true,
			hasExternalAuditModels: true,
			externalAuditModelCount: 1,
		});

		const updateMeta = vi.fn(async (patch: Partial<MiMeta>) => ({ ...meta, ...patch }));
		const logSafely = vi.fn();
		const setAutoAiEp = new SetAutoAi(
			createAgentServiceStub() as never,
			{ fetch: vi.fn(async () => meta), update: updateMeta } as never,
			{ logSafely } as never,
		);
		const setRes = await setAutoAiEp.exec({ enabled: false }, { id: 'mod' } as never, null);
		expect(setRes).toEqual({ ok: true, autoAiReviewEnabled: false });
		expect(logSafely).toHaveBeenCalledWith({ id: 'mod' }, 'updateServerSettings', {
			before: { agentReviewAutoAiEnabled: true },
			after: { agentReviewAutoAiEnabled: false },
		});

		const runManualReview = vi.fn(async () => ({ status: 'completed', draftRevision: 3 }));
		const aiReviewEp = new AiReviewEndpoint(
			createAgentServiceStub() as never,
			{ runManualReview } as never,
		);
		await expect(aiReviewEp.exec({ kind: 'character', id: 'char1' }, { id: 'mod' } as never, null)).resolves.toEqual({
			reviewAiSuggestion: { status: 'completed', draftRevision: 3 },
		});

		// Verify list selects rules & stickers and skips avatar packing
		const charSelected: string[][] = [];
		const makeListQb = (rows: unknown[], capture?: string[][]) => {
			const qb: Record<string, any> = {
				select: vi.fn((cols: string[]) => { capture?.push(cols); return qb; }),
				orderBy: vi.fn(() => qb),
				addOrderBy: vi.fn(() => qb),
				take: vi.fn(() => qb),
				andWhere: vi.fn(() => qb),
				getMany: vi.fn(async () => rows),
			};
			return qb;
		};
		const listChar = makeCharacter({ avatarFileId: 'avatar1' });
		const listEp = new ReviewList(
			{ createQueryBuilder: vi.fn(() => makeListQb([listChar], charSelected)) } as never,
			{ createQueryBuilder: vi.fn(() => makeListQb([])) } as never,
			{ findBy: vi.fn(async () => [{ id: 'user1', username: 'alice' }]) } as never,
			createAgentServiceStub() as never,
			{ packMany: vi.fn(async () => [{ id: 'user1', username: 'alice' }]) } as never,
		);
		const listRows = await listEp.exec({ kind: 'all', status: 'pending' }, { id: 'mod' } as never, null);
		expect(charSelected[0]).toContain('c.rules');
		expect(charSelected[0]).toContain('c.stickers');
		expect(charSelected[0]).toContain('c.reviewAiSuggestion');
		expect(listRows[0].stickerCount).toBe(1);
		expect(listRows[0].avatar).toBeNull();

		// Verify detail packs stickerFiles with { withDeleted: true }
		const packManyByIdsMap = vi.fn(async (ids: string[]) => new Map(ids.map(id => [id, { id, isDeleted: true }])));
		const detailEp = new ReviewDetail(
			{ findOneBy: vi.fn(async () => makeCharacter({ avatarFileId: 'avatar1' })) } as never,
			{ findOneBy: vi.fn(async () => null) } as never,
			{ findOneBy: vi.fn(async () => ({ id: 'user1', username: 'alice' })) } as never,
			createAgentServiceStub() as never,
			{ pack: vi.fn(async () => ({ id: 'user1', username: 'alice' })) } as never,
			{ packManyByIdsMap } as never,
		);
		const detail = await detailEp.exec({ kind: 'character', id: 'char1' }, { id: 'mod' } as never, null);
		expect(packManyByIdsMap).toHaveBeenCalledWith(['file1'], { withDeleted: true });
		expect(detail.stickers[0].file).toEqual({ id: 'file1', isDeleted: true });
	});
});
