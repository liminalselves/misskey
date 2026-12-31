/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

const MUTE_STORAGE_KEY = 'miux:agent-lottery-muted';

export function isLotterySoundMuted(): boolean {
	try {
		return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
	} catch {
		return false;
	}
}

export function setLotterySoundMuted(muted: boolean): void {
	try {
		window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
	} catch {
		// ignore storage quota errors
	}
}

/**
 * 精密机械与清澈泛音 Web Audio 合成引擎（零外部音频依赖）：
 * - 上弦回拉微声（机械棘轮预紧 + 暖底频渐起）
 * - 瑞士腕表式双层棘轮滴答声（随转速动态变调，高奖级掠过带细微晶莹泛音）
 * - 双重磁吸落锁咔哒声
 * - 分等级立体和弦琶音与柔和余韵
 */
export class LotteryAudioEngine {
	private ctx: AudioContext | null = null;
	private muted = isLotterySoundMuted();

	public isMuted(): boolean {
		return this.muted;
	}

	public setMuted(muted: boolean): void {
		this.muted = muted;
		setLotterySoundMuted(muted);
	}

	public unlock(): void {
		if (this.muted) return;
		const ctx = this.ensureContext();
		if (ctx && ctx.state === 'suspended') {
			void ctx.resume().catch(() => {});
		}
	}

