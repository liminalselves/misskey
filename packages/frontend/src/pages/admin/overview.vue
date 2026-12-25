<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_spacer" style="--MI_SPACER-w: 1200px;">
	<div :class="$style.root">
		<!-- 顶部指令栏 -->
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
				<MkA to="/admin/users" :class="[$style.quickBtn, $style.quickBtnPrimary]" class="_button">
					<i class="ti ti-users"></i><span>用户管理</span>
				</MkA>
				<MkA to="/admin/invites" :class="$style.quickBtn" class="_button">
					<i class="ti ti-user-plus"></i><span>邀请码</span>
				</MkA>
				<MkA to="/admin/abuses" :class="$style.quickBtn" class="_button">
					<i class="ti ti-exclamation-circle"></i><span>举报</span>
				</MkA>
				<MkA to="/admin/agents-review" :class="$style.quickBtn" class="_button">
					<i class="ti ti-checkbox"></i><span>智能体治理</span>
				</MkA>
				<MkA to="/admin/agents-settings?view=reports" :class="$style.quickBtn" class="_button">
					<i class="ti ti-report-analytics"></i><span>模型报表</span>
				</MkA>
				<MkA to="/admin/settings" :class="$style.quickBtn" class="_button">
					<i class="ti ti-settings"></i><span>系统设置</span>
				</MkA>
				<button type="button" class="_button" :class="$style.quickBtn" :disabled="refreshing" :aria-label="i18n.ts.reload" @click="refreshAll">
					<i class="ti ti-refresh" :class="refreshing ? $style.spin : ''"></i><span>刷新</span>
				</button>
			</div>
		</div>

		<!-- 待办与治理提醒条 -->
		<XAttention ref="attentionRef"/>

		<!-- 核心站点 KPI 条：注册 / 在线 / 活跃登录 / 签到 / 发帖 / 实例 -->
		<section :class="$style.section">
			<XStats ref="statsRef"/>
		</section>

		<!-- 第一核心区：用户注册、活跃登录与使用趋势 -->
		<div :class="$style.sectionHeading">
			<i class="ti ti-chart-bar" :class="$style.sectionIcon"></i>
			<span>用户增长与活跃使用</span>
		</div>

		<div :class="$style.columns">
			<div :class="$style.col">
				<MkFoldableSection>
					<template #header>用户注册与增长趋势</template>
					<XUserGrowth ref="userGrowthRef"/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>站内发帖与媒体上传</template>
					<XContentActivity ref="contentActivityRef"/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>新注册与最近活跃用户</template>
					<XUsers ref="usersRef"/>
				</MkFoldableSection>
			</div>

			<div :class="$style.col">
				<MkFoldableSection>
					<template #header>{{ i18n.ts.adminOverviewActiveUsers }}</template>
					<XActiveUsers ref="activeUsersRef"/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>{{ i18n.ts.adminOverviewRetentionRate }}</template>
					<XRetention/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>{{ i18n.ts.adminOverviewHeatmap }}</template>
					<XHeatmap/>
				</MkFoldableSection>
			</div>
		</div>

		<!-- 第二区：服务器、风控与管理动态 -->
		<div :class="$style.sectionHeading">
			<i class="ti ti-shield-check" :class="$style.sectionIcon"></i>
			<span>服务器、风控与管理动态</span>
		</div>

		<div :class="$style.columns">
			<div :class="$style.col">
				<MkFoldableSection>
					<template #header>服务器状态与环境信息</template>
					<XServer ref="serverRef"/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>外审模型健康监控（近 1 小时）</template>
					<XExternalAudit ref="externalAuditRef"/>
				</MkFoldableSection>
			</div>

			<div :class="$style.col">
				<MkFoldableSection>
					<template #header>最近管理日志</template>
					<XModLog ref="modLogRef"/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>{{ i18n.ts.adminOverviewModerators }}</template>
					<XModerators ref="moderatorsRef"/>
				</MkFoldableSection>
			</div>
		</div>

		<!-- 第三区：联邦与底层队列 -->
		<div :class="$style.sectionHeading">
			<i class="ti ti-whirl" :class="$style.sectionIcon"></i>
			<span>联邦通信与队列监控</span>
		</div>

		<MkFoldableSection>
			<template #header>{{ i18n.ts.adminOverviewApRequests }}</template>
			<XApRequests ref="apRequestsRef"/>
		</MkFoldableSection>

		<div :class="$style.columns">
			<div :class="$style.col">
				<MkFoldableSection>
					<template #header>{{ i18n.ts.federation }}</template>
					<XFederation ref="federationRef"/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>{{ i18n.ts.adminOverviewDeliverQueue }}</template>
					<XQueue ref="deliverQueueRef" domain="deliver"/>
				</MkFoldableSection>
			</div>

			<div :class="$style.col">
				<MkFoldableSection>
					<template #header>{{ i18n.ts.instances }}</template>
					<XInstances ref="instancesRef"/>
				</MkFoldableSection>

				<MkFoldableSection>
					<template #header>{{ i18n.ts.adminOverviewInboxQueue }}</template>
					<XQueue ref="inboxQueueRef" domain="inbox"/>
				</MkFoldableSection>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import XAttention from './overview.attention.vue';
