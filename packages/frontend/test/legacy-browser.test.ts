/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { createBlurhashRenderer, getBlurhashCanvas } from '@@/js/blurhash-renderer.js';
import { initializeSw } from '@/utility/initialize-sw.js';

vi.mock('@/instance.js', () => ({ instance: {} }));

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

class Probe extends EventTarget {
	terminate = vi.fn();
}

function prepareProbe() {
	vi.stubGlobal('Worker', Probe);
	vi.stubGlobal('OffscreenCanvas', class {});
	return new Probe() as unknown as Worker;
}

describe('optional browser features', () => {
	test('falls back on worker construction errors and unavailable WebGL2', async () => {
		prepareProbe();
		const blocked = () => { throw new DOMException('blocked', 'SecurityError'); };
		expect(await createBlurhashRenderer(blocked, blocked, false)).toBeNull();
		const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
		expect(getBlurhashCanvas()).toBeNull();
		expect(getBlurhashCanvas()).toBeNull();
		expect(context).toHaveBeenCalledTimes(1);
	});

	test('terminates an unresponsive probe and resolves the fallback', async () => {
		vi.useFakeTimers();
		const probe = prepareProbe();
		const result = createBlurhashRenderer(() => probe, vi.fn(), false);
		await vi.advanceTimersByTimeAsync(3000);
		expect(await result).toBeNull();
		expect(probe.terminate).toHaveBeenCalledOnce();
	});

	test('keeps one worker on a single core and stops the pool on script load failure', async () => {
		const probe = prepareProbe();
		vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(1);
		const worker = new Probe() as unknown as Worker;
		const result = createBlurhashRenderer(() => probe, () => worker, false);
		probe.dispatchEvent(new MessageEvent('message', { data: { result: true } }));
		const pool = await result;
		expect(pool?.getWorkers()).toHaveLength(1);
		expect(probe.terminate).toHaveBeenCalledOnce();
		worker.dispatchEvent(new Event('error', { cancelable: true }));
		expect(pool?.isTerminated()).toBe(true);
		expect(worker.terminate).toHaveBeenCalledOnce();
	});

	test('handles denied service worker registration', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const register = vi.fn().mockRejectedValue(new DOMException('blocked', 'SecurityError'));
		vi.stubGlobal('navigator', { serviceWorker: { register } });
		await expect(initializeSw()).resolves.toBeUndefined();
		expect(register).toHaveBeenCalledOnce();
	});
});
