/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	matchesModelSearch,
	sortModels,
} from '@/utility/agent-model-sort.js';
import type { SortableModel, SuccessRates } from '@/utility/agent-model-sort.js';

const m = (id: string, extra: Partial<SortableModel> = {}): SortableModel => ({ id, costPerCall: 0, ...extra });
const ids = (list: SortableModel[]) => list.map(x => x.id);

describe('sortModels', () => {
	test('default keeps the original order and returns the same array', () => {
		const list = [m('b'), m('a')];
		expect(sortModels(list, 'default', {})).toBe(list);
	});

	test('does not mutate its input', () => {
		const list = [m('a', { costPerCall: 3 }), m('b', { costPerCall: 1 })];
		sortModels(list, 'priceAsc', {});
		expect(ids(list)).toEqual(['a', 'b']);
	});

	test('price: per-call models first, usage-billed after them, each group ordered on its own scale', () => {
		const list = [
			m('usage-expensive', { billingMode: 'usage', costPerCall: 0, pricePerMillionOutputTokens: 80 }),
			m('call-5', { costPerCall: 5 }),
			m('usage-cheap', { billingMode: 'usage', costPerCall: 0, pricePerMillionOutputTokens: 8 }),
			m('free', { costPerCall: 0 }),
		];
		expect(ids(sortModels(list, 'priceAsc', {}))).toEqual(['free', 'call-5', 'usage-cheap', 'usage-expensive']);
		// 降序整体翻转：按量在前（单价高→低），再是按次（点数高→低）
		expect(ids(sortModels(list, 'priceDesc', {}))).toEqual(['usage-expensive', 'usage-cheap', 'call-5', 'free']);
	});

	test('success rate: higher first, ties broken by sample size, models without data always last', () => {
		const rates: SuccessRates = {
			a: { success: 9, total: 10 },
			b: { success: 90, total: 100 },
			c: { success: 5, total: 10 },
			d: { success: 0, total: 0 },
		};
		const list = [m('none'), m('c'), m('a'), m('d'), m('b')];
		expect(ids(sortModels(list, 'successDesc', rates))).toEqual(['b', 'a', 'c', 'none', 'd']);
	});

	test('context and output sort descending and tolerate missing numbers', () => {
		const list = [m('s', { maxContextTokens: 8000, maxOutputTokensPerCall: 4096 }), m('l', { maxContextTokens: 1_000_000, maxOutputTokensPerCall: 512 }), m('x')];
		expect(ids(sortModels(list, 'contextDesc', {}))).toEqual(['l', 's', 'x']);
		expect(ids(sortModels(list, 'outputDesc', {}))).toEqual(['s', 'l', 'x']);
	});

	test('the sort is stable for equal keys', () => {
		const list = [m('a'), m('b'), m('c')];
		expect(ids(sortModels(list, 'priceAsc', {}))).toEqual(['a', 'b', 'c']);
	});

	test('hotDesc sorts by site usage descending; missing/zero keep original order at the end', () => {
		const list = [m('missing'), m('tie1'), m('low'), m('high'), m('zero'), m('tie2')];
		const siteUsage = {
			low: 5,
			high: 1200,
			zero: 0,
			tie1: 42,
			tie2: 42,
		};
		expect(ids(sortModels(list, 'hotDesc', {}, siteUsage))).toEqual([
			'high',
			'tie1',
			'tie2',
			'low',
			'missing',
			'zero',
		]);
	});

	test('hotDesc without usage data keeps the original order', () => {
		const list = [m('b'), m('a'), m('c')];
		expect(ids(sortModels(list, 'hotDesc', {}))).toEqual(['b', 'a', 'c']);
	});
});

describe('matchesModelSearch', () => {
	const model = { name: 'DeepSeek-V4-Flash（官方）', description: '按量计费，适合日常对话', group: '官方' };

	test('empty or blank query matches everything', () => {
		expect(matchesModelSearch(model, '')).toBe(true);
		expect(matchesModelSearch(model, '   ')).toBe(true);
	});

	test('is case-insensitive and searches name, description and group', () => {
		expect(matchesModelSearch(model, 'deepseek')).toBe(true);
		expect(matchesModelSearch(model, '日常')).toBe(true);
		expect(matchesModelSearch({ name: 'x', group: '备用线路' }, '备用')).toBe(true);
	});

	test('every whitespace-separated token must match', () => {
		expect(matchesModelSearch(model, 'deepseek 日常')).toBe(true);
		expect(matchesModelSearch(model, 'deepseek 绘图')).toBe(false);
	});

	test('missing description and group do not match the literal text "null"', () => {
		expect(matchesModelSearch({ name: 'x', description: null, group: null }, 'null')).toBe(false);
	});
});
