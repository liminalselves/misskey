<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div :class="$style.root">
	<div :class="$style.card">
		<header :class="$style.header">
			<i class="ti ti-lock" :class="$style.headerIcon" aria-hidden="true"></i>
			<h1 :class="$style.title">{{ i18n.ts._suspendedPage.title }}</h1>
			<p :class="$style.lead">{{ i18n.ts._suspendedPage.lead }}</p>
			<p v-if="state?.username" :class="$style.account">@{{ state.username }}</p>
		</header>

		<section :class="$style.section">
			<h2 :class="$style.sectionTitle">{{ i18n.ts._suspendedPage.reason }}</h2>
			<p v-if="state?.reason" :class="$style.reasonText">{{ state.reason }}</p>
			<p v-else :class="$style.muted">{{ i18n.ts._suspendedPage.noReason }}</p>
		</section>

		<section :class="$style.section">
			<h2 :class="$style.sectionTitle">{{ i18n.ts._suspendedPage.period }}</h2>
			<p v-if="untilText" :class="$style.periodText">{{ i18n.tsx._suspendedPage.until({ date: untilText }) }}</p>
			<p v-else :class="$style.periodText">{{ i18n.ts._suspendedPage.permanent }}</p>
		</section>

		<section :class="$style.section">
			<h2 :class="$style.sectionTitle">{{ i18n.ts._suspendedPage.appealTitle }}</h2>
			<p :class="$style.body">{{ i18n.ts._suspendedPage.appealBody }}</p>
			<dl :class="$style.contacts">
				<div v-if="instance.maintainerEmail" :class="$style.contactRow">
					<dt>{{ i18n.ts.contact }}</dt>
					<dd>{{ instance.maintainerEmail }}</dd>
				</div>
				<div v-if="instance.inquiryUrl" :class="$style.contactRow">
					<dt>{{ i18n.ts.inquiry }}</dt>
					<dd><MkLink :url="instance.inquiryUrl" target="_blank">{{ instance.inquiryUrl }}</MkLink></dd>
				</div>
			</dl>
			<p v-if="!instance.maintainerEmail && !instance.inquiryUrl" :class="$style.muted">{{ i18n.ts._suspendedPage.noContact }}</p>
		</section>

		<section :class="$style.section">
			<h2 :class="$style.sectionTitle">{{ i18n.ts._suspendedPage.exportTitle }}</h2>
			<p v-if="state?.exportToken == null" :class="$style.muted">{{ i18n.ts._suspendedPage.exportNoSession }}</p>
			<template v-else>
				<p :class="$style.body">{{ i18n.ts._suspendedPage.exportDescription }}</p>
				<MkLoading v-if="summary == null && !summaryError"/>
				<MkInfo v-else-if="summaryError" warn>{{ summaryError }}</MkInfo>
				<div v-else-if="summary != null" :class="$style.options">
					<div :class="$style.option">
						<MkSwitch v-model="pickSessions" :disabled="summary.sessions.length === 0">
							<template #label>{{ i18n.ts._suspendedPage.exportSessions }}</template>
							<template #caption>{{ i18n.tsx._suspendedPage.exportSessionsCount({ count: summary.sessions.length }) }}</template>
						</MkSwitch>
						<div v-if="pickSessions && summary.sessions.length > 0" :class="$style.sessionList">
							<label :class="$style.sessionRow">
								<input v-model="allSessions" type="checkbox">
								<span>{{ i18n.ts._suspendedPage.exportSessionsAll }}</span>
							</label>
							<template v-if="!allSessions">
								<label v-for="s in summary.sessions" :key="s.id" :class="$style.sessionRow">
									<input v-model="selectedSessionIds" type="checkbox" :value="s.id">
									<span :class="$style.sessionName">{{ s.name }}</span>
									<span :class="$style.sessionMeta">{{ i18n.tsx._suspendedPage.exportMessages({ count: s.messageCount }) }}</span>
								</label>
							</template>
						</div>
					</div>
					<MkSwitch v-model="pickNotes" :disabled="summary.noteCount === 0">
						<template #label>{{ i18n.ts._suspendedPage.exportNotes }}</template>
						<template #caption>{{ i18n.tsx._suspendedPage.exportNotesCount({ count: summary.noteCount }) }}</template>
					</MkSwitch>
					<MkSwitch v-model="pickDrive" :disabled="summary.driveFileCount === 0">
						<template #label>{{ i18n.ts._suspendedPage.exportDrive }}</template>
						<template #caption>{{ i18n.tsx._suspendedPage.exportDriveSummary({ count: summary.driveFileCount, size: formatBytes(summary.driveTotalBytes) }) }}</template>
					</MkSwitch>
					<p v-if="exportError" :class="$style.error" role="alert">{{ exportError }}</p>
					<MkButton primary :disabled="exporting" @click="startExport">
						<i class="ti ti-download"></i> {{ exporting ? i18n.ts._suspendedPage.exportPreparing : i18n.ts._suspendedPage.exportStart }}
					</MkButton>
				</div>
			</template>
		</section>

		<footer :class="$style.footer">
			<button type="button" class="_textButton" @click="backToLogin">{{ i18n.ts._suspendedPage.backToLogin }}</button>
		</footer>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { apiUrl } from '@@/js/config.js';
