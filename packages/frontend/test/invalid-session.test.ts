/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { shouldSignOutOnInvalidSession } from '@/utility/invalid-session.js';

const authFailed = { code: 'AUTHENTICATION_FAILED' };
const base = { signedInToken: 'current', requestToken: 'current', usingEmbedRuntimeToken: false };

describe('shouldSignOutOnInvalidSession', () => {
	test('signs out when the current account\'s own token is rejected', () => {
		expect(shouldSignOutOnInvalidSession(authFailed, base)).toBe(true);
	});

	test('ignores other error codes, including permission and suspension errors', () => {
		expect(shouldSignOutOnInvalidSession({ code: 'YOUR_ACCOUNT_SUSPENDED' }, base)).toBe(false);
		expect(shouldSignOutOnInvalidSession({ code: 'CREDENTIAL_REQUIRED' }, base)).toBe(false);
		expect(shouldSignOutOnInvalidSession({ code: 'RATE_LIMIT_EXCEEDED' }, base)).toBe(false);
		expect(shouldSignOutOnInvalidSession(null, base)).toBe(false);
		expect(shouldSignOutOnInvalidSession(undefined, base)).toBe(false);
	});

	test('does nothing when nobody is signed in', () => {
		expect(shouldSignOutOnInvalidSession(authFailed, { ...base, signedInToken: null })).toBe(false);
	});

	test('a failing probe with another account\'s token must not sign the current account out', () => {
		expect(shouldSignOutOnInvalidSession(authFailed, { ...base, requestToken: 'another-account' })).toBe(false);
		expect(shouldSignOutOnInvalidSession(authFailed, { ...base, requestToken: null })).toBe(false);
		expect(shouldSignOutOnInvalidSession(authFailed, { ...base, requestToken: undefined })).toBe(false);
	});

	test('the embedded console runtime token is not a login session', () => {
		expect(shouldSignOutOnInvalidSession(authFailed, { ...base, usingEmbedRuntimeToken: true })).toBe(false);
	});
});