	private ensureContext(): AudioContext | null {
		if (this.muted || typeof window === 'undefined') return null;
		if (this.ctx) return this.ctx;
		const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtor) return null;
		try {
			this.ctx = new AudioCtor();
			return this.ctx;
		} catch {
			return null;
		}
	}

	/** 蓄力回拉：三声轻柔上弦微响 + 低频暖升 */
	public playPullback(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;

		// 柔和暖底频蓄力
		const swell = ctx.createOscillator();
		const swellGain = ctx.createGain();
		swell.type = 'sine';
		swell.frequency.setValueAtTime(118, now);
		swell.frequency.exponentialRampToValueAtTime(215, now + 0.32);
		swellGain.gain.setValueAtTime(0.0001, now);
		swellGain.gain.linearRampToValueAtTime(0.042, now + 0.08);
		swellGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
		swell.connect(swellGain);
		swellGain.connect(ctx.destination);
		swell.start(now);
		swell.stop(now + 0.36);

		// 三颗细微精密上弦棘齿
		[0.04, 0.13, 0.23].forEach((offset, i) => {
			const t = now + offset;
			const click = ctx.createOscillator();
			const g = ctx.createGain();
			click.type = 'triangle';
			click.frequency.setValueAtTime(720 + i * 160, t);
			click.frequency.exponentialRampToValueAtTime(340 + i * 60, t + 0.016);
			g.gain.setValueAtTime(0.0001, t);
			g.gain.linearRampToValueAtTime(0.028, t + 0.002);
			g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
			click.connect(g);
			g.connect(ctx.destination);
			click.start(t);
			click.stop(t + 0.024);
		});
	}

	/** 卡片掠过中心准星时的双层精密棘轮滴答声 */
	public playDetentTick(speedNorm: number, isGrandCard = false): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const clamped = Math.min(1, Math.max(0, speedNorm));
		const now = ctx.currentTime;

		// 1. 金属瞬态点击层
		const click = ctx.createOscillator();
		const filter = ctx.createBiquadFilter();
		const clickGain = ctx.createGain();
		click.type = 'triangle';
		const freq = 920 + clamped * 820;
		click.frequency.setValueAtTime(freq, now);
		click.frequency.exponentialRampToValueAtTime(freq * 0.38, now + 0.015);
		filter.type = 'bandpass';
		filter.frequency.setValueAtTime(1600 + clamped * 1100, now);
		filter.Q.setValueAtTime(2.6, now);

		const peak = 0.052 - clamped * 0.022;
		clickGain.gain.setValueAtTime(0.0001, now);
		clickGain.gain.linearRampToValueAtTime(peak, now + 0.0018);
		clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.019);

		click.connect(filter);
		filter.connect(clickGain);
		clickGain.connect(ctx.destination);
		click.start(now);
		click.stop(now + 0.024);

		// 2. 低频腔体共鸣（慢速悬念阶段更明显，营造重量感）
		if (clamped < 0.55) {
			const body = ctx.createOscillator();
			const bodyGain = ctx.createGain();
			body.type = 'sine';
			body.frequency.setValueAtTime(230 - (1 - clamped) * 45, now);
			body.frequency.exponentialRampToValueAtTime(115, now + 0.032);
			const bodyAmp = (0.55 - clamped) * 0.055;
			bodyGain.gain.setValueAtTime(0.0001, now);
			bodyGain.gain.linearRampToValueAtTime(bodyAmp, now + 0.003);
			bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
			body.connect(bodyGain);
			bodyGain.connect(ctx.destination);
			body.start(now);
			body.stop(now + 0.04);
		}

		// 3. 慢速悬念期间掠过一等奖卡片时的极细腻晶莹微响
		if (isGrandCard && clamped < 0.36) {
			const chime = ctx.createOscillator();
			const chimeGain = ctx.createGain();
			chime.type = 'sine';
			chime.frequency.setValueAtTime(1760, now);
			chimeGain.gain.setValueAtTime(0.0001, now);
			chimeGain.gain.linearRampToValueAtTime(0.018, now + 0.006);
			chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
			chime.connect(chimeGain);
			chimeGain.connect(ctx.destination);
			chime.start(now);
			chime.stop(now + 0.16);
		}
	}

	/** 中心磁吸双段锁止声（低沉厚实 + 清脆落扣） */
	public playLockClick(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;

		// 低频厚实落位
		const thump = ctx.createOscillator();
		const thumpGain = ctx.createGain();
		thump.type = 'sine';
		thump.frequency.setValueAtTime(185, now);
		thump.frequency.exponentialRampToValueAtTime(68, now + 0.085);
		thumpGain.gain.setValueAtTime(0.0001, now);
		thumpGain.gain.linearRampToValueAtTime(0.085, now + 0.004);
		thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
		thump.connect(thumpGain);
		thumpGain.connect(ctx.destination);
		thump.start(now);
		thump.stop(now + 0.11);

		// 清脆锁舌
		const latch = ctx.createOscillator();
		const latchGain = ctx.createGain();
		latch.type = 'triangle';
		latch.frequency.setValueAtTime(1180, now + 0.012);
		latch.frequency.exponentialRampToValueAtTime(620, now + 0.048);
		latchGain.gain.setValueAtTime(0.0001, now + 0.012);
		latchGain.gain.linearRampToValueAtTime(0.045, now + 0.015);
		latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.056);
		latch.connect(latchGain);
		latchGain.connect(ctx.destination);
		latch.start(now + 0.012);
		latch.stop(now + 0.062);
	}

	/** 分等级晶莹泛音和弦与暖色铺底 */
	public playRevealChord(tierOrder: number): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;

		// 一等：温暖华丽 Cmaj9 琶音；二等：通透 Dmaj7；三等：清澈 Em9/五度八度；其他：明快双音
		const notesByTier: Record<number, number[]> = {
			1: [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98, 2093.0],
			2: [587.33, 739.99, 880.0, 1108.73, 1318.51, 1760.0],
			3: [659.25, 880.0, 987.77, 1318.51],
		};
		const notes = notesByTier[tierOrder] ?? [587.33, 880.0, 1174.66];
		const stepSec = tierOrder <= 1 ? 0.052 : 0.048;
		const tailSec = tierOrder <= 1 ? 1.75 : tierOrder === 2 ? 1.3 : 0.95;

		// 低音暖铺底（仅一、二等奖）
		if (tierOrder <= 2) {
			const bassFreq = tierOrder <= 1 ? 261.63 : 293.66;
			const pad = ctx.createOscillator();
			const padGain = ctx.createGain();
			pad.type = 'sine';
			pad.frequency.setValueAtTime(bassFreq, now);
			padGain.gain.setValueAtTime(0.0001, now);
			padGain.gain.linearRampToValueAtTime(0.045, now + 0.14);
			padGain.gain.exponentialRampToValueAtTime(0.0001, now + tailSec * 0.95);
			pad.connect(padGain);
			padGain.connect(ctx.destination);
			pad.start(now);
			pad.stop(now + tailSec);
		}

		notes.forEach((freq, i) => {
			const start = now + i * stepSec;
			const osc = ctx.createOscillator();
			const harmonic = ctx.createOscillator();
			const gain = ctx.createGain();
			const harmGain = ctx.createGain();

			osc.type = 'sine';
			osc.frequency.setValueAtTime(freq, start);

			harmonic.type = 'triangle';
			harmonic.frequency.setValueAtTime(freq * 2, start);

			const amp = tierOrder <= 1 ? 0.048 : 0.042;
			gain.gain.setValueAtTime(0.0001, start);
			gain.gain.linearRampToValueAtTime(amp, start + 0.012);
			gain.gain.exponentialRampToValueAtTime(0.0001, start + tailSec);

			harmGain.gain.setValueAtTime(0.0001, start);
			harmGain.gain.linearRampToValueAtTime(amp * 0.18, start + 0.008);
			harmGain.gain.exponentialRampToValueAtTime(0.0001, start + tailSec * 0.42);

			osc.connect(gain);
			harmonic.connect(harmGain);
			gain.connect(ctx.destination);
			harmGain.connect(ctx.destination);

			osc.start(start);
			harmonic.start(start);
			osc.stop(start + tailSec + 0.05);
			harmonic.stop(start + tailSec * 0.48 + 0.05);
		});
	}

	public dispose(): void {
		if (this.ctx) {
			void this.ctx.close().catch(() => {});
			this.ctx = null;
		}
	}
}

