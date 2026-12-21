/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// FirefoxのプライベートモードなどではindexedDBが使用不可能なので、
// indexedDBが使えない環境ではlocalStorageを使う
import {
	get as iget,
	set as iset,
	del as idel,
	clear as iclear,
} from 'idb-keyval';
import { miLocalStorage } from '@/local-storage.js';

const PREFIX = 'idbfallback::';

async function checkIndexedDb(): Promise<boolean> {
	try {
		// Accessing the property itself can throw in a restricted WebView.
		if (typeof window.indexedDB?.open !== 'function') return false;
		await iset('idb-test', 'test');
		return true;
	} catch (err) {
		console.warn('IndexedDB is unavailable. Using localStorage.', err);
		return false;
	}
}

// Share the same probe across concurrent reads and writes without blocking module evaluation.
const idbAvailable = checkIndexedDb();

export async function get(key: string) {
	if (await idbAvailable) return iget(key);
	return miLocalStorage.getItemAsJson(`${PREFIX}${key}`);
}

export async function set(key: string, val: any) {
	if (await idbAvailable) return iset(key, val);
	return miLocalStorage.setItemAsJson(`${PREFIX}${key}`, val);
}

export async function del(key: string) {
	if (await idbAvailable) return idel(key);
	return miLocalStorage.removeItem(`${PREFIX}${key}`);
}

export async function clear() {
	if (await idbAvailable) return iclear();
}
