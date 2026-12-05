/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref } from 'vue';
import { deviceKind } from '@/utility/device-kind.js';

const isTouchSupported = 'maxTouchPoints' in navigator && navigator.maxTouchPoints > 0;

export let isTouchUsing = deviceKind === 'tablet' || deviceKind === 'smartphone';

if (isTouchSupported && !isTouchUsing) {
	window.addEventListener('touchstart', () => {
		// maxTouchPointsなどでの判定だけだと、「タッチ機能付きディスプレイを使っているがマウスでしか操作しない」場合にも
		// タッチで使っていると判定されてしまうため、実際に一度でもタッチされたらtrueにする
		isTouchUsing = true;
	}, { passive: true });
}

/** (MkSwiper) 横スワイプ中か？ */
export const isHorizontalSwipeSwiping = ref(false);

let lastPointerType: string | null = null;

window.addEventListener('pointerdown', (ev) => {
	lastPointerType = ev.pointerType;
}, { passive: true, capture: true });

/**
 * Whether a contextmenu event came from a touch long-press (not a right click).
 * Falls back to the last pointerdown type for browsers whose contextmenu event carries no pointerType.
 */
export function isTouchContextmenu(ev: MouseEvent): boolean {
	const pointerType = (ev as PointerEvent).pointerType;
	if (pointerType != null && pointerType !== '') return pointerType === 'touch';
	return lastPointerType === 'touch';
}

/**
 * Swallow the click that some browsers still deliver when the finger is lifted after a long-press,
 * so that the element under the finger is not activated after its long-press UI has been shown.
 */
export function suppressClickAfterLongPress(): void {
	const cleanup = () => {
		window.removeEventListener('touchend', onTouchend, true);
		window.removeEventListener('mousedown', swallow, true);
		window.removeEventListener('mouseup', swallow, true);
		window.removeEventListener('click', onClick, true);
		window.removeEventListener('pointerdown', onNextPointerDown, true);
	};
	// Cancelling touchend stops the compatibility mousedown/mouseup/click of this gesture; without it the
	// mousedown lands on the backdrop of the menu that was just opened and closes it immediately.
	const onTouchend = (ev: TouchEvent) => {
		if (ev.cancelable) ev.preventDefault();
	};
	const swallow = (ev: MouseEvent) => {
		ev.preventDefault();
		ev.stopPropagation();
	};
	const onClick = (ev: MouseEvent) => {
		swallow(ev);
		cleanup();
	};
	// The events of this gesture arrive before the next pointerdown; a new gesture means none came.
	const onNextPointerDown = () => cleanup();
	window.addEventListener('touchend', onTouchend, { capture: true, passive: false });
	window.addEventListener('mousedown', swallow, true);
	window.addEventListener('mouseup', swallow, true);
	window.addEventListener('click', onClick, true);
	window.addEventListener('pointerdown', onNextPointerDown, true);
}

/** Marks elements whose long-press shows their hover content, so the generic title fallback skips them. */
export const LONG_PRESS_ATTR = 'data-long-press-hover';

/**
 * Keep a long-press UI (the touch substitute of a hover popup) open until the next tap outside it,
 * a scroll or a resize. Returns a function that removes the listeners.
 */
export function closeOnNextOutsidePointerdown(close: () => void, keepOpenIf?: (target: Element) => boolean): () => void {
	const cleanup = () => {
		window.removeEventListener('pointerdown', onPointerdown, true);
		window.removeEventListener('scroll', onDismiss, true);
		window.removeEventListener('resize', onDismiss, true);
	};
	const onDismiss = () => {
		cleanup();
		close();
	};
	const onPointerdown = (ev: PointerEvent) => {
		if (keepOpenIf != null && ev.target instanceof Element && keepOpenIf(ev.target)) return;
		onDismiss();
	};
	window.addEventListener('pointerdown', onPointerdown, true);
	window.addEventListener('scroll', onDismiss, { capture: true, passive: true });
	window.addEventListener('resize', onDismiss, { capture: true, passive: true });
	return cleanup;
}

/** A hover substitute must not take over a long-press already used by a menu, or the native menu of an external link. */
export function shouldShowHoverOnLongPress(ev: MouseEvent): boolean {
	if (ev.defaultPrevented || !isTouchContextmenu(ev)) return false;
	const target = ev.target instanceof Element ? ev.target : null;
	if (target?.closest('a[target="_blank"]') != null) return false;
	return true;
}

