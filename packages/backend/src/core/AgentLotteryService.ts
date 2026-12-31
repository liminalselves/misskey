/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { randomInt } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { bindThis } from '@/decorators.js';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';
import { MetaService } from '@/core/MetaService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { ApiError } from '@/server/api/error.js';
import type {
	AgentLotteriesRepository,
	AgentLotteryEntriesRepository,
	AgentLotteryPrizesRepository,
	UsersRepository,
} from '@/models/_.js';
import { MiAgentLottery, type AgentLotteryStatus } from '@/models/AgentLottery.js';
import { MiAgentLotteryPrize } from '@/models/AgentLotteryPrize.js';
import { MiAgentLotteryEntry } from '@/models/AgentLotteryEntry.js';
import { MiAgentModelUsageLog } from '@/models/AgentModelUsageLog.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import type { Packed } from '@/misc/json-schema.js';

export const lotteryErrors = {
	noSuchLottery: {
		message: 'No such lottery.',
		code: 'NO_SUCH_LOTTERY',
		id: 'b8c4e1a2-7f3d-4c9a-9e2b-5d1a6f8c3e01',
		httpStatusCode: 404,
	},
	invalidTimeRange: {
		message: 'End time must be strictly after start time.',
		code: 'INVALID_TIME_RANGE',
		id: 'c9d5f2b3-8a4e-4d0b-af3c-6e2b7a9d4f02',
		httpStatusCode: 400,
	},
	invalidPrizeConfig: {
		message: 'Invalid prize configuration.',
		code: 'INVALID_PRIZE_CONFIG',
		id: 'd0e6a3c4-9b5f-4e1c-b04d-7f3c8b0e5a03',
		httpStatusCode: 400,
	},
	notStarted: {
		message: 'This lottery has not started yet.',
		code: 'LOTTERY_NOT_STARTED',
		id: 'e1f7b4d5-0c6a-4f2d-c15e-8a4d9c1f6b04',
		httpStatusCode: 400,
	},
	ended: {
		message: 'This lottery has already ended.',
		code: 'LOTTERY_ENDED',
		id: 'f2a8c5e6-1d7b-4a3e-d26f-9b5e0d2a7c05',
		httpStatusCode: 400,
	},
	stopped: {
		message: 'This lottery has been stopped.',
		code: 'LOTTERY_STOPPED',
		id: 'a3b9d6f7-2e8c-4b4f-e37a-0c6f1e3b8d06',
		httpStatusCode: 400,
	},
	alreadyDrawn: {
		message: 'You have already drawn in this lottery.',
		code: 'LOTTERY_ALREADY_DRAWN',
		id: 'b4c0e7a8-3f9d-4c5a-f48b-1d7a2f4c9e07',
		httpStatusCode: 409,
	},
	soldOut: {
		message: 'All prizes in this lottery have been claimed.',
		code: 'LOTTERY_SOLD_OUT',
		id: 'c5d1f8b9-4a0e-4d6b-a59c-2e8b3a5d0f08',
		httpStatusCode: 409,
	},
	profileMissing: {
		message: 'User credit profile is missing.',
		code: 'USER_PROFILE_MISSING',
		id: 'd6e2a9c0-5b1f-4e7c-b60d-3f9c4b6e1a09',
		httpStatusCode: 400,
	},
	cannotEditPrizesAfterDraw: {
		message: 'Cannot modify prize tiers or start time after users have already drawn.',
		code: 'LOTTERY_HAS_DRAWS',
		id: 'e7f3b0d1-6c2a-4f8d-c71e-4a0d5c7f2b10',
		httpStatusCode: 409,
	},
	alreadyStoppedOrEnded: {
		message: 'This lottery is already stopped or ended.',
		code: 'LOTTERY_ALREADY_FINISHED',
		id: 'f8a4c1e2-7d3b-4a9e-d82f-5b1e6d8a3c11',
		httpStatusCode: 409,
	},
} as const;

export type LotteryPrizeInput = {
	tierOrder?: number;
	tierName: string;
	prizeLabel?: string | null;
	creditAmount: number;
	totalQuantity: number;
};

export type PackedLotteryPrize = {
	id: string;
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
	totalQuantity: number;
	remainingQuantity: number;
	drawnQuantity: number;
};

export type PackedMyLotteryEntry = {
	enteredAt: string | null;
	dismissedAt: string | null;
	drawnAt: string | null;
	prizeId: string | null;
	tierOrder: number | null;
	tierName: string | null;
	prizeLabel: string | null;
	creditAmount: number | null;
};

export type PackedLotteryWinner = {
	id: string;
	drawnAt: string;
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
	user: Packed<'UserLite'> | null;
};

export type PackedPublicLottery = {
	id: string;
	name: string;
	description: string;
	startsAt: string;
	endsAt: string;
	stoppedAt: string | null;
	status: AgentLotteryStatus;
	totalPrizes: number;
	remainingPrizes: number;
	winnerCount: number;
	enteredCount: number;
	prizes: PackedLotteryPrize[];
	myEntry: PackedMyLotteryEntry | null;
	createdAt: string;
};

export type PackedAdminLottery = PackedPublicLottery & {
	dismissedCount: number;
	totalCreditConfigured: number;
	totalCreditIssued: number;
	createdBy: Packed<'UserLite'> | null;
	stoppedBy: Packed<'UserLite'> | null;
};

