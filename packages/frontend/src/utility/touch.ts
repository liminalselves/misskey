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
