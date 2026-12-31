<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer" style="--MI_SPACER-w: 780px;">
		<MkLoading v-if="loading && !lottery"/>
		<MkResult v-else-if="loadError && !lottery" type="error" :text="loadError">
			<MkButton primary rounded @click="loadDetail(true)"><i class="ti ti-refresh"></i> 重试</MkButton>
		</MkResult>

		<div v-else-if="lottery" :class="$style.page" class="_gaps_m">
			<!-- 活动信息头卡（仿 checkin.vue 原生双栏结构） -->
			<section v-panel :class="$style.headerCard">
				<div :class="$style.topBar">
					<button type="button" class="_button" :class="$style.backLink" @click="goBackList">
						<i class="ti ti-arrow-left"></i>
						<span>全部抽奖</span>
					</button>
					<span
						:class="[
							$style.statusBadge,
							lottery.status === 'active' && lottery.remainingPrizes > 0 ? $style.statusActive :
							lottery.status === 'scheduled' ? $style.statusScheduled :
							lottery.status === 'stopped' ? $style.statusStopped :
							$style.statusEnded,
						]"
					>
						<span v-if="lottery.status === 'active' && lottery.remainingPrizes > 0" :class="$style.statusDot"></span>
						{{ lotteryStatusLabel(lottery.status, lottery.remainingPrizes) }}
					</span>
				</div>

				<div :class="$style.headerMain">
					<div :class="$style.headerInfo">
						<h1 :class="$style.title">{{ lottery.name }}</h1>
						<p v-if="lottery.description" :class="$style.desc">{{ lottery.description }}</p>
						<div :class="$style.timeRow">
							<i class="ti ti-clock"></i>
							<span :class="$style.timeText">
								<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.startsAt) }}</span>
								<span> ～ </span>
								<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.endsAt) }}</span>
							</span>
						</div>
					</div>

					<div :class="$style.countdownBox">
						<span :class="$style.countdownLabel">
							{{ lottery.status === 'active' ? '距结束' : lottery.status === 'scheduled' ? '距开始' : '活动状态' }}
						</span>
						<span :class="$style.countdownVal">
							{{ lottery.status === 'active' ? countdownToEnd : lottery.status === 'scheduled' ? countdownToStart : lotteryStatusLabel(lottery.status, lottery.remainingPrizes) }}
						</span>
						<span :class="$style.countdownSub">余 {{ lottery.remainingPrizes }}/{{ lottery.totalPrizes }} 份 · {{ lottery.winnerCount }} 人中奖</span>
					</div>
				</div>
			</section>

			<!-- 核心抽奖舞台：实时中奖弹幕 + 横卷抽奖机 + 开奖结果 -->
			<section v-panel :class="$style.stageCard">
				<canvas ref="confettiCanvas" :class="$style.confettiCanvas" aria-hidden="true"></canvas>

				<!-- 实时中奖弹幕条 -->
				<div :class="$style.danmakuBox" aria-label="实时中奖弹幕">
					<div v-if="recentWinners.length === 0" :class="$style.danmakuEmpty">
						<i class="ti ti-broadcast"></i>
						<span>暂无中奖记录，开奖后将在此实时滚动展示</span>
					</div>
					<div v-else :class="$style.danmakuViewport">
						<div
							v-for="(lane, laneIdx) in danmakuLanes"
							:key="laneIdx"
							:class="[$style.danmakuLane, laneIdx === 2 ? $style.danmakuLaneDesktopOnly : null]"
						>
							<div
								v-if="lane.length > 0"
								:class="[
									$style.danmakuTrack,
									laneIdx === 0 ? $style.trackSpeedA : laneIdx === 1 ? $style.trackSpeedB : $style.trackSpeedC,
								]"
							>
								<div v-for="dup in 2" :key="dup" :class="$style.danmakuGroup">
									<div
										v-for="item in lane"
										:key="`${dup}-${item.id}`"
										:class="[
											$style.danmakuItem,
											item.tierOrder <= 1 ? $style.bulletTier1 :
											item.tierOrder === 2 ? $style.bulletTier2 :
											item.tierOrder === 3 ? $style.bulletTier3 :
											$style.bulletTierOther,
											item.isMine ? $style.bulletMine : null,
										]"
									>
										<span v-if="item.tierOrder <= 1" :class="$style.bulletSheen" aria-hidden="true"></span>
										<MkAvatar v-if="item.user" :user="item.user" :class="$style.bulletAvatar" :disablePreview="true"/>
										<span v-else :class="$style.bulletAvatarFallback"><i class="ti ti-user"></i></span>
										<span :class="$style.bulletUser">{{ displayWinnerName(item.user) }}</span>
										<span :class="$style.bulletTier">
											<i :class="tierIconClass(item.tierOrder)"></i>
											{{ item.tierName }}
										</span>
										<span :class="$style.bulletCredit">+{{ formatLotteryCredit(item.creditAmount) }}</span>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>

				<!-- 滚轮抽奖机 -->
				<div ref="reelViewportEl" :class="[$style.reelViewport, isSpinning ? $style.reelViewportSpinning : null]">
					<div :class="[$style.reelPointerTop, isSpinning ? $style.pointerActive : null]" aria-hidden="true">
						<i class="ti ti-caret-down-filled"></i>
					</div>
					<div :class="[$style.reelPointerBottom, isSpinning ? $style.pointerActive : null]" aria-hidden="true">
						<i class="ti ti-caret-up-filled"></i>
					</div>
					<div :class="[$style.reelCenterFrame, isSpinning ? $style.reelCenterFrameSpinning : null]" aria-hidden="true"></div>
					<div :class="$style.reelMaskLeft" aria-hidden="true"></div>
					<div :class="$style.reelMaskRight" aria-hidden="true"></div>

					<div
						ref="reelStripEl"
						:class="[$style.reelStrip, reelTransitioning ? $style.reelStripAnimating : null]"
						:style="{ transform: `translate3d(${reelTranslateX}px, 0, 0)` }"
					>
						<div
							v-for="(card, idx) in reelCards"
							:key="card.key"
							:class="[
								$style.ticketCard,
								card.tierOrder <= 1 ? $style.ticketTier1 :
								card.tierOrder === 2 ? $style.ticketTier2 :
								card.tierOrder === 3 ? $style.ticketTier3 :
								$style.ticketTierOther,
								landedCardIndex === idx ? $style.ticketWinner : null,
							]"
						>
							<span :class="$style.ticketTopBar" aria-hidden="true"></span>
							<span :class="$style.ticketTier">
								<i :class="tierIconClass(card.tierOrder)"></i>
								{{ card.tierName }}
							</span>
							<span :class="$style.ticketAmount">{{ formatLotteryCredit(card.creditAmount) }}</span>
							<span :class="$style.ticketUnit">额度</span>
						</div>
					</div>
				</div>

				<!-- 中奖揭晓卡 -->
				<div
					v-if="revealedWin && !isSpinning"
					:class="[
						$style.resultCard,
						revealedWin.tierOrder <= 1 ? $style.resultTier1 :
						revealedWin.tierOrder === 2 ? $style.resultTier2 :
						revealedWin.tierOrder === 3 ? $style.resultTier3 :
						$style.resultTierOther,
					]"
				>
					<div :class="$style.resultLeft">
						<div :class="$style.resultTierRow">
							<span :class="$style.resultTierTag">
								<i :class="tierIconClass(revealedWin.tierOrder)"></i>
								{{ revealedWin.tierName }}
							</span>
							<span v-if="justWon" :class="$style.resultJustWon">已入账</span>
						</div>
						<div :class="$style.resultAmountLine">
							<span :class="$style.resultAmount">+{{ formatLotteryCredit(revealedWin.creditAmount) }}</span>
							<span :class="$style.resultUnit">额度奖励</span>
						</div>
						<div :class="$style.resultReceipt">
							类型：奖励 · 原因：{{ lottery.name }}
							<template v-if="revealedWin.prizeLabel"> · {{ revealedWin.prizeLabel }}</template>
							<template v-if="latestBalance != null"> · 当前余额 {{ latestBalance.toFixed(2) }}</template>
						</div>
					</div>
					<div :class="$style.resultActions">
						<MkButton small rounded @click="goMyStats"><i class="ti ti-receipt"></i> 查看明细</MkButton>
						<MkButton small rounded @click="fireConfetti(revealedWin.tierOrder)"><i class="ti ti-confetti"></i> 撒花</MkButton>
					</div>
				</div>

				<!-- 抽奖按钮或不可抽提示 -->
				<div v-else :class="$style.drawBar">
					<button
						v-if="canDrawNow"
						type="button"
						class="_button"
						:class="[$style.drawBtn, isSpinning ? $style.drawBtnSpinning : null]"
						:disabled="isSpinning || drawPending"
						@click="startDraw"
					>
						<i v-if="isSpinning" class="ti ti-loader-2" :class="$style.spinIcon"></i>
						<i v-else class="ti ti-gift"></i>
						<span>{{ isSpinning ? '正在开奖…' : '开始抽奖' }}</span>
					</button>
					<div v-else :class="$style.unavailableNotice">
						<i class="ti ti-info-circle"></i>
						<span v-if="lottery.status === 'scheduled'">活动将于 {{ formatLotteryDateTime(lottery.startsAt) }} 开启</span>
						<span v-else-if="lottery.status === 'stopped'">本场抽奖已由管理员提前停止</span>
						<span v-else-if="lottery.status === 'ended'">本场抽奖已结束</span>
						<span v-else-if="lottery.remainingPrizes <= 0">本场奖品已全部抽完</span>
					</div>
					<span v-if="canDrawNow" :class="$style.drawHint">每人限抽 1 次 · 抽中后额度将作为「奖励」自动发放</span>
				</div>
			</section>

			<!-- 奖品等级与余量 -->
			<section v-panel :class="$style.sectionCard">
				<div :class="$style.sectionHead">
					<h2 :class="$style.sectionTitle">奖品设置</h2>
					<span :class="$style.sectionMeta">{{ lottery.prizes.length }} 档 · 余 {{ lottery.remainingPrizes }}/{{ lottery.totalPrizes }} 份</span>
				</div>

				<div :class="$style.prizeRows">
					<div
						v-for="p in lottery.prizes"
						:key="p.id"
						:class="[$style.prizeItem, p.remainingQuantity === 0 ? $style.prizeSoldOut : null]"
					>
						<span
							:class="[
								$style.prizeSideBar,
								p.tierOrder <= 1 ? $style.barTier1 :
								p.tierOrder === 2 ? $style.barTier2 :
								p.tierOrder === 3 ? $style.barTier3 :
								$style.barTierOther,
							]"
						></span>
						<div :class="$style.prizeItemBody">
							<div :class="$style.prizeItemTop">
								<div :class="$style.prizeItemTitle">
									<span
										:class="[
											$style.prizeTierText,
											p.tierOrder <= 1 ? $style.textTier1 :
											p.tierOrder === 2 ? $style.textTier2 :
											p.tierOrder === 3 ? $style.textTier3 :
											$style.textTierOther,
										]"
									>{{ p.tierName }}</span>
									<span :class="$style.prizeAmountText"><b>{{ formatLotteryCredit(p.creditAmount) }}</b> 额度</span>
									<span v-if="p.prizeLabel" :class="$style.prizeExtraLabel">{{ p.prizeLabel }}</span>
								</div>
								<div :class="$style.prizeItemStats">
									<span>余 {{ p.remainingQuantity }}/{{ p.totalQuantity }}</span>
									<span v-if="lottery.status === 'active' && lottery.remainingPrizes > 0 && p.remainingQuantity > 0" :class="$style.prizeProb">
										{{ ((p.remainingQuantity / lottery.remainingPrizes) * 100).toFixed(1) }}%
									</span>
									<span v-else-if="p.remainingQuantity === 0" :class="$style.prizeProb">已抽完</span>
								</div>
							</div>
							<div :class="$style.progressTrack">
								<div
									:class="[
										$style.progressFill,
										p.tierOrder <= 1 ? $style.barTier1 :
										p.tierOrder === 2 ? $style.barTier2 :
										p.tierOrder === 3 ? $style.barTier3 :
										$style.barTierOther,
									]"
									:style="{ width: `${p.totalQuantity > 0 ? Math.round((p.remainingQuantity / p.totalQuantity) * 100) : 0}%` }"
								></div>
							</div>
						</div>
					</div>
				</div>
			</section>

			<!-- 中奖名单 -->
			<section v-panel :class="$style.sectionCard">
				<div :class="$style.sectionHead">
					<h2 :class="$style.sectionTitle">中奖名单</h2>
					<div :class="$style.segControl" role="tablist">
						<button
							type="button"
							class="_button"
							:class="[$style.segBtn, winnerTierFilter === null ? $style.segBtnActive : null]"
							@click="winnerTierFilter = null"
						>全部 ({{ recentWinners.length }})</button>
						<button
							v-for="t in distinctTiers"
							:key="t.tierOrder"
							type="button"
							class="_button"
							:class="[$style.segBtn, winnerTierFilter === t.tierOrder ? $style.segBtnActive : null]"
							@click="winnerTierFilter = t.tierOrder"
						>{{ t.tierName }}</button>
					</div>
				</div>

				<div v-if="filteredWinners.length === 0" :class="$style.emptyList">暂无中奖记录</div>
				<div v-else :class="$style.winnerList">
					<div
						v-for="w in filteredWinners"
						:key="w.id"
						:class="[$style.winnerRow, w.user?.id === $i?.id ? $style.winnerRowMine : null]"
					>
						<MkAvatar v-if="w.user" :user="w.user" :class="$style.winnerAvatar" link preview/>
						<div v-else :class="$style.winnerAvatarFallback"><i class="ti ti-user"></i></div>
						<div :class="$style.winnerInfo">
							<div :class="$style.winnerNameRow">
								<MkUserName v-if="w.user" :user="w.user" :nowrap="false"/>
								<span v-else>神秘用户</span>
								<span v-if="w.user?.id === $i?.id" :class="$style.meTag">我</span>
							</div>
							<div :class="$style.winnerTime"><MkTime :time="w.drawnAt" mode="relative"/></div>
						</div>
						<div :class="$style.winnerRight">
							<span
								:class="[
									$style.winnerTierText,
									w.tierOrder <= 1 ? $style.textTier1 :
									w.tierOrder === 2 ? $style.textTier2 :
									w.tierOrder === 3 ? $style.textTier3 :
									$style.textTierOther,
								]"
							>{{ w.tierName }}</span>
							<span :class="$style.winnerCredit">+{{ formatLotteryCredit(w.creditAmount) }}</span>
						</div>
					</div>
				</div>
			</section>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkAvatar from '@/components/global/MkAvatar.vue';
