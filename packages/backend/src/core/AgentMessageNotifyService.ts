/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { PushNotificationService } from '@/core/PushNotificationService.js';
import { bindThis } from '@/decorators.js';
import type { MainEventTypes } from '@/core/GlobalEventService.js';
import type { AgentMessagesRepository, AgentSessionsRepository } from '@/models/_.js';
import { reconcileUnread } from '@/misc/reconcile-unread.js';

export type AgentMessageNotifyPayload = MainEventTypes['newAgentMessage'];

/**
 * 智能体消息通知渠道：与私信（ChatService）的 newChatMessage 渠道完全对等。
 * 不落 notification 通知表，而是使用 Redis 未读标记 + 延迟事件发布：
 * 消息产生时写入未读标记，3 秒后若仍未被阅读，则通过 main stream 与推送通知用户。
 */
@Injectable()
export class AgentMessageNotifyService {
	private readonly logger = new Logger(AgentMessageNotifyService.name);

	constructor(
		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		private globalEventService: GlobalEventService,
		private pushNotificationService: PushNotificationService,
	) {}

	@bindThis
	public async notifyAgentMessage(userId: string, payload: AgentMessageNotifyPayload): Promise<void> {
		const redisPipeline = this.redisClient.multi();
		redisPipeline.set(`newAgentMessageExists:${userId}:${payload.sessionId}`, payload.messageId);
		// 首条未读 id：仅在上一批未读被清空后（键不存在）写入，已读时随标记一起删除
		redisPipeline.set(`firstUnreadAgentMessage:${userId}:${payload.sessionId}`, payload.messageId, 'NX');
		redisPipeline.incr(`unreadAgentMessagesCount:${userId}:${payload.sessionId}`);
		redisPipeline.sadd(`newAgentMessagesExists:${userId}`, payload.sessionId);
		await redisPipeline.exec();

		// 3秒経っても既読にならなかったらイベント発行（私信渠道同款逻辑）
		setTimeout(() => {
			void (async () => {
				const marker = await this.redisClient.get(`newAgentMessageExists:${userId}:${payload.sessionId}`);
				if (marker !== payload.messageId) return;
				this.globalEventService.publishMainStream(userId, 'newAgentMessage', payload);
				await this.pushNotificationService.pushNotification(userId, 'newAgentMessage', payload);
			})().catch(error => this.logger.error('Delayed agent message notification failed', error));
		}, 3000);
	}

	/**
	 * 即时广播会话消息变化，供同账号其他客户端（官方 App、第三方客户端）同步时间线。
	 * 与 notifyAgentMessage 不同：不写未读标记、不推送、不延迟，任何写消息路径都应调用。
	 */
	@bindThis
	public publishSessionMessagesChanged(userId: string, sessionId: string, reason: 'created' | 'changed', opts: { messageId?: string; clientRequestId?: string } = {}): void {
		this.globalEventService.publishMainStream(userId, 'agentSessionMessagesChanged', {
			sessionId,
			reason,
			messageId: opts.messageId ?? null,
			clientRequestId: opts.clientRequestId ?? null,
		});
	}

	@bindThis
	public async emitAgentRead(userId: string): Promise<void> {
		const hasUnreadAgentMessages = await this.hasUnreadAgentMessages(userId);
		this.globalEventService.publishMainStream(userId, 'agentRead', {
			hasUnreadAgentMessages,
		});
	}

	@bindThis
	public async readAgentMessages(userId: string, sessionId?: string): Promise<void> {
		const redisPipeline = this.redisClient.multi();
		if (sessionId) {
			redisPipeline.del(`newAgentMessageExists:${userId}:${sessionId}`);
			redisPipeline.del(`firstUnreadAgentMessage:${userId}:${sessionId}`);
			redisPipeline.del(`unreadAgentMessagesCount:${userId}:${sessionId}`);
			redisPipeline.srem(`newAgentMessagesExists:${userId}`, sessionId);
			await redisPipeline.exec();
		} else {
			const sessionIds = await this.redisClient.smembers(`newAgentMessagesExists:${userId}`);
			for (const id of sessionIds) {
				redisPipeline.srem(`newAgentMessagesExists:${userId}`, id);
				redisPipeline.del(`newAgentMessageExists:${userId}:${id}`);
				redisPipeline.del(`firstUnreadAgentMessage:${userId}:${id}`);
				redisPipeline.del(`unreadAgentMessagesCount:${userId}:${id}`);
			}
			await redisPipeline.exec();
		}
		await this.emitAgentRead(userId);
	}

