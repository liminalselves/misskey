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
			<!-- 活动信息头卡 -->
			<section v-panel :class="$style.headerCard">
				<div :class="$style.topBar">
					<button type="button" class="_button" :class="$style.backLink" @click="goBackList">
						<i class="ti ti-arrow-left"></i>
						<span>全部抽奖</span>
					</button>
					<div :class="$style.topBarRight">
						<button
							type="button"
							class="_button"
							:class="$style.soundToggle"
							:title="soundMuted ? '开启开奖音效' : '静音开奖音效'"
							:aria-label="soundMuted ? '开启开奖音效' : '静音开奖音效'"
							@click="toggleSound"
						>
							<i :class="soundMuted ? 'ti ti-volume-off' : 'ti ti-volume'"></i>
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

			<!-- 核心抽奖舞台：不重复弹幕发射器 + 60fps 景深棘轮抽奖机 + 光学特效层 -->
			<section ref="stageCardEl" v-panel :class="$style.stageCard">
				<canvas ref="vfxCanvas" :class="$style.vfxCanvas" aria-hidden="true"></canvas>

				<!-- 真实事件流弹幕区（同一条中奖记录绝不同屏重复刷屏） -->
				<div
					ref="danmakuBoxEl"
					:class="[$style.danmakuBox, danmakuPaused ? $style.danmakuPaused : null]"
					aria-label="实时中奖动态"
					@mouseenter="danmakuPaused = true"
					@mouseleave="danmakuPaused = false"
				>
					<div v-if="recentWinners.length === 0" :class="$style.danmakuEmpty">
						<i class="ti ti-broadcast"></i>
						<span>暂无中奖记录，开奖后将在此实时滚动展示</span>
					</div>
					<div
						v-else
						:class="$style.danmakuStage"
						:style="{ height: `${activeLaneCount * 36 + 10}px`, '--danmaku-w': `${danmakuWidthPx}px` }"
					>
						<div
							v-for="bullet in activeBullets"
							:key="bullet.key"
							:class="[
								$style.danmakuBullet,
								bullet.winner.tierOrder <= 1 ? $style.bulletTier1 :
								bullet.winner.tierOrder === 2 ? $style.bulletTier2 :
								bullet.winner.tierOrder === 3 ? $style.bulletTier3 :
								$style.bulletTierOther,
								bullet.isMine ? $style.bulletMine : null,
							]"
							:style="{
								top: `${5 + bullet.lane * 36}px`,
								animationDuration: `${bullet.durationSec}s`,
							}"
							@animationend="removeBullet(bullet.key)"
						>
							<span v-if="bullet.winner.tierOrder <= 1" :class="$style.bulletSheen" aria-hidden="true"></span>
							<MkAvatar v-if="bullet.winner.user" :user="bullet.winner.user" :class="$style.bulletAvatar" :disablePreview="true"/>
							<span v-else :class="$style.bulletAvatarFallback"><i class="ti ti-user"></i></span>
							<span :class="$style.bulletUser">{{ displayWinnerName(bullet.winner.user) }}</span>
							<span :class="$style.bulletTier">
								<i :class="tierIconClass(bullet.winner.tierOrder)"></i>
								{{ bullet.winner.tierName }}
							</span>
							<span :class="$style.bulletCredit">+{{ formatLotteryCredit(bullet.winner.creditAmount) }}</span>
						</div>
					</div>
				</div>

				<!-- 60fps 景深棘轮抽奖机 -->
				<div
					ref="reelViewportEl"
					:class="[
						$style.reelViewport,
						isSpinning ? $style.reelViewportSpinning : null,
						revealFlashTier === 1 ? $style.reelFlashTier1 :
						revealFlashTier === 2 ? $style.reelFlashTier2 :
						revealFlashTier === 3 ? $style.reelFlashTier3 :
						revealFlashTier != null ? $style.reelFlashTierOther : null,
					]"
				>
					<!-- 上下精密刻度尺纹 -->
					<div :class="$style.rulerTop" aria-hidden="true"></div>
					<div :class="$style.rulerBottom" aria-hidden="true"></div>

					<!-- 物理摆动中心准星针 -->
					<div
						:class="[$style.gatePointerTop, isSpinning ? $style.gatePointerActive : null]"
						:style="{ transform: `translateX(-50%) rotate(${pointerAngle}deg)` }"
						aria-hidden="true"
					>
						<i class="ti ti-caret-down-filled"></i>
					</div>
					<div
						:class="[$style.gatePointerBottom, isSpinning ? $style.gatePointerActive : null]"
						:style="{ transform: `translateX(-50%) rotate(${-pointerAngle}deg)` }"
						aria-hidden="true"
					>
						<i class="ti ti-caret-up-filled"></i>
					</div>

					<!-- 中心光学准星框 + 细准星线 -->
					<div :class="[$style.gateFrame, isSpinning ? $style.gateFrameActive : null]" aria-hidden="true"></div>
					<div :class="$style.reelMaskLeft" aria-hidden="true"></div>
					<div :class="$style.reelMaskRight" aria-hidden="true"></div>

					<div
						ref="reelStripEl"
						:class="$style.reelStrip"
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
								landedCardIndex === idx ? $style.ticketLocked : null,
							]"
						>
							<span :class="$style.ticketTopBar" aria-hidden="true"></span>
							<span v-if="landedCardIndex === idx && justWon" :class="$style.ticketSpecular" aria-hidden="true"></span>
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
							<span :class="$style.resultAmount">+{{ displayedWinAmount }}</span>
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
						<MkButton small rounded @click="replayRevealVfx"><i class="ti ti-sparkles"></i> 重放光效</MkButton>
					</div>
				</div>

				<!-- 抽奖按钮 / 开奖中跳过按钮 / 不可抽提示 -->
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
						<span>{{ isSpinning ? spinPhaseLabel : '开始抽奖' }}</span>
					</button>
					<div v-else :class="$style.unavailableNotice">
						<i class="ti ti-info-circle"></i>
						<span v-if="lottery.status === 'scheduled'">活动将于 {{ formatLotteryDateTime(lottery.startsAt) }} 开启</span>
						<span v-else-if="lottery.status === 'stopped'">本场抽奖已由管理员提前停止</span>
						<span v-else-if="lottery.status === 'ended'">本场抽奖已结束</span>
						<span v-else-if="lottery.remainingPrizes <= 0">本场奖品已全部抽完</span>
					</div>
					<div v-if="isSpinning" :class="$style.skipRow">
						<button type="button" class="_button" :class="$style.skipBtn" @click="skipSpinAnimation">
							跳过动画
						</button>
					</div>
					<span v-else-if="canDrawNow" :class="$style.drawHint">每人限抽 1 次 · 按剩余份数权重抽取 · 中奖额度自动入账</span>
				</div>
			</section>

			<!-- 奖品设置与实时概率 -->
			<section v-panel :class="$style.sectionCard">
				<div :class="$style.sectionHead">
					<h2 :class="$style.sectionTitle">奖品设置</h2>
					<span :class="$style.sectionMeta">按剩余份数权重抽取 · 余 {{ lottery.remainingPrizes }}/{{ lottery.totalPrizes }} 份</span>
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
	tierIconClass,
} from '@/utility/agent-lottery.js';
import type {
	LotteryPrize,
	LotteryWinner,
	PublicLottery,
} from '@/utility/agent-lottery.js';
import { LotteryAudioEngine, LotteryOpticalVfx } from '@/utility/agent-lottery-fx.js';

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
const spinPhaseLabel = ref('开奖中…');
const justWon = ref(false);
const latestBalance = ref<number | null>(null);
const revealFlashTier = ref<number | null>(null);
const animatedWinAmount = ref<number | null>(null);

