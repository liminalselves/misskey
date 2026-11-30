/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import 'reflect-metadata';
import { describe, expect, test } from 'vitest';
import { assertSafeTestDatabase, createPostgresDataSource } from '@/postgres.js';
import type { Config } from '@/config.js';

const cfg = (db: string) => ({ db: { db } }) as Pick<Config, 'db'>;

describe('assertSafeTestDatabase', () => {
	test('refuses a non-test database name in test mode (the mode drops the whole schema)', () => {
		expect(() => assertSafeTestDatabase(cfg('misskey'), 'test')).toThrow(/Refusing/);
		expect(() => assertSafeTestDatabase(cfg(''), 'test')).toThrow(/Refusing/);
	});

	test('allows databases whose name contains test, case-insensitively', () => {
		expect(() => assertSafeTestDatabase(cfg('test-misskey'), 'test')).not.toThrow();
		expect(() => assertSafeTestDatabase(cfg('Misskey_TEST'), 'test')).not.toThrow();
	});

	test('does not restrict other environments (they never drop the schema)', () => {
		expect(() => assertSafeTestDatabase(cfg('misskey'), 'development')).not.toThrow();
		expect(() => assertSafeTestDatabase(cfg('misskey'), 'production')).not.toThrow();
	});

	test('createPostgresDataSource fails fast before any connection is attempted', () => {
		const previous = process.env.NODE_ENV;
		process.env.NODE_ENV = 'test';
		try {
			expect(() => createPostgresDataSource({ db: { db: 'misskey', host: 'x', port: 1, user: 'u', pass: 'p' } } as unknown as Config)).toThrow(/Refusing/);
		} finally {
			process.env.NODE_ENV = previous;
		}
	});
});
