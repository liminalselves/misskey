/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import 'reflect-metadata';
import { describe, expect, test, vi } from 'vitest';
import { AgentService } from '@/core/AgentService.js';
import { AgentTokenService } from '@/core/AgentTokenService.js';
import { MiAgentCharacter } from '@/models/AgentCharacter.js';
import { MiAgentDialogueStyle } from '@/models/AgentDialogueStyle.js';
import { MiAgentSession } from '@/models/AgentSession.js';
import { ApiError } from '@/server/api/error.js';
import UnpublishCharacter from '@/server/api/endpoints/agents/characters/unpublish.js';
import ShowCharacter from '@/server/api/endpoints/agents/characters/show.js';
import DiffCharacter from '@/server/api/endpoints/agents/characters/diff.js';
import CreateSession from '@/server/api/endpoints/agents/sessions/create.js';
import ShowSession from '@/server/api/endpoints/agents/sessions/show.js';
import ContextWindow from '@/server/api/endpoints/agents/sessions/context-window.js';
import CompressionOverview from '@/server/api/endpoints/agents/sessions/compression-overview.js';
import PreviewModelChange from '@/server/api/endpoints/agents/sessions/preview-model-change.js';
import DeleteStyle from '@/server/api/endpoints/agents/styles/delete.js';
import UpdateSticky from '@/server/api/endpoints/agents/compression-sticky/update.js';
import SetScheduleStatus from '@/server/api/endpoints/agents/proactive-schedules/set-status.js';
import PlazaSearch from '@/server/api/endpoints/agents/plaza-search.js';

function createAgentService(overrides: {
	subFindOneBy?: ReturnType<typeof vi.fn>;
	publishedFindOne?: ReturnType<typeof vi.fn>;
	sessionUpdateExecute?: ReturnType<typeof vi.fn>;
	charFindOneBy?: ReturnType<typeof vi.fn>;
} = {}) {
	const query = {
		update: vi.fn(),
		set: vi.fn(),
		where: vi.fn(),
		execute: overrides.sessionUpdateExecute ?? vi.fn(async () => ({ affected: 1 })),
	};
	query.update.mockReturnValue(query);
	query.set.mockReturnValue(query);
	query.where.mockReturnValue(query);

	const agentService = new AgentService(
		{ agentFeatureEnabled: true } as never,
		{} as never,
		{ findOneBy: overrides.charFindOneBy ?? vi.fn(async () => null) } as never,
		{ findOneBy: overrides.subFindOneBy ?? vi.fn(async () => null) } as never,
		{ findOne: overrides.publishedFindOne ?? vi.fn(async () => null) } as never,
		{ createQueryBuilder: vi.fn(() => query) } as never,
		{} as never,
		{} as never,
		{ gen: () => 'new-id' } as never,
		new AgentTokenService(),
		{} as never,
	);
	return { agentService, query };
}

function makeCharacter(patch: Partial<MiAgentCharacter> = {}): MiAgentCharacter {
	return Object.assign(new MiAgentCharacter(), {
		id: 'char1',
		userId: 'author1',
		name: 'Draft Name',
		summary: 'Draft Summary',
		personality: 'Draft Personality',
		background: 'Draft Background',
		speakingStyle: 'Draft Speaking',
		greeting: 'Draft Greeting',
		exampleDialogue: '',
		forbiddenBehavior: '',
		worldbook: [],
		regexRules: [{ id: 'rx-draft', pattern: 'draft', targets: ['assistant'], effects: ['hide'] }],
		rules: [],
		stickers: [{ key: 'draft_sticker', fileId: 'draft-sticker-file', description: 'draft' }],
		avatarFileId: 'draft-avatar',
		referenceImageFileId: 'draft-ref',
		referenceImageFileIds: ['draft-ref'],
		draftRevision: 2,
		isPublished: true,
		reviewStatus: 'published',
		publishedVersion: 1,
		publishedSnapshot: {
			name: 'Published Name',
			summary: 'Published Summary',
			personality: 'Published Personality',
			background: 'Published Background',
			speakingStyle: 'Published Speaking',
			greeting: 'Published Greeting',
			exampleDialogue: '',
			forbiddenBehavior: '',
			avatarFileId: 'pub-avatar',
			worldbook: [],
			regexRules: [{ id: 'rx-pub', pattern: 'pub', targets: ['assistant'], effects: ['hide'] }],
			rules: [],
			stickers: [{ key: 'pub_sticker', fileId: 'pub-sticker-file', description: 'pub' }],
			referenceImageFileIds: ['pub-ref'],
			draftRevision: 1,
		},
		moderationBanned: false,
		promptOpenSourced: false,
		createdAt: new Date('2026-10-01T00:00:00.000Z'),
		updatedAt: new Date('2026-10-02T00:00:00.000Z'),
		...patch,
	});
}

