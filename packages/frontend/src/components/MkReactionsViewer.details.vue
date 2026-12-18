<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkTooltip
	ref="tooltip"
	:showing="showing"
	:anchorElement="anchorElement"
	:maxWidth="340"
	:interactive="true"
	@closed="emit('closed')"
	@pointerenter="emit('pointerenter')"
	@pointerleave="emit('pointerleave')"
	@requestClose="emit('requestClose')"
>
	<div :class="$style.root">
		<div :class="$style.reaction">
			<MkReactionIcon :reaction="reaction" :class="$style.reactionIcon" :noStyle="true"/>
			<div :class="$style.reactionName">{{ getReactionName(reaction) }}</div>
		</div>
		<div :class="$style.users">
			<MkA v-for="u in users" :key="u.id" :to="userPage(u)" :class="$style.user">
				<MkAvatar :class="$style.avatar" :user="u"/>
				<MkUserName :user="u" :nowrap="true"/>
			</MkA>
			<template v-if="hidden > 0">
				<button v-if="source != null" class="_button" :class="[$style.more, $style.moreButton]" @click="showAll">+{{ hidden }}</button>
				<div v-else :class="$style.more">+{{ hidden }}</div>
			</template>
		</div>
	</div>
</MkTooltip>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import * as Misskey from 'misskey-js';
import { getEmojiName } from '@@/js/emojilist.js';
import { userPage } from '@@/js/user.js';
import MkTooltip from './MkTooltip.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import { openReactionUsersDialog } from '@/utility/reaction-users-menu.js';
import type { ReactionUsersSource } from '@/utility/reaction-users-menu.js';

const props = defineProps<{
	showing: boolean;
	reaction: string;
	users: Misskey.entities.UserLite[];
	count: number;
	anchorElement: HTMLElement;
	/** where "+N" lists every reactor from; without it the hidden count is not clickable */
	source?: ReactionUsersSource;
}>();

const emit = defineEmits<{
	(ev: 'closed'): void;
	(ev: 'pointerenter'): void;
	(ev: 'pointerleave'): void;
	(ev: 'requestClose'): void;
}>();

const hidden = computed(() => props.count - props.users.length);

function showAll() {
	if (props.source == null) return;
	openReactionUsersDialog(props.source, props.count);
}

function getReactionName(reaction: string): string {
	const trimLocal = reaction.replace('@.', '');
	if (trimLocal.startsWith(':')) {
		return trimLocal;
	}
	return getEmojiName(reaction);
}
</script>

<style lang="scss" module>
.root {
	display: flex;
}

.reaction {
	max-width: 100px;
	padding-right: 10px;
	text-align: center;
	border-right: solid 0.5px var(--MI_THEME-divider);
}

.reactionIcon {
	display: block;
	width: 60px;
	max-height: 60px;
	font-size: 60px; // unicodeな絵文字についてはwidthが効かないため
	object-fit: contain;
	margin: 0 auto;
}

.reactionName {
	font-size: 1em;
}

.users {
	flex: 1;
	min-width: 0;
	margin: -4px 14px 0 10px;
	font-size: 0.95em;
	text-align: left;
}

.user {
	display: flex;
	line-height: 24px;
	margin-top: 4px;
	padding: 0 4px;
	border-radius: 4px;
	white-space: nowrap;
	overflow: visible;
	text-overflow: ellipsis;
	color: inherit;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
		text-decoration: none;
	}
}

.avatar {
	width: 24px;
	height: 24px;
	margin-right: 3px;
}

.more {
	display: block;
	margin-top: 4px;
	padding: 0 4px;
	line-height: 24px;
	border-radius: 4px;
}

.moreButton {
	color: var(--MI_THEME-accent);

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}
</style>