/**
 * Touch substitute of the native `title` hover tooltip: a long-press that nothing else handled shows the
 * nearest `title` (icon buttons, times, truncated names...). Runs in the bubble phase on window, after
 * every element-level handler, so menus and dedicated popups keep priority.
 */
/**
 * The `title` of the long-pressed element, searched from the event target up to the element owning the
 * menu. Object menus show it as their first row so the hover hint is not lost on touch.
 */
export function longPressedTitle(ev: MouseEvent): string | null {
	const boundary = ev.currentTarget instanceof Element ? ev.currentTarget : null;
	let el: Element | null = ev.target instanceof Element ? ev.target : null;
	while (el != null) {
		const title = el.getAttribute('title')?.trim();
		if (title) return title;
		if (el === boundary) break;
		el = el.parentElement;
	}
	return null;
}

let titleFallback: ((ev: MouseEvent) => boolean) | null = null;

/**
 * Show the title of the long-pressed element, if any. Page-level menus that ignore touch call this so
 * a long-press inside their area still reveals titles. Returns whether something was shown.
 */
export function tryShowTitleOnLongPress(ev: MouseEvent): boolean {
	if (titleFallback == null || !isTouchContextmenu(ev)) return false;
	return titleFallback(ev);
}

export function installTitleLongPress(showTitle: (text: string, anchor: HTMLElement) => () => void): void {
	let closeCurrent: (() => void) | null = null;

	titleFallback = (ev) => {
		const target = ev.target instanceof Element ? ev.target : null;
		if (target == null) return false;
		if (target.closest('input, textarea, [contenteditable]') != null) return false;
		const anchor = target.closest<HTMLElement>('[title], [aria-label]');
		if (anchor == null || anchor.closest(`[${LONG_PRESS_ATTR}]`) != null) return false;
		const text = (anchor.getAttribute('title') || anchor.getAttribute('aria-label') || '').trim();
		if (text === '') return false;
		// Links keep their own long-press menu; the title only replaces it on non-navigating elements.
		if (anchor.closest('a') != null) return false;

		ev.preventDefault();
		suppressClickAfterLongPress();
		closeCurrent?.();
		const close = showTitle(text, anchor);
		const cleanup = closeOnNextOutsidePointerdown(() => {
			close();
			closeCurrent = null;
		});
		closeCurrent = () => {
			cleanup();
			close();
			closeCurrent = null;
		};
		return true;
	};

	window.addEventListener('contextmenu', (ev) => {
		if (!shouldShowHoverOnLongPress(ev)) return;
		titleFallback?.(ev);
	});
}

const LONG_PRESS_MS = 500;
const LONG_PRESS_SLOP_PX = 10;

/** iOS Safari / WebView never fire contextmenu on a long-press (WebKit bug 213953). */
export const needsLongPressPolyfill = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Dispatch a touch contextmenu on long-press so that every long-press UI (menus, tooltips, user cards)
 * works the same way as on Android.
 */
export function installLongPressPolyfill(): void {
	let timer: number | null = null;
	let start: { x: number; y: number; id: number } | null = null;

	const cancel = () => {
		if (timer != null) window.clearTimeout(timer);
		timer = null;
		start = null;
	};

	window.addEventListener('pointerdown', (ev) => {
		cancel();
		if (ev.pointerType !== 'touch' || !ev.isPrimary) return;
		const target = ev.target;
		if (!(target instanceof Element)) return;
		start = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
		timer = window.setTimeout(() => {
			if (start == null) return;
			const point = start;
			cancel();
			if (!target.isConnected) return;
			const menuEvent = new PointerEvent('contextmenu', {
				bubbles: true,
				cancelable: true,
				composed: true,
				clientX: point.x,
				clientY: point.y,
				button: 2,
				pointerType: 'touch',
				isPrimary: true,
			});
			if (!target.dispatchEvent(menuEvent)) suppressClickAfterLongPress();
		}, LONG_PRESS_MS);
	}, { passive: true, capture: true });

	window.addEventListener('pointermove', (ev) => {
		if (start == null || ev.pointerId !== start.id) return;
		if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > LONG_PRESS_SLOP_PX) cancel();
	}, { passive: true, capture: true });

	window.addEventListener('pointerup', cancel, { passive: true, capture: true });
	window.addEventListener('pointercancel', cancel, { passive: true, capture: true });
	window.addEventListener('scroll', cancel, { passive: true, capture: true });
}
