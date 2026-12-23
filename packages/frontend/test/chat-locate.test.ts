/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	clearSearchHighlightsInElement,
	computeChatLocateScrollTop,
	highlightSearchTextInElement,
	resolveChatStickyInsets,
	scrollElementIntoChatView,
} from '@/utility/chat-locate.js';

function makeContainer(opts: {
	scrollTop: number;
	scrollHeight: number;
	clientHeight: number;
	reversed?: boolean;
	rect?: Partial<DOMRect>;
}) {
	const el = document.createElement('div');
	el.style.flexDirection = opts.reversed ? 'column-reverse' : 'column';
	Object.defineProperty(el, 'scrollHeight', { value: opts.scrollHeight, configurable: true });
	Object.defineProperty(el, 'clientHeight', { value: opts.clientHeight, configurable: true });
	el.scrollTop = opts.scrollTop;
	document.body.appendChild(el);
	const rect = new DOMRect(
		opts.rect?.x ?? 0,
		opts.rect?.y ?? 0,
		opts.rect?.width ?? 400,
		opts.rect?.height ?? opts.clientHeight,
	);
	el.getBoundingClientRect = () => rect;
	el.scrollTo = vi.fn((options?: ScrollToOptions | number, y?: number) => {
		if (typeof options === 'object' && options?.top != null) {
			el.scrollTop = options.top;
		} else if (typeof y === 'number') {
			el.scrollTop = y;
		}
	}) as typeof el.scrollTo;
	return el;
}

function makeTarget(top: number, height: number) {
	const el = document.createElement('div');
	const rect = new DOMRect(0, top, 360, height);
	el.getBoundingClientRect = () => rect;
	return el;
}

afterEach(() => {
	document.body.innerHTML = '';
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('chat-locate helpers', () => {
	test('centers target inside visible band accounting for sticky header and footer (column-reverse)', () => {
		const container = makeContainer({
			scrollTop: -500,
			scrollHeight: 2000,
			clientHeight: 800,
			reversed: true,
		});
		// visibleTop = 100 + 16 = 116, visibleBottom = 800 - 120 - 16 = 664, visibleHeight = 548
		// target height = 100 => desiredTop = 116 + (548 - 100) / 2 = 340
		// current target top = 140 => delta = -200 => nextTop = -700
		const target = makeTarget(140, 100);
		expect(computeChatLocateScrollTop(container, target, {
			topInset: 100,
			bottomInset: 120,
			edgeGap: 16,
		})).toBe(-700);
	});

	test('clamps column-reverse scrollTop at top (oldest) and bottom (newest) boundaries', () => {
		const container = makeContainer({
			scrollTop: -50,
			scrollHeight: 1500,
			clientHeight: 800,
			reversed: true,
		});
		// Trying to scroll past newest (0)
		expect(computeChatLocateScrollTop(container, makeTarget(1200, 80))).toBe(0);
		// Trying to scroll past oldest (-700)
		expect(computeChatLocateScrollTop(container, makeTarget(-1500, 80))).toBe(-700);
	});

	test('aligns very tall target to top of visible band instead of cropping both ends', () => {
		const container = makeContainer({
			scrollTop: -200,
			scrollHeight: 2400,
			clientHeight: 700,
			reversed: true,
		});
		// visibleTop = 80 + 16 = 96, visibleBottom = 700 - 100 - 16 = 584, visibleHeight = 488
		// target height = 600 >= 488 => desiredTop = 96
		// current target top = 296 => delta = +200 => nextTop = 0
		const target = makeTarget(296, 600);
		expect(computeChatLocateScrollTop(container, target, {
			topInset: 80,
			bottomInset: 100,
			edgeGap: 16,
		})).toBe(0);
	});

	test('supports normal column containers and clamps within [0, maxOffset]', () => {
		const container = makeContainer({
			scrollTop: 100,
			scrollHeight: 1200,
			clientHeight: 600,
			reversed: false,
		});
		// Clamps bottom bound at 600
		expect(computeChatLocateScrollTop(container, makeTarget(1500, 80))).toBe(600);
		// Clamps top bound at 0
		expect(computeChatLocateScrollTop(container, makeTarget(-900, 80))).toBe(0);
	});

	test('resolveChatStickyInsets reads MkStickyContainer attrs and inner sticky banner', () => {
		const stickyBody = document.createElement('div');
		stickyBody.setAttribute('data-sticky-container-header-height', '56');
		stickyBody.setAttribute('data-sticky-container-footer-height', '92');

		const container = makeContainer({
			scrollTop: 0,
			scrollHeight: 1200,
			clientHeight: 800,
			reversed: true,
		});
		const banner = document.createElement('div');
		banner.getBoundingClientRect = () => new DOMRect(0, 64, 400, 52);

		const target = makeTarget(300, 80);
		stickyBody.appendChild(target);
		container.appendChild(stickyBody);

		expect(resolveChatStickyInsets(container, target, [banner])).toEqual({
			top: 116,
			bottom: 92,
		});
	});

	test('scrollElementIntoChatView returns already without scrolling when target is already centered', async () => {
		const container = makeContainer({
			scrollTop: -300,
			scrollHeight: 1600,
			clientHeight: 800,
			reversed: true,
		});
		// visibleTop=16, visibleBottom=784, visibleHeight=768, targetHeight=100 => desiredTop=350
		const target = makeTarget(352, 100);
		const result = await scrollElementIntoChatView(container, target, { smooth: true });
		expect(result).toBe('already');
		expect(container.scrollTo).not.toHaveBeenCalled();
	});

	test('scrollElementIntoChatView scrolls smoothly and resolves cancelled if superseded', async () => {
		vi.useFakeTimers();
		let cancelled = false;
		const container = makeContainer({
			scrollTop: 0,
			scrollHeight: 2000,
			clientHeight: 800,
			reversed: true,
		});
		const target = makeTarget(-200, 100);

		const promise = scrollElementIntoChatView(container, target, {
			smooth: true,
			isCancelled: () => cancelled,
		});
		await vi.advanceTimersByTimeAsync(10);
		expect(container.scrollTo).toHaveBeenCalledTimes(1);

		cancelled = true;
		await vi.advanceTimersByTimeAsync(60);
		await expect(promise).resolves.toBe('cancelled');
	});

	test('highlightSearchTextInElement wraps matches case-insensitively and clears cleanly', () => {
		const root = document.createElement('div');
		root.innerHTML = '<span>灯箱测试群消息 1 和 <strong>1</strong></span><svg><text>1</text></svg>';
		document.body.appendChild(root);

		highlightSearchTextInElement(root, '1');
		const marks = root.querySelectorAll('mark[data-chat-search-mark]');
		expect(marks).toHaveLength(2);
		expect(Array.from(marks).map(m => m.textContent)).toEqual(['1', '1']);
		expect(root.querySelector('svg mark')).toBeNull();

		// Re-applying with a different query replaces old marks without nesting
		highlightSearchTextInElement(root, '灯箱');
		const marks2 = root.querySelectorAll('mark[data-chat-search-mark]');
		expect(marks2).toHaveLength(1);
		expect(marks2[0].textContent).toBe('灯箱');

		// Special regex chars match literally
		root.innerHTML = '<span>price is (10.5)+</span>';
		highlightSearchTextInElement(root, '(10.5)+');
		expect(root.querySelectorAll('mark[data-chat-search-mark]')).toHaveLength(1);

		clearSearchHighlightsInElement(root);
		expect(root.querySelectorAll('mark[data-chat-search-mark]')).toHaveLength(0);
	});
});
