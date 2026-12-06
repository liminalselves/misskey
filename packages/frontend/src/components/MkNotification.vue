<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.root, { [$style.contentVisibilityAuto]: contentVisibilityAuto }]">
	<div :class="$style.head">
		<MkAvatar v-if="['pollEnded', 'note'].includes(notification.type) && 'note' in notification" :class="$style.icon" :user="notification.note.user" link preview/>
		<img v-else-if="(notification as any).type === 'agentProactiveMessage' && (notification as any).agentAvatarUrl" :class="[$style.icon, $style.agentAvatar]" :src="(notification as any).agentAvatarUrl" alt="">
		<div v-else-if="(notification as any).type === 'agentProactiveMessage'" :class="[$style.icon, $style.agentAvatarFallback]"><i class="ti ti-robot"></i></div>
		<MkAvatar v-else-if="['roleAssigned', 'achievementEarned', 'exportCompleted', 'login', 'createToken', 'scheduledNotePosted', 'scheduledNotePostFailed', 'agentReviewApproved', 'agentReviewRejected', 'agentModelReportResolved', 'agentCharacterBanned', 'agentSessionBanned'].includes((notification as any).type)" :class="$style.icon" :user="$i" link preview/>
		<img v-else-if="notification.type === 'chatRoomInvitationReceived' && notification.invitation.room.iconUrl" :class="[$style.icon, $style.agentAvatar]" :src="notification.invitation.room.iconUrl" alt="">
		<MkAvatar v-else-if="notification.type === 'chatRoomInvitationReceived'" :class="$style.icon" :user="notification.invitation.room.owner" link preview/>
		<div v-else-if="notification.type === 'reaction:grouped' && notification.note.reactionAcceptance === 'likeOnly'" :class="[$style.icon, $style.icon_reactionGroupHeart]"><i class="ti ti-heart" style="line-height: 1;"></i></div>
		<div v-else-if="notification.type === 'reaction:grouped'" :class="[$style.icon, $style.icon_reactionGroup]"><i class="ti ti-plus" style="line-height: 1;"></i></div>
		<div v-else-if="notification.type === 'renote:grouped'" :class="[$style.icon, $style.icon_renoteGroup]"><i class="ti ti-repeat" style="line-height: 1;"></i></div>
		<MkAvatar v-else-if="'user' in notification" :class="$style.icon" :user="notification.user" link preview/>
		<img v-else-if="'icon' in notification && notification.icon != null" :class="[$style.icon, $style.icon_app]" :src="notification.icon" alt=""/>
		<div v-else-if="notification.type === 'app'" :class="[$style.icon, $style.agentAvatarFallback]"><i class="ti ti-gift"></i></div>
		<div
			:class="[$style.subIcon, {
				[$style.t_follow]: notification.type === 'follow',
				[$style.t_followRequestAccepted]: notification.type === 'followRequestAccepted',
				[$style.t_receiveFollowRequest]: notification.type === 'receiveFollowRequest',
				[$style.t_renote]: notification.type === 'renote',
				[$style.t_reply]: notification.type === 'reply',
				[$style.t_mention]: notification.type === 'mention',
				[$style.t_quote]: notification.type === 'quote',
				[$style.t_pollEnded]: notification.type === 'pollEnded',
				[$style.t_scheduledNotePosted]: notification.type === 'scheduledNotePosted',
				[$style.t_scheduledNotePostFailed]: notification.type === 'scheduledNotePostFailed',
				[$style.t_achievementEarned]: notification.type === 'achievementEarned',
				[$style.t_exportCompleted]: notification.type === 'exportCompleted',
				[$style.t_login]: notification.type === 'login',
				[$style.t_createToken]: notification.type === 'createToken',
				[$style.t_chatRoomInvitationReceived]: notification.type === 'chatRoomInvitationReceived',
				[$style.t_chatRoomMemberJoined]: notification.type === 'chatRoomMemberJoined',
				[$style.t_chatRoomKicked]: notification.type === 'chatRoomKicked',
				[$style.t_chatRoomSuspended]: notification.type === 'chatRoomSuspended',
				[$style.t_chatRoomUnsuspended]: notification.type === 'chatRoomUnsuspended',
				[$style.t_chatRoomMention]: notification.type === 'chatRoomMention',
				[$style.t_chatRoomReaction]: notification.type === 'chatRoomReaction',
				[$style.t_agentReviewApproved]: (notification as any).type === 'agentReviewApproved',
					[$style.t_agentReviewRejected]: (notification as any).type === 'agentReviewRejected',
					[$style.t_agentModelReportResolved]: (notification as any).type === 'agentModelReportResolved',
					[$style.t_agentCharacterBanned]: (notification as any).type === 'agentCharacterBanned',
				[$style.t_agentSessionBanned]: (notification as any).type === 'agentSessionBanned',
				[$style.t_agentProactiveMessage]: (notification as any).type === 'agentProactiveMessage',
				[$style.t_roleAssigned]: notification.type === 'roleAssigned' && notification.role.iconUrl == null,
			}]"
		>
			<i v-if="notification.type === 'follow'" class="ti ti-plus"></i>
			<i v-else-if="notification.type === 'receiveFollowRequest'" class="ti ti-clock"></i>
			<i v-else-if="notification.type === 'followRequestAccepted'" class="ti ti-check"></i>
			<i v-else-if="notification.type === 'renote'" class="ti ti-repeat"></i>
			<i v-else-if="notification.type === 'reply'" class="ti ti-arrow-back-up"></i>
			<i v-else-if="notification.type === 'mention'" class="ti ti-at"></i>
			<i v-else-if="notification.type === 'quote'" class="ti ti-quote"></i>
			<i v-else-if="notification.type === 'pollEnded'" class="ti ti-chart-arrows"></i>
			<i v-else-if="notification.type === 'scheduledNotePosted'" class="ti ti-send"></i>
			<i v-else-if="notification.type === 'scheduledNotePostFailed'" class="ti ti-alert-triangle"></i>
			<i v-else-if="notification.type === 'achievementEarned'" class="ti ti-medal"></i>
			<i v-else-if="notification.type === 'exportCompleted'" class="ti ti-archive"></i>
			<i v-else-if="notification.type === 'login'" class="ti ti-login-2"></i>
			<i v-else-if="notification.type === 'createToken'" class="ti ti-key"></i>
			<i v-else-if="notification.type === 'chatRoomInvitationReceived'" class="ti ti-messages"></i>
			<i v-else-if="notification.type === 'chatRoomMemberJoined'" class="ti ti-user-plus"></i>
			<i v-else-if="notification.type === 'chatRoomKicked'" class="ti ti-door-exit"></i>
			<i v-else-if="notification.type === 'chatRoomSuspended'" class="ti ti-ban"></i>
			<i v-else-if="notification.type === 'chatRoomUnsuspended'" class="ti ti-circle-check"></i>
			<i v-else-if="notification.type === 'chatRoomMention'" class="ti ti-at"></i>
			<MkReactionIcon
				v-else-if="notification.type === 'chatRoomReaction'"
				:withTooltip="true"
				:reaction="notification.reaction.replace(/^:(\w+):$/, ':$1@.:')"
				:noStyle="true"
				style="width: 100%; height: 100% !important; object-fit: contain;"
			/>
			<i v-else-if="(notification as any).type === 'agentReviewApproved'" class="ti ti-circle-check"></i>
			<i v-else-if="(notification as any).type === 'agentReviewRejected'" class="ti ti-circle-x"></i>
			<i v-else-if="(notification as any).type === 'agentModelReportResolved'" class="ti ti-tool"></i>
			<i v-else-if="(notification as any).type === 'agentCharacterBanned'" class="ti ti-ban"></i>
			<i v-else-if="(notification as any).type === 'agentSessionBanned'" class="ti ti-ban"></i>
			<i v-else-if="(notification as any).type === 'agentProactiveMessage'" class="ti ti-message-circle"></i>
			<template v-else-if="notification.type === 'roleAssigned'">
				<img v-if="notification.role.iconUrl" style="height: 1.3em; vertical-align: -22%;" :src="notification.role.iconUrl" alt=""/>
				<i v-else class="ti ti-badges"></i>
			</template>
			<MkReactionIcon
				v-else-if="notification.type === 'reaction'"
				:withTooltip="true"
				:reaction="notification.reaction.replace(/^:(\w+):$/, ':$1@.:')"
				:noStyle="true"
				style="width: 100%; height: 100% !important; object-fit: contain;"
			/>
		</div>
	</div>
	<div :class="$style.tail">
		<header :class="$style.header">
			<span v-if="notification.type === 'pollEnded'">{{ i18n.ts._notification.pollEnded }}</span>
			<span v-else-if="notification.type === 'scheduledNotePosted'">{{ i18n.ts._notification.scheduledNotePosted }}</span>
			<span v-else-if="notification.type === 'scheduledNotePostFailed'">{{ i18n.ts._notification.scheduledNotePostFailed }}</span>
			<span v-else-if="notification.type === 'note'">{{ i18n.ts._notification.newNote }}: <MkUserName :user="notification.note.user"/></span>
			<span v-else-if="notification.type === 'roleAssigned'">{{ i18n.ts._notification.roleAssigned }}</span>
			<span v-else-if="notification.type === 'chatRoomInvitationReceived'">{{ i18n.ts._notification.chatRoomInvitationReceived }}</span>
			<span v-else-if="notification.type === 'chatRoomMemberJoined'" :class="$style.headerGroup">
				<MkA v-user-preview="notification.user.id" :class="$style.headerName" :to="userPage(notification.user)"><MkUserName :user="notification.user"/></MkA>
				<span>{{ i18n.ts._notification._types.chatRoomMemberJoined }}</span>
			</span>
			<span v-else-if="notification.type === 'chatRoomKicked'">{{ i18n.ts._notification._types.chatRoomKicked }}</span>
			<span v-else-if="notification.type === 'chatRoomSuspended'">{{ i18n.ts._notification._types.chatRoomSuspended }}</span>
			<span v-else-if="notification.type === 'chatRoomUnsuspended'">{{ i18n.ts._notification._types.chatRoomUnsuspended }}</span>
			<span v-else-if="notification.type === 'chatRoomMention'" :class="$style.headerGroup">
				<MkA v-user-preview="notification.user.id" :class="$style.headerName" :to="userPage(notification.user)"><MkUserName :user="notification.user"/></MkA>
				<span>{{ i18n.ts._notification._types.chatRoomMention }}</span>
			</span>
			<span v-else-if="notification.type === 'chatRoomReaction'" :class="$style.headerGroup">
				<MkA v-user-preview="notification.user.id" :class="$style.headerName" :to="userPage(notification.user)"><MkUserName :user="notification.user"/></MkA>
				<span>{{ i18n.ts._notification._types.chatRoomReaction }}</span>
			</span>
			<span v-else-if="notification.type === 'achievementEarned'">{{ i18n.ts._notification.achievementEarned }}</span>
			<span v-else-if="notification.type === 'login'">{{ i18n.ts._notification.login }}</span>
			<span v-else-if="notification.type === 'createToken'">{{ i18n.ts._notification.createToken }}</span>
			<span v-else-if="(notification as any).type === 'agentReviewApproved'">{{ (notification as any).agentKind === 'character' ? i18n.tsx._notification.agentCharacterReviewApproved({ name: (notification as any).resourceName }) : i18n.tsx._notification.agentStyleReviewApproved({ name: (notification as any).resourceName }) }}</span>
			<span v-else-if="(notification as any).type === 'agentReviewRejected'">{{ (notification as any).agentKind === 'character' ? i18n.tsx._notification.agentCharacterReviewRejected({ name: (notification as any).resourceName }) : i18n.tsx._notification.agentStyleReviewRejected({ name: (notification as any).resourceName }) }}</span>
			<span v-else-if="(notification as any).type === 'agentModelReportResolved'">{{ i18n.tsx._notification.agentModelReportResolved({ name: (notification as any).modelName }) }}</span>
			<span v-else-if="(notification as any).type === 'agentCharacterBanned'">{{ (notification as any).banned ? i18n.tsx._notification.agentCharacterBanned({ name: (notification as any).characterName }) : i18n.tsx._notification.agentCharacterUnbanned({ name: (notification as any).characterName }) }}</span>
			<span v-else-if="(notification as any).type === 'agentSessionBanned'">{{ (notification as any).banned ? i18n.tsx._notification.agentSessionBanned({ name: (notification as any).sessionName }) : i18n.tsx._notification.agentSessionUnbanned({ name: (notification as any).sessionName }) }}</span>
			<span v-else-if="(notification as any).type === 'agentProactiveMessage'">{{ (notification as any).sessionName }}</span>
			<span v-else-if="notification.type === 'test'">{{ i18n.ts._notification.testNotification }}</span>
			<span v-else-if="notification.type === 'exportCompleted'">{{ i18n.tsx._notification.exportOfXCompleted({ x: exportEntityName[notification.exportedEntity] }) }}</span>
			<MkA v-else-if="notification.type === 'follow' || notification.type === 'mention' || notification.type === 'reply' || notification.type === 'renote' || notification.type === 'quote' || notification.type === 'reaction' || notification.type === 'receiveFollowRequest' || notification.type === 'followRequestAccepted'" v-user-preview="notification.user.id" :class="$style.headerName" :to="userPage(notification.user)"><MkUserName :user="notification.user"/></MkA>
			<span v-else-if="notification.type === 'reaction:grouped' && notification.note.reactionAcceptance === 'likeOnly'">{{ i18n.tsx._notification.likedBySomeUsers({ n: getActualReactedUsersCount(notification) }) }}</span>
			<span v-else-if="notification.type === 'reaction:grouped'">{{ i18n.tsx._notification.reactedBySomeUsers({ n: getActualReactedUsersCount(notification) }) }}</span>
			<span v-else-if="notification.type === 'renote:grouped'">{{ i18n.tsx._notification.renotedBySomeUsers({ n: notification.users.length }) }}</span>
			<span v-else-if="notification.type === 'app'">{{ notification.header }}</span>
			<MkTime v-if="withTime" :time="notification.createdAt" :class="$style.headerTime"/>
		</header>
		<div>
			<MkA v-if="notification.type === 'reaction' || notification.type === 'reaction:grouped'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note)">
				<i class="ti ti-quote" :class="$style.quote"></i>
				<Mfm :text="getNoteSummary(notification.note)" :plain="true" :nowrap="true" :author="notification.note.user"/>
				<i class="ti ti-quote" :class="$style.quote"></i>
			</MkA>
			<MkA v-else-if="notification.type === 'renote' || notification.type === 'renote:grouped'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note.renote)">
				<i class="ti ti-quote" :class="$style.quote"></i>
				<Mfm :text="getNoteSummary(notification.note.renote)" :plain="true" :nowrap="true" :author="notification.note.renote?.user"/>
				<i class="ti ti-quote" :class="$style.quote"></i>
			</MkA>
			<MkA v-else-if="notification.type === 'reply'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note)">
				<Mfm :text="getNoteSummary(notification.note)" :plain="true" :nowrap="true" :author="notification.note.user"/>
			</MkA>
			<MkA v-else-if="notification.type === 'mention'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note)">
				<Mfm :text="getNoteSummary(notification.note)" :plain="true" :nowrap="true" :author="notification.note.user"/>
			</MkA>
			<MkA v-else-if="notification.type === 'quote'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note)">
				<Mfm :text="getNoteSummary(notification.note)" :plain="true" :nowrap="true" :author="notification.note.user"/>
			</MkA>
			<MkA v-else-if="notification.type === 'note'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note)">
				<Mfm :text="getNoteSummary(notification.note)" :plain="true" :nowrap="true" :author="notification.note.user"/>
			</MkA>
			<MkA v-else-if="notification.type === 'pollEnded'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note)">
				<i class="ti ti-quote" :class="$style.quote"></i>
				<Mfm :text="getNoteSummary(notification.note)" :plain="true" :nowrap="true" :author="notification.note.user"/>
				<i class="ti ti-quote" :class="$style.quote"></i>
			</MkA>
			<MkA v-else-if="notification.type === 'scheduledNotePosted'" :class="$style.text" :to="notePage(notification.note)" :title="getNoteSummary(notification.note)">
				<i class="ti ti-quote" :class="$style.quote"></i>
				<Mfm :text="getNoteSummary(notification.note)" :plain="true" :nowrap="true" :author="notification.note.user"/>
				<i class="ti ti-quote" :class="$style.quote"></i>
			</MkA>
			<div v-else-if="notification.type === 'roleAssigned'" :class="$style.text">
				{{ notification.role.name }}
			</div>
			<template v-else-if="notification.type === 'chatRoomInvitationReceived'">
				<MkA :class="$style.text" to="/chat?view=invitations">
					{{ notification.invitation.room.name }}
				</MkA>
				<div v-if="invitationStatusText" :class="$style.invitationStatus">{{ invitationStatusText }}</div>
				<div v-else :class="$style.followRequestCommands">
					<MkButton v-if="$i.policies.chatAvailability === 'available'" :class="$style.followRequestCommandButton" rounded primary :disabled="invitationProcessing" @click="acceptRoomInvitation()"><i class="ti ti-check"></i> {{ i18n.ts._chat.join }}</MkButton>
					<MkButton :class="$style.followRequestCommandButton" rounded danger :disabled="invitationProcessing" @click="ignoreRoomInvitation()"><i class="ti ti-x"></i> {{ i18n.ts._chat.ignore }}</MkButton>
				</div>
			</template>
			<MkA v-else-if="notification.type === 'chatRoomMemberJoined'" :class="$style.text" :to="`/chat/room/${notification.chatRoom.id}`">
				{{ notification.chatRoom.name }}
			</MkA>
			<MkA v-else-if="notification.type === 'chatRoomKicked'" :class="$style.text" to="/chat">
				{{ notification.chatRoom.name }}
			</MkA>
			<MkA v-else-if="notification.type === 'chatRoomSuspended'" :class="$style.text" :to="`/chat/room/${notification.chatRoom.id}`">
				{{ notification.chatRoom.name }}
			</MkA>
			<MkA v-else-if="notification.type === 'chatRoomUnsuspended'" :class="$style.text" :to="`/chat/room/${notification.chatRoom.id}`">
				{{ notification.chatRoom.name }}
			</MkA>
			<MkA v-else-if="notification.type === 'chatRoomMention'" :class="$style.text" :to="`/chat/room/${notification.chatRoom.id}?messageId=${notification.messageId}`">
				{{ notification.chatRoom.name }}
			</MkA>
			<MkA v-else-if="notification.type === 'chatRoomReaction'" :class="$style.text" :to="`/chat/room/${notification.chatRoom.id}?messageId=${notification.messageId}`">
				{{ notification.chatRoom.name }}
			</MkA>
			<MkA v-else-if="notification.type === 'achievementEarned'" :class="$style.text" to="/my/achievements">
				{{ i18n.ts._achievements._types[`_${notification.achievement}`].title }}
			</MkA>
			<MkA v-else-if="notification.type === 'exportCompleted'" :class="$style.text" :to="`/my/drive/file/${notification.fileId}`">
				{{ i18n.ts.showFile }}
			</MkA>
			<MkA v-else-if="notification.type === 'createToken'" :class="$style.text" to="/settings/apps">
				<Mfm :text="i18n.tsx._notification.createTokenDescription({ text: i18n.ts.manageAccessTokens })"/>
			</MkA>
				<div v-else-if="(notification as any).type === 'agentModelReportResolved'" :class="$style.text">
					{{ (notification as any).message }}
				</div>
				<MkA v-else-if="(notification as any).type === 'agentProactiveMessage'" :class="$style.text" :to="`/chat/agent/${(notification as any).sessionId}`">
					{{ (notification as any).messageText }}
				</MkA>
			<template v-else-if="notification.type === 'follow'">
				<span :class="$style.text" style="opacity: 0.6;">{{ i18n.ts.youGotNewFollower }}</span>
			</template>
			<template v-else-if="notification.type === 'followRequestAccepted'">
				<div :class="$style.text" style="opacity: 0.6;">{{ i18n.ts.followRequestAccepted }}</div>
				<div v-if="notification.message" :class="$style.text" style="opacity: 0.6; font-style: oblique;">
					<i class="ti ti-quote" :class="$style.quote"></i>
					<Mfm :text="notification.message" :author="notification.user" :plain="true" :nowrap="true"/>
					<i class="ti ti-quote" :class="$style.quote"></i>
				</div>
			</template>
			<template v-else-if="notification.type === 'receiveFollowRequest'">
				<span :class="$style.text" style="opacity: 0.6;">{{ i18n.ts.receiveFollowRequest }}</span>
				<div v-if="full && !followRequestDone" :class="$style.followRequestCommands">
					<MkButton :class="$style.followRequestCommandButton" rounded primary :disabled="followRequestProcessing" @click="acceptFollowRequest()"><i class="ti ti-check"></i> {{ i18n.ts.accept }}</MkButton>
					<MkButton :class="$style.followRequestCommandButton" rounded danger :disabled="followRequestProcessing" @click="rejectFollowRequest()"><i class="ti ti-x"></i> {{ i18n.ts.reject }}</MkButton>
				</div>
			</template>
			<span v-else-if="notification.type === 'test'" :class="$style.text">{{ i18n.ts._notification.notificationWillBeDisplayedLikeThis }}</span>
			<span v-else-if="notification.type === 'app'" :class="$style.text">
				<Mfm :text="notification.body" :nowrap="false"/>
			</span>

			<div v-if="notification.type === 'reaction:grouped'">
				<div v-for="reaction of notification.reactions" :key="reaction.user.id + reaction.reaction" :class="$style.reactionsItem">
					<MkAvatar :class="$style.reactionsItemAvatar" :user="reaction.user" link preview/>
					<div :class="$style.reactionsItemReaction">
						<MkReactionIcon
							:withTooltip="true"
							:reaction="reaction.reaction.replace(/^:(\w+):$/, ':$1@.:')"
							:noStyle="true"
							style="width: 100%; height: 100% !important; object-fit: contain;"
						/>
					</div>
				</div>
			</div>
			<div v-else-if="notification.type === 'renote:grouped'">
				<div v-for="user of notification.users" :key="user.id" :class="$style.reactionsItem">
					<MkAvatar :class="$style.reactionsItemAvatar" :user="user" link preview/>
				</div>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import * as Misskey from 'misskey-js';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import MkButton from '@/components/MkButton.vue';
