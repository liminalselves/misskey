<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal
	ref="modal"
	:zPriority="'low'"
	:preferType="'dialog'"
	@click="closeByDismissOrSkip"
	@esc="closeByDismissOrSkip"
	@closed="emit('closed')"
>
	<div :class="$style.card">
		<!-- 顶部标题栏 -->
		<div :class="$style.header">
			<div :class="$style.headerMeta">
				<span :class="$style.statusDot"></span>
				<span>额度抽奖 · 距结束 {{ countdownText }}</span>
			</div>
			<button
				type="button"
				class="_button"
				:class="$style.closeBtn"
				aria-label="关闭"
				title="关闭"
				@click="closeByDismissOrSkip"
			>
				<i class="ti ti-x"></i>
			</button>
		</div>

		<!-- 活动名称与简介 -->
		<div :class="$style.intro">
			<h2 :class="$style.title">{{ lottery.name }}</h2>
			<p v-if="lottery.description" :class="$style.desc">{{ lottery.description }}</p>
			<div :class="$style.timeLine">
				<i class="ti ti-clock"></i>
				<span :class="$style.timeRange">
					<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.startsAt) }}</span>
					<span> ～ </span>
					<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.endsAt) }}</span>
				</span>
			</div>
		</div>

		<!-- 奖品清单（紧凑表格式，贴近 CheckinPopup 视觉） -->
		<div :class="$style.body">
			<div :class="$style.prizeBox">
				<div :class="$style.prizeBoxHead">
					<span>奖品设置</span>
					<span :class="$style.stockText">余 {{ lottery.remainingPrizes }} / {{ lottery.totalPrizes }} 份</span>
				</div>
				<div
					v-for="p in previewPrizes"
					:key="p.id"
					:class="$style.prizeRow"
				>
					<span
						:class="[
							$style.tierBar,
							p.tierOrder <= 1 ? $style.barTier1 :
							p.tierOrder === 2 ? $style.barTier2 :
							p.tierOrder === 3 ? $style.barTier3 :
							$style.barTierOther,
						]"
					></span>
					<span
						:class="[
							$style.tierName,
							p.tierOrder <= 1 ? $style.textTier1 :
							p.tierOrder === 2 ? $style.textTier2 :
							p.tierOrder === 3 ? $style.textTier3 :
							$style.textTierOther,
						]"
					>{{ p.tierName }}</span>
					<span :class="$style.prizeVal">
						<b>{{ formatLotteryCredit(p.creditAmount) }}</b> 额度
						<template v-if="p.prizeLabel"> · {{ p.prizeLabel }}</template>
					</span>
					<span :class="$style.prizeQty">{{ p.remainingQuantity }}/{{ p.totalQuantity }}</span>
				</div>
				<div v-if="lottery.prizes.length > 4" :class="$style.moreHint">
					其余 {{ lottery.prizes.length - 4 }} 档奖品进入后查看
				</div>
			</div>

			<button
				type="button"
				class="_button"
				:class="$style.enterBtn"
				:disabled="entering"
				@click="onParticipate"
			>
				<span>{{ entering ? '正在进入…' : '参与抽奖' }}</span>
				<i class="ti ti-arrow-right"></i>
			</button>

			<label :class="$style.dontShowRow">
				<input v-model="dontShowAgain" type="checkbox" :class="$style.dontShowCheckbox">
				<span>不再显示</span>
			</label>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import MkModal from '@/components/MkModal.vue';
import {
	formatLotteryCountdown,
	formatLotteryCredit,
	formatLotteryDateTime,
	lotteryApi,
} from '@/utility/agent-lottery.js';
import type { PublicLottery } from '@/utility/agent-lottery.js';

const props = defineProps<{
	lottery: PublicLottery;
	serverNow?: string;
}>();

const emit = defineEmits<{
	(ev: 'participate', lotteryId: string): void;
	(ev: 'closed'): void;
}>();

const modal = useTemplateRef('modal');
const dontShowAgain = ref(false);
const entering = ref(false);
let handled = false;

const clockOffsetMs = props.serverNow ? (new Date(props.serverNow).getTime() - Date.now()) : 0;
const nowMs = ref(Date.now() + clockOffsetMs);
let timer: number | null = null;

onMounted(() => {
	timer = window.setInterval(() => {
		nowMs.value = Date.now() + clockOffsetMs;
	}, 1000);
});

onBeforeUnmount(() => {
	if (timer != null) window.clearInterval(timer);
});

const countdownText = computed(() => formatLotteryCountdown(props.lottery.endsAt, nowMs.value));
const previewPrizes = computed(() => props.lottery.prizes.slice(0, 4));