import MkSwitch from '@/components/MkSwitch.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkLink from '@/components/MkLink.vue';
import { i18n } from '@/i18n.js';
import { fetchInstance, instance } from '@/instance.js';
import { definePage } from '@/page.js';
import { formatBytes } from '@/utility/app-release-notes.js';
import { clearSuspendedState, loadSuspendedState } from '@/utility/suspended-state.js';

type Summary = {
	sessions: Array<{ id: string; name: string; lastMessageAt: string | null; messageCount: number }>;
	noteCount: number;
	driveFileCount: number;
	driveTotalBytes: number;
};

const state = ref(loadSuspendedState());
const summary = ref<Summary | null>(null);
const summaryError = ref<string | null>(null);

const pickSessions = ref(false);
const allSessions = ref(true);
const selectedSessionIds = ref<string[]>([]);
const pickNotes = ref(false);
const pickDrive = ref(false);
const exporting = ref(false);
const exportError = ref<string | null>(null);

const untilText = computed(() => {
	const value = state.value?.suspendedUntil;
	if (value == null) return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return value;
	return new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeStyle: 'short' }).format(date);
});

function errorTextOf(status: number): string {
	// 令牌过期 / 失效 / 账号已解封：都需要重新走登录
	if (status === 401 || status === 403) return i18n.ts._suspendedPage.exportExpired;
	return i18n.ts._suspendedPage.exportFailed;
}

async function loadSummary() {
	const token = state.value?.exportToken;
	if (token == null) return;
	try {
		const res = await window.fetch(`${apiUrl}/suspended-export`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ token, action: 'summary' }),
		});
		if (!res.ok) {
			summaryError.value = errorTextOf(res.status);
			return;
		}
		summary.value = await res.json() as Summary;
		pickSessions.value = summary.value.sessions.length > 0;
	} catch {
		summaryError.value = i18n.ts._suspendedPage.exportFailed;
	}
}

