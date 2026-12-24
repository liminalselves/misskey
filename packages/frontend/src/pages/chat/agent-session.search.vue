<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps">
	<MkInput
		v-model="searchQuery"
		:placeholder="i18n.ts._chat.searchMessages"
		type="search"
		@enter="search()"
	>
		<template #prefix><i class="ti ti-search"></i></template>
	</MkInput>

	<MkButton primary rounded @click="search">{{ i18n.ts.search }}</MkButton>

	<MkFoldableSection v-if="searched">
		<template #header>{{ i18n.ts.searchResult }}</template>

		<div v-if="searchResults.length > 0" class="_gaps_s">
			<div v-for="message in searchResults" :key="message.id" :class="$style.searchResultItem">
				<XAgentMessage
					:sessionId="sessionId"
					:message="message"
					:review="review"
					:messageUser="review ? (messageUser ?? null) : undefined"
					:assistantName="assistantName ?? null"
					:assistantAvatarUrl="assistantAvatarUrl ?? null"
					isSearchResult
					:highlightQuery="activeQuery"
					@navigate="onNavigate"
					@deleted="onSearchResultDeleted"
				/>
			</div>
		</div>
		<MkResult v-else type="notFound"/>
	</MkFoldableSection>
</div>
</template>

<script lang="ts" setup>
import { ref } from 'vue';
import type { UserLite } from 'misskey-js/entities.js';
import XAgentMessage from './agent-session.message.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import MkInput from '@/components/MkInput.vue';
import MkFoldableSection from '@/components/MkFoldableSection.vue';
import * as os from '@/os.js';

const props = defineProps<{
	sessionId: string;
	/** 会话审查模式：检索走 admin 镜像端点 */
	review?: boolean;
	/** 审查模式下用户消息头像展示的会话属主（由父组件透传） */
	messageUser?: UserLite | null;
	assistantName?: string | null;
	assistantAvatarUrl?: string | null;
}>();

const emit = defineEmits<{
	(ev: 'scrollToMessage', messageId: string): void;
	(ev: 'messageDeleted', messageId: string): void;
}>();

const searchQuery = ref('');
const activeQuery = ref('');
const searched = ref(false);
const searchResults = ref<{ id: string; role: string; content: string; createdAt: string }[]>([]);

async function search() {
	const q = searchQuery.value.trim();
	if (q.length === 0) {
		os.alert({ type: 'warning', text: i18n.ts._agents.agentSearchNeedKeyword });
		return;
	}
	try {
		const res = await misskeyApi((props.review
			? 'admin/agents/governance/session-review/search'
			: 'agents/messages/search') as 'agents/messages/search', {
			sessionId: props.sessionId,
			query: q,
			limit: 30,
		});
		activeQuery.value = q;
		searchResults.value = Array.isArray(res) ? res : [];
		searched.value = true;
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

function onNavigate(messageId: string) {
	emit('scrollToMessage', messageId);
}

function onSearchResultDeleted(messageId: string) {
	searchResults.value = searchResults.value.filter(m => m.id !== messageId);
	emit('messageDeleted', messageId);
}
</script>

<style lang="scss" module>
.searchResultItem {
	padding: 12px 14px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 12px;
	transition: border-color 0.15s ease, background-color 0.15s ease;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
		background-color: var(--MI_THEME-panelHighlight);
	}

	:global([data-message-id]):hover {
		background-color: transparent;
	}
}
</style>
