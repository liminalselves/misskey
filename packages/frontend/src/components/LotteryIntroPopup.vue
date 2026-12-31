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
		<!-- 顶部邀约头图区（呼应 CheckinPopup 视觉权重，克制而具仪式感） -->
		<div :class="$style.hero">
			<div :class="$style.heroAtmosphere" aria-hidden="true"></div>
			<div :class="$style.heroGrid" aria-hidden="true"></div>

			<div :class="$style.topRow">
				<span :class="$style.liveChip">
					<span :class="$style.liveDot"></span>
					<span>额度抽奖</span>
				</span>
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

			<div :class="$style.heroCenter">
				<div :class="$style.emblemRing">
					<div :class="$style.emblemCore">
						<i class="ti ti-gift"></i>
					</div>
				</div>
				<h2 :class="$style.title">{{ lottery.name }}</h2>
				<p v-if="lottery.description" :class="$style.desc">{{ lottery.description }}</p>
			</div>

			<!-- 紧凑分格倒计时条 -->
			<div :class="$style.countdownStrip">
				<span :class="$style.countdownPrefix">距结束</span>
				<div :class="$style.countdownDigits">
					<template v-if="countdownParts.days > 0">
						<span :class="$style.cdPill">{{ countdownParts.daysText }}<em>天</em></span>
					</template>
					<span :class="$style.cdPill">{{ countdownParts.hoursText }}<em>时</em></span>
					<span :class="$style.cdPill">{{ countdownParts.minsText }}<em>分</em></span>
					<span :class="$style.cdPill">{{ countdownParts.secsText }}<em>秒</em></span>
				</div>
			</div>
		</div>

		<!-- 主体：活动时间 + 奖品陈列 + 主行动按钮 + 自定义不再显示勾选框 -->
		<div :class="$style.body">
			<div :class="$style.timeLine">
				<i class="ti ti-calendar-time"></i>
				<span :class="$style.timeRange">
					<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.startsAt) }}</span>
					<span :class="$style.timeSep">至</span>
					<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.endsAt) }}</span>
				</span>
			</div>

			<div :class="$style.prizeVault">
				<div :class="$style.vaultHead">
					<span>奖池设置</span>
					<span :class="$style.stockText">余 {{ lottery.remainingPrizes }} / {{ lottery.totalPrizes }} 份</span>
				</div>

				<div :class="$style.vaultList">
					<div
						v-for="p in previewPrizes"
						:key="p.id"
						:class="[
							$style.prizeRow,
							p.tierOrder <= 1 ? $style.rowTier1 :
							p.tierOrder === 2 ? $style.rowTier2 :
							p.tierOrder === 3 ? $style.rowTier3 :
							$style.rowTierOther,
						]"
					>
						<span :class="$style.prizeBadge">
							<i :class="tierIconClass(p.tierOrder)"></i>
						</span>
						<div :class="$style.prizeInfo">
							<div :class="$style.prizeTop">
								<span :class="$style.tierName">{{ p.tierName }}</span>
								<span :class="$style.prizeVal">
									<b>{{ formatLotteryCredit(p.creditAmount) }}</b> 额度
								</span>
							</div>
							<div v-if="p.prizeLabel" :class="$style.prizeExtra">{{ p.prizeLabel }}</div>
						</div>
						<div :class="$style.prizeQtyCol">
							<span :class="$style.prizeQty">{{ p.remainingQuantity }}/{{ p.totalQuantity }}</span>
							<div :class="$style.miniBar">
								<div
									:class="$style.miniBarFill"
									:style="{ width: `${p.totalQuantity > 0 ? Math.round((p.remainingQuantity / p.totalQuantity) * 100) : 0}%` }"
								></div>
							</div>
						</div>
					</div>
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
				<span :class="$style.enterBtnSheen" aria-hidden="true"></span>
				<span>{{ entering ? '正在进入…' : '参与抽奖' }}</span>
				<i class="ti ti-arrow-right" :class="$style.enterArrow"></i>
			</button>

			<label :class="$style.dontShowRow">
				<input v-model="dontShowAgain" type="checkbox" :class="$style.hiddenCheckbox">
				<span :class="[$style.customCheck, dontShowAgain ? $style.customCheckOn : null]" aria-hidden="true">
					<i v-if="dontShowAgain" class="ti ti-check"></i>
				</span>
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

