<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer" style="--MI_SPACER-w: 880px;">
		<MkLoading v-if="loading && !lottery"/>
		<MkResult v-else-if="loadError && !lottery" type="error" :text="loadError">
			<MkButton primary rounded @click="loadDetail(true)"><i class="ti ti-refresh"></i> 重试</MkButton>
		</MkResult>

		<div v-else-if="lottery" :class="$style.page" class="_gaps_m">
			<!-- 顶部炫彩舞台：标题、简介、时间与实时中奖弹幕墙 -->
			<section :class="$style.stageHero">
				<div :class="$style.stageOrbA" aria-hidden="true"></div>
				<div :class="$style.stageOrbB" aria-hidden="true"></div>
				<div :class="$style.stageGridBg" aria-hidden="true"></div>
				<canvas ref="confettiCanvas" :class="$style.confettiCanvas" aria-hidden="true"></canvas>

				<!-- 头部元信息 -->
				<div :class="$style.heroTopRow">
					<button type="button" class="_button" :class="$style.backPill" @click="goBackList">
						<i class="ti ti-arrow-left"></i> 全部抽奖
					</button>
					<span
						:class="[
							$style.statusPill,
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

				<div :class="$style.heroHeadline">
					<div :class="$style.heroEmblem">
						<i class="ti ti-sparkles"></i>
					</div>
					<h1 :class="$style.heroTitle">{{ lottery.name }}</h1>
					<p v-if="lottery.description" :class="$style.heroDesc">{{ lottery.description }}</p>
				</div>

				<!-- 活动时间、倒计时与统计胶囊 -->
				<div :class="$style.metaStrip">
					<div :class="$style.metaChip">
						<i class="ti ti-calendar-event"></i>
						<span>{{ formatLotteryDateTime(lottery.startsAt) }} ～ {{ formatLotteryDateTime(lottery.endsAt) }}</span>
					</div>
					<div v-if="lottery.status === 'active'" :class="[$style.metaChip, $style.metaChipAccent]">
						<i class="ti ti-hourglass-high"></i>
						<span>距结束 {{ countdownToEnd }}</span>
					</div>
					<div v-else-if="lottery.status === 'scheduled'" :class="[$style.metaChip, $style.metaChipAccent]">
						<i class="ti ti-clock-play"></i>
						<span>距开始 {{ countdownToStart }}</span>
					</div>
					<div :class="$style.metaChip">
						<i class="ti ti-gift"></i>
						<span>剩余 {{ lottery.remainingPrizes }} / {{ lottery.totalPrizes }} 份</span>
					</div>
					<div :class="$style.metaChip">
						<i class="ti ti-users"></i>
						<span>已中奖 {{ lottery.winnerCount }} 人</span>
					</div>
				</div>

				<!-- 实时中奖弹幕滚动墙 -->
				<div :class="$style.danmakuStage" aria-label="实时中奖弹幕">
					<div :class="$style.danmakuHeader">
						<span :class="$style.danmakuTag"><i class="ti ti-broadcast"></i> 欧气弹幕</span>
						<span :class="$style.danmakuHint">悬停可暂停查看 · 不同奖品等级呈现专属流光</span>
					</div>
					<div v-if="danmakuLanes.every(lane => lane.length === 0)" :class="$style.danmakuEmpty">
						<i class="ti ti-sparkles"></i> 奖池已就绪，虚位以待，成为第一位欧皇吧！
					</div>
					<div v-else :class="$style.danmakuViewport">
						<div v-for="(lane, laneIdx) in danmakuLanes" :key="laneIdx" :class="$style.danmakuLane">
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
											$style.danmakuBullet,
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
										<span :class="$style.bulletVerb">抽中</span>
										<span :class="$style.bulletTierBadge">
											<i :class="tierIconClass(item.tierOrder)"></i>
											{{ item.tierName }}
										</span>
										<span :class="$style.bulletCredit">+{{ formatLotteryCredit(item.creditAmount) }} 额度</span>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>

				<!-- 核心抽奖机 / 滚轮动画 / 中奖揭晓舞台 -->
				<div :class="$style.machineBox">
					<!-- 滚轮视窗 -->
					<div ref="reelViewportEl" :class="[$style.reelViewport, isSpinning ? $style.reelViewportActive : null]">
						<div :class="$style.reelPointerTop" aria-hidden="true"><i class="ti ti-caret-down-filled"></i></div>
						<div :class="$style.reelPointerBottom" aria-hidden="true"><i class="ti ti-caret-up-filled"></i></div>
						<div :class="$style.reelCenterHighlight" aria-hidden="true"></div>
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
									$style.reelCard,
									card.tierOrder <= 1 ? $style.reelTier1 :
									card.tierOrder === 2 ? $style.reelTier2 :
									card.tierOrder === 3 ? $style.reelTier3 :
									$style.reelTierOther,
									landedCardIndex === idx ? $style.reelCardWinner : null,
								]"
							>
								<div :class="$style.reelCardIcon">
									<i :class="tierIconClass(card.tierOrder)"></i>
								</div>
								<div :class="$style.reelCardTier">{{ card.tierName }}</div>
								<div :class="$style.reelCardAmount">{{ formatLotteryCredit(card.creditAmount) }}<small> 额度</small></div>
							</div>
						</div>
					</div>

					<!-- 结果展示卡片（已中奖且动画完成时展示） -->
					<Transition name="fade">
						<div
							v-if="revealedWin && !isSpinning"
							:class="[
								$style.winBanner,
								revealedWin.tierOrder <= 1 ? $style.winTier1 :
								revealedWin.tierOrder === 2 ? $style.winTier2 :
								revealedWin.tierOrder === 3 ? $style.winTier3 :
								$style.winTierOther,
							]"
						>
							<div :class="$style.winGlow" aria-hidden="true"></div>
							<div :class="$style.winBadgeRow">
								<span :class="$style.winTierChip">
									<i :class="tierIconClass(revealedWin.tierOrder)"></i>
									{{ revealedWin.tierName }}
								</span>
								<span v-if="justWon" :class="$style.winNewTag">刚刚抽中</span>
							</div>
							<div :class="$style.winAmountRow">
								<span :class="$style.winPlus">+{{ formatLotteryCredit(revealedWin.creditAmount) }}</span>
								<span :class="$style.winUnit">额度奖励</span>
							</div>
							<div v-if="revealedWin.prizeLabel" :class="$style.winSubLabel">{{ revealedWin.prizeLabel }}</div>
							<div :class="$style.winNotice">
								<i class="ti ti-circle-check"></i>
								已自动发放至您的额度账户 · 类型：奖励 · 原因：{{ lottery.name }}
								<template v-if="latestBalance != null"> · 当前余额 {{ latestBalance.toFixed(2) }}</template>
							</div>
							<div :class="$style.winActions">
								<MkButton small rounded @click="goMyStats"><i class="ti ti-receipt"></i> 查看额度明细</MkButton>
								<MkButton small rounded @click="fireConfetti(revealedWin.tierOrder)"><i class="ti ti-confetti"></i> 再撒一次花</MkButton>
							</div>
						</div>
					</Transition>

					<!-- 抽奖主动作区 -->
					<div v-if="!revealedWin || isSpinning" :class="$style.drawActionArea">
						<button
							v-if="canDrawNow"
							type="button"
							class="_button"
							:class="[$style.drawBtn, isSpinning ? $style.drawBtnSpinning : null]"
							:disabled="isSpinning || drawPending"
							@click="startDraw"
						>
							<span :class="$style.drawBtnGlow" aria-hidden="true"></span>
							<i :class="isSpinning ? 'ti ti-loader-2' : 'ti ti-sparkles'" :style="isSpinning ? 'animation: spin 0.9s linear infinite;' : ''"></i>
							<span>{{ isSpinning ? '幸运开奖中…' : '开始抽奖' }}</span>
						</button>
						<div v-else :class="$style.unavailableBox">
							<i class="ti ti-info-circle"></i>
							<span v-if="lottery.status === 'scheduled'">活动尚未开始，将于 {{ formatLotteryDateTime(lottery.startsAt) }} 开启</span>
							<span v-else-if="lottery.status === 'stopped'">本场抽奖已由管理员提前停止</span>
							<span v-else-if="lottery.status === 'ended'">本场抽奖已结束，感谢关注</span>
							<span v-else-if="lottery.remainingPrizes <= 0">本场奖品已全部抽完，下次记得早点来哦！</span>
						</div>
						<div v-if="canDrawNow" :class="$style.drawSubHint">
							每人限抽 1 次 · 抽中后额度将作为「奖励」立即到账
						</div>
					</div>
				</div>
			</section>

			<!-- 奖品等级一览 -->
			<section v-panel :class="$style.sectionCard">
				<div :class="$style.sectionHead">
					<h2 :class="$style.sectionTitle"><i class="ti ti-trophy"></i> 奖品等级与余量</h2>
					<span :class="$style.sectionSub">共 {{ lottery.prizes.length }} 档 · 剩余 {{ lottery.remainingPrizes }} / {{ lottery.totalPrizes }} 份</span>
				</div>
				<div :class="$style.prizeGrid">
					<div
						v-for="p in lottery.prizes"
						:key="p.id"
						:class="[
							$style.prizeCard,
							p.tierOrder <= 1 ? $style.prizeCardTier1 :
							p.tierOrder === 2 ? $style.prizeCardTier2 :
							p.tierOrder === 3 ? $style.prizeCardTier3 :
							$style.prizeCardTierOther,
							p.remainingQuantity === 0 ? $style.prizeCardSoldOut : null,
						]"
					>
						<div :class="$style.prizeCardTop">
							<span :class="$style.prizeCardTag">
								<i :class="tierIconClass(p.tierOrder)"></i>
								{{ p.tierName }}
							</span>
							<span v-if="lottery.status === 'active' && lottery.remainingPrizes > 0 && p.remainingQuantity > 0" :class="$style.prizeChance">
								当前概率 {{ ((p.remainingQuantity / lottery.remainingPrizes) * 100).toFixed(1) }}%
							</span>
							<span v-else-if="p.remainingQuantity === 0" :class="$style.prizeOutTag">已抽完</span>
						</div>
						<div :class="$style.prizeCardCredit">
							{{ formatLotteryCredit(p.creditAmount) }}<small> 额度</small>
						</div>
						<div v-if="p.prizeLabel" :class="$style.prizeCardLabel">{{ p.prizeLabel }}</div>
						<div :class="$style.prizeProgressWrap">
							<div :class="$style.prizeProgressTrack">
								<div
									:class="$style.prizeProgressBar"
									:style="{ width: `${p.totalQuantity > 0 ? Math.round((p.remainingQuantity / p.totalQuantity) * 100) : 0}%` }"
								></div>
							</div>
							<div :class="$style.prizeProgressMeta">
								<span>剩余 {{ p.remainingQuantity }} 份</span>
								<span>共 {{ p.totalQuantity }} 份</span>
							</div>
						</div>
					</div>
				</div>
			</section>

			<!-- 最新中奖名单 -->
			<section v-panel :class="$style.sectionCard">
				<div :class="$style.sectionHead">
					<h2 :class="$style.sectionTitle"><i class="ti ti-confetti"></i> 中奖榜单</h2>
					<div :class="$style.tierFilters">
						<button
							type="button"
							class="_button"
							:class="[$style.filterPill, winnerTierFilter === null ? $style.filterPillActive : null]"
							@click="winnerTierFilter = null"
						>全部 ({{ recentWinners.length }})</button>
						<button
							v-for="t in distinctTiers"
							:key="t.tierOrder"
							type="button"
							class="_button"
							:class="[$style.filterPill, winnerTierFilter === t.tierOrder ? $style.filterPillActive : null]"
							@click="winnerTierFilter = t.tierOrder"
						>{{ t.tierName }}</button>
					</div>
				</div>

				<div v-if="filteredWinners.length === 0" :class="$style.winnersEmpty">
					暂无中奖记录
				</div>
				<div v-else :class="$style.winnersList">
					<div
						v-for="w in filteredWinners"
						:key="w.id"
						:class="[$style.winnerRow, w.user?.id === $i?.id ? $style.winnerRowMine : null]"
					>
						<MkAvatar v-if="w.user" :user="w.user" :class="$style.winnerAvatar" link preview/>
						<div v-else :class="$style.winnerAvatarFallback"><i class="ti ti-user"></i></div>
						<div :class="$style.winnerInfo">
							<div :class="$style.winnerNameLine">
								<MkUserName v-if="w.user" :user="w.user" :nowrap="false"/>
								<span v-else>神秘用户</span>
								<span v-if="w.user?.id === $i?.id" :class="$style.meBadge">我</span>
							</div>
							<div :class="$style.winnerTime"><MkTime :time="w.drawnAt" mode="relative"/></div>
						</div>
						<span
							:class="[
								$style.winnerTierChip,
								w.tierOrder <= 1 ? $style.chipTier1 :
								w.tierOrder === 2 ? $style.chipTier2 :
								w.tierOrder === 3 ? $style.chipTier3 :
								$style.chipTierOther,
							]"
						>
							<i :class="tierIconClass(w.tierOrder)"></i>
							{{ w.tierName }}
						</span>
						<span :class="$style.winnerCredit">+{{ formatLotteryCredit(w.creditAmount) }}</span>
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
let loadSeq = 0;

