/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineAsyncComponent, ref } from 'vue';
import * as Misskey from 'misskey-js';
import type { Directive } from 'vue';
import { popup } from '@/os.js';
import { LONG_PRESS_ATTR, closeOnNextOutsidePointerdown, shouldShowHoverOnLongPress, suppressClickAfterLongPress } from '@/utility/touch.js';

export class UserPreview {
	private el: HTMLElement;
	private user: string | Misskey.entities.UserDetailed;
	private showTimer: number | null = null;
	private hideTimer: number | null = null;
	private checkTimer: number | null = null;
	private touchDismissCleanup: (() => void) | null = null;
	private promise: null | { cancel: () => void; isInPopup: (target: Element) => boolean } = null;

	constructor(el: HTMLElement, user: string | Misskey.entities.UserDetailed) {
		this.el = el;
		this.user = user;

		this.show = this.show.bind(this);
		this.close = this.close.bind(this);
		this.onPointerenter = this.onPointerenter.bind(this);
		this.onPointerleave = this.onPointerleave.bind(this);
		this.onContextmenu = this.onContextmenu.bind(this);
		this.onClick = this.onClick.bind(this);
		this.attach = this.attach.bind(this);
		this.detach = this.detach.bind(this);

		this.attach();
	}

	private show() {
		if (!window.document.body.contains(this.el)) return;
		if (this.promise) return;

		const showing = ref(true);
		let popupEl: Element | null = null;

		const { dispose } = popup(defineAsyncComponent(() => import('@/components/MkUserPopup.vue')), {
			showing,
			q: this.user,
			source: this.el,
		}, {
			mouseover: () => {
				if (this.hideTimer) window.clearTimeout(this.hideTimer);
			},
			mouseleave: () => {
				if (this.touchDismissCleanup != null) return;
				if (this.showTimer) window.clearTimeout(this.showTimer);
				this.hideTimer = window.setTimeout(this.close, 500);
			},
			mounted: (root: Element) => {
				popupEl = root;
			},
			closed: () => dispose(),
		});

		this.promise = {
			cancel: () => {
				showing.value = false;
			},
			isInPopup: (target) => popupEl != null && popupEl.contains(target),
		};

		this.checkTimer = window.setInterval(() => {
			if (!window.document.body.contains(this.el)) {
				if (this.showTimer) window.clearTimeout(this.showTimer);
				if (this.hideTimer) window.clearTimeout(this.hideTimer);
				this.close();
			}
		}, 1000);
	}

	private close() {
		if (this.touchDismissCleanup != null) {
			this.touchDismissCleanup();
			this.touchDismissCleanup = null;
		}
		if (this.promise) {
			if (this.checkTimer) window.clearInterval(this.checkTimer);
			this.promise.cancel();
			this.promise = null;
		}
	}

	// Touch pointers also fire enter/leave around every tap; only a real hover may open the card.
	private onPointerenter(ev: PointerEvent) {
		if (ev.pointerType === 'touch') return;
		if (this.showTimer) window.clearTimeout(this.showTimer);
		if (this.hideTimer) window.clearTimeout(this.hideTimer);
		this.showTimer = window.setTimeout(this.show, 500);
	}

	private onPointerleave(ev: PointerEvent) {
		if (ev.pointerType === 'touch') return;
		if (this.showTimer) window.clearTimeout(this.showTimer);
		if (this.hideTimer) window.clearTimeout(this.hideTimer);
		this.hideTimer = window.setTimeout(this.close, 500);
	}

	// Long-press is the touch substitute of hovering: the card stays (and can be used) until a tap outside it.
	private onContextmenu(ev: MouseEvent) {
		if (!shouldShowHoverOnLongPress(ev)) return;
		ev.preventDefault();
		ev.stopImmediatePropagation();
		suppressClickAfterLongPress();
		if (this.showTimer) window.clearTimeout(this.showTimer);
		if (this.hideTimer) window.clearTimeout(this.hideTimer);
		this.close();
		this.show();
		this.touchDismissCleanup = closeOnNextOutsidePointerdown(
			() => {
				this.touchDismissCleanup = null;
				this.close();
			},
			(target) => this.promise?.isInPopup(target) ?? false,
		);
	}

	private onClick() {
		if (this.showTimer) window.clearTimeout(this.showTimer);
		this.close();
	}

	public setUser(user: string | Misskey.entities.UserDetailed) {
		if (this.user === user) return;
		this.user = user;
		// 表示中のポップアップは古いユーザーのものなので閉じる
		this.close();
	}

	public dispose() {
		if (this.showTimer) window.clearTimeout(this.showTimer);
		if (this.hideTimer) window.clearTimeout(this.hideTimer);
		if (this.checkTimer) window.clearInterval(this.checkTimer);
		this.showTimer = null;
		this.hideTimer = null;
		this.checkTimer = null;
		this.close();
		this.detach();
	}

	public attach() {
		this.el.addEventListener('pointerenter', this.onPointerenter);
		this.el.addEventListener('pointerleave', this.onPointerleave);
		// capture: wins over the link menu of the MkA this directive is usually attached to
		this.el.addEventListener('contextmenu', this.onContextmenu, { capture: true });
		this.el.addEventListener('click', this.onClick);
		this.el.setAttribute(LONG_PRESS_ATTR, '');
	}

	public detach() {
		this.el.removeEventListener('pointerenter', this.onPointerenter);
		this.el.removeEventListener('pointerleave', this.onPointerleave);
		this.el.removeEventListener('contextmenu', this.onContextmenu, { capture: true });
		this.el.removeEventListener('click', this.onClick);
		this.el.removeAttribute(LONG_PRESS_ATTR);
	}
}

const states = new WeakMap<HTMLElement, UserPreview>();

export const userPreviewDirective = {
	mounted(el, binding) {
		if (binding.value == null) return;

		// メモリ的にはWeakMapを使わずに要素にプロパティを生やしたほうが省メモリかもしれないので検討中
		const preview = new UserPreview(el, binding.value);
		states.set(el, preview);
	},

	updated(el, binding) {
		if (binding.value === binding.oldValue) return;

		const preview = states.get(el);

		if (binding.value == null) {
			if (preview) {
				preview.dispose();
				states.delete(el);
			}
			return;
		}

		if (preview) {
			preview.setUser(binding.value);
		} else {
			states.set(el, new UserPreview(el, binding.value));
		}
	},

	unmounted(el) {
		const preview = states.get(el);
		if (preview) {
			preview.dispose();
			states.delete(el);
		}
	},
} as Directive<HTMLElement, string | Misskey.entities.UserDetailed | null | undefined>;
