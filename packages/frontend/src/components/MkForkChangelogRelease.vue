<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="[$style.root, compact ? $style.compact : null]">
	<p v-for="(note, i) in release.notes" :key="'n' + i" :class="$style.note"><MkInlineMarkdown :text="note"/></p>
	<section v-for="(g, gi) in release.groups" :key="gi" :class="$style.group">
		<h3
			:class="[$style.groupTitle,
				g.kind === 'feature' ? $style.kindFeature
				: g.kind === 'improve' ? $style.kindImprove
				: g.kind === 'change' ? $style.kindChange
				: g.kind === 'fix' ? $style.kindFix
				: $style.kindOther]"
		>
			<i :class="kindIcon(g.kind)"></i>{{ g.title }}<span :class="$style.groupCount">{{ g.items.length }}</span>
		</h3>
		<ul :class="$style.items">
			<li v-for="(item, ii) in g.items" :key="ii" :class="$style.item">
				<span
					v-if="item.kind != null && item.kind !== g.kind"
					:class="[$style.itemTag,
						item.kind === 'feature' ? $style.kindFeature
						: item.kind === 'improve' ? $style.kindImprove
						: item.kind === 'change' ? $style.kindChange
						: item.kind === 'fix' ? $style.kindFix
						: $style.kindOther]"
				>{{ kindLabel(item.kind) }}</span>
				<MkInlineMarkdown :text="item.text"/>
				<ul v-if="item.children.length > 0" :class="$style.children">
					<li v-for="(child, ci) in item.children" :key="ci"><MkInlineMarkdown :text="child"/></li>
				</ul>
			</li>
		</ul>
	</section>
</div>
</template>

<script lang="ts" setup>
import type { ForkChangelogKind, ForkChangelogRelease } from '../../lib/fork-changelog.js';
import MkInlineMarkdown from '@/components/MkInlineMarkdown.vue';

withDefaults(defineProps<{
	release: ForkChangelogRelease;
	compact?: boolean;
}>(), {
	compact: false,
});

function kindIcon(kind: ForkChangelogKind): string {
	switch (kind) {
		case 'feature': return 'ti ti-sparkles';
		case 'improve': return 'ti ti-trending-up';
		case 'change': return 'ti ti-adjustments';
		case 'fix': return 'ti ti-tool';
		default: return 'ti ti-notes';
	}
}

function kindLabel(kind: ForkChangelogKind): string {
	switch (kind) {
		case 'feature': return '新增';
		case 'improve': return '优化';
		case 'change': return '调整';
		case 'fix': return '修复';
		default: return '其他';
	}
}
</script>

<style lang="scss" module>
.root {
	text-align: left;
}

.note {
	margin: 10px 0 0;
	font-size: 0.92em;
	line-height: 1.6;
	opacity: 0.85;

	&:first-child {
		margin-top: 0;
	}
}

.group {
	margin-top: 14px;

	&:first-child {
		margin-top: 0;
	}
}

.groupTitle {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin: 0 0 6px;
	padding: 2px 10px;
	border-radius: 999px;
	font-size: 0.82em;
}

.groupCount {
	opacity: 0.7;
	font-variant-numeric: tabular-nums;
}

.kindFeature {
	background: color-mix(in srgb, var(--MI_THEME-accent) 16%, transparent);
	color: var(--MI_THEME-accent);
}

.kindImprove {
	background: color-mix(in srgb, var(--MI_THEME-badge) 16%, transparent);
	color: var(--MI_THEME-badge);
}

.kindChange {
	background: color-mix(in srgb, var(--MI_THEME-warn) 18%, transparent);
	color: var(--MI_THEME-warn);
}

.kindFix {
	background: color-mix(in srgb, var(--MI_THEME-success) 16%, transparent);
	color: var(--MI_THEME-success);
}

.kindOther {
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	color: var(--MI_THEME-fg);
}

.items {
	margin: 0;
	padding-left: 1.2em;
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.item {
	font-size: 0.92em;
	line-height: 1.65;
	overflow-wrap: anywhere;
}

.itemTag {
	display: inline-block;
	margin-right: 6px;
	padding: 0 6px;
	border-radius: 4px;
	font-size: 0.78em;
	line-height: 1.7;
	vertical-align: 1px;
}

.children {
	margin: 4px 0 0;
	padding-left: 1.2em;
	font-size: 0.95em;
	opacity: 0.85;
}

.compact {
	.note {
		font-size: 0.88em;
		line-height: 1.55;
	}

	.group {
		margin-top: 12px;

		&:first-child {
			margin-top: 0;
		}
	}

	.items {
		gap: 5px;
	}

	.item {
		font-size: 0.88em;
		line-height: 1.6;
	}
}
</style>
