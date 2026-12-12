<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
单行横向滚动的胶囊/标签行。超宽时：鼠标滚轮纵向滚动转为横向（滚到尽头放行给页面），
两端出现渐隐遮罩与箭头按钮（仅可悬停设备显示箭头），选中项（aria-selected="true"）变化后自动滚入可视区。
-->
<template>
<div :class="$style.root">
	<div ref="scrollerEl" :class="$style.scroller" @scroll.passive="updateEdges" @wheel="onWheel">
		<div ref="trackEl" :class="$style.track">
			<slot></slot>
		</div>
	</div>
	<button v-if="canScrollStart" type="button" class="_button" :class="[$style.arrow, $style.arrowStart]" tabindex="-1" aria-hidden="true" @click="scrollStep(-1)">
		<i class="ti ti-chevron-left"></i>
	</button>
	<button v-if="canScrollEnd" type="button" class="_button" :class="[$style.arrow, $style.arrowEnd]" tabindex="-1" aria-hidden="true" @click="scrollStep(1)">
		<i class="ti ti-chevron-right"></i>
	</button>
</div>
</template>

<script lang="ts" setup>
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { prefer } from '@/preferences.js';

const props = defineProps<{
	/** 当前选中项的标识；变化后把带 aria-selected="true" 的子元素滚入可视区 */
	activeKey?: string | null;
}>();

/** 亚像素取整误差 */
const EDGE_EPSILON = 1;
/** 选中项滚入时两侧留白，避开渐隐遮罩与箭头 */
const REVEAL_PADDING = 40;
/** deltaMode=行 时每行折算的像素 */
const LINE_HEIGHT_PX = 16;

const scrollerEl = useTemplateRef('scrollerEl');
const trackEl = useTemplateRef('trackEl');
const canScrollStart = ref(false);
const canScrollEnd = ref(false);

function scrollBehavior(): ScrollBehavior {
	return prefer.s.animation ? 'smooth' : 'auto';
}

function updateEdges() {
	const el = scrollerEl.value;
	if (el == null) return;
	const max = el.scrollWidth - el.clientWidth;
	canScrollStart.value = el.scrollLeft > EDGE_EPSILON;
	canScrollEnd.value = el.scrollLeft < max - EDGE_EPSILON;
}

function onWheel(ev: WheelEvent) {
	const el = scrollerEl.value;
	if (el == null) return;
	// 触控板横向手势、Shift+滚轮等已带横向分量的交给浏览器原生处理
	if (Math.abs(ev.deltaX) >= Math.abs(ev.deltaY)) return;
	const max = el.scrollWidth - el.clientWidth;
	if (max <= EDGE_EPSILON) return;
	const delta = ev.deltaMode === 1
		? ev.deltaY * LINE_HEIGHT_PX
		: ev.deltaMode === 2 ? ev.deltaY * el.clientWidth : ev.deltaY;
	// 已滚到该方向尽头时放行，让页面继续纵向滚动
	if (delta < 0 && el.scrollLeft <= EDGE_EPSILON) return;
	if (delta > 0 && el.scrollLeft >= max - EDGE_EPSILON) return;
	ev.preventDefault();
	el.scrollLeft = Math.min(max, Math.max(0, el.scrollLeft + delta));
	updateEdges();
}

function scrollStep(direction: -1 | 1) {
	const el = scrollerEl.value;
	if (el == null) return;
	el.scrollBy({ left: direction * Math.max(el.clientWidth * 0.8, 80), behavior: scrollBehavior() });
}

function revealActive() {
	const el = scrollerEl.value;
	const active = el?.querySelector<HTMLElement>('[aria-selected="true"]');
	if (el == null || active == null) return;
	const start = active.offsetLeft;
	const end = start + active.offsetWidth;
	if (start - REVEAL_PADDING < el.scrollLeft) {
		el.scrollTo({ left: Math.max(0, start - REVEAL_PADDING), behavior: scrollBehavior() });
	} else if (end + REVEAL_PADDING > el.scrollLeft + el.clientWidth) {
		el.scrollTo({ left: end + REVEAL_PADDING - el.clientWidth, behavior: scrollBehavior() });
	}
}

watch(() => props.activeKey, () => {
	void nextTick(revealActive);
});

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
	resizeObserver = new ResizeObserver(updateEdges);
	if (scrollerEl.value) resizeObserver.observe(scrollerEl.value);
	if (trackEl.value) resizeObserver.observe(trackEl.value);
	updateEdges();
	revealActive();
});

onBeforeUnmount(() => {
	resizeObserver?.disconnect();
	resizeObserver = null;
});

defineExpose({ updateEdges });
</script>

<style lang="scss" module>
.root {
	position: relative;
	min-width: 0;
}

.scroller {
	/* 作为选中项 offsetLeft 的参照 */
	position: relative;
	overflow-x: auto;
	overflow-y: hidden;
	overscroll-behavior-x: contain;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

.track {
	display: flex;
	gap: 0.4em;
	width: max-content;
}

.arrow {
	position: absolute;
	top: 0;
	bottom: 0;
	z-index: 1;
	display: flex;
	align-items: center;
	box-sizing: border-box;
	width: 40px;
	color: var(--MI_THEME-fg);

	> i {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 999px;
		border: solid 1px var(--MI_THEME-divider);
		background: var(--MI_THEME-panel);
		box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
		font-size: 0.9em;
		transition: color 0.15s, border-color 0.15s;
	}

	&:hover > i {
		color: var(--MI_THEME-accent);
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
	}
}

.arrowStart {
	left: 0;
	justify-content: flex-start;
	background: linear-gradient(to right, var(--MI_THEME-bg) 40%, transparent);
}

.arrowEnd {
	right: 0;
	justify-content: flex-end;
	background: linear-gradient(to left, var(--MI_THEME-bg) 40%, transparent);
}

/* 触屏：只保留渐隐提示，箭头不显示也不拦截触摸 */
@media (hover: none) {
	.arrow {
		pointer-events: none;

		> i {
			display: none;
		}
	}
}
</style>