// 滚轮动画状态
type ReelCard = {
	key: string;
	prizeId: string;
	tierOrder: number;
	tierName: string;
	creditAmount: number;
};

const REEL_CARD_WIDTH = 148;
const REEL_CARD_GAP = 12;
const REEL_STRIDE = REEL_CARD_WIDTH + REEL_CARD_GAP;
const REEL_LANDING_INDEX = 28;
const REEL_TOTAL_CARDS = 35;

const reelViewportEl = useTemplateRef('reelViewportEl');
const reelStripEl = useTemplateRef('reelStripEl');
const confettiCanvas = useTemplateRef('confettiCanvas');
const reelCards = ref<ReelCard[]>([]);
const reelTranslateX = ref(0);
const reelTransitioning = ref(false);
const landedCardIndex = ref<number | null>(null);

// Canvas 礼花粒子状态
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

	// 让高奖级和最新记录均匀铺满 3 条弹幕轨，且每条轨至少 4 条以保证无缝循环
	const padded: LotteryWinner[] = list.length >= 12
		? list
		: Array.from({ length: Math.max(12, list.length * 3) }, (_, i) => list[i % list.length]);

	padded.forEach((w, idx) => {
		const laneIndex = idx % 3;
		lanes[laneIndex].push({
			...w,
			id: `${w.id}-${idx}`,
			isMine: Boolean($i && w.user?.id === $i.id),
		});
	});
	return lanes;
});

