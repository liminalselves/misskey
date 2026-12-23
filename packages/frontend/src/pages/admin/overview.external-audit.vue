<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="loading && !loaded" mini/>
		<MkError v-else-if="error && models.length === 0" @retry="refresh"/>
		<div v-else-if="models.length === 0" :class="$style.empty">
			<i class="ti ti-shield-off"></i>
			<span>暂未配置外审模型</span>
			<MkA to="/admin/agents-settings?view=externalAudit" class="_link">前往配置</MkA>
		</div>
		<div v-else :class="$style.list">
			<div v-for="m in models" :key="m.id" :class="$style.row">
				<div :class="$style.left">
					<span
						:class="[
							$style.dot,
							m.autoDisabledAt ? $style.dotErr : m.enabled ? $style.dotOk : $style.dotOff,
						]"
					></span>
					<div :class="$style.info">
						<div :class="$style.nameLine">
							<span :class="$style.name" :title="m.apiModelName">{{ m.name }}</span>
							<span :class="$style.provider">{{ m.provider }}</span>
							<span v-if="m.autoDisabledAt" :class="$style.tagErr">已自动熔断</span>
							<span v-else-if="!m.enabled" :class="$style.tagOff">已停用</span>
						</div>
						<div :class="$style.meta">
							近1小时：总 {{ number(m.total) }} · 放行 {{ number(m.allow) }} · 拦截 {{ number(m.block) }} · 失败 {{ number(m.failed) }}
							<span v-if="m.avgSuccessDurationMs != null"> · 均值 {{ Math.round(m.avgSuccessDurationMs) }}ms</span>
						</div>
						<div v-if="m.autoDisabledReason" :class="$style.reason">{{ m.autoDisabledReason }}</div>
					</div>
				</div>
				<span
					:class="[
						$style.rateBadge,
						m.failureRate > 0.1 ? $style.tagErr : m.failureRate > 0.02 ? $style.tagWarn : $style.tagOk,
					]"
				>失败率 {{ (m.failureRate * 100).toFixed(1) }}%</span>
			</div>
			<div :class="$style.footer">
				<MkA to="/admin/agents-review?view=review" class="_link" :class="$style.footerLink">
					查看待复审会话 <i class="ti ti-arrow-right"></i>
				</MkA>
				<MkA to="/admin/agents-settings?view=externalAudit" class="_link" :class="$style.footerLink">
					管理外审模型 <i class="ti ti-arrow-right"></i>
				</MkA>
			</div>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { prefer } from '@/preferences.js';
import number from '@/filters/number.js';

type ExternalAuditModelStat = {
	id: string;
	name: string;
	provider: string;
	apiModelName: string;
	priority: number;
	enabled: boolean;
	autoDisabledAt: string | null;
	autoDisabledReason: string | null;
	total: number;
	allow: number;
	block: number;
	failed: number;
	apiFailed: number;
	parseFailed: number;
	failureRate: number;
	avgDurationMs: number | null;
	avgSuccessDurationMs: number | null;
};

const models = ref<ExternalAuditModelStat[]>([]);
const loading = ref(false);
const loaded = ref(false);
const error = ref(false);
let reqSeq = 0;

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	loading.value = true;
	error.value = false;
	try {
		const res = await (misskeyApi as unknown as (ep: string, data: Record<string, unknown>) => Promise<ExternalAuditModelStat[]>)('admin/agents/external-audit/models/stats', {});
		if (seq === reqSeq) {
			models.value = Array.isArray(res) ? res : [];
		}
	} catch {
		if (seq === reqSeq) {
			error.value = true;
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
	padding: 12px 14px;
}

.empty {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 18px 12px;
	font-size: 0.88em;
	opacity: 0.7;
}

.list {
	display: flex;
	flex-direction: column;
}

.row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 9px 0;
	border-bottom: 0.5px solid var(--MI_THEME-divider);

	&:last-of-type {
		border-bottom: none;
	}
}

.left {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	min-width: 0;
	flex: 1;
}

.dot {
	width: 8px;
	height: 8px;
	border-radius: 999px;
	margin-top: 6px;
	flex-shrink: 0;
}

.dotOk {
	background: var(--MI_THEME-success);
}

.dotErr {
	background: var(--MI_THEME-error);
}

.dotOff {
	background: color-mix(in srgb, var(--MI_THEME-fg) 35%, transparent);
}

.info {
	min-width: 0;
	flex: 1;
}

.nameLine {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.name {
	font-size: 0.88em;
	font-weight: 600;
}

.provider {
	font-size: 0.68em;
	padding: 1px 6px;
	border-radius: 4px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	opacity: 0.75;
}

.meta {
	font-size: 0.75em;
	opacity: 0.65;
	margin-top: 2px;
	font-variant-numeric: tabular-nums;
}

.reason {
	font-size: 0.74em;
	color: var(--MI_THEME-error);
	margin-top: 2px;
}

.rateBadge,
.tagOk,
.tagWarn,
.tagErr,
.tagOff {
	display: inline-flex;
	align-items: center;
	padding: 1px 7px;
	border-radius: 999px;
	font-size: 0.72em;
	font-weight: 600;
	white-space: nowrap;
	flex-shrink: 0;
}

.tagOk {
	background: color-mix(in srgb, var(--MI_THEME-success) 15%, transparent);
	color: var(--MI_THEME-success);
}

.tagWarn {
	background: color-mix(in srgb, var(--MI_THEME-warn) 18%, transparent);
	color: var(--MI_THEME-warn);
}

.tagErr {
	background: color-mix(in srgb, var(--MI_THEME-error) 15%, transparent);
	color: var(--MI_THEME-error);
}

.tagOff {
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	color: var(--MI_THEME-fg);
	opacity: 0.75;
}

.footer {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: flex-end;
	gap: 14px;
	margin-top: 8px;
	padding-top: 8px;
	border-top: 0.5px solid var(--MI_THEME-divider);
}

.footerLink {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.82em;
}
</style>
