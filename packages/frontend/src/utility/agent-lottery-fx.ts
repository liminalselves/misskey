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
 * 克制、清脆的 Web Audio 触感音效合成器（无需外部音频文件）：
 * - 拨盘蓄力声
 * - 随速度变化的机械棘轮刻度声（detent tick）
 * - 落锁声
 * - 分等级晶莹泛音和弦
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

	/** 回拉蓄力轻声 */
	public playPullback(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = 'sine';
		osc.frequency.setValueAtTime(140, now);
		osc.frequency.exponentialRampToValueAtTime(240, now + 0.22);
		gain.gain.setValueAtTime(0.0001, now);
		gain.gain.linearRampToValueAtTime(0.045, now + 0.06);
		gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.28);
	}

	/** 卡片经过中心准星时的清脆刻度点击声 */
	public playDetentTick(speedNorm: number): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const clamped = Math.min(1, Math.max(0, speedNorm));
		const now = ctx.currentTime;

		const osc = ctx.createOscillator();
		const filter = ctx.createBiquadFilter();
		const gain = ctx.createGain();

		osc.type = 'triangle';
		const freq = 860 + clamped * 760;
		osc.frequency.setValueAtTime(freq, now);
		osc.frequency.exponentialRampToValueAtTime(freq * 0.42, now + 0.018);

		filter.type = 'bandpass';
		filter.frequency.setValueAtTime(1400 + clamped * 1000, now);
		filter.Q.setValueAtTime(2.2, now);

		// 高速时音量稍收敛，慢速停靠时每一声清晰可辨
		const peakGain = 0.055 - clamped * 0.02;
		gain.gain.setValueAtTime(0.0001, now);
		gain.gain.linearRampToValueAtTime(peakGain, now + 0.002);
		gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

		osc.connect(filter);
		filter.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.026);
	}

	/** 中心锁位轻敲声 */
	public playLockClick(): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.type = 'sine';
		osc.frequency.setValueAtTime(660, now);
		osc.frequency.exponentialRampToValueAtTime(320, now + 0.05);
		gain.gain.setValueAtTime(0.0001, now);
		gain.gain.linearRampToValueAtTime(0.075, now + 0.003);
		gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
		osc.connect(gain);
		gain.connect(ctx.destination);
		osc.start(now);
		osc.stop(now + 0.065);
	}

	/** 分等级晶莹泛音揭晓和弦 */
	public playRevealChord(tierOrder: number): void {
		const ctx = this.ensureContext();
		if (!ctx) return;
		const now = ctx.currentTime;

		// 一等奖：温暖大九和弦琶音；二等奖：清澈大七和弦；三等奖：明快五度八度；其余：轻快双音
		const notesByTier: Record<number, number[]> = {
			1: [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98],
			2: [587.33, 739.99, 880.0, 1108.73, 1318.51],
			3: [659.25, 987.77, 1318.51],
		};
		const notes = notesByTier[tierOrder] ?? [587.33, 880.0];
		const stepSec = tierOrder <= 1 ? 0.058 : 0.052;
		const tailSec = tierOrder <= 1 ? 1.45 : tierOrder === 2 ? 1.1 : 0.85;

		notes.forEach((freq, i) => {
			const start = now + i * stepSec;
			const osc = ctx.createOscillator();
			const overtone = ctx.createOscillator();
			const gain = ctx.createGain();
			const overGain = ctx.createGain();

			osc.type = 'sine';
			osc.frequency.setValueAtTime(freq, start);

			overtone.type = 'triangle';
			overtone.frequency.setValueAtTime(freq * 2, start);

			const amp = tierOrder <= 1 ? 0.055 : 0.048;
			gain.gain.setValueAtTime(0.0001, start);
			gain.gain.linearRampToValueAtTime(amp, start + 0.015);
			gain.gain.exponentialRampToValueAtTime(0.0001, start + tailSec);

			overGain.gain.setValueAtTime(0.0001, start);
			overGain.gain.linearRampToValueAtTime(amp * 0.22, start + 0.01);
			overGain.gain.exponentialRampToValueAtTime(0.0001, start + tailSec * 0.45);

			osc.connect(gain);
			overtone.connect(overGain);
			gain.connect(ctx.destination);
			overGain.connect(ctx.destination);

			osc.start(start);
			overtone.start(start);
			osc.stop(start + tailSec + 0.04);
			overtone.stop(start + tailSec * 0.5 + 0.04);
		});
	}

	public dispose(): void {
		if (this.ctx) {
			void this.ctx.close().catch(() => {});
			this.ctx = null;
		}
	}
}

