<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div v-panel :class="[$style.card, dimmed ? $style.cardDimmed : '']">
	<div :class="$style.head">
		<div :class="$style.titleRow">
			<span :class="$style.title">{{ name }}</span>
			<span
				v-for="b in badges"
				:key="b.text"
				:class="[$style.badge, b.tone === 'accent' ? $style.badgeAccent : b.tone === 'warn' ? $style.badgeWarn : '']"
			>{{ b.text }}</span>
		</div>
		<p v-if="description" :class="$style.desc">{{ description }}</p>
		<div v-else-if="subline" :class="$style.subline">{{ subline }}</div>
	</div>

	<div v-if="stats.length > 0" :class="$style.stats">
		<component
			:is="s.interactive ? 'button' : 'div'"
			v-for="s in stats"
			:key="s.key"
			:type="s.interactive ? 'button' : undefined"
			:title="s.title"
			:class="[$style.stat, s.interactive ? $style.statInteractive : '']"
			@click="s.interactive ? emit('statClick', s, $event) : undefined"
		>
			<span :class="$style.statLabel"><i :class="s.icon" aria-hidden="true"></i>{{ s.label }}</span>
			<span
				:class="[
					$style.statValue,
					s.tone === 'free' ? $style.toneFree
					: s.tone === 'accent' ? $style.toneAccent
						: s.tone === 'high' ? $style.toneHigh
							: s.tone === 'medium' ? $style.toneMedium
								: s.tone === 'low' ? $style.toneLow
									: s.tone === 'muted' ? $style.toneMuted
										: '',
				]"
			>
				{{ s.value }}<i v-if="s.interactive" class="ti ti-chevron-down" :class="$style.statChevron" aria-hidden="true"></i>
				<span v-if="s.sub" :class="$style.statSub">{{ s.sub }}</span>
			</span>
		</component>
	</div>

	<div v-if="$slots.actions" :class="$style.actions">
		<slot name="actions"></slot>
	</div>
</div>
</template>

<script lang="ts">
export type ModelCardStat = {
	key: string;
	icon: string;
	label: string;
	value: string;
	sub?: string;
	title?: string;
	tone?: 'free' | 'accent' | 'high' | 'medium' | 'low' | 'muted';
	interactive?: boolean;
};

export type ModelCardBadge = {
	text: string;
	tone?: 'accent' | 'warn';
};
</script>

<script lang="ts" setup>
withDefaults(defineProps<{
	name: string;
	description?: string | null;
	subline?: string | null;
	badges?: ModelCardBadge[];
	stats?: ModelCardStat[];
	dimmed?: boolean;
}>(), {
	description: null,
	subline: null,
	badges: () => [],
	stats: () => [],
	dimmed: false,
});

const emit = defineEmits<{
	(ev: 'statClick', stat: ModelCardStat, event: MouseEvent): void;
}>();
</script>

<style lang="scss" module>
.card {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-width: 0;
	padding: 14px 16px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	transition: border-color 0.15s ease, box-shadow 0.15s ease;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 35%, var(--MI_THEME-divider));
		box-shadow: 0 4px 16px rgba(0, 0, 0, 0.06);
	}
}

.cardDimmed {
	> .head,
	> .stats {
		opacity: 0.6;
	}
}

.head {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
}

.titleRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 8px;
	min-width: 0;
}

.title {
	font-size: 1.02em;
	font-weight: 700;
	line-height: 1.35;
	overflow-wrap: anywhere;
}

.badge {
	display: inline-flex;
	align-items: center;
	height: 20px;
	padding: 0 8px;
	border-radius: 999px;
	font-size: 0.74em;
	font-weight: 700;
	line-height: 1;
	white-space: nowrap;
	background: color-mix(in srgb, var(--MI_THEME-fg) 7%, var(--MI_THEME-panel));
	color: var(--MI_THEME-fg);
	border: solid 1px var(--MI_THEME-divider);
}

.badgeAccent {
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 34%, var(--MI_THEME-divider));
}

.badgeWarn {
	background: color-mix(in srgb, var(--MI_THEME-warn) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-warn);
	border-color: color-mix(in srgb, var(--MI_THEME-warn) 34%, var(--MI_THEME-divider));
}

.desc {
	margin: 0;
	font-size: 0.86em;
	line-height: 1.55;
	opacity: 0.78;
	overflow-wrap: anywhere;
	white-space: pre-line;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 3;
	line-clamp: 3;
	overflow: hidden;
}

.subline {
	font-size: 0.8em;
	font-family: monospace;
	color: var(--MI_THEME-fgTransparentWeak);
	overflow-wrap: anywhere;
}

.stats {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
	gap: 8px;
	min-width: 0;
}

.stat {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 3px;
	min-width: 0;
	padding: 8px 10px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-bg) 55%, var(--MI_THEME-panel));
	border: solid 1px transparent;
	color: inherit;
	font: inherit;
	text-align: start;
}

.statInteractive {
	cursor: pointer;
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 25%, var(--MI_THEME-divider));
	transition: border-color 0.15s ease;

	&:hover {
		border-color: var(--MI_THEME-accent);
	}
}

.statLabel {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.74em;
	line-height: 1.2;
	opacity: 0.62;
	white-space: nowrap;

	> i {
		font-size: 1.05em;
	}
}

.statValue {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 0 5px;
	max-width: 100%;
	font-size: 0.95em;
	font-weight: 700;
	line-height: 1.3;
	font-variant-numeric: tabular-nums;
}

.statChevron {
	font-size: 0.85em;
	opacity: 0.6;
}

.statSub {
	font-size: 0.8em;
	font-weight: 500;
	opacity: 0.6;
}

.toneFree,
.toneHigh {
	color: var(--MI_THEME-success, #22c55e);
}

.toneAccent {
	color: var(--MI_THEME-accent);
}

.toneMedium {
	color: var(--MI_THEME-warn, #f59e0b);
}

.toneLow {
	color: var(--MI_THEME-error, #ef4444);
}

.toneMuted {
	font-weight: 600;
	opacity: 0.5;
}

.actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 6px;
	padding-top: 10px;
	border-top: solid 1px var(--MI_THEME-divider);
}
</style>