async function startExport() {
	const token = state.value?.exportToken;
	if (token == null || exporting.value) return;
	const sessions = pickSessions.value ? (allSessions.value ? true : selectedSessionIds.value) : undefined;
	const nothing = sessions == null || (Array.isArray(sessions) && sessions.length === 0);
	if (nothing && !pickNotes.value && !pickDrive.value) {
		exportError.value = i18n.ts._suspendedPage.exportNothingSelected;
		return;
	}
	exportError.value = null;
	exporting.value = true;
	try {
		// 原生表单提交没有错误状态可读：先用概览请求确认令牌仍有效，再交给浏览器流式下载
		const check = await window.fetch(`${apiUrl}/suspended-export`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ token, action: 'summary' }),
		});
		if (!check.ok) {
			exportError.value = errorTextOf(check.status);
			return;
		}
		// 浏览器边接收边写盘，不把整个 ZIP 读进页面内存；令牌只在请求体里，不进 URL
		const form = window.document.createElement('form');
		form.method = 'POST';
		form.action = `${apiUrl}/suspended-export`;
		form.style.display = 'none';
		const addField = (name: string, value: string) => {
			const field = window.document.createElement('input');
			field.type = 'hidden';
			field.name = name;
			field.value = value;
			form.appendChild(field);
		};
		addField('token', token);
		addField('options', JSON.stringify({
			action: 'download',
			sessions: nothing ? undefined : sessions,
			notes: pickNotes.value,
			drive: pickDrive.value,
		}));
		window.document.body.appendChild(form);
		form.submit();
		form.remove();
	} catch {
		exportError.value = i18n.ts._suspendedPage.exportFailed;
	} finally {
		// 下载由浏览器接管，按钮短暂停用即可防止重复提交
		window.setTimeout(() => { exporting.value = false; }, 3000);
	}
}

function backToLogin() {
	clearSuspendedState();
	window.location.assign('/');
}

onMounted(() => {
	void loadSummary();
	// 这里是申诉入口：联系方式不能沿用最长一小时的本地缓存，管理员改过之后须立即生效
	void fetchInstance(true).catch(() => { /* 取不到时沿用缓存里的联系方式 */ });
});

definePage(() => ({
	title: i18n.ts._suspendedPage.title,
	icon: 'ti ti-lock',
}));
</script>

<style lang="scss" module>
.root {
	min-height: 100dvh;
	box-sizing: border-box;
	padding: 32px 16px;
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	overflow: auto;
}

.card {
	box-sizing: border-box;
	max-width: 560px;
	margin: 0 auto;
	padding: 32px 28px;
	background: var(--MI_THEME-panel);
	border: solid 1px var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
}

.header {
	padding-bottom: 20px;
	margin-bottom: 8px;
	border-bottom: solid 1px var(--MI_THEME-divider);
}

.headerIcon {
	display: block;
	margin-bottom: 12px;
	font-size: 28px;
	color: var(--MI_THEME-error);
}

.title {
	margin: 0 0 8px;
	font-size: 1.4em;
	font-weight: bold;
}

.lead {
	margin: 0;
	line-height: 1.7;
	opacity: 0.85;
}

.account {
	margin: 10px 0 0;
	font-size: 0.9em;
	opacity: 0.65;
}

.section {
	padding: 18px 0;
	border-bottom: solid 1px var(--MI_THEME-divider);
}

.sectionTitle {
	margin: 0 0 8px;
	font-size: 0.85em;
	font-weight: bold;
	letter-spacing: 0.04em;
	opacity: 0.65;
}

.reasonText,
.periodText,
.body {
	margin: 0;
	line-height: 1.8;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.periodText {
	font-weight: bold;
}

.muted {
	margin: 0;
	opacity: 0.6;
}

.contacts {
	margin: 12px 0 0;
}

.contactRow {
	display: flex;
	gap: 16px;
	padding: 6px 0;

	dt {
		flex: 0 0 5em;
		opacity: 0.65;
	}

	dd {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}
}

.options {
	display: flex;
	flex-direction: column;
	gap: 14px;
	margin-top: 12px;
}

.sessionList {
	margin-top: 8px;
	max-height: 220px;
	overflow: auto;
	padding: 6px 10px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 8px;
}

.sessionRow {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 5px 0;
	cursor: pointer;
}

.sessionName {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.sessionMeta {
	flex-shrink: 0;
	font-size: 0.85em;
	opacity: 0.6;
}

.error {
	margin: 0;
	color: var(--MI_THEME-error);
}

.footer {
	padding-top: 18px;
	text-align: center;
}

@container (max-width: 480px) {
	.card {
		padding: 24px 18px;
	}
}
</style>
