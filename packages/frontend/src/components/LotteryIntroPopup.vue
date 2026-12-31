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
		<!-- 顶部关闭叉叉 -->
		<button
			type="button"
			class="_button"
			:class="$style.closeX"
			aria-label="关闭"
			title="关闭"
			@click="closeByDismissOrSkip"
		>
			<i class="ti ti-x"></i>
		</button>

		<!-- 顶部氛围横幅 -->
		<div :class="$style.hero">
			<div :class="$style.heroGlow" aria-hidden="true"></div>
			<div :class="$style.sparkleA" aria-hidden="true"><i class="ti ti-sparkles"></i></div>
			<div :class="$style.sparkleB" aria-hidden="true"><i class="ti ti-star-filled"></i></div>

			<div :class="$style.liveBadge">
				<span :class="$style.liveDot"></span>
				<span>限时额度抽奖</span>
			</div>

			<div :class="$style.emblem">
				<i class="ti ti-gift"></i>
			</div>

			<h2 :class="$style.title">{{ lottery.name }}</h2>
			<p v-if="lottery.description" :class="$style.desc">{{ lottery.description }}</p>
		</div>

		<!-- 主体信息区 -->
		<div :class="$style.body">
			<!-- 时间与倒计时 -->
			<div :class="$style.timeBox">
				<div :class="$style.timeRow">
					<span :class="$style.timeLabel"><i class="ti ti-clock"></i> 活动时间</span>
					<span :class="$style.timeValue">
						<span :class="$style.timeNoBreak">{{ formatLotteryDateTime(lottery.startsAt) }}</span>
						<span> ～ </span>
						<span :class="$style.timeNoBreak">{{ formatLotteryDateTime(lottery.endsAt) }}</span>
					</span>
				</div>
				<div :class="$style.timeRow">
					<span :class="$style.timeLabel"><i class="ti ti-hourglass-high"></i> 距结束</span>
					<span :class="$style.countdown">{{ countdownText }}</span>
				</div>
			</div>

			<!-- 奖品预览 -->
			<div :class="$style.prizeSection">
				<div :class="$style.prizeHeader">
					<span><i class="ti ti-trophy"></i> 奖品设置</span>
					<span :class="$style.stockSummary">剩余 {{ lottery.remainingPrizes }} / {{ lottery.totalPrizes }} 份</span>
				</div>
				<div :class="$style.prizeList">
					<div
						v-for="p in previewPrizes"
						:key="p.id"
						:class="[
							$style.prizeRow,
							p.tierOrder <= 1 ? $style.tier1 : p.tierOrder === 2 ? $style.tier2 : p.tierOrder === 3 ? $style.tier3 : $style.tierOther,
						]"
					>
						<span :class="$style.prizeTierTag">
							<i :class="tierIconClass(p.tierOrder)"></i>
							{{ p.tierName }}
						</span>
						<span :class="$style.prizeAmount">
							<b>{{ formatLotteryCredit(p.creditAmount) }}</b> 额度
							<template v-if="p.prizeLabel"> · {{ p.prizeLabel }}</template>
						</span>
						<span :class="$style.prizeQty">余 {{ p.remainingQuantity }}/{{ p.totalQuantity }}</span>
					</div>
					<div v-if="lottery.prizes.length > 4" :class="$style.morePrizes">
						还有 {{ lottery.prizes.length - 4 }} 档奖品，进入抽奖页查看全部
					</div>
				</div>
			</div>

			<!-- 参与按钮 -->
			<button
				type="button"
				class="_button"
				:class="$style.enterBtn"
				:disabled="entering"
				@click="onParticipate"
			>
				<span :class="$style.enterBtnShine" aria-hidden="true"></span>
				<i class="ti ti-sparkles"></i>
				<span>{{ entering ? '正在进入…' : '参与抽奖' }}</span>
				<i class="ti ti-arrow-right"></i>
			</button>

			<!-- 底部小的不再显示勾选框 -->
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
	tierIconClass,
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
		// 即使网络瞬断仍放行进入抽奖页（抽奖页挂载后会兜底标记）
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
@keyframes popIn {
	from {
		transform: translateY(22px) scale(0.96);
		opacity: 0;
	}
	to {
		transform: translateY(0) scale(1);
		opacity: 1;
	}
}

@keyframes floatSlow {
	0%, 100% { transform: translateY(0); }
	50% { transform: translateY(-5px); }
}

@keyframes pulseDot {
	0%, 100% { transform: scale(1); opacity: 1; }
	50% { transform: scale(1.45); opacity: 0.45; }
}

@keyframes shineSweep {
	0% { transform: translateX(-140%) skewX(-22deg); }
	35%, 100% { transform: translateX(260%) skewX(-22deg); }
}

.card {
	position: relative;
	margin: auto;
	width: min(92vw, 420px);
	max-height: calc(var(--MI-viewportHeight, 100vh) - 32px);
	overflow-y: auto;
	border-radius: 22px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	box-shadow: 0 22px 60px rgba(0, 0, 0, 0.34);
	animation: popIn 0.34s cubic-bezier(0.22, 1, 0.36, 1);
}

.closeX {
	position: absolute;
	top: 12px;
	right: 12px;
	z-index: 3;
	width: 32px;
	height: 32px;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: rgba(0, 0, 0, 0.14);
	color: var(--MI_THEME-fg);
	font-size: 1.05em;
	transition: background 0.15s ease, transform 0.15s ease;

	&:hover {
		background: rgba(0, 0, 0, 0.24);
		transform: scale(1.06);
	}
}

