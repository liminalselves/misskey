/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';
import { bindThis } from '@/decorators.js';
import { DI } from '@/di-symbols.js';
import { IdService } from '@/core/IdService.js';
import type {
	AgentModelUsageLogsRepository,
	UserProfilesRepository,
} from '@/models/_.js';
import { MiAgentModelUsageLog } from '@/models/AgentModelUsageLog.js';
import type { AgentModelUsageStatus, AgentModelUsageKind } from '@/models/AgentModelUsageLog.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import type { MiMeta } from '@/models/Meta.js';
import type { MiUser } from '@/models/User.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentAchievementService } from '@/core/AgentAchievementService.js';
import { AGENT_USER_MODEL_ID_PREFIX, isAgentUserModelId } from '@/core/AgentUserModelService.js';
import { getEffectiveLlmModels, isAgentLlmPeakTimeBeijing } from '@/misc/agent-llm-models.js';
import { ApiError } from '@/server/api/error.js';

/** Non-model credits must be excluded from model-call reports and cost totals. */
export const nonModelUsageKinds: AgentModelUsageKind[] = ['checkin', 'admin_reward', 'admin_compensation', 'credit_migration'];

/** Lightweight model success/count row returned by `aggregateModelSuccessAndUsage`. */
export type ModelSuccessAndUsage = {
	modelId: string;
	total: number;
	success: number;
	failed: number;
	aborted: number;
};

/** Max concurrent model-usage aggregation queries allowed per process (matches AgentModelReportService). */
const MAX_CONCURRENT_AGGREGATION_QUERIES = 2;

/**
 * 用户发起的付费调用在途上限。余额/免费额度预检是快照读、扣费在结算时才发生，
 * 并发请求会共用同一份预检快照；限制在途数把单次透支窗口限定在 N 笔调用内。
 */
const USER_INFLIGHT_KINDS: AgentModelUsageKind[] = ['chat', 'vision', 'image_generation'];
const USER_INFLIGHT_MAX = 5;
/** 在途登记的兜底过期时间（进程崩溃后未结算的占位自动失效） */
const USER_INFLIGHT_TTL_MS = 15 * 60 * 1000;

const tooManyInflightCalls = {
	message: 'Too many agent model calls are in progress. Please wait for them to finish.',
	code: 'AGENT_TOO_MANY_INFLIGHT_CALLS',
	id: '6f1d5b7c-2a43-4c1e-9b0e-3f6a8d2c4e91',
	kind: 'client',
	httpStatusCode: 429,
} as const;

export type StartLogParams = {
	userId: MiUser['id'];
	sessionId?: string | null;
	characterId?: string | null;
	dialogueStyleId?: string | null;
	modelId: string | null;
	modelApiName: string | null;
	/** 主对话为 chat，压缩便签为 compression；省略时按 chat 写入 */
	usageKind?: AgentModelUsageKind;
};

export type FinishLogParams = {
	status: AgentModelUsageStatus;
	errorCode?: string | null;
	/** 以下 token 数一律取自 OpenAI 协议响应 usage 字段（计费权威来源，禁止本地估算） */
	promptTokens?: number | null;
	completionTokens?: number | null;
	promptCacheHitTokens?: number | null;
	promptCacheMissTokens?: number | null;
	costOverride?: number | null;
};

/**
 * 成本精度规则：保留 4 位小数，第 5 位起一律进一（ceil），保证扣费不会少扣（平台不亏本）。
 * 先 toFixed(9) 消除浮点尾噪，避免恰好 4 位小数的金额（如 0.0001）被浮点表示误差误进一。
 */
function ceilCostTo4Decimals(x: number): number {
	if (!Number.isFinite(x) || x <= 0) return 0;
	return Math.ceil(Number((x * 10_000).toFixed(9))) / 10_000;
}

/**
 * 统一维护智能体模型调用的使用日志：
 * - 记录每次调用的开始/结束时间、结果（成功/失败/中断）与扣费金额
 * - 成功与中断扣费；失败不扣费
 * - 供用户侧用量面板与管理端报表查询
 */