function pad2(n: number): string {
	return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

const countdownParts = computed(() => {
	const diffSec = Math.max(0, Math.floor((new Date(props.lottery.endsAt).getTime() - nowMs.value) / 1000));
	const days = Math.floor(diffSec / 86400);
	const hours = Math.floor((diffSec % 86400) / 3600);
	const mins = Math.floor((diffSec % 3600) / 60);
	const secs = diffSec % 60;
	return {
		days,
		daysText: pad2(days),
		hoursText: pad2(hours),
		minsText: pad2(mins),
		secsText: pad2(secs),
	};
});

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
@keyframes modalPop {
	from {
		transform: translateY(16px) scale(0.97);
		opacity: 0;
	}
	to {
		transform: translateY(0) scale(1);
		opacity: 1;
	}
}

@keyframes livePulse {
	0%, 100% { box-shadow: 0 0 0 0 currentColor; opacity: 1; }
	50% { box-shadow: 0 0 0 4px transparent; opacity: 0.65; }
}

@keyframes ctaSheen {
	0%, 60% { transform: translateX(-160%) skewX(-24deg); }
	100% { transform: translateX(320%) skewX(-24deg); }
}

.card {
	margin: auto;
	width: min(91vw, 392px);
	max-height: calc(var(--MI-viewportHeight, 100vh) - 28px);
	overflow-y: auto;
	border-radius: 20px;
	background: var(--MI_THEME-panel);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 10%, var(--MI_THEME-divider));
	box-shadow:
		0 24px 64px rgba(0, 0, 0, 0.36),
		inset 0 1px 0 rgba(255, 255, 255, 0.08);
	animation: modalPop 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

/* 顶部邀约头图 */
.hero {
	position: relative;
	overflow: hidden;
	padding: 16px 18px 16px;
	display: flex;
	flex-direction: column;
	gap: 12px;
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.heroAtmosphere {
	position: absolute;
	inset: 0;
	pointer-events: none;
	background:
		radial-gradient(ellipse 95% 88% at 50% -10%, color-mix(in srgb, var(--MI_THEME-accent) 22%, transparent), transparent 68%),
		radial-gradient(ellipse 60% 70% at 95% 100%, rgba(245, 196, 81, 0.1), transparent 70%);
}

.heroGrid {
	position: absolute;
	inset: 0;
	pointer-events: none;
	opacity: 0.045;
	background-image:
		linear-gradient(to right, var(--MI_THEME-fg) 1px, transparent 1px),
		linear-gradient(to bottom, var(--MI_THEME-fg) 1px, transparent 1px);
	background-size: 24px 24px;
	mask-image: radial-gradient(ellipse 85% 90% at 50% 15%, #000 10%, transparent 75%);
}

.topRow {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.liveChip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 3px 10px;
	border-radius: 999px;
	font-size: 0.76em;
	font-weight: 700;
	color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 13%, var(--MI_THEME-panel));
	border: 1px solid color-mix(in srgb, var(--MI_THEME-accent) 26%, transparent);
}

.liveDot {
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: currentColor;
	animation: livePulse 2.2s ease-in-out infinite;
}

.closeBtn {
	width: 30px;
	height: 30px;
	border-radius: 50%;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	color: var(--MI_THEME-fgTransparentWeak);
	background: color-mix(in srgb, var(--MI_THEME-bg) 55%, transparent);
	font-size: 1.02em;
	transition: background-color 0.15s ease, color 0.15s ease;

	&:hover {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-fg);
	}
}

.heroCenter {
	position: relative;
	z-index: 1;
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: 7px;
	padding: 2px 4px 0;
}

.emblemRing {
	width: 60px;
	height: 60px;
	border-radius: 50%;
	padding: 4px;
	background: linear-gradient(
		145deg,
		color-mix(in srgb, var(--MI_THEME-accent) 34%, transparent),
		rgba(245, 196, 81, 0.24)
	);
	box-shadow: 0 8px 24px color-mix(in srgb, var(--MI_THEME-accent) 22%, transparent);
	display: flex;
	align-items: center;
	justify-content: center;
	margin-bottom: 2px;
}

.emblemCore {
	width: 100%;
	height: 100%;
	border-radius: 50%;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.5em;
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.34);
}

.title {
	margin: 0;
	font-size: 1.36em;
	font-weight: 800;
	line-height: 1.28;
	letter-spacing: -0.02em;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.desc {
	margin: 0;
	font-size: 0.88em;
	line-height: 1.55;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-wrap;
	word-break: break-word;
	max-height: 76px;
	overflow-y: auto;
}

.countdownStrip {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding-top: 2px;
}

.countdownPrefix {
	font-size: 0.75em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
}

.countdownDigits {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-variant-numeric: tabular-nums;
}

.cdPill {
	display: inline-flex;
	align-items: baseline;
	gap: 2px;
	padding: 3px 7px;
	border-radius: 7px;
	font-size: 0.84em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
	background: color-mix(in srgb, var(--MI_THEME-bg) 82%, var(--MI_THEME-panel));
	border: 1px solid var(--MI_THEME-divider);

	> em {
		font-style: normal;
		font-size: 0.78em;
		font-weight: 600;
		color: var(--MI_THEME-fgTransparentWeak);
	}
}

/* 主体 */
.body {
	padding: 14px 20px 18px;
	display: flex;
	flex-direction: column;
	gap: 13px;
}

.timeLine {
	display: flex;
	align-items: flex-start;
	justify-content: center;
	gap: 6px;
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;

	> i {
		margin-top: 2px;
		flex-shrink: 0;
		opacity: 0.75;
	}
}

.timeRange {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 0 5px;
}

.timeSep {
	opacity: 0.6;
}

.noBreak {
	white-space: nowrap;
}

.prizeVault {
	border-radius: 13px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	overflow: hidden;
}

.vaultHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 9px 13px;
	font-size: 0.77em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
	border-bottom: 1px solid var(--MI_THEME-divider);
}