function computeCenterTranslateX(cardIndex: number): number {
	const vpWidth = reelViewportEl.value?.clientWidth ?? 600;
	const stripEl = reelStripEl.value;
	const targetCard = stripEl?.children.item(cardIndex) as HTMLElement | null;
	if (targetCard && targetCard.offsetWidth > 0) {
		return Math.round(vpWidth / 2 - (targetCard.offsetLeft + targetCard.offsetWidth / 2));
	}
	return Math.round(vpWidth / 2 - (cardIndex * REEL_STRIDE + REEL_CARD_WIDTH / 2));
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
			// 在落点前后穿插高档奖品增加视觉张力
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
		1: ['#fbbf24', '#f59e0b', '#fef08a', '#fb923c', '#ffffff'],
		2: ['#a78bfa', '#c084fc', '#f472b6', '#818cf8', '#fde68a'],
		3: ['#38bdf8', '#0ea5e9', '#67e8f9', '#818cf8', '#ffffff'],
	};
	const colors = palettes[tierOrder] ?? ['#34d399', '#fbbf24', '#60a5fa', '#f472b6', '#ffffff'];
	const count = tierOrder <= 1 ? 110 : tierOrder === 2 ? 80 : 60;
	const originX = rect.width / 2;
	const originY = rect.height * 0.52;

	for (let i = 0; i < count; i++) {
		const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.45;
		const speed = 3.5 + Math.random() * (tierOrder <= 1 ? 8.5 : 6.5);
		confettiParticles.push({
			x: originX + (Math.random() - 0.5) * 40,
			y: originY + (Math.random() - 0.5) * 20,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed - 1.5,
			size: 5 + Math.random() * 6,
			color: colors[i % colors.length],
			rot: Math.random() * Math.PI * 2,
			vRot: (Math.random() - 0.5) * 0.25,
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
			p.alpha -= 0.012;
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

		// 兜底标记已进入抽奖页：直接打开链接时下次同样不再弹引导窗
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
		reelTransitioning.value = false;
		reelCards.value = cards;
		reelTranslateX.value = 0;

		await nextTick();
		const targetX = computeCenterTranslateX(REEL_LANDING_INDEX);

		if (reducedMotion) {
			reelTranslateX.value = targetX;
			finishDrawReveal(win, res.remainingPrizes);
		} else {
			// 双 RAF 确保浏览器提交起始帧后再启动平滑减速动画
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

	// 立即把自己的中奖信息注入弹幕和榜单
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
	if (tickTimer != null) window.clearInterval(tickTimer);
	if (pollTimer != null) window.clearInterval(pollTimer);
	if (spinFinishTimer != null) window.clearTimeout(spinFinishTimer);
	if (confettiRaf != null) window.cancelAnimationFrame(confettiRaf);
});
</script>

<style lang="scss" module>
@keyframes orbFloat {
	0%, 100% { transform: translate(0, 0) scale(1); }
	50% { transform: translate(18px, -16px) scale(1.08); }
}

@keyframes pulseRing {
	0%, 100% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.4); }
	50% { box-shadow: 0 0 0 10px rgba(245, 158, 11, 0); }
}

