<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModalWindow
	ref="dialog"
	:width="560"
	@close="cancel"
	@esc="cancel"
	@closed="emit('closed')"
>
	<template #header>冻结用户 {{ userName }}</template>

	<div :class="$style.root">
		<!-- 1. 违规类别 -->
		<div :class="$style.field">
			<label :class="$style.label">违规类别</label>
			<div :class="$style.categoryGrid">
				<button
					v-for="cat in categoryOptions"
					:key="cat.value"
					type="button"
					class="_button"
					:class="[$style.categoryBtn, form.category === cat.value ? $style.categoryBtnActive : null]"
					@click="form.category = cat.value"
				>{{ cat.label }}</button>
			</div>
			<MkInput v-if="form.category === '其他违规'" v-model="form.customCategory" type="text" :class="$style.customCategoryInput">
				<template #label>自定义违规类别</template>
			</MkInput>
		</div>

		<!-- 2. 冻结时长 -->
		<div :class="$style.field">
			<label :class="$style.label">冻结时长</label>
			<div :class="$style.suspendOptions">
				<button
					v-for="opt in suspendOptions"
					:key="opt.value"
					type="button"
					class="_button"
					:class="[$style.suspendBtn, form.suspendHours === opt.value ? $style.suspendBtnActive : null]"
					@click="form.suspendHours = opt.value"
				>{{ opt.label }}</button>
			</div>
		</div>

		<!-- 3. 冻结原因（面向用户） -->
		<div :class="$style.field">
			<label :class="$style.label">冻结原因（面向用户）</label>
			<MkTextarea v-model="form.reason" :placeholder="`留空自动生成：${effectiveCategory}`"/>
		</div>

		<!-- 4. 管理笔记（面向内部） -->
		<div :class="$style.field">
			<label :class="$style.label">管理笔记（追加到用户管理笔记）</label>
			<div :class="$style.noteFormatHint">
				留空将自动生成：<code>{{ autoModerationNote }}</code>
			</div>
			<MkTextarea v-model="form.moderationNote" placeholder="留空自动生成"/>
		</div>

		<!-- 操作按钮 -->
		<div :class="$style.actions">
			<MkButton rounded @click="cancel">取消</MkButton>
			<MkButton
				primary
				rounded
				:disabled="!canSubmit || processing"
				@click="submit"
			>
				<i class="ti ti-gavel"></i>
				{{ processing ? '处理中…' : '确认冻结' }}
			</MkButton>
		</div>
	</div>
</MkModalWindow>
</template>

<script lang="ts" setup>
import { computed, reactive, ref, useTemplateRef } from 'vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import MkButton from '@/components/MkButton.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';

export type UserSuspendResult = {
	violationCategory: string;
	suspendDurationHours: number;
	reason: string;
	moderationNote: string;
};

const props = withDefaults(defineProps<{
	userName: string;
	moderatorName: string;
	defaultCategory?: string;
	defaultSuspendHours?: number;
}>(), {
	defaultCategory: '色情内容',
	defaultSuspendHours: 24,
});

const emit = defineEmits<{
	(ev: 'done', result: UserSuspendResult): void;
	(ev: 'cancel'): void;
	(ev: 'closed'): void;
}>();

const dialog = useTemplateRef('dialog');
const processing = ref(false);

const categoryOptions = [
	{ label: '色情内容', value: '色情内容' },
	{ label: '暴力内容', value: '暴力内容' },
	{ label: '仇恨言论', value: '仇恨言论' },
	{ label: '垃圾广告', value: '垃圾广告' },
	{ label: '骚扰滥用', value: '骚扰滥用' },
	{ label: '违法内容', value: '违法内容' },
	{ label: '其他违规', value: '其他违规' },
];

const suspendOptions = [
	{ label: '1 小时', value: 1 },
	{ label: '1 天', value: 24 },
	{ label: '7 天', value: 168 },
	{ label: '30 天', value: 720 },
	{ label: '永久', value: 0 },
];

const form = reactive({
	category: props.defaultCategory,
	customCategory: '',
	suspendHours: props.defaultSuspendHours,
	reason: '',
	moderationNote: '',
});

const effectiveCategory = computed(() => {
	return form.category === '其他违规' ? (form.customCategory.trim() || '其他违规') : form.category;
});

const suspendText = computed(() => {
	if (form.suspendHours === 0) return '永封';
	return `封禁${form.suspendHours}小时`;
});

function formatNoteDate(now: Date): string {
	return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

const datePreview = computed(() => formatNoteDate(new Date()));

const autoModerationNote = computed(() => {
	return `[${datePreview.value}]${effectiveCategory.value}${suspendText.value} -${props.moderatorName}`;
});

const canSubmit = computed(() => {
	if (form.category === '其他违规' && form.customCategory.trim() === '') return false;
	return true;
});

function cancel() {
	emit('cancel');
	dialog.value?.close();
}

function submit() {
	if (!canSubmit.value || processing.value) return;
	processing.value = true;
	const noteText = form.moderationNote.trim() || `[${formatNoteDate(new Date())}]${effectiveCategory.value}${suspendText.value} -${props.moderatorName}`;
	emit('done', {
		violationCategory: effectiveCategory.value,
		suspendDurationHours: form.suspendHours,
		reason: form.reason.trim() || effectiveCategory.value,
		moderationNote: noteText,
	});
	dialog.value?.close();
}
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding: 20px;
	max-height: 70vh;
	overflow-y: auto;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.label {
	font-size: 0.88em;
	font-weight: 600;
	color: var(--MI_THEME-fgTransparentWeak);
}

.categoryGrid {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.categoryBtn {
	padding: 8px 14px;
	border-radius: 999px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	font-size: 0.88em;
	transition: border-color 0.15s, background 0.15s;

	&:hover {
		border-color: var(--MI_THEME-accent);
	}
}

.categoryBtnActive {
	border-color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.customCategoryInput {
	margin-top: 4px;
}

.suspendOptions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

.suspendBtn {
	padding: 8px 14px;
	border-radius: 999px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	font-size: 0.88em;
	transition: border-color 0.15s, background 0.15s;

	&:hover {
		border-color: var(--MI_THEME-accent);
	}
}

.suspendBtnActive {
	border-color: var(--MI_THEME-error);
	background: var(--MI_THEME-errorBg);
	color: var(--MI_THEME-error);
	font-weight: 600;
}

.noteFormatHint {
	padding: 8px 10px;
	border-radius: 6px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	line-height: 1.4;

	code {
		word-break: break-all;
	}
}

.actions {
	display: flex;
	justify-content: flex-end;
	gap: 10px;
	padding-top: 8px;
	border-top: 1px solid var(--MI_THEME-divider);
}
</style>
