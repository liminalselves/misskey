/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { WorkerMultiDispatch } from './worker-multi-dispatch.js';

let fallback: HTMLCanvasElement | null | undefined;

// Only allocate a GL context when a full placeholder is actually requested.
export function getBlurhashCanvas(): HTMLCanvasElement | null {
	if (fallback !== undefined) return fallback;
	const canvas = window.document.createElement('canvas');
	canvas.width = canvas.height = 64;
	try {
		fallback = canvas.getContext('webgl2') ? canvas : null;
	} catch {
		fallback = null;
	}
	return fallback;
}

/** Probe off-thread rendering once. Blocked workers must not stall image placeholders. */
export async function createBlurhashRenderer(
	createProbe: () => Worker,
	createWorker: () => Worker,
	disableWorkers: boolean,
): Promise<WorkerMultiDispatch | null> {
	if (disableWorkers || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;

	let probe: Worker | undefined;
	let timer: number | undefined;
	try {
		probe = createProbe();
		const supported = await new Promise<boolean>(resolve => {
			timer = window.setTimeout(() => resolve(false), 3000);
			probe!.addEventListener('message', event => resolve(event.data?.result === true));
			probe!.addEventListener('error', event => {
				event.preventDefault();
				resolve(false);
			});
		});
		if (supported) {
			const cores = navigator.hardwareConcurrency || 2;
			const pool = new WorkerMultiDispatch(createWorker, Math.max(1, Math.min(cores - 1, 4)));
			for (const worker of pool.getWorkers()) {
				worker.addEventListener('error', event => {
					event.preventDefault();
					pool.terminate();
				});
			}
			return pool;
		}
	} catch {
		// WebViews can expose Worker but reject construction.
	} finally {
		window.clearTimeout(timer);
		probe?.terminate();
	}
	return null;
}