@keyframes statusBlink {
	0%, 100% { transform: scale(1); opacity: 1; }
	50% { transform: scale(1.45); opacity: 0.45; }
}

@keyframes danmakuScroll {
	0% { transform: translate3d(0, 0, 0); }
	100% { transform: translate3d(-50%, 0, 0); }
}

@keyframes goldSheen {
	0% { transform: translateX(-140%) skewX(-24deg); }
	40%, 100% { transform: translateX(300%) skewX(-24deg); }
}

@keyframes epicBreath {
	0%, 100% { box-shadow: 0 2px 10px rgba(139, 92, 246, 0.28); }
	50% { box-shadow: 0 2px 18px rgba(192, 132, 252, 0.56); }
}

@keyframes winnerPop {
	0% { transform: scale(0.92); opacity: 0; }
	65% { transform: scale(1.03); opacity: 1; }
	100% { transform: scale(1); opacity: 1; }
}

@keyframes spin {
	from { transform: rotate(0deg); }
	to { transform: rotate(360deg); }
}

.page {
	padding-bottom: 32px;
}

.stageHero {
	position: relative;
	overflow: hidden;
	border-radius: 22px;
	padding: 22px 22px 26px;
	background:
		radial-gradient(circle at 20% 0%, rgba(245, 158, 11, 0.18), transparent 52%),
		radial-gradient(circle at 85% 10%, var(--MI_THEME-accentedBg), transparent 55%),
		var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	box-shadow: 0 14px 40px rgba(0, 0, 0, 0.12);
	display: flex;
	flex-direction: column;
	gap: 18px;
}

.stageOrbA,
.stageOrbB {
	position: absolute;
	border-radius: 50%;
	filter: blur(42px);
	pointer-events: none;
	opacity: 0.48;
	animation: orbFloat 9s ease-in-out infinite;
}

.stageOrbA {
	top: -60px;
	left: -40px;
	width: 240px;
	height: 240px;
	background: rgba(251, 191, 36, 0.35);
}

