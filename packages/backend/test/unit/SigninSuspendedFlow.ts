/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import 'reflect-metadata';
import { describe, expect, test, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { SigninApiService } from '@/server/api/SigninApiService.js';

const SUSPENDED_ERROR_ID = 'e03a5f46-d309-4865-9b69-56282d94e1eb';
const WRONG_PASSWORD_ERROR_ID = '932c904e-9460-45b7-9ce6-7ed33be7eb2c';

function createHarness(user: Record<string, unknown>) {
	const password = bcrypt.hashSync('correct-password', 4);
	const signin = vi.fn(() => ({ finished: true }));
	const issueToken = vi.fn(async () => 'T'.repeat(48));
	const reply = { code: vi.fn(), header: vi.fn() };
	const service = new SigninApiService(
		{ enableIpRateLimit: false, url: 'http://localhost' } as never,
		{} as never,
		{ findOneBy: vi.fn(async () => user) } as never,
		{ findOneByOrFail: vi.fn(async () => ({ password, twoFactorEnabled: false })) } as never,
		{ countBy: vi.fn(async () => 0) } as never,
		{ insert: vi.fn(async () => undefined) } as never,
		{ getLogger: () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() }) } as never,
		{ gen: () => 'id' } as never,
		{ limit: vi.fn(async () => null) } as never,
		{ signin } as never,
		{} as never,
		{} as never,
		{} as never,
		{ issueToken } as never,
		{ get: vi.fn(async () => null), set: vi.fn(async () => 'OK'), del: vi.fn(async () => 1) } as never,
	);
	const run = (pw: string) => service.signin({ body: { username: 'u', password: pw }, ip: '0.0.0.0', headers: {} } as never, reply as never) as Promise<{ error?: { id: string; info?: Record<string, unknown> }; }>;
	return { run, signin, issueToken, reply };
}

const suspendedUser = {
	id: 'u1',
	isSuspended: true,
	suspendedUntil: new Date(Date.now() + 3600_000),
	suspensionReason: 'spam',
};

describe('SigninApiService suspended accounts', () => {
	test('a wrong password reveals nothing about the suspension', async () => {
		const h = createHarness(suspendedUser);
		const res = await h.run('wrong-password');
		expect(res.error?.id).toBe(WRONG_PASSWORD_ERROR_ID);
		expect(res.error?.info).toBeUndefined();
		expect(h.issueToken).not.toHaveBeenCalled();
		expect(h.signin).not.toHaveBeenCalled();
	});

	test('a correct password returns the suspension details and an export token, never a session', async () => {
		const h = createHarness(suspendedUser);
		const res = await h.run('correct-password');
		expect(res.error?.id).toBe(SUSPENDED_ERROR_ID);
		expect(res.error?.info).toMatchObject({ reason: 'spam', exportToken: 'T'.repeat(48) });
		expect(h.issueToken).toHaveBeenCalledWith('u1');
		expect(h.signin).not.toHaveBeenCalled();
	});

	test('an expired suspension signs in normally', async () => {
		const h = createHarness({ ...suspendedUser, suspendedUntil: new Date(Date.now() - 1000) });
		const res = await h.run('correct-password');
		expect(res.error).toBeUndefined();
		expect(h.signin).toHaveBeenCalledTimes(1);
		expect(h.issueToken).not.toHaveBeenCalled();
	});
});
