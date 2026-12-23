/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const CHAT_HIGHLIGHT_DURATION_MS = 1600;
/** 略长于 CSS 动画时长，避免 JS 定时器提前移除 class 造成闪断 */
export const CHAT_HIGHLIGHT_CLEAR_MS = CHAT_HIGHLIGHT_DURATION_MS + 120;

export type StickyInsets = {
	top: number;
	bottom: number;
};

/** 计算滚动容器内实际被 sticky header / banner / footer 占用的上下内边距 */
export function resolveChatStickyInsets(
	container: HTMLElement | null,
	targetEl: HTMLElement,
	topStickyEls: Array<HTMLElement | null | undefined> = [],
): StickyInsets {
	const stickyBody = targetEl.closest('[data-sticky-container-header-height]') as HTMLElement | null;
	let top = Number(stickyBody?.getAttribute('data-sticky-container-header-height') ?? 0);
	let bottom = Number(stickyBody?.getAttribute('data-sticky-container-footer-height') ?? 0);
	if (!Number.isFinite(top) || top < 0) top = 0;
	if (!Number.isFinite(bottom) || bottom < 0) bottom = 0;

	if (container != null) {
		const containerRect = container.getBoundingClientRect();
		const maxTopBand = containerRect.height * 0.6;
		for (const stickyEl of topStickyEls) {
			if (stickyEl == null) continue;
			const rect = stickyEl.getBoundingClientRect();
			if (rect.height <= 0) continue;
			const bottomOffset = rect.bottom - containerRect.top;
			if (bottomOffset > top && bottomOffset < maxTopBand) {
				top = bottomOffset;
			}
		}
	}

	return { top, bottom };
}

/** 计算让目标元素落在可见区域中心（超高消息则顶对齐）且不越界的 scrollTop */
export function computeChatLocateScrollTop(
	container: HTMLElement,
	targetEl: HTMLElement,
	opts: {
		topInset?: number;
		bottomInset?: number;
		edgeGap?: number;
	} = {},
): number {
	const topInset = opts.topInset ?? 0;
	const bottomInset = opts.bottomInset ?? 0;
	const edgeGap = opts.edgeGap ?? 16;

	const containerRect = container.getBoundingClientRect();
	const targetRect = targetEl.getBoundingClientRect();

	let visibleTop = containerRect.top + topInset + edgeGap;
	let visibleBottom = containerRect.bottom - bottomInset - edgeGap;
	if (visibleBottom <= visibleTop) {
		visibleTop = containerRect.top + edgeGap;
		visibleBottom = containerRect.bottom - edgeGap;
	}
	const visibleHeight = Math.max(0, visibleBottom - visibleTop);

	const desiredTop = visibleHeight > 0 && targetRect.height >= visibleHeight
		? visibleTop
		: visibleTop + (visibleHeight - targetRect.height) / 2;

	const delta = targetRect.top - desiredTop;
	const style = window.getComputedStyle(container);
	const isReversed = style.flexDirection === 'column-reverse';
	const maxOffset = Math.max(0, container.scrollHeight - container.clientHeight);
	const minTop = isReversed ? -maxOffset : 0;
	const maxTop = isReversed ? 0 : maxOffset;

	const nextTop = container.scrollTop + delta;
	return Math.round(Math.min(Math.max(nextTop, minTop), maxTop));
}

/** 等待元素自身正在执行的进入/位移动画结束（防止量取到 translateY 中间态） */
export async function waitForElementLayoutSettled(
	el: HTMLElement,
	isCancelled: () => boolean,
	timeoutMs = 260,
): Promise<void> {
	if (isCancelled()) return;
	if (typeof el.getAnimations !== 'function') return;

	const animations = el.getAnimations().filter(a => a.playState === 'running');
	if (animations.length === 0) return;

	await new Promise<void>(resolve => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			window.clearTimeout(timer);
			resolve();
		};
		const timer = window.setTimeout(finish, timeoutMs);
		void Promise.allSettled(animations.map(a => a.finished)).then(finish);
	});
}