const audio = new LotteryAudioEngine();
const vfx = new LotteryOpticalVfx();
const soundMuted = ref(audio.isMuted());

const clockOffsetMs = ref(0);
const nowMs = ref(Date.now());
let tickTimer: number | null = null;
let pollTimer: number | null = null;
let spinRafId: number | null = null;
let countUpRafId: number | null = null;
let flashTimer: number | null = null;
let resizeObserver: ResizeObserver | null = null;
let loadSeq = 0;

// ===== 真实不重复弹幕发射器 =====
type ActiveBullet = {
	key: string;
	winnerId: string;
	winner: LotteryWinner;
	lane: number;
	isMine: boolean;
	durationSec: number;
};

const danmakuBoxEl = useTemplateRef('danmakuBoxEl');
const danmakuWidthPx = ref(720);
const danmakuPaused = ref(false);
const activeBullets = ref<ActiveBullet[]>([]);
const isNarrowViewport = ref(typeof window !== 'undefined' ? window.innerWidth <= 560 : false);
let danmakuScheduler: number | null = null;
let bulletKeySeq = 1;
let emitCursor = 0;
let laneReadyAt: number[] = [0, 0, 0];

const activeLaneCount = computed(() => {
	const count = recentWinners.value.length;
	if (count === 0) return 0;
	if (count <= 2) return 1;
	if (count <= 5 || isNarrowViewport.value) return 2;
	return 3;
});

function removeBullet(key: string) {
	activeBullets.value = activeBullets.value.filter(b => b.key !== key);
}

