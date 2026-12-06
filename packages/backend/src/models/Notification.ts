/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { userExportableEntities } from '@/types.js';
import { MiUser } from './User.js';
import { MiNote } from './Note.js';
import { MiAccessToken } from './AccessToken.js';
import { MiRole } from './Role.js';
import { MiDriveFile } from './DriveFile.js';
import { MiNoteDraft } from './NoteDraft.js';

// misskey-js の notificationTypes と同期すべし
export type MiNotification = {
	type: 'note';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	noteId: MiNote['id'];
} | {
	type: 'follow';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
} | {
	type: 'mention';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	noteId: MiNote['id'];
} | {
	type: 'reply';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	noteId: MiNote['id'];
} | {
	type: 'renote';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	noteId: MiNote['id'];
	targetNoteId: MiNote['id'];
} | {
	type: 'quote';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	noteId: MiNote['id'];
} | {
	type: 'reaction';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	noteId: MiNote['id'];
	reaction: string;
} | {
	type: 'pollEnded';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	noteId: MiNote['id'];
} | {
	type: 'scheduledNotePosted';
	id: string;
	createdAt: string;
	noteId: MiNote['id'];
} | {
	type: 'scheduledNotePostFailed';
	id: string;
	createdAt: string;
	noteDraftId: MiNoteDraft['id'];
} | {
	type: 'receiveFollowRequest';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
} | {
	type: 'followRequestAccepted';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	message: string | null;
} | {
	type: 'roleAssigned';
	id: string;
	createdAt: string;
	roleId: MiRole['id'];
} | {
	type: 'chatRoomInvitationReceived';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	invitationId: string;
} | {
	type: 'chatRoomMemberJoined';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	chatRoomId: string;
} | {
	type: 'chatRoomKicked';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	chatRoomId: string;
} | {
	type: 'chatRoomSuspended';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	chatRoomId: string;
} | {
	type: 'chatRoomUnsuspended';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	chatRoomId: string;
} | {
	type: 'chatRoomMention';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	chatRoomId: string;
	messageId: string;
} | {
	type: 'chatRoomReaction';
	id: string;
	createdAt: string;
	notifierId: MiUser['id'];
	chatRoomId: string;
	messageId: string;
	reaction: string;
} | {
	type: 'achievementEarned';
	id: string;
	createdAt: string;
	achievement: string;
} | {
	type: 'exportCompleted';
	id: string;
	createdAt: string;
	exportedEntity: typeof userExportableEntities[number];
	fileId: MiDriveFile['id'];
} | {
	type: 'login';
	id: string;
	createdAt: string;
} | {
	type: 'createToken';
	id: string;
	createdAt: string;
} | {
	type: 'app';
	id: string;
	createdAt: string;

	/**
	 * アプリ通知のbody
	 */
	customBody: string;

	/**
	 * アプリ通知のheader
	 * (省略時はアプリ名で表示されることを期待)
	 */
	customHeader: string | null;

	/**
	 * アプリ通知のicon(URL)
	 * (省略時はアプリアイコンで表示されることを期待)
	 */
	customIcon: string | null;

	/**
	 * アプリ通知のアプリ(のトークン)
	 */
	appAccessTokenId: MiAccessToken['id'] | null;
} | {
	type: 'test';
	id: string;
	createdAt: string;
} | {
	type: 'agentReviewApproved';
	id: string;
	createdAt: string;
	agentKind: 'character' | 'style';
	resourceId: string;
	resourceName: string;
} | {
	type: 'agentReviewRejected';
	id: string;
	createdAt: string;
	agentKind: 'character' | 'style';
	resourceId: string;
	resourceName: string;
	} | {
		type: 'agentModelReportResolved';
		id: string;
		createdAt: string;
		reportId: string;
		modelName: string;
		message: string;
	} | {
		type: 'agentCharacterBanned';
	id: string;
	createdAt: string;
	characterId: string;
	characterName: string;
	banned: boolean;
} | {
	type: 'agentSessionBanned';
	id: string;
	createdAt: string;
	sessionId: string;
	sessionName: string;
	banned: boolean;
} | {
	type: 'agentProactiveMessage';
	id: string;
	createdAt: string;
	sessionId: string;
	sessionName: string;
	agentAvatarUrl: string | null;
	messageId: string;
	messageText: string;
};

export type MiGroupedNotification = MiNotification | {
	type: 'reaction:grouped';
	id: string;
	createdAt: string;
	noteId: MiNote['id'];
	reactions: {
		userId: string;
		reaction: string;
	}[];
} | {
	type: 'renote:grouped';
	id: string;
	createdAt: string;
	noteId: MiNote['id'];
	userIds: string[];
};