export type PackedAdminWinnerRecord = {
	id: string;
	userId: string;
	user: Packed<'UserLite'> | null;
	enteredAt: string | null;
	drawnAt: string;
	prizeId: string | null;
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
	usageLogId: string | null;
};

/** 根据当前时间与手动停止时间推导抽奖状态 */
export function resolveLotteryStatus(
	lottery: { startsAt: Date; endsAt: Date; stoppedAt: Date | null },
	now: Date = new Date(),
): AgentLotteryStatus {
	if (lottery.stoppedAt != null) return 'stopped';
	if (now.getTime() < lottery.startsAt.getTime()) return 'scheduled';
	if (now.getTime() >= lottery.endsAt.getTime()) return 'ended';
	return 'active';
}

/** 校验并规范化奖品额度（0.01 ~ 100000，最多两位小数，不静默舍入） */
export function normalizeLotteryCreditAmount(amount: number): number {
	const rounded = Math.round(amount * 100) / 100;
	const tolerance = Number.EPSILON * Math.max(1, Math.abs(amount));
	if (!Number.isFinite(amount) || amount < 0.01 || amount > 100000 || Math.abs(amount - rounded) > tolerance) {
		throw new ApiError(lotteryErrors.invalidPrizeConfig);
	}
	return rounded;
}

/** 按剩余份数权重从奖池中选出中奖索引 */
export function pickPrizeByRemainingWeight<T extends { remainingQuantity: number }>(
	prizes: readonly T[],
	roll: number,
): T {
	let cursor = roll;
	for (const prize of prizes) {
		if (prize.remainingQuantity <= 0) continue;
		if (cursor < prize.remainingQuantity) return prize;
		cursor -= prize.remainingQuantity;
	}
	throw new ApiError(lotteryErrors.soldOut);
}

function packPrize(p: MiAgentLotteryPrize): PackedLotteryPrize {
	return {
		id: p.id,
		tierOrder: p.tierOrder,
		tierName: p.tierName,
		prizeLabel: p.prizeLabel,
		creditAmount: Number(p.creditAmount),
		totalQuantity: p.totalQuantity,
		remainingQuantity: p.remainingQuantity,
		drawnQuantity: Math.max(0, p.totalQuantity - p.remainingQuantity),
	};
}

function packMyEntry(e: MiAgentLotteryEntry | null | undefined): PackedMyLotteryEntry | null {
	if (!e) return null;
	return {
		enteredAt: e.enteredAt ? e.enteredAt.toISOString() : null,
		dismissedAt: e.dismissedAt ? e.dismissedAt.toISOString() : null,
		drawnAt: e.drawnAt ? e.drawnAt.toISOString() : null,
		prizeId: e.prizeId,
		tierOrder: e.tierOrderSnapshot,
		tierName: e.tierNameSnapshot,
		prizeLabel: e.prizeLabelSnapshot,
		creditAmount: e.creditAmount != null ? Number(e.creditAmount) : null,
	};
}

function parseIsoDateOrThrow(raw: string): Date {
	const d = new Date(raw);
	if (Number.isNaN(d.getTime())) {
		throw new ApiError(lotteryErrors.invalidTimeRange);
	}
	return d;
}

function sanitizePrizes(inputs: readonly LotteryPrizeInput[]): Array<{
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
	totalQuantity: number;
}> {
	if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 50) {
		throw new ApiError(lotteryErrors.invalidPrizeConfig);
	}
	return inputs.map((item, idx) => {
		const tierName = item.tierName.trim();
		if (tierName.length < 1 || tierName.length > 64) {
			throw new ApiError(lotteryErrors.invalidPrizeConfig);
		}
		const tierOrder = item.tierOrder != null ? Math.trunc(item.tierOrder) : (idx + 1);
		if (!Number.isInteger(tierOrder) || tierOrder < 1 || tierOrder > 100) {
			throw new ApiError(lotteryErrors.invalidPrizeConfig);
		}
		const rawLabel = item.prizeLabel?.trim() ?? '';
		if (rawLabel.length > 120) {
			throw new ApiError(lotteryErrors.invalidPrizeConfig);
		}
		const creditAmount = normalizeLotteryCreditAmount(item.creditAmount);
		if (!Number.isInteger(item.totalQuantity) || item.totalQuantity < 1 || item.totalQuantity > 100000) {
			throw new ApiError(lotteryErrors.invalidPrizeConfig);
		}
		return {
			tierOrder,
			tierName,
			prizeLabel: rawLabel === '' ? null : rawLabel,
			creditAmount,
			totalQuantity: item.totalQuantity,
		};
	});
}

type EntryStatsRow = {
	lotteryId: string;
	enteredCount: number | string;
	drawnCount: number | string;
	dismissedCount: number | string;
	totalCreditIssued: number | string | null;
};

@Injectable()
export class AgentLotteryService {
	private readonly logger = new Logger(AgentLotteryService.name);

	constructor(
		@Inject(DI.agentLotteriesRepository)
		private lotteriesRepository: AgentLotteriesRepository,

		@Inject(DI.agentLotteryPrizesRepository)
		private prizesRepository: AgentLotteryPrizesRepository,

		@Inject(DI.agentLotteryEntriesRepository)
		private entriesRepository: AgentLotteryEntriesRepository,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.db)
		private db: DataSource,

