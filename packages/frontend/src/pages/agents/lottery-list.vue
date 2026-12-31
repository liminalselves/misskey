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
	<MkResult v-else-if="items.length === 0" type="empty" text="暂无抽奖活动"/>

	<div v-else :class="$style.list">
		<div
			v-for="item in items"
			:key="item.id"
			v-panel
			:class="[$style.card, item.status === 'active' && item.remainingPrizes > 0 ? $style.cardActive : null]"
		>
			<div :class="$style.cardHead">
				<div :class="$style.titleCol">
					<div :class="$style.titleRow">
						<span :class="$style.cardTitle">{{ item.name }}</span>
						<span
							:class="[
								$style.statusLabel,
								item.status === 'active' && item.remainingPrizes > 0 ? $style.statusActive :
								item.status === 'scheduled' ? $style.statusScheduled :
								item.status === 'stopped' ? $style.statusStopped :
								$style.statusEnded,
							]"
						>
							<span v-if="item.status === 'active' && item.remainingPrizes > 0" :class="$style.statusDot"></span>
							{{ lotteryStatusLabel(item.status, item.remainingPrizes) }}
						</span>
					</div>
					<div :class="$style.cardTime">
						<span :class="$style.noBreak">{{ formatLotteryDateTime(item.startsAt) }}</span>
						<span> ～ </span>
						<span :class="$style.noBreak">{{ formatLotteryDateTime(item.endsAt) }}</span>
					</div>
				</div>
			</div>

			<p v-if="item.description" :class="$style.cardDesc">{{ item.description }}</p>

			<div :class="$style.prizeList">
				<div
					v-for="p in item.prizes.slice(0, 4)"
					:key="p.id"
					:class="$style.prizeItem"
				>
					<span
						:class="[
							$style.tierDot,
							p.tierOrder <= 1 ? $style.dotTier1 :
							p.tierOrder === 2 ? $style.dotTier2 :
							p.tierOrder === 3 ? $style.dotTier3 :
							$style.dotTierOther,
						]"
					></span>
					<span :class="$style.prizeTier">{{ p.tierName }}</span>
					<span :class="$style.prizeCredit">{{ formatLotteryCredit(p.creditAmount) }} 额度</span>
					<span :class="$style.prizeCount">×{{ p.totalQuantity }}</span>
				</div>
				<span v-if="item.prizes.length > 4" :class="$style.prizeMore">+{{ item.prizes.length - 4 }} 档</span>
			</div>

			<div :class="$style.cardFooter">
				<div :class="$style.footerMeta">
					<span>余 {{ item.remainingPrizes }}/{{ item.totalPrizes }} 份</span>
					<span :class="$style.metaSep">·</span>
					<span>{{ item.winnerCount }} 人已中奖</span>
					<template v-if="item.myEntry?.drawnAt">
						<span :class="$style.metaSep">·</span>
						<span :class="$style.myWin">已中 {{ item.myEntry.tierName }} (+{{ formatLotteryCredit(item.myEntry.creditAmount ?? 0) }})</span>
					</template>
				</div>
				<MkButton
					:primary="item.status === 'active' && item.remainingPrizes > 0 && !item.myEntry?.drawnAt"
					rounded
					small
					:class="$style.actionBtn"
					@click="openLottery(item.id)"
				>
					{{ item.myEntry?.drawnAt ? '查看结果' : item.status === 'active' && item.remainingPrizes > 0 ? '进入抽奖' : '查看详情' }}
					<i class="ti ti-chevron-right"></i>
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
	gap: 12px;
}

.card {
	padding: 16px 18px;
	border-radius: var(--MI-radius);
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.cardActive {
	box-shadow: inset 3px 0 0 var(--MI_THEME-accent);
}

.cardHead {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 10px;
}

.titleCol {
	min-width: 0;
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.titleRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.cardTitle {
	font-size: 1.08em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.statusLabel {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 0.78em;
	font-weight: 700;
	flex-shrink: 0;
}

.statusDot {
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: currentColor;
}

.statusActive {
	color: var(--MI_THEME-success);
}

.statusScheduled {
	color: var(--MI_THEME-accent);
}

.statusStopped {
	color: var(--MI_THEME-error);
}

.statusEnded {
	color: var(--MI_THEME-fgTransparentWeak);
}

.cardTime {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
	display: flex;
	flex-wrap: wrap;
	gap: 0 2px;
}

.noBreak {
	white-space: nowrap;
}

.cardDesc {
	margin: 0;
	font-size: 0.88em;
	line-height: 1.55;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-wrap;
	word-break: break-word;
}

.prizeList {
	display: flex;
	flex-wrap: wrap;
	gap: 6px 14px;
	padding: 8px 12px;
	border-radius: 10px;
	background: var(--MI_THEME-bg);
}

.prizeItem {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 0.82em;
	font-variant-numeric: tabular-nums;
}

.tierDot {
	width: 6px;
	height: 6px;
	border-radius: 50%;
	flex-shrink: 0;
}

.dotTier1 {
	background: #e5a00d;
}

.dotTier2 {
	background: #9366f9;
}

.dotTier3 {
	background: #2b9ae3;
}

.dotTierOther {
	background: var(--MI_THEME-accent);
}

.prizeTier {
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.prizeCredit {
	color: var(--MI_THEME-fgTransparentWeak);
}

.prizeCount {
	color: var(--MI_THEME-fgTransparentWeak);
	opacity: 0.78;
}

.prizeMore {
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

.footerMeta {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.metaSep {
	opacity: 0.45;
}

.myWin {
	color: var(--MI_THEME-accent);
	font-weight: 700;
}

@media (max-width: 500px) {
	.card {
		padding: 14px;
	}

	.cardFooter {
		flex-direction: column;
		align-items: stretch;
	}

	.actionBtn {
		width: 100%;
		justify-content: center;
	}
}
</style>
