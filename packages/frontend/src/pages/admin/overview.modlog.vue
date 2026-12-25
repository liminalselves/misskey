<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="loading && logs.length === 0"/>
		<MkError v-else-if="error && logs.length === 0" @retry="refresh"/>
		<div v-else-if="!isAdmin" :class="$style.empty">
			<i class="ti ti-lock"></i>
			<span>管理日志仅管理员可见</span>
		</div>
		<div v-else-if="logs.length === 0" :class="$style.empty">
			<i class="ti ti-history"></i>
			<span>暂无管理日志</span>
		</div>
		<div v-else :class="$style.list">
			<div v-for="log in logs" :key="log.id" :class="$style.row">
				<MkA :to="`/admin/user/${log.userId}`" :class="$style.avatarLink">
					<MkAvatar :user="log.user" :class="$style.avatar"/>
				</MkA>
				<div :class="$style.body">
					<div :class="$style.titleLine">
						<span
							:class="[
								$style.typeBadge,
								logTone(log.type) === 'danger' ? $style.toneDanger : logTone(log.type) === 'warn' ? $style.toneWarn : logTone(log.type) === 'ok' ? $style.toneOk : $style.toneNeutral,
							]"
						>{{ getTypeLabel(log) }}</span>
						<span v-if="getSummary(log)" :class="$style.summary">{{ getSummary(log) }}</span>
					</div>
					<div :class="$style.meta">
						<span>@{{ log.user.username }}</span>
						<span>·</span>
						<MkTime :time="log.createdAt"/>
					</div>
				</div>
			</div>
			<MkA to="/admin/modlog" :class="$style.moreLink" class="_link">
				查看全部管理日志 <i class="ti ti-arrow-right"></i>
			</MkA>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import * as Misskey from 'misskey-js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';

const isAdmin = computed(() => $i?.isAdmin === true);
const logs = ref<Misskey.entities.ModerationLog[]>([]);
const loading = ref(false);
const error = ref(false);
let reqSeq = 0;

const dangerTypes = new Set([
	'suspend',
	'deleteRole',
	'deleteGlobalAnnouncement',
	'deleteUserAnnouncement',
	'deleteCustomEmoji',
	'deleteNote',
	'deleteDriveFile',
	'deleteAd',
	'deleteAvatarDecoration',
	'deleteSystemWebhook',
	'deleteAbuseReportNotificationRecipient',
	'deleteAccount',
	'deletePage',
	'deleteFlash',
	'deleteGalleryPost',
	'deleteChatRoom',
	'setAgentSessionModerationBan',
	'setAgentCharacterModerationBan',
]);

const warnTypes = new Set([
	'markSensitiveDriveFile',
	'resetPassword',
	'unsetMfa',
	'suspendRemoteInstance',
]);

const okTypes = new Set([
	'createRole',
	'addCustomEmoji',
	'createGlobalAnnouncement',
	'createUserAnnouncement',
	'createAd',
	'createInvitation',
	'createAvatarDecoration',
	'createSystemWebhook',
	'createAbuseReportNotificationRecipient',
	'unsuspend',
	'unsuspendRemoteInstance',
]);

function logTone(type: string): 'danger' | 'warn' | 'ok' | 'neutral' {
	if (dangerTypes.has(type)) return 'danger';
	if (warnTypes.has(type)) return 'warn';
	if (okTypes.has(type)) return 'ok';
	return 'neutral';
}

function getTypeLabel(log: Misskey.entities.ModerationLog): string {
	if (log.type === 'unsuspend' && (log.info as Record<string, unknown>)?.scheduleExpired === true) {
		return String(i18n.ts.userSuspendAutoRelease);
	}
	return (i18n.ts._moderationLogTypes as Record<string, string | undefined>)[log.type] ?? log.type;
}

function getSummary(log: Misskey.entities.ModerationLog): string {
	const info = (log.info ?? {}) as Record<string, any>;
	if (typeof info.userUsername === 'string') {
		return `@${info.userUsername}${info.userHost ? '@' + info.userHost : ''}`;
	}
	if (typeof info.noteUserUsername === 'string') {
		return `@${info.noteUserUsername}${info.noteUserHost ? '@' + info.noteUserHost : ''}`;
	}
	if (typeof info.fileUserUsername === 'string') {
		return `@${info.fileUserUsername}${info.fileUserHost ? '@' + info.fileUserHost : ''}`;
	}
	if (typeof info.host === 'string') return info.host;
	if (typeof info.sessionName === 'string') return info.sessionName;
	if (typeof info.characterName === 'string') return info.characterName;
	if (typeof info.modelName === 'string') return info.modelName;
	if (typeof info.name === 'string') return info.name;
	if (info.emoji?.name) return `:${info.emoji.name}:`;
	if (info.role?.name) return info.role.name;
	if (info.announcement?.title) return info.announcement.title;
	return '';
}

async function refresh(): Promise<void> {
	if (!isAdmin.value) return;
	const seq = ++reqSeq;
	loading.value = true;
	error.value = false;
	try {
		const res = await misskeyApi('admin/show-moderation-logs', {
			limit: 8,
		});
		if (seq === reqSeq) {
			logs.value = res as unknown as Misskey.entities.ModerationLog[];
		}
	} catch {
		if (seq === reqSeq) {
			error.value = true;
		}
	} finally {
		if (seq === reqSeq) {
			loading.value = false;
		}
	}
}

defineExpose({ refresh });

onMounted(() => {
	void refresh();
});
</script>

<style lang="scss" module>
.root {
	padding: 12px 14px;
}

.empty {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 20px 12px;
	font-size: 0.9em;
	opacity: 0.65;
}

.list {
	display: flex;
	flex-direction: column;
}

.row {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 0;
	border-bottom: 0.5px solid var(--MI_THEME-divider);

	&:last-of-type {
		border-bottom: none;
	}
}

.avatarLink {
	flex-shrink: 0;
}

.avatar {
	width: 30px;
	height: 30px;
}

.body {
	min-width: 0;
	flex: 1;
}

.titleLine {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	font-size: 0.88em;
}

.typeBadge {
	font-weight: 600;
	white-space: nowrap;
}

.toneDanger {
	color: var(--MI_THEME-error);
}

.toneWarn {
	color: var(--MI_THEME-warn);
}

.toneOk {
	color: var(--MI_THEME-success);
}

.toneNeutral {
	color: var(--MI_THEME-fg);
}

.summary {
	opacity: 0.78;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.meta {
	display: flex;
	align-items: center;
	gap: 5px;
	font-size: 0.76em;
	opacity: 0.58;
	margin-top: 2px;
}

.moreLink {
	display: inline-flex;
	align-items: center;
	justify-content: flex-end;
	gap: 4px;
	margin-top: 8px;
	font-size: 0.84em;
}
</style>