// ============================================================
// 高质感光学粒子与 3D 金属箔片引擎（零廉价空心线框圆，永不遮糊卡片文字）
// ============================================================

type SoftPulseWave = {
	x: number;
	y: number;
	radius: number;
	maxRadius: number;
	bandWidth: number;
	colorRgb: string;
	alpha: number;
	life: number;
	maxLife: number;
};

type AnamorphicFlare = {
	x: number;
	y: number;
	maxWidth: number;
	height: number;
	colorRgb: string;
	life: number;
	maxLife: number;
};

/** 具有真实 3D 翻滚与金属高光反光材质的细长箔片 */
type MetallicFoil = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	w: number;
	h: number;
	rotZ: number;
	vRotZ: number;
	flipAngle: number;
	flipSpeed: number;
	swayPhase: number;
	swaySpeed: number;
	swayAmp: number;
	frontColor: string;
	backColor: string;
	glintColor: string;
	gravity: number;
	drag: number;
	life: number;
	maxLife: number;
};

/** 精密针尖微火花（带速度拖尾，用于准星刻度敲击与揭晓边缘微闪） */
type MicroSpark = {
	x: number;
	y: number;
	prevX: number;
	prevY: number;
	vx: number;
	vy: number;
	size: number;
	color: string;
	drag: number;
	gravity: number;
	life: number;
	maxLife: number;
};

/** 边缘微小钻石高光点（极细微闪烁，永不挡字） */
type PinpointGlint = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	radius: number;
	color: string;
	phase: number;
	life: number;
	maxLife: number;
};

type TierFoilTheme = {
	rgb: string;
	frontColors: string[];
	backColors: string[];
	glint: string;
	foilCount: number;
	sparkCount: number;
	glintCount: number;
	hasAnamorphic: boolean;
};

