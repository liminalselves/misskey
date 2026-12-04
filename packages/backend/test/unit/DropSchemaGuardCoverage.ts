/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';

// Every source that enables `dropSchema: <truthy>` must call assertSafeTestDatabase itself,
// otherwise a test run that resolves to the dev database wipes it (2026-11-29, 2026-12-02..04).
const roots = ['src', 'test'];
const dropSchemaEnabled = /dropSchema\s*:\s*(?!false\b)/;

function listFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : listFiles(path);
		return /\.(ts|js)$/.test(name) ? [path] : [];
	});
}

describe('dropSchema guard coverage', () => {
	test('every file enabling dropSchema calls assertSafeTestDatabase', () => {
		const offenders = roots
			.flatMap(listFiles)
			.filter(file => !file.endsWith('DropSchemaGuardCoverage.ts'))
			.filter((file) => {
				const text = readFileSync(file, 'utf-8');
				return dropSchemaEnabled.test(text) && !text.includes('assertSafeTestDatabase(');
			})
			.map(file => relative('.', file));

		expect(offenders).toEqual([]);
	});
});
