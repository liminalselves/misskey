/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { ACHIEVEMENT_TYPES } from '@/models/UserProfile.js';

export type AgentAchievementType = Extract<typeof ACHIEVEMENT_TYPES[number], `agent${string}`>;

export type AgentCountTier = { type: AgentAchievementType; count: number };

/** Cumulative tiers, ascending by count: grant order is notification order. */
export const AGENT_CHAT_TIERS = [
	{ type: 'agentFirstChat', count: 1 },
	{ type: 'agentChat100', count: 100 },
	{ type: 'agentChat1000', count: 1000 },
] as const satisfies readonly AgentCountTier[];

export const AGENT_IMAGE_TIERS = [
	{ type: 'agentImage1', count: 1 },
	{ type: 'agentImage100', count: 100 },
] as const satisfies readonly AgentCountTier[];

/** "agentCreditLow" fires when a deduction takes the balance from >= this value to below it. */
export const AGENT_CREDIT_LOW_THRESHOLD = 0.5;
/** Replies in one session within one Beijing day. */
export const AGENT_CHAT_MARATHON_TURNS = 100;
/** Distinct characters chatted with within one Beijing day. */
export const AGENT_MANY_CHARACTERS_PER_DAY = 5;
/** Session age in days after which continuing to chat counts. */
export const AGENT_VETERAN_SESSION_DAYS = 100;

/** Balances are doubles and the pre-deduction balance is reconstructed as `after + cost`. */
const BALANCE_EPSILON = 1e-9;

const BEIJING_OFFSET_MS = 8 * 3600_000;

function beijingParts(d: Date): { month: number; day: number; hour: number } {
	const bj = new Date(d.getTime() + BEIJING_OFFSET_MS);
	return { month: bj.getUTCMonth() + 1, day: bj.getUTCDate(), hour: bj.getUTCHours() };
}

/** Beijing date as yyyyMMdd, used in per-day Redis keys. */
export function beijingDayKey(d: Date): string {
	return new Date(d.getTime() + BEIJING_OFFSET_MS).toISOString().slice(0, 10).replace(/-/g, '');
}

/** Seconds until the next Beijing midnight plus a one-hour margin, so a counter never expires early. */
export function secondsUntilBeijingDayEnd(d: Date): number {
	const bjMs = d.getTime() + BEIJING_OFFSET_MS;
	const nextMidnight = Math.floor(bjMs / 86400_000) * 86400_000 + 86400_000;
	return Math.ceil((nextMidnight - bjMs) / 1000) + 3600;
}

/** Beijing time 03:00-04:59. */
export function isAgentMidnightChat(d: Date): boolean {
	const { hour } = beijingParts(d);
	return hour >= 3 && hour < 5;
}

/** Beijing time January 1st, 00:00-00:59. */
export function isAgentNewYearChat(d: Date): boolean {
	const { month, day, hour } = beijingParts(d);
	return month === 1 && day === 1 && hour === 0;
}

export function isAgentVeteranSession(sessionCreatedAt: Date, now: Date): boolean {
	return now.getTime() - sessionCreatedAt.getTime() >= AGENT_VETERAN_SESSION_DAYS * 86400_000;
}

export function crossedCreditLowThreshold(balanceBefore: number, balanceAfter: number): boolean {
	if (!Number.isFinite(balanceBefore) || !Number.isFinite(balanceAfter)) return false;
	return balanceBefore + BALANCE_EPSILON >= AGENT_CREDIT_LOW_THRESHOLD && balanceAfter < AGENT_CREDIT_LOW_THRESHOLD;
}

export function pendingTiers<T extends AgentCountTier>(tiers: readonly T[], claimed: ReadonlySet<string>): T[] {
	return tiers.filter(t => !claimed.has(t.type));
}

export function tiersReached<T extends AgentCountTier>(tiers: readonly T[], total: number): T[] {
	return tiers.filter(t => total >= t.count);
}
