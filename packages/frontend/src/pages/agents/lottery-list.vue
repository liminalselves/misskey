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
			<div v-if="item.status === 'active' && item.remainingPrizes > 0" :class="$style.cardGlow" aria-hidden="true"></div>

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
						<i class="ti ti-calendar-time"></i>
						<span :class="$style.noBreak">{{ formatLotteryDateTime(item.startsAt) }}</span>
						<span :class="$style.timeSep">至</span>
						<span :class="$style.noBreak">{{ formatLotteryDateTime(item.endsAt) }}</span>
					</div>
				</div>
			</div>

			<p v-if="item.description" :class="$style.cardDesc">{{ item.description }}</p>

			<div :class="$style.prizeChips">
				<div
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
					<span :class="$style.prizeTier">{{ p.tierName }}</span>
					<span :class="$style.prizeCredit">{{ formatLotteryCredit(p.creditAmount) }} 额度</span>
					<span :class="$style.prizeCount">×{{ p.totalQuantity }}</span>
				</div>
				<span v-if="item.prizes.length > 4" :class="$style.prizeMore">+{{ item.prizes.length - 4 }} 档</span>
			</div>

			<div :class="$style.stockTrack">
				<div
					:class="$style.stockFill"
					:style="{ width: `${item.totalPrizes > 0 ? Math.round((item.remainingPrizes / item.totalPrizes) * 100) : 0}%` }"
				></div>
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
	position: relative;
	overflow: hidden;
	padding: 18px 20px;
	border-radius: calc(var(--MI-radius) + 2px);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 7%, var(--MI_THEME-divider));
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
	display: flex;
	flex-direction: column;
	gap: 11px;
}

.cardActive {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 34%, var(--MI_THEME-divider));
}

.cardGlow {
	position: absolute;
	inset: 0;
	pointer-events: none;
	background: radial-gradient(ellipse 65% 90% at 100% 0%, color-mix(in srgb, var(--MI_THEME-accent) 10%, transparent), transparent 68%);
}

.cardHead,
.cardDesc,
.prizeChips,
.stockTrack,
.cardFooter {
	position: relative;
	z-index: 1;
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
	gap: 5px;
}

.titleRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.cardTitle {
	font-size: 1.14em;
	font-weight: 800;
	letter-spacing: -0.015em;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.statusLabel {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 3px 10px;
	border-radius: 999px;
	font-size: 0.76em;
	font-weight: 700;
	flex-shrink: 0;
	background: color-mix(in srgb, currentColor 11%, transparent);
	border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
}

.statusDot {
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: currentColor;
}

.statusActive { color: var(--MI_THEME-success); }
.statusScheduled { color: var(--MI_THEME-accent); }
.statusStopped { color: var(--MI_THEME-error); }
.statusEnded { color: var(--MI_THEME-fgTransparentWeak); }

.cardTime {
	font-size: 0.79em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0 5px;

	> i {
		opacity: 0.75;
	}
}

.timeSep {
	opacity: 0.6;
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

.prizeChips {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}

.prizeChip {
	--chip-accent: var(--MI_THEME-accent);
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 5px 10px;
	border-radius: 9px;
	font-size: 0.8em;
	font-variant-numeric: tabular-nums;
	background: color-mix(in srgb, var(--chip-accent) 9%, var(--MI_THEME-bg));
	border: 1px solid color-mix(in srgb, var(--chip-accent) 24%, var(--MI_THEME-divider));

	> i {
		color: var(--chip-accent);
	}
}

.chipTier1 { --chip-accent: #f0b429; }
.chipTier2 { --chip-accent: #9b6dff; }
.chipTier3 { --chip-accent: #38bdf8; }
.chipTierOther { --chip-accent: var(--MI_THEME-accent); }

.prizeTier {
	font-weight: 800;
	color: var(--chip-accent);
}

.prizeCredit {
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.prizeCount {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.92em;
}

.prizeMore {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.stockTrack {
	height: 4px;
	border-radius: 999px;
	background: var(--MI_THEME-divider);
	overflow: hidden;
}

.stockFill {
	height: 100%;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	transition: width 0.3s ease;
}

.cardFooter {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 10px;
	padding-top: 4px;
}

.footerMeta {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
	font-size: 0.81em;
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
		padding: 15px;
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
