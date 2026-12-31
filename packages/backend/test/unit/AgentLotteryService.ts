/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import 'reflect-metadata';
import { describe, expect, test, vi, beforeEach } from 'vitest';
import { Logger } from '@nestjs/common';
import {
	AgentLotteryService,
	normalizeLotteryCreditAmount,
	pickPrizeByRemainingWeight,
	resolveLotteryStatus,
} from '@/core/AgentLotteryService.js';
import { MiAgentLottery } from '@/models/AgentLottery.js';
import { MiAgentLotteryPrize } from '@/models/AgentLotteryPrize.js';
import { MiAgentLotteryEntry } from '@/models/AgentLotteryEntry.js';
import { MiAgentModelUsageLog } from '@/models/AgentModelUsageLog.js';
import { MiUserProfile } from '@/models/UserProfile.js';

beforeEach(() => {
	vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
});

describe('AgentLotteryService pure helpers', () => {
	test('resolveLotteryStatus derives scheduled, active, ended, and stopped', () => {
		const startsAt = new Date('2027-01-01T00:00:00Z');
		const endsAt = new Date('2027-01-08T00:00:00Z');

		expect(resolveLotteryStatus({ startsAt, endsAt, stoppedAt: null }, new Date('2026-12-31T23:59:59Z'))).toBe('scheduled');
		expect(resolveLotteryStatus({ startsAt, endsAt, stoppedAt: null }, new Date('2027-01-01T00:00:00Z'))).toBe('active');
		expect(resolveLotteryStatus({ startsAt, endsAt, stoppedAt: null }, new Date('2027-01-05T12:00:00Z'))).toBe('active');
		expect(resolveLotteryStatus({ startsAt, endsAt, stoppedAt: null }, new Date('2027-01-08T00:00:00Z'))).toBe('ended');
		expect(resolveLotteryStatus({ startsAt, endsAt, stoppedAt: new Date('2027-01-02T00:00:00Z') }, new Date('2027-01-05T12:00:00Z'))).toBe('stopped');
	});

	test('normalizeLotteryCreditAmount accepts valid amounts and rejects excess precision or out-of-range values', () => {
		expect(normalizeLotteryCreditAmount(2027)).toBe(2027);
		expect(normalizeLotteryCreditAmount(202.7)).toBe(202.7);
		expect(normalizeLotteryCreditAmount(20.27)).toBe(20.27);
		expect(normalizeLotteryCreditAmount(0.01)).toBe(0.01);
		expect(normalizeLotteryCreditAmount(100000)).toBe(100000);

		expect(() => normalizeLotteryCreditAmount(0)).toThrow();
		expect(() => normalizeLotteryCreditAmount(-5)).toThrow();
		expect(() => normalizeLotteryCreditAmount(100000.01)).toThrow();
		expect(() => normalizeLotteryCreditAmount(1.234)).toThrow();
		expect(() => normalizeLotteryCreditAmount(Number.NaN)).toThrow();
	});

	test('pickPrizeByRemainingWeight selects accurately by remaining ticket slots', () => {
		const prizes = [
			{ id: 'p1', remainingQuantity: 2 },
			{ id: 'p2', remainingQuantity: 0 },
			{ id: 'p3', remainingQuantity: 3 },
		];
		expect(pickPrizeByRemainingWeight(prizes, 0).id).toBe('p1');
		expect(pickPrizeByRemainingWeight(prizes, 1).id).toBe('p1');
		expect(pickPrizeByRemainingWeight(prizes, 2).id).toBe('p3');
		expect(pickPrizeByRemainingWeight(prizes, 4).id).toBe('p3');
		expect(() => pickPrizeByRemainingWeight(prizes, 5)).toThrow();
	});
});

