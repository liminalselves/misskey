/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { lang } from '@@/js/config.js';
import { instance } from '@/instance.js';

export async function initializeSw() {
	if (!('serviceWorker' in navigator)) return;

	try {
		await navigator.serviceWorker.register('/sw.js', { scope: '/', type: 'classic' });
		const registration = await navigator.serviceWorker.ready;
		registration.active?.postMessage({
			msg: 'initialize',
			lang,
			// 离线页品牌图：实例图标（控制面板→品牌），SW 取回缓存后离线页显示
			logoUrl: instance.iconUrl ?? null,
		});
	} catch (err) {
		// Private browsing and some WebViews expose the API but deny registration.
		console.warn('Service worker unavailable', err);
	}
}
