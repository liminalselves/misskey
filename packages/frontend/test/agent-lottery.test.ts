/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	displayWinnerName,
	formatLotteryCountdown,
	formatLotteryCredit,
	lotteryStatusLabel,
	tierIconClass,
} from '@/utility/agent-lottery.js';

describe('agent-lottery frontend helpers', () => {
	test('formatLotteryCredit trims unnecessary trailing zeros cleanly', () => {
		expect(formatLotteryCredit(2027)).toBe('2027');
		expect(formatLotteryCredit(202.7)).toBe('202.7');
		expect(formatLotteryCredit(20.27)).toBe('20.27');
		expect(formatLotteryCredit(10.50)).toBe('10.5');
	});

	test('formatLotteryCountdown formats remaining time and clamps expired dates', () => {
		const base = new Date('2027-01-01T00:00:00Z').getTime();
		expect(formatLotteryCountdown(new Date(base + 90_061_000).toISOString(), base)).toBe('1天 01:01:01');
		expect(formatLotteryCountdown(new Date(base + 3_665_000).toISOString(), base)).toBe('01:01:05');
		expect(formatLotteryCountdown(new Date(base - 1000).toISOString(), base)).toBe('00:00:00');
	});

	test('lotteryStatusLabel distinguishes active sold-out from active available', () => {
		expect(lotteryStatusLabel('active', 5)).toBe('进行中');
		expect(lotteryStatusLabel('active', 0)).toBe('已抽完');
		expect(lotteryStatusLabel('scheduled', 10)).toBe('即将开始');
		expect(lotteryStatusLabel('ended', 0)).toBe('已结束');
		expect(lotteryStatusLabel('stopped', 3)).toBe('已停止');
	});

	test('tierIconClass and displayWinnerName return expected display values', () => {
		expect(tierIconClass(1)).toBe('ti ti-crown');
		expect(tierIconClass(2)).toBe('ti ti-diamond');
		expect(tierIconClass(3)).toBe('ti ti-star-filled');
		expect(tierIconClass(4)).toBe('ti ti-gift');
		expect(displayWinnerName(null)).toBe('神秘用户');
		expect(displayWinnerName({ name: '小明', username: 'xiaoming' } as never)).toBe('小明');
		expect(displayWinnerName({ name: null, username: 'xiaoming' } as never)).toBe('@xiaoming');
	});
});