import MkUserName from '@/components/global/MkUserName.vue';
import MkTime from '@/components/global/MkTime.vue';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { $i } from '@/i.js';
import * as os from '@/os.js';
import { formatApiError } from '@/utility/misskey-api.js';
import {
	displayWinnerName,
	formatLotteryCountdown,
	formatLotteryCredit,
	formatLotteryDateTime,
	lotteryApi,
	lotteryStatusLabel,
	setLotterySpinningState,
	tierIconClass,
} from '@/utility/agent-lottery.js';
import type {
	LotteryPrize,
	LotteryWinner,
	PublicLottery,
} from '@/utility/agent-lottery.js';

const props = defineProps<{
	lotteryId: string;
}>();

const router = useRouter();
const lottery = ref<PublicLottery | null>(null);
const recentWinners = ref<LotteryWinner[]>([]);
const loading = ref(false);
const loadError = ref<string | null>(null);
const winnerTierFilter = ref<number | null>(null);

const drawPending = ref(false);
const isSpinning = ref(false);
const justWon = ref(false);
const latestBalance = ref<number | null>(null);

const clockOffsetMs = ref(0);
const nowMs = ref(Date.now());
let tickTimer: number | null = null;
let pollTimer: number | null = null;
let spinFinishTimer: number | null = null;
let resizeObserver: ResizeObserver | null = null;
let loadSeq = 0;