.stockText {
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
}

.vaultList {
	display: flex;
	flex-direction: column;
}

.prizeRow {
	--row-accent: var(--MI_THEME-accent);
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 13px;
	border-bottom: 1px solid var(--MI_THEME-divider);

	&:last-child {
		border-bottom: none;
	}
}

.rowTier1 {
	--row-accent: #f0b429;
	background: linear-gradient(90deg, rgba(245, 196, 81, 0.08), transparent 68%);
}

.rowTier2 { --row-accent: #9b6dff; }
.rowTier3 { --row-accent: #38bdf8; }
.rowTierOther { --row-accent: var(--MI_THEME-accent); }

.prizeBadge {
	width: 28px;
	height: 28px;
	border-radius: 8px;
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	font-size: 0.92em;
	color: var(--row-accent);
	background: color-mix(in srgb, var(--row-accent) 15%, transparent);
	border: 1px solid color-mix(in srgb, var(--row-accent) 28%, transparent);
}

.prizeInfo {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 1px;
}

.prizeTop {
	display: flex;
	align-items: baseline;
	gap: 7px;
	flex-wrap: wrap;
}

.tierName {
	font-size: 0.84em;
	font-weight: 800;
	color: var(--row-accent);
}

.prizeVal {
	font-size: 0.88em;
	color: var(--MI_THEME-fg);
	font-variant-numeric: tabular-nums;

	> b {
		font-size: 1.08em;
	}
}

.prizeExtra {
	font-size: 0.74em;
	color: var(--MI_THEME-fgTransparentWeak);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.prizeQtyCol {
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 4px;
	min-width: 44px;
}

.prizeQty {
	font-size: 0.76em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.miniBar {
	width: 42px;
	height: 3.5px;
	border-radius: 999px;
	background: var(--MI_THEME-divider);
	overflow: hidden;
}

.miniBarFill {
	height: 100%;
	border-radius: 999px;
	background: var(--row-accent);
}

.moreHint {
	padding: 8px 12px;
	text-align: center;
	font-size: 0.76em;
	color: var(--MI_THEME-fgTransparentWeak);
	border-top: 1px solid var(--MI_THEME-divider);
}

.enterBtn {
	position: relative;
	overflow: hidden;
	width: 100%;
	height: 46px;
	border-radius: 13px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-size: 0.98em;
	font-weight: 800;
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.34),
		0 8px 20px color-mix(in srgb, var(--MI_THEME-accent) 30%, transparent);
	transition: transform 0.14s ease, box-shadow 0.2s ease, opacity 0.15s ease;

	&:hover:not(:disabled) {
		transform: translateY(-1px);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.42),
			0 10px 24px color-mix(in srgb, var(--MI_THEME-accent) 38%, transparent);

		.enterArrow {
			transform: translateX(3px);
		}
	}

	&:active:not(:disabled) {
		transform: scale(0.985);
	}

	&:disabled {
		opacity: 0.65;
		cursor: wait;
	}
}

.enterBtnSheen {
	position: absolute;
	inset: 0;
	width: 36%;
	background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.28), transparent);
	animation: ctaSheen 4s ease-in-out infinite;
	pointer-events: none;
}

.enterArrow {
	transition: transform 0.16s ease;
}

/* 自定义精致勾选框 */
.dontShowRow {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
	margin: -2px auto 0;
	padding: 5px 10px;
	border-radius: 8px;
	font-size: 0.82em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	cursor: pointer;
	user-select: none;
	transition: color 0.15s ease, background-color 0.15s ease;

	&:hover {
		color: var(--MI_THEME-fg);
		background: color-mix(in srgb, var(--MI_THEME-fg) 4%, transparent);
	}
}

.hiddenCheckbox {
	position: absolute;
	opacity: 0;
	width: 1px;
	height: 1px;
	pointer-events: none;

	&:focus-visible + .customCheck {
		outline: 2px solid var(--MI_THEME-accent);
		outline-offset: 2px;
	}
}

.customCheck {
	width: 16px;
	height: 16px;
	border-radius: 5px;
	border: 1.5px solid color-mix(in srgb, var(--MI_THEME-fg) 26%, var(--MI_THEME-divider));
	background: var(--MI_THEME-bg);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	font-size: 0.82em;
	color: var(--MI_THEME-fgOnAccent);
	transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
}

.customCheckOn {
	background: var(--MI_THEME-accent);
	border-color: var(--MI_THEME-accent);
	transform: scale(1.04);
}

@media (prefers-reduced-motion: reduce) {
	.card,
	.liveDot,
	.enterBtnSheen {
		animation: none;
	}
}
</style>
