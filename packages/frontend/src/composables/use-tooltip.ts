/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref, watch, onBeforeUnmount } from 'vue';
import type { Ref } from 'vue';

export function useTooltip(
	elRef: Ref<HTMLElement | { $el: HTMLElement } | null | undefined>,
	onShow: (showing: Ref<boolean>) => void,
	delay = 300,
): void {
	let isHovering = false;

	// iOS(Androidも？)では、要素をタップした直後に(おせっかいで)mouseoverイベントを発火させたりするため、それを無視するためのフラグ
	// 無視しないと、画面に触れてないのにツールチップが出たりし、ユーザビリティが損なわれる
	// TODO: 一度でもタップすると二度とマウスでツールチップ出せなくなるのをどうにかする 定期的にfalseに戻すとか...？
	let shouldIgnoreMouseover = false;

	let timeoutId: number;

	let changeShowingState: (() => void) | null;

	let autoHidingTimer: number | null = null;

	let scrollOrResizeCleanup: (() => void) | null = null;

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
		if (scrollOrResizeCleanup != null) {
			scrollOrResizeCleanup();
			scrollOrResizeCleanup = null;
		}
		if (changeShowingState != null) {
			changeShowingState();
			changeShowingState = null;
		}
	};

	const onMouseover = () => {
		if (isHovering) return;
		if (shouldIgnoreMouseover) return;
		isHovering = true;
		timeoutId = window.setTimeout(open, delay);
	};

	const onMouseleave = () => {
		if (!isHovering) return;
		isHovering = false;
		window.clearTimeout(timeoutId);
		if (autoHidingTimer != null) window.clearInterval(autoHidingTimer);
		close();
	};

	const onTouchstart = () => {
		shouldIgnoreMouseover = true;
		if (isHovering) return;
		isHovering = true;
		timeoutId = window.setTimeout(open, delay);
	};

	const onTouchend = () => {
		if (!isHovering) return;
		isHovering = false;
		window.clearTimeout(timeoutId);
		if (autoHidingTimer != null) window.clearInterval(autoHidingTimer);
		close();
	};

	const addListeners = (el: HTMLElement) => {
		el.addEventListener('mouseover', onMouseover, { passive: true });
		el.addEventListener('mouseleave', onMouseleave, { passive: true });
		el.addEventListener('touchstart', onTouchstart, { passive: true });
		el.addEventListener('touchend', onTouchend, { passive: true });
		el.addEventListener('touchcancel', onTouchend, { passive: true });
		el.addEventListener('pointercancel', onTouchend, { passive: true });
		el.addEventListener('click', close, { passive: true });
		el.addEventListener('contextmenu', onTouchend, { passive: true });
	};

	const removeListeners = (el: HTMLElement) => {
		el.removeEventListener('mouseover', onMouseover);
		el.removeEventListener('mouseleave', onMouseleave);
		el.removeEventListener('touchstart', onTouchstart);
		el.removeEventListener('touchend', onTouchend);
		el.removeEventListener('touchcancel', onTouchend);
		el.removeEventListener('pointercancel', onTouchend);
		el.removeEventListener('click', close);
		el.removeEventListener('contextmenu', onTouchend);
	};

	let boundEl: HTMLElement | null = null;

	// 要素が差し替えられた場合 (動的コンポーネントの切り替え等) は旧要素のツールチップを閉じ、リスナーを付け替える
	watch(() => elRef.value == null ? null : elRef.value instanceof Element ? elRef.value : elRef.value.$el, (el) => {
		if (el === boundEl) return;
		if (boundEl != null) {
			removeListeners(boundEl);
			onMouseleave();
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
