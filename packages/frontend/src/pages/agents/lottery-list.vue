<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_m">
	<MkLoading v-if="loading && items.length === 0"/>
	<MkResult v-else-if="loadError && items.length === 0" type="error" :text="loadError">
		<MkButton primary rounded @click="loadList"><i class="ti ti-refresh"></i> 重试</MkButton>
	</MkResult>
	<MkResult v-else-if="items.length === 0" type="empty" text="暂无抽奖活动，敬请期待！"/>

	<div v-else :class="$style.list">
		<div
			v-for="item in items"
			:key="item.id"
			v-panel
			:class="[$style.card, item.status === 'active' && item.remainingPrizes > 0 ? $style.cardActive : null]"
		>
			<div :class="$style.cardTop">
				<div :class="$style.titleWrap">
					<span :class="$style.cardIcon">
						<i class="ti ti-gift"></i>
					</span>
					<div :class="$style.titleCol">
						<div :class="$style.cardTitle">{{ item.name }}</div>
						<div :class="$style.cardTime">
							<i class="ti ti-clock"></i>
							{{ formatLotteryDateTime(item.startsAt) }} ～ {{ formatLotteryDateTime(item.endsAt) }}
						</div>
					</div>
				</div>
				<span
					:class="[
						$style.statusChip,
						item.status === 'active' && item.remainingPrizes > 0 ? $style.statusActive :
						item.status === 'scheduled' ? $style.statusScheduled :
						item.status === 'stopped' ? $style.statusStopped :
						$style.statusEnded,
					]"
				>
					{{ lotteryStatusLabel(item.status, item.remainingPrizes) }}
				</span>
			</div>

			<p v-if="item.description" :class="$style.cardDesc">{{ item.description }}</p>

			<div :class="$style.prizesStrip">
				<span
					v-for="p in item.prizes.slice(0, 4)"
					:key="p.id"
					:class="[
						$style.prizeChip,
						p.tierOrder <= 1 ? $style.chipTier1 :
						p.tierOrder === 2 ? $style.chipTier2 :
						p.tierOrder === 3 ? $style.chipTier3 :
						$style.chipTierOther,
					]"
				>
					<i :class="tierIconClass(p.tierOrder)"></i>
					{{ p.tierName }} · {{ formatLotteryCredit(p.creditAmount) }}额度 ×{{ p.totalQuantity }}
				</span>
				<span v-if="item.prizes.length > 4" :class="$style.prizeChipMore">+{{ item.prizes.length - 4 }} 档</span>
			</div>

			<div :class="$style.cardFooter">
				<div :class="$style.footerStats">
					<span><i class="ti ti-package"></i> 剩余 {{ item.remainingPrizes }} / {{ item.totalPrizes }} 份</span>
					<span><i class="ti ti-users"></i> 已中奖 {{ item.winnerCount }} 人</span>
					<span v-if="item.myEntry?.drawnAt" :class="$style.myWinBadge">
						<i class="ti ti-trophy"></i> 已抽中 {{ item.myEntry.tierName }} (+{{ formatLotteryCredit(item.myEntry.creditAmount ?? 0) }})
					</span>
				</div>
				<MkButton
					:primary="item.status === 'active' && item.remainingPrizes > 0 && !item.myEntry?.drawnAt"
					rounded
					small
					@click="openLottery(item.id)"
				>
					<i class="ti ti-sparkles"></i>
					{{ item.myEntry?.drawnAt ? '查看中奖详情' : item.status === 'active' && item.remainingPrizes > 0 ? '进入抽奖' : '查看活动' }}
				</MkButton>
			</div>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import { useRouter } from '@/router.js';
import { formatApiError } from '@/utility/misskey-api.js';
import {
	formatLotteryCredit,
	formatLotteryDateTime,
	lotteryApi,
	lotteryStatusLabel,
	tierIconClass,
} from '@/utility/agent-lottery.js';
import type { PublicLottery } from '@/utility/agent-lottery.js';

const router = useRouter();
const items = ref<PublicLottery[]>([]);
const loading = ref(false);
const loadError = ref<string | null>(null);
let loadSeq = 0;

async function loadList() {
	const seq = ++loadSeq;
	loading.value = true;
	loadError.value = null;
	try {
		const res = await lotteryApi.list(30);
		if (seq !== loadSeq) return;
		items.value = res.items;
	} catch (err) {
		if (seq !== loadSeq) return;
		loadError.value = formatApiError(err);
	} finally {
		if (seq === loadSeq) loading.value = false;
	}
}

function openLottery(id: string) {
	router.push(`/agents/lottery/${id}` as '/agents/lottery/:lotteryId');
}

onMounted(() => {
	void loadList();
});
</script>

<style lang="scss" module>
.list {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.card {
	padding: 18px;
	border-radius: 16px;
	display: flex;
	flex-direction: column;
	gap: 12px;
	border: 1px solid var(--MI_THEME-divider);
}

.cardActive {
	border-color: rgba(245, 158, 11, 0.5);
	background: linear-gradient(155deg, rgba(245, 158, 11, 0.08), var(--MI_THEME-panel));
}

.cardTop {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
}

.titleWrap {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
}

.cardIcon {
	width: 42px;
	height: 42px;
	border-radius: 12px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.3em;
	color: #fff;
	background: linear-gradient(135deg, #f59e0b, var(--MI_THEME-accent));
	flex-shrink: 0;
}

.titleCol {
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 3px;
}

.cardTitle {
	font-size: 1.08em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.cardTime {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.statusChip {
	padding: 4px 10px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 700;
	flex-shrink: 0;
}

.statusActive {
	background: rgba(16, 185, 129, 0.16);
	color: #10b981;
}

.statusScheduled {
	background: rgba(59, 130, 246, 0.16);
	color: #3b82f6;
}

.statusStopped {
	background: rgba(239, 68, 68, 0.14);
	color: #ef4444;
}

.statusEnded {
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
}

.cardDesc {
	margin: 0;
	font-size: 0.9em;
	line-height: 1.55;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-wrap;
	word-break: break-word;
}

.prizesStrip {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.prizeChip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 4px 10px;
	border-radius: 999px;
	font-size: 0.8em;
	font-weight: 700;
}

.chipTier1 {
	background: rgba(245, 158, 11, 0.16);
	color: #d97706;
}

.chipTier2 {
	background: rgba(139, 92, 246, 0.15);
	color: #8b5cf6;
}

.chipTier3 {
	background: rgba(14, 165, 233, 0.15);
	color: #0284c7;
}

.chipTierOther {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}

.prizeChipMore {
	padding: 4px 8px;
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.cardFooter {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 10px;
	padding-top: 8px;
	border-top: 1px solid var(--MI_THEME-divider);
}

.footerStats {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 12px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.myWinBadge {
	color: #d97706;
	font-weight: 700;
}
</style>