type ReelCard = {
	key: string;
	prizeId: string;
	tierOrder: number;
	tierName: string;
	creditAmount: number;
};

const REEL_LANDING_INDEX = 28;
const REEL_TOTAL_CARDS = 35;

const reelViewportEl = useTemplateRef('reelViewportEl');
const reelStripEl = useTemplateRef('reelStripEl');
const confettiCanvas = useTemplateRef('confettiCanvas');
const reelCards = ref<ReelCard[]>([]);
const reelTranslateX = ref(0);
const reelTransitioning = ref(false);
const landedCardIndex = ref<number | null>(null);
let activeCenterIndex = 0;

type ConfettiParticle = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	color: string;
	rot: number;
	vRot: number;
	alpha: number;
	shape: 'rect' | 'circle';
};
let confettiRaf: number | null = null;
let confettiParticles: ConfettiParticle[] = [];

definePage(() => ({
	title: lottery.value ? lottery.value.name : '额度抽奖',
	icon: 'ti ti-gift',
}));

const countdownToEnd = computed(() => lottery.value ? formatLotteryCountdown(lottery.value.endsAt, nowMs.value) : '00:00:00');
const countdownToStart = computed(() => lottery.value ? formatLotteryCountdown(lottery.value.startsAt, nowMs.value) : '00:00:00');

const revealedWin = computed(() => {
	const entry = lottery.value?.myEntry;
	if (!entry?.drawnAt || entry.creditAmount == null) return null;
	return {
		drawnAt: entry.drawnAt,
		tierOrder: entry.tierOrder ?? 99,
		tierName: entry.tierName ?? '奖品',
		prizeLabel: entry.prizeLabel,
		creditAmount: entry.creditAmount,
	};
});

