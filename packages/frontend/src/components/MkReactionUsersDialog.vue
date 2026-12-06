<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow ref="dialogEl" :width="480" :height="640" :withCloseButton="true" @close="dialogEl?.close()" @closed="emit('closed')" @esc="dialogEl?.close()">
	<template #header>
		<span :class="$style.title">
			<MkReactionIcon v-if="reaction" :class="$style.titleIcon" :reaction="reaction" :noStyle="true"/>
			{{ i18n.ts.reactions }}<span v-if="count != null" :class="$style.titleCount">{{ count }}</span>
		</span>
	</template>
	<div :class="$style.body">
		<!-- cursor-paged: the note has too many reactors to fetch in one request -->
		<MkPagination v-if="noteId != null" :paginator="paginator" :forceDisableInfiniteScroll="false">
			<template #default="{ items }">
				<div :class="$style.list">
					<MkA v-for="item in items" :key="item.id" :to="userPage(item.user)" @click="dialogEl?.close()">
						<MkUserCardMini :user="item.user" :withChart="false"/>
					</MkA>
				</div>
			</template>
		</MkPagination>
		<!-- chat messages carry every reactor already; page through them locally -->
		<template v-else>
			<div :class="$style.list">
				<MkA v-for="user in visibleUsers" :key="user.id" :to="userPage(user)" @click="dialogEl?.close()">
					<MkUserCardMini :user="user as Misskey.entities.User" :withChart="false"/>
				</MkA>
			</div>
			<MkButton v-if="visibleUsers.length < (users?.length ?? 0)" :class="$style.more" primary rounded @click="shown += PAGE">
				{{ i18n.ts.loadMore }}
			</MkButton>
		</template>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, markRaw, ref, useTemplateRef } from 'vue';
import * as Misskey from 'misskey-js';
import { userPage } from '@@/js/user.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkPagination from '@/components/MkPagination.vue';
import MkUserCardMini from '@/components/MkUserCardMini.vue';
import MkReactionIcon from '@/components/MkReactionIcon.vue';
import MkButton from '@/components/MkButton.vue';
import { Paginator } from '@/utility/paginator.js';
import { i18n } from '@/i18n.js';

const PAGE = 30;

const props = defineProps<{
	/** set for a note: reactors are fetched page by page */
	noteId?: string;
	/** set for a chat message: the complete list of reactors */
	users?: Misskey.entities.UserLite[];
	reaction?: string;
	count?: number;
}>();

const emit = defineEmits<{
	(ev: 'closed'): void;
}>();

const dialogEl = useTemplateRef('dialogEl');

const paginator = markRaw(new Paginator('notes/reactions', {
	limit: PAGE,
	params: {
		noteId: props.noteId ?? '',
		type: props.reaction ?? null,
	},
}));

const shown = ref(PAGE);
const visibleUsers = computed(() => (props.users ?? []).slice(0, shown.value));
</script>

<style lang="scss" module>
.title {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

.titleIcon {
	height: 1.4em;
	max-width: 3em;
	object-fit: contain;
}

.titleCount {
	opacity: 0.6;
	font-size: 0.9em;
}

.body {
	padding: 12px;
}

.list {
	display: grid;
	grid-template-columns: 1fr;
	gap: 8px;
}

.more {
	margin: 12px auto 0;
}
</style>
