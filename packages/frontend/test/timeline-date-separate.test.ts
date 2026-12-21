/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import { getTimelineDateSeparators } from '@/utility/timeline-date-separate.js';

test('timeline date separators are indexed by the first item on each local day', () => {
	const items = [
		new Date(2026, 0, 1, 12),
		new Date(2026, 0, 1, 0),
		new Date(2025, 11, 31, 23, 59),
		new Date(2025, 11, 31, 8),
		new Date(2025, 11, 28, 12),
	].map(date => ({ createdAt: date.toISOString() }));

	expect(getTimelineDateSeparators(items)).toEqual([
		undefined,
		undefined,
		{ prevText: '1/1', nextText: '12/31' },
		undefined,
		{ prevText: '12/31', nextText: '12/28' },
	]);
	expect(getTimelineDateSeparators([])).toEqual([]);
});