function makeStyle(patch: Partial<MiAgentDialogueStyle> = {}): MiAgentDialogueStyle {
	return Object.assign(new MiAgentDialogueStyle(), {
		id: 'style1',
		userId: 'style-author',
		name: 'Draft Style',
		summary: 'Draft Summary',
		body: 'Secret style body',
		draftRevision: 1,
		isPublished: false,
		reviewStatus: 'draft',
		publishedVersion: null,
		publishedSnapshot: null,
		promptOpenSourced: false,
		createdAt: new Date('2026-10-01T00:00:00.000Z'),
		updatedAt: new Date('2026-10-02T00:00:00.000Z'),
		...patch,
	});
}

function makeSession(patch: Partial<MiAgentSession> = {}): MiAgentSession {
	return Object.assign(new MiAgentSession(), {
		id: 'sess1',
		userId: 'player1',
		name: 'Session',
		characterId: 'char1',
		dialogueStyleId: 'style1',
		plazaStatsDialogueStyleId: 'style1',
		characterOwnerId: 'author1',
		sessionKind: 'community',
		agentModelId: 'model1',
		agentVisionModelId: null,
		agentCompressionModelId: null,
		agentImageModelId: null,
		agentImageSettings: {},
		agentLongMemoryProvider: 'none',
		agentReplyPending: false,
		segmentedOutputEnabled: false,
		timeAwarenessEnabled: false,
		randomProactiveEnabled: false,
		scheduledProactiveEnabled: false,
		randomProactiveMinSilenceMinutes: null,
		randomProactiveMaxWindowMinutes: null,
		randomProactiveDaytimeWeight: null,
		randomProactiveRecencyBias: null,
		randomProactiveChainLength: 1,
		randomProactiveLastError: null,
		scheduledProactiveLastError: null,
		moderationBanned: false,
		moderationBannedReason: null,
		ruleOverrides: {},
		stickerEnabled: true,
		stickerDisabled: [],
		lastMessageAt: new Date('2026-10-02T00:00:00.000Z'),
		createdAt: new Date('2026-10-01T00:00:00.000Z'),
		updatedAt: new Date('2026-10-02T00:00:00.000Z'),
		...patch,
	});
}

