/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// TODO: useTooltip関数使うようにしたい
// ただディレクティブ内でonUnmountedなどのcomposition api使えるのか不明

import { defineAsyncComponent, ref } from 'vue';
import type { Directive } from 'vue';
import { LONG_PRESS_ATTR, closeOnNextOutsidePointerdown, shouldShowHoverOnLongPress, suppressClickAfterLongPress } from '@/utility/touch.js';
import { popup, alert } from '@/os.js';

type TooltipDirectiveState = {
	text: string | null | undefined;
	_close: null | (() => void);
	_scrollOrResizeCleanup: (() => void) | null;
	show: () => void;
	close: () => void;

	abortController: AbortController;
	showTimer: number | null;
	hideTimer: number | null;
};

const states = new WeakMap<HTMLElement, TooltipDirectiveState>();

// noLongPress: the element has its own long-press menu, which must keep priority over the tooltip
type TooltipDirectiveModifiers = 'left' | 'right' | 'top' | 'bottom' | 'mfm' | 'noDelay' | 'noLongPress';
type TooltipDirectiveArg = 'dialog';

export const tooltipDirective = {
	mounted(el, binding) {
		const delay = binding.modifiers.noDelay ? 0 : 100;

		const state = {
			text: binding.value,
			_close: null,
			abortController: new AbortController(),
			showTimer: null,
			hideTimer: null,
		} as TooltipDirectiveState;

		state.text = binding.value;
		state._close = null;
		state.showTimer = null;
		state.hideTimer = null;
		state._scrollOrResizeCleanup = null;

		state.close = () => {
			if (state._scrollOrResizeCleanup) {
				state._scrollOrResizeCleanup();
				state._scrollOrResizeCleanup = null;
			}
			if (state._close) {
				state._close();
				state._close = null;
			}
		};

		if (binding.arg === 'dialog') {
			el.addEventListener('click', (ev) => {
				const text = state.text ?? undefined;
				if (text == null) return;
				ev.preventDefault();
				ev.stopPropagation();
				alert({
					type: 'info',
					text,
				});
				return false;
			}, { signal: state.abortController.signal });
		}

		state.show = () => {
			if (!window.document.body.contains(el)) return;
			if (state._close) return;
			if (state.text == null) return;

			const showing = ref(true);

			const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkTooltip.vue')), {
				showing,
				text: state.text,
				asMfm: binding.modifiers.mfm,
				direction: binding.modifiers.left ? 'left' : binding.modifiers.right ? 'right' : binding.modifiers.top ? 'top' : binding.modifiers.bottom ? 'bottom' : 'top',
				anchorElement: el,
			}, {
				closed: () => dispose(),
				requestClose: () => state.close(),
			});

			state._close = () => {
				showing.value = false;
			};

			const onScrollOrResize = () => {
				state.close();
			};
			window.addEventListener('scroll', onScrollOrResize, true);
			window.addEventListener('resize', onScrollOrResize, true);
			state._scrollOrResizeCleanup = () => {
				window.removeEventListener('scroll', onScrollOrResize, true);
				window.removeEventListener('resize', onScrollOrResize, true);
			};
		};

		el.addEventListener('selectstart', (ev) => {
			ev.preventDefault();
		}, { signal: state.abortController.signal });

		// Touch pointers also fire enter/leave around every tap; only a real hover may open the tooltip.
		const onPointerenter = (ev: PointerEvent) => {
			if (ev.pointerType === 'touch') return;
			if (state.showTimer) window.clearTimeout(state.showTimer);
			if (state.hideTimer) window.clearTimeout(state.hideTimer);
			if (delay === 0) {
				state.show();
			} else {
				state.showTimer = window.setTimeout(state.show, delay);
			}
		};

		const onPointerleave = (ev: PointerEvent) => {
			if (ev.pointerType === 'touch') return;
			if (state.showTimer) window.clearTimeout(state.showTimer);
			if (state.hideTimer) window.clearTimeout(state.hideTimer);
			if (delay === 0) {
				state.close();
			} else {
				state.hideTimer = window.setTimeout(state.close, delay);
			}
		};

		el.addEventListener('pointerenter', onPointerenter, { passive: true, signal: state.abortController.signal });
		el.addEventListener('pointerleave', onPointerleave, { passive: true, signal: state.abortController.signal });

		// Long-press is the touch substitute of hovering: the tooltip stays until the next tap elsewhere.
		if (!binding.modifiers.noLongPress) el.addEventListener('contextmenu', (ev) => {
			if (state.text == null || !shouldShowHoverOnLongPress(ev)) return;
			ev.preventDefault();
			ev.stopImmediatePropagation();
			suppressClickAfterLongPress();
			if (state.showTimer) window.clearTimeout(state.showTimer);
			if (state.hideTimer) window.clearTimeout(state.hideTimer);
			state.close();
			state.show();
			const cleanup = closeOnNextOutsidePointerdown(() => state.close());
			const close = state.close;
			state.close = () => {
				cleanup();
				state.close = close;
				close();
			};
		}, { capture: true, signal: state.abortController.signal });
		if (!binding.modifiers.noLongPress) el.setAttribute(LONG_PRESS_ATTR, '');

		el.addEventListener('click', () => {
			if (state.showTimer) window.clearTimeout(state.showTimer);
			state.close();
		}, { passive: true, signal: state.abortController.signal });

		states.set(el, state);
	},

	updated(el, binding) {
		const state = states.get(el);
		if (!state) return;
		state.text = binding.value;
	},

	beforeUnmount(el) {
		const state = states.get(el);
		if (!state) return;

		if (state.showTimer) window.clearTimeout(state.showTimer);
		if (state.hideTimer) window.clearTimeout(state.hideTimer);

		state.close();
		state.abortController.abort();
		el.removeAttribute(LONG_PRESS_ATTR);

		states.delete(el);
	},
} as Directive<HTMLElement, string | null | undefined, TooltipDirectiveModifiers, TooltipDirectiveArg>;
