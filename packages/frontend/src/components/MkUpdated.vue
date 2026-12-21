<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" preferType="dialog" :zPriority="'middle'" @click="modal?.close()" @closed="emit('closed')">
	<div :class="$style.root">
		<div :class="$style.header">
			<div :class="$style.title"><MkSparkle>{{ i18n.ts.misskeyUpdated }}</MkSparkle></div>
			<div :class="$style.version">✨{{ version }}🚀</div>
			<div v-if="isBeta" :class="$style.beta">{{ i18n.ts.thankYouForTestingBeta }}</div>
		</div>
		<div v-if="hasChangelog && release != null" :class="$style.changelog" class="_selectable">
			<MkForkChangelogRelease :release="release" compact/>
		</div>
		<div :class="$style.footer">
			<MkButton full @click="whatIsNew">查看本站更新日志</MkButton>
			<MkButton :class="$style.gotIt" primary full @click="modal?.close()">{{ i18n.ts.gotIt }}</MkButton>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { onMounted, useTemplateRef } from 'vue';
import { version } from '@@/js/config.js';
import { forkChangelog } from 'virtual:fork-changelog';
import MkModal from '@/components/MkModal.vue';
import MkButton from '@/components/MkButton.vue';
import MkSparkle from '@/components/MkSparkle.vue';
import MkForkChangelogRelease from '@/components/MkForkChangelogRelease.vue';
import { i18n } from '@/i18n.js';
import { confetti } from '@/utility/confetti.js';
import { mainRouter } from '@/router.js';

const modal = useTemplateRef('modal');

const emit = defineEmits<{
	(ev: 'closed'): void;
}>();

const isBeta = version.includes('-beta') || version.includes('-alpha') || version.includes('-rc');
const release = forkChangelog.find(r => r.version === version) ?? null;
const hasChangelog = release != null && (release.notes.length > 0 || release.groups.length > 0);

function whatIsNew() {
	modal.value?.close();
	mainRouter.push('/changelog', { query: { version } });
}

onMounted(() => {
	confetti({
		duration: 1000 * 3,
	});
});
</script>

<style lang="scss" module>
.root {
	margin: auto;
	position: relative;
	display: flex;
	flex-direction: column;
	padding: 28px 24px 24px;
	width: min(520px, 100%);
	max-height: min(680px, calc(var(--MI-viewportHeight) - 64px));
	box-sizing: border-box;
	text-align: center;
	background: var(--MI_THEME-panel);
	border-radius: var(--MI-radius);
	overflow: hidden;

	@media (max-width: 500px) {
		padding: 22px 16px 16px;
		max-height: calc(var(--MI-viewportHeight) - 32px);
	}
}

.header {
	flex-shrink: 0;
}

.title {
	font-weight: bold;
}

.version {
	margin: 0.75em 0 1em;
	overflow-wrap: anywhere;
}

.beta {
	margin: 0 0 1em;
}

.changelog {
	flex: 1 1 auto;
	min-height: 0;
	overflow-y: auto;
	overscroll-behavior: contain;
	-webkit-overflow-scrolling: touch;
	scrollbar-width: thin;
	margin: 0 0 16px;
	padding: 14px 16px;
	border-radius: 10px;
	background: var(--MI_THEME-bg);
	text-align: left;
}

.footer {
	flex-shrink: 0;
}

.gotIt {
	margin: 8px 0 0 0;
}
</style>