describe('Task 4 — Character Unpublish Boundary', () => {
	test('characters/unpublish preserves publishedSnapshot while marking unlisted', async () => {
		const row = makeCharacter();
		const save = vi.fn(async (_entity: unknown, saved: MiAgentCharacter) => saved);
		const manager = {
			findOne: vi.fn(async () => row),
			save,
		};
		const db = { transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)) };
		const { agentService } = createAgentService();
		const endpoint = new UnpublishCharacter(db as never, agentService);

		const res = await endpoint.exec({ characterId: row.id }, { id: 'author1' } as never, null);

		expect(res.isPublished).toBe(false);
		expect(res.publishedVersion).toBeNull();
		expect(res.reviewStatus).toBe('draft');
		expect(row.publishedSnapshot).not.toBeNull();
		expect((row.publishedSnapshot as { name?: string }).name).toBe('Published Name');
		expect(save).toHaveBeenCalledTimes(1);
	});

	test('characters/diff returns no diff when unpublished even though publishedSnapshot is preserved', async () => {
		const row = makeCharacter({ isPublished: false, publishedVersion: null, reviewStatus: 'draft' });
		const { agentService } = createAgentService();
		const endpoint = new DiffCharacter({ findOneBy: vi.fn(async () => row) } as never, agentService);

		const res = await endpoint.exec({ characterId: row.id }, { id: 'author1' } as never, null);
		expect(res).toEqual({ hasChanges: false, fields: [] });
	});

	test('existing community sessions work after character unpublish, while creating a new session is blocked', async () => {
		const unpublishedChar = makeCharacter({ isPublished: false, publishedVersion: null, reviewStatus: 'draft' });
		const { agentService } = createAgentService();

		// Existing session policy allows unpublished community character
		expect(() => agentService.assertSessionCharacterPolicy({
			sessionKind: 'community',
			character: unpublishedChar,
			userId: 'player1',
		})).not.toThrow();

		// Effective character uses published snapshot (never leaks draft)
		const effective = await agentService.resolveEffectiveCharacterForSession(unpublishedChar, { sessionKind: 'community' });
		expect(effective.name).toBe('Published Name');
		expect(effective.stickers.map(s => s.key)).toEqual(['pub_sticker']);
		expect(effective.regexRules.map(r => r.id)).toEqual(['rx-pub']);

		// Creating a new community session rejects unpublished character
		const createEndpoint = new CreateSession(
			{ findOneBy: vi.fn(async () => unpublishedChar) } as never,
			{} as never,
			{} as never,
			{} as never,
			agentService,
			{} as never,
			{} as never,
		);
		await expect(createEndpoint.exec({ characterId: unpublishedChar.id, sessionKind: 'community' }, { id: 'player1' } as never, null))
			.rejects.toMatchObject({ code: 'CHARACTER_NOT_PUBLISHED' });
	});

	test('moderation ban still blocks existing sessions and characters/show even when snapshot is preserved', async () => {
		const bannedChar = makeCharacter({ moderationBanned: true, isPublished: false, publishedVersion: null });
		const session = makeSession();
		const { agentService } = createAgentService();

		expect(() => agentService.assertAgentUserSessionChatAllowed(bannedChar, session))
			.toThrowError(expect.objectContaining({ code: 'AGENT_CHARACTER_MODERATION_BANNED' }));
		expect(() => agentService.assertSessionCharacterPolicy({
			sessionKind: 'community',
			character: bannedChar,
			userId: 'player1',
		})).toThrow('CHARACTER_MODERATION_BANNED');

		const showChar = new ShowCharacter(
			{ findOneBy: vi.fn(async () => bannedChar) } as never,
			{ existsBy: vi.fn(async () => true) } as never,
			agentService,
			{ pack: vi.fn(async () => null) } as never,
		);
		await expect(showChar.exec({ characterId: bannedChar.id }, { id: 'player1' } as never, null))
			.rejects.toMatchObject({ code: 'NO_SUCH_CHARACTER' });
	});

	test('resolvePublishedCharacterSnapshot falls back to AgentPublishedVersion when publishedSnapshot was nulled', async () => {
		const legacyUnpublished = makeCharacter({
			isPublished: false,
			publishedVersion: null,
			publishedSnapshot: null,
		});
		const archivedSnapshot = {
			name: 'Archived Name',
			summary: 'Archived Summary',
			personality: 'Archived Personality',
			background: 'Archived Background',
			speakingStyle: 'Archived Speaking',
			greeting: 'Archived Greeting',
			exampleDialogue: '',
			forbiddenBehavior: '',
			avatarFileId: 'arch-avatar',
			worldbook: [],
			regexRules: [{ id: 'rx-arch', pattern: 'arch', targets: ['assistant'], effects: ['hide'] }],
			rules: [],
			stickers: [{ key: 'arch_sticker', fileId: 'arch-sticker-file', description: 'arch' }],
			draftRevision: 1,
		};
		const { agentService } = createAgentService({
			publishedFindOne: vi.fn(async () => ({ version: 1, snapshot: archivedSnapshot })),
		});

		const effective = await agentService.resolveEffectiveCharacterForSession(legacyUnpublished, { sessionKind: 'community' });
		expect(effective.name).toBe('Archived Name');
		expect(effective.regexRules.map(r => r.id)).toEqual(['rx-arch']);
		expect(effective.stickers.map(s => s.key)).toEqual(['arch_sticker']);
	});

	test('characters/show allows non-owner with an existing session to read published snapshot view', async () => {
		const unpublishedChar = makeCharacter({ isPublished: false, publishedVersion: null });
		const { agentService } = createAgentService();
		const existsBy = vi.fn(async () => true);
		const showChar = new ShowCharacter(
			{ findOneBy: vi.fn(async () => unpublishedChar) } as never,
			{ existsBy } as never,
			agentService,
			{ pack: vi.fn(async (id: string) => ({ id })) } as never,
		);

		const res = await showChar.exec({ characterId: unpublishedChar.id }, { id: 'player1' } as never, null);
		expect(existsBy).toHaveBeenCalledWith({ userId: 'player1', characterId: unpublishedChar.id });
		expect(res.name).toBe('Published Name');
		expect(res.isPublished).toBe(false);
		expect(res.regexRules.map((r: { id?: string }) => r.id)).toEqual(['rx-pub']);

		existsBy.mockResolvedValueOnce(false);
		await expect(showChar.exec({ characterId: unpublishedChar.id }, { id: 'stranger' } as never, null))
			.rejects.toMatchObject({ code: 'NO_SUCH_CHARACTER' });
	});

	test('sessions/show returns published snapshot without draft leakage and reaps unavailable style', async () => {
		const unpublishedChar = makeCharacter({ isPublished: false, publishedVersion: null });
		const unpublishedStyle = makeStyle({ isPublished: false, publishedVersion: null });
		const session = makeSession({ dialogueStyleId: unpublishedStyle.id });
		const { agentService, query } = createAgentService({
			charFindOneBy: vi.fn(async () => unpublishedChar),
		});

		const endpoint = new ShowSession(
			{ findOneBy: vi.fn(async () => session) } as never,
			{ findOneBy: vi.fn(async () => unpublishedStyle) } as never,
			agentService,
			{
				pack: vi.fn(async (id: string) => ({ id })),
				packManyByIdsMap: vi.fn(async (ids: string[]) => new Map(ids.map(id => [id, { id }]))),
			} as never,
			{ fetch: vi.fn(async () => ({ agentImageMaxPerReply: 2 })) } as never,
			{ getAuditTimeoutBudgetMs: () => 0 } as never,
		);

		const res = await endpoint.exec({ sessionId: session.id }, { id: 'player1' } as never, null);
		expect(res.characterName).toBe('Published Name');
		expect(res.characterPublished).toBe(false);
		expect(res.characterStickers.map((s: { key: string }) => s.key)).toEqual(['pub_sticker']);
		expect(res.characterRegexRules?.map((r: { id?: string }) => r.id)).toEqual(['rx-pub']);
		expect(res.dialogueStyleId).toBeNull();
		expect(res.dialogueStyleUnavailable).toBe(true);
		expect(query.set).toHaveBeenCalledWith({ dialogueStyleId: null });
		expect(query.execute).toHaveBeenCalledTimes(1);
	});
});

