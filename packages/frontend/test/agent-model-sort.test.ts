/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import {
	filterModels,
	formatUsageCountCompact,
	matchesModelFilter,
	matchesModelSearch,
	sortModels,
} from '@/utility/agent-model-sort.js';
import type { FilterableModel, SortableModel, SuccessRates } from '@/utility/agent-model-sort.js';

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

	test('siteUsageDesc and siteUsageAsc sort by site usage and treat missing/zero stably', () => {
		const list = [m('missing'), m('tie1'), m('low'), m('high'), m('zero'), m('tie2')];
		const siteUsage = {
			low: 5,
			high: 1200,
			zero: 0,
			tie1: 42,
			tie2: 42,
		};
		expect(ids(sortModels(list, 'siteUsageDesc', {}, { siteUsage }))).toEqual([
			'high',
			'tie1',
			'tie2',
			'low',
			'missing',
			'zero',
		]);
		expect(ids(sortModels(list, 'siteUsageAsc', {}, { siteUsage }))).toEqual([
			'missing',
			'zero',
			'low',
			'tie1',
			'tie2',
			'high',
		]);
	});

	test('myUsageDesc sorts by personal usage descending, tolerating missing usage map and ties', () => {
		const list = [m('unused'), m('t1'), m('used-10'), m('t2'), m('used-50')];
		const myUsage = {
			'used-10': 10,
			'used-50': 50,
			t1: 3,
			t2: 3,
		};
		expect(ids(sortModels(list, 'myUsageDesc', {}, { myUsage }))).toEqual([
			'used-50',
			'used-10',
			't1',
			't2',
			'unused',
		]);
		expect(ids(sortModels(list, 'myUsageDesc'))).toEqual([
			'unused',
			't1',
			'used-10',
			't2',
			'used-50',
		]);
	});

	test('usage sorting works for minimal vision/image models without context/output fields', () => {
		const visionOrImage = [
			{ id: 'img-a', costPerCall: 10 },
			{ id: 'img-b', costPerCall: 5 },
		];
		expect(visionOrImage.map(x => x.id)).toEqual(['img-a', 'img-b']);
		expect(sortModels(visionOrImage, 'siteUsageDesc', {}, { siteUsage: { 'img-b': 99, 'img-a': 12 } }).map(x => x.id)).toEqual([
			'img-b',
			'img-a',
		]);
	});
});

describe('filterModels & matchesModelFilter', () => {
	const items: Array<FilterableModel & { name: string }> = [
		{ id: 'official-popular', name: 'A' },
		{ id: 'official-mine', name: 'B' },
		{ id: 'official-free', name: 'C' },
		{ id: 'image-free', name: 'D', freeQuotaTotal: 5 },
		{ id: 'byok-1', name: 'E', isUserModel: true },
	];
	const ctx = {
		siteUsage: { 'official-popular': 300, 'official-mine': 12 },
		myUsage: { 'official-mine': 4 },
		freeQuota: { 'official-free': { used: 1, total: 10 } },
	};

	test('all returns exact input reference', () => {
		expect(filterModels(items, 'all', ctx)).toBe(items);
	});

	test('mineUsed filters by personal usage > 0', () => {
		expect(filterModels(items, 'mineUsed', ctx).map(x => x.id)).toEqual(['official-mine']);
		expect(matchesModelFilter({ id: 'missing' }, 'mineUsed', ctx)).toBe(false);
	});

	test('sitePopular filters by site usage > 0', () => {
		expect(filterModels(items, 'sitePopular', ctx).map(x => x.id)).toEqual(['official-popular', 'official-mine']);
	});

	test('freeQuota matches either freeQuota map or model.freeQuotaTotal', () => {
		expect(filterModels(items, 'freeQuota', ctx).map(x => x.id)).toEqual(['official-free', 'image-free']);
	});

	test('byok matches only user models', () => {
		expect(filterModels(items, 'byok', ctx).map(x => x.id)).toEqual(['byok-1']);
	});
});

describe('formatUsageCountCompact', () => {
	test('formats small, thousands, millions, and invalid values cleanly', () => {
		expect(formatUsageCountCompact(0)).toBe('0');
		expect(formatUsageCountCompact(42)).toBe('42');
		expect(formatUsageCountCompact(1000)).toBe('1k');
		expect(formatUsageCountCompact(1240)).toBe('1.2k');
		expect(formatUsageCountCompact(150_000)).toBe('150k');
		expect(formatUsageCountCompact(1_500_000)).toBe('1.5M');
		expect(formatUsageCountCompact(null)).toBe('—');
		expect(formatUsageCountCompact(undefined)).toBe('—');
		expect(formatUsageCountCompact(-5)).toBe('—');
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