@Injectable()
export class AgentModelUsageService {
	private readonly logger = new Logger(AgentModelUsageService.name);
	private queryRunning = 0;
	private readonly queryWaiting: Array<() => void> = [];
	private readonly inflight = new Map<string, Promise<unknown>>();

	constructor(
		@Inject(DI.agentModelUsageLogsRepository)
		private agentModelUsageLogsRepository: AgentModelUsageLogsRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.db)
		private db: DataSource,

		private idService: IdService,
		private agentService: AgentService,
		private agentAchievementService: AgentAchievementService,
	) {}

	@bindThis
	public async startLog(params: StartLogParams): Promise<MiAgentModelUsageLog> {
		const id = this.idService.gen();
		const tracked = USER_INFLIGHT_KINDS.includes(params.usageKind ?? 'chat');
		if (tracked) {
			// 清理过期占位、判断上限、登记本次调用，三步在 Lua 内原子完成
			const now = Date.now();
			const acquired = (await this.redisClient.eval(`
				redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
				if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 0 end
				redis.call('ZADD', KEYS[1], ARGV[3], ARGV[4])
				redis.call('PEXPIRE', KEYS[1], ARGV[5])
				return 1
			`, 1, this.inflightKey(params.userId), now, USER_INFLIGHT_MAX, now + USER_INFLIGHT_TTL_MS, id, USER_INFLIGHT_TTL_MS)) as number;
			if (acquired !== 1) throw new ApiError(tooManyInflightCalls);
		}
		try {
			return await this.insertPendingLog(id, params);
		} catch (err) {
			if (tracked) await this.releaseInflight(params.userId, id);
			throw err;
		}
	}

	private async insertPendingLog(id: string, params: StartLogParams): Promise<MiAgentModelUsageLog> {
		const row = await this.agentModelUsageLogsRepository.insertOne({
			id,
			requestedAt: new Date(),
			completedAt: null,
			durationMs: null,
			userId: params.userId,
			sessionId: params.sessionId ?? null,
			characterId: params.characterId ?? null,
			dialogueStyleId: params.dialogueStyleId ?? null,
			modelId: params.modelId,
			modelApiName: params.modelApiName,
			usageKind: params.usageKind ?? 'chat',
			// 请求进行中：finishLog 结算时才更新为 success/failed/aborted，避免请求中误显示“成功”
			status: 'pending',
			errorCode: null,
			cost: 0,
			promptTokens: null,
			completionTokens: null,
		});
		return row;
	}

	/**
	 * 结算一条使用日志：按状态扣费并写入 completedAt。
	 * cost 与用户对会话解析出的模型及 LLM 调用一致（含默认模型）；失败（status=failed）不扣费。
	 * 每日免费额度：仅 success 消耗，所有 usageKind 共享同一模型的免费计数器。
	 *
	 * 原子性与幂等：
	 * - 日志结算与余额扣费在同一 DB 事务（任一失败整体回滚，不再出现“已扣费无日志/有日志未扣费”）；
	 * - 结算用 `status='pending'` 条件更新，重试/并发的重复 finishLog 只会命中 0 行，不重复扣费；
	 * - 免费额度 INCR+EXPIRE 用 Lua 原子执行（分两条命令时，两命令间崩溃会留下永不过期的计数键）；
	 * - DB 结算失败或未命中（已结算过）时补偿 DECR，归还本次占用的免费额度位。
	 */
	@bindThis
	public async finishLog(log: MiAgentModelUsageLog, instance: MiMeta, params: FinishLogParams): Promise<void> {
		try {
			await this.settleLog(log, instance, params);
		} finally {
			// 无论结算成功、重复结算还是失败，都归还在途占位（ZREM 幂等）
			await this.releaseInflight(log.userId, log.id);
		}
	}

	private inflightKey(userId: string): string {
		return `agent:inflight:${userId}`;
	}

	private async releaseInflight(userId: string, logId: string): Promise<void> {
		await this.redisClient.zrem(this.inflightKey(userId), logId).catch(() => this.logger.error('Failed to release agent inflight slot'));
	}

	private async settleLog(log: MiAgentModelUsageLog, instance: MiMeta, params: FinishLogParams): Promise<void> {
		const completedAt = new Date();
		const durationMs = Math.max(0, completedAt.getTime() - log.requestedAt.getTime());
		let cost = 0;
		if (params.status === 'success' || params.status === 'aborted') {
			if (typeof params.costOverride === 'number') {
				cost = Math.max(0, params.costOverride);
			} else if (log.usageKind === 'image_generation') {
				cost = Math.max(0, Number(instance.agentImageCostPerCall) || 0);
			} else {
				cost = this.resolveLlmCallCost(instance, log.modelId, params);
			}
		}

		// 每日免费额度：仅 success 消耗（aborted 不消耗），所有 usageKind 共享
		if (!Number.isFinite(cost)) throw new Error('Invalid agent model cost');
		let quotaConsumedKey: string | null = null;
		let freeQuotaUsedAtCall: number | null = null;
		let freeQuotaTotalAtCall: number | null = null;
		if (params.status === 'success' && cost > 0 && log.modelId) {
			const quota = this.resolveDailyFreeQuota(instance, log.modelId);
			if (quota > 0) {
				const dateKey = this.beijingDateKey(completedAt);
				const key = this.freeQuotaKey(log.userId, log.modelId, dateKey);
				const ttl = this.secondsUntilNextBeijingMidnight(completedAt);
				// INCR 与 EXPIRE 原子执行：分两条命令时 INCR 后崩溃会留下永不过期的计数键；
				// 每次 INCR 都刷新 TTL（到下一个北京时间 0 点），也能自愈历史遗留的无 TTL 键
				const afterIncr = (await this.redisClient.eval(`
					local v = redis.call('INCR', KEYS[1])
					redis.call('EXPIRE', KEYS[1], ARGV[1])
					return v
				`, 1, key, ttl)) as number;
				if (afterIncr <= quota) {
					cost = 0;
					// 快照写入：记录调用时刻的免费额度使用情况，后续管理员修改配额不影响已有日志
					freeQuotaUsedAtCall = afterIncr;
					freeQuotaTotalAtCall = quota;
					quotaConsumedKey = key;
				} else {
					// 本次调用不免费：回滚计数，额度位置留给后续真正命中的调用
					await this.redisClient.decr(key);
				}
			}
		}

		// Balance right after this settlement's deduction, read inside the transaction (see below).
		const settled: { balanceAfter: number | null } = { balanceAfter: null };
		// 结算与扣费同事务：条件更新 status='pending' → 只有首次结算生效并扣费（幂等）
		const applied = await this.db.transaction(async em => {
			const patch: QueryDeepPartialEntity<MiAgentModelUsageLog> = {
				completedAt,
				durationMs,
				status: params.status,
				errorCode: params.errorCode ?? null,
				cost,
				promptTokens: params.promptTokens ?? log.promptTokens ?? null,
				completionTokens: params.completionTokens ?? log.completionTokens ?? null,
				promptCacheHitTokens: params.promptCacheHitTokens ?? log.promptCacheHitTokens ?? null,
				promptCacheMissTokens: params.promptCacheMissTokens ?? log.promptCacheMissTokens ?? null,
			};
			patch.usedFreeQuota = quotaConsumedKey != null;
			patch.freeQuotaUsedAtCall = freeQuotaUsedAtCall;
			patch.freeQuotaTotalAtCall = freeQuotaTotalAtCall;
			const result = await em.update(MiAgentModelUsageLog, { id: log.id, status: 'pending' }, patch);
			if ((result.affected ?? 0) !== 1) return false;
			if (cost > 0) {
				// 允许余额为负；管理端可再充值或调整模型价格
				await em.decrement(MiUserProfile, { userId: log.userId }, 'agentCreditBalance', cost);
				// The row lock taken by the decrement serializes concurrent settlements, so this read is
				// exactly "balance before - cost" and `balanceAfter + cost` is the exact balance before.
				const profile = await em.findOne(MiUserProfile, { where: { userId: log.userId }, select: { agentCreditBalance: true } });
				settled.balanceAfter = profile?.agentCreditBalance ?? null;
			}
			return true;
		}).catch(async (err: unknown) => {
			// DB 结算失败：归还本次占用的免费额度位，避免日志未落库却烧掉当日次数
			if (quotaConsumedKey != null) await this.redisClient.decr(quotaConsumedKey).catch(() => this.logger.error('Failed to compensate agent free quota'));
			throw err;
		});

		if (applied) {
			Object.assign(log, {
				completedAt, durationMs, status: params.status, errorCode: params.errorCode ?? null, cost,
				usedFreeQuota: quotaConsumedKey != null, freeQuotaUsedAtCall, freeQuotaTotalAtCall,
			});
			if (params.promptTokens != null) log.promptTokens = params.promptTokens;
			if (params.completionTokens != null) log.completionTokens = params.completionTokens;
			if (params.promptCacheHitTokens != null) log.promptCacheHitTokens = params.promptCacheHitTokens;
			if (params.promptCacheMissTokens != null) log.promptCacheMissTokens = params.promptCacheMissTokens;
		}

		// A duplicate settlement returns only the quota slot reserved by this attempt.
		if (!applied && quotaConsumedKey != null) {
			await this.redisClient.decr(quotaConsumedKey).catch(() => this.logger.error('Failed to compensate agent free quota'));
		}

		if (applied) this.grantAchievementsAfterSettlement(log, params.status, cost, settled.balanceAfter);
	}

	/**
	 * Fire-and-forget after the settlement committed: achievements must never delay or fail billing.
	 * The agent achievement service resolves even when its own work fails.
	 */
	private grantAchievementsAfterSettlement(
		log: MiAgentModelUsageLog,
		status: AgentModelUsageStatus,
		cost: number,
		balanceAfter: number | null,
	): void {
		if (nonModelUsageKinds.includes(log.usageKind)) return;
		if (status === 'success' && log.usageKind === 'image_generation') {
			void this.agentAchievementService.onImageGenerated(log.userId);
		}
		if (balanceAfter != null) {
			void this.agentAchievementService.onCreditDeducted(log.userId, balanceAfter + cost, balanceAfter);
		}
	}

	/**
	 * 模型调用可负担性预检（发信/压缩侧车/主动消息共用口径）：
	 * - 有剩余免费额度 → 可负担；
	 * - usage 按量模式：无法预知精确费用，仅要求余额 > 0（已欠费拒绝，单次结算允许扣成负数）；
	 * - per_call 按次模式：余额 >= 按次价。
	 */
	@bindThis
	public async canAffordModelCall(instance: MiMeta, modelId: string | null, userId: string): Promise<boolean> {
		// BYOK 用户自定义模型：平台不产生成本，直接放行
		if (modelId && isAgentUserModelId(modelId)) return true;
		const effectiveModelId = this.agentService.resolveEffectiveModelId(instance, modelId);
		if (await this.hasFreeQuotaRemaining(userId, effectiveModelId, instance)) return true;
		const billingMode = this.agentService.resolveModelBillingMode(instance, effectiveModelId);
		if (billingMode === 'usage') {
			const model = this.agentService.lookupAnyModelById(instance, effectiveModelId);
			const priced = model != null && (
				model.pricePerMillionInputCacheHitTokens > 0
				|| model.pricePerMillionInputCacheMissTokens > 0
				|| model.pricePerMillionOutputTokens > 0
				|| model.costPerCall > 0
			);
			if (!priced) return true;
			const profile = await this.userProfilesRepository.findOneBy({ userId });
			return (profile?.agentCreditBalance ?? 0) > 0;
		}
		const cost = this.agentService.getUserFacingModelCostPerCall(instance, effectiveModelId);
		if (cost <= 0) return true;
		const profile = await this.userProfilesRepository.findOneBy({ userId });
		return (profile?.agentCreditBalance ?? 0) >= cost;
	}

	// #region 计费解析

	/**
	 * 解析一次 LLM 调用的费用（不含免费额度与 costOverride，由 finishLog 统一处理）：
	 * - usage 模式且 usage 存在：三档单价 × token 数 ÷ 1e6（无缓存分段时全部输入按未命中价）；
	 * - usage 模式但 usage 缺失：回退 costPerCall 兜底；
	 * - per_call 模式：按次价格；
	 * - 峰谷定价：仅 usage 模式（含 usage 缺失的兜底价）在高峰时段（北京时间 9:00～12:00 / 14:00～18:00）
	 *   乘以 peakPriceMultiplier；per_call 模式始终按次价格。
	 */
	@bindThis
	private resolveLlmCallCost(instance: MiMeta, modelId: string | null, params: FinishLogParams): number {
		// BYOK 用户自定义模型：用户自带 Key，平台不扣费
		if (modelId && isAgentUserModelId(modelId)) return 0;
		const model = modelId ? getEffectiveLlmModels(instance).find(m => m.id === modelId) : undefined;
		// Only usage billing applies peak pricing, including its missing-usage fallback.
		const peakMultiplier = model?.billingMode === 'usage' && model.peakPriceMultiplier != null && model.peakPriceMultiplier > 1 && isAgentLlmPeakTimeBeijing()
			? model.peakPriceMultiplier
			: 1;
		if (model && model.billingMode === 'usage' && params.promptTokens != null && params.completionTokens != null) {
			const cacheHit = params.promptCacheHitTokens ?? 0;
			const cacheMiss = params.promptCacheMissTokens ?? Math.max(0, params.promptTokens - cacheHit);
			const raw = (cacheHit * model.pricePerMillionInputCacheHitTokens
				+ cacheMiss * model.pricePerMillionInputCacheMissTokens
				+ params.completionTokens * model.pricePerMillionOutputTokens) / 1_000_000;
			// 4 位小数进一法：第 5 位向上取整，保证不少扣
			return ceilCostTo4Decimals(raw * peakMultiplier);
		}
		const fallbackCost = this.agentService.getUserFacingModelCostPerCall(instance, modelId);
		return ceilCostTo4Decimals(fallbackCost * peakMultiplier);
	}

	// #endregion

	// #region 每日免费额度辅助方法

	/** 北京时间 yyyyMMdd */
	@bindThis
	private beijingDateKey(d: Date): string {
		const bj = new Date(d.getTime() + 8 * 3600_000);
		return bj.toISOString().slice(0, 10).replace(/-/g, '');
	}

	/** 当日剩余秒数（到次日 0:00 北京时间） */
	@bindThis
	private secondsUntilNextBeijingMidnight(now: Date): number {
		const bj = new Date(now.getTime() + 8 * 3600_000);
		const nextMidnightUtc = Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() + 1) - 8 * 3600_000;
		return Math.max(1, Math.ceil((nextMidnightUtc - now.getTime()) / 1000));
	}

	@bindThis
	private freeQuotaKey(userId: string, modelId: string, dateKey: string): string {
		return `agent:freeQuota:${userId}:${modelId}:${dateKey}`;
	}

	/** 从 LLM / 生图模型配置中解析指定模型的每日免费额度 */
	@bindThis
	private resolveDailyFreeQuota(instance: MiMeta, modelId: string): number {
		// BYOK 用户自定义模型无平台免费额度
		if (isAgentUserModelId(modelId)) return 0;
		const llm = getEffectiveLlmModels(instance).find(m => m.id === modelId);
		if (llm) return llm.dailyFreeQuota ?? 0;
		const img = (Array.isArray(instance.agentImageModels) ? instance.agentImageModels : []).find(m => m.id === modelId);
		if (img && typeof img.dailyFreeQuota === 'number') return Math.trunc(img.dailyFreeQuota);
		return 0;
	}

	/** 查询用户某模型当日已用免费次数（供 API 端点展示） */
	@bindThis
	public async getFreeQuotaUsed(userId: string, modelId: string): Promise<number> {
		const key = this.freeQuotaKey(userId, modelId, this.beijingDateKey(new Date()));
		const v = await this.redisClient.get(key);
		return v == null ? 0 : Number(v) || 0;
	}

	/** 批量查询用户当日各模型已用免费次数（单次 Redis MGET，供列表端点展示） */
	@bindThis
	public async getFreeQuotaUsedBatch(userId: string, modelIds: readonly string[]): Promise<Map<string, number>> {
		const out = new Map<string, number>();
		const uniqueIds = [...new Set(modelIds.filter(id => id !== ''))];
		if (uniqueIds.length === 0) return out;
		const dateKey = this.beijingDateKey(new Date());
		const keys = uniqueIds.map(id => this.freeQuotaKey(userId, id, dateKey));
		const values = await this.redisClient.mget(...keys);
		for (let i = 0; i < uniqueIds.length; i++) {
			const v = values[i];
			out.set(uniqueIds[i]!, v == null ? 0 : Number(v) || 0);
		}
		return out;
	}

	/** 判断用户某模型当日是否仍有剩余免费额度（供调用前余额预检查豁免） */
	@bindThis
	public async hasFreeQuotaRemaining(userId: string, modelId: string | null, instance: MiMeta): Promise<boolean> {
		const effectiveModelId = modelId || this.agentService.resolveEffectiveModelId(instance, modelId);
		if (!effectiveModelId) return false;
		const quota = this.resolveDailyFreeQuota(instance, effectiveModelId);
		if (quota <= 0) return false;
		const used = await this.getFreeQuotaUsed(userId, effectiveModelId);
		return used < quota;
	}

	// #endregion

	/**
	 * 返回指定用户最近 N 毫秒内的成功率与样本数。
	 * 供管理员用户列表侧展示健康度指示。
	 */
	@bindThis
	public async recentSuccessRate(userIds: MiUser['id'][], windowMs: number): Promise<Map<MiUser['id'], { total: number; success: number; failed: number; aborted: number }>> {
		const since = new Date(Date.now() - windowMs);
		const result = new Map<MiUser['id'], { total: number; success: number; failed: number; aborted: number }>();
		if (userIds.length === 0) return result;
		const rows = await this.agentModelUsageLogsRepository.createQueryBuilder('log')
			.select('log.userId', 'userId')
			.addSelect('log.status', 'status')
			.addSelect('COUNT(*)::int', 'count')
			.where('log.userId IN (:...userIds)', { userIds })
			.andWhere('log.requestedAt >= :since', { since })
			.groupBy('log.userId')
			.addGroupBy('log.status')
			.getRawMany<{ userId: string; status: AgentModelUsageStatus; count: number }>();
		for (const id of userIds) {
			result.set(id, { total: 0, success: 0, failed: 0, aborted: 0 });
		}
		for (const r of rows) {
			const bucket = result.get(r.userId);
			if (!bucket) continue;
			bucket.total += r.count;
			if (r.status === 'success') bucket.success = r.count;
			else if (r.status === 'failed') bucket.failed = r.count;
			else if (r.status === 'aborted') bucket.aborted = r.count;
		}
		return result;
	}

	/**
	 * 按单一用户的最近请求，查询分页使用记录。
	 * 仅统计模型调用请求（对话/压缩/生图/识图/主动消息），不含签到/补签流水。
	 */
	@bindThis
	public async listUserRecent(
		userId: MiUser['id'],
		opts: { limit: number; untilDate?: Date | null; offset?: number },
	): Promise<MiAgentModelUsageLog[]> {
		const qb = this.agentModelUsageLogsRepository.createQueryBuilder('log')
			.where('log.userId = :userId', { userId })
			.andWhere('log.usageKind != :checkinKind', { checkinKind: 'checkin' })
			.orderBy('log.requestedAt', 'DESC')
			.take(opts.limit)
			// 必须用 skip 而非 offset：offset() 与 take() 混用时 TypeORM 会丢弃 take（createLimitOffsetExpression 仅在两者皆空时才回退到 skip/take），导致分页失效返回全量
			.skip(opts.offset ?? 0);
		if (opts.untilDate != null) {
			qb.andWhere('log.requestedAt < :until', { until: opts.untilDate });
		}
		return qb.getMany();
	}

	/** 统计用户请求日志总数（与 listUserRecent 一致，不含签到/补签），供分页使用 */
	@bindThis
	public async countUserLogs(userId: MiUser['id']): Promise<number> {
		return this.agentModelUsageLogsRepository.createQueryBuilder('log')
			.where('log.userId = :userId', { userId })
			.andWhere('log.usageKind != :checkinKind', { checkinKind: 'checkin' })
			.getCount();
	}

	/** Per-process concurrency gate so model-usage aggregations never exhaust the DB pool. */
	private async runWithQueryGate<T>(fn: () => Promise<T>): Promise<T> {
		if (this.queryRunning >= MAX_CONCURRENT_AGGREGATION_QUERIES) {
			await new Promise<void>(resolve => this.queryWaiting.push(resolve));
		} else {
			this.queryRunning++;
		}
		try {
			return await fn();
		} finally {
			const next = this.queryWaiting.shift();
			if (next != null) next();
			else this.queryRunning--;
		}
	}

	/**
	 * Coalesce concurrent identical cache misses in-process and cache the JSON result in Redis.
	 * Falls back to `fn()` if Redis reads/writes or JSON parsing fail so transient cache issues
	 * never break read endpoints.
	 */
	@bindThis
	public async cachedJson<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
		const running = this.inflight.get(key);
		if (running != null) return running as Promise<T>;
		const task = (async () => {
			try {
				const hit = await this.redisClient.get(key);
				if (hit != null) return JSON.parse(hit) as T;
			} catch (err) {
				this.logger.warn(`Failed to read cached model stats (${key}): ${err instanceof Error ? err.message : String(err)}`);
			}
			const value = await fn();
			try {
				await this.redisClient.set(key, JSON.stringify(value), 'EX', Math.max(1, Math.trunc(ttlSeconds)));
			} catch (err) {
				this.logger.warn(`Failed to write cached model stats (${key}): ${err instanceof Error ? err.message : String(err)}`);
			}
			return value;
		})();
		this.inflight.set(key, task);
		try {
			return await task;
		} finally {
			this.inflight.delete(key);
		}
	}

	/**
	 * Lightweight per-model call counts and status totals for hot endpoints (`success-rates`, `usage-stats`).
	 * Intentionally omits `COUNT(DISTINCT "userId")` and `AVG("durationMs")` to avoid 2-3x scan overhead
	 * and prevent Postgres from picking `(userId, requestedAt)` on site-wide windows over 3M+ rows.
	 */
	@bindThis
	public async aggregateModelSuccessAndUsage(opts: {
		since: Date;
		until?: Date;
		userId?: MiUser['id'];
		includeByok?: boolean;
	}): Promise<ModelSuccessAndUsage[]> {
		const qb = this.agentModelUsageLogsRepository.createQueryBuilder('log')
			.select('log.modelId', 'modelId')
			.addSelect('COUNT(*)::int', 'total')
			.addSelect('SUM(CASE WHEN log.status = \'success\' THEN 1 ELSE 0 END)::int', 'success')
			.addSelect('SUM(CASE WHEN log.status = \'failed\' THEN 1 ELSE 0 END)::int', 'failed')
			.addSelect('SUM(CASE WHEN log.status = \'aborted\' THEN 1 ELSE 0 END)::int', 'aborted')
			.where('log.requestedAt >= :since', { since: opts.since })
			.andWhere('log.usageKind NOT IN (:...nonModelKinds)', { nonModelKinds: nonModelUsageKinds })
			.andWhere('log.modelId IS NOT NULL')
			.groupBy('log.modelId');
		if (opts.userId != null) {
			qb.andWhere('log.userId = :uid', { uid: opts.userId });
		}
		if (opts.until != null) {
			qb.andWhere('log.requestedAt < :until', { until: opts.until });
		}
		if (opts.includeByok === false) {
			qb.andWhere('log.modelId NOT LIKE :byokPrefix', { byokPrefix: `${AGENT_USER_MODEL_ID_PREFIX}%` });
		}
		const rows = await this.runWithQueryGate(() => qb.getRawMany<{
			modelId: string | null;
			total: number;
			success: number;
			failed: number;
			aborted: number;
		}>());
		return rows
			.filter((r): r is { modelId: string; total: number; success: number; failed: number; aborted: number } => r.modelId != null)
			.map(r => ({
				modelId: String(r.modelId),
				total: Number(r.total) || 0,
				success: Number(r.success) || 0,
				failed: Number(r.failed) || 0,
				aborted: Number(r.aborted) || 0,
			}));
	}

	/**
	 * 按模型维度聚合时间窗内请求数，供模型成功率接口使用（报表统计见 AgentModelReportService）。
	 * 未关联模型（modelId 为 NULL，旧版日志未解析默认模型）的记录聚合成一行（modelId=null），
	 * 由调用方决定展示方式。
	 */
	@bindThis
	public async aggregateByModel(opts: {
		userId?: MiUser['id'];
		since: Date;
		until?: Date;
		includeDistinctUsers?: boolean;
		includeDuration?: boolean;
	}): Promise<Array<{
		modelId: string | null;
		total: number;
		success: number;
		failed: number;
		aborted: number;
		totalCost: number;
		freeCalls: number;
		paidCalls: number;
		creditsCharged: number;
		uniqueUsers: number;
		avgDurationMs: number | null;
	}>> {
		const qb = this.agentModelUsageLogsRepository.createQueryBuilder('log')
			.select('log.modelId', 'modelId')
			.addSelect('COUNT(*)::int', 'total')
			.addSelect('SUM(CASE WHEN log.status = \'success\' THEN 1 ELSE 0 END)::int', 'success')
			.addSelect('SUM(CASE WHEN log.status = \'failed\' THEN 1 ELSE 0 END)::int', 'failed')
			.addSelect('SUM(CASE WHEN log.status = \'aborted\' THEN 1 ELSE 0 END)::int', 'aborted')
			.addSelect('COALESCE(SUM(log.cost), 0)', 'totalCost')
			.addSelect('SUM(CASE WHEN log.usedFreeQuota = TRUE THEN 1 ELSE 0 END)::int', 'freeCalls')
			.addSelect('SUM(CASE WHEN log.cost > 0 THEN 1 ELSE 0 END)::int', 'paidCalls')
			.addSelect('COALESCE(SUM(CASE WHEN log.cost > 0 THEN log.cost ELSE 0 END), 0)', 'creditsCharged')
			.addSelect(opts.includeDistinctUsers !== false ? 'COUNT(DISTINCT log.userId)::int' : '0::int', 'uniqueUsers')
			.addSelect(opts.includeDuration !== false ? 'AVG(log.durationMs)' : 'NULL::float8', 'avgDurationMs')
			.where('log.requestedAt >= :since', { since: opts.since })
			// 签到/管理员奖励/额度迁移等流水不属于模型调用（modelId 恒为 NULL），不计入模型统计；
			// 与计费构成（billingBreakdown）同口径，否则这类流水会以“未关联模型”混入按模型表
			.andWhere('log.usageKind NOT IN (:...nonModelKinds)', { nonModelKinds: nonModelUsageKinds })
			.groupBy('log.modelId');
		if (opts.userId != null) {
			qb.andWhere('log.userId = :uid', { uid: opts.userId });
		}
		if (opts.until != null) {
			qb.andWhere('log.requestedAt < :until', { until: opts.until });
		}
		const rows = await this.runWithQueryGate(() => qb.getRawMany<{
			modelId: string | null;
			total: number;
			success: number;
			failed: number;
			aborted: number;
			totalCost: string | number;
			freeCalls: number;
			paidCalls: number;
			creditsCharged: string | number;
			uniqueUsers: number;
			avgDurationMs: string | number | null;
		}>());
		return rows.map(r => ({
			modelId: r.modelId,
			total: Number(r.total) || 0,
			success: Number(r.success) || 0,
			failed: Number(r.failed) || 0,
			aborted: Number(r.aborted) || 0,
			totalCost: Number(r.totalCost) || 0,
			freeCalls: Number(r.freeCalls) || 0,
			paidCalls: Number(r.paidCalls) || 0,
			creditsCharged: Number(r.creditsCharged) || 0,
			uniqueUsers: Number(r.uniqueUsers) || 0,
			avgDurationMs: r.avgDurationMs != null ? Number(r.avgDurationMs) : null,
		}));
	}
}