describe('Task 4 — Dialogue Style Unpublish Boundary', () => {
	test('community sessions block unpublished styles even for the style author, while draft_test allows author own draft', async () => {
		const unpublishedStyle = makeStyle({ userId: 'style-author', isPublished: false, publishedVersion: null });
		const { agentService } = createAgentService();

		await expect(agentService.assertCanUseDialogueStyle('style-author', unpublishedStyle, {
			forNewSession: false,
			sessionDialogueStyleId: unpublishedStyle.id,
			sessionKind: 'community',
		})).rejects.toMatchObject({ code: 'STYLE_NOT_AVAILABLE' });

		expect(() => agentService.assertSessionStylePolicy({
			sessionKind: 'community',
			style: unpublishedStyle,
			userId: 'style-author',
		})).toThrowError(expect.objectContaining({ code: 'STYLE_NOT_PUBLISHED' }));

		// draft_test allows style author to test their own unpublished draft style
		await expect(agentService.assertCanUseDialogueStyle('style-author', unpublishedStyle, {
			forNewSession: false,
			sessionDialogueStyleId: unpublishedStyle.id,
			sessionKind: 'draft_test',
		})).resolves.toBeUndefined();

		// draft_test blocks another user's unpublished style
		await expect(agentService.assertCanUseDialogueStyle('char-author', unpublishedStyle, {
			forNewSession: false,
			sessionDialogueStyleId: unpublishedStyle.id,
			sessionKind: 'draft_test',
		})).rejects.toMatchObject({ code: 'STYLE_NOT_AVAILABLE' });
	});

	test('compression-overview, context-window, and preview-model-change reject and reap unpublished styles (including draft_test using another user draft)', async () => {
		const char = makeCharacter({ userId: 'char-author', isPublished: false, publishedVersion: null });
		const otherUsersUnpublishedStyle = makeStyle({ userId: 'style-author', isPublished: false, publishedVersion: null });

		for (const sessionKind of ['community', 'draft_test'] as const) {
			const session = makeSession({ userId: 'char-author', sessionKind, dialogueStyleId: otherUsersUnpublishedStyle.id });
			const { agentService, query } = createAgentService({
				charFindOneBy: vi.fn(async () => char),
			});
			const sessionsRepo = { findOneBy: vi.fn(async () => session) };
			const charsRepo = { findOneBy: vi.fn(async () => char) };
			const stylesRepo = { findOneBy: vi.fn(async () => otherUsersUnpublishedStyle) };
			const metaService = { fetch: vi.fn(async () => ({ agentCompressionInjectMaxChars: 4000 })) };

			const overview = new CompressionOverview(
				sessionsRepo as never, charsRepo as never, stylesRepo as never,
				agentService, metaService as never, {} as never, {} as never,
			);
			await expect(overview.exec({ sessionId: session.id }, { id: 'char-author' } as never, null))
				.rejects.toMatchObject({ code: 'STYLE_NOT_AVAILABLE' });

			const ctxWindow = new ContextWindow(
				sessionsRepo as never, charsRepo as never, stylesRepo as never,
				agentService, {} as never, {} as never, metaService as never,
			);
			await expect(ctxWindow.exec({ sessionId: session.id }, { id: 'char-author' } as never, null))
				.rejects.toMatchObject({ code: 'STYLE_NOT_AVAILABLE' });

			const preview = new PreviewModelChange(
				sessionsRepo as never, charsRepo as never, stylesRepo as never,
				agentService, metaService as never, {} as never,
			);
			await expect(preview.exec({ sessionId: session.id }, { id: 'char-author' } as never, null))
				.rejects.toMatchObject({ code: 'STYLE_NOT_AVAILABLE' });

			expect(query.set).toHaveBeenCalledWith({ dialogueStyleId: null });
			expect(query.execute).toHaveBeenCalledTimes(3);
		}
	});

	test('styles/delete checks plazaStatsDialogueStyleId before deleting', async () => {
		const style = makeStyle({ userId: 'style-author' });
		const existsBy = vi.fn(async (_entity: unknown, where: Record<string, unknown>) => 'plazaStatsDialogueStyleId' in where);
		const del = vi.fn();
		const manager = {
			findOne: vi.fn(async () => style),
			existsBy,
			delete: del,
		};
		const db = { transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)) };
		const { agentService } = createAgentService();
		const endpoint = new DeleteStyle(db as never, agentService);

		await expect(endpoint.exec({ styleId: style.id }, { id: 'style-author' } as never, null))
			.rejects.toMatchObject({ code: 'AGENT_STYLE_IN_USE', httpStatusCode: 409 });
		expect(del).not.toHaveBeenCalled();
	});
});

