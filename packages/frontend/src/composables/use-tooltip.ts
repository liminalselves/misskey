/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, watch, onBeforeUnmount } from 'vue';
import type { Ref } from 'vue';
import { LONG_PRESS_ATTR, closeOnNextOutsidePointerdown, shouldShowHoverOnLongPress, suppressClickAfterLongPress } from '@/utility/touch.js';

export function useTooltip(
	elRef: Ref<HTMLElement | { $el: HTMLElement } | null | undefined>,
	onShow: (showing: Ref<boolean>) => void,
	delay = 300,
	options: {
		/** false when the element already uses its long-press for a menu that covers this tooltip */
		longPress?: boolean;
	} = {},
): void {
	const longPress = options.longPress ?? true;

	let isHovering = false;

	let timeoutId: number;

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
		onShow(showing);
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

	const close = () => {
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

	// Touch pointers also fire enter/leave around every tap; only a real hover may open the tooltip.
	const onPointerenter = (ev: PointerEvent) => {
		if (ev.pointerType === 'touch') return;
		if (isHovering) return;
		isHovering = true;
		timeoutId = window.setTimeout(open, delay);
	};

	const onPointerleave = (ev: PointerEvent) => {
		if (ev.pointerType === 'touch') return;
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
		if (changeShowingState != null) touchDismissCleanup = closeOnNextOutsidePointerdown(hide);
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
