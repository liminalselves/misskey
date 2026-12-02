/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as http from 'node:http';
import type * as net from 'node:net';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { Config } from '@/config.js';
import { createBlockingLookup, HttpRequestService, isBlockedOutboundAddress } from '@/core/HttpRequestService.js';

const savedNodeEnv = process.env.NODE_ENV;
const config = { allowedPrivateNetworks: ['10.1.0.0/16'] } as Pick<Config, 'allowedPrivateNetworks'>;

function fakeLookup(result: string | { address: string; family: number }[]): net.LookupFunction {
	return ((_hostname: string, _options: unknown, callback: (...args: unknown[]) => void) => {
		callback(null, result, 4);
	}) as unknown as net.LookupFunction;
}

function runLookup(lookup: net.LookupFunction, options: Record<string, unknown> = {}) {
	return new Promise<{ err: Error | null; address: unknown }>(resolve => {
		lookup('example.test', options as never, ((err: Error | null, address: unknown) => resolve({ err, address })) as never);
	});
}

describe('outbound address guard', () => {
	beforeEach(() => {
		process.env.NODE_ENV = 'production';
	});

	afterEach(() => {
		process.env.NODE_ENV = savedNodeEnv;
	});

	test('blocks private, loopback and link-local addresses in production', () => {
		for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.100.100.200', '::1', 'fe80::1', '::ffff:127.0.0.1']) {
			expect(isBlockedOutboundAddress(config, ip), ip).toBe(true);
		}
	});

	test('allows public addresses, allowedPrivateNetworks and hostnames', () => {
		expect(isBlockedOutboundAddress(config, '93.184.216.34')).toBe(false);
		expect(isBlockedOutboundAddress(config, '2606:4700::1111')).toBe(false);
		expect(isBlockedOutboundAddress(config, '10.1.2.3')).toBe(false);
		expect(isBlockedOutboundAddress(config, 'example.com')).toBe(false);
	});

	test('does nothing outside production', () => {
		process.env.NODE_ENV = 'development';
		expect(isBlockedOutboundAddress(config, '127.0.0.1')).toBe(false);
	});

	test('lookup rejects a hostname resolving to a private address', async () => {
		const { err } = await runLookup(createBlockingLookup(config, fakeLookup('169.254.169.254')));
		expect(err?.message).toMatch(/Blocked address/);
	});

	test('lookup with all: true keeps only public addresses', async () => {
		const lookup = createBlockingLookup(config, fakeLookup([
			{ address: '10.0.0.1', family: 4 },
			{ address: '93.184.216.34', family: 4 },
		]));
		const { err, address } = await runLookup(lookup, { all: true });
		expect(err).toBeNull();
		expect(address).toEqual([{ address: '93.184.216.34', family: 4 }]);
	});

	test('lookup with all: true fails when every address is private', async () => {
		const lookup = createBlockingLookup(config, fakeLookup([{ address: '192.168.0.1', family: 4 }]));
		const { err } = await runLookup(lookup, { all: true });
		expect(err?.message).toMatch(/Blocked address/);
	});

	test('agent refuses an IP-literal private target before connecting', async () => {
		const service = new HttpRequestService({ allowedPrivateNetworks: [], proxyBypassHosts: [] } as unknown as Config);
		const agent = service.getAgentByUrl(new URL('http://10.0.0.1/'), true);

		const err = await new Promise<Error>((resolve, reject) => {
			const req = http.get('http://10.0.0.1/', { agent, timeout: 3000 }, () => reject(new Error('unexpected response')));
			req.on('error', resolve);
			req.on('timeout', () => {
				req.destroy();
				reject(new Error('connection was attempted'));
			});
		});
		expect(err.message).toMatch(/Blocked address: 10\.0\.0\.1/);
	});
});