export function waitAnimationFrame(): Promise<void> {
	return new Promise(resolve => {
		if (typeof window.requestAnimationFrame === 'function') {
			window.requestAnimationFrame(() => resolve());
		} else {
			window.setTimeout(resolve, 16);
		}
	});
}

export function waitForScrollIdle(
	container: HTMLElement,
	isCancelled: () => boolean,
	opts: { idleMs?: number; maxWaitMs?: number } = {},
): Promise<boolean> {
	const idleMs = opts.idleMs ?? 100;
	const maxWaitMs = opts.maxWaitMs ?? 650;

	return new Promise<boolean>(resolve => {
		if (isCancelled()) {
			resolve(false);
			return;
		}
		let done = false;
		let idleTimer: number | null = null;
		let maxTimer: number | null = null;
		let pollTimer: number | null = null;

		const cleanup = () => {
			container.removeEventListener('scroll', onScroll);
			container.removeEventListener('scrollend', onScrollEnd);
			if (idleTimer != null) window.clearTimeout(idleTimer);
			if (maxTimer != null) window.clearTimeout(maxTimer);
			if (pollTimer != null) window.clearInterval(pollTimer);
		};

		const finish = (ok: boolean) => {
			if (done) return;
			done = true;
			cleanup();
			resolve(ok);
		};

		const resetIdle = () => {
			if (idleTimer != null) window.clearTimeout(idleTimer);
			idleTimer = window.setTimeout(() => {
				finish(!isCancelled());
			}, idleMs);
		};

		const onScroll = () => {
			if (isCancelled()) {
				finish(false);
				return;
			}
			resetIdle();
		};

		const onScrollEnd = () => {
			finish(!isCancelled());
		};

		container.addEventListener('scroll', onScroll, { passive: true });
		container.addEventListener('scrollend', onScrollEnd, { passive: true });
		resetIdle();
		maxTimer = window.setTimeout(() => finish(!isCancelled()), maxWaitMs);
		// 及时检测取消状态，避免组件卸载后等待定时器
		pollTimer = window.setInterval(() => {
			if (isCancelled()) finish(false);
		}, 50);
	});
}

/** 将目标元素滚动到聊天可见区域中心，并等待滚动安定后再返回 */
export async function scrollElementIntoChatView(
	container: HTMLElement | null,
	targetEl: HTMLElement,
	opts: {
		topStickyEls?: Array<HTMLElement | null | undefined>;
		smooth?: boolean;
		isCancelled?: () => boolean;
	} = {},
): Promise<'scrolled' | 'already' | 'cancelled'> {
	const isCancelled = opts.isCancelled ?? (() => false);
	const smooth = opts.smooth ?? true;

	await waitForElementLayoutSettled(targetEl, isCancelled);
	if (isCancelled()) return 'cancelled';

	if (container == null) {
		targetEl.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
		if (smooth) {
			await new Promise<void>(resolve => window.setTimeout(resolve, 260));
		}
		return isCancelled() ? 'cancelled' : 'scrolled';
	}

	const insets = resolveChatStickyInsets(container, targetEl, opts.topStickyEls);
	const desiredTop = computeChatLocateScrollTop(container, targetEl, {
		topInset: insets.top,
		bottomInset: insets.bottom,
	});

	if (Math.abs(desiredTop - container.scrollTop) <= 6) {
		return 'already';
	}

	container.scrollTo({
		top: desiredTop,
		behavior: smooth ? 'smooth' : 'instant',
	});

	if (!smooth) {
		await waitAnimationFrame();
		return isCancelled() ? 'cancelled' : 'scrolled';
	}

	const ok = await waitForScrollIdle(container, isCancelled);
	return ok ? 'scrolled' : 'cancelled';
}
