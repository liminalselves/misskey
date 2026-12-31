<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer" style="--MI_SPACER-w: 820px;">
		<MkLoading v-if="loading && !lottery"/>
		<MkResult v-else-if="loadError && !lottery" type="error" :text="loadError">
			<MkButton primary rounded @click="loadDetail(true)"><i class="ti ti-refresh"></i> 重试</MkButton>
		</MkResult>

		<div v-else-if="lottery" :class="$style.page" class="_gaps_m">
			<!-- 活动视觉头卡（精致建筑感 + 分格数字计时器） -->
			<section v-panel :class="$style.headerCard">
				<div :class="$style.headerAtmosphere" aria-hidden="true"></div>
				<div :class="$style.headerGridPattern" aria-hidden="true"></div>

				<div :class="$style.topBar">
					<button type="button" class="_button" :class="$style.backLink" @click="goBackList">
						<i class="ti ti-arrow-left"></i>
						<span>全部抽奖</span>
					</button>
					<div :class="$style.topBarRight">
						<button
							type="button"
							class="_button"
							:class="[$style.soundToggle, !soundMuted ? $style.soundToggleOn : null]"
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
						<div :class="$style.eyebrow">
							<i class="ti ti-gift"></i>
							<span>额度奖励抽奖</span>
						</div>
						<h1 :class="$style.title">{{ lottery.name }}</h1>
						<p v-if="lottery.description" :class="$style.desc">{{ lottery.description }}</p>
						<div :class="$style.timeRow">
							<i class="ti ti-calendar-time"></i>
							<span :class="$style.timeText">
								<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.startsAt) }}</span>
								<span :class="$style.timeSep">至</span>
								<span :class="$style.noBreak">{{ formatLotteryDateTime(lottery.endsAt) }}</span>
							</span>
						</div>
					</div>

					<!-- 精密分格计时仪 -->
					<div :class="$style.chronoPanel">
						<div :class="$style.chronoHead">
							<span>{{ lottery.status === 'active' ? '距结束' : lottery.status === 'scheduled' ? '距开始' : '活动状态' }}</span>
							<span :class="$style.chronoStock">余 {{ lottery.remainingPrizes }}/{{ lottery.totalPrizes }} 份</span>
						</div>

						<div v-if="lottery.status === 'active' || lottery.status === 'scheduled'" :class="$style.chronoDigits">
							<template v-if="countdownParts.days > 0">
								<div :class="$style.digitCell">
									<span :class="$style.digitNum">{{ countdownParts.daysText }}</span>
									<span :class="$style.digitUnit">天</span>
								</div>
								<span :class="$style.digitColon">:</span>
							</template>
							<div :class="$style.digitCell">
								<span :class="$style.digitNum">{{ countdownParts.hoursText }}</span>
								<span :class="$style.digitUnit">时</span>
							</div>
							<span :class="$style.digitColon">:</span>
							<div :class="$style.digitCell">
								<span :class="$style.digitNum">{{ countdownParts.minsText }}</span>
								<span :class="$style.digitUnit">分</span>
							</div>
							<span :class="$style.digitColon">:</span>
							<div :class="$style.digitCell">
								<span :class="$style.digitNum">{{ countdownParts.secsText }}</span>
								<span :class="$style.digitUnit">秒</span>
							</div>
						</div>
						<div v-else :class="$style.chronoEndedState">
							{{ lotteryStatusLabel(lottery.status, lottery.remainingPrizes) }}
						</div>

						<div :class="$style.chronoFoot">
							<span><i class="ti ti-users"></i> {{ lottery.winnerCount }} 人已中奖</span>
							<span :class="$style.chronoDivider">·</span>
							<span>中奖即时入账</span>
						</div>
					</div>
				</div>
			</section>

			<!-- 核心光学抽奖舞台 -->
			<section
				ref="stageCardEl"
				v-panel
				:class="[
					$style.stageCard,
					isSpinning ? $style.stageSpinning : null,
					activeRevealTier === 1 ? $style.stageRevealTier1 :
					activeRevealTier === 2 ? $style.stageRevealTier2 :
					activeRevealTier === 3 ? $style.stageRevealTier3 :
					activeRevealTier != null ? $style.stageRevealTierOther : null,
				]"
			>
				<!-- 前景精密粒子与 3D 箔片画布（严格从卡片边缘向外绽放，永不糊字） -->
				<canvas ref="vfxCanvas" :class="$style.vfxCanvas" aria-hidden="true"></canvas>

				<!-- 一体化实时中奖播报轨（严格按 winnerId 去重，绝不同屏重复刷屏） -->
				<div
					ref="danmakuBoxEl"
					:class="[$style.danmakuRail, danmakuPaused ? $style.danmakuPaused : null]"
					aria-label="实时中奖动态"
					@mouseenter="danmakuPaused = true"
					@mouseleave="danmakuPaused = false"
				>
					<div :class="$style.danmakuTag">
						<span :class="[$style.liveBeacon, recentWinners.length > 0 ? $style.liveBeaconOn : null]"></span>
						<span>实时播报</span>
					</div>

					<div v-if="recentWinners.length === 0" :class="$style.danmakuEmpty">
						<span>奖池已就绪，开奖后中奖喜讯将在此实时流动</span>
					</div>
					<div
						v-else
						:class="$style.danmakuTrack"
						:style="{ height: `${activeLaneCount * 34 + 6}px`, '--danmaku-w': `${danmakuWidthPx}px` }"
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
								top: `${3 + bullet.lane * 34}px`,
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

				<!-- 精密光学抽奖机舱（无重叠边框，景深卡片 + 中心激光准星线 + 物理摆动指针 + 背面体积光晕） -->
				<div
					ref="reelViewportEl"
					:class="[
						$style.reelChamber,
						isSpinning ? $style.chamberSpinning : null,
						spinPhase === 'brake' || spinPhase === 'settle' ? $style.chamberSuspense : null,
						activeRevealTier === 1 ? $style.chamberTier1 :
						activeRevealTier === 2 ? $style.chamberTier2 :
						activeRevealTier === 3 ? $style.chamberTier3 :
						activeRevealTier != null ? $style.chamberTierOther : null,
					]"
				>
					<!-- 背面柔和体积聚光与缓慢旋转光束（位于卡片背后，层次丰盈且完全不挡字） -->
					<div :class="$style.chamberSpotlight" aria-hidden="true"></div>
					<div v-if="activeRevealTier != null" :class="$style.chamberRays" aria-hidden="true"></div>

					<!-- 上下玻璃高光沿与精密游标刻度尺 -->
					<div :class="$style.chamberGlassGlint" aria-hidden="true"></div>
					<div
						v-if="isSpinning"
						:class="$style.chamberProgressLine"
						:style="{ transform: `scaleX(${spinProgress})` }"
						aria-hidden="true"
					></div>
					<div :class="$style.vernierTop" aria-hidden="true"></div>
					<div :class="$style.vernierBottom" aria-hidden="true"></div>

					<!-- 中心纤细光学准星线（穿过卡片背后，绝不切碎文字） -->
					<div
						:class="[
							$style.centerHairline,
							isSpinning ? $style.centerHairlineSpin : null,
							hairlinePulse ? $style.centerHairlinePulse : null,
						]"
						aria-hidden="true"
					></div>

					<!-- 上下精密机械指针（嵌于舱沿凹槽，与卡片保持充足安全净空） -->
					<div :class="$style.needleHousingTop" aria-hidden="true">
						<div
							:class="[$style.needlePin, isSpinning ? $style.needlePinActive : null]"
							:style="{ transform: `rotate(${pointerAngle}deg)` }"
						>
							<svg width="16" height="12" viewBox="0 0 16 12" fill="none">
								<path d="M8 11.5L1.5 1.5H14.5L8 11.5Z" fill="currentColor"/>
							</svg>
						</div>
					</div>
					<div :class="$style.needleHousingBottom" aria-hidden="true">
						<div
							:class="[$style.needlePin, isSpinning ? $style.needlePinActive : null]"
							:style="{ transform: `rotate(${-pointerAngle}deg)` }"
						>
							<svg width="16" height="12" viewBox="0 0 16 12" fill="none">
								<path d="M8 0.5L14.5 10.5H1.5L8 0.5Z" fill="currentColor"/>
							</svg>
						</div>
					</div>

					<!-- 左右柔和暗角遮罩 -->
					<div :class="$style.reelMaskLeft" aria-hidden="true"></div>
					<div :class="$style.reelMaskRight" aria-hidden="true"></div>

					<!-- 60fps 物理卡片带 -->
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
								isSpinning && scanningCardIndex === idx ? $style.ticketScanning : null,
								landedCardIndex === idx ? $style.ticketLocked : null,
								landedCardIndex !== null && landedCardIndex !== idx && !isSpinning ? $style.ticketDimmed : null,
							]"
						>
							<!-- 典藏卡细微几何暗纹与镜面反射层 -->
							<span :class="$style.ticketInnerRim" aria-hidden="true"></span>
							<span v-if="card.tierOrder <= 1" :class="$style.ticketIdleSheen" aria-hidden="true"></span>
							<span v-if="landedCardIndex === idx && justWon" :class="$style.ticketRevealSweep" aria-hidden="true"></span>

							<!-- 顶角精密索引角标 -->
							<span :class="$style.ticketIndex">{{ tierCodeLabel(card.tierOrder) }}</span>

							<!-- 奖品等级浮雕徽章 -->
							<div :class="$style.ticketCrestRow">
								<span :class="$style.ticketMedallion">
									<i :class="tierIconClass(card.tierOrder)"></i>
								</span>
								<span :class="$style.ticketTierName">{{ card.tierName }}</span>
							</div>

							<span :class="$style.ticketRule" aria-hidden="true"></span>

							<div :class="$style.ticketValueGroup">
								<span :class="$style.ticketAmount">{{ formatLotteryCredit(card.creditAmount) }}</span>
								<span :class="$style.ticketUnit">额度</span>
							</div>
						</div>
					</div>
				</div>

				<!-- 典藏级中奖纪念凭证卡（支持桌面端光标全息反光追踪） -->
				<div
					v-if="revealedWin && !isSpinning"
					ref="resultCardEl"
					:class="[
						$style.resultCard,
						revealedWin.tierOrder <= 1 ? $style.resultTier1 :
						revealedWin.tierOrder === 2 ? $style.resultTier2 :
						revealedWin.tierOrder === 3 ? $style.resultTier3 :
						$style.resultTierOther,
					]"
					:style="{ '--holo-x': `${resultHoloX}%`, '--holo-y': `${resultHoloY}%` }"
					@pointermove="onResultPointerMove"
					@pointerleave="onResultPointerLeave"
				>
					<div :class="$style.resultHoloLayer" aria-hidden="true"></div>

					<div :class="$style.resultMain">
						<div :class="$style.resultEmblem">
							<i :class="tierIconClass(revealedWin.tierOrder)"></i>
						</div>
						<div :class="$style.resultCopy">
							<div :class="$style.resultTopRow">
								<span :class="$style.resultTierTag">{{ revealedWin.tierName }}</span>
								<span :class="$style.resultVerified">
									<i class="ti ti-circle-check-filled"></i>
									{{ justWon ? '刚刚入账' : '已自动入账' }}
								</span>
							</div>
							<div :class="$style.resultAmountLine">
								<span :class="$style.resultPlus">+</span>
								<span :class="$style.resultAmount">{{ displayedWinAmount }}</span>
								<span :class="$style.resultUnit">额度奖励</span>
							</div>
							<div :class="$style.resultMetaRow">
								<span>类型：奖励</span>
								<span :class="$style.metaDot">·</span>
								<span>原因：{{ lottery.name }}</span>
								<template v-if="revealedWin.prizeLabel">
									<span :class="$style.metaDot">·</span>
									<span>{{ revealedWin.prizeLabel }}</span>
								</template>
								<template v-if="latestBalance != null">
									<span :class="$style.metaDot">·</span>
									<span>当前余额 {{ latestBalance.toFixed(2) }}</span>
								</template>
							</div>
						</div>
					</div>

					<div :class="$style.resultActions">
						<MkButton small rounded @click="goMyStats"><i class="ti ti-receipt"></i> 查看额度明细</MkButton>
						<MkButton small rounded @click="replayRevealVfx"><i class="ti ti-sparkles"></i> 重放光效</MkButton>
					</div>
				</div>

				<!-- 触感开奖控制栏 -->
				<div v-else :class="$style.drawBar">
					<button
						v-if="canDrawNow"
						type="button"
						class="_button"
						:class="[$style.drawBtn, isSpinning ? $style.drawBtnSpinning : null]"
						:disabled="isSpinning || drawPending"
						@click="startDraw"
					>
						<span v-if="!isSpinning" :class="$style.drawBtnSheen" aria-hidden="true"></span>
						<i v-if="isSpinning" class="ti ti-loader-2" :class="$style.spinIcon"></i>
						<i v-else class="ti ti-sparkles"></i>
						<span>{{ isSpinning ? spinPhaseLabel : '立即开始抽奖' }}</span>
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
							跳过动画直接揭晓
						</button>
					</div>
					<span v-else-if="canDrawNow" :class="$style.drawHint">
						每人限抽 1 次 · 按剩余份数权重抽取 · 中奖后额度即时入账
					</span>
				</div>
			</section>

			<!-- 奖品陈列橱窗（卡片式网格，告别空旷黑条） -->
			<section v-panel :class="$style.sectionCard">
				<div :class="$style.sectionHead">
					<div :class="$style.sectionTitleGroup">
						<h2 :class="$style.sectionTitle">奖池陈列</h2>
						<span :class="$style.sectionSub">无放回按余量加权抽取</span>
					</div>
					<span :class="$style.sectionMeta">总余量 {{ lottery.remainingPrizes }} / {{ lottery.totalPrizes }} 份</span>
				</div>

				<div :class="$style.prizeGrid">
					<div
						v-for="p in lottery.prizes"
						:key="p.id"
						:class="[
							$style.prizeShowcaseCard,
							p.tierOrder <= 1 ? $style.showcaseTier1 :
							p.tierOrder === 2 ? $style.showcaseTier2 :
							p.tierOrder === 3 ? $style.showcaseTier3 :
							$style.showcaseTierOther,
							p.remainingQuantity === 0 ? $style.showcaseSoldOut : null,
						]"
					>
						<div :class="$style.showcaseHead">
							<span :class="$style.showcaseTierChip">
								<i :class="tierIconClass(p.tierOrder)"></i>
								<span>{{ p.tierName }}</span>
							</span>
							<span
								v-if="lottery.status === 'active' && lottery.remainingPrizes > 0 && p.remainingQuantity > 0"
								:class="$style.showcaseOdds"
							>
								{{ ((p.remainingQuantity / lottery.remainingPrizes) * 100).toFixed(1) }}%
							</span>
							<span v-else-if="p.remainingQuantity === 0" :class="$style.showcaseSoldTag">已抽完</span>
						</div>

						<div :class="$style.showcaseValRow">
							<span :class="$style.showcaseVal">{{ formatLotteryCredit(p.creditAmount) }}</span>
							<span :class="$style.showcaseUnit">额度</span>
						</div>
						<div v-if="p.prizeLabel" :class="$style.showcaseExtra">{{ p.prizeLabel }}</div>

						<div :class="$style.showcaseFoot">
							<div :class="$style.showcaseProgressTrack">
								<div
									:class="$style.showcaseProgressFill"
									:style="{ width: `${p.totalQuantity > 0 ? Math.round((p.remainingQuantity / p.totalQuantity) * 100) : 0}%` }"
								></div>
							</div>
							<span :class="$style.showcaseQty">余 {{ p.remainingQuantity }}/{{ p.totalQuantity }}</span>
						</div>
					</div>
				</div>
			</section>

			<!-- 中奖名单 -->
			<section v-panel :class="$style.sectionCard">
				<div :class="$style.sectionHead">
					<div :class="$style.sectionTitleGroup">
						<h2 :class="$style.sectionTitle">中奖名单</h2>
						<span :class="$style.sectionSub">共 {{ recentWinners.length }} 条记录</span>
					</div>
					<div :class="$style.segControl" role="tablist">
						<button
							type="button"
							class="_button"
							:class="[$style.segBtn, winnerTierFilter === null ? $style.segBtnActive : null]"
							@click="winnerTierFilter = null"
						>全部</button>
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
									$style.winnerTierPill,
									w.tierOrder <= 1 ? $style.pillTier1 :
									w.tierOrder === 2 ? $style.pillTier2 :
									w.tierOrder === 3 ? $style.pillTier3 :
									$style.pillTierOther,
								]"
							>
								<i :class="tierIconClass(w.tierOrder)"></i>
								{{ w.tierName }}
							</span>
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
const spinPhase = ref<'idle' | 'pull' | 'cruise' | 'brake' | 'settle' | 'hitstop'>('idle');
const spinPhaseLabel = ref('开奖中…');
const justWon = ref(false);
const latestBalance = ref<number | null>(null);
const activeRevealTier = ref<number | null>(null);
const animatedWinAmount = ref<number | null>(null);
const hairlinePulse = ref(false);
const resultHoloX = ref(50);
const resultHoloY = ref(20);

