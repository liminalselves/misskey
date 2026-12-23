<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer" style="--MI_SPACER-w: 1200px;">
	<div :class="$style.root">
		<div class="_panel" :class="$style.quickBar">
			<div :class="$style.brand">
				<img :src="instance.iconUrl || '/favicon.ico'" alt="" :class="$style.brandIcon"/>
				<div :class="$style.brandText">
					<div :class="$style.brandName">{{ instance.name || 'Misskey' }}</div>
					<div :class="$style.brandMeta">
						v{{ version }}
						<span v-if="lastRefreshedAt"> · 更新于 {{ lastRefreshedAt }}</span>
					</div>
				</div>
			</div>
			<div :class="$style.quickActions">
				<MkA to="/admin/users" :class="$style.quickBtn" class="_button">
					<i class="ti ti-users"></i><span>用户</span>
				</MkA>
				<MkA to="/admin/abuses" :class="$style.quickBtn" class="_button">
					<i class="ti ti-exclamation-circle"></i><span>举报</span>
				</MkA>
				<MkA to="/admin/agents-review" :class="$style.quickBtn" class="_button">
					<i class="ti ti-checkbox"></i><span>治理</span>
				</MkA>
				<MkA to="/admin/federation" :class="$style.quickBtn" class="_button">
					<i class="ti ti-whirl"></i><span>联邦</span>
				</MkA>
				<MkA to="/admin/settings" :class="$style.quickBtn" class="_button">
					<i class="ti ti-settings"></i><span>设置</span>
				</MkA>
				<button type="button" class="_button" :class="$style.quickBtn" :disabled="refreshing" :aria-label="i18n.ts.reload" @click="refreshAll">
					<i class="ti ti-refresh" :class="refreshing ? $style.spin : ''"></i><span>刷新</span>
				</button>
			</div>
		</div>

		<XAttention ref="attentionRef"/>

		<section :class="$style.section">
			<XStats ref="statsRef"/>
		</section>

		<div :class="$style.grid">
			<MkFoldableSection :class="$style.fullWidth">
				<template #header>{{ i18n.ts.adminOverviewApRequests }}</template>
				<XApRequests ref="apRequestsRef"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.adminOverviewActiveUsers }}</template>
				<XActiveUsers ref="activeUsersRef"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.federation }}</template>
				<XFederation ref="federationRef"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.adminOverviewHeatmap }}</template>
				<XHeatmap/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.adminOverviewRetentionRate }}</template>
				<XRetention/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.adminOverviewDeliverQueue }}</template>
				<XQueue ref="deliverQueueRef" domain="deliver"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.adminOverviewInboxQueue }}</template>
				<XQueue ref="inboxQueueRef" domain="inbox"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>服务器状态与环境信息</template>
				<XServer ref="serverRef"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>最近管理日志</template>
				<XModLog ref="modLogRef"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.adminOverviewNewUsers }}</template>
				<XUsers ref="usersRef"/>
			</MkFoldableSection>

			<MkFoldableSection>
				<template #header>{{ i18n.ts.instances }}</template>
				<XInstances ref="instancesRef"/>
			</MkFoldableSection>

			<MkFoldableSection :class="$style.fullWidth">
				<template #header>{{ i18n.ts.adminOverviewModerators }}</template>
				<XModerators ref="moderatorsRef"/>
			</MkFoldableSection>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import XAttention from './overview.attention.vue';
import XFederation from './overview.federation.vue';
import XInstances from './overview.instances.vue';
import XQueue from './overview.queue.vue';
import XApRequests from './overview.ap-requests.vue';
import XUsers from './overview.users.vue';
import XActiveUsers from './overview.active-users.vue';
import XStats from './overview.stats.vue';
import XRetention from './overview.retention.vue';
import XModerators from './overview.moderators.vue';
import XHeatmap from './overview.heatmap.vue';
import XServer from './overview.server.vue';
import XModLog from './overview.modlog.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { version } from '@@/js/config.js';
import { definePage } from '@/page.js';
import MkFoldableSection from '@/components/MkFoldableSection.vue';

const attentionRef = useTemplateRef('attentionRef');
const statsRef = useTemplateRef('statsRef');
const apRequestsRef = useTemplateRef('apRequestsRef');
const activeUsersRef = useTemplateRef('activeUsersRef');
const federationRef = useTemplateRef('federationRef');
const deliverQueueRef = useTemplateRef('deliverQueueRef');
const inboxQueueRef = useTemplateRef('inboxQueueRef');
const serverRef = useTemplateRef('serverRef');
const modLogRef = useTemplateRef('modLogRef');
const usersRef = useTemplateRef('usersRef');
const instancesRef = useTemplateRef('instancesRef');
const moderatorsRef = useTemplateRef('moderatorsRef');

const refreshing = ref(false);
const lastRefreshedAt = ref<string | null>(null);

function formatClock(date: Date): string {
	const hh = String(date.getHours()).padStart(2, '0');
	const mm = String(date.getMinutes()).padStart(2, '0');
	const ss = String(date.getSeconds()).padStart(2, '0');
	return `${hh}:${mm}:${ss}`;
}

async function refreshAll(): Promise<void> {
	if (refreshing.value) return;
	refreshing.value = true;
	try {
		await Promise.allSettled([
			attentionRef.value?.refresh(),
			statsRef.value?.refresh(),
			apRequestsRef.value?.refresh(),
			activeUsersRef.value?.refresh(),
			federationRef.value?.refresh(),
			serverRef.value?.refresh(),
			modLogRef.value?.refresh(),
			usersRef.value?.refresh(),
			instancesRef.value?.refresh(),
			moderatorsRef.value?.refresh(),
		]);
		deliverQueueRef.value?.refresh();
		inboxQueueRef.value?.refresh();
		lastRefreshedAt.value = formatClock(new Date());
	} finally {
		refreshing.value = false;
	}
}

onMounted(() => {
	lastRefreshedAt.value = formatClock(new Date());
});

const headerActions = computed(() => [{
	icon: 'ti ti-refresh',
	text: i18n.ts.reload,
	handler: () => {
		void refreshAll();
	},
}]);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts.dashboard,
	icon: 'ti ti-dashboard',
}));
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.quickBar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 12px 16px;
}

.brand {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
}

.brandIcon {
	width: 34px;
	height: 34px;
	border-radius: 8px;
	object-fit: cover;
	flex-shrink: 0;
}

.brandText {
	min-width: 0;
}

.brandName {
	font-weight: 700;
	font-size: 0.98em;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.brandMeta {
	font-size: 0.78em;
	opacity: 0.6;
	font-variant-numeric: tabular-nums;
}

.quickActions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.quickBtn {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 6px 11px;
	font-size: 0.82em;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 5%, transparent);
	text-decoration: none;

	&:hover:not(:disabled) {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
		text-decoration: none;
	}
}

.spin {
	animation: miDashboardSpin 0.8s linear infinite;
}

@keyframes miDashboardSpin {
	from { transform: rotate(0deg); }
	to { transform: rotate(360deg); }
}

.section {
	width: 100%;
}

.grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	grid-gap: 14px;
	align-items: start;
}

.fullWidth {
	grid-column: 1 / -1;
}

@media (max-width: 860px) {
	.grid {
		grid-template-columns: minmax(0, 1fr);
	}
}
</style>