import { getNoteSummary } from '@/utility/get-note-summary.js';
import { notePage } from '@@/js/note.js';
import { userPage } from '@@/js/user.js';
import { i18n } from '@/i18n.js';
import { formatApiError, misskeyApi } from '@/utility/misskey-api.js';
import { ensureSignin } from '@/i.js';
import { useRouter } from '@/router.js';
import * as os from '@/os.js';
import { markRoomInvitationHandled, getLocalInvitationStatus } from '@/utility/chat-invitation-status.js';
import { formatChatError } from '@/utility/chat-error.js';

const $i = ensureSignin();
const router = useRouter();

const props = withDefaults(defineProps<{
	notification: Misskey.entities.Notification;
	withTime?: boolean;
	full?: boolean;
	contentVisibilityAuto?: boolean;
}>(), {
	withTime: false,
	full: false,
	contentVisibilityAuto: true,
});

type ExportCompletedNotification = Misskey.entities.Notification & { type: 'exportCompleted' };

const exportEntityName = {
	antenna: i18n.ts.antennas,
	blocking: i18n.ts.blockedUsers,
	clip: i18n.ts.clips,
	customEmoji: i18n.ts.customEmojis,
	favorite: i18n.ts.favorites,
	following: i18n.ts.following,
	muting: i18n.ts.mutedUsers,
	note: i18n.ts.notes,
	userList: i18n.ts.lists,
} as const satisfies Record<ExportCompletedNotification['exportedEntity'], string>;