const audio = new LotteryAudioEngine();
const vfx = new LotteryOpticalVfx();
const soundMuted = ref(audio.isMuted());

const clockOffsetMs = ref(0);
const nowMs = ref(Date.now());
let tickTimer: number | null = null;
let pollTimer: number | null = null;
let spinRafId: number | null = null;
let countUpRafId: number | null = null;
let hairlineTimer: number | null = null;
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
const danmakuWidthPx = ref(680);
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

	// 严格按 winnerId 屏幕去重：同一中奖记录在画面内绝不同时出现两条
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

	const trackWidth = Math.max(200, (danmakuBoxEl.value?.clientWidth || danmakuWidthPx.value) - 96);
	danmakuWidthPx.value = trackWidth;
	const baseSec = Math.max(7.2, Math.min(13.2, (trackWidth + 240) / 82));
	const durationSec = Number((baseSec + (chosenLane % 2) * 0.85).toFixed(2));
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

// ===== 精密 4 阶段物理抽奖机状态 =====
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

const REEL_LANDING_INDEX = 43;
const REEL_TOTAL_CARDS = 52;
const SPIN_TOTAL_MS = 4800;
const NOTIFY_DELAY_MS = 4850;

const stageCardEl = useTemplateRef('stageCardEl');
const reelViewportEl = useTemplateRef('reelViewportEl');
const reelStripEl = useTemplateRef('reelStripEl');
const vfxCanvas = useTemplateRef('vfxCanvas');
const resultCardEl = useTemplateRef('resultCardEl');

