<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div v-if="loading && !loaded" :class="$style.skeleton">
		<MkLoading mini/>
	</div>
	<div v-else-if="items.length === 0" class="_panel" :class="$style.allClear">
		<i class="ti ti-circle-check" :class="$style.allClearIcon"></i>
		<span>当前没有待处理的举报或智能体审核事项</span>
		<button type="button" class="_button" :class="$style.refreshBtn" :disabled="loading" @click="refresh">
			<i class="ti ti-refresh" :class="loading ? $style.spin : ''"></i>
		</button>
	</div>
	<div v-else :class="$style.grid">
		<MkA
			v-for="item in items"
			:key="item.key"
			:to="item.to"
			class="_panel"
			:class="[
				$style.card,
				item.tone === 'error' ? $style.toneError : item.tone === 'warn' ? $style.toneWarn : $style.toneInfo,
			]"
		>
			<div :class="$style.iconBox">
				<i :class="item.icon"></i>
			</div>
			<div :class="$style.body">
				<div :class="$style.count">{{ item.countLabel }}</div>
				<div :class="$style.label">{{ item.label }}</div>
			</div>
			<i class="ti ti-chevron-right" :class="$style.arrow"></i>
		</MkA>
	</div>
	<div v-if="governanceSummary" :class="$style.statusStrip">
		<span :class="$style.statusItem">
			自动 AI 审核：<b :class="governanceSummary.autoAiReviewEnabled ? $style.statusOn : $style.statusOff">{{ governanceSummary.autoAiReviewEnabled ? '已开启' : '未开启' }}</b>
		</span>
		<span :class="$style.statusItem">
			外审拦截累计：<b>{{ governanceSummary.blockedExternalAudits }}</b>
		</span>
		<span :class="$style.statusItem">
			已封禁角色：<b>{{ governanceSummary.bannedCharacters }}</b>
		</span>
		<span :class="$style.statusItem">
			已封禁会话：<b>{{ governanceSummary.bannedSessions }}</b>
		</span>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';

type AttentionItem = {
	key: string;
	label: string;
	countLabel: string;
	to: string;
	icon: string;
	tone: 'error' | 'warn' | 'info';
};

type AgentGovernanceSummary = {
	pendingCharacters: number;
	pendingStyles: number;
	pendingTotal: number;
	bannedCharacters: number;
	bannedSessions: number;
	blockedExternalAudits: number;
	blockedImages: number;
	unresolvedModelReports: number;
	pendingReviewSessions: number;
	autoAiReviewEnabled?: boolean;
	hasExternalAuditModels?: boolean;
	externalAuditModelCount?: number;
};

const loading = ref(false);
const loaded = ref(false);
const unresolvedAbuses = ref(0);
const unresolvedAbusesOverflow = ref(false);
const governanceSummary = ref<AgentGovernanceSummary | null>(null);
let reqSeq = 0;

