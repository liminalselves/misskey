/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import * as Redis from 'ioredis';
import * as mfm from 'mfm-js';
import { Brackets, EntityManager } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import { QueueService } from '@/core/QueueService.js';
import { IdService } from '@/core/IdService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { ChatEntityService } from '@/core/entities/ChatEntityService.js';
import { ApRendererService } from '@/core/activitypub/ApRendererService.js';
import { PushNotificationService } from '@/core/PushNotificationService.js';
import { bindThis } from '@/decorators.js';
import type {
	ChatApprovalsRepository,
	ChatMessagesRepository,
	ChatRoomBansRepository,
	ChatRoomInvitationsRepository,
	ChatRoomMembershipsRepository,
	ChatRoomsRepository,
	MiChatMessage,
	MiChatRoom,
	MiChatRoomBan,
	MiChatRoomInvitation,
	MiChatRoomMembership,
	MiDriveFile,
	MiUser,
	UsersRepository,
} from '@/models/_.js';
import type { ChatRoomMembershipRole } from '@/models/ChatRoomMembership.js';
import { UserBlockingService } from '@/core/UserBlockingService.js';
import { QueryService } from '@/core/QueryService.js';
import { RoleService } from '@/core/RoleService.js';
import { UserFollowingService } from '@/core/UserFollowingService.js';
import { Packed } from '@/misc/json-schema.js';
import { sqlLikeEscape } from '@/misc/sql-like-escape.js';
import { CustomEmojiService } from '@/core/CustomEmojiService.js';
import { emojiRegex } from '@/misc/emoji-regex.js';
import { extractMentions } from '@/misc/extract-mentions.js';
import { NotificationService } from '@/core/NotificationService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { reconcileUnread } from '@/misc/reconcile-unread.js';

export class ChatMessageAccessError extends Error {}

export const CHAT_MESSAGE_RECALL_WINDOW_MS = 2 * 60 * 1000;
// Access token of the API caller; null for sessions. App tokens do not inherit the account moderator role.
export type ChatTokenScope = { permission: string[] } | null | undefined;
const MAX_ROOM_MEMBERS = 50;
const MAX_REACTIONS_PER_MESSAGE = 100;
const isCustomEmojiRegexp = /^:([\w+-]+)(?:@\.)?:$/;

// TODO: ReactionServiceのやつと共通化
function normalizeEmojiString(x: string) {
	const match = emojiRegex.exec(x);
	if (match) {
		// 合字を含む1つの絵文字
		const unicode = match[0];

		// 異体字セレクタ除去
		return unicode.match('\u200d') ? unicode : unicode.replace(/\ufe0f/g, '');
	} else {
		throw new Error('invalid emoji');
	}
}

export function validateRoomIconUrl(url: string | null | undefined): string | null {
	if (url == null) return null;
	const trimmed = url.trim();
	if (trimmed === '') return null;

	if (trimmed.startsWith('/files/')) {
		if (/[\r\n\0\\]/.test(trimmed) || trimmed.startsWith('//') || trimmed.includes('..')) {
			throw new Error('invalid iconUrl');
		}
		return trimmed;
	}

	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			throw new Error('invalid iconUrl');
		}
		if (!parsed.hostname) {
			throw new Error('invalid iconUrl');
		}
		return trimmed;
	} catch {
		throw new Error('invalid iconUrl');
	}
}

function isMembershipSuspended(membership: { suspendedUntil: Date | null } | null | undefined): boolean {
	return Boolean(membership?.suspendedUntil && new Date() < membership.suspendedUntil);
}

export function getRoomSuspensionInfo(suspendedUntil: Date): { remainingMs: number | null; isPermanent: boolean } {
	const remainingMs = suspendedUntil.getTime() - Date.now();
	const isPermanent = !Number.isFinite(remainingMs) || suspendedUntil.getUTCFullYear() >= 9999;
	return {
		remainingMs: isPermanent ? null : Math.max(0, remainingMs),
		isPermanent,
	};
}

function buildSuspendedError(suspendedUntil: Date): Error {
	const error: any = new Error('user has been suspended from this room');
	error.info = getRoomSuspensionInfo(suspendedUntil);
	return error;
}