function tryEmitDanmaku(forceWinner?: LotteryWinner) {
	if (danmakuPaused.value || window.document.visibilityState !== 'visible') return;
	const pool = recentWinners.value;
	const lanes = activeLaneCount.value;
	if (lanes <= 0 || (pool.length === 0 && !forceWinner)) return;

	const now = Date.now();
	let chosenLane = -1;
	if (forceWinner) {
		chosenLane = Math.floor(lanes / 2);
	} else {
		for (let i = 0; i < lanes; i++) {
			const idx = (emitCursor + i) % lanes;
			if (now >= (laneReadyAt[idx] ?? 0)) {
				chosenLane = idx;
				break;
			}
		}
		if (chosenLane < 0) return;
	}

	// 严格去重：同一条中奖记录若仍在屏幕中飞行，绝不重复发射
	let winner: LotteryWinner | null = null;
	if (forceWinner) {
		activeBullets.value = activeBullets.value.filter(b => b.winnerId !== forceWinner.id);
		winner = forceWinner;
	} else {
		for (let step = 0; step < pool.length; step++) {
			const cand = pool[(emitCursor + step) % pool.length];
			if (!activeBullets.value.some(b => b.winnerId === cand.id)) {
				winner = cand;
				emitCursor = (emitCursor + step + 1) % pool.length;
				break;
			}
		}
	}
	if (!winner) return;

	const width = danmakuBoxEl.value?.clientWidth || danmakuWidthPx.value;
	danmakuWidthPx.value = Math.max(260, width);
	// 按屏幕宽度自适应飞行速度（约 82px/s，手机和桌面观感统一且从容）
	const baseSec = Math.max(7.2, Math.min(13.5, (danmakuWidthPx.value + 240) / 84));
	const durationSec = Number((baseSec + (chosenLane % 2) * 0.9).toFixed(2));

	// 同轨道下一条安全冷却时间，避免后发追尾重叠
	laneReadyAt[chosenLane] = now + Math.max(2600, Math.round(durationSec * 420));

	activeBullets.value.push({
		key: `b-${bulletKeySeq++}-${winner.id}`,
		winnerId: winner.id,
		winner,
		lane: chosenLane,
		isMine: Boolean($i && winner.user?.id === $i.id),
		durationSec,
	});
}

function startDanmakuScheduler() {
	stopDanmakuScheduler();
	if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
	// 首次立即发射一条，其余按自然节拍陆续出现
	window.setTimeout(() => tryEmitDanmaku(), 120);
	danmakuScheduler = window.setInterval(() => {
		tryEmitDanmaku();
	}, 1150);
}

function stopDanmakuScheduler() {
	if (danmakuScheduler != null) {
		window.clearInterval(danmakuScheduler);
		danmakuScheduler = null;
	}
}

// ===== 60fps 景深物理滚轮状态 =====
type ReelCard = {
	key: string;
	prizeId: string;
	tierOrder: number;
	tierName: string;
	creditAmount: number;
};

type CommittedWin = {
	id: string;
	drawnAt: string;
	prizeId: string;
	tierOrder: number;
	tierName: string;
	prizeLabel: string | null;
	creditAmount: number;
};

const REEL_LANDING_INDEX = 36;
const REEL_TOTAL_CARDS = 44;
const SPIN_TOTAL_MS = 4300;
const NOTIFY_DELAY_MS = 4350;

const stageCardEl = useTemplateRef('stageCardEl');
const reelViewportEl = useTemplateRef('reelViewportEl');
const reelStripEl = useTemplateRef('reelStripEl');
const vfxCanvas = useTemplateRef('vfxCanvas');

const reelCards = ref<ReelCard[]>([]);
const reelTranslateX = ref(0);
const pointerAngle = ref(0);
const landedCardIndex = ref<number | null>(null);
let activeCenterIndex = 0;
let pendingSpinResult: { win: CommittedWin; remainingPrizes: number; targetX: number } | null = null;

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