async function onParticipate() {
	if (handled || entering.value) return;
	handled = true;
	entering.value = true;
	try {
		await lotteryApi.enter(props.lottery.id);
	} catch {
		// 网络瞬断仍放行进入抽奖页
	} finally {
		entering.value = false;
	}
	emit('participate', props.lottery.id);
	modal.value?.close();
}

function closeByDismissOrSkip() {
	if (handled) return;
	handled = true;
	if (dontShowAgain.value) {
		void lotteryApi.dismiss(props.lottery.id).catch(() => {});
	}
	modal.value?.close();
}
</script>

<style module lang="scss">
@keyframes slideUp {
	from {
		transform: translateY(14px);
		opacity: 0;
	}
	to {
		transform: translateY(0);
		opacity: 1;
	}
}

.card {
	margin: auto;
	width: min(90vw, 376px);
	max-height: calc(var(--MI-viewportHeight, 100vh) - 32px);
	overflow-y: auto;
	border-radius: 18px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	box-shadow: 0 18px 48px rgba(0, 0, 0, 0.28);
	animation: slideUp 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 16px 16px 0 20px;
}

.headerMeta {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	font-size: 0.8em;
	font-weight: 600;
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
	min-width: 0;
}

.statusDot {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: var(--MI_THEME-accent);
	flex-shrink: 0;
}

.closeBtn {
	width: 30px;
	height: 30px;
	border-radius: 50%;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 1.05em;
	flex-shrink: 0;
	transition: background-color 0.15s ease, color 0.15s ease;

	&:hover {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-fg);
	}
}

.intro {
	padding: 12px 20px 14px;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.title {
	margin: 0;
	font-size: 1.32em;
	font-weight: 800;
	line-height: 1.3;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.desc {
	margin: 0;
	font-size: 0.9em;
	line-height: 1.55;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-wrap;
	word-break: break-word;
	max-height: 88px;
	overflow-y: auto;
}

.timeLine {
	margin-top: 4px;
	display: flex;
	align-items: flex-start;
	gap: 6px;
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;

	> i {
		margin-top: 2px;
		flex-shrink: 0;
	}
}

.timeRange {
	display: flex;
	flex-wrap: wrap;
	gap: 0 2px;
}

.noBreak {
	white-space: nowrap;
}

.body {
	padding: 0 20px 18px;
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.prizeBox {
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	overflow: hidden;
}

.prizeBoxHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 9px 12px;
	font-size: 0.78em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.stockText {
	font-variant-numeric: tabular-nums;
	font-weight: 600;
}

.prizeRow {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 9px 12px;
	font-size: 0.86em;
	border-bottom: 1px solid var(--MI_THEME-divider);

	&:last-child {
		border-bottom: none;
	}
}

.tierBar {
	width: 3px;
	height: 16px;
	border-radius: 2px;
	flex-shrink: 0;
}

.barTier1 {
	background: #e5a00d;
}

.barTier2 {
	background: #9366f9;
}

.barTier3 {
	background: #2b9ae3;
}

.barTierOther {
	background: var(--MI_THEME-accent);
}

.tierName {
	font-weight: 700;
	flex-shrink: 0;
	min-width: 44px;
}

.textTier1 {
	color: #d99100;
}

.textTier2 {
	color: #8b5cf6;
}

.textTier3 {
	color: #218ad4;
}

.textTierOther {
	color: var(--MI_THEME-accent);
}

.prizeVal {
	flex: 1;
	min-width: 0;
	color: var(--MI_THEME-fg);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-variant-numeric: tabular-nums;
}

.prizeQty {
	font-size: 0.86em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
	flex-shrink: 0;
}

.moreHint {
	padding: 8px 12px;
	text-align: center;
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.enterBtn {
	width: 100%;
	height: 44px;
	border-radius: 12px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-size: 0.96em;
	font-weight: 700;
	transition: opacity 0.15s ease, transform 0.12s ease;

	&:hover:not(:disabled) {
		opacity: 0.9;
	}

	&:active:not(:disabled) {
		transform: scale(0.99);
	}

	&:disabled {
		opacity: 0.6;
		cursor: wait;
	}
}

.dontShowRow {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	margin: -2px auto 0;
	padding: 4px 8px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	cursor: pointer;
	user-select: none;

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.dontShowCheckbox {
	width: 14px;
	height: 14px;
	margin: 0;
	accent-color: var(--MI_THEME-accent);
	cursor: pointer;
}

@media (prefers-reduced-motion: reduce) {
	.card {
		animation: none;
	}
}
</style>