	@bindThis
	public async reconcileUnreadMessages(userId: string, sessionId: string): Promise<void> {
		await reconcileUnread(this.redisClient, [
			`newAgentMessageExists:${userId}:${sessionId}`,
			`firstUnreadAgentMessage:${userId}:${sessionId}`,
			`unreadAgentMessagesCount:${userId}:${sessionId}`,
			`newAgentMessagesExists:${userId}`,
		], sessionId, async (first, last) => {
			const result = await this.agentMessagesRepository.createQueryBuilder('message')
				.select('COUNT(*)', 'count').addSelect('MIN(message.id)', 'first').addSelect('MAX(message.id)', 'last')
				.where('message.sessionId = :sessionId', { sessionId })
				.andWhere('message.role = :role AND message.isInternal = false', { role: 'assistant' })
				.andWhere('message.id >= :first AND message.id <= :last', { first, last })
				.getRawOne<{ count: string; first: string | null; last: string | null }>();
			return { count: Number(result?.count ?? 0), first: result?.first ?? null, last: result?.last ?? null };
		});
		await this.emitAgentRead(userId);
	}

	/**
	 * 清除指向已不存在会话的未读标记，返回清除条数。
	 * 会话可被清理任务（只有开场白的空会话）、账号级联删除等绕过 readAgentMessages 的路径删除，
	 * 残留标记会让导航栏黄点常亮而列表里没有任何未读会话。
	 */
	@bindThis
	public async pruneOrphanUnread(userId: string): Promise<number> {
		const sessionIds = await this.redisClient.smembers(`newAgentMessagesExists:${userId}`);
		if (sessionIds.length === 0) return 0;

		const alive = await this.agentSessionsRepository.createQueryBuilder('session')
			.select('session.id', 'id')
			.where('session.userId = :userId AND session.id IN (:...sessionIds)', { userId, sessionIds })
			.getRawMany<{ id: string }>();
		const aliveIds = new Set(alive.map(row => row.id));
		const orphanIds = sessionIds.filter(id => !aliveIds.has(id));
		if (orphanIds.length === 0) return 0;

		const redisPipeline = this.redisClient.multi();
		for (const id of orphanIds) {
			redisPipeline.srem(`newAgentMessagesExists:${userId}`, id);
			redisPipeline.del(`newAgentMessageExists:${userId}:${id}`);
			redisPipeline.del(`firstUnreadAgentMessage:${userId}:${id}`);
			redisPipeline.del(`unreadAgentMessagesCount:${userId}:${id}`);
		}
		await redisPipeline.exec();
		return orphanIds.length;
	}

	@bindThis
	public async hasUnreadAgentMessages(userId: string): Promise<boolean> {
		const card = await this.redisClient.scard(`newAgentMessagesExists:${userId}`);
		if (card === 0) return false;
		if (await this.pruneOrphanUnread(userId) === 0) return true;
		return (await this.redisClient.scard(`newAgentMessagesExists:${userId}`)) > 0;
	}

	/**
	 * 单个会话的未读详情。count 为 null 表示有未读但条数未知
	 * （未读标记早于计数键引入，存量数据没有计数，已读后自愈）。
	 */
	@bindThis
	public async getUnreadInfo(userId: string, sessionId: string): Promise<{ count: number | null; firstUnreadId: string | null }> {
		const [marker, count, firstUnreadId] = await this.redisClient.mget(
			`newAgentMessageExists:${userId}:${sessionId}`,
			`unreadAgentMessagesCount:${userId}:${sessionId}`,
			`firstUnreadAgentMessage:${userId}:${sessionId}`,
		);
		if (marker == null) return { count: 0, firstUnreadId: null };
		return {
			count: count == null ? null : parseInt(count, 10),
			firstUnreadId,
		};
	}

	/** 会话列表用：返回所有未读会话的 id → 条数映射（条数未知为 null，见 getUnreadInfo） */
	@bindThis
	public async unreadCountMap(userId: string): Promise<Map<string, number | null>> {
		const map = new Map<string, number | null>();
		const sessionIds = await this.redisClient.smembers(`newAgentMessagesExists:${userId}`);
		if (sessionIds.length === 0) return map;

		const redisPipeline = this.redisClient.pipeline();
		for (const id of sessionIds) {
			redisPipeline.get(`unreadAgentMessagesCount:${userId}:${id}`);
		}
		const counts = await redisPipeline.exec();
		if (counts == null) throw new Error('redis error');

		for (let i = 0; i < sessionIds.length; i++) {
			const raw = counts[i][1] as string | null;
			map.set(sessionIds[i], raw == null ? null : parseInt(raw, 10));
		}
		return map;
	}
}