const displayedWinAmount = computed(() => {
	if (animatedWinAmount.value != null) {
		return formatLotteryCredit(animatedWinAmount.value);
	}
	return revealedWin.value ? formatLotteryCredit(revealedWin.value.creditAmount) : '0';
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

function toggleSound() {
	soundMuted.value = !soundMuted.value;
	audio.setMuted(soundMuted.value);
	if (!soundMuted.value) {
		audio.unlock();
		audio.playLockClick();
	}
}

function getReelCenterInStage(): { x: number; y: number } {
	const stageEl = stageCardEl.value;
	const vpEl = reelViewportEl.value;
	if (!stageEl || !vpEl) return { x: 300, y: 180 };
	const sr = stageEl.getBoundingClientRect();
	const vr = vpEl.getBoundingClientRect();
	return {
		x: vr.left - sr.left + vr.width / 2,
		y: vr.top - sr.top + vr.height / 2,
	};
}

function computeCenterTranslateX(cardIndex: number): number {
	const vpWidth = reelViewportEl.value?.clientWidth ?? 600;
	const stripEl = reelStripEl.value;
	const targetCard = stripEl?.children.item(cardIndex) as HTMLElement | null;
	if (targetCard && targetCard.offsetWidth > 0) {
		return Math.round(vpWidth / 2 - (targetCard.offsetLeft + targetCard.offsetWidth / 2));
	}
	return Math.round(vpWidth / 2 - (cardIndex * 146 + 68));
}

/** 实时更新每张卡片基于准星距离的 3D 景深缩放、倾角与透明度（直接写 DOM transform，60fps 无 Vue 开销） */
function applyReelPerspective(translateX: number) {
	const vpEl = reelViewportEl.value;
	const stripEl = reelStripEl.value;
	if (!vpEl || !stripEl) return;
	const vpHalf = vpEl.clientWidth / 2;
	if (vpHalf <= 0) return;

	const children = stripEl.children;
	for (let i = 0; i < children.length; i++) {
		const card = children[i] as HTMLElement;
		const cardCenterInVp = translateX + card.offsetLeft + card.offsetWidth / 2;
		const norm = (cardCenterInVp - vpHalf) / (vpHalf * 0.95);
		const clamped = Math.max(-1.35, Math.min(1.35, norm));
		const abs = Math.min(1, Math.abs(clamped));
		const scale = 1.05 - abs * 0.13;
		const rotY = -clamped * 11;
		const opacity = 1 - abs * 0.44;
		card.style.transform = `perspective(720px) rotateY(${rotY.toFixed(2)}deg) scale3d(${scale.toFixed(3)}, ${scale.toFixed(3)}, 1)`;
		card.style.opacity = opacity.toFixed(3);
	}
}

function findCardIndexAtCenter(translateX: number): number {
	const vpEl = reelViewportEl.value;
	const stripEl = reelStripEl.value;
	if (!vpEl || !stripEl) return -1;
	const vpHalf = vpEl.clientWidth / 2;
	let bestIdx = -1;
	let bestDist = Number.POSITIVE_INFINITY;
	const children = stripEl.children;
	for (let i = 0; i < children.length; i++) {
		const card = children[i] as HTMLElement;
		const dist = Math.abs((translateX + card.offsetLeft + card.offsetWidth / 2) - vpHalf);
		if (dist < bestDist) {
			bestDist = dist;
			bestIdx = i;
		}
	}
	return bestIdx;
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
	landedCardIndex.value = myWin ? centerIdx : null;
	activeCenterIndex = centerIdx;
	await nextTick();
	const x = computeCenterTranslateX(centerIdx);
	reelTranslateX.value = x;
	applyReelPerspective(x);
}

function buildSpinReel(prizes: LotteryPrize[], win: CommittedWin): ReelCard[] {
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

/** 4 阶段物理轨道曲线：回拉蓄力 → 顺滑加速 → 长尾减速悬念 → 轻微过冲回弹落锁 */
function sampleSpinPosition(elapsedMs: number, startX: number, targetX: number): { x: number; phase: 'pull' | 'cruise' | 'brake' | 'settle' } {
	const pullMs = 320;
	const settleStartMs = 3920;
	const pullDist = 26;
	const overshootPx = 7;

	if (elapsedMs < pullMs) {
		const t = elapsedMs / pullMs;
		const ease = Math.sin((t * Math.PI) / 2);
		return { x: startX + pullDist * ease, phase: 'pull' };
	}

	if (elapsedMs < settleStartMs) {
		const t = (elapsedMs - pullMs) / (settleStartMs - pullMs);
		// 前 18% 加速，后 82% 四次方阻尼长减速，精准到达 targetX - overshootPx
		const ease = t < 0.16
			? (t / 0.16) * (t / 0.16) * 0.11
			: 0.11 + (1 - Math.pow(1 - (t - 0.16) / 0.84, 4.1)) * 0.89;
		const x = (startX + pullDist) + ((targetX - overshootPx) - (startX + pullDist)) * ease;
		return { x, phase: t < 0.42 ? 'cruise' : 'brake' };
	}

	const t = Math.min(1, (elapsedMs - settleStartMs) / (SPIN_TOTAL_MS - settleStartMs));
	// 轻微弹性回中（磁吸落锁感）
	const ease = 1 - Math.pow(1 - t, 3);
	const x = (targetX - overshootPx) + overshootPx * ease;
	return { x, phase: 'settle' };
}

function animateWinCounter(targetAmount: number) {
	if (countUpRafId != null) window.cancelAnimationFrame(countUpRafId);
	if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
		animatedWinAmount.value = targetAmount;
		return;
	}
	const start = performance.now();
	const duration = 680;
	const step = (ts: number) => {
		const p = Math.min(1, (ts - start) / duration);
		const eased = 1 - Math.pow(1 - p, 3);
		animatedWinAmount.value = Math.round(targetAmount * eased * 100) / 100;
		if (p < 1) {
			countUpRafId = window.requestAnimationFrame(step);
		} else {
			animatedWinAmount.value = targetAmount;
			countUpRafId = null;
		}
	};
	countUpRafId = window.requestAnimationFrame(step);
}

function replayRevealVfx() {
	if (!revealedWin.value) return;
	audio.unlock();
	const center = getReelCenterInStage();
	vfx.attach(vfxCanvas.value);
	vfx.triggerReveal(revealedWin.value.tierOrder, center.x, center.y);
	audio.playRevealChord(revealedWin.value.tierOrder);
}

async function startDraw() {
	if (!lottery.value || isSpinning.value || drawPending.value) return;
	audio.unlock();
	drawPending.value = true;
	const reducedMotion = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

	try {
		// 通知后端延后推送站内通知（等待开奖动画结束），彻底根治侧边栏与弹窗剧透
		const res = await lotteryApi.draw(lottery.value.id, reducedMotion ? 0 : NOTIFY_DELAY_MS);
		const win: CommittedWin = res.winner;
		latestBalance.value = res.newBalance;

		const cards = buildSpinReel(lottery.value.prizes, win);
		isSpinning.value = true;
		spinPhaseLabel.value = '蓄力中…';
		landedCardIndex.value = null;
		revealFlashTier.value = null;
		activeCenterIndex = REEL_LANDING_INDEX;
		reelCards.value = cards;

		await nextTick();
		vfx.attach(vfxCanvas.value);

		const startX = computeCenterTranslateX(2);
		const targetX = computeCenterTranslateX(REEL_LANDING_INDEX);
		pendingSpinResult = { win, remainingPrizes: res.remainingPrizes, targetX };

		if (reducedMotion) {
			reelTranslateX.value = targetX;
			applyReelPerspective(targetX);
			finishDrawReveal(win, res.remainingPrizes);
			return;
		}

		reelTranslateX.value = startX;
		applyReelPerspective(startX);
		audio.playPullback();

		const startTs = performance.now();
		let prevX = startX;
		let prevTs = startTs;
		let lastCardIdx = findCardIndexAtCenter(startX);
		let currentPointerAngle = 0;

		const loop = (ts: number) => {
			const elapsed = ts - startTs;
			const dt = Math.max(0.001, (ts - prevTs) / 1000);
			prevTs = ts;

			const { x, phase } = sampleSpinPosition(elapsed, startX, targetX);
			const speedPxPerSec = Math.abs(x - prevX) / dt;
			const speedNorm = Math.min(1, speedPxPerSec / 2600);
			prevX = x;

			if (phase === 'pull') spinPhaseLabel.value = '蓄力中…';
			else if (phase === 'cruise') spinPhaseLabel.value = '正在开奖…';
			else if (phase === 'brake') spinPhaseLabel.value = '即将揭晓…';
			else spinPhaseLabel.value = '锁定奖品…';

			reelTranslateX.value = x;
			applyReelPerspective(x);

			// 棘轮刻度触发：每跨过一张卡片敲击一次指针并合成机械滴答声
			const crossedIdx = findCardIndexAtCenter(x);
			if (crossedIdx >= 0 && crossedIdx !== lastCardIdx && phase !== 'pull') {
				lastCardIdx = crossedIdx;
				audio.playDetentTick(speedNorm);
				currentPointerAngle = -Math.min(15, 6 + speedNorm * 9);
				if (phase === 'brake' && speedNorm < 0.45) {
					const crossedCard = reelCards.value[crossedIdx];
					const center = getReelCenterInStage();
					vfx.emitGateSpark(center.x, center.y, crossedCard?.tierOrder ?? 3, 0.55 + (1 - speedNorm) * 0.45);
				}
			}

			// 指针阻尼回正
			currentPointerAngle *= Math.pow(0.76, dt * 60);
			pointerAngle.value = Math.abs(currentPointerAngle) < 0.15 ? 0 : Number(currentPointerAngle.toFixed(2));

			if (elapsed < SPIN_TOTAL_MS) {
				spinRafId = window.requestAnimationFrame(loop);
			} else {
				spinRafId = null;
				pointerAngle.value = 0;
				reelTranslateX.value = targetX;
				applyReelPerspective(targetX);
				finishDrawReveal(win, res.remainingPrizes);
			}
		};

		spinRafId = window.requestAnimationFrame(loop);
	} catch (err) {
		os.alert({
			type: 'error',
			text: formatApiError(err),
		});
		void loadDetail(false);
	} finally {
		drawPending.value = false;
	}
}

function skipSpinAnimation() {
	if (!isSpinning.value || !pendingSpinResult) return;
	if (spinRafId != null) {
		window.cancelAnimationFrame(spinRafId);
		spinRafId = null;
	}
	pointerAngle.value = 0;
	const { win, remainingPrizes, targetX } = pendingSpinResult;
	reelTranslateX.value = targetX;
	applyReelPerspective(targetX);
	finishDrawReveal(win, remainingPrizes);
}

function finishDrawReveal(win: CommittedWin, remainingPrizes: number) {
	pendingSpinResult = null;
	isSpinning.value = false;
	landedCardIndex.value = REEL_LANDING_INDEX;
	justWon.value = true;
	revealFlashTier.value = win.tierOrder;
	if (flashTimer != null) window.clearTimeout(flashTimer);
	flashTimer = window.setTimeout(() => {
		revealFlashTier.value = null;
	}, 900);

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
		const mineWinner: LotteryWinner = {
			id: win.id,
			drawnAt: win.drawnAt,
			tierOrder: win.tierOrder,
			tierName: win.tierName,
			prizeLabel: win.prizeLabel,
			creditAmount: win.creditAmount,
			user: $i,
		};
		if (!recentWinners.value.some(w => w.id === win.id)) {
			recentWinners.value = [mineWinner, ...recentWinners.value].slice(0, 60);
		}
		// 立即发射一条本人专属中奖弹幕（不重复刷屏）
		window.setTimeout(() => tryEmitDanmaku(mineWinner), 180);
	}

	audio.playLockClick();
	audio.playRevealChord(win.tierOrder);
	animateWinCounter(win.creditAmount);
	void nextTick(() => {
		const center = getReelCenterInStage();
		vfx.attach(vfxCanvas.value);
		vfx.triggerReveal(win.tierOrder, center.x, center.y);
	});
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
		if (res.recentWinners.length > 0 && danmakuScheduler == null) {
			startDanmakuScheduler();
		}
	} catch (err) {
		if (seq !== loadSeq) return;
		loadError.value = formatApiError(err);
	} finally {
		if (seq === loadSeq) loading.value = false;
	}
}