type RingWave = {
	x: number;
	y: number;
	radius: number;
	maxRadius: number;
	lineWidth: number;
	color: string;
	alpha: number;
	life: number;
	maxLife: number;
};

type LightBeam = {
	x: number;
	y: number;
	width: number;
	maxWidth: number;
	height: number;
	color: string;
	life: number;
	maxLife: number;
};

type OpticalMote = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	color: string;
	kind: 'star' | 'bokeh' | 'spark';
	phase: number;
	twinkleSpeed: number;
	life: number;
	maxLife: number;
	drag: number;
};

type TierVfxPalette = {
	primary: string;
	secondary: string;
	highlight: string;
	ringCount: number;
	beam: boolean;
	moteCount: number;
};

function getTierPalette(tierOrder: number): TierVfxPalette {
	if (tierOrder <= 1) {
		return {
			primary: '#f5c451',
			secondary: '#fb923c',
			highlight: '#fff7d6',
			ringCount: 3,
			beam: true,
			moteCount: 84,
		};
	}
	if (tierOrder === 2) {
		return {
			primary: '#a78bfa',
			secondary: '#e879f9',
			highlight: '#f3e8ff',
			ringCount: 2,
			beam: true,
			moteCount: 62,
		};
	}
	if (tierOrder === 3) {
		return {
			primary: '#38bdf8',
			secondary: '#60a5fa',
			highlight: '#e0f2fe',
			ringCount: 2,
			beam: false,
			moteCount: 44,
		};
	}
	return {
		primary: '#34d399',
		secondary: '#60a5fa',
		highlight: '#ecfdf5',
		ringCount: 1,
		beam: false,
		moteCount: 34,
	};
}

/** 绘制精致 4 芒星光（替代廉价彩色方块） */
function drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.translate(x, y);
	ctx.fillStyle = color;
	const inner = r * 0.22;
	ctx.beginPath();
	ctx.moveTo(0, -r);
	ctx.quadraticCurveTo(inner * 0.5, -inner * 0.5, r, 0);
	ctx.quadraticCurveTo(inner * 0.5, inner * 0.5, 0, r);
	ctx.quadraticCurveTo(-inner * 0.5, inner * 0.5, -r, 0);
	ctx.quadraticCurveTo(-inner * 0.5, -inner * 0.5, 0, -r);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}

/**
 * 光学电影感 Canvas2D 特效引擎：
 * 扩散光环 + 水平变形镜光束 + 4芒星芒 + 柔焦微粒光尘 + 拨盘刻度微火花
 */
export class LotteryOpticalVfx {
	private canvas: HTMLCanvasElement | null = null;
	private rafId: number | null = null;
	private lastTs = 0;
	private width = 0;
	private height = 0;
	private dpr = 1;
	private rings: RingWave[] = [];
	private beams: LightBeam[] = [];
	private motes: OpticalMote[] = [];

	public attach(canvas: HTMLCanvasElement | null): void {
		this.canvas = canvas;
		this.syncSize();
	}

	private syncSize(): boolean {
		if (!this.canvas) return false;
		const rect = this.canvas.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return false;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		if (Math.abs(rect.width - this.width) > 1 || Math.abs(rect.height - this.height) > 1 || dpr !== this.dpr) {
			this.width = rect.width;
			this.height = rect.height;
			this.dpr = dpr;
			this.canvas.width = Math.round(rect.width * dpr);
			this.canvas.height = Math.round(rect.height * dpr);
		}
		return true;
	}

