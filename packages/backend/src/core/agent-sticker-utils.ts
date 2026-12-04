/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 智能体表情包纯工具函数与常量。
 * 独立成模块以避免 AgentService ↔ AgentStickerService 之间的循环 import
 * （AgentService 只需要纯 normalize 函数，不注入服务）。
 */

import type { MiAgentCharacterSticker } from '@/models/AgentCharacter.js';

/** 描述入库/返回的最大长度（与 emoji.agentDescription 列一致） */
export const AGENT_STICKER_DESCRIPTION_MAX = 200;
/** 角色专属表情包库上限 */
export const AGENT_CHARACTER_STICKER_MAX = 50;
/** 角色表情 key 的合法字符 */
export const AGENT_CHARACTER_STICKER_KEY_RE = /^[a-zA-Z0-9_-]{1,32}$/;

/** 校验/规范化角色表情库条目：key 合法、fileId/description 非空，描述截断到上限（不合规条目静默剔除） */
export function normalizeCharacterStickerList(raw: unknown): MiAgentCharacterSticker[] {
	if (!Array.isArray(raw)) return [];
	const out: MiAgentCharacterSticker[] = [];
	for (const item of raw) {
		if (item == null || typeof item !== 'object') continue;
		const key = String((item as MiAgentCharacterSticker).key ?? '').trim();
		const fileId = String((item as MiAgentCharacterSticker).fileId ?? '').trim();
		const description = String((item as MiAgentCharacterSticker).description ?? '').trim();
		if (!AGENT_CHARACTER_STICKER_KEY_RE.test(key) || fileId === '' || description === '') continue;
		out.push({ key, fileId, description: description.slice(0, AGENT_STICKER_DESCRIPTION_MAX) });
	}
	return out;
}

/** 助手回复中的角色表情包标签语法 */
export const AGENT_STICKER_TAG_RE = /\[\[agent_sticker\s+key=([a-zA-Z0-9_-]{1,32})\s*\]\]/g;
/** 全站表情短代码（本地表情名只含字母数字下划线） */
export const AGENT_EMOJI_CODE_RE = /:([a-zA-Z0-9_]+):/g;

//#region 会话级表情包设置

/** 会话禁用列表的条目 id：全站表情 `emoji:<名字>`，角色表情包 `character:<key>` */
export const AGENT_STICKER_ID_RE = /^(?:emoji:[a-zA-Z0-9_]{1,128}|character:[a-zA-Z0-9_-]{1,32})$/;
/** 单会话禁用列表上限（角色表情包 50 + 全站表情量级有限） */
export const AGENT_SESSION_STICKER_DISABLED_MAX = 1000;

/** 规范化禁用 id 列表：丢弃非法/重复条目，超出上限截断 */
export function normalizeStickerDisabledIds(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	for (const item of raw) {
		if (typeof item !== 'string' || !AGENT_STICKER_ID_RE.test(item)) continue;
		seen.add(item);
		if (seen.size >= AGENT_SESSION_STICKER_DISABLED_MAX) break;
	}
	return [...seen];
}

/**
 * 发往模型的上下文里需要抹掉的表情包标记符集合。
 * 功能关闭时抹掉全部角色标签与全部本地表情名；否则只抹掉会话里禁用的条目。
 */
export type AgentStickerBlockRule = {
	allCharacterTags: boolean;
	characterKeys: ReadonlySet<string>;
	emojiNames: ReadonlySet<string>;
};

/** 用户消息里被屏蔽的表情包的替换文本（与未屏蔽时的「（表情 名字：描述）」同形，保留“用户发了个表情”的语义） */
export const AGENT_STICKER_USER_PLACEHOLDER = '（表情）';
/** 助手消息被移空时的兜底文本：刻意不含「表情」二字，避免模型把它当成可仿写的输出 */
export const AGENT_STICKER_ASSISTANT_EMPTY_PLACEHOLDER = '（…）';

/**
 * 把被屏蔽的表情包标记符从 LLM 视图中去掉，避免模型照着上下文里的旧标记继续输出。
 * 仅改发给模型的文本，入库原文与前端展示不动。
 * 用户消息里的被屏蔽表情换成占位文本；助手消息直接移除，整条被移空时用占位符兜底，避免向上游发送空内容。
 */
export function stripBlockedStickerTokensForLlm(text: string, rule: AgentStickerBlockRule, role: 'user' | 'assistant'): string {
	if (text.length === 0) return text;
	if (!rule.allCharacterTags && rule.characterKeys.size === 0 && rule.emojiNames.size === 0) return text;
	const replacement = role === 'user' ? AGENT_STICKER_USER_PLACEHOLDER : '';
	const out = text
		.replace(AGENT_STICKER_TAG_RE, (whole, key: string) => rule.allCharacterTags || rule.characterKeys.has(key) ? replacement : whole)
		.replace(AGENT_EMOJI_CODE_RE, (whole, name: string) => rule.emojiNames.has(name) ? replacement : whole);
	if (out === text) return text;
	if (role === 'user') return out;
	const tidy = out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
	return tidy === '' ? AGENT_STICKER_ASSISTANT_EMPTY_PLACEHOLDER : tidy;
}

//#endregion