describe('AgentLotteryService transactional draw and stop', () => {
	function createDrawHarness(opts: {
		lottery?: Partial<MiAgentLottery>;
		prizes?: MiAgentLotteryPrize[];
		existingEntry?: MiAgentLotteryEntry | null;
		initialBalance?: number;
		notificationFailure?: boolean;
	} = {}) {
		const now = new Date();
		const lottery = new MiAgentLottery({
			id: 'lot1',
			createdAt: new Date(now.getTime() - 3600_000),
			updatedAt: new Date(now.getTime() - 3600_000),
			createdById: 'admin1',
			name: '元旦迎新抽奖',
			description: '快来（',
			startsAt: new Date(now.getTime() - 3600_000),
			endsAt: new Date(now.getTime() + 86400_000),
			stoppedAt: null,
			stoppedById: null,
			...opts.lottery,
		});
		const prizes = opts.prizes ?? [
			new MiAgentLotteryPrize({
				id: 'prize1',
				lotteryId: 'lot1',
				tierOrder: 1,
				tierName: '一等奖',
				prizeLabel: null,
				creditAmount: 2027,
				totalQuantity: 2,
				remainingQuantity: 2,
			}),
		];
		let entry: MiAgentLotteryEntry | null = opts.existingEntry ?? null;
		let balance = opts.initialBalance ?? 10;
		const insertedUsageLogs: Array<Record<string, unknown>> = [];
		const events: string[] = [];

		const db = {
			transaction: vi.fn(async (cb: (em: unknown) => Promise<unknown>) => {
				const em = {
					createQueryBuilder: (entity?: unknown) => {
						if (entity === MiAgentLottery) {
							return {
								setLock: () => ({
									where: () => ({
										getOne: async () => lottery,
									}),
								}),
							};
						}
						if (entity === MiAgentLotteryPrize) {
							return {
								where: () => ({
									orderBy: () => ({
										addOrderBy: () => ({
											getMany: async () => prizes.filter(p => p.remainingQuantity > 0),
										}),
									}),
								}),
							};
						}
						// update builder for prize decrement
						return {
							update: () => ({
								set: () => ({
									where: (_cond: string, params: { id: string }) => ({
										execute: async () => {
											const target = prizes.find(p => p.id === params.id && p.remainingQuantity > 0);
											if (!target) return { affected: 0 };
											target.remainingQuantity -= 1;
											return { affected: 1 };
										},
									}),
								}),
							}),
						};
					},
					findOne: async (entity: unknown) => {
						if (entity === MiAgentLotteryEntry) return entry;
						return null;
					},
					increment: async (entity: unknown, _criteria: unknown, _col: string, amount: number) => {
						expect(entity).toBe(MiUserProfile);
						balance += amount;
						return { affected: 1 };
					},
					insert: async (entity: unknown, row: Record<string, unknown>) => {
						if (entity === MiAgentModelUsageLog) {
							insertedUsageLogs.push(row);
						} else if (entity === MiAgentLotteryEntry) {
							entry = new MiAgentLotteryEntry(row as Partial<MiAgentLotteryEntry>);
						}
					},
					update: async (entity: unknown, _criteria: unknown, patch: Partial<MiAgentLottery & MiAgentLotteryEntry>) => {
						if (entity === MiAgentLottery) {
							Object.assign(lottery, patch);
						} else if (entity === MiAgentLotteryEntry && entry) {
							Object.assign(entry, patch);
						}
					},
					findOneOrFail: async (entity: unknown) => {
						expect(entity).toBe(MiUserProfile);
						return { agentCreditBalance: balance };
					},
				};
				const res = await cb(em);
				events.push('commit');
				return res;
			}),
		};

		let seq = 0;
		const idService = { gen: () => `gen_${++seq}` };
		const metaService = { fetch: vi.fn(async () => ({ iconUrl: 'https://example.test/icon.png', logoImageUrl: null })) };
		const notificationService = {
			createNotification: vi.fn(() => {
				events.push('notification');
				if (opts.notificationFailure) throw new Error('notify boom');
			}),
		};
		const userEntityService = { packMany: vi.fn(async () => []) };

		const service = new AgentLotteryService(
			{} as never,
			{} as never,
			{} as never,
			{} as never,
			db as never,
			idService as never,
			metaService as never,
			notificationService as never,
			userEntityService as never,
		);

		return {
			service,
			lottery,
			prizes,
			getEntry: () => entry,
			getBalance: () => balance,
			insertedUsageLogs,
			events,
			notificationService,
		};
	}

	test('draw atomically decrements stock, issues admin_reward with lottery name as reason, and notifies after commit', async () => {
		const h = createDrawHarness({ initialBalance: 50 });
		const res = await h.service.draw('lot1', 'user1');

		expect(res.winner.tierName).toBe('一等奖');
		expect(res.winner.creditAmount).toBe(2027);
		expect(res.newBalance).toBe(2077);
		expect(res.remainingPrizes).toBe(1);
		expect(h.prizes[0].remainingQuantity).toBe(1);

		expect(h.insertedUsageLogs).toHaveLength(1);
		expect(h.insertedUsageLogs[0]).toMatchObject({
			userId: 'user1',
			usageKind: 'admin_reward',
			status: 'success',
			errorCode: '元旦迎新抽奖',
			cost: -2027,
		});

		expect(h.getEntry()?.drawnAt).toBeInstanceOf(Date);
		expect(h.getEntry()?.enteredAt).toBeInstanceOf(Date);
		expect(h.events).toEqual(['commit', 'notification']);
		expect(h.notificationService.createNotification).toHaveBeenCalledTimes(1);
	});

	test('notification failure does not fail a committed draw', async () => {
		const h = createDrawHarness({ notificationFailure: true });
		const res = await h.service.draw('lot1', 'user1');
		expect(res.winner.creditAmount).toBe(2027);
		expect(h.getBalance()).toBe(2037);
	});

	test('delays notification dispatch when notifyDelayMs is specified so UI animation is not spoiled', async () => {
		vi.useFakeTimers();
		try {
			const h = createDrawHarness({ initialBalance: 10 });
			const res = await h.service.draw('lot1', 'user1', { notifyDelayMs: 4500 });
			expect(res.winner.creditAmount).toBe(2027);
			expect(h.notificationService.createNotification).not.toHaveBeenCalled();

			vi.advanceTimersByTime(4499);
			expect(h.notificationService.createNotification).not.toHaveBeenCalled();

			vi.advanceTimersByTime(1);
			expect(h.notificationService.createNotification).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	test('prevents duplicate draw for the same user', async () => {
		const h = createDrawHarness({
			existingEntry: new MiAgentLotteryEntry({
				id: 'e1',
				lotteryId: 'lot1',
				userId: 'user1',
				enteredAt: new Date(),
				drawnAt: new Date(),
				creditAmount: 2027,
			}),
		});
		await expect(h.service.draw('lot1', 'user1')).rejects.toMatchObject({ code: 'LOTTERY_ALREADY_DRAWN' });
		expect(h.insertedUsageLogs).toHaveLength(0);
	});

	test('blocks draw when lottery is stopped or sold out', async () => {
		const stoppedHarness = createDrawHarness({ lottery: { stoppedAt: new Date() } });
		await expect(stoppedHarness.service.draw('lot1', 'user1')).rejects.toMatchObject({ code: 'LOTTERY_STOPPED' });

		const soldOutHarness = createDrawHarness({
			prizes: [
				new MiAgentLotteryPrize({
					id: 'prize1',
					lotteryId: 'lot1',
					tierOrder: 1,
					tierName: '一等奖',
					prizeLabel: null,
					creditAmount: 2027,
					totalQuantity: 2,
					remainingQuantity: 0,
				}),
			],
		});
		await expect(soldOutHarness.service.draw('lot1', 'user1')).rejects.toMatchObject({ code: 'LOTTERY_SOLD_OUT' });
	});

	test('stopLottery sets stoppedAt on active lottery and rejects double stop', async () => {
		const h = createDrawHarness();
		const stopped = await h.service.stopLottery('lot1', 'admin1');
		expect(typeof stopped.stoppedAt).toBe('string');
		expect(h.lottery.stoppedAt).toBeInstanceOf(Date);
		expect(h.lottery.stoppedById).toBe('admin1');

		await expect(h.service.stopLottery('lot1', 'admin1')).rejects.toMatchObject({ code: 'LOTTERY_ALREADY_FINISHED' });
	});
});