.stageOrbB {
	right: -50px;
	top: -30px;
	width: 220px;
	height: 220px;
	background: var(--MI_THEME-accent);
	opacity: 0.22;
	animation-delay: 2.5s;
}

.stageGridBg {
	position: absolute;
	inset: 0;
	background-image: radial-gradient(rgba(128, 128, 128, 0.14) 1px, transparent 1px);
	background-size: 20px 20px;
	pointer-events: none;
	mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.45), transparent 82%);
}

.confettiCanvas {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;
	z-index: 6;
}

.heroTopRow {
	position: relative;
	z-index: 2;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.backPill {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 6px 12px;
	border-radius: 999px;
	font-size: 0.84em;
	font-weight: 600;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	border: 1px solid var(--MI_THEME-divider);
	transition: opacity 0.15s ease;

	&:hover {
		opacity: 0.8;
	}
}

.statusPill {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 5px 12px;
	border-radius: 999px;
	font-size: 0.82em;
	font-weight: 700;
}

.statusActive {
	background: rgba(16, 185, 129, 0.16);
	color: #10b981;
	border: 1px solid rgba(16, 185, 129, 0.35);
}

.statusScheduled {
	background: rgba(59, 130, 246, 0.16);
	color: #3b82f6;
	border: 1px solid rgba(59, 130, 246, 0.35);
}

.statusStopped {
	background: rgba(239, 68, 68, 0.14);
	color: #ef4444;
	border: 1px solid rgba(239, 68, 68, 0.32);
}

.statusEnded {
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
	border: 1px solid var(--MI_THEME-divider);
}

.statusDot {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: #10b981;
	animation: statusBlink 1.6s ease-in-out infinite;
}

.heroHeadline {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: 8px;
}

.heroEmblem {
	width: 56px;
	height: 56px;
	border-radius: 18px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.75em;
	color: #fff;
	background: linear-gradient(135deg, #f59e0b, var(--MI_THEME-accent));
	box-shadow: 0 10px 26px rgba(245, 158, 11, 0.32);
}

.heroTitle {
	margin: 0;
	font-size: 1.65em;
	font-weight: 900;
	line-height: 1.25;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.heroDesc {
	margin: 0;
	max-width: 600px;
	font-size: 0.94em;
	line-height: 1.6;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-wrap;
	word-break: break-word;
}

.metaStrip {
	position: relative;
	z-index: 2;
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
}

.metaChip {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 6px 12px;
	border-radius: 999px;
	font-size: 0.82em;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	border: 1px solid var(--MI_THEME-divider);
}

.metaChipAccent {
	color: var(--MI_THEME-accent);
	border-color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
}

/* 弹幕墙 */
.danmakuStage {
	position: relative;
	z-index: 2;
	border-radius: 16px;
	padding: 12px 0 14px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	overflow: hidden;
}

.danmakuHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	padding: 0 14px 10px;
	font-size: 0.8em;
}

.danmakuTag {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-weight: 800;
	color: var(--MI_THEME-accent);
}

.danmakuHint {
	color: var(--MI_THEME-fgTransparentWeak);
}

.danmakuEmpty {
	padding: 20px 14px;
	text-align: center;
	font-size: 0.88em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.danmakuViewport {
	display: flex;
	flex-direction: column;
	gap: 8px;
	mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);

	&:hover .danmakuTrack {
		animation-play-state: paused;
	}
}

.danmakuLane {
	overflow: hidden;
	width: 100%;
	min-height: 36px;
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
	animation-duration: 26s;
}

.trackSpeedB {
	animation-duration: 33s;
	animation-delay: -7s;
}

.trackSpeedC {
	animation-duration: 29s;
	animation-delay: -14s;
}

.danmakuGroup {
	display: flex;
	align-items: center;
	gap: 12px;
	padding-right: 12px;
}

.danmakuBullet {
	position: relative;
	overflow: hidden;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 4px 12px 4px 6px;
	border-radius: 999px;
	font-size: 0.82em;
	white-space: nowrap;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
}

.bulletTier1 {
	border-color: rgba(245, 158, 11, 0.72);
	background: linear-gradient(90deg, rgba(245, 158, 11, 0.28), rgba(251, 191, 36, 0.14));
	box-shadow: 0 2px 14px rgba(245, 158, 11, 0.34);

	.bulletTierBadge {
		background: linear-gradient(135deg, #f59e0b, #d97706);
		color: #fff;
	}

	.bulletCredit {
		color: #d97706;
		font-weight: 900;
	}
}

.bulletTier2 {
	border-color: rgba(139, 92, 246, 0.6);
	background: linear-gradient(90deg, rgba(139, 92, 246, 0.24), rgba(236, 72, 153, 0.12));
	animation: epicBreath 2.8s ease-in-out infinite;

	.bulletTierBadge {
		background: linear-gradient(135deg, #8b5cf6, #ec4899);
		color: #fff;
	}

	.bulletCredit {
		color: #8b5cf6;
		font-weight: 800;
	}
}

.bulletTier3 {
	border-color: rgba(14, 165, 233, 0.5);
	background: linear-gradient(90deg, rgba(14, 165, 233, 0.2), rgba(56, 189, 248, 0.08));

	.bulletTierBadge {
		background: linear-gradient(135deg, #0284c7, #38bdf8);
		color: #fff;
	}

	.bulletCredit {
		color: #0284c7;
		font-weight: 800;
	}
}

.bulletTierOther {
	border-color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);

	.bulletTierBadge {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent);
	}

	.bulletCredit {
		color: var(--MI_THEME-accent);
		font-weight: 700;
	}
}

.bulletMine {
	outline: 2px solid var(--MI_THEME-accent);
	outline-offset: 1px;
}

.bulletSheen {
	position: absolute;
	inset: 0;
	width: 38%;
	background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.5), transparent);
	animation: goldSheen 3.4s ease-in-out infinite;
	pointer-events: none;
}

.bulletAvatar {
	width: 22px;
	height: 22px;
	border-radius: 50%;
	flex-shrink: 0;
}

.bulletAvatarFallback {
	width: 22px;
	height: 22px;
	border-radius: 50%;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.85em;
}

.bulletUser {
	font-weight: 700;
	max-width: 110px;
	overflow: hidden;
	text-overflow: ellipsis;
}

.bulletVerb {
	color: var(--MI_THEME-fgTransparentWeak);
}

.bulletTierBadge {
	display: inline-flex;
	align-items: center;
	gap: 3px;
	padding: 1px 7px;
	border-radius: 999px;
	font-size: 0.86em;
	font-weight: 700;
}

.bulletCredit {
	font-variant-numeric: tabular-nums;
}

/* 滚轮抽奖机 */
.machineBox {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.reelViewport {
	position: relative;
	overflow: hidden;
	height: 152px;
	border-radius: 18px;
	background: var(--MI_THEME-bg);
	border: 2px solid var(--MI_THEME-divider);
	display: flex;
	align-items: center;
	transition: border-color 0.25s ease, box-shadow 0.25s ease;
}

.reelViewportActive {
	border-color: #f59e0b;
	box-shadow: 0 0 28px rgba(245, 158, 11, 0.26);
}

.reelPointerTop,
.reelPointerBottom {
	position: absolute;
	left: 50%;
	transform: translateX(-50%);
	z-index: 4;
	color: #f59e0b;
	font-size: 1.25em;
	line-height: 1;
	filter: drop-shadow(0 2px 6px rgba(245, 158, 11, 0.55));
	pointer-events: none;
}

.reelPointerTop {
	top: 2px;
}

.reelPointerBottom {
	bottom: 2px;
}

.reelCenterHighlight {
	position: absolute;
	left: 50%;
	top: 12px;
	bottom: 12px;
	width: 156px;
	transform: translateX(-50%);
	border-radius: 16px;
	border: 2px solid rgba(245, 158, 11, 0.55);
	background: rgba(245, 158, 11, 0.06);
	pointer-events: none;
	z-index: 3;
}

.reelMaskLeft,
.reelMaskRight {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 68px;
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
	gap: 12px;
	will-change: transform;
}

.reelStripAnimating {
	transition: transform 3.2s cubic-bezier(0.08, 0.88, 0.16, 1);
}

.reelCard {
	box-sizing: border-box;
	width: 148px;
	height: 112px;
	flex-shrink: 0;
	border-radius: 14px;
	padding: 12px 10px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 5px;
	background: var(--MI_THEME-panel);
	border: 1.5px solid var(--MI_THEME-divider);
	text-align: center;
	transition: transform 0.3s ease, box-shadow 0.3s ease;
}

.reelTier1 {
	border-color: rgba(245, 158, 11, 0.65);
	background: linear-gradient(155deg, rgba(245, 158, 11, 0.22), var(--MI_THEME-panel));

	.reelCardIcon {
		background: linear-gradient(135deg, #f59e0b, #d97706);
		color: #fff;
	}

	.reelCardAmount {
		color: #d97706;
	}
}

.reelTier2 {
	border-color: rgba(139, 92, 246, 0.55);
	background: linear-gradient(155deg, rgba(139, 92, 246, 0.2), var(--MI_THEME-panel));

	.reelCardIcon {
		background: linear-gradient(135deg, #8b5cf6, #ec4899);
		color: #fff;
	}

	.reelCardAmount {
		color: #8b5cf6;
	}
}

.reelTier3 {
	border-color: rgba(14, 165, 233, 0.5);
	background: linear-gradient(155deg, rgba(14, 165, 233, 0.18), var(--MI_THEME-panel));

	.reelCardIcon {
		background: linear-gradient(135deg, #0284c7, #38bdf8);
		color: #fff;
	}

	.reelCardAmount {
		color: #0284c7;
	}
}

.reelTierOther {
	border-color: var(--MI_THEME-accent);
	background: linear-gradient(155deg, var(--MI_THEME-accentedBg), var(--MI_THEME-panel));

	.reelCardIcon {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent);
	}

	.reelCardAmount {
		color: var(--MI_THEME-accent);
	}
}

.reelCardWinner {
	transform: scale(1.05);
	box-shadow: 0 0 24px rgba(245, 158, 11, 0.45);
}

.reelCardIcon {
	width: 34px;
	height: 34px;
	border-radius: 10px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.15em;
}

.reelCardTier {
	font-size: 0.82em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.reelCardAmount {
	font-size: 1.05em;
	font-weight: 900;
	font-variant-numeric: tabular-nums;

	> small {
		font-size: 0.72em;
		font-weight: 600;
	}
}

/* 抽奖主按钮 */
.drawActionArea {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
}

.drawBtn {
	position: relative;
	overflow: hidden;
	min-width: 240px;
	padding: 15px 36px;
	border-radius: 999px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 10px;
	font-size: 1.12em;
	font-weight: 900;
	letter-spacing: 0.04em;
	color: #fff;
	background: linear-gradient(135deg, #f59e0b, var(--MI_THEME-accent));
	box-shadow: 0 10px 28px rgba(245, 158, 11, 0.36);
	animation: pulseRing 2.2s ease-in-out infinite;
	transition: transform 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease;

	&:hover:not(:disabled) {
		transform: translateY(-2px) scale(1.02);
		box-shadow: 0 14px 34px rgba(245, 158, 11, 0.45);
	}

	&:disabled {
		opacity: 0.8;
		cursor: wait;
	}
}

.drawBtnSpinning {
	animation: none;
}

.drawBtnGlow {
	position: absolute;
	inset: 0;
	width: 40%;
	background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.4), transparent);
	animation: goldSheen 2.8s ease-in-out infinite;
	pointer-events: none;
}

.drawSubHint {
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.unavailableBox {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 11px 18px;
	border-radius: 12px;
	font-size: 0.9em;
	font-weight: 600;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
	border: 1px solid var(--MI_THEME-divider);
}

/* 中奖结果揭晓卡 */
.winBanner {
	position: relative;
	overflow: hidden;
	border-radius: 18px;
	padding: 20px 22px;
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: 10px;
	border: 1.5px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-bg);
	animation: winnerPop 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.winTier1 {
	border-color: rgba(245, 158, 11, 0.72);
	background: linear-gradient(145deg, rgba(245, 158, 11, 0.2), var(--MI_THEME-bg));

	.winTierChip {
		background: linear-gradient(135deg, #f59e0b, #d97706);
		color: #fff;
	}

	.winPlus {
		color: #d97706;
	}
}

.winTier2 {
	border-color: rgba(139, 92, 246, 0.6);
	background: linear-gradient(145deg, rgba(139, 92, 246, 0.18), var(--MI_THEME-bg));

	.winTierChip {
		background: linear-gradient(135deg, #8b5cf6, #ec4899);
		color: #fff;
	}

	.winPlus {
		color: #8b5cf6;
	}
}

.winTier3 {
	border-color: rgba(14, 165, 233, 0.55);
	background: linear-gradient(145deg, rgba(14, 165, 233, 0.16), var(--MI_THEME-bg));

	.winTierChip {
		background: linear-gradient(135deg, #0284c7, #38bdf8);
		color: #fff;
	}

	.winPlus {
		color: #0284c7;
	}
}

.winTierOther {
	border-color: var(--MI_THEME-accent);
	background: linear-gradient(145deg, var(--MI_THEME-accentedBg), var(--MI_THEME-bg));

	.winTierChip {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent);
	}

	.winPlus {
		color: var(--MI_THEME-accent);
	}
}

.winGlow {
	position: absolute;
	top: -40px;
	left: 50%;
	transform: translateX(-50%);
	width: 240px;
	height: 110px;
	border-radius: 50%;
	background: radial-gradient(circle, rgba(251, 191, 36, 0.28), transparent 70%);
	pointer-events: none;
}

.winBadgeRow {
	position: relative;
	z-index: 1;
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

.winTierChip {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 4px 12px;
	border-radius: 999px;
	font-size: 0.9em;
	font-weight: 800;
}

.winNewTag {
	padding: 2px 8px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 700;
	background: rgba(16, 185, 129, 0.18);
	color: #10b981;
}

.winAmountRow {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: baseline;
	gap: 6px;
}

.winPlus {
	font-size: 2.35em;
	font-weight: 900;
	line-height: 1.1;
	font-variant-numeric: tabular-nums;
}

.winUnit {
	font-size: 0.95em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
}

.winSubLabel {
	font-size: 0.92em;
	font-weight: 600;
	color: var(--MI_THEME-fg);
}

.winNotice {
	position: relative;
	z-index: 1;
	display: inline-flex;
	align-items: center;
	flex-wrap: wrap;
	justify-content: center;
	gap: 5px;
	font-size: 0.84em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.winActions {
	position: relative;
	z-index: 1;
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: 8px;
	margin-top: 4px;
}

/* 奖品等级卡片与中奖榜单 */
.sectionCard {
	padding: 18px 20px;
	border-radius: 18px;
	display: flex;
	flex-direction: column;
	gap: 14px;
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
	font-size: 1.05em;
	font-weight: 800;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	color: var(--MI_THEME-fg);
}

.sectionSub {
	font-size: 0.84em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.prizeGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
	gap: 12px;
}

.prizeCard {
	padding: 14px 16px;
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.prizeCardTier1 {
	border-color: rgba(245, 158, 11, 0.55);
	background: linear-gradient(155deg, rgba(245, 158, 11, 0.12), var(--MI_THEME-bg));

	.prizeCardTag {
		background: rgba(245, 158, 11, 0.18);
		color: #d97706;
	}

	.prizeProgressBar {
		background: linear-gradient(90deg, #f59e0b, #fbbf24);
	}
}

.prizeCardTier2 {
	border-color: rgba(139, 92, 246, 0.45);
	background: linear-gradient(155deg, rgba(139, 92, 246, 0.1), var(--MI_THEME-bg));

	.prizeCardTag {
		background: rgba(139, 92, 246, 0.16);
		color: #8b5cf6;
	}

	.prizeProgressBar {
		background: linear-gradient(90deg, #8b5cf6, #ec4899);
	}
}

.prizeCardTier3 {
	border-color: rgba(14, 165, 233, 0.42);
	background: linear-gradient(155deg, rgba(14, 165, 233, 0.1), var(--MI_THEME-bg));

	.prizeCardTag {
		background: rgba(14, 165, 233, 0.16);
		color: #0284c7;
	}

	.prizeProgressBar {
		background: linear-gradient(90deg, #0284c7, #38bdf8);
	}
}

.prizeCardTierOther {
	.prizeCardTag {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-accent);
	}

	.prizeProgressBar {
		background: var(--MI_THEME-accent);
	}
}

.prizeCardSoldOut {
	opacity: 0.62;
}

.prizeCardTop {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.prizeCardTag {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 9px;
	border-radius: 999px;
	font-size: 0.82em;
	font-weight: 800;
}

.prizeChance {
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.prizeOutTag {
	font-size: 0.78em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
}

.prizeCardCredit {
	font-size: 1.45em;
	font-weight: 900;
	color: var(--MI_THEME-fg);
	font-variant-numeric: tabular-nums;

	> small {
		font-size: 0.56em;
		font-weight: 600;
		color: var(--MI_THEME-fgTransparentWeak);
	}
}

.prizeCardLabel {
	font-size: 0.84em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.prizeProgressWrap {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin-top: auto;
}

.prizeProgressTrack {
	height: 6px;
	border-radius: 999px;
	background: var(--MI_THEME-divider);
	overflow: hidden;
}

.prizeProgressBar {
	height: 100%;
	border-radius: 999px;
	transition: width 0.35s ease;
}

.prizeProgressMeta {
	display: flex;
	justify-content: space-between;
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.tierFilters {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.filterPill {
	padding: 4px 10px;
	border-radius: 999px;
	font-size: 0.8em;
	font-weight: 600;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
	border: 1px solid var(--MI_THEME-divider);

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.filterPillActive {
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	border-color: var(--MI_THEME-accent);

	&:hover {
		color: var(--MI_THEME-fgOnAccent);
	}
}

.winnersEmpty {
	padding: 24px 0;
	text-align: center;
	font-size: 0.9em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.winnersList {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.winnerRow {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 9px 12px;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
}

.winnerRowMine {
	border-color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
}

.winnerAvatar {
	width: 34px;
	height: 34px;
	border-radius: 50%;
	flex-shrink: 0;
}

.winnerAvatarFallback {
	width: 34px;
	height: 34px;
	border-radius: 50%;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--MI_THEME-panel);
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

.winnerNameLine {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 0.92em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.meBadge {
	padding: 1px 6px;
	border-radius: 999px;
	font-size: 0.72em;
	font-weight: 800;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
}

.winnerTime {
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.winnerTierChip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 9px;
	border-radius: 999px;
	font-size: 0.8em;
	font-weight: 700;
	flex-shrink: 0;
}

.chipTier1 {
	background: rgba(245, 158, 11, 0.18);
	color: #d97706;
}

.chipTier2 {
	background: rgba(139, 92, 246, 0.16);
	color: #8b5cf6;
}

.chipTier3 {
	background: rgba(14, 165, 233, 0.16);
	color: #0284c7;
}

.chipTierOther {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}

.winnerCredit {
	font-size: 0.95em;
	font-weight: 800;
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
	flex-shrink: 0;
}

@media (max-width: 600px) {
	.stageHero {
		padding: 16px 14px 20px;
	}

	.heroTitle {
		font-size: 1.35em;
	}

	.danmakuHint {
		display: none;
	}

	.reelMaskLeft,
	.reelMaskRight {
		width: 34px;
	}
}

@media (prefers-reduced-motion: reduce) {
	.stageOrbA,
	.stageOrbB,
	.statusDot,
	.danmakuTrack,
	.bulletTier2,
	.bulletSheen,
	.drawBtn,
	.drawBtnGlow,
	.winBanner {
		animation: none;
	}
}
</style>