const reelCards = ref<ReelCard[]>([]);
const reelTranslateX = ref(0);
const pointerAngle = ref(0);
const landedCardIndex = ref<number | null>(null);
const scanningCardIndex = ref<number | null>(null);
const spinProgress = ref(0);
let activeCenterIndex = 0;
let pendingSpinResult: { win: CommittedWin; remainingPrizes: number; targetX: number } | null = null;

definePage(() => ({
	title: lottery.value ? lottery.value.name : '额度抽奖',
	icon: 'ti ti-gift',
}));

function pad2(n: number): string {
	return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

const countdownParts = computed(() => {
	const l = lottery.value;
	if (!l) return { days: 0, daysText: '00', hoursText: '00', minsText: '00', secsText: '00' };
	const targetIso = l.status === 'scheduled' ? l.startsAt : l.endsAt;
	const diffSec = Math.max(0, Math.floor((new Date(targetIso).getTime() - nowMs.value) / 1000));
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

function tierCodeLabel(tierOrder: number): string {
	return `T${String(Math.max(1, tierOrder)).padStart(2, '0')}`;
}

function toggleSound() {
	soundMuted.value = !soundMuted.value;
	audio.setMuted(soundMuted.value);
	if (!soundMuted.value) {
		audio.unlock();
		audio.playLockClick();
	}
}

function onResultPointerMove(ev: PointerEvent) {
	const el = resultCardEl.value;
	if (!el || ev.pointerType === 'touch') return;
	const rect = el.getBoundingClientRect();
	if (rect.width <= 0 || rect.height <= 0) return;
	resultHoloX.value = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
	resultHoloY.value = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
}

function onResultPointerLeave() {
	resultHoloX.value = 50;
	resultHoloY.value = 20;
}

function getChamberGeometryInStage(): {
	cx: number;
	cy: number;
	topY: number;
	bottomY: number;
	cardHalfW: number;
	cardHalfH: number;
} {
	const stageEl = stageCardEl.value;
	const vpEl = reelViewportEl.value;
	if (!stageEl || !vpEl) {
		return { cx: 360, cy: 170, topY: 75, bottomY: 265, cardHalfW: 78, cardHalfH: 64 };
	}
	const sr = stageEl.getBoundingClientRect();
	const vr = vpEl.getBoundingClientRect();
	const sampleCard = reelStripEl.value?.children.item(0) as HTMLElement | null;
	const cw = sampleCard?.offsetWidth || (isNarrowViewport.value ? 122 : 154);
	const ch = sampleCard?.offsetHeight || (isNarrowViewport.value ? 106 : 126);
	return {
		cx: vr.left - sr.left + vr.width / 2,
		cy: vr.top - sr.top + vr.height / 2,
		topY: vr.top - sr.top + 14,
		bottomY: vr.bottom - sr.top - 14,
		cardHalfW: cw / 2,
		cardHalfH: ch / 2,
	};
}

function computeCenterTranslateX(cardIndex: number): number {
	const vpWidth = reelViewportEl.value?.clientWidth ?? 640;
	const stripEl = reelStripEl.value;
	const targetCard = stripEl?.children.item(cardIndex) as HTMLElement | null;
	if (targetCard && targetCard.offsetWidth > 0) {
		return Math.round(vpWidth / 2 - (targetCard.offsetLeft + targetCard.offsetWidth / 2));
	}
	return Math.round(vpWidth / 2 - (cardIndex * 166 + 77));
}

/** 60fps 景深与速度倾斜透视计算（直接操作 DOM transform，丝滑无卡顿） */
function applyReelPerspective(translateX: number, speedNorm = 0, lockedIdx: number | null = null) {
	const vpEl = reelViewportEl.value;
	const stripEl = reelStripEl.value;
	if (!vpEl || !stripEl) return;
	const vpHalf = vpEl.clientWidth / 2;
	if (vpHalf <= 0) return;

	// 高速巡航时给予轻微物理速度倾角（视觉更敏捷、有惯性感）
	const motionSkew = speedNorm > 0.08 ? -Math.min(4.2, speedNorm * 4.2) : 0;
	const children = stripEl.children;

	for (let i = 0; i < children.length; i++) {
		const card = children[i] as HTMLElement;
		const cardCenterInVp = translateX + card.offsetLeft + card.offsetWidth / 2;
		const norm = (cardCenterInVp - vpHalf) / (vpHalf * 0.92);
		const clamped = Math.max(-1.4, Math.min(1.4, norm));
		const abs = Math.min(1, Math.abs(clamped));

		const isLocked = lockedIdx === i;
		const scale = isLocked ? 1.075 : (1.035 - abs * 0.14);
		const rotY = isLocked ? 0 : (-clamped * 13);
		const opacity = isLocked ? 1 : (lockedIdx != null ? Math.max(0.28, 0.56 - abs * 0.28) : (1 - abs * 0.48));
		const skewPart = motionSkew !== 0 && !isLocked ? ` skewX(${motionSkew.toFixed(2)}deg)` : '';

		card.style.transform = `perspective(840px) rotateY(${rotY.toFixed(2)}deg) scale3d(${scale.toFixed(3)}, ${scale.toFixed(3)}, 1)${skewPart}`;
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

function triggerHairlinePulse() {
	hairlinePulse.value = true;
	if (hairlineTimer != null) window.clearTimeout(hairlineTimer);
	hairlineTimer = window.setTimeout(() => {
		hairlinePulse.value = false;
	}, 95);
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
	activeRevealTier.value = myWin ? (myWin.tierOrder ?? 99) : null;
	activeCenterIndex = centerIdx;
	await nextTick();
	const x = computeCenterTranslateX(centerIdx);
	reelTranslateX.value = x;
	applyReelPerspective(x, 0, landedCardIndex.value);
}

function buildSpinReel(prizes: LotteryPrize[], win: CommittedWin): ReelCard[] {
	const pool = prizes.length > 0
		? prizes
		: [{ id: win.prizeId, tierOrder: win.tierOrder, tierName: win.tierName, creditAmount: win.creditAmount }];
	const grandPrize = pool[0];
	const altPrizes = pool.filter(p => p.id !== win.prizeId);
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
			let picked = pool[Math.floor(Math.random() * pool.length)];
			// 在减速落定区合理交错不同等级（尤其临近位摆放头奖或异档奖品，提升心跳张力）
			if (i === REEL_LANDING_INDEX - 1 && grandPrize.id !== win.prizeId) {
				picked = grandPrize;
			} else if (i === REEL_LANDING_INDEX + 1 && altPrizes.length > 0) {
				picked = altPrizes[0];
			} else if (i > 0 && cards[i - 1].prizeId === picked.id && pool.length > 1) {
				picked = pool[(pool.findIndex(p => p.id === picked.id) + 1) % pool.length];
			}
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

/**
 * 4 阶段真实物理轨迹：
 * 0–360ms：上弦蓄力回拉 (+30px)
 * 360–4150ms：丝滑加速 → 高速巡航 → 长尾四次半阻尼悬念减速（略微自然过冲 14px）
 * 4150–4710ms：真实阻尼谐振弹簧磁吸回中
 * 4710–4800ms：90ms 凝神定格 → 揭晓绽放
 */
function sampleSpinPosition(
	elapsedMs: number,
	startX: number,
	targetX: number,
	overshootPx: number,
): { x: number; phase: 'pull' | 'cruise' | 'brake' | 'settle' | 'hitstop' } {
	const pullMs = 360;
	const brakeEndMs = 4150;
	const settleEndMs = 4710;
	const pullDist = 30;

	if (elapsedMs < pullMs) {
		const t = elapsedMs / pullMs;
		const ease = Math.sin((t * Math.PI) / 2);
		return { x: startX + pullDist * ease, phase: 'pull' };
	}

	if (elapsedMs < brakeEndMs) {
		const t = (elapsedMs - pullMs) / (brakeEndMs - pullMs);
		// 前 15% 二次加速，后 85% 4.35 次方长尾精细减速，自然过冲到 targetX - overshootPx
		const ease = t < 0.15
			? (t / 0.15) * (t / 0.15) * 0.105
			: 0.105 + (1 - Math.pow(1 - (t - 0.15) / 0.85, 4.35)) * 0.895;
		const origin = startX + pullDist;
		const dest = targetX - overshootPx;
		return {
			x: origin + (dest - origin) * ease,
			phase: t < 0.36 ? 'cruise' : 'brake',
		};
	}

	if (elapsedMs < settleEndMs) {
		const t = (elapsedMs - brakeEndMs) / (settleEndMs - brakeEndMs);
		// 真实阻尼弹簧回位：平滑越过微颤后精准锁死 targetX
		const damped = Math.exp(-5.6 * t) * Math.cos(Math.PI * 1.15 * t);
		return {
			x: targetX - overshootPx * damped,
			phase: 'settle',
		};
	}

	return { x: targetX, phase: 'hitstop' };
}

function animateWinCounter(targetAmount: number) {
	if (countUpRafId != null) window.cancelAnimationFrame(countUpRafId);
	if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
		animatedWinAmount.value = targetAmount;
		return;
	}
	const start = performance.now();
	const duration = 760;
	const step = (ts: number) => {
		const p = Math.min(1, (ts - start) / duration);
		const eased = 1 - Math.pow(1 - p, 3.2);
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
	const geom = getChamberGeometryInStage();
	vfx.attach(vfxCanvas.value);
	vfx.triggerReveal(
		revealedWin.value.tierOrder,
		geom.cx,
		geom.cy,
		geom.cardHalfW,
		geom.cardHalfH,
		geom.topY,
		geom.bottomY,
	);
	audio.playRevealChord(revealedWin.value.tierOrder);
}

async function startDraw() {
	if (!lottery.value || isSpinning.value || drawPending.value) return;
	audio.unlock();
	drawPending.value = true;
	const reducedMotion = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

	try {
		// 通知后端延迟发站内通知，确保右侧边栏「通知」与浮窗在开奖动画落定瞬间同步到达（零剧透）
		const res = await lotteryApi.draw(lottery.value.id, reducedMotion ? 0 : NOTIFY_DELAY_MS);
		const win: CommittedWin = res.winner;
		latestBalance.value = res.newBalance;

		const cards = buildSpinReel(lottery.value.prizes, win);
		isSpinning.value = true;
		spinPhase.value = 'pull';
		spinPhaseLabel.value = '蓄力上弦…';
		landedCardIndex.value = null;
		scanningCardIndex.value = null;
		spinProgress.value = 0;
		activeRevealTier.value = null;
		activeCenterIndex = REEL_LANDING_INDEX;
		reelCards.value = cards;

		await nextTick();
		vfx.attach(vfxCanvas.value);

		const startX = computeCenterTranslateX(2);
		const targetX = computeCenterTranslateX(REEL_LANDING_INDEX);
		const overshootPx = 12 + Math.round(Math.random() * 6);
		pendingSpinResult = { win, remainingPrizes: res.remainingPrizes, targetX };

		if (reducedMotion) {
			reelTranslateX.value = targetX;
			applyReelPerspective(targetX, 0, REEL_LANDING_INDEX);
			finishDrawReveal(win, res.remainingPrizes);
			return;
		}

		reelTranslateX.value = startX;
		applyReelPerspective(startX, 0, null);
		audio.playPullback();

		const startTs = performance.now();
		let prevX = startX;
		let prevTs = startTs;
		let lastCardIdx = findCardIndexAtCenter(startX);
		let currentPointerAngle = 0;
		let lockSoundPlayed = false;

		const loop = (ts: number) => {
			const elapsed = ts - startTs;
			const dt = Math.max(0.001, (ts - prevTs) / 1000);
			prevTs = ts;

			const { x, phase } = sampleSpinPosition(elapsed, startX, targetX, overshootPx);
			const speedPxPerSec = Math.abs(x - prevX) / dt;
			const speedNorm = Math.min(1, speedPxPerSec / 2800);
			prevX = x;
			spinProgress.value = Math.min(1, elapsed / SPIN_TOTAL_MS);

			spinPhase.value = phase;
			if (phase === 'pull') spinPhaseLabel.value = '蓄力上弦…';
			else if (phase === 'cruise') spinPhaseLabel.value = '高速遴选中…';
			else if (phase === 'brake') spinPhaseLabel.value = '即将落定…';
			else spinPhaseLabel.value = '锁定奖品…';

			reelTranslateX.value = x;
			applyReelPerspective(x, phase === 'cruise' || phase === 'brake' ? speedNorm : 0, phase === 'hitstop' ? REEL_LANDING_INDEX : null);

			// 棘轮触发：每张卡片跨过中心准星线时实时扫亮该卡、敲击机械指针、脉冲光束并合成滴答声
			const crossedIdx = findCardIndexAtCenter(x);
			if (crossedIdx >= 0 && crossedIdx !== lastCardIdx && phase !== 'pull' && phase !== 'hitstop') {
				lastCardIdx = crossedIdx;
				scanningCardIndex.value = crossedIdx;
				const crossedCard = reelCards.value[crossedIdx];
				audio.playDetentTick(speedNorm, (crossedCard?.tierOrder ?? 99) <= 1);
				triggerHairlinePulse();
				currentPointerAngle = -Math.min(18, 7 + speedNorm * 11);
				if (phase === 'brake' && speedNorm < 0.42) {
					const geom = getChamberGeometryInStage();
					vfx.emitNeedleSpark(geom.cx, geom.topY, geom.bottomY, crossedCard?.tierOrder ?? 3, 0.55 + (1 - speedNorm) * 0.5);
				}
			}

			// 落位瞬间提前敲响厚实锁止声（配合 90ms 定格节奏感更强）
			if (phase === 'hitstop' && !lockSoundPlayed) {
				lockSoundPlayed = true;
				audio.playLockClick();
				triggerHairlinePulse();
			}

			// 机械指针阻尼回正
			currentPointerAngle *= Math.pow(0.75, dt * 60);
			pointerAngle.value = Math.abs(currentPointerAngle) < 0.15 ? 0 : Number(currentPointerAngle.toFixed(2));

			if (elapsed < SPIN_TOTAL_MS) {
				spinRafId = window.requestAnimationFrame(loop);
			} else {
				spinRafId = null;
				pointerAngle.value = 0;
				reelTranslateX.value = targetX;
				applyReelPerspective(targetX, 0, REEL_LANDING_INDEX);
				finishDrawReveal(win, res.remainingPrizes, lockSoundPlayed);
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
	applyReelPerspective(targetX, 0, REEL_LANDING_INDEX);
	finishDrawReveal(win, remainingPrizes, false);
}

function finishDrawReveal(win: CommittedWin, remainingPrizes: number, lockAlreadyPlayed = false) {
	pendingSpinResult = null;
	isSpinning.value = false;
	spinPhase.value = 'idle';
	scanningCardIndex.value = null;
	spinProgress.value = 0;
	landedCardIndex.value = REEL_LANDING_INDEX;
	justWon.value = true;
	activeRevealTier.value = win.tierOrder;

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
		window.setTimeout(() => tryEmitDanmaku(mineWinner), 180);
	}

	if (!lockAlreadyPlayed) audio.playLockClick();
	audio.playRevealChord(win.tierOrder);
	animateWinCounter(win.creditAmount);

	void nextTick(() => {
		const geom = getChamberGeometryInStage();
		vfx.attach(vfxCanvas.value);
		vfx.triggerReveal(
			win.tierOrder,
			geom.cx,
			geom.cy,
			geom.cardHalfW,
			geom.cardHalfH,
			geom.topY,
			geom.bottomY,
		);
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
	spinPhase.value = 'idle';
	scanningCardIndex.value = null;
	spinProgress.value = 0;
	reelCards.value = [];
	activeBullets.value = [];
	laneReadyAt = [0, 0, 0];
	emitCursor = 0;
	landedCardIndex.value = null;
	activeRevealTier.value = null;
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
				danmakuWidthPx.value = Math.max(200, danmakuBoxEl.value.clientWidth - 96);
			}
			if (!isSpinning.value && reelCards.value.length > 0) {
				const x = computeCenterTranslateX(activeCenterIndex);
				reelTranslateX.value = x;
				applyReelPerspective(x, 0, landedCardIndex.value);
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
	if (hairlineTimer != null) window.clearTimeout(hairlineTimer);
	if (spinRafId != null) window.cancelAnimationFrame(spinRafId);
	if (countUpRafId != null) window.cancelAnimationFrame(countUpRafId);
	vfx.dispose();
	audio.dispose();
});
</script>

<style lang="scss" module>
@keyframes danmakuFly {
	0% { transform: translate3d(0, 0, 0); }
	100% { transform: translate3d(calc(-100% - var(--danmaku-w, 680px) - 36px), 0, 0); }
}

@keyframes goldSheen {
	0% { transform: translateX(-160%) skewX(-24deg); }
	34%, 100% { transform: translateX(320%) skewX(-24deg); }
}

@keyframes cardIdleSheen {
	0%, 72% { transform: translateX(-180%) skewX(-26deg); opacity: 0; }
	78% { opacity: 0.7; }
	100% { transform: translateX(300%) skewX(-26deg); opacity: 0; }
}

@keyframes revealDualSweep {
	0% { transform: translateX(-180%) skewX(-26deg); opacity: 0; }
	18% { opacity: 1; }
	100% { transform: translateX(280%) skewX(-26deg); opacity: 0; }
}

@keyframes raysSpin {
	from { transform: translate(-50%, -50%) rotate(0deg); }
	to { transform: translate(-50%, -50%) rotate(360deg); }
}

@keyframes beaconPulse {
	0%, 100% { box-shadow: 0 0 0 0 currentColor; opacity: 1; }
	50% { box-shadow: 0 0 0 5px transparent; opacity: 0.65; }
}

@keyframes btnSheen {
	0%, 62% { transform: translateX(-160%) skewX(-24deg); }
	100% { transform: translateX(320%) skewX(-24deg); }
}

@keyframes spin {
	from { transform: rotate(0deg); }
	to { transform: rotate(360deg); }
}

@keyframes resultReveal {
	0% { transform: translateY(12px) scale(0.985); opacity: 0; }
	100% { transform: translateY(0) scale(1); opacity: 1; }
}

.page {
	padding-bottom: 32px;
}

/* ===== 1. 活动视觉头卡 ===== */
.headerCard {
	position: relative;
	overflow: hidden;
	padding: 18px 22px 22px;
	border-radius: calc(var(--MI-radius) + 2px);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 8%, var(--MI_THEME-divider));
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
	display: flex;
	flex-direction: column;
	gap: 16px;
}

.headerAtmosphere {
	position: absolute;
	inset: 0;
	pointer-events: none;
	background:
		radial-gradient(ellipse 68% 95% at 100% 0%, color-mix(in srgb, var(--MI_THEME-accent) 13%, transparent), transparent 68%),
		radial-gradient(ellipse 50% 80% at 0% 100%, rgba(245, 196, 81, 0.06), transparent 65%);
}

.headerGridPattern {
	position: absolute;
	inset: 0;
	pointer-events: none;
	opacity: 0.045;
	background-image:
		linear-gradient(to right, var(--MI_THEME-fg) 1px, transparent 1px),
		linear-gradient(to bottom, var(--MI_THEME-fg) 1px, transparent 1px);
	background-size: 28px 28px;
	mask-image: radial-gradient(ellipse 75% 85% at 85% 20%, #000 10%, transparent 72%);
}

.topBar {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.topBarRight {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

.backLink {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-size: 0.84em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	padding: 5px 10px 5px 6px;
	border-radius: 9px;
	transition: color 0.16s ease, background-color 0.16s ease;

	&:hover {
		color: var(--MI_THEME-fg);
		background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
	}
}

.soundToggle {
	width: 30px;
	height: 30px;
	border-radius: 9px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	color: var(--MI_THEME-fgTransparentWeak);
	background: color-mix(in srgb, var(--MI_THEME-bg) 65%, transparent);
	border: 1px solid var(--MI_THEME-divider);
	font-size: 0.94em;
	transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;

	&:hover {
		color: var(--MI_THEME-fg);
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 40%, var(--MI_THEME-divider));
	}
}

.soundToggleOn {
	color: var(--MI_THEME-fg);
}

.statusBadge {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 4px 11px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 700;
	background: color-mix(in srgb, currentColor 11%, transparent);
	border: 1px solid color-mix(in srgb, currentColor 24%, transparent);
}

.statusDot {
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: currentColor;
	animation: beaconPulse 2.2s ease-in-out infinite;
}

.statusActive { color: var(--MI_THEME-success); }
.statusScheduled { color: var(--MI_THEME-accent); }
.statusStopped { color: var(--MI_THEME-error); }
.statusEnded { color: var(--MI_THEME-fgTransparentWeak); }

.headerMain {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 20px;
}

.headerInfo {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 7px;
}

.eyebrow {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-size: 0.76em;
	font-weight: 700;
	letter-spacing: 0.04em;
	color: var(--MI_THEME-accent);
}

.title {
	margin: 0;
	font-size: 1.56em;
	font-weight: 800;
	line-height: 1.24;
	letter-spacing: -0.02em;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.desc {
	margin: 0;
	font-size: 0.9em;
	line-height: 1.58;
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
		opacity: 0.75;
	}
}

.timeText {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0 5px;
}

.timeSep {
	opacity: 0.6;
}

.noBreak {
	white-space: nowrap;
}

/* 精密分格数字计时仪 */
.chronoPanel {
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px 14px;
	border-radius: 14px;
	background: color-mix(in srgb, var(--MI_THEME-bg) 82%, var(--MI_THEME-panel));
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 8%, var(--MI_THEME-divider));
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
}

.chronoHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	font-size: 0.74em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
}

.chronoStock {
	color: var(--MI_THEME-accent);
	font-variant-numeric: tabular-nums;
}

.chronoDigits {
	display: flex;
	align-items: center;
	gap: 4px;
	font-variant-numeric: tabular-nums;
}

.digitCell {
	min-width: 44px;
	padding: 6px 7px 5px;
	border-radius: 9px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 1px;
}

.digitNum {
	font-size: 1.24em;
	font-weight: 800;
	line-height: 1.1;
	color: var(--MI_THEME-fg);
}

.digitUnit {
	font-size: 0.64em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
}

.digitColon {
	font-size: 1em;
	font-weight: 800;
	color: var(--MI_THEME-fgTransparentWeak);
	opacity: 0.45;
	padding-bottom: 10px;
}

.chronoEndedState {
	padding: 10px 6px;
	text-align: center;
	font-size: 1.05em;
	font-weight: 800;
	color: var(--MI_THEME-fgTransparentWeak);
}

.chronoFoot {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	font-size: 0.74em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;

	i {
		font-size: 1.05em;
		opacity: 0.75;
	}
}

.chronoDivider {
	opacity: 0.4;
}

/* ===== 2. 核心光学抽奖舞台 ===== */
.stageCard {
	position: relative;
	overflow: hidden;
	padding: 18px 22px 22px;
	border-radius: calc(var(--MI-radius) + 2px);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 8%, var(--MI_THEME-divider));
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
	display: flex;
	flex-direction: column;
	gap: 16px;
	transition: border-color 0.35s ease, box-shadow 0.45s ease;
}

.stageSpinning {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 42%, var(--MI_THEME-divider));
}

.stageRevealTier1 {
	border-color: rgba(245, 196, 81, 0.42);
	box-shadow: inset 0 1px 0 rgba(255, 232, 163, 0.14), 0 12px 36px rgba(245, 196, 81, 0.08);
}

.stageRevealTier2 {
	border-color: rgba(167, 139, 250, 0.4);
	box-shadow: inset 0 1px 0 rgba(221, 214, 254, 0.12), 0 12px 32px rgba(167, 139, 250, 0.08);
}

.stageRevealTier3 {
	border-color: rgba(56, 189, 248, 0.38);
	box-shadow: inset 0 1px 0 rgba(186, 230, 253, 0.12), 0 10px 28px rgba(56, 189, 248, 0.07);
}

.stageRevealTierOther {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 40%, var(--MI_THEME-divider));
}

.vfxCanvas {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	pointer-events: none;
	z-index: 6;
}

/* 一体化实时中奖播报轨 */
.danmakuRail {
	position: relative;
	z-index: 2;
	display: flex;
	align-items: center;
	gap: 0;
	border-radius: 12px;
	background: color-mix(in srgb, var(--MI_THEME-bg) 88%, var(--MI_THEME-panel));
	border: 1px solid var(--MI_THEME-divider);
	overflow: hidden;
}

.danmakuPaused .danmakuBullet {
	animation-play-state: paused;
}

.danmakuTag {
	flex-shrink: 0;
	align-self: stretch;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 0 12px;
	font-size: 0.76em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
	background: color-mix(in srgb, var(--MI_THEME-panel) 55%, transparent);
	border-right: 1px solid var(--MI_THEME-divider);
	white-space: nowrap;
}

.liveBeacon {
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: var(--MI_THEME-fgTransparentWeak);
	opacity: 0.45;
}

.liveBeaconOn {
	background: var(--MI_THEME-success);
	opacity: 1;
	animation: beaconPulse 2.4s ease-in-out infinite;
}

.danmakuEmpty {
	flex: 1;
	min-width: 0;
	padding: 10px 14px;
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.danmakuTrack {
	position: relative;
	flex: 1;
	min-width: 0;
	overflow: hidden;
	mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);
}

.danmakuBullet {
	position: absolute;
	left: 100%;
	overflow: hidden;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	height: 28px;
	padding: 0 10px 0 4px;
	border-radius: 999px;
	font-size: 0.79em;
	white-space: nowrap;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-fg);
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
	will-change: transform;
	animation-name: danmakuFly;
	animation-timing-function: linear;
	animation-fill-mode: forwards;
}

.bulletTier1 {
	background: color-mix(in srgb, #f5c451 10%, var(--MI_THEME-panel));
	border-color: rgba(245, 196, 81, 0.58);

	.bulletTier { color: #e5a00d; }
	.bulletCredit { color: #e5a00d; font-weight: 800; }
}

.bulletTier2 {
	background: color-mix(in srgb, #9366f9 9%, var(--MI_THEME-panel));
	border-color: rgba(147, 102, 249, 0.48);

	.bulletTier { color: #9366f9; }
	.bulletCredit { color: #9366f9; font-weight: 700; }
}

.bulletTier3 {
	background: color-mix(in srgb, #2b9ae3 8%, var(--MI_THEME-panel));
	border-color: rgba(43, 154, 227, 0.42);

	.bulletTier { color: #2b9ae3; }
	.bulletCredit { color: #2b9ae3; font-weight: 700; }
}

.bulletTierOther {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 42%, var(--MI_THEME-divider));

	.bulletTier,
	.bulletCredit {
		color: var(--MI_THEME-accent);
		font-weight: 700;
	}
}

.bulletMine {
	box-shadow: 0 0 0 1.5px var(--MI_THEME-accent);
}

.bulletSheen {
	position: absolute;
	inset: 0;
	width: 34%;
	background: linear-gradient(90deg, transparent, rgba(255, 232, 163, 0.34), transparent);
	animation: goldSheen 3.4s ease-in-out infinite;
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

/* ===== 精密光学抽奖机舱 ===== */
.reelChamber {
	--chamber-glow: var(--MI_THEME-accent);
	position: relative;
	z-index: 2;
	overflow: hidden;
	height: 204px;
	border-radius: 16px;
	background:
		radial-gradient(ellipse 52% 85% at 50% 50%, color-mix(in srgb, var(--MI_THEME-panel) 55%, var(--MI_THEME-bg)), var(--MI_THEME-bg));
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 12%, var(--MI_THEME-divider));
	box-shadow:
		inset 0 6px 24px rgba(0, 0, 0, 0.18),
		inset 0 -4px 16px rgba(0, 0, 0, 0.11),
		inset 0 1px 0 rgba(255, 255, 255, 0.08);
	display: flex;
	align-items: center;
	transition: border-color 0.35s ease, box-shadow 0.45s ease;
}

.chamberSpinning {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 48%, var(--MI_THEME-divider));
}

.chamberSuspense .chamberSpotlight {
	opacity: 0.95;
	transform: translate(-50%, -50%) scale(1.06);
}

.chamberTier1 {
	--chamber-glow: #f5c451;
	border-color: rgba(245, 196, 81, 0.56);
	box-shadow:
		inset 0 0 42px rgba(245, 196, 81, 0.12),
		inset 0 4px 20px rgba(0, 0, 0, 0.2);

	.chamberSpotlight { opacity: 1; }
}

.chamberTier2 {
	--chamber-glow: #a78bfa;
	border-color: rgba(167, 139, 250, 0.54);
	box-shadow:
		inset 0 0 38px rgba(167, 139, 250, 0.12),
		inset 0 4px 20px rgba(0, 0, 0, 0.2);

	.chamberSpotlight { opacity: 1; }
}

.chamberTier3 {
	--chamber-glow: #38bdf8;
	border-color: rgba(56, 189, 248, 0.5);
	box-shadow:
		inset 0 0 34px rgba(56, 189, 248, 0.1),
		inset 0 4px 20px rgba(0, 0, 0, 0.2);

	.chamberSpotlight { opacity: 0.9; }
}

.chamberTierOther {
	--chamber-glow: var(--MI_THEME-accent);
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 52%, var(--MI_THEME-divider));

	.chamberSpotlight { opacity: 0.85; }
}

/* 背面柔和体积聚光（在卡片层后方，层次高级且 0 遮字） */
.chamberSpotlight {
	position: absolute;
	left: 50%;
	top: 50%;
	width: 340px;
	height: 220px;
	transform: translate(-50%, -50%);
	background: radial-gradient(ellipse at center, color-mix(in srgb, var(--chamber-glow) 24%, transparent) 0%, color-mix(in srgb, var(--chamber-glow) 8%, transparent) 44%, transparent 72%);
	opacity: 0.48;
	pointer-events: none;
	z-index: 1;
	transition: opacity 0.45s ease, transform 0.5s ease;
}

/* 揭晓后背后缓慢旋转的柔和电影感柔光锥 */
.chamberRays {
	position: absolute;
	left: 50%;
	top: 50%;
	width: 440px;
	height: 440px;
	pointer-events: none;
	z-index: 1;
	opacity: 0.22;
	background: repeating-conic-gradient(
		from 0deg,
		color-mix(in srgb, var(--chamber-glow) 55%, transparent) 0deg 8deg,
		transparent 8deg 30deg
	);
	mask-image: radial-gradient(circle at center, #000 12%, transparent 62%);
	animation: raysSpin 26s linear infinite;
}

.chamberGlassGlint {
	position: absolute;
	left: 10%;
	right: 10%;
	top: 0;
	height: 1px;
	background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.22), transparent);
	pointer-events: none;
	z-index: 4;
}

.chamberProgressLine {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	height: 2px;
	transform-origin: left center;
	background: linear-gradient(90deg, transparent, var(--MI_THEME-accent) 45%, #fff6d6 100%);
	opacity: 0.85;
	pointer-events: none;
	z-index: 5;
	will-change: transform;
}

/* 精密游标刻度尺（主刻度 + 细刻度） */
.vernierTop,
.vernierBottom {
	position: absolute;
	left: 18px;
	right: 18px;
	height: 8px;
	pointer-events: none;
	z-index: 3;
	opacity: 0.26;
	background-image:
		repeating-linear-gradient(90deg, var(--MI_THEME-fgTransparentWeak) 0 1px, transparent 1px 40px),
		repeating-linear-gradient(90deg, var(--MI_THEME-fgTransparentWeak) 0 1px, transparent 1px 8px);
	background-size: 100% 100%, 100% 50%;
	background-repeat: no-repeat;
}

.vernierTop {
	top: 0;
	background-position: top, top;
}

.vernierBottom {
	bottom: 0;
	background-position: bottom, bottom;
}

/* 中心纤细光学准星线（在卡片之后，不切碎文字） */
.centerHairline {
	position: absolute;
	left: 50%;
	top: 14px;
	bottom: 14px;
	width: 1px;
	transform: translateX(-50%);
	background: linear-gradient(
		180deg,
		color-mix(in srgb, var(--chamber-glow) 85%, transparent) 0%,
		color-mix(in srgb, var(--chamber-glow) 22%, transparent) 22%,
		color-mix(in srgb, var(--chamber-glow) 18%, transparent) 78%,
		color-mix(in srgb, var(--chamber-glow) 85%, transparent) 100%
	);
	pointer-events: none;
	z-index: 2;
	transition: opacity 0.2s ease, box-shadow 0.14s ease;
}

.centerHairlineSpin {
	opacity: 0.9;
}

.centerHairlinePulse {
	box-shadow: 0 0 10px 1px color-mix(in srgb, var(--chamber-glow) 65%, transparent);
}

/* 上下精密机械指针槽 */
.needleHousingTop,
.needleHousingBottom {
	position: absolute;
	left: 50%;
	transform: translateX(-50%);
	z-index: 5;
	width: 34px;
	height: 16px;
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
}

.needleHousingTop { top: 2px; }
.needleHousingBottom { bottom: 2px; }

.needlePin {
	color: var(--chamber-glow);
	display: inline-flex;
	align-items: center;
	justify-content: center;
	filter: drop-shadow(0 1px 4px color-mix(in srgb, var(--chamber-glow) 50%, transparent));
	transform-origin: center;
	transition: color 0.22s ease;
}

.needlePinActive {
	filter: drop-shadow(0 0 8px color-mix(in srgb, var(--chamber-glow) 75%, transparent));
}

.reelMaskLeft,
.reelMaskRight {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 76px;
	z-index: 4;
	pointer-events: none;
}

.reelMaskLeft {
	left: 0;
	background: linear-gradient(90deg, var(--MI_THEME-bg) 16%, transparent);
}

.reelMaskRight {
	right: 0;
	background: linear-gradient(270deg, var(--MI_THEME-bg) 16%, transparent);
}

.reelStrip {
	position: relative;
	z-index: 3;
	display: flex;
	align-items: center;
	gap: 12px;
	will-change: transform;
}

/* ===== 典藏级金属质感奖品卡片 ===== */
.ticketCard {
	--card-accent: var(--MI_THEME-accent);
	position: relative;
	overflow: hidden;
	box-sizing: border-box;
	width: 154px;
	height: 126px;
	flex-shrink: 0;
	border-radius: 14px;
	padding: 13px 12px 12px;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: space-between;
	background: linear-gradient(
		160deg,
		color-mix(in srgb, var(--card-accent) 13%, var(--MI_THEME-panel)) 0%,
		color-mix(in srgb, var(--card-accent) 4%, var(--MI_THEME-panel)) 58%,
		var(--MI_THEME-panel) 100%
	);
	border: 1px solid color-mix(in srgb, var(--card-accent) 30%, var(--MI_THEME-divider));
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.12),
		0 6px 18px rgba(0, 0, 0, 0.14);
	text-align: center;
	will-change: transform, opacity;
	transition: border-color 0.25s ease, box-shadow 0.35s ease;
}

.ticketInnerRim {
	position: absolute;
	inset: 4px;
	border-radius: 10px;
	border: 1px solid color-mix(in srgb, var(--card-accent) 14%, transparent);
	pointer-events: none;
}

.ticketIdleSheen {
	position: absolute;
	inset: 0;
	width: 44%;
	background: linear-gradient(90deg, transparent, rgba(255, 236, 179, 0.22), transparent);
	animation: cardIdleSheen 5.2s ease-in-out infinite;
	pointer-events: none;
}

.ticketRevealSweep {
	position: absolute;
	inset: 0;
	width: 56%;
	background: linear-gradient(
		90deg,
		transparent 0%,
		rgba(255, 255, 255, 0.08) 22%,
		rgba(255, 255, 255, 0.48) 50%,
		rgba(255, 255, 255, 0.08) 78%,
		transparent 100%
	);
	animation: revealDualSweep 0.95s cubic-bezier(0.22, 1, 0.36, 1) forwards;
	pointer-events: none;
}

.ticketIndex {
	position: absolute;
	top: 7px;
	right: 9px;
	font-size: 0.62em;
	font-weight: 700;
	letter-spacing: 0.05em;
	color: color-mix(in srgb, var(--card-accent) 68%, var(--MI_THEME-fgTransparentWeak));
	opacity: 0.72;
	font-variant-numeric: tabular-nums;
}

.ticketTier1 {
	--card-accent: #f0b429;
	background: linear-gradient(
		155deg,
		color-mix(in srgb, #f5c451 20%, var(--MI_THEME-panel)) 0%,
		color-mix(in srgb, #e5930b 8%, var(--MI_THEME-panel)) 55%,
		var(--MI_THEME-panel) 100%
	);
	border-color: rgba(245, 196, 81, 0.48);

	.ticketAmount {
		color: #e5a00d;
	}
}

.ticketTier2 {
	--card-accent: #9b6dff;
	background: linear-gradient(
		155deg,
		color-mix(in srgb, #a78bfa 18%, var(--MI_THEME-panel)) 0%,
		color-mix(in srgb, #8b5cf6 6%, var(--MI_THEME-panel)) 58%,
		var(--MI_THEME-panel) 100%
	);
	border-color: rgba(167, 139, 250, 0.42);
}

.ticketTier3 {
	--card-accent: #38bdf8;
	background: linear-gradient(
		155deg,
		color-mix(in srgb, #38bdf8 15%, var(--MI_THEME-panel)) 0%,
		color-mix(in srgb, #0284c7 5%, var(--MI_THEME-panel)) 58%,
		var(--MI_THEME-panel) 100%
	);
	border-color: rgba(56, 189, 248, 0.38);
}

.ticketTierOther {
	--card-accent: var(--MI_THEME-accent);
}

.ticketScanning {
	border-color: color-mix(in srgb, var(--card-accent) 72%, #ffffff);
	box-shadow:
		0 0 18px color-mix(in srgb, var(--card-accent) 22%, transparent),
		inset 0 1px 0 rgba(255, 255, 255, 0.22);
}

.ticketLocked {
	border-color: color-mix(in srgb, var(--card-accent) 88%, #ffffff);
	box-shadow:
		0 0 0 1px color-mix(in srgb, var(--card-accent) 55%, transparent),
		0 10px 30px color-mix(in srgb, var(--card-accent) 26%, rgba(0, 0, 0, 0.25)),
		inset 0 1px 0 rgba(255, 255, 255, 0.26);
	z-index: 4;
}

.ticketDimmed {
	filter: saturate(0.75);
}

.ticketCrestRow {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: calc(100% - 16px);
	margin-top: 2px;
}

.ticketMedallion {
	width: 24px;
	height: 24px;
	border-radius: 50%;
	flex-shrink: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	font-size: 0.85em;
	color: var(--card-accent);
	background: color-mix(in srgb, var(--card-accent) 16%, transparent);
	border: 1px solid color-mix(in srgb, var(--card-accent) 34%, transparent);
}

.ticketTierName {
	font-size: 0.82em;
	font-weight: 800;
	color: var(--card-accent);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.ticketRule {
	width: 58%;
	height: 1px;
	background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--card-accent) 38%, var(--MI_THEME-divider)), transparent);
}

.ticketValueGroup {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 1px;
}

.ticketAmount {
	font-size: 1.48em;
	font-weight: 800;
	line-height: 1.1;
	letter-spacing: -0.02em;
	color: var(--MI_THEME-fg);
	font-variant-numeric: tabular-nums;
}

.ticketUnit {
	font-size: 0.72em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
}

/* ===== 典藏级中奖纪念凭证卡 ===== */
.resultCard {
	--res-accent: var(--MI_THEME-accent);
	position: relative;
	overflow: hidden;
	z-index: 2;
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 16px;
	padding: 18px 20px;
	border-radius: 14px;
	background: linear-gradient(
		135deg,
		color-mix(in srgb, var(--res-accent) 12%, var(--MI_THEME-bg)) 0%,
		var(--MI_THEME-bg) 62%
	);
	border: 1px solid color-mix(in srgb, var(--res-accent) 42%, var(--MI_THEME-divider));
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.1),
		0 8px 24px color-mix(in srgb, var(--res-accent) 10%, rgba(0, 0, 0, 0.12));
	animation: resultReveal 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.resultHoloLayer {
	position: absolute;
	inset: 0;
	pointer-events: none;
	background: radial-gradient(
		260px circle at var(--holo-x, 50%) var(--holo-y, 20%),
		color-mix(in srgb, var(--res-accent) 16%, rgba(255, 255, 255, 0.12)),
		transparent 65%
	);
	opacity: 0.85;
	transition: opacity 0.25s ease;
}

.resultTier1 { --res-accent: #f0b429; }
.resultTier2 { --res-accent: #9b6dff; }
.resultTier3 { --res-accent: #38bdf8; }
.resultTierOther { --res-accent: var(--MI_THEME-accent); }

.resultMain {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	gap: 16px;
	min-width: 0;
	flex: 1;
}

.resultEmblem {
	width: 52px;
	height: 52px;
	border-radius: 14px;
	flex-shrink: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.55em;
	color: var(--res-accent);
	background: linear-gradient(
		145deg,
		color-mix(in srgb, var(--res-accent) 22%, var(--MI_THEME-panel)),
		color-mix(in srgb, var(--res-accent) 8%, var(--MI_THEME-panel))
	);
	border: 1px solid color-mix(in srgb, var(--res-accent) 44%, transparent);
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
}

.resultCopy {
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.resultTopRow {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.resultTierTag {
	font-size: 0.92em;
	font-weight: 800;
	color: var(--res-accent);
}

.resultVerified {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 2px 8px;
	border-radius: 999px;
	font-size: 0.74em;
	font-weight: 700;
	background: color-mix(in srgb, var(--MI_THEME-success) 14%, transparent);
	color: var(--MI_THEME-success);
}

.resultAmountLine {
	display: flex;
	align-items: baseline;
	gap: 4px;
}

.resultPlus {
	font-size: 1.4em;
	font-weight: 800;
	color: var(--res-accent);
}

.resultAmount {
	font-size: 2.08em;
	font-weight: 800;
	line-height: 1.1;
	letter-spacing: -0.02em;
	color: var(--res-accent);
	font-variant-numeric: tabular-nums;
}

.resultUnit {
	margin-left: 4px;
	font-size: 0.86em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
}

.resultMetaRow {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 2px 6px;
	font-size: 0.79em;
	color: var(--MI_THEME-fgTransparentWeak);
	word-break: break-word;
}

.metaDot {
	opacity: 0.45;
}

.resultActions {
	position: relative;
	z-index: 1;
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

/* ===== 触感开奖控制栏 ===== */
.drawBar {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 9px;
	padding-top: 2px;
}

.drawBtn {
	position: relative;
	overflow: hidden;
	min-width: 248px;
	height: 48px;
	padding: 0 32px;
	border-radius: 13px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	font-size: 1.02em;
	font-weight: 800;
	letter-spacing: 0.01em;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	box-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.34),
		0 8px 22px color-mix(in srgb, var(--MI_THEME-accent) 32%, transparent);
	transition: transform 0.14s ease, box-shadow 0.2s ease, opacity 0.15s ease;

	&:hover:not(:disabled) {
		transform: translateY(-1px);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.42),
			0 10px 26px color-mix(in srgb, var(--MI_THEME-accent) 42%, transparent);
	}

	&:active:not(:disabled) {
		transform: translateY(0) scale(0.985);
	}

	&:disabled {
		opacity: 0.8;
		cursor: wait;
	}
}

.drawBtnSheen {
	position: absolute;
	inset: 0;
	width: 38%;
	background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.28), transparent);
	animation: btnSheen 4.2s ease-in-out infinite;
	pointer-events: none;
}

.drawBtnSpinning {
	box-shadow: 0 4px 16px color-mix(in srgb, var(--MI_THEME-accent) 22%, transparent);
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
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	padding: 4px 12px;
	border-radius: 999px;
	transition: color 0.15s ease, background-color 0.15s ease;

	&:hover {
		color: var(--MI_THEME-fg);
		background: var(--MI_THEME-bg);
	}
}

.drawHint {
	font-size: 0.79em;
	color: var(--MI_THEME-fgTransparentWeak);
	text-align: center;
}

.unavailableNotice {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	padding: 11px 18px;
	border-radius: 12px;
	font-size: 0.88em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
}

/* ===== 3. 奖池陈列橱窗 & 中奖名单 ===== */
.sectionCard {
	padding: 18px 22px 20px;
	border-radius: calc(var(--MI-radius) + 2px);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-fg) 6%, var(--MI_THEME-divider));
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

.sectionTitleGroup {
	display: flex;
	align-items: baseline;
	gap: 8px;
}

.sectionTitle {
	margin: 0;
	font-size: 1.02em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
}

.sectionSub {
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.sectionMeta {
	font-size: 0.8em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.prizeGrid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(215px, 1fr));
	gap: 12px;
}

.prizeShowcaseCard {
	--sc-accent: var(--MI_THEME-accent);
	position: relative;
	overflow: hidden;
	padding: 14px 15px 13px;
	border-radius: 13px;
	background: linear-gradient(
		160deg,
		color-mix(in srgb, var(--sc-accent) 9%, var(--MI_THEME-bg)) 0%,
		var(--MI_THEME-bg) 68%
	);
	border: 1px solid color-mix(in srgb, var(--sc-accent) 26%, var(--MI_THEME-divider));
	box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.showcaseTier1 { --sc-accent: #f0b429; }
.showcaseTier2 { --sc-accent: #9b6dff; }
.showcaseTier3 { --sc-accent: #38bdf8; }
.showcaseTierOther { --sc-accent: var(--MI_THEME-accent); }

.showcaseSoldOut {
	opacity: 0.56;
	filter: grayscale(0.35);
}

.showcaseHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.showcaseTierChip {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 3px 9px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 800;
	color: var(--sc-accent);
	background: color-mix(in srgb, var(--sc-accent) 14%, transparent);
}

.showcaseOdds {
	font-size: 0.76em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.showcaseSoldTag {
	font-size: 0.74em;
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
}

.showcaseValRow {
	display: flex;
	align-items: baseline;
	gap: 5px;
	font-variant-numeric: tabular-nums;
}

.showcaseVal {
	font-size: 1.56em;
	font-weight: 800;
	line-height: 1.1;
	letter-spacing: -0.02em;
	color: var(--MI_THEME-fg);
}

.showcaseUnit {
	font-size: 0.8em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
}

.showcaseExtra {
	margin-top: -4px;
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.showcaseFoot {
	margin-top: auto;
	display: flex;
	align-items: center;
	gap: 10px;
}

.showcaseProgressTrack {
	flex: 1;
	height: 5px;
	border-radius: 999px;
	background: var(--MI_THEME-divider);
	overflow: hidden;
}

.showcaseProgressFill {
	height: 100%;
	border-radius: 999px;
	background: var(--sc-accent);
	transition: width 0.35s ease;
}

.showcaseQty {
	font-size: 0.76em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
	flex-shrink: 0;
}

/* 分段筛选与中奖列表 */
.segControl {
	display: flex;
	align-items: center;
	gap: 2px;
	padding: 3px;
	border-radius: 10px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	overflow-x: auto;
	max-width: 100%;
}

.segBtn {
	padding: 4px 11px;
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
	box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);
}

.emptyList {
	padding: 24px 0;
	text-align: center;
	font-size: 0.86em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.winnerList {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.winnerRow {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 12px;
	border-radius: 11px;
	border: 1px solid transparent;
	transition: background-color 0.15s ease;

	&:hover {
		background: color-mix(in srgb, var(--MI_THEME-fg) 3.5%, transparent);
	}
}

.winnerRowMine {
	background: color-mix(in srgb, var(--MI_THEME-accent) 9%, transparent);
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 26%, transparent);

	&:hover {
		background: color-mix(in srgb, var(--MI_THEME-accent) 12%, transparent);
	}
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
	padding: 1px 6px;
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
	align-items: center;
	gap: 10px;
	flex-shrink: 0;
	font-variant-numeric: tabular-nums;
}

.winnerTierPill {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 9px;
	border-radius: 999px;
	font-size: 0.76em;
	font-weight: 700;
}

.pillTier1 {
	color: #e5a00d;
	background: rgba(245, 196, 81, 0.14);
}

.pillTier2 {
	color: #9b6dff;
	background: rgba(155, 109, 255, 0.14);
}

.pillTier3 {
	color: #38bdf8;
	background: rgba(56, 189, 248, 0.14);
}

.pillTierOther {
	color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent);
}

.winnerCredit {
	min-width: 56px;
	text-align: right;
	font-size: 0.94em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
}

/* ===== 手机端深度适配 ===== */
@media (max-width: 560px) {
	.headerCard,
	.stageCard,
	.sectionCard {
		padding: 14px 15px 16px;
	}

	.headerMain {
		flex-direction: column;
		align-items: stretch;
		gap: 14px;
	}

	.title {
		font-size: 1.32em;
	}

	.chronoPanel {
		padding: 11px 12px;
	}

	.chronoDigits {
		justify-content: center;
	}

	.digitCell {
		flex: 1;
		min-width: 0;
		padding: 6px 4px 5px;
	}

	.digitNum {
		font-size: 1.15em;
	}

	.danmakuTag {
		padding: 0 9px;
		font-size: 0.72em;
	}

	.reelChamber {
		height: 172px;
	}

	.reelStrip {
		gap: 10px;
	}

	.ticketCard {
		width: 122px;
		height: 106px;
		padding: 10px 8px 9px;
	}

	.ticketMedallion {
		width: 21px;
		height: 21px;
		font-size: 0.78em;
	}

	.ticketTierName {
		font-size: 0.76em;
	}

	.ticketAmount {
		font-size: 1.24em;
	}

	.ticketIndex {
		top: 5px;
		right: 7px;
		font-size: 0.58em;
	}

	.reelMaskLeft,
	.reelMaskRight {
		width: 28px;
	}

	.drawBtn {
		width: 100%;
		min-width: 0;
	}

	.resultCard {
		flex-direction: column;
		align-items: stretch;
		padding: 15px;
		gap: 14px;
	}

	.resultEmblem {
		width: 44px;
		height: 44px;
		font-size: 1.35em;
	}

	.resultAmount {
		font-size: 1.72em;
	}

	.resultActions {
		width: 100%;

		> * {
			flex: 1;
			justify-content: center;
		}
	}

	.prizeGrid {
		grid-template-columns: 1fr;
		gap: 10px;
	}

	.winnerRight {
		flex-direction: column;
		align-items: flex-end;
		gap: 3px;
	}

	.winnerCredit {
		min-width: 0;
	}
}

@media (prefers-reduced-motion: reduce) {
	.danmakuBullet,
	.bulletSheen,
	.ticketIdleSheen,
	.ticketRevealSweep,
	.chamberRays,
	.statusDot,
	.liveBeaconOn,
	.drawBtnSheen,
	.resultCard,
	.spinIcon {
		animation: none;
	}
}
</style>