function getTierFoilTheme(tierOrder: number): TierFoilTheme {
	if (tierOrder <= 1) {
		return {
			rgb: '245, 196, 81',
			frontColors: ['#f8d477', '#e9b23b', '#fff1c1', '#f3a94c'],
			backColors: ['#b67d14', '#9c6610', '#d9a441', '#c77f1d'],
			glint: '#fff9e6',
			foilCount: 44,
			sparkCount: 34,
			glintCount: 22,
			hasAnamorphic: true,
		};
	}
	if (tierOrder === 2) {
		return {
			rgb: '167, 139, 250',
			frontColors: ['#c4b5fd', '#a78bfa', '#e9d5ff', '#f0abfc'],
			backColors: ['#6d28d9', '#7e22ce', '#9333ea', '#86198f'],
			glint: '#faf5ff',
			foilCount: 34,
			sparkCount: 26,
			glintCount: 16,
			hasAnamorphic: true,
		};
	}
	if (tierOrder === 3) {
		return {
			rgb: '56, 189, 248',
			frontColors: ['#7dd3fc', '#38bdf8', '#bae6fd', '#60a5fa'],
			backColors: ['#0284c7', '#0369a1', '#2563eb', '#0ea5e9'],
			glint: '#f0f9ff',
			foilCount: 26,
			sparkCount: 20,
			glintCount: 12,
			hasAnamorphic: false,
		};
	}
	return {
		rgb: '52, 211, 153',
		frontColors: ['#6ee7b7', '#34d399', '#a7f3d0', '#38bdf8'],
		backColors: ['#059669', '#047857', '#0d9488', '#0284c7'],
		glint: '#ecfdf5',
		foilCount: 22,
		sparkCount: 16,
		glintCount: 10,
		hasAnamorphic: false,
	};
}

/**
 * 精密光学与 3D 金属箔片画布引擎：
 * - 羽化径向光波（替代生硬细线圆环）
 * - 细长变形镜高光线（沿滚轮上下轨展开，不压字）
 * - 从获奖卡四周边缘向外绽放的 3D 翻滚金属箔片（带实时镜面反光）
 * - 准星针尖微火花（带真实速度拖尾）
 */
export class LotteryOpticalVfx {
	private canvas: HTMLCanvasElement | null = null;
	private resizeObs: ResizeObserver | null = null;
	private rafId: number | null = null;
	private lastTs = 0;
	private width = 0;
	private height = 0;
	private dpr = 1;
	private waves: SoftPulseWave[] = [];
	private flares: AnamorphicFlare[] = [];
	private foils: MetallicFoil[] = [];
	private sparks: MicroSpark[] = [];
	private glints: PinpointGlint[] = [];

	public attach(canvas: HTMLCanvasElement | null): void {
		if (this.canvas === canvas) {
			this.syncSize();
			return;
		}
		if (this.resizeObs) {
			this.resizeObs.disconnect();
			this.resizeObs = null;
		}
		this.canvas = canvas;
		this.syncSize();
		if (canvas && typeof ResizeObserver !== 'undefined') {
			this.resizeObs = new ResizeObserver(() => {
				this.syncSize();
			});
			this.resizeObs.observe(canvas);
		}
	}

	private syncSize(): boolean {
		if (!this.canvas) return false;
		const rect = this.canvas.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return false;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		if (Math.abs(rect.width - this.width) > 0.5 || Math.abs(rect.height - this.height) > 0.5 || dpr !== this.dpr) {
			this.width = rect.width;
			this.height = rect.height;
			this.dpr = dpr;
			this.canvas.width = Math.round(rect.width * dpr);
			this.canvas.height = Math.round(rect.height * dpr);
		}
		return true;
	}

	/** 减速入闸时从上下机械指针针尖迸发极细金属微火花 */
	public emitNeedleSpark(centerX: number, topY: number, bottomY: number, tierOrder: number, intensity = 0.7): void {
		if (this.prefersReducedMotion() || !this.syncSize()) return;
		const theme = getTierFoilTheme(tierOrder);
		const count = Math.max(2, Math.round(4 * intensity));
		for (let i = 0; i < count; i++) {
			const isTop = i % 2 === 0;
			const originY = isTop ? topY : bottomY;
			// 沿指针尖端向外侧微小弧度散开，绝不挡卡片中间文字
			const baseAngle = isTop ? -Math.PI / 2 : Math.PI / 2;
			const angle = baseAngle + (Math.random() - 0.5) * 1.45;
			const speed = 42 + Math.random() * 88 * intensity;
			const sx = centerX + (Math.random() - 0.5) * 6;
			this.sparks.push({
				x: sx,
				y: originY,
				prevX: sx,
				prevY: originY,
				vx: Math.cos(angle) * speed,
				vy: Math.sin(angle) * speed,
				size: 1.2 + Math.random() * 1.2,
				color: i === 0 ? theme.glint : theme.frontColors[i % theme.frontColors.length],
				drag: 0.91,
				gravity: isTop ? 40 : -20,
				life: 0,
				maxLife: 0.24 + Math.random() * 0.2,
			});
		}
		this.ensureLoop();
	}