const items = computed<AttentionItem[]>(() => {
	const list: AttentionItem[] = [];

	if (unresolvedAbuses.value > 0) {
		list.push({
			key: 'abuses',
			label: '待处理滥用举报',
			countLabel: unresolvedAbusesOverflow.value ? `${unresolvedAbuses.value}+` : String(unresolvedAbuses.value),
			to: '/admin/abuses',
			icon: 'ti ti-exclamation-circle',
			tone: 'error',
		});
	}

	const g = governanceSummary.value;
	if (g != null) {
		if (g.pendingTotal > 0) {
			list.push({
				key: 'agent-review',
				label: `待审角色/文风 (${g.pendingCharacters}/${g.pendingStyles})`,
				countLabel: String(g.pendingTotal),
				to: '/admin/agents-review?view=queue',
				icon: 'ti ti-clipboard-check',
				tone: 'warn',
			});
		}
		if (g.pendingReviewSessions > 0) {
			list.push({
				key: 'external-audit-review',
				label: '外审待复审会话',
				countLabel: String(g.pendingReviewSessions),
				to: '/admin/agents-review?view=review',
				icon: 'ti ti-shield-exclamation',
				tone: 'error',
			});
		}
		if (g.unresolvedModelReports > 0) {
			list.push({
				key: 'model-reports',
				label: '未处理模型异常上报',
				countLabel: String(g.unresolvedModelReports),
				to: '/admin/agents-review?view=modelReports',
				icon: 'ti ti-bug',
				tone: 'warn',
			});
		}
		if (g.blockedImages > 0) {
			list.push({
				key: 'blocked-images',
				label: '已封禁 AI 生成图片',
				countLabel: String(g.blockedImages),
				to: '/admin/agents-review?view=images',
				icon: 'ti ti-photo-off',
				tone: 'info',
			});
		}
	}

	return list;
});

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	loading.value = true;
	try {
		const [abusesRes, govRes] = await Promise.allSettled([
			misskeyApi('admin/abuse-user-reports', {
				state: 'unresolved',
				limit: 21,
			}),
			(misskeyApi as unknown as (ep: string, data: Record<string, unknown>) => Promise<AgentGovernanceSummary>)('admin/agents/governance/summary', {}),
		]);

		if (seq !== reqSeq) return;

		if (abusesRes.status === 'fulfilled') {
			unresolvedAbusesOverflow.value = abusesRes.value.length > 20;
			unresolvedAbuses.value = Math.min(abusesRes.value.length, 20);
		}

		if (govRes.status === 'fulfilled') {
			governanceSummary.value = govRes.value;
		} else {
			governanceSummary.value = null;
		}
	} finally {
		if (seq === reqSeq) {
			loading.value = false;
			loaded.value = true;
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
	width: 100%;
}

.skeleton {
	display: flex;
	align-items: center;
	justify-content: center;
	min-height: 44px;
}

.allClear {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 10px 14px;
	font-size: 0.9em;
	color: var(--MI_THEME-fg);
}

.allClearIcon {
	color: var(--MI_THEME-success);
	font-size: 1.15em;
	flex-shrink: 0;
}

.refreshBtn {
	margin-left: auto;
	display: inline-grid;
	place-items: center;
	width: 28px;
	height: 28px;
	border-radius: 999px;
	opacity: 0.7;

	&:hover:not(:disabled) {
		background: var(--MI_THEME-buttonHoverBg);
		opacity: 1;
	}
}

.spin {
	animation: miOverviewSpin 0.8s linear infinite;
}

@keyframes miOverviewSpin {
	from { transform: rotate(0deg); }
	to { transform: rotate(360deg); }
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr));
	gap: 10px;
}

.card {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 12px 14px;
	text-decoration: none;
	border: 1px solid transparent;
	transition: transform 0.12s ease, border-color 0.12s ease;

	&:hover {
		text-decoration: none;
		transform: translateY(-1px);
	}
}

.toneError {
	background: color-mix(in srgb, var(--MI_THEME-error) 10%, var(--MI_THEME-panel));
	border-color: color-mix(in srgb, var(--MI_THEME-error) 30%, transparent);

	.iconBox {
		background: color-mix(in srgb, var(--MI_THEME-error) 18%, transparent);
		color: var(--MI_THEME-error);
	}

	.count {
		color: var(--MI_THEME-error);
	}
}

.toneWarn {
	background: color-mix(in srgb, var(--MI_THEME-warn) 10%, var(--MI_THEME-panel));
	border-color: color-mix(in srgb, var(--MI_THEME-warn) 30%, transparent);

	.iconBox {
		background: color-mix(in srgb, var(--MI_THEME-warn) 18%, transparent);
		color: var(--MI_THEME-warn);
	}

	.count {
		color: var(--MI_THEME-warn);
	}
}

.toneInfo {
	background: color-mix(in srgb, var(--MI_THEME-accent) 8%, var(--MI_THEME-panel));
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 26%, transparent);

	.iconBox {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}

	.count {
		color: var(--MI_THEME-accent);
	}
}

.iconBox {
	display: grid;
	place-items: center;
	width: 38px;
	height: 38px;
	border-radius: 10px;
	font-size: 1.15em;
	flex-shrink: 0;
}

.body {
	min-width: 0;
	flex: 1;
}

.count {
	font-size: 1.25em;
	font-weight: 700;
	line-height: 1.15;
}

.label {
	font-size: 0.8em;
	opacity: 0.78;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.arrow {
	opacity: 0.45;
	flex-shrink: 0;
}

.statusStrip {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px 16px;
	margin-top: 8px;
	padding: 0 4px;
	font-size: 0.78em;
	opacity: 0.72;
	font-variant-numeric: tabular-nums;
}

.statusItem {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.statusOn {
	color: var(--MI_THEME-success);
}

.statusOff {
	opacity: 0.8;
}
</style>
