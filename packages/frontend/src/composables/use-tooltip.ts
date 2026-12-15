/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, watch, onBeforeUnmount } from 'vue';
import type { Ref } from 'vue';
import { LONG_PRESS_ATTR, closeOnNextOutsidePointerdown, shouldShowHoverOnLongPress, suppressClickAfterLongPress } from '@/utility/touch.js';

/** Marks an interactive tooltip, so that a tap inside it does not count as a tap elsewhere. */
export const INTERACTIVE_TOOLTIP_ATTR = 'data-interactive-tooltip';

/** Grace period for the pointer to travel from the element onto an interactive tooltip. */
const INTERACTIVE_HIDE_DELAY = 200;

/** Spread into the popup events of an interactive tooltip (see `MkTooltip`'s `interactive`). */
export type InteractiveTooltipEvents = {
	pointerenter: () => void;
	pointerleave: () => void;
	requestClose: () => void;
};

export function useTooltip(
	elRef: Ref<HTMLElement | { $el: HTMLElement } | null | undefined>,
	onShow: (showing: Ref<boolean>, events: InteractiveTooltipEvents) => void,
	delay = 300,
	options: {
		/** false when the element already uses its long-press for a menu that covers this tooltip */
		longPress?: boolean;
		/** the tooltip has clickable content: it stays open while the pointer is over it */
		interactive?: boolean;
	} = {},
): void {
	const longPress = options.longPress ?? true;
	const interactive = options.interactive ?? false;

	let isHovering = false;

	let timeoutId: number;

	let hideTimer: number | null = null;

	let changeShowingState: (() => void) | null;

	let autoHidingTimer: number | null = null;

	let scrollOrResizeCleanup: (() => void) | null = null;

	let touchDismissCleanup: (() => void) | null = null;

	const open = () => {
		close();
		if (!isHovering) return;
		if (elRef.value == null) return;
		const el = elRef.value instanceof Element ? elRef.value : elRef.value.$el;
		if (!window.document.body.contains(el)) return; // openしようとしたときに既に元要素がDOMから消えている場合があるため

		const showing = ref(true);
		onShow(showing, popupEvents);
		changeShowingState = () => {
			showing.value = false;
		};

		const onScrollOrResize = () => {
			if (changeShowingState == null) return;
			isHovering = false;
			window.clearTimeout(timeoutId);
			if (autoHidingTimer != null) {
				window.clearInterval(autoHidingTimer);
				autoHidingTimer = null;
			}
			close();
		};

		window.addEventListener('scroll', onScrollOrResize, true);
		window.addEventListener('resize', onScrollOrResize, true);
		scrollOrResizeCleanup = () => {
			window.removeEventListener('scroll', onScrollOrResize, true);
			window.removeEventListener('resize', onScrollOrResize, true);
		};

		autoHidingTimer = window.setInterval(() => {
			if (elRef.value == null || !window.document.body.contains(elRef.value instanceof Element ? elRef.value : elRef.value.$el)) {
				if (!isHovering) return;
				isHovering = false;
				window.clearTimeout(timeoutId);
				close();
				if (autoHidingTimer != null) window.clearInterval(autoHidingTimer);
			}
		}, 1000);
	};

	const cancelHide = () => {
		if (hideTimer != null) {
			window.clearTimeout(hideTimer);
			hideTimer = null;
		}
	};

	const close = () => {
		cancelHide();
		if (touchDismissCleanup != null) {
			touchDismissCleanup();
			touchDismissCleanup = null;
		}
		if (scrollOrResizeCleanup != null) {
			scrollOrResizeCleanup();
			scrollOrResizeCleanup = null;
		}
		if (changeShowingState != null) {
			changeShowingState();
			changeShowingState = null;
		}
	};

	const hide = () => {
		if (!isHovering) return;
		isHovering = false;
		window.clearTimeout(timeoutId);
		if (autoHidingTimer != null) window.clearInterval(autoHidingTimer);
		close();
	};

	// An open interactive tooltip survives leaving the element briefly, so the pointer can move onto it.
	const scheduleHide = () => {
		cancelHide();
		hideTimer = window.setTimeout(hide, INTERACTIVE_HIDE_DELAY);
	};

	const popupEvents: InteractiveTooltipEvents = {
		pointerenter: cancelHide,
		pointerleave: () => {
			// opened by long-press: stays until a tap elsewhere
			if (touchDismissCleanup != null) return;
			scheduleHide();
		},
		requestClose: hide,
	};

	// Touch pointers also fire enter/leave around every tap; only a real hover may open the tooltip.
	const onPointerenter = (ev: PointerEvent) => {
		if (ev.pointerType === 'touch') return;
		cancelHide();
		if (isHovering) return;
		isHovering = true;
		timeoutId = window.setTimeout(open, delay);
	};

	const onPointerleave = (ev: PointerEvent) => {
		if (ev.pointerType === 'touch') return;
		if (interactive && changeShowingState != null && touchDismissCleanup == null) {
			scheduleHide();
			return;
		}
		hide();
	};

	// Long-press is the touch substitute of hovering: the tooltip stays until the next tap elsewhere.
	// Registered in the capture phase so that it wins over the element's own (link) menu.
	const onContextmenu = (ev: MouseEvent) => {
		if (!shouldShowHoverOnLongPress(ev)) return;
		ev.preventDefault();
		ev.stopImmediatePropagation();
		suppressClickAfterLongPress();
		window.clearTimeout(timeoutId);
		isHovering = true;
		open();
		if (changeShowingState != null) {
			touchDismissCleanup = closeOnNextOutsidePointerdown(hide, interactive ? (target) => target.closest(`[${INTERACTIVE_TOOLTIP_ATTR}]`) != null : undefined);
		}
	};

	const addListeners = (el: HTMLElement) => {
		el.addEventListener('pointerenter', onPointerenter, { passive: true });
		el.addEventListener('pointerleave', onPointerleave, { passive: true });
		el.addEventListener('click', close, { passive: true });
		if (longPress) {
			el.addEventListener('contextmenu', onContextmenu, { capture: true });
			el.setAttribute(LONG_PRESS_ATTR, '');
		}
	};

	const removeListeners = (el: HTMLElement) => {
		el.removeEventListener('pointerenter', onPointerenter);
		el.removeEventListener('pointerleave', onPointerleave);
		el.removeEventListener('click', close);
		if (longPress) {
			el.removeEventListener('contextmenu', onContextmenu, { capture: true });
			el.removeAttribute(LONG_PRESS_ATTR);
		}
	};

	let boundEl: HTMLElement | null = null;

	// 要素が差し替えられた場合 (動的コンポーネントの切り替え等) は旧要素のツールチップを閉じ、リスナーを付け替える
	watch(() => elRef.value == null ? null : elRef.value instanceof Element ? elRef.value : elRef.value.$el, (el) => {
		if (el === boundEl) return;
		if (boundEl != null) {
			removeListeners(boundEl);
			hide();
		}
		boundEl = el;
		if (boundEl != null) addListeners(boundEl);
	}, {
		immediate: true,
		flush: 'post',
	});

	onBeforeUnmount(() => {
		close();
		if (boundEl != null) {
			removeListeners(boundEl);
			boundEl = null;
		}
	});
}
