<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<button
	ref="buttonEl"
	type="button"
	class="_button"
	:class="[$style.root, group.meReacted ? $style.mine : null]"
	:aria-label="label"
	:aria-pressed="group.meReacted"
	:aria-disabled="!canToggle"
	@click="emit('toggle')"
	@contextmenu.prevent.stop="onContextmenu"
>
	<span v-if="group.users.length > 0" :class="$style.avatars">
		<MkAvatar
			v-for="reactor in group.users.slice(0, 3)"
			:key="reactor.id"
			:user="reactor"
			:link="false"
			:preview="false"
			:class="$style.avatar"
		/>
	</span>
	<MkReactionIcon
		:withTooltip="false"
		:reaction="iconReaction"
		:noStyle="true"
		:class="$style.icon"
	/>
	<span v-if="group.count > 1" :class="$style.count">{{ group.count }}</span>
</button>
</template>

<script lang="ts" setup>
import { computed, useTemplateRef } from 'vue';
import type { GroupedReaction } from './XMessage.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import XDetails from '@/components/MkReactionsViewer.details.vue';
import * as os from '@/os.js';
import { useTooltip } from '@/composables/use-tooltip.js';
import { isTouchContextmenu, suppressClickAfterLongPress } from '@/utility/touch.js';
import { REACTION_USERS_PREVIEW, reactionUsersMenuItems } from '@/utility/reaction-users-menu.js';

const props = defineProps<{
	group: GroupedReaction;
	/** Not a real `disabled`: disabled buttons receive no pointer events, which would also kill the "who reacted" tooltip and its long-press substitute. */
	canToggle: boolean;
}>();

const emit = defineEmits<{
	(ev: 'toggle'): void;
}>();

const buttonEl = useTemplateRef('buttonEl');

// local custom emoji are stored as `:name:` on chat messages
const iconReaction = computed(() => props.group.reaction.replace(/^:(\w+):$/, ':$1@.:'));

const label = computed(() => {
	const shown = props.group.users.slice(0, REACTION_USERS_PREVIEW);
	const names = shown.map(u => u.name || u.username).join(', ');
	if (!names) return props.group.reaction;
	const rest = props.group.users.length - shown.length;
	return `${props.group.reaction} — ${names}${rest > 0 ? ` +${rest}` : ''}`;
});

// Long-press (touch) / right click: list who reacted, the substitute of the hover tooltip.
function onContextmenu(ev: MouseEvent) {
	if (props.group.users.length === 0) return;
	if (isTouchContextmenu(ev)) suppressClickAfterLongPress();
	os.popupMenu(reactionUsersMenuItems(props.group.reaction, props.group.users, props.group.count, { users: props.group.users, reaction: props.group.reaction }), buttonEl.value);
}

useTooltip(buttonEl, (showing, events) => {
	if (buttonEl.value == null || props.group.users.length === 0) return;
	const { dispose } = os.popup(XDetails, {
		showing,
		reaction: iconReaction.value,
		users: props.group.users.slice(0, REACTION_USERS_PREVIEW),
		count: props.group.count,
		anchorElement: buttonEl.value,
		source: { users: props.group.users, reaction: props.group.reaction },
	}, {
		...events,
		closed: () => dispose(),
	});
}, 100, { longPress: false, interactive: true });
</script>

<style lang="scss" module>
.root {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 999px;
	padding: 4px 10px;
	background: var(--MI_THEME-panel);
	transition: border-color 0.15s ease, background-color 0.15s ease;

	&:hover:not([aria-disabled="true"]) {
		border-color: var(--MI_THEME-accent);
	}

	&[aria-disabled="true"] {
		cursor: default;
	}

	&.mine {
		border-color: var(--MI_THEME-accent);
		background: color-mix(in srgb, var(--MI_THEME-accent) 10%, var(--MI_THEME-panel));
	}
}

.avatars {
	display: inline-flex;
	align-items: center;
}

.avatar {
	width: 20px;
	height: 20px;

	&:not(:first-child) {
		margin-left: -6px;
	}
}

.icon {
	width: 20px;
	height: 20px;
}

.count {
	font-size: 0.85em;
	font-weight: 600;
	color: var(--MI_THEME-fg);
}
</style>