	/** 滚轮减速时在准星位置发出细腻微火花 */
	public emitGateSpark(originX: number, originY: number, tierOrder: number, intensity = 0.7): void {
		if (this.prefersReducedMotion() || !this.syncSize()) return;
		const palette = getTierPalette(tierOrder);
		const count = Math.max(2, Math.round(4 * intensity));
		for (let i = 0; i < count; i++) {
			const up = i % 2 === 0 ? -1 : 1;
			const angle = (up < 0 ? -Math.PI / 2 : Math.PI / 2) + (Math.random() - 0.5) * 1.1;
			const speed = 40 + Math.random() * 90 * intensity;
			this.motes.push({
				x: originX + (Math.random() - 0.5) * 8,
				y: originY + up * 42,
				vx: Math.cos(angle) * speed,
				vy: Math.sin(angle) * speed,
				size: 1.8 + Math.random() * 2.2,
				color: i === 0 ? palette.highlight : palette.primary,
				kind: 'spark',
				phase: Math.random() * Math.PI * 2,
				twinkleSpeed: 10,
				life: 0,
				maxLife: 0.28 + Math.random() * 0.22,
				drag: 0.92,
			});
		}
		this.ensureLoop();
	}

	/** 落定揭晓高潮特效（按奖品等级分层编排光环、光束与星尘） */
	public triggerReveal(tierOrder: number, originX?: number, originY?: number): void {
		if (this.prefersReducedMotion() || !this.syncSize()) return;
		const cx = originX ?? this.width * 0.5;
		const cy = originY ?? this.height * 0.44;
		const palette = getTierPalette(tierOrder);

		// 1. 同心光学扩散环
		for (let i = 0; i < palette.ringCount; i++) {
			this.rings.push({
				x: cx,
				y: cy,
				radius: 18 + i * 10,
				maxRadius: Math.min(this.width * 0.58, 220 + i * 70),
				lineWidth: i === 0 ? 2.4 : 1.3,
				color: i === 0 ? palette.primary : palette.highlight,
				alpha: i === 0 ? 0.9 : 0.55,
				life: -i * 0.09,
				maxLife: 0.72 + i * 0.16,
			});
		}

		// 2. 高奖级电影感水平变形光束
		if (palette.beam) {
			this.beams.push({
				x: cx,
				y: cy,
				width: 40,
				maxWidth: Math.min(this.width * 0.92, 560),
				height: tierOrder <= 1 ? 5 : 3,
				color: palette.primary,
				life: 0,
				maxLife: tierOrder <= 1 ? 0.85 : 0.65,
			});
		}

		// 3. 星芒与柔焦光尘（优雅漂浮消散，无廉价下坠方块）
		const colors = [palette.primary, palette.secondary, palette.highlight];
		for (let i = 0; i < palette.moteCount; i++) {
			const angle = Math.random() * Math.PI * 2;
			const burstSpeed = 55 + Math.pow(Math.random(), 0.7) * (tierOrder <= 1 ? 290 : 220);
			const r = Math.random();
			const kind: OpticalMote['kind'] = r < 0.28 ? 'star' : r < 0.66 ? 'bokeh' : 'spark';
			this.motes.push({
				x: cx + (Math.random() - 0.5) * 44,
				y: cy + (Math.random() - 0.5) * 24,
				vx: Math.cos(angle) * burstSpeed,
				vy: Math.sin(angle) * burstSpeed * 0.78 - (20 + Math.random() * 45),
				size: kind === 'star' ? (5 + Math.random() * 6.5) : kind === 'bokeh' ? (3 + Math.random() * 6) : (1.5 + Math.random() * 2.5),
				color: colors[i % colors.length],
				kind,
				phase: Math.random() * Math.PI * 2,
				twinkleSpeed: 5 + Math.random() * 7,
				life: 0,
				maxLife: 1.0 + Math.random() * (tierOrder <= 1 ? 1.35 : 0.95),
				drag: kind === 'bokeh' ? 0.955 : 0.945,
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
			if (this.rings.length > 0 || this.beams.length > 0 || this.motes.length > 0) {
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
		ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

		// 1. 扩散光环
		for (const ring of this.rings) {
			ring.life += dt;
			if (ring.life < 0 || ring.life >= ring.maxLife) continue;
			const p = ring.life / ring.maxLife;
			const eased = 1 - Math.pow(1 - p, 3);
			const radius = ring.radius + (ring.maxRadius - ring.radius) * eased;
			const alpha = ring.alpha * Math.pow(1 - p, 1.8);
			ctx.save();
			ctx.globalAlpha = Math.max(0, alpha);
			ctx.strokeStyle = ring.color;
			ctx.lineWidth = ring.lineWidth * (1 - p * 0.65);
			ctx.beginPath();
			ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
			ctx.stroke();
			ctx.restore();
		}
		this.rings = this.rings.filter(r => r.life < r.maxLife);

		// 2. 变形镜光束
		for (const beam of this.beams) {
			beam.life += dt;
			if (beam.life >= beam.maxLife) continue;
			const p = beam.life / beam.maxLife;
			const grow = p < 0.2 ? (p / 0.2) : 1;
			const fade = p < 0.2 ? (p / 0.2) : Math.pow(1 - (p - 0.2) / 0.8, 1.7);
			const w = beam.width + (beam.maxWidth - beam.width) * (1 - Math.pow(1 - grow, 3));
			const halfW = w / 2;

			ctx.save();
			ctx.globalAlpha = Math.max(0, fade * 0.85);
			const grad = ctx.createLinearGradient(beam.x - halfW, beam.y, beam.x + halfW, beam.y);
			grad.addColorStop(0, 'rgba(255,255,255,0)');
			grad.addColorStop(0.35, beam.color);
			grad.addColorStop(0.5, '#ffffff');
			grad.addColorStop(0.65, beam.color);
			grad.addColorStop(1, 'rgba(255,255,255,0)');
			ctx.fillStyle = grad;
			ctx.fillRect(beam.x - halfW, beam.y - beam.height / 2, w, beam.height);
			ctx.restore();
		}
		this.beams = this.beams.filter(b => b.life < b.maxLife);

		// 3. 星芒与光尘
		const frameFactor = dt * 60;
		for (const m of this.motes) {
			m.life += dt;
			if (m.life >= m.maxLife) continue;
			const damp = Math.pow(m.drag, frameFactor);
			m.vx *= damp;
			m.vy *= damp;
			m.vy -= 14 * dt; // 轻盈微浮而非重力下坠
			m.x += m.vx * dt;
			m.y += m.vy * dt;

			const p = m.life / m.maxLife;
			const env = p < 0.12 ? (p / 0.12) : Math.pow(1 - (p - 0.12) / 0.88, 1.5);
			const twinkle = 0.65 + 0.35 * Math.sin(m.phase + m.life * m.twinkleSpeed);
			const alpha = Math.max(0, env * twinkle);

			if (m.kind === 'star') {
				drawFourPointStar(ctx, m.x, m.y, m.size * (0.7 + 0.4 * (1 - p)), m.color, alpha);
			} else if (m.kind === 'bokeh') {
				ctx.save();
				ctx.globalAlpha = alpha * 0.65;
				const rad = m.size;
				const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, rad);
				g.addColorStop(0, m.color);
				g.addColorStop(1, 'rgba(255,255,255,0)');
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(m.x, m.y, rad, 0, Math.PI * 2);
				ctx.fill();
				ctx.restore();
			} else {
				ctx.save();
				ctx.globalAlpha = alpha;
				ctx.fillStyle = m.color;
				ctx.beginPath();
				ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
				ctx.fill();
				ctx.restore();
			}
		}
		this.motes = this.motes.filter(m => m.life < m.maxLife);

		ctx.restore();
	}

	public dispose(): void {
		if (this.rafId != null) {
			window.cancelAnimationFrame(this.rafId);
			this.rafId = null;
		}
		this.rings = [];
		this.beams = [];
		this.motes = [];
		this.clearCanvas();
	}
}