describe('Task 4 & 3 — Moderation Ban Consistency & Plaza Search Privacy', () => {
	test('compression-sticky/update and proactive-schedules/set-status enforce moderation ban', async () => {
		const bannedChar = makeCharacter({ moderationBanned: true });
		const session = makeSession();
		const { agentService } = createAgentService({
			charFindOneBy: vi.fn(async () => bannedChar),
		});

		const stickyUpdate = new UpdateSticky(
			{ findOneBy: vi.fn(async () => session) } as never,
			agentService,
			{ updateStickyText: vi.fn() } as never,
		);
		await expect(stickyUpdate.exec({ sessionId: session.id, stickyId: 'st1', summaryText: 'edited' }, { id: session.userId } as never, null))
			.rejects.toMatchObject({ code: 'AGENT_CHARACTER_MODERATION_BANNED' });

		const scheduleSetStatus = new SetScheduleStatus(
			{ findOneBy: vi.fn(async () => Object.assign(session, { timeAwarenessEnabled: true, scheduledProactiveEnabled: true })) } as never,
			{ findOneBy: vi.fn() } as never,
			agentService,
			{ setStatus: vi.fn() } as never,
		);
		await expect(scheduleSetStatus.exec({ sessionId: session.id, scheduleId: 'sc1', status: 'paused' }, { id: session.userId } as never, null))
			.rejects.toMatchObject({ code: 'AGENT_CHARACTER_MODERATION_BANNED' });
	});

	test('plaza-search hides bodyPreview when promptOpenSourced is false and searches style publishedSnapshot', async () => {
		const styleWhereClauses: string[] = [];
		const styleAddSelects: Array<[string, string | undefined]> = [];

		const createEmptyRawQb = () => {
			const qb: Record<string, unknown> = {
				innerJoin: () => qb, where: () => qb, andWhere: () => qb,
				select: () => qb, addSelect: () => qb, groupBy: () => qb,
				setParameters: () => qb, orderBy: () => qb, addOrderBy: () => qb, limit: () => qb,
				getRawMany: vi.fn(async () => []),
			};
			return qb;
		};
		const createStyleSearchQb = () => {
			const qb: Record<string, unknown> = {
				innerJoin: () => qb, where: () => qb,
				andWhere: (sql: string) => { styleWhereClauses.push(sql); return qb; },
				select: () => qb,
				addSelect: (expr: string, alias?: string) => { styleAddSelects.push([expr, alias]); return qb; },
				setParameters: () => qb, orderBy: () => qb, addOrderBy: () => qb, limit: () => qb,
				getRawMany: vi.fn(async () => [{ id: 'style1', userId: 'style-author', score: '10' }]),
			};
			return qb;
		};

		const closedSourceStyle = makeStyle({
			isPublished: true,
			publishedVersion: 1,
			promptOpenSourced: false,
			publishedSnapshot: { name: 'Published Style', summary: 'Published Style Summary', body: 'PRIVATE PROMPT BODY' },
		});
		const realAgent = Object.create(AgentService.prototype) as AgentService;
		const agentService = {
			assertAgentsEnabled: vi.fn(),
			characterPlazaDisplayFields: realAgent.characterPlazaDisplayFields,
			stylePlazaDisplayFields: realAgent.stylePlazaDisplayFields,
		} as unknown as AgentService;

		const endpoint = new PlazaSearch(
			{ createQueryBuilder: createEmptyRawQb, findBy: vi.fn(async () => []) } as never,
			{ createQueryBuilder: createStyleSearchQb, findBy: vi.fn(async () => [closedSourceStyle]) } as never,
			{ findBy: vi.fn(async () => [{ id: 'style-author' }]) } as never,
			{ createQueryBuilder: createEmptyRawQb } as never,
			{ createQueryBuilder: createEmptyRawQb } as never,
			{ createQueryBuilder: createEmptyRawQb } as never,
			agentService,
			{ packMany: vi.fn(async () => [{ id: 'style-author', username: 'author' }]) } as never,
			{ packManyByIdsMap: vi.fn(async () => new Map()) } as never,
		);

		const res = await endpoint.exec({ query: 'Published' }, { id: 'viewer1' } as never, null);
		expect(res.styles).toHaveLength(1);
		expect(res.styles[0]?.bodyPreview).toBe('');
		expect(styleWhereClauses.some(sql =>
			sql.includes(`COALESCE(s."publishedSnapshot"->>'name', s.name) ILIKE`)
			&& sql.includes(`COALESCE(s."publishedSnapshot"->>'summary', s.summary) ILIKE`),
		)).toBe(true);
		const scoreExpr = styleAddSelects.find(([, alias]) => alias === 'score')?.[0] ?? '';
		expect(scoreExpr).toContain(`COALESCE(s."publishedSnapshot"->>'name', s.name) ILIKE`);
	});
});
