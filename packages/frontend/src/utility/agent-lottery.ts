/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';

export type LotteryStatus = 'scheduled' | 'active' | 'ended' | 'stopped';

export type LotteryPrize = {
	id: string;
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
	totalQuantity: number;
	remainingQuantity: number;
	drawnQuantity: number;
};

export type MyLotteryEntry = {
	enteredAt: string | null;
	dismissedAt: string | null;
	drawnAt: string | null;
	prizeId: string | null;
	tierOrder: number | null;
	tierName: string | null;
	prizeLabel: string | null;
	creditAmount: number | null;
};

export type LotteryWinner = {
	id: string;
	drawnAt: string;
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
	user: Misskey.entities.UserLite | null;
};

export type PublicLottery = {
	id: string;
	name: string;
	description: string;
	startsAt: string;
	endsAt: string;
	stoppedAt: string | null;
	status: LotteryStatus;
	totalPrizes: number;
	remainingPrizes: number;
	winnerCount: number;
	enteredCount: number;
	prizes: LotteryPrize[];
	myEntry: MyLotteryEntry | null;
	createdAt: string;
};

export type AdminLottery = PublicLottery & {
	dismissedCount: number;
	totalCreditConfigured: number;
	totalCreditIssued: number;
	createdBy: Misskey.entities.UserLite | null;
	stoppedBy: Misskey.entities.UserLite | null;
};

export type AdminWinnerRecord = {
	id: string;
	userId: string;
	user: Misskey.entities.UserLite | null;
	enteredAt: string | null;
	drawnAt: string;
	prizeId: string | null;
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
	usageLogId: string | null;
};

export type LotteryPrizeInput = {
	tierOrder?: number;
	tierName: string;
	prizeLabel?: string | null;
	creditAmount: number;
	totalQuantity: number;
};

const rawApi = misskeyApi as unknown as <T>(endpoint: string, params?: Record<string, unknown>) => Promise<T>;

export const lotteryApi = {
	popup: () => rawApi<{ lottery: PublicLottery | null; serverNow: string }>('agents/lotteries/popup', {}),
	list: (limit = 30) => rawApi<{ items: PublicLottery[]; serverNow: string }>('agents/lotteries/list', { limit }),
	show: (lotteryId: string) => rawApi<{ lottery: PublicLottery; recentWinners: LotteryWinner[]; serverNow: string }>('agents/lotteries/show', { lotteryId }),
	enter: (lotteryId: string) => rawApi<{ ok: boolean }>('agents/lotteries/enter', { lotteryId }),
	dismiss: (lotteryId: string) => rawApi<{ ok: boolean }>('agents/lotteries/dismiss', { lotteryId }),
	draw: (lotteryId: string) => rawApi<{
		winner: {
			id: string;
			drawnAt: string;
			prizeId: string;
			tierOrder: number;
			tierName: string;
			prizeLabel: string | null;
			creditAmount: number;
		};
		newBalance: number;
		remainingPrizes: number;
	}>('agents/lotteries/draw', { lotteryId }),

	adminList: (params: { status?: 'all' | LotteryStatus; page?: number; pageSize?: number }) =>
		rawApi<{ items: AdminLottery[]; total: number; page: number; pageSize: number; serverNow: string }>('admin/agents/lotteries/list', params),
	adminCreate: (params: {
		name: string;
		description?: string | null;
		startsAt?: string | null;
		endsAt: string;
		prizes: LotteryPrizeInput[];
	}) => rawApi<AdminLottery>('admin/agents/lotteries/create', params),
	adminUpdate: (params: {
		lotteryId: string;
		name?: string;
		description?: string;
		startsAt?: string | null;
		endsAt?: string;
		prizes?: LotteryPrizeInput[];
	}) => rawApi<AdminLottery>('admin/agents/lotteries/update', params),
	adminStop: (lotteryId: string) => rawApi<{ stoppedAt: string }>('admin/agents/lotteries/stop', { lotteryId }),
	adminDetail: (params: {
		lotteryId: string;
		page?: number;
		pageSize?: number;
		tierOrder?: number | null;
		query?: string | null;
	}) => rawApi<{
		lottery: AdminLottery;
		records: { items: AdminWinnerRecord[]; total: number; page: number; pageSize: number };
		serverNow: string;
	}>('admin/agents/lotteries/detail', params),
};

export function formatLotteryCredit(amount: number): string {
	const rounded = Math.round(amount * 100) / 100;
	if (Number.isInteger(rounded)) return String(rounded);
	return rounded.toFixed(2).replace(/0$/, '');
}

export function formatLotteryDateTime(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	const y = d.getFullYear();
	const mo = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	const h = String(d.getHours()).padStart(2, '0');
	const mi = String(d.getMinutes()).padStart(2, '0');
	return `${y}-${mo}-${day} ${h}:${mi}`;
}

export function formatLotteryCountdown(targetIso: string, nowMs: number): string {
	const diff = new Date(targetIso).getTime() - nowMs;
	if (diff <= 0) return '00:00:00';
	const totalSec = Math.floor(diff / 1000);
	const days = Math.floor(totalSec / 86400);
	const hours = Math.floor((totalSec % 86400) / 3600);
	const mins = Math.floor((totalSec % 3600) / 60);
	const secs = totalSec % 60;
	const hh = String(hours).padStart(2, '0');
	const mm = String(mins).padStart(2, '0');
	const ss = String(secs).padStart(2, '0');
	return days > 0 ? `${days}天 ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

export function lotteryStatusLabel(status: LotteryStatus, remainingPrizes?: number): string {
	if (status === 'active' && remainingPrizes === 0) return '已抽完';
	switch (status) {
		case 'active': return '进行中';
		case 'scheduled': return '即将开始';
		case 'ended': return '已结束';
		case 'stopped': return '已停止';
	}
}

export function tierIconClass(tierOrder: number): string {
	if (tierOrder <= 1) return 'ti ti-crown';
	if (tierOrder === 2) return 'ti ti-diamond';
	if (tierOrder === 3) return 'ti ti-star-filled';
	return 'ti ti-gift';
}

export function displayWinnerName(user: Misskey.entities.UserLite | null): string {
	if (!user) return '神秘用户';
	return (user.name && user.name.trim()) ? user.name.trim() : `@${user.username}`;
}

/** 将 Date 转为 datetime-local 输入值（本地时区 YYYY-MM-DDTHH:mm） */
export function toDatetimeLocalValue(d: Date): string {
	const y = d.getFullYear();
	const mo = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	const h = String(d.getHours()).padStart(2, '0');
	const mi = String(d.getMinutes()).padStart(2, '0');
	return `${y}-${mo}-${day}T${h}:${mi}`;
}

/**
 * 抽奖滚轮动画期间暂缓「奖励入账」弹窗提示，防止动画未停时提前剧透中奖结果；
 * 动画结束（或组件卸载）时立即全部释放，与礼花动效同步呈现。
 */
let lotterySpinning = false;
const deferredRewardToasts: Array<() => void> = [];

export function setLotterySpinningState(spinning: boolean): void {
	lotterySpinning = spinning;
	if (!spinning && deferredRewardToasts.length > 0) {
		const queued = deferredRewardToasts.splice(0, deferredRewardToasts.length);
		for (const fn of queued) fn();
	}
}

export function deferRewardToastIfSpinning(notification: { type?: string; customHeader?: string | null }, show: () => void): boolean {
	if (lotterySpinning && notification.type === 'app' && notification.customHeader === '奖励入账') {
		deferredRewardToasts.push(show);
		return true;
	}
	return false;
}