import XStats from './overview.stats.vue';
import XUserGrowth from './overview.user-growth.vue';
import XActiveUsers from './overview.active-users.vue';
import XContentActivity from './overview.content-activity.vue';
import XRetention from './overview.retention.vue';
import XUsers from './overview.users.vue';
import XHeatmap from './overview.heatmap.vue';
import XServer from './overview.server.vue';
import XModLog from './overview.modlog.vue';
import XExternalAudit from './overview.external-audit.vue';
import XModerators from './overview.moderators.vue';
import XApRequests from './overview.ap-requests.vue';
import XFederation from './overview.federation.vue';
import XInstances from './overview.instances.vue';
import XQueue from './overview.queue.vue';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import { version } from '@@/js/config.js';
import { definePage } from '@/page.js';
import MkFoldableSection from '@/components/MkFoldableSection.vue';

const attentionRef = useTemplateRef('attentionRef');
const statsRef = useTemplateRef('statsRef');
const userGrowthRef = useTemplateRef('userGrowthRef');
const activeUsersRef = useTemplateRef('activeUsersRef');
const contentActivityRef = useTemplateRef('contentActivityRef');
const usersRef = useTemplateRef('usersRef');
const serverRef = useTemplateRef('serverRef');
const modLogRef = useTemplateRef('modLogRef');
const externalAuditRef = useTemplateRef('externalAuditRef');
const moderatorsRef = useTemplateRef('moderatorsRef');
const apRequestsRef = useTemplateRef('apRequestsRef');
const federationRef = useTemplateRef('federationRef');
const instancesRef = useTemplateRef('instancesRef');
const deliverQueueRef = useTemplateRef('deliverQueueRef');
const inboxQueueRef = useTemplateRef('inboxQueueRef');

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
			userGrowthRef.value?.refresh(),
			activeUsersRef.value?.refresh(),
			contentActivityRef.value?.refresh(),
			usersRef.value?.refresh(),
			serverRef.value?.refresh(),
			modLogRef.value?.refresh(),
			externalAuditRef.value?.refresh(),
			moderatorsRef.value?.refresh(),
			apRequestsRef.value?.refresh(),
			federationRef.value?.refresh(),
			instancesRef.value?.refresh(),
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
	gap: 16px;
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

.quickBtnPrimary {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.spin {
	animation: miDashboardSpin 0.8s linear infinite;
}

@keyframes miDashboardSpin {
	from { transform: rotate(0deg); }
	to { transform: rotate(360deg); }
}

.section {
	display: flex;
	flex-direction: column;
	gap: 10px;
	width: 100%;
}

.sectionHeading {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 0.95em;
	font-weight: 700;
	opacity: 0.85;
	padding: 2px 2px 0;
}

.sectionIcon {
	color: var(--MI_THEME-accent);
}

.columns {
	display: flex;
	gap: 14px;
	align-items: flex-start;
}

.col {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 14px;
}

@media (max-width: 860px) {
	.columns {
		flex-direction: column;
	}

	.col {
		width: 100%;
	}
}
</style>
