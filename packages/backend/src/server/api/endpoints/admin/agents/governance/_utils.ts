/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { AgentService } from '@/core/AgentService.js';
import type { MiAgentCharacter, MiAgentCharacterSticker } from '@/models/AgentCharacter.js';
import type { MiAgentDialogueStyle } from '@/models/AgentDialogueStyle.js';
import type { AgentReviewAiSuggestion } from '@/models/AgentReviewAiSuggestion.js';
import type { UsersRepository } from '@/models/_.js';
import { IsNull } from 'typeorm';
import * as Acct from '@/misc/acct.js';
import { normalizeCharacterStickerList } from '@/core/agent-sticker-utils.js';

export const agentGovernanceLogTypes = ['resolveAgentReview', 'resolveAgentModelReport', 'setAgentSessionModerationBan', 'setAgentCharacterModerationBan'] as const;

export function escapeIlikePattern(s: string): string {
	return s.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function asIso(date: Date | null | undefined): string | null {
	return date == null ? null : date.toISOString();
}

export async function resolveUserIdFromAcctOrId(usersRepository: UsersRepository, input: string | null | undefined): Promise<string | null> {
	const value = input?.trim();
	if (!value) return null;

	const userById = await usersRepository.findOne({ where: { id: value }, select: { id: true } });
	if (userById) return userById.id;

	const acct = Acct.parse(value);
	if (!acct.username) return value;

	const userByAcct = await usersRepository.findOne({
		where: {
			usernameLower: acct.username.toLowerCase(),
			host: acct.host == null || acct.host === '' ? IsNull() : acct.host.toLowerCase(),
		},
		select: { id: true },
	});

	return userByAcct?.id ?? value;
}

export async function getAcctByUserId(usersRepository: UsersRepository, userId: string): Promise<string | null> {
	const user = await usersRepository.findOne({ where: { id: userId }, select: { username: true, host: true } });
	if (!user) return null;
	return `@${Acct.toString({ username: user.username, host: user.host })}`;
}

export async function getAcctByUserIdSafely(usersRepository: UsersRepository, userId: string): Promise<string | null> {
	try {
		return await getAcctByUserId(usersRepository, userId);
	} catch {
		return null;
	}
}

function extractTextFromWorldbook(worldbook: Array<Record<string, unknown>> | null | undefined): string {
	if (!Array.isArray(worldbook)) return '';
	return worldbook.flatMap(entry => [
		typeof entry.title === 'string' ? entry.title : '',
		typeof entry.content === 'string' ? entry.content : '',
		...(Array.isArray(entry.keywords) ? entry.keywords.filter((keyword): keyword is string => typeof keyword === 'string') : []),
	]).join('\n');
}

function extractTextFromRules(rules: Array<Record<string, unknown>> | null | undefined): string {
	if (!Array.isArray(rules)) return '';
	return rules.flatMap(rule => [
		typeof rule.name === 'string' ? rule.name : '',
		typeof rule.description === 'string' ? rule.description : '',
		typeof rule.content === 'string' ? rule.content : '',
	]).join('\n');
}

function stickersPreview(stickers: MiAgentCharacterSticker[]): string {
	if (stickers.length === 0) return '';
	return stickers.map(s => `${s.key}: ${s.description}`).join('\n');
}

function riskTagsForText(params: {
	text: string;
	worldbookCount?: number;
	publishedVersion: number | null;
	promptOpenSourced: boolean;
	reviewStatus: string;
}): string[] {
	const tags: string[] = [];
	if (params.text.length > 6000) tags.push('长提示词');
	if ((params.worldbookCount ?? 0) > 0) tags.push(`世界书 ${params.worldbookCount}`);
	if (/越狱|jailbreak|忽略.*规则|ignore.*instruction/i.test(params.text)) tags.push('提示词注入');
	if (/色情|暴力|仇恨|违法|侵权|自杀|武器/.test(params.text)) tags.push('敏感词');
	if (params.publishedVersion != null) tags.push('更新再审');
	if (params.promptOpenSourced) tags.push('开源提示词');
	if (params.reviewStatus === 'rejected') tags.push('曾被拒绝');
	return tags;
}

export function serializeReviewAiSuggestion(
	suggestion: AgentReviewAiSuggestion | null | undefined,
	currentDraftRevision: number | null | undefined,
): AgentReviewAiSuggestion | null {
	if (suggestion == null || typeof suggestion !== 'object') return null;
	const revision = currentDraftRevision ?? 1;
	if (suggestion.draftRevision !== revision) return null;
	const { pendingUntil, ...publicSuggestion } = suggestion;
	if (suggestion.status === 'pending' && pendingUntil != null && pendingUntil <= Date.now()) {
		return { ...publicSuggestion, status: 'failed', errorMessage: 'AI 审查已超时或中断，请重试。' };
	}
	return publicSuggestion;
}

export function packCharacterGovernanceRow(
	agentService: AgentService,
	row: MiAgentCharacter,
	user: unknown,
	avatar: unknown | null = null,
) {
	const worldbook = agentService.normalizeWorldbookEntries(row.worldbook);
	const stickers = normalizeCharacterStickerList(row.stickers);
	const riskText = [
		row.name,
		row.summary ?? '',
		row.personality,
		row.background,
		row.speakingStyle,
		row.greeting,
		row.exampleDialogue,
		row.forbiddenBehavior,
		extractTextFromWorldbook(row.worldbook),
		extractTextFromRules(row.rules),
		stickersPreview(stickers),
	].join('\n');

	return {
		kind: 'character' as const,
		id: row.id,
		userId: row.userId,
		name: row.name,
		summary: row.summary,
		reviewStatus: row.reviewStatus,
		isPublished: row.isPublished,
		publishedVersion: row.publishedVersion,
		moderationBanned: row.moderationBanned,
		promptOpenSourced: row.promptOpenSourced,
		reviewRejectReason: row.reviewRejectReason,
		reviewRejectMessage: row.reviewRejectMessage,
		reviewInternalNote: row.reviewInternalNote,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		user,
		avatar,
		worldbookCount: worldbook.length,
		stickerCount: stickers.length,
		reviewAiSuggestion: serializeReviewAiSuggestion(row.reviewAiSuggestion, row.draftRevision),
		riskTags: riskTagsForText({
			text: riskText,
			worldbookCount: worldbook.length,
			publishedVersion: row.publishedVersion,
			promptOpenSourced: row.promptOpenSourced,
			reviewStatus: row.reviewStatus,
		}),
	};
}

export function packStyleGovernanceRow(row: MiAgentDialogueStyle, user: unknown) {
	const riskText = [row.name, row.summary ?? '', row.body].join('\n');
	return {
		kind: 'style' as const,
		id: row.id,
		userId: row.userId,
		name: row.name,
		summary: row.summary,
		reviewStatus: row.reviewStatus,
		isPublished: row.isPublished,
		publishedVersion: row.publishedVersion,
		moderationBanned: false,
		promptOpenSourced: row.promptOpenSourced,
		reviewRejectReason: row.reviewRejectReason,
		reviewRejectMessage: row.reviewRejectMessage,
		reviewInternalNote: row.reviewInternalNote,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		user,
		avatar: null,
		worldbookCount: 0,
		reviewAiSuggestion: serializeReviewAiSuggestion(row.reviewAiSuggestion, row.draftRevision),
		riskTags: riskTagsForText({
			text: riskText,
			publishedVersion: row.publishedVersion,
			promptOpenSourced: row.promptOpenSourced,
			reviewStatus: row.reviewStatus,
		}),
	};
}

export function buildCharacterReviewDiff(agentService: AgentService, row: MiAgentCharacter) {
	const fields: Array<{ key: string; draftPreview: string; publishedPreview: string }> = [];
	const pub = row.publishedSnapshot ? agentService.parseCharacterSnapshot(row.publishedSnapshot) : null;
	if (!pub) return { hasChanges: false, fields };
	const draft = agentService.buildCharacterSnapshotFromRow(row);
	const push = (key: string, draftVal: string, pubVal: string) => {
		if (draftVal !== pubVal) fields.push({ key, draftPreview: draftVal, publishedPreview: pubVal });
	};
	push('name', draft.name, pub.name);
	push('summary', draft.summary ?? '', pub.summary ?? '');
	push('personality', draft.personality, pub.personality);
	push('background', draft.background, pub.background);
	push('speakingStyle', draft.speakingStyle, pub.speakingStyle);
	push('greeting', draft.greeting, pub.greeting);
	push('exampleDialogue', draft.exampleDialogue, pub.exampleDialogue);
	push('forbiddenBehavior', draft.forbiddenBehavior, pub.forbiddenBehavior);
	push('avatarFileId', draft.avatarFileId ?? '', pub.avatarFileId ?? '');
	push('worldbook', agentService.worldbookStableString(draft.worldbook), agentService.worldbookStableString(pub.worldbook));
	push('rules', agentService.rulesStableString(draft.rules), agentService.rulesStableString(pub.rules));
	push('stickers', stickersPreview(draft.stickers), stickersPreview(pub.stickers));
	return { hasChanges: fields.length > 0, fields };
}

export function buildStyleReviewDiff(agentService: AgentService, row: MiAgentDialogueStyle) {
	const fields: Array<{ key: string; draftPreview: string; publishedPreview: string }> = [];
	const pub = row.publishedSnapshot ? agentService.parseStyleSnapshot(row.publishedSnapshot) : null;
	if (!pub) return { hasChanges: false, fields };
	const push = (key: string, draftVal: string, pubVal: string) => {
		if (draftVal !== pubVal) fields.push({ key, draftPreview: draftVal, publishedPreview: pubVal });
	};
	push('name', row.name, pub.name);
	push('summary', row.summary ?? '', pub.summary ?? '');
	push('body', row.body, pub.body);
	return { hasChanges: fields.length > 0, fields };
}

export function packCharacterGovernanceDetail(
	agentService: AgentService,
	row: MiAgentCharacter,
	user: unknown,
	avatar: unknown | null,
	stickerFiles?: Map<string, unknown>,
) {
	const base = packCharacterGovernanceRow(agentService, row, user, avatar);
	return {
		...base,
		personality: row.personality,
		background: row.background,
		speakingStyle: row.speakingStyle,
		greeting: row.greeting,
		exampleTurns: agentService.exampleTurnsFromStored(row.exampleDialogue),
		forbiddenBehavior: row.forbiddenBehavior,
		worldbook: agentService.normalizeWorldbookEntries(row.worldbook),
		rules: agentService.normalizeRules(row.rules),
		// 审核视角需要看到表情图与描述；stickerFiles 由调用端 pack（fileId → DriveFile）
		stickers: normalizeCharacterStickerList(row.stickers).map(sticker => ({
			key: sticker.key,
			fileId: sticker.fileId,
			description: sticker.description,
			file: stickerFiles?.get(sticker.fileId) ?? null,
		})),
		publishedSnapshot: row.publishedSnapshot ? agentService.parseCharacterSnapshot(row.publishedSnapshot) : null,
		diff: buildCharacterReviewDiff(agentService, row),
	};
}

export function packStyleGovernanceDetail(agentService: AgentService, row: MiAgentDialogueStyle, user: unknown) {
	const base = packStyleGovernanceRow(row, user);
	return {
		...base,
		body: row.body,
		publishedSnapshot: row.publishedSnapshot ? agentService.parseStyleSnapshot(row.publishedSnapshot) : null,
		diff: buildStyleReviewDiff(agentService, row),
	};
}

export function packSessionGovernanceRow(row: any, user: unknown, characterName: string, messageCount?: number) {
	return {
		id: row.id,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		userId: row.userId,
		name: row.name,
		characterId: row.characterId,
		dialogueStyleId: row.dialogueStyleId,
		sessionKind: row.sessionKind,
		lastMessageAt: asIso(row.lastMessageAt),
		agentReplyPending: row.agentReplyPending,
		moderationBanned: row.moderationBanned,
		characterName,
		user,
		messageCount: messageCount ?? null,
	};
}

export function packMessageGovernanceRow(m: any, user: unknown | null) {
	const s = m.session;
	const ch = s?.character;
	return {
		id: m.id,
		role: m.role,
		content: m.content,
		createdAt: m.createdAt.toISOString(),
		sessionId: m.sessionId,
		sessionName: s?.name ?? '',
		sessionKind: s?.sessionKind ?? 'community',
		userId: s?.userId ?? '',
		user,
		characterId: s?.characterId ?? '',
		characterName: ch?.name ?? '',
		dialogueStyleId: s?.dialogueStyleId ?? null,
		sessionModerationBanned: s?.moderationBanned ?? false,
		characterModerationBanned: ch?.moderationBanned ?? false,
	};
}
