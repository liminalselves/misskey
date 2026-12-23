<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_panel" :class="$style.root">
	<Transition :name="prefer.s.animation ? '_transition_zoom' : ''" mode="out-in">
		<MkLoading v-if="loading && !info"/>
		<MkError v-else-if="error && !info" @retry="refresh"/>
		<div v-else-if="info" :class="$style.content">
			<div :class="$style.diskSection">
				<div :class="$style.diskHeader">
					<span :class="$style.diskTitle">
						<i class="ti ti-database"></i>
						磁盘空间使用率
					</span>
					<span
						:class="[
							$style.diskPercent,
							diskPercent >= 90 ? $style.levelError : diskPercent >= 80 ? $style.levelWarn : $style.levelOk,
						]"
					>
						{{ diskPercent.toFixed(1) }}%
					</span>
				</div>
				<div :class="$style.barTrack">
					<div
						:class="[
							$style.barFill,
							diskPercent >= 90 ? $style.barError : diskPercent >= 80 ? $style.barWarn : $style.barOk,
						]"
						:style="{ width: `${Math.min(100, Math.max(0, diskPercent))}%` }"
					></div>
				</div>
				<div :class="$style.diskMeta">
					<span>已用 {{ bytes(info.fs.used, 1) }} / 共 {{ bytes(info.fs.total, 1) }}</span>
					<span>可用 {{ bytes(Math.max(0, info.fs.total - info.fs.used), 1) }}</span>
				</div>
			</div>

			<div :class="$style.grid">
				<div :class="$style.cell">
					<div :class="$style.cellLabel"><i class="ti ti-cpu"></i> CPU</div>
					<div :class="$style.cellValue">{{ info.cpu.cores }} 核心</div>
					<div :class="$style.cellSub" :title="info.cpu.model">{{ info.cpu.model }}</div>
				</div>
				<div :class="$style.cell">
					<div :class="$style.cellLabel"><i class="ti ti-server"></i> 内存</div>
					<div :class="$style.cellValue">{{ bytes(info.mem.total, 1) }}</div>
					<div :class="$style.cellSub">{{ info.os }} · {{ info.machine }}</div>
				</div>
				<div :class="$style.cell">
					<div :class="$style.cellLabel"><i class="ti ti-network"></i> 网络接口</div>
					<div :class="$style.cellValue">{{ info.net.interface || '—' }}</div>
					<div :class="$style.cellSub">主机环境</div>
				</div>
				<div :class="$style.cell">
					<div :class="$style.cellLabel"><i class="ti ti-brand-nodejs"></i> 运行时</div>
					<div :class="$style.cellValue">Node {{ info.node }}</div>
					<div :class="$style.cellSub">Misskey v{{ version }}</div>
				</div>
				<div :class="$style.cell">
					<div :class="$style.cellLabel"><i class="ti ti-database-cog"></i> PostgreSQL</div>
					<div :class="$style.cellValue">{{ shortPsql }}</div>
					<div :class="$style.cellSub" :title="info.psql">数据库</div>
				</div>
				<div :class="$style.cell">
					<div :class="$style.cellLabel"><i class="ti ti-bolt"></i> Redis</div>
					<div :class="$style.cellValue">{{ redisVersion }}</div>
					<div :class="$style.cellSub">缓存 / 队列</div>
				</div>
			</div>
		</div>
	</Transition>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { prefer } from '@/preferences.js';
import { version } from '@@/js/config.js';
import bytes from '@/filters/bytes.js';

type ServerInfoWithRedis = {
	machine: string;
	os: string;
	node: string;
	psql: string;
	redis?: string;
	cpu: {
		model: string;
		cores: number;
	};
	mem: {
		total: number;
	};
	fs: {
		total: number;
		used: number;
	};
	net: {
		interface: string;
	};
};

const info = ref<ServerInfoWithRedis | null>(null);
const loading = ref(false);
const error = ref(false);
let reqSeq = 0;

const diskPercent = computed(() => {
	if (!info.value || info.value.fs.total <= 0) return 0;
	return (info.value.fs.used / info.value.fs.total) * 100;
});

const shortPsql = computed(() => {
	const raw = info.value?.psql ?? '';
	const match = raw.match(/^\d+(?:\.\d+)?/);
	return match ? match[0] : (raw || '—');
});

const redisVersion = computed(() => {
	return info.value?.redis ? info.value.redis.trim() : '—';
});

async function refresh(): Promise<void> {
	const seq = ++reqSeq;
	loading.value = true;
	error.value = false;
	try {
		const res = await misskeyApi('admin/server-info') as unknown as ServerInfoWithRedis;
		if (seq === reqSeq) {
			info.value = res;
		}
	} catch {
		if (seq === reqSeq) {
			error.value = true;
		}
	} finally {
		if (seq === reqSeq) {
			loading.value = false;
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
	padding: 16px;
}

.content {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.diskSection {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding-bottom: 12px;
	border-bottom: 0.5px solid var(--MI_THEME-divider);
}

.diskHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.diskTitle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.9em;
	font-weight: 600;
}

.diskPercent {
	font-size: 0.95em;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.levelOk {
	color: var(--MI_THEME-accent);
}

.levelWarn {
	color: var(--MI_THEME-warn);
}

.levelError {
	color: var(--MI_THEME-error);
}

.barTrack {
	width: 100%;
	height: 8px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 10%, transparent);
	overflow: hidden;
}

.barFill {
	height: 100%;
	border-radius: 999px;
	transition: width 0.3s ease;
}

.barOk {
	background: var(--MI_THEME-accent);
}

.barWarn {
	background: var(--MI_THEME-warn);
}

.barError {
	background: var(--MI_THEME-error);
}

.diskMeta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 0.8em;
	opacity: 0.7;
	font-variant-numeric: tabular-nums;
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(170px, 100%), 1fr));
	gap: 10px;
}

.cell {
	min-width: 0;
	padding: 10px 12px;
	border-radius: var(--MI-radius-sm, 8px);
	background: color-mix(in srgb, var(--MI_THEME-fg) 4%, transparent);
}

.cellLabel {
	display: flex;
	align-items: center;
	gap: 5px;
	font-size: 0.78em;
	opacity: 0.65;
	margin-bottom: 4px;
}

.cellValue {
	font-size: 0.95em;
	font-weight: 700;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.cellSub {
	font-size: 0.75em;
	opacity: 0.58;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	margin-top: 2px;
}
</style>