@Injectable()
export class ChatService {
	private readonly logger = new Logger(ChatService.name);

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.chatMessagesRepository)
		private chatMessagesRepository: ChatMessagesRepository,

		@Inject(DI.chatApprovalsRepository)
		private chatApprovalsRepository: ChatApprovalsRepository,

		@Inject(DI.chatRoomsRepository)
		private chatRoomsRepository: ChatRoomsRepository,

		@Inject(DI.chatRoomBansRepository)
		private chatRoomBansRepository: ChatRoomBansRepository,

		@Inject(DI.chatRoomInvitationsRepository)
		private chatRoomInvitationsRepository: ChatRoomInvitationsRepository,

		@Inject(DI.chatRoomMembershipsRepository)
		private chatRoomMembershipsRepository: ChatRoomMembershipsRepository,

		private userEntityService: UserEntityService,
		private chatEntityService: ChatEntityService,
		private idService: IdService,
		private globalEventService: GlobalEventService,
		private apRendererService: ApRendererService,
		private queueService: QueueService,
		private pushNotificationService: PushNotificationService,
		private notificationService: NotificationService,
		private userBlockingService: UserBlockingService,
		private queryService: QueryService,
		private roleService: RoleService,
		private userFollowingService: UserFollowingService,
		private customEmojiService: CustomEmojiService,
		private moderationLogService: ModerationLogService,
	) {
	}

	private async runInTransaction<T>(fn: (manager: EntityManager) => Promise<T>): Promise<T> {
		if (this.chatRoomsRepository.manager?.transaction) {
			return this.chatRoomsRepository.manager.transaction(fn);
		}
		return fn({
			getRepository: (entity: any) => {
				if (entity.name === 'MiChatRoom') return this.chatRoomsRepository;
				if (entity.name === 'MiChatRoomMembership') return this.chatRoomMembershipsRepository;
				if (entity.name === 'MiChatRoomInvitation') return this.chatRoomInvitationsRepository;
				if (entity.name === 'MiChatRoomBan') return this.chatRoomBansRepository;
				if (entity.name === 'MiChatMessage') return this.chatMessagesRepository;
				return this.chatRoomsRepository;
			},
		} as unknown as EntityManager);
	}

	private async emitChatRead(userId: MiUser['id']): Promise<void> {
		const hasUnread = await this.hasUnreadMessages(userId);
		this.globalEventService.publishMainStream(userId, 'chatRead', {
			hasUnreadChatMessages: hasUnread,
		});
	}

	private async clearRoomUnreadForUsers(userIds: string[], roomId: MiChatRoom['id']): Promise<void> {
		if (userIds.length === 0) return;
		const redisPipeline = this.redisClient.pipeline();
		for (const userId of userIds) {
			redisPipeline.del(`newRoomChatMessageExists:${userId}:${roomId}`);
			redisPipeline.del(`firstUnreadRoomChatMessage:${userId}:${roomId}`);
			redisPipeline.del(`unreadRoomChatMessagesCount:${userId}:${roomId}`);
			redisPipeline.srem(`newChatMessagesExists:${userId}`, `room:${roomId}`);
		}
		await redisPipeline.exec();
		await Promise.all(userIds.map(userId => this.emitChatRead(userId)));
	}

	private async countNonOwnerMemberships(
		room: MiChatRoom,
		repo: Pick<ChatRoomMembershipsRepository, 'createQueryBuilder'> = this.chatRoomMembershipsRepository,
	): Promise<number> {
		return repo.createQueryBuilder('membership')
			.where('membership.roomId = :roomId', { roomId: room.id })
			.andWhere('membership.userId <> :ownerId', { ownerId: room.ownerId })
			.getCount();
	}

	private async assertRoomModerationPermission(
		initiator: { id: MiUser['id'] },
		room: MiChatRoom,
		token?: ChatTokenScope,
	): Promise<{ isOwner: boolean; isSiteModerator: boolean }> {
		if (room.ownerId === initiator.id) {
			return { isOwner: true, isSiteModerator: false };
		}
		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId: initiator.id });
		if (membership && membership.role === 'admin' && !isMembershipSuspended(membership)) {
			return { isOwner: false, isSiteModerator: false };
		}
		const isSiteModerator = await this.roleService.isModeratorForToken({ id: initiator.id }, token);
		if (isSiteModerator) {
			return { isOwner: false, isSiteModerator: true };
		}
		// 被禁言的管理员：返回禁言错误，便于前端给出明确提示
		if (membership && membership.role === 'admin' && isMembershipSuspended(membership)) {
			throw buildSuspendedError(membership.suspendedUntil!);
		}
		throw new Error('permission denied');
	}

	@bindThis
	public async getChatAvailability(userId: MiUser['id']): Promise<{ read: boolean; write: boolean; }> {
		const policies = await this.roleService.getUserPolicies(userId);

		switch (policies.chatAvailability) {
			case 'available':
				return {
					read: true,
					write: true,
				};
			case 'readonly':
				return {
					read: true,
					write: false,
				};
			case 'unavailable':
				return {
					read: false,
					write: false,
				};
			default:
				throw new Error('invalid chat availability (unreachable)');
		}
	}

	/** getChatAvailabilityの糖衣。主にAPI呼び出し時に走らせて、権限的に問題ない場合はそのまま続行する */
	@bindThis
	public async checkChatAvailability(userId: MiUser['id'], permission: 'read' | 'write') {
		const policy = await this.getChatAvailability(userId);
		if (policy[permission] === false) {
			throw new Error('ROLE_PERMISSION_DENIED');
		}
	}

	@bindThis
	public async createMessageToUser(fromUser: { id: MiUser['id']; host: MiUser['host']; }, toUser: MiUser, params: {
		text?: string | null;
		file?: MiDriveFile | null;
		uri?: string | null;
		replyId?: string | null;
	}): Promise<Packed<'ChatMessageLiteFor1on1'>> {
		if (fromUser.id === toUser.id) {
			throw new Error('yourself');
		}

		const normalizedText = params.text != null ? params.text.trim() || null : null;
		if (normalizedText == null && params.file == null) {
			throw new Error('content required');
		}

		if (params.replyId != null) {
			const replyTarget = await this.chatMessagesRepository.findOneBy({ id: params.replyId });
			const sameConversation = replyTarget != null
				&& replyTarget.recalledAt == null
				&& replyTarget.toRoomId == null
				&& (
					(replyTarget.fromUserId === fromUser.id && replyTarget.toUserId === toUser.id) ||
					(replyTarget.fromUserId === toUser.id && replyTarget.toUserId === fromUser.id)
				);
			if (!sameConversation) {
				throw new Error('invalid replyId');
			}
		}

		const approvals = await this.chatApprovalsRepository.createQueryBuilder('approval')
			.where(new Brackets(qb => { // 自分が相手を許可しているか
				qb.where('approval.userId = :fromUserId', { fromUserId: fromUser.id })
					.andWhere('approval.otherId = :toUserId', { toUserId: toUser.id });
			}))
			.orWhere(new Brackets(qb => { // 相手が自分を許可しているか
				qb.where('approval.userId = :toUserId', { toUserId: toUser.id })
					.andWhere('approval.otherId = :fromUserId', { fromUserId: fromUser.id });
			}))
			.take(2)
			.getMany();

		const otherApprovedMe = approvals.some(approval => approval.userId === toUser.id);
		const iApprovedOther = approvals.some(approval => approval.userId === fromUser.id);

		if (!otherApprovedMe) {
			if (toUser.chatScope === 'none') {
				throw new Error('recipient is cannot chat (none)');
			} else if (toUser.chatScope === 'followers') {
				const isFollower = await this.userFollowingService.isFollowing(fromUser.id, toUser.id);
				if (!isFollower) {
					throw new Error('recipient is cannot chat (followers)');
				}
			} else if (toUser.chatScope === 'following') {
				const isFollowing = await this.userFollowingService.isFollowing(toUser.id, fromUser.id);
				if (!isFollowing) {
					throw new Error('recipient is cannot chat (following)');
				}
			} else if (toUser.chatScope === 'mutual') {
				const isMutual = await this.userFollowingService.isMutual(fromUser.id, toUser.id);
				if (!isMutual) {
					throw new Error('recipient is cannot chat (mutual)');
				}
			}
		}

		if (!(await this.getChatAvailability(toUser.id)).write) {
			throw new Error('recipient is cannot chat (policy)');
		}

		const blocked = await this.userBlockingService.checkBlocked(toUser.id, fromUser.id);
		if (blocked) {
			throw new Error('blocked');
		}

		const message = {
			id: this.idService.gen(),
			fromUserId: fromUser.id,
			toUserId: toUser.id,
			text: normalizedText,
			fileId: params.file ? params.file.id : null,
			reads: [],
			uri: params.uri ?? null,
			replyId: params.replyId ?? null,
		} satisfies Partial<MiChatMessage>;

		const inserted = await this.chatMessagesRepository.insertOne(message);

		// 相手を許可しておく
		if (!iApprovedOther) {
			await this.chatApprovalsRepository.createQueryBuilder().insert().values({
				id: this.idService.gen(),
				userId: fromUser.id,
				otherId: toUser.id,
			}).orIgnore().execute();
		}

		const packedMessage = await this.chatEntityService.packMessageLiteFor1on1(inserted);

		if (this.userEntityService.isLocalUser(toUser)) {
			const redisPipeline = this.redisClient.multi();
			redisPipeline.set(`newUserChatMessageExists:${toUser.id}:${fromUser.id}`, message.id);
			// 首条未读 id：仅在上一批未读被清空后（键不存在）写入，已读时随标记一起删除
			redisPipeline.set(`firstUnreadUserChatMessage:${toUser.id}:${fromUser.id}`, message.id, 'NX');
			redisPipeline.incr(`unreadUserChatMessagesCount:${toUser.id}:${fromUser.id}`);
			redisPipeline.sadd(`newChatMessagesExists:${toUser.id}`, `user:${fromUser.id}`);
			await redisPipeline.exec();
		}

		if (this.userEntityService.isLocalUser(fromUser)) {
			// 自分のストリーム
			this.globalEventService.publishChatUserStream(fromUser.id, toUser.id, 'message', packedMessage);
		}

		if (this.userEntityService.isLocalUser(toUser)) {
			// 相手のストリーム
			this.globalEventService.publishChatUserStream(toUser.id, fromUser.id, 'message', packedMessage);
		}

		// 3秒経っても既読にならなかったらイベント発行
		if (this.userEntityService.isLocalUser(toUser)) {
			setTimeout(() => {
				void (async () => {
					const marker = await this.redisClient.get(`newUserChatMessageExists:${toUser.id}:${fromUser.id}`);
					if (marker !== message.id) return;
					const packedMessageForTo = await this.chatEntityService.packMessageDetailed(inserted, toUser);
					this.globalEventService.publishMainStream(toUser.id, 'newChatMessage', packedMessageForTo);
					await this.pushNotificationService.pushNotification(toUser.id, 'newChatMessage', packedMessageForTo);
				})().catch(error => this.logger.error('Delayed direct message notification failed', error));
			}, 3000);
		}

		return packedMessage;
	}

	@bindThis
	public async createMessageToRoom(fromUser: { id: MiUser['id']; host: MiUser['host']; }, toRoom: MiChatRoom, params: {
		text?: string | null;
		file?: MiDriveFile | null;
		uri?: string | null;
		replyId?: string | null;
	}): Promise<Packed<'ChatMessageLiteForRoom'>> {
		if (toRoom.isArchived) {
			throw new Error('room is archived');
		}

		const normalizedText = params.text != null ? params.text.trim() || null : null;
		if (normalizedText == null && params.file == null) {
			throw new Error('content required');
		}

		const membershipByUserId = new Map<MiUser['id'], { userId: MiUser['id']; isMuted: boolean; suspendedUntil: Date | null }>();
		for (const m of await this.chatRoomMembershipsRepository.findBy({ roomId: toRoom.id })) {
			membershipByUserId.set(m.userId, {
				userId: m.userId,
				isMuted: m.isMuted,
				suspendedUntil: m.suspendedUntil,
			});
		}
		if (!membershipByUserId.has(toRoom.ownerId)) {
			// ownerは通常 membership レコードを持たないが、ミュート等で作成された場合は上のループに含まれる
			membershipByUserId.set(toRoom.ownerId, {
				userId: toRoom.ownerId,
				isMuted: false,
				suspendedUntil: null,
			});
		}
		const memberships = [...membershipByUserId.values()];

		const me = memberships.find(member => member.userId === fromUser.id);
		if (!me) {
			throw new Error('you are not a member of the room');
		}

		if (fromUser.id !== toRoom.ownerId && isMembershipSuspended(me)) {
			throw buildSuspendedError(me.suspendedUntil!);
		}

		if (params.replyId != null) {
			const replyTarget = await this.chatMessagesRepository.findOneBy({ id: params.replyId });
			if (!replyTarget || replyTarget.recalledAt != null || replyTarget.systemType != null || replyTarget.toRoomId !== toRoom.id) {
				throw new Error('invalid replyId');
			}
		}

		const membershipsOtherThanMe = memberships.filter(member => member.userId !== fromUser.id);

		const message = {
			id: this.idService.gen(),
			fromUserId: fromUser.id,
			toRoomId: toRoom.id,
			text: normalizedText,
			fileId: params.file ? params.file.id : null,
			reads: [],
			uri: params.uri ?? null,
			replyId: params.replyId ?? null,
		} satisfies Partial<MiChatMessage>;

		const inserted = await this.chatMessagesRepository.insertOne(message);

		const packedMessage = await this.chatEntityService.packMessageLiteForRoom(inserted);

		const redisPipeline = this.redisClient.multi();
		for (const membership of membershipsOtherThanMe) {
			if (membership.isMuted) continue;

			redisPipeline.set(`newRoomChatMessageExists:${membership.userId}:${toRoom.id}`, message.id);
			redisPipeline.set(`firstUnreadRoomChatMessage:${membership.userId}:${toRoom.id}`, message.id, 'NX');
			redisPipeline.incr(`unreadRoomChatMessagesCount:${membership.userId}:${toRoom.id}`);
			redisPipeline.sadd(`newChatMessagesExists:${membership.userId}`, `room:${toRoom.id}`);
		}
		await redisPipeline.exec();

		this.globalEventService.publishChatRoomStream(toRoom.id, 'message', packedMessage);

		// @mention 通知（活跃且未静音的群成员，含群主）
		if (normalizedText) {
			await this.sendRoomMentionNotifications(fromUser.id, toRoom, inserted.id, normalizedText, membershipsOtherThanMe);
		}

		// 3秒経っても既読にならなかったらイベント発行
		setTimeout(() => {
			void (async () => {
				const redisPipeline = this.redisClient.pipeline();
				for (const membership of membershipsOtherThanMe) {
					redisPipeline.get(`newRoomChatMessageExists:${membership.userId}:${toRoom.id}`);
				}
				const markers = await redisPipeline.exec();
				if (markers == null) throw new Error('redis error');
				const unreadMemberships = membershipsOtherThanMe.filter((_, i) => markers[i][1] === message.id);
				if (unreadMemberships.length === 0) return;

				const deliver = async (userId: MiUser['id'], packed: Packed<'ChatMessage'>) => {
					this.globalEventService.publishMainStream(userId, 'newChatMessage', packed);
					await this.pushNotificationService.pushNotification(userId, 'newChatMessage', packed);
				};

				const [firstMembership, ...restMemberships] = unreadMemberships;
				const firstPacked = await this.chatEntityService.packMessageDetailed(inserted, { id: firstMembership.userId });
				const hint = restMemberships.length > 0 && inserted.fileId != null && firstPacked.file !== undefined
					? { _hint_: { packedFiles: new Map<MiChatMessage['fileId'], Packed<'DriveFile'> | null>([[inserted.fileId, firstPacked.file]]) } }
					: undefined;

				await Promise.all([
					deliver(firstMembership.userId, firstPacked),
					...restMemberships.map(async membership => {
						const packed = await this.chatEntityService.packMessageDetailed(inserted, { id: membership.userId }, hint);
						await deliver(membership.userId, packed);
					}),
				]);
			})().catch(error => this.logger.error('Delayed room message notification failed', error));
		}, 3000);

		return packedMessage;
	}

	private async sendRoomMentionNotifications(
		senderId: MiUser['id'],
		room: MiChatRoom,
		messageId: MiChatMessage['id'],
		text: string,
		membershipsOtherThanMe: { userId: MiUser['id']; isMuted: boolean }[],
	): Promise<void> {
		try {
			const nodes = mfm.parse(text);
			const mentions = extractMentions(nodes);
			if (mentions.length === 0) return;

			const localHost = this.config.host?.toLowerCase();
			const targetUsernames = new Set<string>();
			for (const mention of mentions) {
				if (mention.host != null && localHost && mention.host.toLowerCase() !== localHost) continue;
				if (mention.host != null && !localHost) continue;
				targetUsernames.add(mention.username.toLowerCase());
			}
			if (targetUsernames.size === 0) return;

			const activeCandidateIds = membershipsOtherThanMe
				.filter(m => !m.isMuted && m.userId !== senderId)
				.map(m => m.userId);
			if (activeCandidateIds.length === 0) return;

			const memberUsers = await this.usersRepository.createQueryBuilder('user')
				.select(['user.id', 'user.usernameLower'])
				.where('user.id IN (:...ids)', { ids: activeCandidateIds })
				.andWhere('user.host IS NULL')
				.andWhere('user.usernameLower IN (:...usernames)', { usernames: [...targetUsernames] })
				.getMany();

			for (const target of memberUsers) {
				const blocked = await this.userBlockingService.checkBlocked(target.id, senderId);
				if (blocked) continue;
				this.notificationService.createNotification(target.id, 'chatRoomMention', {
					chatRoomId: room.id,
					messageId,
				}, senderId);
			}
		} catch (err) {
			this.logger.warn(`Failed to dispatch room mention notifications: ${String(err)}`);
		}
	}

	@bindThis
	public async readUserChatMessage(
		readerId: MiUser['id'],
		senderId: MiUser['id'],
	): Promise<void> {
		const redisPipeline = this.redisClient.multi();
		redisPipeline.del(`newUserChatMessageExists:${readerId}:${senderId}`);
		redisPipeline.del(`firstUnreadUserChatMessage:${readerId}:${senderId}`);
		redisPipeline.del(`unreadUserChatMessagesCount:${readerId}:${senderId}`);
		redisPipeline.srem(`newChatMessagesExists:${readerId}`, `user:${senderId}`);
		await redisPipeline.exec();
		await this.emitChatRead(readerId);
	}

	@bindThis
	public async readRoomChatMessage(
		readerId: MiUser['id'],
		roomId: MiChatRoom['id'],
	): Promise<void> {
		const redisPipeline = this.redisClient.multi();
		redisPipeline.del(`newRoomChatMessageExists:${readerId}:${roomId}`);
		redisPipeline.del(`firstUnreadRoomChatMessage:${readerId}:${roomId}`);
		redisPipeline.del(`unreadRoomChatMessagesCount:${readerId}:${roomId}`);
		redisPipeline.srem(`newChatMessagesExists:${readerId}`, `room:${roomId}`);
		await redisPipeline.exec();
		await this.emitChatRead(readerId);
	}

	@bindThis
	public async readAllChatMessages(
		readerId: MiUser['id'],
	): Promise<void> {
		// 汇总集合的成员即各会话标记，逐一清除（含未读计数/首条未读），避免 history 仍显示未读
		const members = await this.redisClient.smembers(`newChatMessagesExists:${readerId}`);
		if (members.length > 0) {
			const redisPipeline = this.redisClient.multi();
			for (const member of members) {
				redisPipeline.srem(`newChatMessagesExists:${readerId}`, member);
				const sep = member.indexOf(':');
				const kind = member.slice(0, sep);
				const id = member.slice(sep + 1);
				if (kind === 'user') {
					redisPipeline.del(`newUserChatMessageExists:${readerId}:${id}`);
					redisPipeline.del(`firstUnreadUserChatMessage:${readerId}:${id}`);
					redisPipeline.del(`unreadUserChatMessagesCount:${readerId}:${id}`);
				} else if (kind === 'room') {
					redisPipeline.del(`newRoomChatMessageExists:${readerId}:${id}`);
					redisPipeline.del(`firstUnreadRoomChatMessage:${readerId}:${id}`);
					redisPipeline.del(`unreadRoomChatMessagesCount:${readerId}:${id}`);
				}
			}
			await redisPipeline.exec();
		}
		await this.emitChatRead(readerId);
	}

	@bindThis
	public findMessageById(messageId: MiChatMessage['id']) {
		return this.chatMessagesRepository.findOneBy({ id: messageId });
	}

	@bindThis
	public findMyMessageById(userId: MiUser['id'], messageId: MiChatMessage['id']) {
		return this.chatMessagesRepository.findOneBy({ id: messageId, fromUserId: userId });
	}

	/**
	 * 群主/群管理员/全站版主查找群组中的消息用于删除
	 */
	@bindThis
	public async findRoomMessageByIdForOwner(userId: MiUser['id'], messageId: MiChatMessage['id']) {
		const message = await this.chatMessagesRepository.findOne({
			where: { id: messageId },
		});

		if (!message || !message.toRoomId) return null;

		const room = await this.chatRoomsRepository.findOneBy({ id: message.toRoomId });
		if (!room) return null;

		if (room.ownerId === userId) return message;

		if (await this.roleService.isModerator({ id: userId })) return message;

		// 群管理员可删除普通成员的消息，但不能删除群主或其他管理员的消息
		const actorMembership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId });
		if (actorMembership?.role === 'admin' && !isMembershipSuspended(actorMembership)) {
			if (message.fromUserId === room.ownerId) return null;
			const senderMembership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId: message.fromUserId });
			if (senderMembership?.role === 'admin') return null;
			return message;
		}

		return null;
	}

	@bindThis
	public async hasPermissionToViewRoomTimeline(meId: MiUser['id'], room: MiChatRoom, token: ChatTokenScope) {
		if (await this.isRoomMember(room, meId)) {
			return true;
		} else {
			// App tokens do not inherit the account's moderator role
			const iAmModerator = await this.roleService.isModeratorForToken({ id: meId }, token);
			if (iAmModerator) {
				return true;
			}

			return false;
		}
	}

	@bindThis
	public async recallMessage(actorId: MiUser['id'], messageId: MiChatMessage['id'], token?: ChatTokenScope): Promise<MiChatMessage> {
		const message = await this.chatMessagesRepository.findOneBy({ id: messageId });
		if (!message) {
			throw new ChatMessageAccessError('no such message');
		}
		if (message.systemType != null) {
			throw new ChatMessageAccessError('no such message');
		}
		if (message.recalledAt != null) {
			throw new ChatMessageAccessError('already recalled');
		}

		const createdAtMs = this.idService.parse(message.id).date.getTime();
		const isWithinWindow = (Date.now() - createdAtMs) <= CHAT_MESSAGE_RECALL_WINDOW_MS;

		let room: MiChatRoom | null = null;
		let wasPinned = false;

		if (message.toRoomId == null) {
			// 私聊仅允许发送者在 2 分钟内撤回
			if (message.fromUserId !== actorId) {
				throw new ChatMessageAccessError('no such message');
			}
			if (!isWithinWindow) {
				throw new ChatMessageAccessError('recall time expired');
			}
		} else {
			room = await this.chatRoomsRepository.findOneBy({ id: message.toRoomId });
			if (!room) {
				throw new ChatMessageAccessError('no such message');
			}

			const isSiteModerator = await this.roleService.isModeratorForToken({ id: actorId }, token);
			if (room.isArchived && !isSiteModerator) {
				throw new ChatMessageAccessError('room is archived');
			}

			const isOwner = room.ownerId === actorId;
			const actorMembership = isOwner ? null : await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId: actorId });
			const isActiveAdmin = !isOwner && actorMembership?.role === 'admin' && !isMembershipSuspended(actorMembership);

			if (message.fromUserId === actorId) {
				if (!isOwner && !isSiteModerator && !actorMembership) {
					throw new ChatMessageAccessError('no such message');
				}
				if (!isOwner && !isSiteModerator && isMembershipSuspended(actorMembership)) {
					throw buildSuspendedError(actorMembership!.suspendedUntil!);
				}
				// 普通成员仅限 2 分钟内撤回；群主/管理员/全站版主任意时间可撤回自己消息（超过 2 分钟走群撤回）
				if (!isWithinWindow && !isOwner && !isActiveAdmin && !isSiteModerator) {
					throw new ChatMessageAccessError('recall time expired');
				}
			} else {
				// 群撤回：群主、群管理员或全站版主可任意时间撤回成员消息
				if (!isOwner && !isSiteModerator && !isActiveAdmin) {
					if (actorMembership?.role === 'admin' && isMembershipSuspended(actorMembership)) {
						throw buildSuspendedError(actorMembership.suspendedUntil!);
					}
					throw new ChatMessageAccessError('no such message');
				}
				if (isActiveAdmin && !isOwner && !isSiteModerator) {
					if (message.fromUserId === room.ownerId) {
						throw new ChatMessageAccessError('no such message');
					}
					const senderMembership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId: message.fromUserId });
					if (senderMembership?.role === 'admin') {
						throw new ChatMessageAccessError('no such message');
					}
				}
			}

			wasPinned = room.pinnedMessageId === message.id;
			if (wasPinned) {
				await this.chatRoomsRepository.update(room.id, { pinnedMessageId: null });
			}
		}

		const recalledAt = new Date();
		await this.chatMessagesRepository.update(message.id, {
			text: null,
			fileId: null,
			reactions: [],
			replyId: null,
			recalledAt,
			recalledById: actorId,
		});

		const recalledRow = await this.chatMessagesRepository.findOne({
			where: { id: message.id },
			relations: { fromUser: true, toUser: true, toRoom: true, recalledBy: true },
		}) ?? {
			...message,
			text: null,
			fileId: null,
			file: null,
			reactions: [],
			replyId: null,
			reply: null,
			recalledAt,
			recalledById: actorId,
		};

		if (message.toUserId) {
			const [fromUser, toUser, packedLite] = await Promise.all([
				this.usersRepository.findOneByOrFail({ id: message.fromUserId }),
				this.usersRepository.findOneByOrFail({ id: message.toUserId }),
				this.chatEntityService.packMessageLiteFor1on1(recalledRow),
			]);

			if (this.userEntityService.isLocalUser(fromUser)) {
				this.globalEventService.publishChatUserStream(message.fromUserId, message.toUserId, 'recalled', packedLite);
			}
			if (this.userEntityService.isLocalUser(toUser)) {
				await this.reconcileUnreadMessages(message.toUserId, 'user', message.fromUserId);
				this.globalEventService.publishChatUserStream(message.toUserId, message.fromUserId, 'recalled', packedLite);
			}
		} else if (message.toRoomId) {
			const [memberships, packedLite] = await Promise.all([
				this.chatRoomMembershipsRepository.findBy({ roomId: message.toRoomId }),
				this.chatEntityService.packMessageLiteForRoom(recalledRow),
			]);
			const readers = new Set(memberships.map(m => m.userId));
			if (room) readers.add(room.ownerId);
			await Promise.all([...readers].map(readerId => this.reconcileUnreadMessages(readerId, 'room', message.toRoomId!)));
			this.globalEventService.publishChatRoomStream(message.toRoomId, 'recalled', packedLite);
			if (wasPinned) {
				this.globalEventService.publishChatRoomStream(message.toRoomId, 'pinnedMessageUpdated', {
					roomId: message.toRoomId,
					pinnedMessageId: null,
					pinnedMessage: null,
				});
			}
		}

		return recalledRow;
	}

	private async reconcileUnreadMessages(readerId: string, kind: 'user' | 'room', conversationId: string): Promise<void> {
		const prefix = kind === 'user' ? 'User' : 'Room';
		await reconcileUnread(this.redisClient, [
			`new${prefix}ChatMessageExists:${readerId}:${conversationId}`,
			`firstUnread${prefix}ChatMessage:${readerId}:${conversationId}`,
			`unread${prefix}ChatMessagesCount:${readerId}:${conversationId}`,
			`newChatMessagesExists:${readerId}`,
		], `${kind}:${conversationId}`, async (first, last) => {
			const query = this.chatMessagesRepository.createQueryBuilder('message')
				.select('COUNT(*)', 'count').addSelect('MIN(message.id)', 'first').addSelect('MAX(message.id)', 'last')
				.where('message.id >= :first AND message.id <= :last', { first, last })
				.andWhere('message.recalledAt IS NULL')
				.andWhere('message.systemType IS NULL');
			if (kind === 'user') {
				query.andWhere('message.toUserId = :readerId AND message.fromUserId = :conversationId', { readerId, conversationId });
			} else {
				query.andWhere('message.toRoomId = :conversationId AND message.fromUserId <> :readerId', { readerId, conversationId });
			}
			const result = await query.getRawOne<{ count: string; first: string | null; last: string | null }>();
			return { count: Number(result?.count ?? 0), first: result?.first ?? null, last: result?.last ?? null };
		});
		await this.emitChatRead(readerId);
	}

	@bindThis
	public async userTimeline(meId: MiUser['id'], otherId: MiUser['id'], limit: number, sinceId?: MiChatMessage['id'] | null, untilId?: MiChatMessage['id'] | null) {
		// Use two separate queries instead of OR - each uses index (fromUserId, toUserId, id DESC) directly.
		// OR causes PostgreSQL to prefer PK scan on large tables (4M+ rows), leading to statement timeout.
		const q1 = this.queryService.makePaginationQuery(
			this.chatMessagesRepository.createQueryBuilder('message')
				.where('message.fromUserId = :meId', { meId })
				.andWhere('message.toUserId = :otherId', { otherId }),
			sinceId, untilId,
		);
		const q2 = this.queryService.makePaginationQuery(
			this.chatMessagesRepository.createQueryBuilder('message')
				.where('message.fromUserId = :otherId', { otherId })
				.andWhere('message.toUserId = :meId', { meId }),
			sinceId, untilId,
		);

		const [messages1, messages2] = await Promise.all([
			q1.take(limit).getMany(),
			q2.take(limit).getMany(),
		]);

		const merged = [...messages1, ...messages2]
			.sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0))
			.slice(0, limit);

		return merged;
	}

	@bindThis
	public async roomTimeline(roomId: MiChatRoom['id'], limit: number, sinceId?: MiChatMessage['id'] | null, untilId?: MiChatMessage['id'] | null) {
		const query = this.queryService.makePaginationQuery(this.chatMessagesRepository.createQueryBuilder('message'), sinceId, untilId)
			.andWhere('message.toRoomId = :roomId', { roomId })
			.leftJoinAndSelect('message.file', 'file')
			.leftJoinAndSelect('message.fromUser', 'fromUser');

		const messages = await query.limit(limit).getMany();

		if (sinceId && !untilId) {
			messages.sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
		}

		return messages;
	}

	@bindThis
	public async userHistory(meId: MiUser['id'], limit: number, untilId?: MiChatMessage['id'] | null): Promise<MiChatMessage[]> {
		// Each direction uses its (participant, partner, id DESC) partial index.
		// Apply muting once per conversation instead of comparing every message
		// against a JS-supplied array. The cursor must follow the final MAX.
		const params: unknown[] = [meId];
		if (untilId) params.push(untilId);
		params.push(limit);
		const sql = `WITH latest AS MATERIALIZED (
			SELECT "otherId", MAX("messageId") AS "messageId"
			FROM (
				SELECT "toUserId" AS "otherId", MAX("id") AS "messageId"
				FROM "chat_message"
				WHERE "fromUserId" = $1 AND "toRoomId" IS NULL
				GROUP BY "toUserId"
				UNION ALL
				SELECT "fromUserId" AS "otherId", MAX("id") AS "messageId"
				FROM "chat_message"
				WHERE "toUserId" = $1 AND "toRoomId" IS NULL
				GROUP BY "fromUserId"
			) AS combined
			GROUP BY "otherId"
		)
		SELECT "otherId", "messageId" FROM latest
		WHERE "otherId" NOT IN (SELECT "muteeId" FROM "muting" WHERE "muterId" = $1)
		${untilId ? 'AND "messageId" < $2' : ''}
		ORDER BY "messageId" DESC LIMIT $${params.length}`;

		const rows = await this.chatMessagesRepository.query(sql, params) as { otherId: string; messageId: string }[];

		return this.findMessagesPreservingOrder(rows.map(row => row.messageId));
	}

	@bindThis
	public async roomHistory(meId: MiUser['id'], limit: number, untilId?: MiChatMessage['id'] | null): Promise<MiChatMessage[]> {
		const [memberRoomIds, ownedRooms] = await Promise.all([
			this.chatRoomMembershipsRepository.findBy({
				userId: meId,
			}).then(xs => xs.map(x => x.roomId)),
			this.chatRoomsRepository.find({
				where: { ownerId: meId },
				relations: { owner: true },
			}),
		]);

		const ownedById = new Map(ownedRooms.map(r => [r.id, r]));
		const roomIds = [...new Set(memberRoomIds.concat(ownedRooms.map(r => r.id)))];

		if (roomIds.length === 0) {
			return [];
		}

		// 先获取所有有消息群组的真实最新消息 ID（不加 LIMIT/HAVING），避免把翻页前页已出现过的有消息群误判成 0 消息群
		// 每个群组只在 IDX_chat_message_room_timeline ("toRoomId", "id" DESC) 上取一条；GROUP BY + MAX 会读完所有已加入群组的全部消息
		const rows = await this.chatMessagesRepository.query(
			`SELECT r."roomId", m."id" AS "messageId"
			 FROM unnest($1::varchar[]) AS r("roomId")
			 CROSS JOIN LATERAL (
				SELECT "id" FROM "chat_message"
				WHERE "toRoomId" = r."roomId"
				ORDER BY "id" DESC
				LIMIT 1
			 ) AS m`,
			[roomIds],
		) as { roomId: MiChatRoom['id']; messageId: MiChatMessage['id'] }[];

		const roomsWithMessages = new Set(rows.map(r => r.roomId));
		const emptyRoomIds = roomIds.filter(id => !roomsWithMessages.has(id));

		const candidates: { id: string; kind: 'message' | 'emptyRoom'; roomId: MiChatRoom['id'] }[] = [];
		for (const row of rows) {
			if (!untilId || row.messageId < untilId) {
				candidates.push({ id: row.messageId, kind: 'message', roomId: row.roomId });
			}
		}
		for (const roomId of emptyRoomIds) {
			if (!untilId || roomId < untilId) {
				candidates.push({ id: roomId, kind: 'emptyRoom', roomId });
			}
		}

		candidates.sort((a, b) => (
			a.id > b.id ? -1 : a.id < b.id ? 1
			: a.roomId > b.roomId ? -1 : a.roomId < b.roomId ? 1 : 0
		));

		const selected = candidates.slice(0, limit);
		if (selected.length === 0) {
			return [];
		}

		const selectedMessageIds = selected.filter(x => x.kind === 'message').map(x => x.id);
		const selectedEmptyRoomIds = selected.filter(x => x.kind === 'emptyRoom').map(x => x.roomId);
		const missingEmptyRoomIds = selectedEmptyRoomIds.filter(id => !ownedById.has(id));

		const [messages, missingEmptyRooms] = await Promise.all([
			this.findMessagesPreservingOrder(selectedMessageIds),
			missingEmptyRoomIds.length > 0
				? this.chatRoomsRepository.createQueryBuilder('room')
					.leftJoinAndSelect('room.owner', 'owner')
					.where('room.id IN (:...ids)', { ids: missingEmptyRoomIds })
					.getMany()
				: Promise.resolve([] as MiChatRoom[]),
		]);

		const emptyRoomMap = new Map<string, MiChatRoom>();
		for (const roomId of selectedEmptyRoomIds) {
			const owned = ownedById.get(roomId);
			if (owned) emptyRoomMap.set(roomId, owned);
		}
		for (const r of missingEmptyRooms) {
			emptyRoomMap.set(r.id, r);
		}

		// 对于尚无消息的已加入/拥有群组，合成占位条目使 chat/history 能返回该群组
		const syntheticEntries: MiChatMessage[] = [];
		for (const room of emptyRoomMap.values()) {
			syntheticEntries.push({
				id: room.id,
				fromUserId: room.ownerId,
				fromUser: room.owner,
				toUserId: null,
				toUser: null,
				toRoomId: room.id,
				toRoom: room,
				text: null,
				uri: null,
				reads: [],
				fileId: null,
				file: null,
				reactions: [],
				replyId: null,
				reply: null,
				recalledAt: null,
				recalledById: null,
				recalledBy: null,
				systemType: null,
			});
		}

		return [...messages, ...syntheticEntries]
			.sort((a, b) => (
				a.id > b.id ? -1 : a.id < b.id ? 1
				: (a.toRoomId ?? '') > (b.toRoomId ?? '') ? -1 : (a.toRoomId ?? '') < (b.toRoomId ?? '') ? 1 : 0
			))
			.slice(0, limit);
	}

	private async findMessagesPreservingOrder(messageIds: MiChatMessage['id'][]): Promise<MiChatMessage[]> {
		if (messageIds.length === 0) return [];
		const messages = await this.chatMessagesRepository.createQueryBuilder('message')
			.where('message.id IN (:...messageIds)', { messageIds })
			.getMany();
		const map = new Map(messages.map(message => [message.id, message]));
		return messageIds
			.map(id => map.get(id))
			.filter((message): message is MiChatMessage => message != null);
	}

	@bindThis
	public async getUserReadStateMap(userId: MiUser['id'], otherIds: MiUser['id'][]) {
		const readStateMap: Record<MiUser['id'], boolean> = {};
		if (otherIds.length === 0) return readStateMap;

		const redisPipeline = this.redisClient.pipeline();

		for (const otherId of otherIds) {
			redisPipeline.get(`newUserChatMessageExists:${userId}:${otherId}`);
		}

		const markers = await redisPipeline.exec();
		if (markers == null) throw new Error('redis error');

		for (let i = 0; i < otherIds.length; i++) {
			const marker = markers[i][1];
			readStateMap[otherIds[i]] = marker == null;
		}

		return readStateMap;
	}

	@bindThis
	public async getRoomReadStateMap(userId: MiUser['id'], roomIds: MiChatRoom['id'][]) {
		const readStateMap: Record<MiChatRoom['id'], boolean> = {};
		if (roomIds.length === 0) return readStateMap;

		const redisPipeline = this.redisClient.pipeline();

		for (const roomId of roomIds) {
			redisPipeline.get(`newRoomChatMessageExists:${userId}:${roomId}`);
		}

		const markers = await redisPipeline.exec();
		if (markers == null) throw new Error('redis error');

		for (let i = 0; i < roomIds.length; i++) {
			const marker = markers[i][1];
			readStateMap[roomIds[i]] = marker == null;
		}

		return readStateMap;
	}

	@bindThis
	public async hasUnreadMessages(userId: MiUser['id']) {
		const card = await this.redisClient.scard(`newChatMessagesExists:${userId}`);
		return card > 0;
	}

	/**
	 * 单个 1on1 会话的未读详情。count 为 null 表示有未读但条数未知
	 * （未读标记早于计数键引入，存量数据没有计数，已读后自愈）。
	 */
	@bindThis
	public async getUserChatUnreadInfo(userId: MiUser['id'], otherId: MiUser['id']): Promise<{ count: number | null; firstUnreadId: MiChatMessage['id'] | null }> {
		const [marker, count, firstUnreadId] = await this.redisClient.mget(
			`newUserChatMessageExists:${userId}:${otherId}`,
			`unreadUserChatMessagesCount:${userId}:${otherId}`,
			`firstUnreadUserChatMessage:${userId}:${otherId}`,
		);
		if (marker == null) return { count: 0, firstUnreadId: null };
		return {
			count: count == null ? null : parseInt(count, 10),
			firstUnreadId,
		};
	}

	/** 单个群组会话的未读详情（语义同 getUserChatUnreadInfo） */
	@bindThis
	public async getRoomChatUnreadInfo(userId: MiUser['id'], roomId: MiChatRoom['id']): Promise<{ count: number | null; firstUnreadId: MiChatMessage['id'] | null }> {
		const [marker, count, firstUnreadId] = await this.redisClient.mget(
			`newRoomChatMessageExists:${userId}:${roomId}`,
			`unreadRoomChatMessagesCount:${userId}:${roomId}`,
			`firstUnreadRoomChatMessage:${userId}:${roomId}`,
		);
		if (marker == null) return { count: 0, firstUnreadId: null };
		return {
			count: count == null ? null : parseInt(count, 10),
			firstUnreadId,
		};
	}

	/** history 用：批量取未读条数。仅在有未读标记时会话才有意义（无标记时计数键已被删除，返回 null） */
	@bindThis
	public async getUserUnreadCountMap(userId: MiUser['id'], otherIds: MiUser['id'][]): Promise<Record<MiUser['id'], number | null>> {
		const countMap: Record<MiUser['id'], number | null> = {};
		if (otherIds.length === 0) return countMap;

		const redisPipeline = this.redisClient.pipeline();
		for (const otherId of otherIds) {
			redisPipeline.get(`unreadUserChatMessagesCount:${userId}:${otherId}`);
		}
		const counts = await redisPipeline.exec();
		if (counts == null) throw new Error('redis error');

		for (let i = 0; i < otherIds.length; i++) {
			const raw = counts[i][1] as string | null;
			countMap[otherIds[i]] = raw == null ? null : parseInt(raw, 10);
		}
		return countMap;
	}

	/** history 用：批量取群组未读条数（语义同 getUserUnreadCountMap） */
	@bindThis
	public async getRoomUnreadCountMap(userId: MiUser['id'], roomIds: MiChatRoom['id'][]): Promise<Record<MiChatRoom['id'], number | null>> {
		const countMap: Record<MiChatRoom['id'], number | null> = {};
		if (roomIds.length === 0) return countMap;

		const redisPipeline = this.redisClient.pipeline();
		for (const roomId of roomIds) {
			redisPipeline.get(`unreadRoomChatMessagesCount:${userId}:${roomId}`);
		}
		const counts = await redisPipeline.exec();
		if (counts == null) throw new Error('redis error');

		for (let i = 0; i < roomIds.length; i++) {
			const raw = counts[i][1] as string | null;
			countMap[roomIds[i]] = raw == null ? null : parseInt(raw, 10);
		}
		return countMap;
	}

	@bindThis
	public async createRoom(owner: MiUser, params: {
		name: string;
		description?: string;
		isPublic?: boolean;
		iconUrl?: string | null;
		allowMemberInvite?: boolean;
		announcement?: string | null;
	}) {
		const name = params.name.trim();
		if (!name) {
			throw new Error('invalid name');
		}
		const iconUrl = validateRoomIconUrl(params.iconUrl);
		const announcement = params.announcement != null ? params.announcement.trim() || null : null;

		const room = {
			id: this.idService.gen(),
			name,
			description: params.description ?? '',
			ownerId: owner.id,
			isPublic: params.isPublic ?? false,
			iconUrl,
			allowMemberInvite: params.allowMemberInvite ?? false,
			announcement,
		} satisfies Partial<MiChatRoom>;

		const created = await this.chatRoomsRepository.insertOne(room);

		return created;
	}

	@bindThis
	public async hasPermissionToDeleteRoom(meId: MiUser['id'], room: MiChatRoom, token?: ChatTokenScope) {
		if (room.ownerId === meId) {
			return true;
		}

		const iAmModerator = await this.roleService.isModeratorForToken({ id: meId }, token);
		if (iAmModerator) {
			return true;
		}

		return false;
	}

	@bindThis
	public async deleteRoom(room: MiChatRoom, deleter?: MiUser) {
		const membershipUserIds = new Set(
			(await this.chatRoomMembershipsRepository.findBy({ roomId: room.id })).map(m => m.userId),
		);
		membershipUserIds.add(room.ownerId); // ownerは通常レコードがないが、ミュート等で作成された場合は Set で重複しない
		const userIds = [...membershipUserIds];

		await this.clearRoomUnreadForUsers(userIds, room.id);

		await this.chatRoomsRepository.delete(room.id);

		this.globalEventService.publishChatRoomStream(room.id, 'roomDeleted', {
			roomId: room.id,
		});

		if (deleter) {
			const deleterIsModerator = await this.roleService.isModerator(deleter);

			if (deleterIsModerator) {
				this.moderationLogService.log(deleter, 'deleteChatRoom', {
					roomId: room.id,
					room: room,
				});
			}
		}
	}

	@bindThis
	public async cleanupOwnedRoomsOnAccountDelete(ownerId: MiUser['id']): Promise<void> {
		const ownedRooms = await this.chatRoomsRepository.findBy({ ownerId });
		for (const room of ownedRooms) {
			await this.deleteRoom(room);
		}
	}

	@bindThis
	public async findMyRoomById(ownerId: MiUser['id'], roomId: MiChatRoom['id']) {
		return this.chatRoomsRepository.findOneBy({ id: roomId, ownerId: ownerId });
	}

	@bindThis
	public async findRoomById(roomId: MiChatRoom['id']) {
		return this.chatRoomsRepository.findOne({
			where: { id: roomId },
			relations: { owner: true },
		});
	}

	@bindThis
	public async isRoomMember(room: MiChatRoom, userId: MiUser['id']) {
		if (room.ownerId === userId) return true;
		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId });
		return membership != null;
	}

	@bindThis
	public async canManageRoom(userId: MiUser['id'], room: MiChatRoom, options?: { allowMemberInvite?: boolean }, token?: ChatTokenScope): Promise<boolean> {
		if (room.ownerId === userId) return true;
		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId });
		if (membership && !isMembershipSuspended(membership)) {
			if (membership.role === 'admin') return true;
			if (options?.allowMemberInvite && room.allowMemberInvite) return true;
		}
		if (await this.roleService.isModeratorForToken({ id: userId }, token)) return true;
		return false;
	}

	@bindThis
	public async canAccessRoom(userId: MiUser['id'], room: MiChatRoom, token: ChatTokenScope): Promise<boolean> {
		// 群主可以访问
		if (room.ownerId === userId) return true;

		// 成员可以访问
		if (await this.isRoomMember(room, userId)) return true;

		// 全站版主可以访问（应用 token 不继承版主身份）
		if (await this.roleService.isModeratorForToken({ id: userId }, token)) return true;

		// 公开群组可以访问（查看信息，但需要加入才能发消息）
		if (room.isPublic) return true;

		// 有未忽略的邀请可以访问
		const invitation = await this.chatRoomInvitationsRepository.findOneBy({
			roomId: room.id,
			userId: userId,
			status: 'pending',
		});
		if (invitation != null) return true;

		return false;
	}

	@bindThis
	public async createRoomInvitation(inviterId: MiUser['id'], roomId: MiChatRoom['id'], inviteeId: MiUser['id'], token?: ChatTokenScope) {
		if (inviterId === inviteeId) {
			throw new Error('yourself');
		}

		const invitee = await this.usersRepository.findOneBy({ id: inviteeId });
		if (!invitee) {
			throw new Error('no such user');
		}

		const [blockedInviter, blockedByInviter] = await Promise.all([
			this.userBlockingService.checkBlocked(inviteeId, inviterId),
			this.userBlockingService.checkBlocked(inviterId, inviteeId),
		]);
		if (blockedInviter || blockedByInviter) {
			throw new Error('blocked');
		}

		const created = await this.runInTransaction(async (manager) => {
			const roomsRepo = manager.getRepository('MiChatRoom') as ChatRoomsRepository;
			const membershipsRepo = manager.getRepository('MiChatRoomMembership') as ChatRoomMembershipsRepository;
			const invitationsRepo = manager.getRepository('MiChatRoomInvitation') as ChatRoomInvitationsRepository;
			const bansRepo = manager.getRepository('MiChatRoomBan') as ChatRoomBansRepository;

			const room = await roomsRepo.findOneBy({ id: roomId });
			if (!room) {
				throw new Error('no such room');
			}
			if (room.isArchived) {
				throw new Error('room is archived');
			}

			if (room.ownerId !== inviterId) {
				const inviterMembership = await membershipsRepo.findOneBy({ roomId, userId: inviterId });
				const allowedByRole = inviterMembership != null
					&& !isMembershipSuspended(inviterMembership)
					&& (inviterMembership.role === 'admin' || room.allowMemberInvite);
				if (!allowedByRole && !(await this.roleService.isModeratorForToken({ id: inviterId }, token))) {
					throw new Error('permission denied');
				}
			}

			const ban = await bansRepo.findOneBy({ roomId, userId: inviteeId });
			if (ban) {
				throw new Error('banned');
			}

			if (room.ownerId === inviteeId || (await membershipsRepo.findOneBy({ roomId, userId: inviteeId })) != null) {
				throw new Error('already member');
			}

			const existingInvitation = await invitationsRepo.findOneBy({ roomId, userId: inviteeId });
			if (existingInvitation) {
				if (existingInvitation.status === 'pending') {
					throw new Error('already invited');
				}
				await invitationsRepo.delete(existingInvitation.id);
			}

			const membershipsCount = await this.countNonOwnerMemberships(room, membershipsRepo);
			if (membershipsCount >= MAX_ROOM_MEMBERS) {
				throw new Error('room is full');
			}

			const invitationId = this.idService.gen();
			const invitation = {
				id: invitationId,
				roomId: room.id,
				userId: inviteeId,
			} satisfies Partial<MiChatRoomInvitation>;

			await invitationsRepo.insert(invitation);
			return await invitationsRepo.findOneByOrFail({ id: invitationId });
		});

		this.notificationService.createNotification(inviteeId, 'chatRoomInvitationReceived', {
			invitationId: created.id,
		}, inviterId);

		return created;
	}

	@bindThis
	public async cancelRoomInvitation(
		initiator: { id: MiUser['id'] },
		params: { invitationId?: MiChatRoomInvitation['id']; roomId?: MiChatRoom['id']; userId?: MiUser['id'] },
		token?: ChatTokenScope,
	): Promise<void> {
		const invitation = params.invitationId
			? await this.chatRoomInvitationsRepository.findOneBy({ id: params.invitationId })
			: (params.roomId && params.userId)
				? await this.chatRoomInvitationsRepository.findOneBy({ roomId: params.roomId, userId: params.userId })
				: null;

		if (!invitation) {
			throw new Error('no such invitation');
		}

		const room = await this.chatRoomsRepository.findOneBy({ id: invitation.roomId });
		if (!room) {
			throw new Error('no such room');
		}

		await this.assertRoomModerationPermission(initiator, room, token);

		if (invitation.status !== 'pending') {
			throw new Error('no such invitation');
		}

		// 保留记录，便于被邀请者的通知显示「邀请已撤销」
		await this.chatRoomInvitationsRepository.update(invitation.id, { status: 'canceled' });
	}

	@bindThis
	public async getSentRoomInvitationsWithPagination(roomId: MiChatRoom['id'], limit: number, sinceId?: MiChatRoomInvitation['id'] | null, untilId?: MiChatRoomInvitation['id'] | null) {
		const query = this.queryService.makePaginationQuery(this.chatRoomInvitationsRepository.createQueryBuilder('invitation'), sinceId, untilId)
			.andWhere('invitation.roomId = :roomId', { roomId })
			.andWhere('invitation.status = :status', { status: 'pending' });

		const invitations = await query.take(limit).getMany();

		return invitations;
	}

	@bindThis
	public async getOwnedRoomsWithPagination(ownerId: MiUser['id'], limit: number, sinceId?: MiChatRoom['id'] | null, untilId?: MiChatRoom['id'] | null) {
		const query = this.queryService.makePaginationQuery(this.chatRoomsRepository.createQueryBuilder('room'), sinceId, untilId)
			.andWhere('room.ownerId = :ownerId', { ownerId });

		const rooms = await query.take(limit).getMany();

		return rooms;
	}

	@bindThis
	public async getReceivedRoomInvitationsWithPagination(userId: MiUser['id'], limit: number, sinceId?: MiChatRoomInvitation['id'] | null, untilId?: MiChatRoomInvitation['id'] | null) {
		const query = this.queryService.makePaginationQuery(this.chatRoomInvitationsRepository.createQueryBuilder('invitation'), sinceId, untilId)
			.andWhere('invitation.userId = :userId', { userId })
			.andWhere('invitation.status = :status', { status: 'pending' });

		const invitations = await query.take(limit).getMany();

		return invitations;
	}

	@bindThis
	public async joinToRoom(userId: MiUser['id'], roomId: MiChatRoom['id']) {
		const { room, membershipId, viaInvitation } = await this.runInTransaction(async (manager) => {
			const roomsRepo = manager.getRepository('MiChatRoom') as ChatRoomsRepository;
			const membershipsRepo = manager.getRepository('MiChatRoomMembership') as ChatRoomMembershipsRepository;
			const invitationsRepo = manager.getRepository('MiChatRoomInvitation') as ChatRoomInvitationsRepository;
			const bansRepo = manager.getRepository('MiChatRoomBan') as ChatRoomBansRepository;

			const room = await roomsRepo.findOne({ where: { id: roomId } });
			if (room == null) {
				throw new Error('no such room');
			}
			if (room.isArchived) {
				throw new Error('room is archived');
			}

			const ban = await bansRepo.findOneBy({ roomId, userId });
			if (ban != null) {
				throw new Error('banned');
			}

			if (await this.userBlockingService.checkBlocked(room.ownerId, userId)) {
				throw new Error('blocked');
			}

			// 无论公开还是私有群组，都要先检查是否已经是成员
			if (room.ownerId === userId || (await membershipsRepo.findOneBy({ roomId, userId })) != null) {
				throw new Error('already member');
			}

			// 检查是否有待处理的邀请
			const invitation = await invitationsRepo.findOne({ where: { roomId, userId, status: 'pending' } });

			if (!room.isPublic) {
				// 私有群组需要邀请
				if (invitation == null) {
					throw new Error('no invitation');
				}
			}

			const membershipsCount = await this.countNonOwnerMemberships(room, membershipsRepo);
			if (membershipsCount >= MAX_ROOM_MEMBERS) {
				throw new Error('room is full');
			}

			const membershipId = this.idService.gen();
			const membership = {
				id: membershipId,
				roomId: roomId,
				userId: userId,
				role: 'member' as const,
			} satisfies Partial<MiChatRoomMembership>;

			await membershipsRepo.insert(membership);

			// 如果有邀请，无论公开还是私有群组都标记为已同意
			if (invitation != null) {
				await invitationsRepo.update(invitation.id, { status: 'accepted' });
			}

			return { room, membershipId, viaInvitation: invitation != null };
		});

		// 通知群主有新成员加入
		if (room.ownerId !== userId) {
			this.notificationService.createNotification(room.ownerId, 'chatRoomMemberJoined', {
				chatRoomId: roomId,
			}, userId);
		}

		const [packedUser, packedMembership] = await Promise.all([
			this.userEntityService.pack(userId),
			this.chatEntityService.packRoomMembership(membershipId, { id: userId }, { populateUser: true, populateRoom: false }).catch(() => undefined),
		]);

		this.globalEventService.publishChatRoomStream(roomId, 'memberJoined', {
			roomId,
			userId,
			user: packedUser,
			membership: packedMembership,
		});

		await this.createRoomSystemMessage(roomId, userId, viaInvitation ? 'memberInvitedJoined' : 'memberJoined');
	}

	@bindThis
	public async ignoreRoomInvitation(userId: MiUser['id'], roomId: MiChatRoom['id']) {
		const invitation = await this.chatRoomInvitationsRepository.findOneBy({ roomId, userId, status: 'pending' });
		if (!invitation) {
			throw new Error('no such invitation');
		}
		await this.chatRoomInvitationsRepository.update(invitation.id, { status: 'ignored' });

		// 群组侧「已发送的邀请」即时移除该条目，便于再次邀请
		this.globalEventService.publishChatRoomStream(roomId, 'invitationIgnored', {
			roomId,
			userId,
		});
	}

	@bindThis
	public async leaveRoom(userId: MiUser['id'], roomId: MiChatRoom['id']) {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}
		if (room.ownerId === userId) {
			throw new Error('owner cannot leave');
		}

		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId, userId });
		if (!membership) {
			throw new Error('not a member');
		}

		await this.chatRoomMembershipsRepository.delete(membership.id);

		await this.clearRoomUnreadForUsers([userId], roomId);

		this.globalEventService.publishChatRoomStream(roomId, 'memberLeft', {
			roomId,
			userId,
		});

		await this.createRoomSystemMessage(roomId, userId, 'memberLeft');
	}

	/** 群组成员变动的系统小字：不计未读、不推送 */
	private async createRoomSystemMessage(roomId: MiChatRoom['id'], userId: MiUser['id'], systemType: NonNullable<MiChatMessage['systemType']>): Promise<void> {
		const inserted = await this.chatMessagesRepository.insertOne({
			id: this.idService.gen(),
			fromUserId: userId,
			toRoomId: roomId,
			text: null,
			fileId: null,
			reads: [],
			uri: null,
			replyId: null,
			systemType,
		});
		const packed = await this.chatEntityService.packMessageLiteForRoom(inserted);
		this.globalEventService.publishChatRoomStream(roomId, 'message', packed);
	}

	@bindThis
	public async muteRoom(userId: MiUser['id'], roomId: MiChatRoom['id'], mute: boolean) {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (room == null) {
			throw new Error('no such room');
		}

		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId, userId });
		if (membership == null) {
			if (room.ownerId !== userId) {
				throw new Error('you are not a member of the room');
			}
			// 群主在解除静音且无行时无需创建冗余行
			if (mute) {
				await this.chatRoomMembershipsRepository.insertOne({
					id: this.idService.gen(),
					roomId,
					userId,
					isMuted: true,
					role: 'member',
				});
			}
		} else {
			await this.chatRoomMembershipsRepository.update(membership.id, { isMuted: mute });
		}

		if (mute) {
			await this.clearRoomUnreadForUsers([userId], roomId);
		}
	}

	@bindThis
	public async kick(initiator: MiUser, roomId: MiChatRoom['id'], userId: MiUser['id'], options?: { ban?: boolean }, token?: ChatTokenScope) {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}

		const { isOwner, isSiteModerator } = await this.assertRoomModerationPermission(initiator, room, token);

		if (room.ownerId === userId) {
			throw new Error('cannot kick owner');
		}

		await this.runInTransaction(async (manager) => {
			const membershipsRepo = manager.getRepository('MiChatRoomMembership') as ChatRoomMembershipsRepository;
			const invitationsRepo = manager.getRepository('MiChatRoomInvitation') as ChatRoomInvitationsRepository;
			const bansRepo = manager.getRepository('MiChatRoomBan') as ChatRoomBansRepository;

			const membership = await membershipsRepo.findOneBy({ roomId, userId });
			if (!membership) {
				throw new Error('not a member');
			}
			if (!isOwner && !isSiteModerator && membership.role === 'admin') {
				throw new Error('permission denied');
			}

			await membershipsRepo.delete(membership.id);

			// 拉黑：禁止再被邀请或主动加入
			if (options?.ban && (await bansRepo.findOneBy({ roomId, userId })) == null) {
				await invitationsRepo.delete({ roomId, userId });
				await bansRepo.insert({
					id: this.idService.gen(),
					createdAt: new Date(),
					roomId,
					userId,
					bannedById: initiator.id,
					reason: null,
				});
			}
		});

		await this.clearRoomUnreadForUsers([userId], roomId);

		// 通知被踢出的用户
		this.notificationService.createNotification(userId, 'chatRoomKicked', {
			chatRoomId: roomId,
		}, initiator.id);

		this.globalEventService.publishChatRoomStream(roomId, 'memberKicked', {
			roomId,
			userId,
		});
	}

	@bindThis
	public async unbanUserFromRoom(initiator: MiUser, roomId: MiChatRoom['id'], userId: MiUser['id'], token?: ChatTokenScope): Promise<void> {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}

		await this.assertRoomModerationPermission(initiator, room, token);

		const existingBan = await this.chatRoomBansRepository.findOneBy({ roomId, userId });
		if (!existingBan) {
			throw new Error('not banned');
		}

		await this.chatRoomBansRepository.delete(existingBan.id);
	}

	@bindThis
	public async getRoomBansWithPagination(
		initiator: MiUser,
		roomId: MiChatRoom['id'],
		limit: number,
		sinceId?: MiChatRoomBan['id'] | null,
		untilId?: MiChatRoomBan['id'] | null,
		token?: ChatTokenScope,
	): Promise<MiChatRoomBan[]> {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}

		await this.assertRoomModerationPermission(initiator, room, token);

		const query = this.queryService.makePaginationQuery(this.chatRoomBansRepository.createQueryBuilder('ban'), sinceId, untilId)
			.andWhere('ban.roomId = :roomId', { roomId })
			.leftJoinAndSelect('ban.user', 'user')
			.leftJoinAndSelect('ban.bannedBy', 'bannedBy');

		const bans = await query.limit(limit).getMany();

		if (sinceId && !untilId) {
			bans.sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
		}

		return bans;
	}

	@bindThis
	public async setMemberRole(
		initiator: MiUser,
		roomId: MiChatRoom['id'],
		userId: MiUser['id'],
		role: ChatRoomMembershipRole,
	): Promise<MiChatRoomMembership> {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}

		if (room.ownerId !== initiator.id) {
			throw new Error('permission denied');
		}

		if (room.ownerId === userId) {
			throw new Error('cannot set owner role');
		}

		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId, userId });
		if (!membership) {
			throw new Error('not a member');
		}

		await this.chatRoomMembershipsRepository.update(membership.id, { role });
		const updated = await this.chatRoomMembershipsRepository.findOne({
			where: { id: membership.id },
			relations: { user: true },
		}) ?? { ...membership, role };

		this.globalEventService.publishChatRoomStream(roomId, 'memberRoleChanged', {
			roomId,
			userId,
			role,
		});

		return updated;
	}

	@bindThis
	public async transferRoomOwnership(
		initiator: MiUser,
		roomId: MiChatRoom['id'],
		newOwnerId: MiUser['id'],
	): Promise<MiChatRoom> {
		if (initiator.id === newOwnerId) {
			throw new Error('yourself');
		}

		await this.runInTransaction(async (manager) => {
			const roomsRepo = manager.getRepository('MiChatRoom') as ChatRoomsRepository;
			const membershipsRepo = manager.getRepository('MiChatRoomMembership') as ChatRoomMembershipsRepository;
			const bansRepo = manager.getRepository('MiChatRoomBan') as ChatRoomBansRepository;

			const room = await roomsRepo.findOneBy({ id: roomId });
			if (!room) {
				throw new Error('no such room');
			}
			if (room.ownerId !== initiator.id) {
				throw new Error('permission denied');
			}

			const ban = await bansRepo.findOneBy({ roomId, userId: newOwnerId });
			if (ban) {
				throw new Error('banned');
			}

			const newOwnerMembership = await membershipsRepo.findOneBy({ roomId, userId: newOwnerId });
			if (!newOwnerMembership) {
				throw new Error('not a member');
			}

			await roomsRepo.update(room.id, { ownerId: newOwnerId });

			const oldOwnerMembership = await membershipsRepo.findOneBy({ roomId, userId: initiator.id });
			if (oldOwnerMembership) {
				await membershipsRepo.update(oldOwnerMembership.id, { role: 'member', suspendedUntil: null });
			} else {
				await membershipsRepo.insert({
					id: this.idService.gen(),
					roomId,
					userId: initiator.id,
					role: 'member',
					isMuted: false,
				});
			}

			if (newOwnerMembership.isMuted) {
				await membershipsRepo.update(newOwnerMembership.id, { role: 'member', suspendedUntil: null });
			} else {
				await membershipsRepo.delete(newOwnerMembership.id);
			}
		});

		const updatedRoom = await this.chatRoomsRepository.findOneOrFail({
			where: { id: roomId },
			relations: { owner: true },
		});

		const [packedNewOwner, packedRoomNeutral] = await Promise.all([
			this.userEntityService.pack(updatedRoom.owner ?? newOwnerId),
			this.chatEntityService.packRoom(updatedRoom),
		]);

		this.globalEventService.publishChatRoomStream(roomId, 'ownerTransferred', {
			roomId,
			oldOwnerId: initiator.id,
			newOwnerId,
			newOwner: packedNewOwner,
		});
		this.globalEventService.publishChatRoomStream(roomId, 'roomUpdated', packedRoomNeutral);

		return updatedRoom;
	}

	@bindThis
	public async pinMessage(
		initiator: MiUser,
		roomId: MiChatRoom['id'],
		messageId: MiChatMessage['id'] | null,
		token?: ChatTokenScope,
	): Promise<MiChatRoom> {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}

		await this.assertRoomModerationPermission(initiator, room, token);

		let targetMessage: MiChatMessage | null = null;
		if (messageId != null) {
			targetMessage = await this.chatMessagesRepository.findOne({
				where: { id: messageId },
				relations: { fromUser: true, file: true },
			});
			if (!targetMessage || targetMessage.recalledAt != null || targetMessage.systemType != null || targetMessage.toRoomId !== roomId) {
				throw new Error('no such message');
			}
		}

		await this.chatRoomsRepository.update(room.id, { pinnedMessageId: messageId });
		const updatedRoom = await this.chatRoomsRepository.findOneOrFail({
			where: { id: room.id },
			relations: { owner: true },
		});

		const [packedPinnedMessage, packedRoomNeutral] = await Promise.all([
			targetMessage
				? this.chatEntityService.packMessageDetailed(targetMessage, undefined, { _hint_: { skipToRoom: true } })
				: Promise.resolve(null),
			this.chatEntityService.packRoom(updatedRoom),
		]);

		this.globalEventService.publishChatRoomStream(roomId, 'pinnedMessageUpdated', {
			roomId,
			pinnedMessageId: messageId,
			pinnedMessage: packedPinnedMessage,
		});
		this.globalEventService.publishChatRoomStream(roomId, 'roomUpdated', packedRoomNeutral);

		return updatedRoom;
	}

	@bindThis
	public async suspend(initiator: MiUser, roomId: MiChatRoom['id'], userId: MiUser['id'], expiredAt: Date, token?: ChatTokenScope) {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}

		const { isOwner, isSiteModerator } = await this.assertRoomModerationPermission(initiator, room, token);

		if (room.ownerId === userId) {
			throw new Error('cannot suspend owner');
		}

		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId, userId });
		if (!membership) {
			throw new Error('not a member');
		}

		if (!isOwner && !isSiteModerator && membership.role === 'admin') {
			throw new Error('permission denied');
		}

		await this.chatRoomMembershipsRepository.update(membership.id, { suspendedUntil: expiredAt });

		// 通知被禁言的用户
		this.notificationService.createNotification(userId, 'chatRoomSuspended', {
			chatRoomId: roomId,
		}, initiator.id);

		this.globalEventService.publishChatRoomStream(roomId, 'memberSuspended', {
			roomId,
			userId,
			suspendedUntil: expiredAt.toISOString(),
		});
	}

	@bindThis
	public async unsuspend(initiator: MiUser, roomId: MiChatRoom['id'], userId: MiUser['id'], token?: ChatTokenScope) {
		const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
		if (!room) {
			throw new Error('no such room');
		}

		const { isOwner, isSiteModerator } = await this.assertRoomModerationPermission(initiator, room, token);

		const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId, userId });
		if (!membership) {
			throw new Error('not a member');
		}

		if (!isOwner && !isSiteModerator && membership.role === 'admin') {
			throw new Error('permission denied');
		}

		await this.chatRoomMembershipsRepository.update(membership.id, { suspendedUntil: null });

		// 通知被解除禁言的用户
		this.notificationService.createNotification(userId, 'chatRoomUnsuspended', {
			chatRoomId: roomId,
		}, initiator.id);

		this.globalEventService.publishChatRoomStream(roomId, 'memberUnsuspended', {
			roomId,
			userId,
		});
	}

	@bindThis
	public async updateRoom(room: MiChatRoom, params: {
		name?: string;
		description?: string;
		isPublic?: boolean;
		iconUrl?: string | null;
		announcement?: string | null;
		allowMemberInvite?: boolean;
		isArchived?: boolean;
	}): Promise<MiChatRoom> {
		const updates: Partial<MiChatRoom> = {};

		if (params.name !== undefined) {
			const trimmed = params.name.trim();
			if (!trimmed) {
				throw new Error('invalid name');
			}
			updates.name = trimmed;
		}
		if (params.description !== undefined) {
			updates.description = params.description;
		}
		if (params.isPublic !== undefined) {
			updates.isPublic = params.isPublic;
		}
		if (params.iconUrl !== undefined) {
			updates.iconUrl = validateRoomIconUrl(params.iconUrl);
		}
		if (params.announcement !== undefined) {
			updates.announcement = params.announcement != null ? params.announcement.trim() || null : null;
		}
		if (params.allowMemberInvite !== undefined) {
			updates.allowMemberInvite = params.allowMemberInvite;
		}
		if (params.isArchived !== undefined) {
			updates.isArchived = params.isArchived;
		}

		if (Object.keys(updates).length === 0) {
			return room;
		}

		await this.chatRoomsRepository.update(room.id, updates);

		const updated = await this.chatRoomsRepository.findOneOrFail({
			where: { id: room.id },
			relations: { owner: true },
		});

		const packedNeutral = await this.chatEntityService.packRoom(updated);
		this.globalEventService.publishChatRoomStream(room.id, 'roomUpdated', packedNeutral);

		return updated;
	}

	@bindThis
	public async getRoomMembershipsWithPagination(
		room: MiChatRoom | MiChatRoom['id'],
		limit: number,
		sinceId?: MiChatRoomMembership['id'] | null,
		untilId?: MiChatRoomMembership['id'] | null,
		queryText?: string | null,
	) {
		const roomEntity = typeof room === 'string'
			? await this.chatRoomsRepository.findOneByOrFail({ id: room })
			: room;

		const query = this.queryService.makePaginationQuery(
			this.chatRoomMembershipsRepository.createQueryBuilder('membership'),
			sinceId,
			untilId,
		)
			.andWhere('membership.roomId = :roomId', { roomId: roomEntity.id })
			.andWhere('membership.userId <> :ownerId', { ownerId: roomEntity.ownerId });

		const trimmedQuery = queryText?.trim();
		if (trimmedQuery) {
			query.innerJoinAndSelect('membership.user', 'user')
				.andWhere(new Brackets(qb => {
					qb.where('user.username ILIKE :q', { q: `%${sqlLikeEscape(trimmedQuery)}%` })
						.orWhere('user.name ILIKE :q', { q: `%${sqlLikeEscape(trimmedQuery)}%` });
				}));
		}

		const memberships = await query.limit(limit).getMany();

		if (sinceId && !untilId) {
			memberships.sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
		}

		return memberships;
	}

	@bindThis
	public async searchRooms(query: string, limit: number, sinceId?: MiChatRoom['id'] | null, untilId?: MiChatRoom['id'] | null) {
		const q = this.queryService.makePaginationQuery(this.chatRoomsRepository.createQueryBuilder('room'), sinceId, untilId)
			.andWhere(new Brackets(qb => {
				qb.where('room.name ILIKE :query', { query: `%${sqlLikeEscape(query)}%` })
					.orWhere('room.description ILIKE :query', { query: `%${sqlLikeEscape(query)}%` });
			}))
			.andWhere('room.isPublic = TRUE')
			.leftJoinAndSelect('room.owner', 'owner');

		const rooms = await q.limit(limit).getMany();

		if (sinceId && !untilId) {
			rooms.sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
		}

		return rooms;
	}

	@bindThis
	public async searchMessages(meId: MiUser['id'], query: string, limit: number, params: {
		userId?: MiUser['id'] | null;
		roomId?: MiChatRoom['id'] | null;
		fromUserId?: MiUser['id'] | null;
		sinceId?: MiChatMessage['id'] | null;
		untilId?: MiChatMessage['id'] | null;
	}) {
		const pattern = `%${sqlLikeEscape(query)}%`;
		const isAsc = Boolean(params.sinceId && !params.untilId);

		const findBranchIds = async (applyScope: (qb: ReturnType<ChatMessagesRepository['createQueryBuilder']>) => void): Promise<string[]> => {
			const qb = this.queryService.makePaginationQuery(
				this.chatMessagesRepository.createQueryBuilder('message')
					.select('message.id', 'id'),
				params.sinceId,
				params.untilId,
			);
			applyScope(qb);
			qb.andWhere('message.recalledAt IS NULL');
			qb.andWhere('message.systemType IS NULL');
			qb.andWhere('message.text IS NOT NULL');
			qb.andWhere(`message.text ILIKE :q ESCAPE '\\'`, { q: pattern });

			const rows = await qb.limit(limit).getRawMany<{ id: string }>();
			return rows.map(row => row.id);
		};

		// 拆分可见范围分支并先只查 message.id：避免 OR + 多路 IN(subquery) + 5 表 LEFT JOIN 引发全表扫描超时
		const branchQueries: Promise<string[]>[] = [];

		if (params.roomId) {
			const roomId = params.roomId;
			const effectiveFromUserId = params.fromUserId ?? params.userId;
			branchQueries.push(findBranchIds(qb => {
				qb.andWhere('message.toRoomId = :roomId', { roomId });
				if (effectiveFromUserId) {
					qb.andWhere('message.fromUserId = :fromUserId', { fromUserId: effectiveFromUserId });
				}
			}));
		} else if (params.userId) {
			const otherId = params.userId;
			if (params.fromUserId) {
				if (params.fromUserId === meId) {
					branchQueries.push(findBranchIds(qb => {
						qb.andWhere('message.fromUserId = :meId', { meId })
							.andWhere('message.toUserId = :otherId', { otherId })
							.andWhere('message.toRoomId IS NULL');
					}));
				} else if (params.fromUserId === otherId) {
					branchQueries.push(findBranchIds(qb => {
						qb.andWhere('message.fromUserId = :otherId', { otherId })
							.andWhere('message.toUserId = :meId', { meId })
							.andWhere('message.toRoomId IS NULL');
					}));
				} else {
					return [];
				}
			} else if (otherId === meId) {
				branchQueries.push(findBranchIds(qb => {
					qb.andWhere('message.fromUserId = :meId', { meId })
						.andWhere('message.toUserId = :meId', { meId })
						.andWhere('message.toRoomId IS NULL');
				}));
			} else {
				branchQueries.push(
					findBranchIds(qb => {
						qb.andWhere('message.fromUserId = :meId', { meId })
							.andWhere('message.toUserId = :otherId', { otherId })
							.andWhere('message.toRoomId IS NULL');
					}),
					findBranchIds(qb => {
						qb.andWhere('message.fromUserId = :otherId', { otherId })
							.andWhere('message.toUserId = :meId', { meId })
							.andWhere('message.toRoomId IS NULL');
					}),
				);
			}
		} else if (params.fromUserId === meId) {
			branchQueries.push(findBranchIds(qb => {
				qb.andWhere('message.fromUserId = :meId', { meId });
			}));
		} else {
			const [memberships, ownedRooms] = await Promise.all([
				this.chatRoomMembershipsRepository.find({
					select: { roomId: true },
					where: { userId: meId },
				}),
				this.chatRoomsRepository.find({
					select: { id: true },
					where: { ownerId: meId },
				}),
			]);
			const roomIds = [...new Set([
				...memberships.map(m => m.roomId),
				...ownedRooms.map(r => r.id),
			])];

			if (!params.fromUserId) {
				branchQueries.push(findBranchIds(qb => {
					qb.andWhere('message.fromUserId = :meId', { meId });
				}));
			}

			branchQueries.push(findBranchIds(qb => {
				qb.andWhere('message.toUserId = :meId', { meId })
					.andWhere('message.toRoomId IS NULL');
				if (params.fromUserId) {
					qb.andWhere('message.fromUserId = :fromUserId', { fromUserId: params.fromUserId });
				}
			}));

			if (roomIds.length === 1) {
				branchQueries.push(findBranchIds(qb => {
					qb.andWhere('message.toRoomId = :roomId', { roomId: roomIds[0] });
					if (params.fromUserId) {
						qb.andWhere('message.fromUserId = :fromUserId', { fromUserId: params.fromUserId });
					}
				}));
			} else if (roomIds.length > 1) {
				branchQueries.push(findBranchIds(qb => {
					qb.andWhere('message.toRoomId IN (:...roomIds)', { roomIds })
						.andWhere('message.toRoomId IS NOT NULL');
					if (params.fromUserId) {
						qb.andWhere('message.fromUserId = :fromUserId', { fromUserId: params.fromUserId });
					}
				}));
			}
		}

		const branchIdLists = await Promise.all(branchQueries);
		const matchedIds = [...new Set(branchIdLists.flat())];
		if (matchedIds.length === 0) return [];

		matchedIds.sort((a, b) => (
			isAsc
				? (a > b ? 1 : a < b ? -1 : 0)
				: (a > b ? -1 : a < b ? 1 : 0)
		));
		const targetIds = matchedIds.slice(0, limit);

		const messages = await this.chatMessagesRepository.createQueryBuilder('message')
			.where('message.id IN (:...ids)', { ids: targetIds })
			.leftJoinAndSelect('message.file', 'file')
			.leftJoinAndSelect('message.fromUser', 'fromUser')
			.leftJoinAndSelect('message.toUser', 'toUser')
			.leftJoinAndSelect('message.toRoom', 'toRoom')
			.leftJoinAndSelect('toRoom.owner', 'toRoomOwner')
			.orderBy('message.id', 'DESC')
			.getMany();

		return messages;
	}

	@bindThis
	public async react(messageId: MiChatMessage['id'], userId: MiUser['id'], reaction_: string) {
		let reaction;

		const custom = reaction_.match(isCustomEmojiRegexp);

		if (custom == null) {
			reaction = normalizeEmojiString(reaction_);
		} else {
			const name = custom[1];
			const emoji = (await this.customEmojiService.localEmojisCache.fetch()).get(name);

			if (emoji == null) {
				throw new Error('no such emoji');
			} else {
				reaction = `:${name}:`;
			}
		}

		const message = await this.chatMessagesRepository.findOneBy({ id: messageId });
		if (message == null || message.recalledAt != null || message.systemType != null) throw new ChatMessageAccessError('no such message');

		if (message.fromUserId === userId) {
			throw new ChatMessageAccessError('cannot react to own message');
		}

		if (message.toRoomId === null && message.toUserId !== userId) {
			throw new ChatMessageAccessError('cannot react to others message');
		}

		const room = message.toRoomId ? await this.chatRoomsRepository.findOneBy({ id: message.toRoomId }) : null;
		if (message.toRoomId && room == null) {
			throw new ChatMessageAccessError('no such message');
		}

		if (room) {
			if (room.ownerId !== userId) {
				const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId });
				if (!membership) {
					throw new ChatMessageAccessError('cannot react to others message');
				}
				if (isMembershipSuspended(membership)) {
					throw buildSuspendedError(membership.suspendedUntil!);
				}
			}
			if (room.isArchived) {
				throw new Error('room is archived');
			}
		}

		const pair = `${userId}/${reaction}`;
		if (message.reactions.includes(pair)) {
			return;
		}

		if (message.reactions.length >= MAX_REACTIONS_PER_MESSAGE) {
			throw new Error('too many reactions');
		}

		const result = await this.chatMessagesRepository.createQueryBuilder().update()
			.set({
				reactions: () => `array_append("reactions", :pair)`,
			})
			.where('id = :id', { id: message.id })
			.andWhere('NOT (:pair = ANY("reactions"))')
			.andWhere('cardinality("reactions") < :maxReactions', { maxReactions: MAX_REACTIONS_PER_MESSAGE })
			.setParameter('pair', pair)
			.execute();

		if (!result.affected) {
			return;
		}

		if (room) {
			this.globalEventService.publishChatRoomStream(room.id, 'react', {
				messageId: message.id,
				user: await this.userEntityService.pack(userId),
				reaction,
			});
			// 通知消息作者（作者已退群则不通知；免打扰成员不通知）
			void this.notifyRoomReaction(room.id, message.id, message.fromUserId, userId, reaction);
		} else {
			this.globalEventService.publishChatUserStream(message.fromUserId, message.toUserId!, 'react', {
				messageId: message.id,
				reaction,
			});
			this.globalEventService.publishChatUserStream(message.toUserId!, message.fromUserId, 'react', {
				messageId: message.id,
				reaction,
			});
		}
	}

	@bindThis
	private async notifyRoomReaction(
		roomId: MiChatRoom['id'],
		messageId: MiChatMessage['id'],
		authorId: MiUser['id'],
		reactorId: MiUser['id'],
		reaction: string,
	): Promise<void> {
		try {
			const room = await this.chatRoomsRepository.findOneBy({ id: roomId });
			if (room == null) return;
			if (room.ownerId !== authorId) {
				const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId, userId: authorId });
				if (membership == null || membership.isMuted) return;
			}
			const blocked = await this.userBlockingService.checkBlocked(authorId, reactorId);
			if (blocked) return;
			this.notificationService.createNotification(authorId, 'chatRoomReaction', {
				chatRoomId: roomId,
				messageId,
				reaction,
			}, reactorId);
		} catch (err) {
			this.logger.warn(`Failed to dispatch room reaction notification: ${String(err)}`);
		}
	}

	@bindThis
	public async unreact(messageId: MiChatMessage['id'], userId: MiUser['id'], reaction_: string) {
		let reaction;

		const custom = reaction_.match(isCustomEmojiRegexp);

		if (custom == null) {
			reaction = normalizeEmojiString(reaction_);
		} else { // 削除されたカスタム絵文字のリアクションを削除したいかもしれないので絵文字の存在チェックはする必要なし
			const name = custom[1];
			reaction = `:${name}:`;
		}

		const message = await this.chatMessagesRepository.findOneBy({ id: messageId });
		if (message == null || message.recalledAt != null || message.systemType != null) throw new ChatMessageAccessError('no such message');

		const room = message.toRoomId ? await this.chatRoomsRepository.findOneBy({ id: message.toRoomId }) : null;
		if (message.toRoomId && room == null) {
			throw new ChatMessageAccessError('no such message');
		}

		if (room) {
			if (room.ownerId !== userId) {
				const membership = await this.chatRoomMembershipsRepository.findOneBy({ roomId: room.id, userId });
				if (!membership) {
					throw new ChatMessageAccessError('cannot unreact to others message');
				}
				if (isMembershipSuspended(membership)) {
					throw buildSuspendedError(membership.suspendedUntil!);
				}
			}
			if (room.isArchived) {
				throw new Error('room is archived');
			}
		} else if (message.fromUserId !== userId && message.toUserId !== userId) {
			throw new ChatMessageAccessError('cannot unreact to others message');
		}

		const pair = `${userId}/${reaction}`;
		if (!message.reactions.includes(pair)) {
			return;
		}

		const result = await this.chatMessagesRepository.createQueryBuilder().update()
			.set({
				reactions: () => `array_remove("reactions", :pair)`,
			})
			.where('id = :id', { id: message.id })
			.andWhere(':pair = ANY("reactions")')
			.setParameter('pair', pair)
			.execute();

		if (!result.affected) {
			return;
		}

		if (room) {
			this.globalEventService.publishChatRoomStream(room.id, 'unreact', {
				messageId: message.id,
				user: await this.userEntityService.pack(userId),
				reaction,
			});
		} else {
			this.globalEventService.publishChatUserStream(message.fromUserId, message.toUserId!, 'unreact', {
				messageId: message.id,
				reaction,
			});
			this.globalEventService.publishChatUserStream(message.toUserId!, message.fromUserId, 'unreact', {
				messageId: message.id,
				reaction,
			});
		}
	}

	@bindThis
	public async getMyMemberships(userId: MiUser['id'], limit: number, sinceId?: MiChatRoomMembership['id'] | null, untilId?: MiChatRoomMembership['id'] | null) {
		const query = this.queryService.makePaginationQuery(this.chatRoomMembershipsRepository.createQueryBuilder('membership'), sinceId, untilId)
			.innerJoinAndSelect('membership.room', 'room')
			.andWhere('membership.userId = :userId', { userId })
			.andWhere('room.ownerId <> :userId', { userId });

		const memberships = await query.limit(limit).getMany();

		if (sinceId && !untilId) {
			memberships.sort((a, b) => (a.id > b.id ? -1 : a.id < b.id ? 1 : 0));
		}

		return memberships;
	}
}