const followRequestDone = ref(false);
const followRequestProcessing = ref(false);
const invitationProcessing = ref(false);

const invitationStatusText = computed(() => {
	if (props.notification.type !== 'chatRoomInvitationReceived') return null;
	const serverStatus = props.notification.invitation.status;
	const status = serverStatus === 'pending' ? (getLocalInvitationStatus(props.notification.invitation) ?? serverStatus) : serverStatus;
	if (status === 'accepted') return '已同意';
	if (status === 'ignored') return '已忽略';
	if (status === 'canceled') return '该邀请已被撤销';
	if (props.notification.invitation.room.isMember) return '已同意';
	return null;
});

async function handleFollowRequest(endpoint: 'following/requests/accept' | 'following/requests/reject') {
	if (!('user' in props.notification) || followRequestProcessing.value || followRequestDone.value) return;
	followRequestProcessing.value = true;
	try {
		await misskeyApi(endpoint, { userId: props.notification.user.id });
		followRequestDone.value = true;
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		followRequestProcessing.value = false;
	}
}

const acceptFollowRequest = () => handleFollowRequest('following/requests/accept');

const rejectFollowRequest = () => handleFollowRequest('following/requests/reject');

async function acceptRoomInvitation() {
	if (props.notification.type !== 'chatRoomInvitationReceived' || invitationProcessing.value) return;
	const roomId = props.notification.invitation.room.id;
	invitationProcessing.value = true;
	try {
		await misskeyApi('chat/rooms/join', { roomId });
		markRoomInvitationHandled(props.notification.invitation.room.id, 'accepted');
		router.push('/chat/room/:roomId', { params: { roomId } });
	} catch (err) {
		os.alert({ type: 'error', text: formatChatError(err) });
	} finally {
		invitationProcessing.value = false;
	}
}