.hero {
	position: relative;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: 8px;
	padding: 28px 24px 20px;
	background:
		radial-gradient(circle at 50% 0%, rgba(245, 158, 11, 0.24), transparent 65%),
		linear-gradient(155deg, var(--MI_THEME-accentedBg), var(--MI_THEME-panel));
}

.heroGlow {
	position: absolute;
	top: -54px;
	left: 50%;
	transform: translateX(-50%);
	width: 240px;
	height: 140px;
	border-radius: 50%;
	background: radial-gradient(circle, rgba(251, 191, 36, 0.32), transparent 70%);
	pointer-events: none;
}

.sparkleA,
.sparkleB {
	position: absolute;
	pointer-events: none;
	color: #f59e0b;
	opacity: 0.7;
	animation: floatSlow 3.2s ease-in-out infinite;
}

.sparkleA {
	top: 22px;
	left: 28px;
	font-size: 1.25em;
}

.sparkleB {
	bottom: 24px;
	right: 32px;
	font-size: 0.9em;
	color: var(--MI_THEME-accent);
	animation-delay: 1.1s;
}

.liveBadge {
	position: relative;
	z-index: 1;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 4px 12px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 700;
	letter-spacing: 0.04em;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-accent);
	border: 1px solid var(--MI_THEME-divider);
}

.liveDot {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: #f59e0b;
	animation: pulseDot 1.6s ease-in-out infinite;
}

.emblem {
	position: relative;
	z-index: 1;
	margin-top: 4px;
	width: 60px;
	height: 60px;
	border-radius: 18px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.85em;
	color: #fff;
	background: linear-gradient(135deg, #f59e0b, var(--MI_THEME-accent));
	box-shadow: 0 10px 26px rgba(245, 158, 11, 0.34);
	animation: floatSlow 3.6s ease-in-out infinite;
}

.title {
	position: relative;
	z-index: 1;
	margin: 4px 0 0;
	font-size: 1.38em;
	font-weight: 800;
	line-height: 1.3;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.desc {
	position: relative;
	z-index: 1;
	margin: 0;
	font-size: 0.9em;
	line-height: 1.55;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-wrap;
	word-break: break-word;
	max-height: 92px;
	overflow-y: auto;
}

.body {
	padding: 16px 22px 20px;
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.timeBox {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 11px 14px;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
}

.timeRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	font-size: 0.84em;
}

.timeLabel {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	color: var(--MI_THEME-fgTransparentWeak);
	flex-shrink: 0;
}

.timeValue {
	color: var(--MI_THEME-fg);
	font-variant-numeric: tabular-nums;
	text-align: right;
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: 0 2px;
}

.timeNoBreak {
	white-space: nowrap;
}

.countdown {
	font-weight: 800;
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
}

.prizeSection {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.prizeHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-size: 0.84em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.stockSummary {
	font-weight: 600;
	font-size: 0.92em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.prizeList {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.prizeRow {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 11px;
	border-radius: 10px;
	font-size: 0.86em;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
}

.tier1 {
	border-color: rgba(245, 158, 11, 0.45);
	background: linear-gradient(90deg, rgba(245, 158, 11, 0.14), rgba(245, 158, 11, 0.03));

	.prizeTierTag {
		color: #d97706;
		background: rgba(245, 158, 11, 0.18);
	}
}

.tier2 {
	border-color: rgba(139, 92, 246, 0.4);
	background: linear-gradient(90deg, rgba(139, 92, 246, 0.12), rgba(139, 92, 246, 0.03));

	.prizeTierTag {
		color: #7c3aed;
		background: rgba(139, 92, 246, 0.16);
	}
}

.tier3 {
	border-color: rgba(14, 165, 233, 0.36);
	background: linear-gradient(90deg, rgba(14, 165, 233, 0.12), rgba(14, 165, 233, 0.02));

	.prizeTierTag {
		color: #0284c7;
		background: rgba(14, 165, 233, 0.15);
	}
}

.tierOther {
	.prizeTierTag {
		color: var(--MI_THEME-accent);
		background: var(--MI_THEME-accentedBg);
	}
}

.prizeTierTag {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 2px 8px;
	border-radius: 999px;
	font-size: 0.86em;
	font-weight: 700;
	flex-shrink: 0;
}

.prizeAmount {
	flex: 1;
	min-width: 0;
	color: var(--MI_THEME-fg);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.prizeQty {
	font-size: 0.86em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
	flex-shrink: 0;
}

.morePrizes {
	text-align: center;
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	padding-top: 2px;
}

.enterBtn {
	position: relative;
	overflow: hidden;
	width: 100%;
	padding: 13px 18px;
	border-radius: 14px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	font-size: 1.02em;
	font-weight: 800;
	color: var(--MI_THEME-fgOnAccent);
	background: linear-gradient(135deg, var(--MI_THEME-accent), #f59e0b);
	box-shadow: 0 8px 22px rgba(245, 158, 11, 0.28);
	transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;

	&:hover:not(:disabled) {
		transform: translateY(-1px);
		box-shadow: 0 12px 28px rgba(245, 158, 11, 0.36);
	}

	&:disabled {
		opacity: 0.65;
		cursor: wait;
	}
}

.enterBtnShine {
	position: absolute;
	inset: 0;
	width: 42%;
	background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.38), transparent);
	animation: shineSweep 3.2s ease-in-out infinite;
	pointer-events: none;
}

.dontShowRow {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	margin: 0 auto;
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
	.card,
	.sparkleA,
	.sparkleB,
	.liveDot,
	.emblem,
	.enterBtnShine {
		animation: none;
	}
}
</style>