function goBackList() {
	router.push('/agents', { query: { view: 'lottery' } });
}

function goMyStats() {
	router.push('/agents', { query: { view: 'my-stats' } });
}

watch(() => props.lotteryId, () => {
	if (spinRafId != null) {
		window.cancelAnimationFrame(spinRafId);
		spinRafId = null;
	}
	isSpinning.value = false;
	reelCards.value = [];
	activeBullets.value = [];
	laneReadyAt = [0, 0, 0];
	emitCursor = 0;
	landedCardIndex.value = null;
	justWon.value = false;
	latestBalance.value = null;
	animatedWinAmount.value = null;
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
			isNarrowViewport.value = window.innerWidth <= 560;
			if (danmakuBoxEl.value) {
				danmakuWidthPx.value = Math.max(260, danmakuBoxEl.value.clientWidth);
			}
			if (!isSpinning.value && reelCards.value.length > 0) {
				const x = computeCenterTranslateX(activeCenterIndex);
				reelTranslateX.value = x;
				applyReelPerspective(x);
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
	stopDanmakuScheduler();
	if (resizeObserver) resizeObserver.disconnect();
	if (tickTimer != null) window.clearInterval(tickTimer);
	if (pollTimer != null) window.clearInterval(pollTimer);
	if (flashTimer != null) window.clearTimeout(flashTimer);
	if (spinRafId != null) window.cancelAnimationFrame(spinRafId);
	if (countUpRafId != null) window.cancelAnimationFrame(countUpRafId);
	vfx.dispose();
	audio.dispose();
});
</script>

<style lang="scss" module>
@keyframes danmakuFly {
	0% { transform: translate3d(0, 0, 0); }
	100% { transform: translate3d(calc(-100% - var(--danmaku-w, 720px) - 32px), 0, 0); }
}

@keyframes goldSheen {
	0% { transform: translateX(-140%) skewX(-22deg); }
	38%, 100% { transform: translateX(300%) skewX(-22deg); }
}

@keyframes specularSweep {
	0% { transform: translateX(-160%) skewX(-24deg); opacity: 0; }
	15% { opacity: 1; }
	100% { transform: translateX(260%) skewX(-24deg); opacity: 0; }
}

@keyframes epicBreath {
	0%, 100% { border-color: rgba(147, 102, 249, 0.42); }
	50% { border-color: rgba(186, 154, 255, 0.88); }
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

.topBarRight {
	display: inline-flex;
	align-items: center;
	gap: 10px;
}

.soundToggle {
	width: 28px;
	height: 28px;
	border-radius: 8px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.96em;
	transition: background-color 0.15s ease, color 0.15s ease;

	&:hover {
		background: var(--MI_THEME-accentedBg);
		color: var(--MI_THEME-fg);
	}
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

.statusActive { color: var(--MI_THEME-success); }
.statusScheduled { color: var(--MI_THEME-accent); }
.statusStopped { color: var(--MI_THEME-error); }
.statusEnded { color: var(--MI_THEME-fgTransparentWeak); }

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

.vfxCanvas {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;
	z-index: 6;
}

/* 真实不重复弹幕区 */
.danmakuBox {
	position: relative;
	z-index: 2;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	overflow: hidden;
}

.danmakuPaused .danmakuBullet {
	animation-play-state: paused;
}

.danmakuEmpty {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	padding: 10px 14px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.danmakuStage {
	position: relative;
	width: 100%;
	overflow: hidden;
	mask-image: linear-gradient(90deg, transparent, #000 5%, #000 95%, transparent);
}

.danmakuBullet {
	position: absolute;
	left: 100%;
	overflow: hidden;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	height: 28px;
	padding: 0 11px 0 4px;
	border-radius: 999px;
	font-size: 0.8em;
	white-space: nowrap;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-fg);
	will-change: transform;
	animation-name: danmakuFly;
	animation-timing-function: linear;
	animation-fill-mode: forwards;
}

.bulletTier1 {
	border-color: rgba(245, 196, 81, 0.72);
	box-shadow: 0 0 12px rgba(245, 196, 81, 0.16);

	.bulletTier { color: #e5a00d; }
	.bulletCredit { color: #e5a00d; font-weight: 800; }
}

.bulletTier2 {
	border-color: rgba(147, 102, 249, 0.55);
	animation: danmakuFly linear forwards, epicBreath 2.6s ease-in-out infinite;

	.bulletTier { color: #9366f9; }
	.bulletCredit { color: #9366f9; font-weight: 700; }
}

.bulletTier3 {
	border-color: rgba(43, 154, 227, 0.48);

	.bulletTier { color: #2b9ae3; }
	.bulletCredit { color: #2b9ae3; font-weight: 700; }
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
	background: linear-gradient(90deg, transparent, rgba(251, 191, 36, 0.34), transparent);
	animation: goldSheen 3.2s ease-in-out infinite;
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
	font-size: 0.78em;
}

.bulletUser {
	font-weight: 600;
	max-width: 100px;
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

/* 60fps 景深棘轮抽奖机 */
.reelViewport {
	position: relative;
	z-index: 2;
	overflow: hidden;
	height: 152px;
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	box-shadow: inset 0 2px 14px rgba(0, 0, 0, 0.14);
	display: flex;
	align-items: center;
	transition: border-color 0.25s ease, box-shadow 0.3s ease;
}

.reelViewportSpinning {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 60%, var(--MI_THEME-divider));
}

.reelFlashTier1 {
	border-color: rgba(245, 196, 81, 0.85);
	box-shadow: inset 0 0 30px rgba(245, 196, 81, 0.16), 0 0 24px rgba(245, 196, 81, 0.22);
}

.reelFlashTier2 {
	border-color: rgba(167, 139, 250, 0.82);
	box-shadow: inset 0 0 26px rgba(167, 139, 250, 0.15), 0 0 20px rgba(167, 139, 250, 0.2);
}

.reelFlashTier3 {
	border-color: rgba(56, 189, 248, 0.8);
	box-shadow: inset 0 0 24px rgba(56, 189, 248, 0.14), 0 0 18px rgba(56, 189, 248, 0.18);
}

.reelFlashTierOther {
	border-color: var(--MI_THEME-accent);
	box-shadow: inset 0 0 22px color-mix(in srgb, var(--MI_THEME-accent) 16%, transparent);
}

.rulerTop,
.rulerBottom {
	position: absolute;
	left: 0;
	right: 0;
	height: 6px;
	pointer-events: none;
	z-index: 3;
	opacity: 0.32;
	background-image: repeating-linear-gradient(
		90deg,
		var(--MI_THEME-fgTransparentWeak) 0 1px,
		transparent 1px 12px
	);
}

.rulerTop { top: 0; }
.rulerBottom { bottom: 0; }

.gatePointerTop,
.gatePointerBottom {
	position: absolute;
	left: 50%;
	z-index: 5;
	color: var(--MI_THEME-accent);
	font-size: 1.05em;
	line-height: 1;
	pointer-events: none;
	transform-origin: center;
	transition: color 0.2s ease;
}

.gatePointerActive {
	color: #f5c451;
}

.gatePointerTop { top: 3px; }
.gatePointerBottom { bottom: 3px; }

.gateFrame {
	position: absolute;
	left: 50%;
	top: 15px;
	bottom: 15px;
	width: 146px;
	transform: translateX(-50%);
	border-radius: 13px;
	border: 1.5px solid color-mix(in srgb, var(--MI_THEME-accent) 55%, transparent);
	box-shadow: 0 0 0 1px color-mix(in srgb, var(--MI_THEME-accent) 12%, transparent);
	pointer-events: none;
	z-index: 4;
	transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.gateFrameActive {
	border-color: rgba(245, 196, 81, 0.78);
	box-shadow: 0 0 18px rgba(245, 196, 81, 0.16);
}

.reelMaskLeft,
.reelMaskRight {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 64px;
	z-index: 4;
	pointer-events: none;
}

.reelMaskLeft {
	left: 0;
	background: linear-gradient(90deg, var(--MI_THEME-bg) 12%, transparent);
}

.reelMaskRight {
	right: 0;
	background: linear-gradient(270deg, var(--MI_THEME-bg) 12%, transparent);
}

.reelStrip {
	display: flex;
	align-items: center;
	gap: 10px;
	will-change: transform;
}

.ticketCard {
	position: relative;
	overflow: hidden;
	box-sizing: border-box;
	width: 136px;
	height: 106px;
	flex-shrink: 0;
	border-radius: 12px;
	padding: 15px 10px 10px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 3px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	text-align: center;
	will-change: transform, opacity;
}

.ticketTopBar {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	height: 3px;
}

.ticketSpecular {
	position: absolute;
	inset: 0;
	width: 48%;
	background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.45), transparent);
	animation: specularSweep 0.9s cubic-bezier(0.22, 1, 0.36, 1) forwards;
	pointer-events: none;
}

.ticketTier1 {
	.ticketTopBar { background: #e5a00d; }
	.ticketTier { color: #e5a00d; }
}

.ticketTier2 {
	.ticketTopBar { background: #9366f9; }
	.ticketTier { color: #9366f9; }
}

.ticketTier3 {
	.ticketTopBar { background: #2b9ae3; }
	.ticketTier { color: #2b9ae3; }
}

.ticketTierOther {
	.ticketTopBar { background: var(--MI_THEME-accent); }
	.ticketTier { color: var(--MI_THEME-accent); }
}

.ticketLocked {
	border-color: color-mix(in srgb, var(--MI_THEME-fg) 22%, var(--MI_THEME-divider));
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
	font-size: 1.36em;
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
		opacity: 0.75;
		cursor: wait;
	}
}

.drawBtnSpinning {
	opacity: 0.85;
}

.spinIcon {
	animation: spin 0.9s linear infinite;
}

.skipRow {
	display: flex;
	justify-content: center;
}

.skipBtn {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	padding: 2px 10px;
	border-radius: 6px;

	&:hover {
		color: var(--MI_THEME-fg);
		background: var(--MI_THEME-bg);
	}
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
	animation: resultEnter 0.34s cubic-bezier(0.22, 1, 0.36, 1);
}

.resultTier1 {
	box-shadow: inset 4px 0 0 #e5a00d;
	.resultTierTag { color: #e5a00d; }
	.resultAmount { color: #e5a00d; }
}

.resultTier2 {
	box-shadow: inset 4px 0 0 #9366f9;
	.resultTierTag { color: #9366f9; }
	.resultAmount { color: #9366f9; }
}

.resultTier3 {
	box-shadow: inset 4px 0 0 #2b9ae3;
	.resultTierTag { color: #2b9ae3; }
	.resultAmount { color: #2b9ae3; }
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
	font-size: 1.95em;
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

.textTier1 { color: #e5a00d; }
.textTier2 { color: #9366f9; }
.textTier3 { color: #2b9ae3; }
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

/* 分段筛选 */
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

	.reelViewport {
		height: 132px;
	}

	.gateFrame {
		width: 122px;
		top: 12px;
		bottom: 12px;
	}

	.ticketCard {
		width: 112px;
		height: 94px;
		padding: 13px 8px 8px;
	}

	.ticketAmount {
		font-size: 1.18em;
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
	.danmakuBullet,
	.bulletTier2,
	.bulletSheen,
	.ticketSpecular,
	.resultCard,
	.spinIcon {
		animation: none;
	}
}
</style>
