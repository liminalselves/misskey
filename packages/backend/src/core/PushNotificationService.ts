/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import push from 'web-push';
import * as Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type { Packed } from '@/misc/json-schema.js';
import { getNoteSummary } from '@/misc/get-note-summary.js';
import type { MiMeta, MiSwSubscription, SwSubscriptionsRepository, MobilePushDevicesRepository } from '@/models/_.js';
import { bindThis } from '@/decorators.js';
import { RedisKVCache } from '@/misc/cache.js';
import { AliyunMobilePushService } from '@/core/AliyunMobilePushService.js';
import { CacheService } from '@/core/CacheService.js';
import { UserWebSocketStatusService } from '@/core/UserWebSocketStatusService.js';
import { HttpRequestService } from '@/core/HttpRequestService.js';
import type { MainEventTypes } from '@/core/GlobalEventService.js';

// Defined also packages/sw/types.ts#L13
type PushNotificationsTypes = {
	'notification': Packed<'Notification'>;
	'unreadAntennaNote': {
		antenna: { id: string, name: string };
		note: Packed<'Note'>;
	};
	'readAllNotifications': undefined;
	newChatMessage: Packed<'ChatMessage'>;
	newAgentMessage: MainEventTypes['newAgentMessage'];
};

// Reduce length because push message servers have character limits
function truncateBody<T extends keyof PushNotificationsTypes>(type: T, body: PushNotificationsTypes[T]): PushNotificationsTypes[T] {
	if (typeof body !== 'object') return body;

	return {
		...body,
		...(('note' in body && body.note) ? {
			note: {
				...body.note,
				// textをgetNoteSummaryしたものに置き換える
				text: getNoteSummary(('type' in body && body.type === 'renote') ? body.note.renote as Packed<'Note'> : body.note),

				cw: undefined,
				reply: undefined,
				renote: undefined,
				user: type === 'notification' ? undefined as any : body.note.user,
			},
		} : {}),
	};
}

@Injectable()
export class PushNotificationService implements OnApplicationShutdown {
	private readonly logger = new Logger(PushNotificationService.name);
	private subscriptionsCache: RedisKVCache<MiSwSubscription[]>;

	private getVapidSubject(): string {
		try {
			const url = new URL(this.config.url);
			if (url.protocol === 'https:') {
				return url.origin;
			}
		} catch {
			// ignore and fallback to mailto
		}

		const mail = this.meta.maintainerEmail?.trim();
		if (mail) {
			return `mailto:${mail}`;
		}

		return 'mailto:admin@localhost';
	}

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.swSubscriptionsRepository)
		private swSubscriptionsRepository: SwSubscriptionsRepository,

		@Inject(DI.mobilePushDevicesRepository)
		private mobilePushDevicesRepository: MobilePushDevicesRepository,

		private cacheService: CacheService,
		private userWebSocketStatusService: UserWebSocketStatusService,
		private aliyunMobilePushService: AliyunMobilePushService,
		private httpRequestService: HttpRequestService,
	) {
		this.subscriptionsCache = new RedisKVCache<MiSwSubscription[]>(this.redisClient, 'userSwSubscriptions', {
			lifetime: 1000 * 60 * 60 * 1, // 1h
			memoryCacheLifetime: 1000 * 60 * 3, // 3m
			fetcher: (key) => this.swSubscriptionsRepository.findBy({ userId: key }),
			toRedisConverter: (value) => JSON.stringify(value),
			fromRedisConverter: (value) => JSON.parse(value),
		});
	}

	@bindThis
	public isValidEndpoint(endpoint: string): boolean {
		let url: URL;
		try {
			url = new URL(endpoint);
		} catch {
			return false;
		}

		if (url.protocol !== 'https:') return false;
		if (url.username !== '' || url.password !== '') return false;

		return true;
	}

	@bindThis
	public async pushNotification<T extends keyof PushNotificationsTypes>(userId: string, type: T, body: PushNotificationsTypes[T]) {
		const profile = await this.cacheService.userProfileCache.fetch(userId);
		const enableAppPush = profile.enableAppPush ?? false;
		const hasNativeAppPushDevice = await this.mobilePushDevicesRepository.existsBy({ userId });
		const useAppPushPolicy = hasNativeAppPushDevice || enableAppPush;
		if (useAppPushPolicy) {
			if (!enableAppPush) {
				return;
			}

			// App 端：WebSocket 在线优先，离线才发送阿里云原生推送
			const isWebSocketOnline = await this.userWebSocketStatusService.isUserOnline(userId);
			if (!isWebSocketOnline) {
				await this.aliyunMobilePushService.deliver(userId, type, body);
			}
			return;
		}

		if (!this.meta.enableServiceWorker || this.meta.swPublicKey == null || this.meta.swPrivateKey == null) return;

		// アプリケーションの連絡先と、サーバーサイドの鍵ペアの情報を登録
		push.setVapidDetails(
			this.getVapidSubject(),
			this.meta.swPublicKey,
			this.meta.swPrivateKey,
		);

		const subscriptions = await this.subscriptionsCache.fetch(userId);

		for (const subscription of subscriptions) {
			if ([
				'readAllNotifications',
			].includes(type) && !subscription.sendReadMessage) continue;

			if (!this.isValidEndpoint(subscription.endpoint)) continue;

			const pushSubscription = {
				endpoint: subscription.endpoint,
				keys: {
					auth: subscription.auth,
					p256dh: subscription.publickey,
				},
			};

			push.sendNotification(pushSubscription, JSON.stringify({
				type,
				body: (type === 'notification' || type === 'unreadAntennaNote') ? truncateBody(type, body) : body,
				userId,
				dateTime: Date.now(),
			}), {
				agent: this.httpRequestService.getAgentForHttps(new URL(subscription.endpoint)),
			}).catch(async (err: { statusCode?: number }) => {
				if (err.statusCode === 410 || err.statusCode === 404) {
					await this.swSubscriptionsRepository.delete({
						userId,
						endpoint: subscription.endpoint,
						auth: subscription.auth,
						publickey: subscription.publickey,
					});
					this.refreshCache(userId);
				} else {
					this.logger.warn(`Web push failed with status ${err.statusCode ?? 'unknown'}`);
				}
			}).catch(() => this.logger.error('Failed to remove expired web push subscription'));
		}
	}

	@bindThis
	public refreshCache(userId: string): void {
		void this.subscriptionsCache.refresh(userId).catch(() => this.logger.error('Failed to refresh web push subscriptions'));
	}

	@bindThis
	public dispose(): void {
		this.subscriptionsCache.dispose();
	}

	@bindThis
	public onApplicationShutdown(signal?: string | undefined): void {
		this.dispose();
	}
}
