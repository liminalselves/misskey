<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 表情包预览：电脑上是居中弹窗，手机上由 MkModalWindow 自动变成底部抽屉 -->
<template>
<MkModalWindow ref="dialog" :width="420" :height="560" @close="close()" @closed="emit('closed')">
	<template #header>{{ item.title }}</template>
	<div class="_spacer" style="--MI_SPACER-w: 420px;">
		<div class="_gaps">
			<div :class="$style.stage">
				<MkDeletedFileMedia v-if="item.file?.isDeleted" :file="item.file"/>
				<img v-else-if="item.imageUrl" :class="$style.image" :src="item.imageUrl" :alt="item.title" decoding="async"/>
				<span v-else :class="$style.stageEmpty"><i class="ti ti-sticker-off"></i> 图片暂时无法显示</span>
			</div>

			<div :class="$style.state">
				<span :class="[$style.dot, item.enabled ? $style.dotOn : $style.dotOff]"></span>
				{{ stateText }}
			</div>

			<div :class="$style.info">
				<div :class="$style.row">
					<span :class="$style.key">类型</span>
					<span :class="$style.value">{{ item.kindLabel }}</span>
				</div>
				<div v-if="item.usage" :class="$style.row">
					<span :class="$style.key">{{ item.usageLabel }}</span>
					<span :class="[$style.value, '_monospace']">{{ item.usage }}</span>
				</div>
				<div v-if="item.category" :class="$style.row">
					<span :class="$style.key">分类</span>
					<span :class="$style.value">{{ item.category }}</span>
				</div>
				<div v-if="sizeText" :class="$style.row">
					<span :class="$style.key">图片大小</span>
					<span :class="$style.value">{{ sizeText }}</span>
				</div>
				<div :class="[$style.row, $style.rowBlock]">
					<span :class="$style.key">智能体眼中的含义</span>
					<span :class="$style.value">{{ item.description || '（暂无说明）' }}</span>
				</div>
			</div>
		</div>
	</div>

	<template #footer>
		<div :class="$style.footer">
			<MkSwitch :modelValue="item.enabled" :disabled="disabled" @update:modelValue="onToggle">
				<template #label>允许智能体使用这个表情包</template>
				<template v-if="disabledReason" #caption>{{ disabledReason }}</template>
			</MkSwitch>
		</div>
	</template>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, useTemplateRef } from 'vue';
import type { DriveFile } from 'misskey-js/entities.js';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkDeletedFileMedia from '@/components/MkDeletedFileMedia.vue';
import bytes from '@/filters/bytes.js';

/** 预览弹窗展示所需的数据（由面板把列表项整理成同一形状） */
export type StickerPreviewItem = {
	/** 面板里用于保存的条目 id（`emoji:<名字>` / `character:<key>`） */
	id: string;
	title: string;
	kindLabel: string;
	usageLabel: string;
	usage: string | null;
	category: string | null;
	description: string;
	imageUrl: string | null;
	file: DriveFile | null;
	enabled: boolean;
};

const props = defineProps<{
	item: StickerPreviewItem;
	/** 会话审查或保存中：开关不可操作 */
	disabled: boolean;
	/** 开关被锁定时展示给用户的原因 */
	disabledReason?: string | null;
	/** 会话的总开关是否打开 */
	sessionEnabled: boolean;
}>();

const emit = defineEmits<{
	(ev: 'toggle', id: string, enabled: boolean): void;
	(ev: 'closed'): void;
}>();

const dialog = useTemplateRef('dialog');

const sizeText = computed(() => {
	const file = props.item.file;
	if (file == null || file.isDeleted) return null;
	const width = file.properties?.width;
	const height = file.properties?.height;
	const parts: string[] = [];
	if (typeof width === 'number' && typeof height === 'number') parts.push(`${width} × ${height}`);
	if (typeof file.size === 'number') parts.push(bytes(file.size, 1));
	return parts.length > 0 ? parts.join('　') : null;
});

const stateText = computed(() => {
	if (!props.sessionEnabled) return props.item.enabled ? '已选用，但当前会话关闭了表情包功能' : '已禁用';
	return props.item.enabled ? '智能体可以使用它' : '智能体不会使用它';
});

function onToggle(enabled: boolean) {
	emit('toggle', props.item.id, enabled);
}

function close() {
	dialog.value?.close();
}
</script>

<style lang="scss" module>
.stage {
	box-sizing: border-box;
	display: grid;
	place-items: center;
	min-height: 200px;
	max-height: 40vh;
	padding: 16px;
	border-radius: var(--MI-radius);
	background: color-mix(in srgb, var(--MI_THEME-panel) 60%, transparent);
	background-image: repeating-conic-gradient(color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent) 0% 25%, transparent 0% 50%);
	background-size: 16px 16px;
	overflow: hidden;
}

.image {
	max-width: 100%;
	max-height: calc(40vh - 32px);
	object-fit: contain;
}

.stageEmpty {
	opacity: 0.6;
}

.state {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	font-size: 0.9em;
}

.dot {
	flex: none;
	width: 8px;
	height: 8px;
	border-radius: 50%;
}

.dotOn {
	background: var(--MI_THEME-accent);
}

.dotOff {
	background: var(--MI_THEME-divider);
}

.info {
	display: flex;
	flex-direction: column;
	border-radius: var(--MI-radius);
	background: color-mix(in srgb, var(--MI_THEME-panel) 60%, transparent);
	overflow: hidden;
}

.row {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 16px;
	padding: 10px 14px;

	& + & {
		border-top: solid 0.5px var(--MI_THEME-divider);
	}
}

.rowBlock {
	flex-direction: column;
	align-items: stretch;
	gap: 4px;
}

.key {
	flex: none;
	font-size: 0.85em;
	opacity: 0.7;
}

.value {
	min-width: 0;
	text-align: right;
	line-height: 1.5;
	overflow-wrap: anywhere;
}

.rowBlock .value {
	text-align: left;
}

.footer {
	padding: 12px 16px;
}
</style>