	/** 揭晓高潮：从获奖卡片外沿绽放羽化光波、3D 金属箔片与边缘星闪，中心文字 100% 清晰无遮挡 */
	public triggerReveal(
		tierOrder: number,
		centerX: number,
		centerY: number,
		cardHalfW = 78,
		cardHalfH = 64,
		chamberTopY?: number,
		chamberBottomY?: number,
	): void {
		if (this.prefersReducedMotion() || !this.syncSize()) return;
		const theme = getTierFoilTheme(tierOrder);

		// 1. 柔和羽化径向光波（从卡片外廓柔和扩散，无生硬线条）
		this.waves.push({
			x: centerX,
			y: centerY,
			radius: Math.max(cardHalfW, cardHalfH) * 0.92,
			maxRadius: Math.min(this.width * 0.62, tierOrder <= 1 ? 310 : 250),
			bandWidth: tierOrder <= 1 ? 44 : 34,
			colorRgb: theme.rgb,
			alpha: tierOrder <= 1 ? 0.34 : 0.26,
			life: 0,
			maxLife: tierOrder <= 1 ? 0.92 : 0.76,
		});

		if (tierOrder <= 2) {
			this.waves.push({
				x: centerX,
				y: centerY,
				radius: Math.max(cardHalfW, cardHalfH) * 0.86,
				maxRadius: Math.min(this.width * 0.52, 230),
				bandWidth: 24,
				colorRgb: '255, 255, 255',
				alpha: 0.2,
				life: -0.08,
				maxLife: 0.68,
			});
		}

		// 2. 沿机舱上下边沿滑过的纤细光学变形高光线（不横穿数字）
		if (theme.hasAnamorphic) {
			const topEdge = chamberTopY ?? (centerY - cardHalfH - 18);
			const botEdge = chamberBottomY ?? (centerY + cardHalfH + 18);
			this.flares.push({
				x: centerX,
				y: topEdge,
				maxWidth: Math.min(this.width * 0.86, 520),
				height: tierOrder <= 1 ? 2.8 : 2,
				colorRgb: theme.rgb,
				life: 0,
				maxLife: 0.92,
			});
			this.flares.push({
				x: centerX,
				y: botEdge,
				maxWidth: Math.min(this.width * 0.76, 440),
				height: tierOrder <= 1 ? 2.4 : 1.8,
				colorRgb: theme.rgb,
				life: 0.04,
				maxLife: 0.86,
			});
		}

		// 一等奖额外追加一轮轻盈香槟金二段边缘微闪，拉开高奖级仪式感
		if (tierOrder <= 1) {
			for (let i = 0; i < 16; i++) {
				const angle = (i / 16) * Math.PI * 2 + Math.random() * 0.25;
				const sx = centerX + Math.cos(angle) * (cardHalfW + 18 + Math.random() * 24);
				const sy = centerY + Math.sin(angle) * (cardHalfH + 14 + Math.random() * 20);
				this.glints.push({
					x: sx,
					y: sy,
					vx: Math.cos(angle) * 24,
					vy: -14 - Math.random() * 20,
					radius: 2.4 + Math.random() * 2.6,
					color: i % 2 === 0 ? '#fff9e6' : '#f8d477',
					phase: Math.random() * Math.PI * 2,
					life: -0.24 - Math.random() * 0.22,
					maxLife: 1.05 + Math.random() * 0.65,
				});
			}
		}

		// 3. 3D 翻滚金属箔片：严格从卡片外圈轮廓发射向外飘散（中心留白不糊字）
		for (let i = 0; i < theme.foilCount; i++) {
			// 偏向两侧与上方扇形喷射，营造庆典仪式感
			const sideBias = (i / theme.foilCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
			const cos = Math.cos(sideBias);
			const sin = Math.sin(sideBias);
			const spawnX = centerX + cos * (cardHalfW + 8 + Math.random() * 14);
			const spawnY = centerY + sin * (cardHalfH + 6 + Math.random() * 10);
			const burstSpeed = 95 + Math.pow(Math.random(), 0.72) * (tierOrder <= 1 ? 230 : 175);
			const colorIdx = i % theme.frontColors.length;

			this.foils.push({
				x: spawnX,
				y: spawnY,
				vx: cos * burstSpeed * 1.15,
				vy: sin * burstSpeed * 0.82 - (48 + Math.random() * 58),
				w: 5.5 + Math.random() * 4.5,
				h: 2.3 + Math.random() * 2.1,
				rotZ: Math.random() * Math.PI * 2,
				vRotZ: (Math.random() - 0.5) * 7,
				flipAngle: Math.random() * Math.PI * 2,
				flipSpeed: 6 + Math.random() * 9,
				swayPhase: Math.random() * Math.PI * 2,
				swaySpeed: 2.4 + Math.random() * 2.8,
				swayAmp: 16 + Math.random() * 26,
				frontColor: theme.frontColors[colorIdx],
				backColor: theme.backColors[colorIdx],
				glintColor: theme.glint,
				gravity: 95 + Math.random() * 55,
				drag: 0.962,
				life: 0,
				maxLife: 1.55 + Math.random() * (tierOrder <= 1 ? 1.15 : 0.75),
			});
		}

		// 4. 放射状针尖微火花（从外沿高速逸出）
		for (let i = 0; i < theme.sparkCount; i++) {
			const angle = Math.random() * Math.PI * 2;
			const cos = Math.cos(angle);
			const sin = Math.sin(angle);
			const sx = centerX + cos * (cardHalfW + 4);
			const sy = centerY + sin * (cardHalfH + 4);
			const speed = 130 + Math.random() * (tierOrder <= 1 ? 240 : 175);
			this.sparks.push({
				x: sx,
				y: sy,
				prevX: sx,
				prevY: sy,
				vx: cos * speed,
				vy: sin * speed * 0.82,
				size: 1.2 + Math.random() * 1.4,
				color: i % 3 === 0 ? theme.glint : theme.frontColors[i % theme.frontColors.length],
				drag: 0.925,
				gravity: 30,
				life: 0,
				maxLife: 0.42 + Math.random() * 0.34,
			});
		}

		// 5. 边缘微光星尘点（仅分布于卡片外围环带，呼吸式微闪）
		for (let i = 0; i < theme.glintCount; i++) {
			const angle = Math.random() * Math.PI * 2;
			const distScale = 1.08 + Math.random() * 0.75;
			const gx = centerX + Math.cos(angle) * cardHalfW * distScale;
			const gy = centerY + Math.sin(angle) * cardHalfH * distScale;
			this.glints.push({
				x: gx,
				y: gy,
				vx: Math.cos(angle) * (10 + Math.random() * 18),
				vy: -8 - Math.random() * 18,
				radius: 1.8 + Math.random() * 2.4,
				color: i % 2 === 0 ? theme.glint : theme.frontColors[i % theme.frontColors.length],
				phase: Math.random() * Math.PI * 2,
				life: -Math.random() * 0.18,
				maxLife: 0.95 + Math.random() * 0.75,
			});
		}

		this.ensureLoop();
	}

	private prefersReducedMotion(): boolean {
		return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
	}

	private ensureLoop(): void {
		if (this.rafId != null) return;
		this.lastTs = performance.now();
		const step = (ts: number) => {
			const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
			this.lastTs = ts;
			this.render(dt);
			if (
				this.waves.length > 0
				|| this.flares.length > 0
				|| this.foils.length > 0
				|| this.sparks.length > 0
				|| this.glints.length > 0
			) {
				this.rafId = window.requestAnimationFrame(step);
			} else {
				this.rafId = null;
				this.clearCanvas();
			}
		};
		this.rafId = window.requestAnimationFrame(step);
	}

	private clearCanvas(): void {
		if (!this.canvas) return;
		const ctx = this.canvas.getContext('2d');
		if (!ctx) return;
		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
	}

	private render(dt: number): void {
		if (!this.canvas) return;
		this.syncSize();
		const ctx = this.canvas.getContext('2d');
		if (!ctx) return;

		ctx.save();
		ctx.scale(this.dpr, this.dpr);
		ctx.clearRect(0, 0, this.width, this.height);

		const isDark = typeof window !== 'undefined'
			&& window.getComputedStyle(window.document.documentElement).colorScheme === 'dark';

		// 1. 柔和羽化光波（径向渐变光带，零生硬细线圆）
		ctx.save();
		ctx.globalCompositeOperation = isDark ? 'screen' : 'source-over';
		for (const w of this.waves) {
			w.life += dt;
			if (w.life < 0 || w.life >= w.maxLife) continue;
			const p = w.life / w.maxLife;
			const eased = 1 - Math.pow(1 - p, 3.2);
			const outerR = w.radius + (w.maxRadius - w.radius) * eased;
			const innerR = Math.max(0, outerR - w.bandWidth * (1 - p * 0.35));
			const alpha = w.alpha * Math.pow(1 - p, 1.9);
			if (outerR <= 1 || alpha <= 0.004) continue;

			const grad = ctx.createRadialGradient(w.x, w.y, innerR, w.x, w.y, outerR);
			grad.addColorStop(0, `rgba(${w.colorRgb}, 0)`);
			grad.addColorStop(0.62, `rgba(${w.colorRgb}, ${(alpha * 0.85).toFixed(3)})`);
			grad.addColorStop(0.84, `rgba(${w.colorRgb}, ${alpha.toFixed(3)})`);
			grad.addColorStop(1, `rgba(${w.colorRgb}, 0)`);
			ctx.fillStyle = grad;
			ctx.beginPath();
			ctx.arc(w.x, w.y, outerR, 0, Math.PI * 2);
			ctx.fill();
		}
		this.waves = this.waves.filter(w => w.life < w.maxLife);

		// 2. 沿机舱边沿滑过的变形镜高光线
		for (const f of this.flares) {
			f.life += dt;
			if (f.life < 0 || f.life >= f.maxLife) continue;
			const p = f.life / f.maxLife;
			const expand = p < 0.24 ? (1 - Math.pow(1 - p / 0.24, 3)) : 1;
			const fade = p < 0.16 ? (p / 0.16) : Math.pow(1 - (p - 0.16) / 0.84, 1.9);
			const width = 48 + (f.maxWidth - 48) * expand;
			const half = width / 2;

			ctx.save();
			ctx.globalAlpha = Math.max(0, fade * (isDark ? 0.92 : 0.72));
			const grad = ctx.createLinearGradient(f.x - half, f.y, f.x + half, f.y);
			grad.addColorStop(0, `rgba(${f.colorRgb}, 0)`);
			grad.addColorStop(0.32, `rgba(${f.colorRgb}, 0.85)`);
			grad.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
			grad.addColorStop(0.68, `rgba(${f.colorRgb}, 0.85)`);
			grad.addColorStop(1, `rgba(${f.colorRgb}, 0)`);
			ctx.fillStyle = grad;
			ctx.fillRect(f.x - half, f.y - f.height / 2, width, f.height);
			ctx.restore();
		}
		this.flares = this.flares.filter(f => f.life < f.maxLife);
		ctx.restore();

		const frameFactor = dt * 60;

		// 3. 针尖微火花（带真实速度拖尾线条）
		ctx.save();
		ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';
		ctx.lineCap = 'round';
		for (const s of this.sparks) {
			s.life += dt;
			if (s.life >= s.maxLife) continue;
			s.prevX = s.x;
			s.prevY = s.y;
			const damp = Math.pow(s.drag, frameFactor);
			s.vx *= damp;
			s.vy = s.vy * damp + s.gravity * dt;
			s.x += s.vx * dt;
			s.y += s.vy * dt;

			const p = s.life / s.maxLife;
			const alpha = Math.pow(1 - p, 1.45);
			ctx.globalAlpha = Math.max(0, alpha);
			ctx.strokeStyle = s.color;
			ctx.lineWidth = s.size * (1 - p * 0.45);
			ctx.beginPath();
			ctx.moveTo(s.prevX, s.prevY);
			ctx.lineTo(s.x, s.y);
			ctx.stroke();
		}
		this.sparks = this.sparks.filter(s => s.life < s.maxLife);
		ctx.restore();

		// 4. 3D 翻滚金属箔片（带双面材质与镜面闪光）
		ctx.save();
		ctx.globalCompositeOperation = 'source-over';
		for (const f of this.foils) {
			f.life += dt;
			if (f.life >= f.maxLife) continue;
			const damp = Math.pow(f.drag, frameFactor);
			f.vx *= damp;
			f.vy = f.vy * damp + f.gravity * dt;
			const swayVx = Math.sin(f.swayPhase + f.life * f.swaySpeed) * f.swayAmp;
			f.x += (f.vx + swayVx) * dt;
			f.y += f.vy * dt;
			f.rotZ += f.vRotZ * dt;
			f.flipAngle += f.flipSpeed * dt;

			const p = f.life / f.maxLife;
			const env = p < 0.08 ? (p / 0.08) : p > 0.68 ? Math.pow(1 - (p - 0.68) / 0.32, 1.4) : 1;
			const cosFlip = Math.cos(f.flipAngle);
			const absFlip = Math.abs(cosFlip);
			// 翻面接近高光角时金属面瞬间提亮，呈现真实烫金箔片反光质感
			const fill = absFlip > 0.88 ? f.glintColor : cosFlip >= 0 ? f.frontColor : f.backColor;

			ctx.save();
			ctx.globalAlpha = Math.max(0, env * (isDark ? 0.94 : 0.88));
			ctx.translate(f.x, f.y);
			ctx.rotate(f.rotZ);
			const scaleY = Math.max(0.16, absFlip);
			ctx.fillStyle = fill;
			// 微微切角的细长金属箔片形状，拒绝方方正正的廉价纸片
			const hw = f.w * 0.5;
			const hh = f.h * 0.5 * scaleY;
			const skew = f.w * 0.18;
			ctx.beginPath();
			ctx.moveTo(-hw + skew, -hh);
			ctx.lineTo(hw + skew, -hh);
			ctx.lineTo(hw - skew, hh);
			ctx.lineTo(-hw - skew, hh);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
		}
		this.foils = this.foils.filter(f => f.life < f.maxLife);
		ctx.restore();

		// 5. 边缘微光星尘点（呼吸微闪，精致克制）
		ctx.save();
		ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';
		for (const g of this.glints) {
			g.life += dt;
			if (g.life < 0 || g.life >= g.maxLife) continue;
			g.x += g.vx * dt;
			g.y += g.vy * dt;
			const p = g.life / g.maxLife;
			const twinkle = Math.sin(p * Math.PI);
			const alpha = Math.max(0, twinkle * (0.55 + 0.45 * Math.sin(g.phase + g.life * 9)));
			const r = g.radius * (0.65 + 0.55 * twinkle);

			ctx.save();
			ctx.globalAlpha = alpha * 0.9;
			ctx.translate(g.x, g.y);
			ctx.fillStyle = g.color;
			// 极细锐利十字针芒（尺寸仅 2-4px，精致如珠宝反光）
			const thin = Math.max(0.55, r * 0.22);
			ctx.beginPath();
			ctx.moveTo(0, -r * 1.45);
			ctx.quadraticCurveTo(thin, -thin, r * 1.45, 0);
			ctx.quadraticCurveTo(thin, thin, 0, r * 1.45);
			ctx.quadraticCurveTo(-thin, thin, -r * 1.45, 0);
			ctx.quadraticCurveTo(-thin, -thin, 0, -r * 1.45);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
		}
		this.glints = this.glints.filter(g => g.life < g.maxLife);
		ctx.restore();

		ctx.restore();
	}

	public dispose(): void {
		if (this.resizeObs) {
			this.resizeObs.disconnect();
			this.resizeObs = null;
		}
		if (this.rafId != null) {
			window.cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
		this.waves = [];
		this.flares = [];
		this.foils = [];
		this.sparks = [];
		this.glints = [];
		this.clearCanvas();
	}
}