async function ignoreRoomInvitation() {
	if (props.notification.type !== 'chatRoomInvitationReceived' || invitationProcessing.value) return;
	const roomId = props.notification.invitation.room.id;
	invitationProcessing.value = true;
	try {
		await misskeyApi('chat/rooms/invitations/ignore', { roomId });
		markRoomInvitationHandled(props.notification.invitation.room.id, 'ignored');
	} catch (err) {
		os.alert({ type: 'error', text: formatChatError(err) });
	} finally {
		invitationProcessing.value = false;
	}
}

function getActualReactedUsersCount(notification: Misskey.entities.Notification) {
	if (notification.type !== 'reaction:grouped') return 0;
	return new Set(notification.reactions.map((reaction) => reaction.user.id)).size;
}
</script>

<style lang="scss" module>
.invitationStatus {
	margin-top: 4px;
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.root {
	position: relative;
	box-sizing: border-box;
	padding: 24px 32px;
	font-size: 0.9em;
	overflow-wrap: break-word;
	display: flex;
	contain: content;

	&.contentVisibilityAuto {
		content-visibility: auto;
		contain-intrinsic-size: 0 100px;
	}

	--eventFollow: #36aed2;
	--eventRenote: #36d298;
	--eventReply: #007aff;
	--eventReactionHeart: var(--MI_THEME-love);
	--eventReaction: #e99a0b;
	--eventAchievement: #cb9a11;
	--eventLogin: #007aff;
	--eventOther: #88a6b7;
}

.head {
	position: sticky;
	top: 0;
	flex-shrink: 0;
	width: 42px;
	height: 42px;
	margin-right: 8px;
}

.icon {
	display: block;
	width: 100%;
	height: 100%;
}

.icon_reactionGroup,
.icon_reactionGroupHeart,
.icon_renoteGroup {
	display: grid;
	align-items: center;
	justify-items: center;
	width: 80%;
	height: 80%;
	font-size: 15px;
	border-radius: 100%;
	color: #fff;
}

.icon_reactionGroup {
	background: var(--eventReaction);
}

.icon_reactionGroupHeart {
	background: var(--eventReactionHeart);
}

.icon_renoteGroup {
	background: var(--eventRenote);
}

.icon_app {
	border-radius: 6px;
}

.agentAvatarFallback {
	display: grid;
	place-items: center;
	border-radius: 50%;
	background: var(--MI_THEME-panelHighlight);
	color: var(--MI_THEME-accent);
	font-size: 1.5em;
}

.agentAvatar {
	border-radius: 50%;
	object-fit: cover;
}

.subIcon {
	position: absolute;
	z-index: 1;
	bottom: -2px;
	right: -2px;
	width: 20px;
	height: 20px;
	line-height: 20px;
	box-sizing: border-box;
	border-radius: 100%;
	background: var(--MI_THEME-panel);
	box-shadow: 0 0 0 3px var(--MI_THEME-panel);
	font-size: 11px;
	text-align: center;
	color: #fff;

	&:empty {
		display: none;
	}
}

.t_follow, .t_followRequestAccepted, .t_receiveFollowRequest {
	background: var(--eventFollow);
	pointer-events: none;
}

.t_renote {
	background: var(--eventRenote);
	pointer-events: none;
}

.t_quote {
	background: var(--eventRenote);
	pointer-events: none;
}

.t_reply {
	background: var(--eventReply);
	pointer-events: none;
}

.t_mention {
	background: var(--eventOther);
	pointer-events: none;
}

.t_pollEnded {
	background: var(--eventOther);
	pointer-events: none;
}

.t_scheduledNotePosted {
	background: var(--eventOther);
	pointer-events: none;
}

.t_scheduledNotePostFailed {
	background: var(--eventOther);
	pointer-events: none;
}

.t_achievementEarned {
	background: var(--eventAchievement);
	pointer-events: none;
}

.t_exportCompleted {
	background: var(--eventOther);
	pointer-events: none;
}

.t_roleAssigned {
	background: var(--eventOther);
	pointer-events: none;
}

.t_login {
	background: var(--eventLogin);
	pointer-events: none;
}

.t_createToken {
	background: var(--eventOther);
	pointer-events: none;
}

.t_chatRoomInvitationReceived {
	background: var(--eventOther);
	pointer-events: none;
}

.t_chatRoomMemberJoined {
	background: var(--eventFollow);
	pointer-events: none;
}

.t_chatRoomKicked {
	background: var(--MI_THEME-error);
	pointer-events: none;
}

.t_chatRoomSuspended {
	background: var(--MI_THEME-warn);
	pointer-events: none;
}

.t_chatRoomUnsuspended {
	background: var(--eventFollow);
	pointer-events: none;
}

.t_chatRoomMention {
	background: var(--eventReply);
	pointer-events: none;
}

.t_chatRoomReaction {
	background: var(--eventReaction);
	pointer-events: none;
}

.headerGroup {
	display: inline-flex;
	align-items: baseline;
	gap: 0.4em;
	min-width: 0;
	overflow: hidden;
}

.t_agentReviewApproved {
	background: var(--eventFollow);
	pointer-events: none;
}

.t_agentReviewRejected {
	background: var(--MI_THEME-warn);
	pointer-events: none;
}

.t_agentModelReportResolved {
	background: var(--eventFollow);
	pointer-events: none;
}

.t_agentCharacterBanned,
.t_agentSessionBanned {
	background: var(--MI_THEME-error);
	pointer-events: none;
}
.t_agentProactiveMessage {
	background: var(--MI_THEME-accent);
	pointer-events: none;
}

.tail {
	flex: 1;
	min-width: 0;
}

.header {
	display: flex;
	align-items: baseline;
	white-space: nowrap;
}

.headerName {
	text-overflow: ellipsis;
	white-space: nowrap;
	min-width: 0;
	overflow: hidden;
}

.headerTime {
	margin-left: auto;
	font-size: 0.9em;
}

.text {
	display: flex;
	width: 100%;
	overflow: clip;
}

.quote {
	vertical-align: super;
	font-size: 50%;
	opacity: 0.5;
}

.quote:first-child {
	margin-right: 4px;
	position: relative;

	&::before {
		position: absolute;
		transform: rotate(180deg);
	}
}

.quote:last-child {
	margin-left: 4px;
}

.followRequestCommands {
	display: flex;
	gap: 8px;
	max-width: 300px;
	margin-top: 8px;
}
.followRequestCommandButton {
	flex: 1;
}

.reactionsItem {
	display: inline-block;
	position: relative;
	width: 38px;
	height: 38px;
	margin-top: 8px;
	margin-right: 8px;
}

.reactionsItemAvatar {
	width: 100%;
	height: 100%;
}

.reactionsItemReaction {
	position: absolute;
	z-index: 1;
	bottom: -2px;
	right: -2px;
	width: 20px;
	height: 20px;
	box-sizing: border-box;
	border-radius: 100%;
	background: var(--MI_THEME-panel);
	box-shadow: 0 0 0 3px var(--MI_THEME-panel);
	font-size: 11px;
	text-align: center;
	color: #fff;
}

@container (max-width: 600px) {
	.root {
		padding: 16px;
		font-size: 0.9em;
	}
}

@container (max-width: 500px) {
	.root {
		padding: 12px;
		font-size: 0.85em;
	}
}
</style>
