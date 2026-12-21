<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkTooltip
	ref="tooltip"
	:showing="showing"
	:anchorElement="anchorElement"
	:maxWidth="250"
	:interactive="true"
	@closed="emit('closed')"
	@pointerenter="emit('pointerenter')"
	@pointerleave="emit('pointerleave')"
	@requestClose="emit('requestClose')"
>
	<div :class="$style.root">
		<MkA v-for="u in users" :key="u.id" :to="userPage(u)" :class="$style.user">
			<MkAvatar :class="$style.avatar" :user="u"/>
			<MkUserName :user="u" :nowrap="true"/>
		</MkA>
		<div v-if="users.length < count" :class="$style.more">+{{ count - users.length }}</div>
	</div>
</MkTooltip>
</template>

<script lang="ts" setup>
import * as Misskey from 'misskey-js';
import { userPage } from '@@/js/user.js';
import MkTooltip from './MkTooltip.vue';

defineProps<{
	showing: boolean;
	users: Misskey.entities.UserLite[];
	count: number;
	anchorElement: HTMLElement;
}>();

const emit = defineEmits<{
	(ev: 'closed'): void;
	(ev: 'pointerenter'): void;
	(ev: 'pointerleave'): void;
	(ev: 'requestClose'): void;
}>();
</script>

<style lang="scss" module>
.root {
	font-size: 0.9em;
	text-align: left;
}

.user {
	display: block;
	line-height: 24px;
	padding: 0 4px;
	border-radius: 4px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	color: inherit;

	&:not(:last-child) {
		margin-bottom: 3px;
	}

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
	padding: 0 4px;
}
</style>