const canDrawNow = computed(() => {
	const l = lottery.value;
	if (!l) return false;
	return l.status === 'active' && l.remainingPrizes > 0 && l.myEntry?.drawnAt == null;
});

const distinctTiers = computed(() => {
	const seen = new Map<number, string>();
	for (const p of lottery.value?.prizes ?? []) {
		if (!seen.has(p.tierOrder)) seen.set(p.tierOrder, p.tierName);
	}
	return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([tierOrder, tierName]) => ({ tierOrder, tierName }));
});

const filteredWinners = computed(() => {
	if (winnerTierFilter.value == null) return recentWinners.value;
	return recentWinners.value.filter(w => w.tierOrder === winnerTierFilter.value);
});

type DanmakuItem = LotteryWinner & { isMine: boolean };

const danmakuLanes = computed<DanmakuItem[][]>(() => {
	const lanes: DanmakuItem[][] = [[], [], []];
	const list = recentWinners.value;
	if (list.length === 0) return lanes;

	// 先按条数分轨，再为每条非空轨错位补足至少 4 条以保证无缝循环且各轨不同步重复
	list.forEach((w, idx) => {
		lanes[idx % 3].push({
			...w,
			isMine: Boolean($i && w.user?.id === $i.id),
		});
	});

	return lanes.map((lane, laneIdx) => {
		const source = lane.length > 0 ? lane : list.map(w => ({ ...w, isMine: Boolean($i && w.user?.id === $i.id) }));
		const offset = laneIdx % source.length;
		const rotated = [...source.slice(offset), ...source.slice(0, offset)];
		const targetLen = Math.max(4, rotated.length);
		return Array.from({ length: targetLen }, (_, i) => {
			const item = rotated[i % rotated.length];
			return { ...item, id: `${laneIdx}-${i}-${item.id}` };
		});
	});
});

function computeCenterTranslateX(cardIndex: number): number {
	const vpWidth = reelViewportEl.value?.clientWidth ?? 600;
	const stripEl = reelStripEl.value;
	const targetCard = stripEl?.children.item(cardIndex) as HTMLElement | null;
	if (targetCard && targetCard.offsetWidth > 0) {
		return Math.round(vpWidth / 2 - (targetCard.offsetLeft + targetCard.offsetWidth / 2));
	}
	return Math.round(vpWidth / 2 - (cardIndex * 146 + 68));
}

async function buildIdleReel(prizes: LotteryPrize[]) {
	if (prizes.length === 0) {
		reelCards.value = [];
		return;
	}
	const cards: ReelCard[] = [];
	const total = Math.max(15, prizes.length * 5);
	const myWin = lottery.value?.myEntry?.drawnAt ? lottery.value.myEntry : null;
	const centerIdx = Math.floor(total / 2);

	for (let i = 0; i < total; i++) {
		if (myWin && i === centerIdx) {
			cards.push({
				key: `idle-win-${i}-${myWin.prizeId ?? 'won'}`,
				prizeId: myWin.prizeId ?? 'won',
				tierOrder: myWin.tierOrder ?? 99,
				tierName: myWin.tierName ?? '奖品',
				creditAmount: myWin.creditAmount ?? 0,
			});
		} else {
			const p = prizes[i % prizes.length];
			cards.push({
				key: `idle-${i}-${p.id}`,
				prizeId: p.id,
				tierOrder: p.tierOrder,
				tierName: p.tierName,
				creditAmount: p.creditAmount,
			});
		}
	}
	reelCards.value = cards;
	reelTransitioning.value = false;
	landedCardIndex.value = myWin ? centerIdx : null;
	activeCenterIndex = centerIdx;
	await nextTick();
	reelTranslateX.value = computeCenterTranslateX(centerIdx);
}

function buildSpinReel(prizes: LotteryPrize[], win: { prizeId: string; tierOrder: number; tierName: string; creditAmount: number }) {
	const pool = prizes.length > 0
		? prizes
		: [{ id: win.prizeId, tierOrder: win.tierOrder, tierName: win.tierName, creditAmount: win.creditAmount }];
	const cards: ReelCard[] = [];
	for (let i = 0; i < REEL_TOTAL_CARDS; i++) {
		if (i === REEL_LANDING_INDEX) {
			cards.push({
				key: `spin-win-${i}-${win.prizeId}`,
				prizeId: win.prizeId,
				tierOrder: win.tierOrder,
				tierName: win.tierName,
				creditAmount: win.creditAmount,
			});
		} else {
			const picked = (i === REEL_LANDING_INDEX - 1 || i === REEL_LANDING_INDEX + 1)
				? pool[0]
				: pool[Math.floor(Math.random() * pool.length)];
			cards.push({
				key: `spin-${i}-${picked.id}-${Math.random().toString(36).slice(2, 6)}`,
				prizeId: picked.id,
				tierOrder: picked.tierOrder,
				tierName: picked.tierName,
				creditAmount: picked.creditAmount,
			});
		}
	}
	return cards;
}

