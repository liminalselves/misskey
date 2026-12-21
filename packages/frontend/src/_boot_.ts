/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import '@@/js/legacy-browser-polyfills.js';
import '@/polyfills/crypto-randomuuid.js';

// https://vitejs.dev/config/build-options.html#build-modulepreload
import 'vite/modulepreload-polyfill';

import '@/style.scss';
import { mainBoot } from '@/boot/main-boot.js';
import { subBoot } from '@/boot/sub-boot.js';

const subBootPaths = ['/share', '/auth', '/miauth', '/oauth', '/signup-complete', '/verify-email', '/install-extensions'];

// Avoid top-level await in the shared module graph (WebKit bug 242740).
async function boot() {
	if (import.meta.env.DEV) {
		await import('@tabler/icons-webfont/dist/tabler-icons.scss');
	} else {
		await import('icons-subsetter/built/tabler-icons-frontend.css');
	}

	if (subBootPaths.some(i => window.location.pathname === i || window.location.pathname.startsWith(i + '/'))) {
		await subBoot();
	} else {
		await mainBoot();
	}
}

void boot();
