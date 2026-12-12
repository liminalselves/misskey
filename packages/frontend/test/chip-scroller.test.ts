/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render } from '@testing-library/vue';
import { nextTick } from 'vue';
import MkChipScroller from '@/components/MkChipScroller.vue';

vi.mock('@/preferences.js', () => ({ prefer: { s: { animation: false } } }));

const origResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
	globalThis.ResizeObserver = class {
		observe() { /* layout is faked per test */ }
		unobserve() { /* noop */ }
		disconnect() { /* noop */ }
	} as unknown as typeof ResizeObserver;
});

afterEach(() => {
	cleanup();
	globalThis.ResizeObserver = origResizeObserver;
});

/** happy-dom 不做布局：给滚动容器伪造 400px 可视宽度、1000px 内容宽度 */
function fakeLayout(el: HTMLElement, scrollLeft = 0) {
	Object.defineProperty(el, 'clientWidth', { configurable: true, value: 400 });
	Object.defineProperty(el, 'scrollWidth', { configurable: true, value: 1000 });
	el.scrollLeft = scrollLeft;
}

function wheel(el: HTMLElement, init: WheelEventInit): WheelEvent {
	const ev = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
	el.dispatchEvent(ev);
	return ev;
}

async function mountScroller(scrollLeft = 0) {
	const { container } = render(MkChipScroller, { slots: { default: '<button>a</button>' } });
	// 组件根元素的第一个子元素是滚动容器
	const scroller = container.firstElementChild!.firstElementChild as HTMLElement;
	fakeLayout(scroller, scrollLeft);
	scroller.dispatchEvent(new Event('scroll'));
	await nextTick();
	return { container, scroller };
}

describe('MkChipScroller', () => {
	test('vertical wheel scrolls horizontally and is consumed', async () => {
		const { scroller } = await mountScroller(0);
		const ev = wheel(scroller, { deltaY: 120 });
		expect(ev.defaultPrevented).toBe(true);
		expect(scroller.scrollLeft).toBe(120);
	});

	test('line-mode wheel delta is converted to pixels', async () => {
		const { scroller } = await mountScroller(0);
		wheel(scroller, { deltaY: 3, deltaMode: 1 });
		expect(scroller.scrollLeft).toBe(48);
	});

	test('at the end the wheel is released to the page', async () => {
		const { scroller } = await mountScroller(600);
		const ev = wheel(scroller, { deltaY: 120 });
		expect(ev.defaultPrevented).toBe(false);
		expect(scroller.scrollLeft).toBe(600);
	});

	test('at the start an upward wheel is released to the page', async () => {
		const { scroller } = await mountScroller(0);
		expect(wheel(scroller, { deltaY: -120 }).defaultPrevented).toBe(false);
	});

	test('horizontal gestures are left to the browser', async () => {
		const { scroller } = await mountScroller(100);
		expect(wheel(scroller, { deltaX: 50, deltaY: 10 }).defaultPrevented).toBe(false);
		expect(scroller.scrollLeft).toBe(100);
	});

	test('arrows appear only on the sides that can scroll', async () => {
		const start = await mountScroller(0);
		expect(start.container.querySelectorAll('button[aria-hidden="true"]')).toHaveLength(1);
		cleanup();
		const middle = await mountScroller(300);
		expect(middle.container.querySelectorAll('button[aria-hidden="true"]')).toHaveLength(2);
	});
});