function fireConfetti(tierOrder: number) {
	if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
	const canvas = confettiCanvas.value;
	if (!canvas) return;
	const rect = canvas.getBoundingClientRect();
	if (rect.width <= 0 || rect.height <= 0) return;

	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	canvas.width = Math.round(rect.width * dpr);
	canvas.height = Math.round(rect.height * dpr);
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	const palettes: Record<number, string[]> = {
		1: ['#e5a00d', '#fbbf24', '#fde68a', '#f59e0b', '#ffffff'],
		2: ['#9366f9', '#a78bfa', '#c084fc', '#e879f9', '#fde68a'],
		3: ['#2b9ae3', '#38bdf8', '#7dd3fc', '#60a5fa', '#ffffff'],
	};
	const colors = palettes[tierOrder] ?? ['#34d399', '#fbbf24', '#60a5fa', '#ffffff'];
	const count = tierOrder <= 1 ? 96 : tierOrder === 2 ? 72 : 52;
	const originX = rect.width / 2;
	const originY = rect.height * 0.48;

	for (let i = 0; i < count; i++) {
		const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
		const speed = 3.2 + Math.random() * (tierOrder <= 1 ? 7.8 : 6.0);
		confettiParticles.push({
			x: originX + (Math.random() - 0.5) * 32,
			y: originY + (Math.random() - 0.5) * 16,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed - 1.2,
			size: 4.5 + Math.random() * 5,
			color: colors[i % colors.length],
			rot: Math.random() * Math.PI * 2,
			vRot: (Math.random() - 0.5) * 0.24,
			alpha: 1,
			shape: Math.random() > 0.35 ? 'rect' : 'circle',
		});
	}

	if (confettiRaf != null) return;
	const render = () => {
		ctx.save();
		ctx.scale(dpr, dpr);
		ctx.clearRect(0, 0, rect.width, rect.height);
		for (const p of confettiParticles) {
			p.x += p.vx;
			p.y += p.vy;
			p.vy += 0.16;
			p.vx *= 0.99;
			p.rot += p.vRot;
			p.alpha -= 0.013;
			if (p.alpha <= 0) continue;
			ctx.save();
			ctx.globalAlpha = Math.max(0, p.alpha);
			ctx.translate(p.x, p.y);
			ctx.rotate(p.rot);
			ctx.fillStyle = p.color;
			if (p.shape === 'rect') {
				ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
			} else {
				ctx.beginPath();
				ctx.arc(0, 0, p.size * 0.38, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
		}
		ctx.restore();
		confettiParticles = confettiParticles.filter(p => p.alpha > 0 && p.y < rect.height + 40);
		if (confettiParticles.length > 0) {
			confettiRaf = window.requestAnimationFrame(render);
		} else {
			confettiRaf = null;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
		}
	};
	confettiRaf = window.requestAnimationFrame(render);
}

async function loadDetail(showLoading = false) {
	const seq = ++loadSeq;
	if (showLoading) loading.value = true;
	loadError.value = null;
	try {
		const res = await lotteryApi.show(props.lotteryId);
		if (seq !== loadSeq) return;
		lottery.value = res.lottery;
		recentWinners.value = res.recentWinners;
		clockOffsetMs.value = new Date(res.serverNow).getTime() - Date.now();
		nowMs.value = Date.now() + clockOffsetMs.value;

		if (res.lottery.status === 'active' && !res.lottery.myEntry?.enteredAt) {
			void lotteryApi.enter(res.lottery.id).catch(() => {});
		}

		if (!isSpinning.value && reelCards.value.length === 0) {
			await nextTick();
			await buildIdleReel(res.lottery.prizes);
		}
	} catch (err) {
		if (seq !== loadSeq) return;
		loadError.value = formatApiError(err);
	} finally {
		if (seq === loadSeq) loading.value = false;
	}
}

async function startDraw() {
	if (!lottery.value || isSpinning.value || drawPending.value) return;
	drawPending.value = true;
	setLotterySpinningState(true);
	try {
		const res = await lotteryApi.draw(lottery.value.id);
		const win = res.winner;
		latestBalance.value = res.newBalance;

		const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
		const prizes = lottery.value.prizes;
		const cards = buildSpinReel(prizes, win);

		isSpinning.value = true;
		landedCardIndex.value = null;
		activeCenterIndex = REEL_LANDING_INDEX;
		reelTransitioning.value = false;
		reelCards.value = cards;
		reelTranslateX.value = 0;

		await nextTick();
		const targetX = computeCenterTranslateX(REEL_LANDING_INDEX);

		if (reducedMotion) {
			reelTranslateX.value = targetX;
			finishDrawReveal(win, res.remainingPrizes);
		} else {
			window.requestAnimationFrame(() => {
				window.requestAnimationFrame(() => {
					reelTransitioning.value = true;
					reelTranslateX.value = targetX;
				});
			});
			spinFinishTimer = window.setTimeout(() => {
				finishDrawReveal(win, res.remainingPrizes);
			}, 3250);
		}
	} catch (err) {
		setLotterySpinningState(false);
		os.alert({
			type: 'error',
			text: formatApiError(err),
		});
		void loadDetail(false);
	} finally {
		drawPending.value = false;
	}
}

function finishDrawReveal(
	win: {
		id: string;
		drawnAt: string;
		prizeId: string;
		tierOrder: number;
		tierName: string;
		prizeLabel: string | null;
		creditAmount: number;
	},
	remainingPrizes: number,
) {
	isSpinning.value = false;
	reelTransitioning.value = false;
	landedCardIndex.value = REEL_LANDING_INDEX;
	justWon.value = true;

	if (lottery.value) {
		lottery.value = {
			...lottery.value,
			remainingPrizes,
			winnerCount: lottery.value.winnerCount + 1,
			prizes: lottery.value.prizes.map(p => p.id === win.prizeId
				? { ...p, remainingQuantity: Math.max(0, p.remainingQuantity - 1), drawnQuantity: p.drawnQuantity + 1 }
				: p),
			myEntry: {
				enteredAt: lottery.value.myEntry?.enteredAt ?? win.drawnAt,
				dismissedAt: lottery.value.myEntry?.dismissedAt ?? null,
				drawnAt: win.drawnAt,
				prizeId: win.prizeId,
				tierOrder: win.tierOrder,
				tierName: win.tierName,
				prizeLabel: win.prizeLabel,
				creditAmount: win.creditAmount,
			},
		};
	}

	if ($i) {
		const alreadyIn = recentWinners.value.some(w => w.id === win.id);
		if (!alreadyIn) {
			recentWinners.value = [{
				id: win.id,
				drawnAt: win.drawnAt,
				tierOrder: win.tierOrder,
				tierName: win.tierName,
				prizeLabel: win.prizeLabel,
				creditAmount: win.creditAmount,
				user: $i,
			}, ...recentWinners.value].slice(0, 60);
		}
	}

	fireConfetti(win.tierOrder);
	setLotterySpinningState(false);
}

function goBackList() {
	router.push('/agents', { query: { view: 'lottery' } });
}

function goMyStats() {
	router.push('/agents', { query: { view: 'my-stats' } });
}

watch(() => props.lotteryId, () => {
	reelCards.value = [];
	landedCardIndex.value = null;
	justWon.value = false;
	latestBalance.value = null;
	winnerTierFilter.value = null;
	void loadDetail(true);
});

watch(reelViewportEl, (el) => {
	if (resizeObserver) {
		resizeObserver.disconnect();
		resizeObserver = null;
	}
	if (el && typeof ResizeObserver !== 'undefined') {
		resizeObserver = new ResizeObserver(() => {
			if (!isSpinning.value && reelCards.value.length > 0) {
				reelTranslateX.value = computeCenterTranslateX(activeCenterIndex);
			}
		});
		resizeObserver.observe(el);
	}
});

onMounted(() => {
	void loadDetail(true);
	tickTimer = window.setInterval(() => {
		nowMs.value = Date.now() + clockOffsetMs.value;
	}, 1000);
	pollTimer = window.setInterval(() => {
		if (window.document.visibilityState === 'visible' && lottery.value?.status === 'active' && !isSpinning.value) {
			void loadDetail(false);
		}
	}, 20_000);
});

onBeforeUnmount(() => {
	setLotterySpinningState(false);
	if (resizeObserver) resizeObserver.disconnect();
	if (tickTimer != null) window.clearInterval(tickTimer);
	if (pollTimer != null) window.clearInterval(pollTimer);
	if (spinFinishTimer != null) window.clearTimeout(spinFinishTimer);
	if (confettiRaf != null) window.cancelAnimationFrame(confettiRaf);
});
</script>

<style lang="scss" module>
@keyframes danmakuScroll {
	0% { transform: translate3d(0, 0, 0); }
	100% { transform: translate3d(-50%, 0, 0); }
}

@keyframes goldSheen {
	0% { transform: translateX(-140%) skewX(-22deg); }
	40%, 100% { transform: translateX(300%) skewX(-22deg); }
}

@keyframes epicBreath {
	0%, 100% { border-color: rgba(147, 102, 249, 0.42); }
	50% { border-color: rgba(180, 145, 255, 0.85); }
}

@keyframes spin {
	from { transform: rotate(0deg); }
	to { transform: rotate(360deg); }
}

@keyframes resultEnter {
	from { transform: translateY(8px); opacity: 0; }
	to { transform: translateY(0); opacity: 1; }
}

.page {
	padding-bottom: 28px;
}

/* 活动信息头卡 */
.headerCard {
	padding: 16px 20px 18px;
	border-radius: var(--MI-radius);
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.topBar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.backLink {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 0.85em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	padding: 4px 8px 4px 2px;
	border-radius: 8px;
	transition: color 0.15s ease, background-color 0.15s ease;

	&:hover {
		color: var(--MI_THEME-fg);
		background: var(--MI_THEME-accentedBg);
	}
}

.statusBadge {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.8em;
	font-weight: 700;
}

.statusDot {
	width: 7px;
	height: 7px;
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

.headerMain {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 18px;
}

.headerInfo {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.title {
	margin: 0;
	font-size: 1.42em;
	font-weight: 800;
	line-height: 1.28;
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
}

.timeRow {
	margin-top: 2px;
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

.timeText {
	display: flex;
	flex-wrap: wrap;
	gap: 0 2px;
}

.noBreak {
	white-space: nowrap;
}

.countdownBox {
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 3px;
	padding: 12px 16px;
	border-radius: 12px;
	background: color-mix(in srgb, var(--MI_THEME-accent) 8%, transparent);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-accent) 18%, transparent);
}

.countdownLabel {
	font-size: 0.74em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
}

.countdownVal {
	font-size: 1.48em;
	font-weight: 800;
	line-height: 1.15;
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
}

.countdownSub {
	font-size: 0.76em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

/* 核心抽奖舞台 */
.stageCard {
	position: relative;
	overflow: hidden;
	padding: 18px 20px 20px;
	border-radius: var(--MI-radius);
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.confettiCanvas {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;
	z-index: 6;
}

/* 弹幕条 */
.danmakuBox {
	position: relative;
	z-index: 2;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	overflow: hidden;
}

.danmakuEmpty {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	padding: 11px 14px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.danmakuViewport {
	padding: 9px 0;
	display: flex;
	flex-direction: column;
	gap: 7px;
	mask-image: linear-gradient(90deg, transparent, #000 5%, #000 95%, transparent);

	&:hover .danmakuTrack {
		animation-play-state: paused;
	}
}

.danmakuLane {
	overflow: hidden;
	width: 100%;
	min-height: 30px;
	display: flex;
	align-items: center;
}

.danmakuTrack {
	display: flex;
	width: max-content;
	will-change: transform;
	animation-name: danmakuScroll;
	animation-timing-function: linear;
	animation-iteration-count: infinite;
}

.trackSpeedA {
	animation-duration: 28s;
}

.trackSpeedB {
	animation-duration: 34s;
	animation-delay: -9s;
}

.trackSpeedC {
	animation-duration: 31s;
	animation-delay: -16s;
}

.danmakuGroup {
	display: flex;
	align-items: center;
	gap: 10px;
	padding-right: 10px;
}

.danmakuItem {
	position: relative;
	overflow: hidden;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 3px 10px 3px 5px;
	border-radius: 999px;
	font-size: 0.8em;
	white-space: nowrap;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-fg);
}

.bulletTier1 {
	border-color: rgba(229, 160, 13, 0.6);

	.bulletTier {
		color: #d99100;
	}

	.bulletCredit {
		color: #d99100;
		font-weight: 800;
	}
}

.bulletTier2 {
	border-color: rgba(147, 102, 249, 0.5);
	animation: epicBreath 2.8s ease-in-out infinite;

	.bulletTier {
		color: #8b5cf6;
	}

	.bulletCredit {
		color: #8b5cf6;
		font-weight: 700;
	}
}

.bulletTier3 {
	border-color: rgba(43, 154, 227, 0.45);

	.bulletTier {
		color: #218ad4;
	}

	.bulletCredit {
		color: #218ad4;
		font-weight: 700;
	}
}

.bulletTierOther {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));

	.bulletTier,
	.bulletCredit {
		color: var(--MI_THEME-accent);
		font-weight: 700;
	}
}

.bulletMine {
	outline: 1.5px solid var(--MI_THEME-accent);
	outline-offset: 1px;
}

.bulletSheen {
	position: absolute;
	inset: 0;
	width: 34%;
	background: linear-gradient(90deg, transparent, rgba(251, 191, 36, 0.28), transparent);
	animation: goldSheen 3.6s ease-in-out infinite;
	pointer-events: none;
}

.bulletAvatar {
	width: 20px;
	height: 20px;
	border-radius: 50%;
	flex-shrink: 0;
}

.bulletAvatarFallback {
	width: 20px;
	height: 20px;
	border-radius: 50%;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.8em;
}

.bulletUser {
	font-weight: 600;
	max-width: 96px;
	overflow: hidden;
	text-overflow: ellipsis;
}

.bulletTier {
	display: inline-flex;
	align-items: center;
	gap: 3px;
	font-weight: 700;
}

.bulletCredit {
	font-variant-numeric: tabular-nums;
}

/* 横卷抽奖机 */
.reelViewport {
	position: relative;
	z-index: 2;
	overflow: hidden;
	height: 136px;
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	display: flex;
	align-items: center;
	transition: border-color 0.2s ease;
}

.reelViewportSpinning {
	border-color: var(--MI_THEME-accent);
}

.reelPointerTop,
.reelPointerBottom {
	position: absolute;
	left: 50%;
	transform: translateX(-50%);
	z-index: 4;
	color: var(--MI_THEME-accent);
	font-size: 1.05em;
	line-height: 1;
	pointer-events: none;
	transition: color 0.2s ease;
}

.pointerActive {
	color: #e5a00d;
}

.reelPointerTop {
	top: 2px;
}

.reelPointerBottom {
	bottom: 2px;
}

.reelCenterFrame {
	position: absolute;
	left: 50%;
	top: 12px;
	bottom: 12px;
	width: 144px;
	transform: translateX(-50%);
	border-radius: 13px;
	border: 2px solid color-mix(in srgb, var(--MI_THEME-accent) 65%, transparent);
	pointer-events: none;
	z-index: 3;
	transition: border-color 0.2s ease;
}

.reelCenterFrameSpinning {
	border-color: #e5a00d;
}

.reelMaskLeft,
.reelMaskRight {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 56px;
	z-index: 3;
	pointer-events: none;
}

.reelMaskLeft {
	left: 0;
	background: linear-gradient(90deg, var(--MI_THEME-bg), transparent);
}

.reelMaskRight {
	right: 0;
	background: linear-gradient(270deg, var(--MI_THEME-bg), transparent);
}

.reelStrip {
	display: flex;
	align-items: center;
	gap: 10px;
	will-change: transform;
}

.reelStripAnimating {
	transition: transform 3.2s cubic-bezier(0.08, 0.88, 0.16, 1);
}

.ticketCard {
	position: relative;
	overflow: hidden;
	box-sizing: border-box;
	width: 136px;
	height: 100px;
	flex-shrink: 0;
	border-radius: 11px;
	padding: 14px 10px 10px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 3px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	text-align: center;
	transition: transform 0.25s ease, border-color 0.25s ease;
}

.ticketTopBar {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	height: 3px;
}

.ticketTier1 {
	.ticketTopBar { background: #e5a00d; }
	.ticketTier { color: #d99100; }
}

.ticketTier2 {
	.ticketTopBar { background: #9366f9; }
	.ticketTier { color: #8b5cf6; }
}

.ticketTier3 {
	.ticketTopBar { background: #2b9ae3; }
	.ticketTier { color: #218ad4; }
}

.ticketTierOther {
	.ticketTopBar { background: var(--MI_THEME-accent); }
	.ticketTier { color: var(--MI_THEME-accent); }
}

.ticketWinner {
	transform: scale(1.03);
	border-color: var(--MI_THEME-accent);
}

.ticketTier {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.78em;
	font-weight: 700;
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.ticketAmount {
	font-size: 1.32em;
	font-weight: 800;
	line-height: 1.15;
	color: var(--MI_THEME-fg);
	font-variant-numeric: tabular-nums;
}

.ticketUnit {
	font-size: 0.72em;
	color: var(--MI_THEME-fgTransparentWeak);
}

/* 抽奖动作栏 */
.drawBar {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
}

.drawBtn {
	min-width: 220px;
	height: 46px;
	padding: 0 28px;
	border-radius: 12px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	font-size: 1em;
	font-weight: 700;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	transition: opacity 0.15s ease, transform 0.12s ease;

	&:hover:not(:disabled) {
		opacity: 0.9;
	}

	&:active:not(:disabled) {
		transform: scale(0.99);
	}

	&:disabled {
		opacity: 0.7;
		cursor: wait;
	}
}

.drawBtnSpinning {
	opacity: 0.85;
}

.spinIcon {
	animation: spin 0.9s linear infinite;
}

.drawHint {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	text-align: center;
}

.unavailableNotice {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 10px 16px;
	border-radius: 10px;
	font-size: 0.88em;
	color: var(--MI_THEME-fgTransparentWeak);
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
}

/* 中奖结果卡 */
.resultCard {
	position: relative;
	z-index: 2;
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 14px;
	padding: 16px 18px;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	animation: resultEnter 0.3s ease;
}

.resultTier1 {
	box-shadow: inset 4px 0 0 #e5a00d;
	.resultTierTag { color: #d99100; }
	.resultAmount { color: #d99100; }
}

.resultTier2 {
	box-shadow: inset 4px 0 0 #9366f9;
	.resultTierTag { color: #8b5cf6; }
	.resultAmount { color: #8b5cf6; }
}

.resultTier3 {
	box-shadow: inset 4px 0 0 #2b9ae3;
	.resultTierTag { color: #218ad4; }
	.resultAmount { color: #218ad4; }
}

.resultTierOther {
	box-shadow: inset 4px 0 0 var(--MI_THEME-accent);
	.resultTierTag,
	.resultAmount { color: var(--MI_THEME-accent); }
}

.resultLeft {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.resultTierRow {
	display: flex;
	align-items: center;
	gap: 8px;
}

.resultTierTag {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.88em;
	font-weight: 800;
}

.resultJustWon {
	font-size: 0.75em;
	font-weight: 700;
	padding: 1px 7px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-success) 15%, transparent);
	color: var(--MI_THEME-success);
}

.resultAmountLine {
	display: flex;
	align-items: baseline;
	gap: 6px;
}

.resultAmount {
	font-size: 1.9em;
	font-weight: 800;
	line-height: 1.15;
	font-variant-numeric: tabular-nums;
}

.resultUnit {
	font-size: 0.86em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.resultReceipt {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	word-break: break-word;
}

.resultActions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

/* 奖品列表 & 中奖名单通用块 */
.sectionCard {
	padding: 16px 20px;
	border-radius: var(--MI-radius);
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.sectionHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 10px;
}

.sectionTitle {
	margin: 0;
	font-size: 0.98em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
}

.sectionMeta {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.prizeRows {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.prizeItem {
	display: flex;
	align-items: stretch;
	gap: 12px;
	padding: 10px 12px;
	border-radius: 10px;
	background: var(--MI_THEME-bg);
}

.prizeSoldOut {
	opacity: 0.55;
}

.prizeSideBar {
	width: 3px;
	border-radius: 2px;
	flex-shrink: 0;
}

.barTier1 { background: #e5a00d; }
.barTier2 { background: #9366f9; }
.barTier3 { background: #2b9ae3; }
.barTierOther { background: var(--MI_THEME-accent); }

.textTier1 { color: #d99100; }
.textTier2 { color: #8b5cf6; }
.textTier3 { color: #218ad4; }
.textTierOther { color: var(--MI_THEME-accent); }

.prizeItemBody {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 7px;
}

.prizeItemTop {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 6px 12px;
}

.prizeItemTitle {
	display: flex;
	align-items: baseline;
	flex-wrap: wrap;
	gap: 8px;
}

.prizeTierText {
	font-size: 0.88em;
	font-weight: 800;
}

.prizeAmountText {
	font-size: 0.94em;
	color: var(--MI_THEME-fg);
	font-variant-numeric: tabular-nums;

	> b {
		font-size: 1.12em;
	}
}

.prizeExtraLabel {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.prizeItemStats {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.prizeProb {
	opacity: 0.78;
}

.progressTrack {
	height: 4px;
	border-radius: 999px;
	background: var(--MI_THEME-divider);
	overflow: hidden;
}

.progressFill {
	height: 100%;
	border-radius: 999px;
	transition: width 0.3s ease;
}

/* 分段筛选（仿 square.vue sortSwitch） */
.segControl {
	display: flex;
	align-items: center;
	gap: 2px;
	padding: 3px;
	border-radius: 9px;
	background: var(--MI_THEME-bg);
	overflow-x: auto;
	max-width: 100%;
}

.segBtn {
	padding: 4px 10px;
	border-radius: 7px;
	font-size: 0.78em;
	font-weight: 600;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);
	transition: background-color 0.15s ease, color 0.15s ease;

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.segBtnActive {
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}

.emptyList {
	padding: 20px 0;
	text-align: center;
	font-size: 0.86em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.winnerList {
	display: flex;
	flex-direction: column;
}

.winnerRow {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 4px;
	border-bottom: 1px solid var(--MI_THEME-divider);

	&:last-child {
		border-bottom: none;
		padding-bottom: 2px;
	}
}

.winnerRowMine {
	background: color-mix(in srgb, var(--MI_THEME-accent) 7%, transparent);
	padding-left: 10px;
	padding-right: 10px;
	border-radius: 10px;
	border-bottom-color: transparent;
}

.winnerAvatar {
	width: 32px;
	height: 32px;
	border-radius: 50%;
	flex-shrink: 0;
}

.winnerAvatarFallback {
	width: 32px;
	height: 32px;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
	flex-shrink: 0;
}

.winnerInfo {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.winnerNameRow {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 0.9em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.meTag {
	padding: 0 6px;
	border-radius: 999px;
	font-size: 0.72em;
	font-weight: 700;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
}

.winnerTime {
	font-size: 0.76em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.winnerRight {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 2px;
	flex-shrink: 0;
	font-variant-numeric: tabular-nums;
}

.winnerTierText {
	font-size: 0.78em;
	font-weight: 700;
}

.winnerCredit {
	font-size: 0.92em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
}

/* 手机端深度适配 */
@media (max-width: 560px) {
	.headerCard,
	.stageCard,
	.sectionCard {
		padding: 14px;
	}

	.headerMain {
		flex-direction: column;
		align-items: stretch;
		gap: 12px;
	}

	.title {
		font-size: 1.24em;
	}

	.countdownBox {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 4px 10px;
		padding: 10px 12px;
	}

	.countdownVal {
		font-size: 1.22em;
	}

	.countdownSub {
		width: 100%;
	}

	.danmakuLaneDesktopOnly {
		display: none;
	}

	.reelViewport {
		height: 122px;
	}

	.reelCenterFrame {
		width: 120px;
		top: 10px;
		bottom: 10px;
	}

	.ticketCard {
		width: 112px;
		height: 90px;
		padding: 12px 8px 8px;
	}

	.ticketAmount {
		font-size: 1.16em;
	}

	.reelMaskLeft,
	.reelMaskRight {
		width: 24px;
	}

	.drawBtn {
		width: 100%;
		min-width: 0;
	}

	.resultCard {
		flex-direction: column;
		align-items: stretch;
	}

	.resultActions {
		width: 100%;

		> * {
			flex: 1;
			justify-content: center;
		}
	}
}

@media (prefers-reduced-motion: reduce) {
	.danmakuTrack,
	.bulletTier2,
	.bulletSheen,
	.resultCard,
	.spinIcon {
		animation: none;
	}
}
</style>