		private idService: IdService,
		private metaService: MetaService,
		private notificationService: NotificationService,
		private userEntityService: UserEntityService,
	) {}

	@bindThis
	private async fetchEntryStatsMap(lotteryIds: string[]): Promise<Map<string, {
		enteredCount: number;
		drawnCount: number;
		dismissedCount: number;
		totalCreditIssued: number;
	}>> {
		const map = new Map<string, { enteredCount: number; drawnCount: number; dismissedCount: number; totalCreditIssued: number }>();
		if (lotteryIds.length === 0) return map;

		const rows = await this.entriesRepository.createQueryBuilder('e')
			.select('e.lotteryId', 'lotteryId')
			.addSelect('COUNT(*) FILTER (WHERE e."enteredAt" IS NOT NULL)', 'enteredCount')
			.addSelect('COUNT(*) FILTER (WHERE e."drawnAt" IS NOT NULL)', 'drawnCount')
			.addSelect('COUNT(*) FILTER (WHERE e."dismissedAt" IS NOT NULL AND e."enteredAt" IS NULL AND e."drawnAt" IS NULL)', 'dismissedCount')
			.addSelect('COALESCE(SUM(CASE WHEN e."drawnAt" IS NOT NULL THEN e."creditAmount" ELSE 0 END), 0)', 'totalCreditIssued')
			.where('e.lotteryId IN (:...lotteryIds)', { lotteryIds })
			.groupBy('e.lotteryId')
			.getRawMany<EntryStatsRow>();

		for (const row of rows) {
			map.set(row.lotteryId, {
				enteredCount: Number(row.enteredCount ?? 0),
				drawnCount: Number(row.drawnCount ?? 0),
				dismissedCount: Number(row.dismissedCount ?? 0),
				totalCreditIssued: Math.round(Number(row.totalCreditIssued ?? 0) * 100) / 100,
			});
		}
		return map;
	}

	@bindThis
	private async fetchPrizesMap(lotteryIds: string[]): Promise<Map<string, MiAgentLotteryPrize[]>> {
		const map = new Map<string, MiAgentLotteryPrize[]>();
		if (lotteryIds.length === 0) return map;

		const rows = await this.prizesRepository.find({
			where: { lotteryId: In(lotteryIds) },
			order: { tierOrder: 'ASC', id: 'ASC' },
		});
		for (const row of rows) {
			const list = map.get(row.lotteryId);
			if (list) list.push(row);
			else map.set(row.lotteryId, [row]);
		}
		return map;
	}

	@bindThis
	private async packUsersMap(userIds: Array<string | null | undefined>): Promise<Map<string, Packed<'UserLite'>>> {
		const unique = [...new Set(userIds.filter((x): x is string => typeof x === 'string' && x.length > 0))];
		if (unique.length === 0) return new Map();
		const users = await this.usersRepository.findBy({ id: In(unique) });
		const packed = await this.userEntityService.packMany(users, null, { schema: 'UserLite' });
		return new Map(packed.map(u => [u.id, u]));
	}

	@bindThis
	private buildPublicLottery(
		lottery: MiAgentLottery,
		prizes: MiAgentLotteryPrize[],
		stats: { enteredCount: number; drawnCount: number } | undefined,
		myEntry: MiAgentLotteryEntry | null | undefined,
		now: Date,
	): PackedPublicLottery {
		const packedPrizes = prizes.map(packPrize);
		const totalPrizes = packedPrizes.reduce((s, p) => s + p.totalQuantity, 0);
		const remainingPrizes = packedPrizes.reduce((s, p) => s + p.remainingQuantity, 0);
		return {
			id: lottery.id,
			name: lottery.name,
			description: lottery.description,
			startsAt: lottery.startsAt.toISOString(),
			endsAt: lottery.endsAt.toISOString(),
			stoppedAt: lottery.stoppedAt ? lottery.stoppedAt.toISOString() : null,
			status: resolveLotteryStatus(lottery, now),
			totalPrizes,
			remainingPrizes,
			winnerCount: stats?.drawnCount ?? (totalPrizes - remainingPrizes),
			enteredCount: stats?.enteredCount ?? 0,
			prizes: packedPrizes,
			myEntry: packMyEntry(myEntry),
			createdAt: lottery.createdAt.toISOString(),
		};
	}

	/** 管理员创建抽奖活动 */
	@bindThis
	public async createLottery(
		adminUserId: string,
		input: {
			name: string;
			description?: string | null;
			startsAt?: string | null;
			endsAt: string;
			prizes: LotteryPrizeInput[];
		},
	): Promise<PackedAdminLottery> {
		const name = input.name.trim();
		if (name.length < 1 || name.length > 120) {
			throw new ApiError(lotteryErrors.invalidPrizeConfig);
		}
		const description = (input.description ?? '').trim();
		if (description.length > 2000) {
			throw new ApiError(lotteryErrors.invalidPrizeConfig);
		}
		const now = new Date();
		const startsAt = input.startsAt ? parseIsoDateOrThrow(input.startsAt) : now;
		const endsAt = parseIsoDateOrThrow(input.endsAt);
		if (endsAt.getTime() <= startsAt.getTime()) {
			throw new ApiError(lotteryErrors.invalidTimeRange);
		}
		const prizes = sanitizePrizes(input.prizes);

		const lotteryId = this.idService.gen();
		const created = await this.db.transaction(async em => {
			const lottery = new MiAgentLottery({
				id: lotteryId,
				createdAt: now,
				updatedAt: now,
				createdById: adminUserId,
				name,
				description,
				startsAt,
				endsAt,
				stoppedAt: null,
				stoppedById: null,
			});
			await em.insert(MiAgentLottery, lottery);

			const prizeRows = prizes.map(p => new MiAgentLotteryPrize({
				id: this.idService.gen(),
				lotteryId,
				tierOrder: p.tierOrder,
				tierName: p.tierName,
				prizeLabel: p.prizeLabel,
				creditAmount: p.creditAmount,
				totalQuantity: p.totalQuantity,
				remainingQuantity: p.totalQuantity,
			}));
			await em.insert(MiAgentLotteryPrize, prizeRows);
			return { lottery, prizeRows };
		});

		const userMap = await this.packUsersMap([adminUserId]);
		const base = this.buildPublicLottery(created.lottery, created.prizeRows, undefined, null, now);
		const totalCreditConfigured = Math.round(
			created.prizeRows.reduce((s, p) => s + p.creditAmount * p.totalQuantity, 0) * 100,
		) / 100;
		return {
			...base,
			dismissedCount: 0,
			totalCreditConfigured,
			totalCreditIssued: 0,
			createdBy: userMap.get(adminUserId) ?? null,
			stoppedBy: null,
		};
	}

	/** 管理员编辑抽奖活动（已有中奖后仅允许改名称/简介/结束时间） */
	@bindThis
	public async updateLottery(
		lotteryId: string,
		input: {
			name?: string;
			description?: string;
			startsAt?: string | null;
			endsAt?: string;
			prizes?: LotteryPrizeInput[];
		},
	): Promise<PackedAdminLottery> {
		const now = new Date();
		const updated = await this.db.transaction(async em => {
			const lottery = await em.createQueryBuilder(MiAgentLottery, 'l')
				.setLock('pessimistic_write')
				.where('l.id = :id', { id: lotteryId })
				.getOne();
			if (!lottery) throw new ApiError(lotteryErrors.noSuchLottery);
			if (lottery.stoppedAt != null) throw new ApiError(lotteryErrors.stopped);

			const drawnCount = await em.createQueryBuilder(MiAgentLotteryEntry, 'e')
				.where('e.lotteryId = :id AND e."drawnAt" IS NOT NULL', { id: lotteryId })
				.getCount();

			const nextName = input.name !== undefined ? input.name.trim() : lottery.name;
			if (nextName.length < 1 || nextName.length > 120) {
				throw new ApiError(lotteryErrors.invalidPrizeConfig);
			}
			const nextDesc = input.description !== undefined ? input.description.trim() : lottery.description;
			if (nextDesc.length > 2000) {
				throw new ApiError(lotteryErrors.invalidPrizeConfig);
			}

			let nextStartsAt = lottery.startsAt;
			if (input.startsAt !== undefined && input.startsAt !== null) {
				const parsedStart = parseIsoDateOrThrow(input.startsAt);
				if (parsedStart.getTime() !== lottery.startsAt.getTime() && drawnCount > 0) {
					throw new ApiError(lotteryErrors.cannotEditPrizesAfterDraw);
				}
				nextStartsAt = parsedStart;
			}

			const nextEndsAt = input.endsAt !== undefined ? parseIsoDateOrThrow(input.endsAt) : lottery.endsAt;
			if (nextEndsAt.getTime() <= nextStartsAt.getTime()) {
				throw new ApiError(lotteryErrors.invalidTimeRange);
			}

			await em.update(MiAgentLottery, { id: lotteryId }, {
				name: nextName,
				description: nextDesc,
				startsAt: nextStartsAt,
				endsAt: nextEndsAt,
				updatedAt: now,
			});

			if (input.prizes !== undefined) {
				if (drawnCount > 0) {
					throw new ApiError(lotteryErrors.cannotEditPrizesAfterDraw);
				}
				const sanitized = sanitizePrizes(input.prizes);
				await em.delete(MiAgentLotteryPrize, { lotteryId });
				const prizeRows = sanitized.map(p => new MiAgentLotteryPrize({
					id: this.idService.gen(),
					lotteryId,
					tierOrder: p.tierOrder,
					tierName: p.tierName,
					prizeLabel: p.prizeLabel,
					creditAmount: p.creditAmount,
					totalQuantity: p.totalQuantity,
					remainingQuantity: p.totalQuantity,
				}));
				await em.insert(MiAgentLotteryPrize, prizeRows);
			}

			const refreshed = await em.findOneOrFail(MiAgentLottery, { where: { id: lotteryId } });
			const refreshedPrizes = await em.find(MiAgentLotteryPrize, {
				where: { lotteryId },
				order: { tierOrder: 'ASC', id: 'ASC' },
			});
			return { lottery: refreshed, prizes: refreshedPrizes };
		});

		const [statsMap, userMap] = await Promise.all([
			this.fetchEntryStatsMap([lotteryId]),
			this.packUsersMap([updated.lottery.createdById, updated.lottery.stoppedById]),
		]);
		const stats = statsMap.get(lotteryId);
		const base = this.buildPublicLottery(updated.lottery, updated.prizes, stats, null, now);
		const totalCreditConfigured = Math.round(
			updated.prizes.reduce((s, p) => s + Number(p.creditAmount) * p.totalQuantity, 0) * 100,
		) / 100;
		return {
			...base,
			dismissedCount: stats?.dismissedCount ?? 0,
			totalCreditConfigured,
			totalCreditIssued: stats?.totalCreditIssued ?? 0,
			createdBy: updated.lottery.createdById ? (userMap.get(updated.lottery.createdById) ?? null) : null,
			stoppedBy: updated.lottery.stoppedById ? (userMap.get(updated.lottery.stoppedById) ?? null) : null,
		};
	}

	/** 管理员立即停止抽奖（行锁保证与在途抽奖互斥） */
	@bindThis
	public async stopLottery(lotteryId: string, adminUserId: string): Promise<{ stoppedAt: string }> {
		const now = new Date();
		const stoppedAt = await this.db.transaction(async em => {
			const lottery = await em.createQueryBuilder(MiAgentLottery, 'l')
				.setLock('pessimistic_write')
				.where('l.id = :id', { id: lotteryId })
				.getOne();
			if (!lottery) throw new ApiError(lotteryErrors.noSuchLottery);
			const status = resolveLotteryStatus(lottery, now);
			if (status === 'stopped' || status === 'ended') {
				throw new ApiError(lotteryErrors.alreadyStoppedOrEnded);
			}
			await em.update(MiAgentLottery, { id: lotteryId }, {
				stoppedAt: now,
				stoppedById: adminUserId,
				updatedAt: now,
			});
			return now;
		});
		return { stoppedAt: stoppedAt.toISOString() };
	}

	/** 启动弹窗查询：返回当前最优先且未跳过/未进入/未抽奖的进行中抽奖 */
	@bindThis
	public async getPopupLotteryForUser(userId: string): Promise<{ lottery: PackedPublicLottery | null; serverNow: string }> {
		const now = new Date();
		const candidate = await this.lotteriesRepository.createQueryBuilder('l')
			.where('l."stoppedAt" IS NULL')
			.andWhere('l."startsAt" <= :now AND l."endsAt" > :now', { now })
			.andWhere(`EXISTS (
				SELECT 1 FROM "agent_lottery_prize" p
				WHERE p."lotteryId" = l."id" AND p."remainingQuantity" > 0
			)`)
			.andWhere(`NOT EXISTS (
				SELECT 1 FROM "agent_lottery_entry" e
				WHERE e."lotteryId" = l."id"
					AND e."userId" = :userId
					AND (e."enteredAt" IS NOT NULL OR e."dismissedAt" IS NOT NULL OR e."drawnAt" IS NOT NULL)
			)`, { userId })
			.orderBy('l.startsAt', 'DESC')
			.addOrderBy('l.id', 'DESC')
			.take(1)
			.getOne();

		if (!candidate) {
			return { lottery: null, serverNow: now.toISOString() };
		}

		const [prizesMap, statsMap] = await Promise.all([
			this.fetchPrizesMap([candidate.id]),
			this.fetchEntryStatsMap([candidate.id]),
		]);

		return {
			lottery: this.buildPublicLottery(
				candidate,
				prizesMap.get(candidate.id) ?? [],
				statsMap.get(candidate.id),
				null,
				now,
			),
			serverNow: now.toISOString(),
		};
	}

	/** 用户侧抽奖列表（进行中优先，其次即将开始，再其次历史活动） */
	@bindThis
	public async listPublicLotteriesForUser(userId: string, limit = 30): Promise<{ items: PackedPublicLottery[]; serverNow: string }> {
		const now = new Date();
		const lotteries = await this.lotteriesRepository.find({
			order: { createdAt: 'DESC', id: 'DESC' },
			take: Math.min(Math.max(1, limit), 100),
		});
		if (lotteries.length === 0) {
			return { items: [], serverNow: now.toISOString() };
		}

		const ids = lotteries.map(l => l.id);
		const [prizesMap, statsMap, myEntries] = await Promise.all([
			this.fetchPrizesMap(ids),
			this.fetchEntryStatsMap(ids),
			this.entriesRepository.find({ where: { lotteryId: In(ids), userId } }),
		]);
		const entryMap = new Map(myEntries.map(e => [e.lotteryId, e]));

		const items = lotteries.map(l =>
			this.buildPublicLottery(l, prizesMap.get(l.id) ?? [], statsMap.get(l.id), entryMap.get(l.id), now),
		);

		const statusRank: Record<AgentLotteryStatus, number> = {
			active: 0,
			scheduled: 1,
			ended: 2,
			stopped: 3,
		};
		items.sort((a, b) => {
			const rankDiff = statusRank[a.status] - statusRank[b.status];
			if (rankDiff !== 0) return rankDiff;
			if (a.status === 'active') {
				const aAvail = a.remainingPrizes > 0 ? 0 : 1;
				const bAvail = b.remainingPrizes > 0 ? 0 : 1;
				if (aAvail !== bAvail) return aAvail - bAvail;
			}
			return b.createdAt.localeCompare(a.createdAt);
		});

		return { items, serverNow: now.toISOString() };
	}

	/** 用户查看单场抽奖详情 + 最新中奖弹幕列表 */
	@bindThis
	public async showPublicLottery(lotteryId: string, userId: string): Promise<{
		lottery: PackedPublicLottery;
		recentWinners: PackedLotteryWinner[];
		serverNow: string;
	}> {
		const now = new Date();
		const lottery = await this.lotteriesRepository.findOneBy({ id: lotteryId });
		if (!lottery) throw new ApiError(lotteryErrors.noSuchLottery);

		const [prizesMap, statsMap, myEntry, winnerEntries] = await Promise.all([
			this.fetchPrizesMap([lotteryId]),
			this.fetchEntryStatsMap([lotteryId]),
			this.entriesRepository.findOneBy({ lotteryId, userId }),
			this.entriesRepository.createQueryBuilder('e')
				.where('e.lotteryId = :lotteryId AND e."drawnAt" IS NOT NULL', { lotteryId })
				.orderBy('e.drawnAt', 'DESC')
				.addOrderBy('e.id', 'DESC')
				.take(60)
				.getMany(),
		]);

		const userMap = await this.packUsersMap(winnerEntries.map(e => e.userId));
		const recentWinners: PackedLotteryWinner[] = winnerEntries
			.filter(e => e.drawnAt != null)
			.map(e => ({
				id: e.id,
				drawnAt: e.drawnAt!.toISOString(),
				tierOrder: e.tierOrderSnapshot ?? 99,
				tierName: e.tierNameSnapshot ?? '奖品',
				prizeLabel: e.prizeLabelSnapshot,
				creditAmount: Number(e.creditAmount ?? 0),
				user: userMap.get(e.userId) ?? null,
			}));

		return {
			lottery: this.buildPublicLottery(lottery, prizesMap.get(lotteryId) ?? [], statsMap.get(lotteryId), myEntry, now),
			recentWinners,
			serverNow: now.toISOString(),
		};
	}

	/** 标记用户点击了「参与抽奖」（此后不再自动弹出该活动引导弹窗） */
	@bindThis
	public async markEntered(lotteryId: string, userId: string): Promise<{ ok: true }> {
		const exists = await this.lotteriesRepository.existsBy({ id: lotteryId });
		if (!exists) throw new ApiError(lotteryErrors.noSuchLottery);

		const now = new Date();
		const entryId = this.idService.gen();
		await this.entriesRepository.query(
			`INSERT INTO "agent_lottery_entry" ("id", "createdAt", "updatedAt", "lotteryId", "userId", "enteredAt")
			 VALUES ($1, $2, $2, $3, $4, $2)
			 ON CONFLICT ("lotteryId", "userId")
			 DO UPDATE SET
				"enteredAt" = COALESCE("agent_lottery_entry"."enteredAt", EXCLUDED."enteredAt"),
				"updatedAt" = EXCLUDED."updatedAt"`,
			[entryId, now, lotteryId, userId],
		);
		return { ok: true };
	}

	/** 标记用户勾选了「不再显示」并关闭弹窗 */
	@bindThis
	public async markDismissed(lotteryId: string, userId: string): Promise<{ ok: true }> {
		const exists = await this.lotteriesRepository.existsBy({ id: lotteryId });
		if (!exists) throw new ApiError(lotteryErrors.noSuchLottery);

		const now = new Date();
		const entryId = this.idService.gen();
		await this.entriesRepository.query(
			`INSERT INTO "agent_lottery_entry" ("id", "createdAt", "updatedAt", "lotteryId", "userId", "dismissedAt")
			 VALUES ($1, $2, $2, $3, $4, $2)
			 ON CONFLICT ("lotteryId", "userId")
			 DO UPDATE SET
				"dismissedAt" = COALESCE("agent_lottery_entry"."dismissedAt", EXCLUDED."dismissedAt"),
				"updatedAt" = EXCLUDED."updatedAt"`,
			[entryId, now, lotteryId, userId],
		);
		return { ok: true };
	}

	/** 执行抽奖：单事务原子锁奖池、扣库存、发放奖励额度（原因 = 抽奖名称）、写入中奖记录 */
	@bindThis
	public async draw(
		lotteryId: string,
		userId: string,
		opts?: { notifyDelayMs?: number },
	): Promise<{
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
	}> {
		const now = new Date();
		const instance = await this.metaService.fetch(true);
		const notificationIcon = instance.iconUrl ?? instance.logoImageUrl ?? null;

		const committed = await this.db.transaction(async em => {
			// 1. 锁定抽奖主行，串行化同一活动的并发扣库存，避免死锁与超发
			const lottery = await em.createQueryBuilder(MiAgentLottery, 'l')
				.setLock('pessimistic_write')
				.where('l.id = :id', { id: lotteryId })
				.getOne();
			if (!lottery) throw new ApiError(lotteryErrors.noSuchLottery);

			const status = resolveLotteryStatus(lottery, now);
			if (status === 'stopped') throw new ApiError(lotteryErrors.stopped);
			if (status === 'scheduled') throw new ApiError(lotteryErrors.notStarted);
			if (status === 'ended') throw new ApiError(lotteryErrors.ended);

			// 2. 校验当前用户尚未抽过奖
			const existingEntry = await em.findOne(MiAgentLotteryEntry, {
				where: { lotteryId, userId },
			});
			if (existingEntry?.drawnAt != null) {
				throw new ApiError(lotteryErrors.alreadyDrawn);
			}

			// 3. 读取所有仍有余量的奖品档位
			const availablePrizes = await em.createQueryBuilder(MiAgentLotteryPrize, 'p')
				.where('p.lotteryId = :lotteryId AND p."remainingQuantity" > 0', { lotteryId })
				.orderBy('p.tierOrder', 'ASC')
				.addOrderBy('p.id', 'ASC')
				.getMany();

			const totalRemaining = availablePrizes.reduce((sum, p) => sum + p.remainingQuantity, 0);
			if (totalRemaining <= 0) {
				throw new ApiError(lotteryErrors.soldOut);
			}

			// 4. 使用密码学安全随机数按剩余份数权重抽取
			const roll = randomInt(0, totalRemaining);
			const chosen = pickPrizeByRemainingWeight(availablePrizes, roll);
			const amount = normalizeLotteryCreditAmount(Number(chosen.creditAmount));

			// 5. 扣减奖品库存
			const decremented = await em.createQueryBuilder()
				.update(MiAgentLotteryPrize)
				.set({ remainingQuantity: () => '"remainingQuantity" - 1' })
				.where('id = :id AND "remainingQuantity" > 0', { id: chosen.id })
				.execute();
			if ((decremented.affected ?? 0) !== 1) {
				throw new ApiError(lotteryErrors.soldOut);
			}

			// 6. 原子增加用户额度余额
			const credited = await em.increment(MiUserProfile, { userId }, 'agentCreditBalance', amount);
			if ((credited.affected ?? 0) !== 1) {
				throw new ApiError(lotteryErrors.profileMissing);
			}

			// 7. 写入额度奖励流水（类型归属奖励 admin_reward，原因为抽奖名称）
			const usageLogId = this.idService.gen();
			await em.insert(MiAgentModelUsageLog, {
				id: usageLogId,
				requestedAt: now,
				completedAt: now,
				durationMs: 0,
				userId,
				sessionId: null,
				characterId: null,
				dialogueStyleId: null,
				modelId: null,
				modelApiName: null,
				usageKind: 'admin_reward',
				status: 'success',
				errorCode: lottery.name,
				cost: -amount,
				promptTokens: null,
				completionTokens: null,
			});

			// 8. 写入/更新中奖记录（同时确保 enteredAt 有值，保证不再弹窗）
			let entryId: string;
			if (existingEntry) {
				entryId = existingEntry.id;
				await em.update(MiAgentLotteryEntry, { id: existingEntry.id }, {
					updatedAt: now,
					enteredAt: existingEntry.enteredAt ?? now,
					drawnAt: now,
					prizeId: chosen.id,
					tierOrderSnapshot: chosen.tierOrder,
					tierNameSnapshot: chosen.tierName,
					prizeLabelSnapshot: chosen.prizeLabel,
					creditAmount: amount,
					usageLogId,
				});
			} else {
				entryId = this.idService.gen();
				await em.insert(MiAgentLotteryEntry, {
					id: entryId,
					createdAt: now,
					updatedAt: now,
					lotteryId,
					userId,
					enteredAt: now,
					dismissedAt: null,
					drawnAt: now,
					prizeId: chosen.id,
					tierOrderSnapshot: chosen.tierOrder,
					tierNameSnapshot: chosen.tierName,
					prizeLabelSnapshot: chosen.prizeLabel,
					creditAmount: amount,
					usageLogId,
				});
			}

			const profile = await em.findOneOrFail(MiUserProfile, { where: { userId } });
			return {
				lotteryName: lottery.name,
				entryId,
				prize: chosen,
				amount,
				newBalance: profile.agentCreditBalance,
				remainingPrizes: totalRemaining - 1,
			};
		});

		// 事务提交后再发站内通知，通知失败不影响已提交的中奖与入账；
		// 前端播放开奖动画时可传 notifyDelayMs（上限 10s）延后推送，避免通知栏与侧边栏提前剧透结果
		const rawDelay = opts?.notifyDelayMs ?? 0;
		const notifyDelayMs = Number.isFinite(rawDelay) ? Math.min(Math.max(0, Math.trunc(rawDelay)), 10_000) : 0;
		const dispatchNotification = () => {
			try {
				this.notificationService.createNotification(userId, 'app', {
					appAccessTokenId: null,
					customHeader: '奖励入账',
					customBody: `恭喜在「${committed.lotteryName}」抽中${committed.prize.tierName}，获得 ${committed.amount.toFixed(2)} 额度奖励`,
					customIcon: notificationIcon,
				});
			} catch (error) {
				this.logger.warn(`Lottery draw committed for user ${userId}, but notification failed`, error);
			}
		};
		if (notifyDelayMs > 0) {
			const timer = setTimeout(dispatchNotification, notifyDelayMs);
			timer.unref?.();
		} else {
			dispatchNotification();
		}

		return {
			winner: {
				id: committed.entryId,
				drawnAt: now.toISOString(),
				prizeId: committed.prize.id,
				tierOrder: committed.prize.tierOrder,
				tierName: committed.prize.tierName,
				prizeLabel: committed.prize.prizeLabel,
				creditAmount: committed.amount,
			},
			newBalance: committed.newBalance,
			remainingPrizes: committed.remainingPrizes,
		};
	}

	/** 管理员：分页查看所有抽奖活动列表（含进行中/未开始/已结束/已停止） */
	@bindThis
	public async listAdminLotteries(opts: {
		status?: 'all' | AgentLotteryStatus;
		page: number;
		pageSize: number;
	}): Promise<{ items: PackedAdminLottery[]; total: number; page: number; pageSize: number; serverNow: string }> {
		const now = new Date();
		const status = opts.status ?? 'all';
		const page = Math.max(1, opts.page);
		const pageSize = Math.min(Math.max(1, opts.pageSize), 100);
		const qb = this.lotteriesRepository.createQueryBuilder('l');

		if (status === 'stopped') {
			qb.where('l."stoppedAt" IS NOT NULL');
		} else if (status === 'scheduled') {
			qb.where('l."stoppedAt" IS NULL AND l."startsAt" > :now', { now });
		} else if (status === 'ended') {
			qb.where('l."stoppedAt" IS NULL AND l."endsAt" <= :now', { now });
		} else if (status === 'active') {
			qb.where('l."stoppedAt" IS NULL AND l."startsAt" <= :now AND l."endsAt" > :now', { now });
		}

		const [rows, total] = await qb
			.orderBy('l.createdAt', 'DESC')
			.addOrderBy('l.id', 'DESC')
			.skip((page - 1) * pageSize)
			.take(pageSize)
			.getManyAndCount();

		if (rows.length === 0) {
			return { items: [], total, page, pageSize, serverNow: now.toISOString() };
		}

		const ids = rows.map(r => r.id);
		const [prizesMap, statsMap, userMap] = await Promise.all([
			this.fetchPrizesMap(ids),
			this.fetchEntryStatsMap(ids),
			this.packUsersMap(rows.flatMap(r => [r.createdById, r.stoppedById])),
		]);

		const items: PackedAdminLottery[] = rows.map(lottery => {
			const prizes = prizesMap.get(lottery.id) ?? [];
			const stats = statsMap.get(lottery.id);
			const base = this.buildPublicLottery(lottery, prizes, stats, null, now);
			const totalCreditConfigured = Math.round(
				prizes.reduce((s, p) => s + Number(p.creditAmount) * p.totalQuantity, 0) * 100,
			) / 100;
			return {
				...base,
				dismissedCount: stats?.dismissedCount ?? 0,
				totalCreditConfigured,
				totalCreditIssued: stats?.totalCreditIssued ?? 0,
				createdBy: lottery.createdById ? (userMap.get(lottery.createdById) ?? null) : null,
				stoppedBy: lottery.stoppedById ? (userMap.get(lottery.stoppedById) ?? null) : null,
			};
		});

		return { items, total, page, pageSize, serverNow: now.toISOString() };
	}

	/** 管理员：查看单场抽奖详细数据与中奖记录（支持按等级、用户名筛选与分页） */
	@bindThis
	public async getAdminLotteryDetail(opts: {
		lotteryId: string;
		page: number;
		pageSize: number;
		tierOrder?: number | null;
		query?: string | null;
	}): Promise<{
		lottery: PackedAdminLottery;
		records: {
			items: PackedAdminWinnerRecord[];
			total: number;
			page: number;
			pageSize: number;
		};
		serverNow: string;
	}> {
		const now = new Date();
		const lottery = await this.lotteriesRepository.findOneBy({ id: opts.lotteryId });
		if (!lottery) throw new ApiError(lotteryErrors.noSuchLottery);

		const page = Math.max(1, opts.page);
		const pageSize = Math.min(Math.max(1, opts.pageSize), 100);

		const [prizesMap, statsMap] = await Promise.all([
			this.fetchPrizesMap([lottery.id]),
			this.fetchEntryStatsMap([lottery.id]),
		]);

		const qb = this.entriesRepository.createQueryBuilder('e')
			.leftJoin('e.user', 'u')
			.where('e.lotteryId = :lotteryId AND e."drawnAt" IS NOT NULL', { lotteryId: lottery.id });

		if (opts.tierOrder != null) {
			qb.andWhere('e."tierOrderSnapshot" = :tierOrder', { tierOrder: opts.tierOrder });
		}
		const trimmedQuery = opts.query?.trim().replace(/^@/, '') ?? '';
		if (trimmedQuery !== '') {
			qb.andWhere('(u."usernameLower" LIKE :q OR e."userId" = :exact)', {
				q: `%${trimmedQuery.toLowerCase()}%`,
				exact: trimmedQuery,
			});
		}

		const [entryRows, total] = await qb
			.orderBy('e.drawnAt', 'DESC')
			.addOrderBy('e.id', 'DESC')
			.skip((page - 1) * pageSize)
			.take(pageSize)
			.getManyAndCount();

		const userMap = await this.packUsersMap([
			lottery.createdById,
			lottery.stoppedById,
			...entryRows.map(e => e.userId),
		]);

		const prizes = prizesMap.get(lottery.id) ?? [];
		const stats = statsMap.get(lottery.id);
		const base = this.buildPublicLottery(lottery, prizes, stats, null, now);
		const totalCreditConfigured = Math.round(
			prizes.reduce((s, p) => s + Number(p.creditAmount) * p.totalQuantity, 0) * 100,
		) / 100;

		const adminLottery: PackedAdminLottery = {
			...base,
			dismissedCount: stats?.dismissedCount ?? 0,
			totalCreditConfigured,
			totalCreditIssued: stats?.totalCreditIssued ?? 0,
			createdBy: lottery.createdById ? (userMap.get(lottery.createdById) ?? null) : null,
			stoppedBy: lottery.stoppedById ? (userMap.get(lottery.stoppedById) ?? null) : null,
		};

		const records: PackedAdminWinnerRecord[] = entryRows
			.filter(e => e.drawnAt != null)
			.map(e => ({
				id: e.id,
				userId: e.userId,
				user: userMap.get(e.userId) ?? null,
				enteredAt: e.enteredAt ? e.enteredAt.toISOString() : null,
				drawnAt: e.drawnAt!.toISOString(),
				prizeId: e.prizeId,
				tierOrder: e.tierOrderSnapshot ?? 99,
				tierName: e.tierNameSnapshot ?? '奖品',
				prizeLabel: e.prizeLabelSnapshot,
				creditAmount: Number(e.creditAmount ?? 0),
				usageLogId: e.usageLogId,
			}));

		return {
			lottery: adminLottery,
			records: { items: records, total, page, pageSize },
			serverNow: now.toISOString(),
		};
	}
}
