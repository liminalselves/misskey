<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	v-if="message.role === 'system'"
	:class="[$style.systemRoot, { [$style.clickable]: isSearchResult }]"
	:data-message-id="message.id"
	@click="onSearchResultClick"
>
	<span
		:class="$style.systemText"
		v-html="systemHtml"
	></span>
	<div :class="$style.systemFooter" @click.stop>
		<button class="_textButton" style="color: currentColor;" @pointerdown.stop @click.stop="showMenu"><i class="ti ti-dots-circle-horizontal"></i></button>
		<MkTime :class="$style.systemTime" :time="message.createdAt"/>
	</div>
</div>
<div
	v-else
	:class="[$style.root, { [$style.isMe]: isUser, [$style.highlighted]: highlighted, [$style.clickable]: isSearchResult }]"
	:data-message-id="message.id"
	@click="onSearchResultClick"
>
	<MkAvatar
		v-if="isUser"
		:class="[$style.avatar, prefer.s.useStickyIcons ? $style.useSticky : null]"
		:user="messageSenderUser"
		:link="false"
		:preview="false"
	/>
	<div v-else :class="[$style.avatar, prefer.s.useStickyIcons ? $style.useSticky : null, $style.assistantAvatar]">
		<img v-if="assistantAvatarUrl" :class="$style.assistantImg" :src="assistantAvatarUrl" alt=""/>
		<div v-else :class="$style.assistantFallback"><i class="ti ti-robot"></i></div>
	</div>
	<div :class="$style.body" @contextmenu.stop="onContextmenu">
		<div v-if="!isUser && prefer.s['chat.showSenderName'] && assistantName" :class="$style.header">{{ assistantName }}</div>
		<TransitionGroup
			tag="div"
			:class="$style.segmentStack"
			:enterActiveClass="prefer.s.animation ? $style.segmentEnterActive : ''"
			:enterFromClass="prefer.s.animation ? $style.segmentEnterFrom : ''"
			:moveClass="prefer.s.animation ? $style.segmentMove : ''"
		>
			<MkFukidashi
				v-for="(segment, segmentIndex) in renderedSegments"
				:key="segment.key"
				:class="[
					$style.fukidashi,
					segment.drawOnly ? $style.drawFukidashi : null,
					isUser && segmentIndex === 0 && message.file ? $style.imageFukidashi : null,
				]"
				:tail="isUser ? 'right' : (segmentIndex === renderedSegments.length - 1 ? 'left' : 'none')"
				:accented="isUser"
			>
				<MkMediaList v-if="isUser && segmentIndex === 0 && message.file" :class="$style.attachedMedia" :mediaList="[message.file]"/>
				<div v-if="segment.content" :class="[$style.mdRoot, segment.drawOnly ? $style.drawSegmentContent : null, '_selectable']">
					<template v-for="part in segment.parts" :key="part.key">
						<div v-if="part.type === 'text'" v-html="part.html"></div>
						<div v-else-if="part.type === 'emoji'" :class="$style.stickerWrap">
							<!-- 复用站内 MkCustomEmoji：点击弹出与私信一致的表情菜单（复制/详情/静音/管理编辑）；
							     智能体消息无表态功能，不传 menuReaction -->
							<MkCustomEmoji :class="$style.stickerEmoji" :name="part.name" :menu="true" />
						</div>
						<div v-else-if="part.type === 'sticker'" :class="$style.stickerWrap">
							<MkDeletedFileMedia v-if="stickerFileOf(part.stickerKey)?.isDeleted" compact :file="stickerFileOf(part.stickerKey)!"/>
							<img
								v-else-if="stickerUrl(part.stickerKey)"
								:class="$style.stickerImg"
								:src="stickerUrl(part.stickerKey)"
								:alt="`表情包 ${part.stickerKey}`"
								:title="part.stickerKey"
								loading="lazy"
							/>
							<span v-else :class="$style.stickerMissing"><i class="ti ti-sticker-off"></i> {{ i18n.ts._agents.stickerUnavailable }}</span>
						</div>
						<div v-else :class="$style.drawCard">
							<div :class="$style.drawCardHead">
								<span><i class="ti ti-brush"></i> 配图</span>
								<button
									v-if="!review && !isSearchResult && !statusCheckFailed[part.index] && !isManualPending(part.index)"
									class="_button"
									:class="$style.drawRetry"
									:title="drawState(part.index)?.status === 'generating' ? '生成中' : '重新生成'"
									:disabled="drawState(part.index)?.status === 'generating'"
									@click.stop="regenerateDraw(part.index)"
								>
									<i class="ti ti-refresh"></i>
								</button>
							</div>
							<div v-if="drawState(part.index)?.status === 'succeeded' && drawState(part.index)?.url && !isDrawBlocked(part.index)" :class="$style.drawImageWrap">
								<MkMediaList v-if="drawFileList(part.index).length > 0" :key="drawState(part.index)?.fileId ?? part.index" :class="$style.drawMediaList" :mediaList="drawFileList(part.index)"/>
								<img v-else :src="drawState(part.index)?.url ?? ''" :class="$style.drawImage" alt="配图"/>
							</div>
							<div v-else-if="isManualPending(part.index)" :class="$style.drawManual">
								<i class="ti ti-brush" :class="$style.drawManualIcon"></i>
								<span :class="$style.drawManualText">{{ i18n.ts._agents.imageDrawManualPending }}</span>
								<MkButton v-if="!review && !isSearchResult" rounded small primary :class="$style.drawManualBtn" @click.stop="manualGenerate(part.index)">
									{{ i18n.ts._agents.imageDrawManualGenerate }}
								</MkButton>
							</div>
							<div v-else :class="$style.drawPending">
								<MkLoading v-if="!statusCheckFailed[part.index] && (!drawState(part.index) || drawState(part.index)?.status === 'generating' || drawState(part.index)?.status === 'pending')"/>
								<i v-else-if="isDrawBlocked(part.index)" class="ti ti-ban"></i>
								<i v-else class="ti ti-alert-circle"></i>
								<span>{{ drawStatusText(part.index) }}</span>
								<span v-if="drawErrorDiagnostic(part.index)" :class="$style.drawErrorDiagnostic">{{ drawErrorDiagnostic(part.index) }}</span>
							</div>
						</div>
					</template>
				</div>
			</MkFukidashi>
		</TransitionGroup>
		<div v-if="proactiveScheduleActionSummary" :class="$style.proactiveScheduleActionSummary">
			<i class="ti ti-calendar-clock"></i>
			<span>{{ proactiveScheduleActionSummary.text }}</span>
			<span v-if="proactiveScheduleActionSummary.failed" :class="$style.proactiveScheduleActionFailed">{{ i18n.ts._agents.proactiveScheduleActionFailed }}</span>
		</div>
		<div :class="$style.footer">
			<button class="_textButton" style="color: currentColor;" @pointerdown.stop @click.stop="showMenu"><i class="ti ti-dots-circle-horizontal"></i></button>
			<MkTime :class="$style.time" :time="message.createdAt"/>
		</div>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { isLink } from '@@/js/is-link.js';
import type { DriveFile, UserLite } from 'misskey-js/entities.js';
import { renderAgentChatMarkdown } from '@/utility/agent-chat-markdown.js';
import { resolveAgentSessionReviewCall } from '@/utility/agent-session-review.js';
import type { MenuItem } from '@/types/menu.js';
import { ensureSignin } from '@/i.js';
import { i18n } from '@/i18n.js';
import MkFukidashi from '@/components/MkFukidashi.vue';
import MkTime from '@/components/global/MkTime.vue';
import * as os from '@/os.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { prefer } from '@/preferences.js';
import { instance } from '@/instance.js';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import MkLoading from '@/components/global/MkLoading.vue';
import MkButton from '@/components/MkButton.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import MkDeletedFileMedia from '@/components/MkDeletedFileMedia.vue';
import MkCustomEmoji from '@/components/global/MkCustomEmoji.vue';
import { splitAgentMessageIntoSegments, stripAgentCueTokens } from '@/utility/agent-message-segments.js';
import { filterAgentRegexTexts, getAgentRegexTextWithCache } from '@/utility/agent-regex-filter.js';
import type { AgentRegexFilterRule } from '@/utility/agent-regex-filter.js';
import { customEmojisMap } from '@/custom-emojis.js';

const $i = ensureSignin();

export type AgentSessionMessageView = {
	id: string;
	role: string;
	content: string;
	createdAt: string;
	file?: DriveFile | null;
	imageRecognitionStatus?: 'succeeded' | 'failed' | null;
	imageRecognitionDescription?: string | null;
	proactiveScheduleActionTypes?: ('create' | 'update' | 'cancel')[];
	proactiveScheduleControlFailed?: boolean;
};

const props = defineProps<{
	sessionId: string;
	message: AgentSessionMessageView;
	assistantName?: string | null;
	assistantAvatarUrl?: string | null;
	regexRules?: Array<{ id: string; pattern: string; targets: ('user' | 'assistant')[]; effects: ('hide' | 'aiInvisible')[] }>;
	/** 角色专属表情包（来自 sessions/show，与 LLM 视图同源）；key → DriveFile */
	characterStickers?: Array<{ key: string; file: DriveFile | null }>;
	highlighted?: boolean;
	segmentedOutputEnabled?: boolean;
	visibleSegmentCount?: number;
	/** 与私信 XMessage 搜索结果一致：点击行跳转到该条消息 */
	isSearchResult?: boolean;
	/** 自动生图开关（默认开）；关闭后所有占位符进入待手动生成 */
	autoDrawEnabled?: boolean;
	/** 单轮自动生图张数上限；超出索引的占位符进入待手动生成 */
	autoDrawCount?: number;
	/** 会话是否已选择生图模型；为 false 时不发起任何生成请求，占位符与关闭自动生图一致进入待手动生成 */
	drawModelReady?: boolean;
	/** 消息是否为本次页面存活期间新到达（发送/流式）；历史消息不自动触发生成，仅查询服务端已有记录 */
	liveArrived?: boolean;
	/** Session review is read-only, including image generation and message mutations. */
	review?: boolean;
	/** 审查模式下用户消息头像/名义展示的会话属主；非审查模式回落到当前登录用户 */
	messageUser?: UserLite | null;
}>();

const emit = defineEmits<{
	(e: 'navigate', messageId: string): void;
	(e: 'deleted', messageId: string): void;
	(e: 'editRequested', payload: { id: string; role: string; content: string }): void;
	(e: 'rollbackRequested', payload: { id: string; content: string }): void;
}>();

const isUser = computed(() => props.message.role === 'user');
/** 用户消息的头像：审查模式显示会话属主，普通模式显示当前登录用户 */
const messageSenderUser = computed(() => props.messageUser ?? $i);
const proactiveScheduleActionSummary = computed(() => {
	const labels = (props.message.proactiveScheduleActionTypes ?? [])
		.map(type => {
			switch (type) {
				case 'create': return i18n.ts._agents.proactiveScheduleActionCreateLabel;
				case 'update': return i18n.ts._agents.proactiveScheduleActionUpdateLabel;
				case 'cancel': return i18n.ts._agents.proactiveScheduleActionCancelLabel;
			}
		})
		.filter((text): text is string => text != null);
	const failed = props.message.proactiveScheduleControlFailed === true;
	if (labels.length === 0) {
		return failed ? { text: i18n.ts._agents.proactiveScheduleActionUnknown, failed } : null;
	}
	const actions = labels.join('、');
	return {
		text: failed
			? i18n.tsx._agents.proactiveScheduleActionAttemptedSummary({ actions })
			: i18n.tsx._agents.proactiveScheduleActionSummary({ actions }),
		failed,
	};
});

const messageRegexRole = computed(() => props.message.role === 'user' ? 'user' as const : props.message.role === 'assistant' ? 'assistant' as const : null);
/** 角色正则规则中命中本消息角色与 hide 效果的子集；绝大多数会话为空 → 完全同步渲染 */
const applicableHideRules = computed<AgentRegexFilterRule[]>(() => {
	const role = messageRegexRole.value;
	if (role == null) return [];
	return (props.regexRules ?? []).filter(rule => rule.targets.includes(role) && rule.effects.includes('hide'));
});

type HideFilterState = { status: 'pending' | 'done' | 'failed'; text: string };
const hideFilterState = ref<HideFilterState | null>(null);
let hideFilterToken = 0;

const displayContent = computed(() => {
	const content = props.message.content ?? '';
	const role = messageRegexRole.value;
	if (role == null) return content;
	if (applicableHideRules.value.length > 0) {
		// hide 规则在有界 Web Worker 中执行（绝不在主线程跑角色正则）：灾难性回溯只影响
		// 该 worker，超时/worker 不可用时回退原文展示，页面不冻结。
		const state = hideFilterState.value;
		// 首次过滤完成前不渲染空气泡；右对齐气泡从空到满宽会触发横向位移动画
		if (state == null) return null;
		if (state.status === 'failed') return stripAgentCueTokens(content);
		// pending 时沿用上一次已过滤文本，避免流式更新闪烁
		return stripAgentCueTokens(state.text);
	}
	// 表演指令只服务桌宠客户端，网页展示一律剥离（编辑视图仍读原文）
	return stripAgentCueTokens(content);
});

async function refreshHideFilter(): Promise<void> {
	const token = ++hideFilterToken;
	const rules = applicableHideRules.value;
	const role = messageRegexRole.value;
	if (rules.length === 0 || role == null) {
		hideFilterState.value = null;
		return;
	}
	const content = props.message.content ?? '';
	const { cached, request } = getAgentRegexTextWithCache(rules, 'hide', { role, text: content }, filterAgentRegexTexts);
	if (cached != null) {
		hideFilterState.value = { status: 'done', text: cached };
		return;
	}
	const previous = hideFilterState.value;
	hideFilterState.value = previous?.status === 'done'
		? { status: 'pending', text: previous.text }
		: null;
	// 该工具永不 reject：null 表示 worker 不可用或超时，调用方回退原文即可
	const result = await request;
	// 结果被更新一代的请求或组件卸载取代时直接丢弃，避免旧文本回写
	if (token !== hideFilterToken) return;
	hideFilterState.value = result == null
		? { status: 'failed', text: '' }
		: { status: 'done', text: result };
}

watch(
	[() => props.message.id, () => props.message.content, applicableHideRules],
	() => {
		void refreshHideFilter();
	},
	{ immediate: true },
);
// 卸载后令牌自增：在途结果被判定过期，且所有 Promise 链都已兜底，不产生未处理错误
onUnmounted(() => {
	hideFilterToken++;
});

const systemHtml = computed(() => renderAgentChatMarkdown(props.message.content ?? ''));
/** 统一切分：角色表情 / 全站表情 / 生图占位符 三种 token 一起扫描；
 *  分支顺序与捕获组一一对应（sticker key=1，draw size=2、tag=3，emoji name=4） */
const AGENT_STICKER_OR_DRAW_RE = /\[\[agent_sticker\s+key=([a-zA-Z0-9_-]{1,32})\s*\]\]|\[\[agent_draw(?:\s+size=(portrait|landscape|square))?\s+tag=([\s\S]*?)\]\]|:([a-zA-Z0-9_]+):/g;

const stickerFileMap = computed(() => {
	const map = new Map<string, DriveFile>();
	for (const sticker of props.characterStickers ?? []) {
		if (sticker.file) map.set(sticker.key, sticker.file);
	}
	return map;
});

/** 表情包对应文件（含已被清理的墓碑占位），供区分「已被清理」与「不可用」 */
function stickerFileOf(key: string): DriveFile | undefined {
	return stickerFileMap.value.get(key);
}

/** 表情包展示 URL：动图用原图保持动画，其余优先缩略图 */
function stickerUrl(key: string): string | undefined {
	const file = stickerFileMap.value.get(key);
	if (!file) return undefined;
	if (file.type === 'image/gif' || file.type === 'image/apng') return file.url;
	return file.thumbnailUrl ?? file.url ?? undefined;
}

type DrawResult = {
	id: string;
	messageId: string;
	placeholderIndex: number;
	status: 'pending' | 'generating' | 'succeeded' | 'failed' | 'blocked' | 'deleted' | 'auto_cleaned';
	fileId: string | null;
	url: string | null;
	file: DriveFile | null;
	errorCode: string | null;
	errorMessage: string | null;
	tag: string;
	size: 'portrait' | 'landscape' | 'square';
	isBlocked: boolean;
};

type RenderPart =
	| { type: 'text'; key: string; html: string }
	| { type: 'draw'; key: string; index: number; tag: string; size: 'portrait' | 'landscape' | 'square' }
	| { type: 'sticker'; key: string; stickerKey: string }
	| { type: 'emoji'; key: string; name: string; url: string };

const drawResults = reactive<Record<number, DrawResult | undefined>>({});
/** 待手动生成的占位符索引（超出自动生图上限或自动生图关闭） */
const manualPending = reactive<Record<number, boolean>>({});

const displaySegmentContents = computed(() => {
	const content = displayContent.value;
	if (content == null) return [];
	if (props.message.role !== 'assistant' || !props.segmentedOutputEnabled) return [content];
	const segments = splitAgentMessageIntoSegments(content);
	if (props.visibleSegmentCount == null) return segments;
	return segments.slice(0, Math.max(1, Math.min(segments.length, props.visibleSegmentCount)));
});

const renderedSegments = computed(() => {
	let drawOffset = 0;
	return displaySegmentContents.value.map((content, segmentIndex) => {
		const parts = renderParts(content, drawOffset);
		drawOffset += parts.filter(part => part.type === 'draw').length;
		return {
			key: `segment:${segmentIndex}`,
			content,
			parts,
			hasDraw: parts.some(part => part.type === 'draw'),
			drawOnly: parts.length === 1 && parts[0]?.type === 'draw',
		};
	});
});

function renderParts(text: string, drawOffset: number): RenderPart[] {
	const parts: RenderPart[] = [];
	let lastIndex = 0;
	let localDrawIndex = 0;
	// sticker 标签仅 assistant 消息且实例开启表情包功能时渲染为图块（用户只能发全站表情）；其余保持字面文本
	const renderSticker = props.message.role === 'assistant' && instance.agentStickerEnabled === true;
	// 全站表情 :name: 开启功能且命中本站表情表时渲染为贴纸图块；未命中（如时间 12:30:45 的 :30:）不切分文本
	const emojiEnabled = instance.agentStickerEnabled === true;
	const pushText = (from: number, to: number) => {
		if (to > from) parts.push({ type: 'text', key: `text:${from}`, html: renderAgentChatMarkdown(text.slice(from, to)) });
	};
	for (const match of text.matchAll(AGENT_STICKER_OR_DRAW_RE)) {
		const start = match.index ?? 0;
		if (match[4] !== undefined) {
			// 全站表情分支：仅命中表情表时才切分为贴纸图块
			const emoji = emojiEnabled ? customEmojisMap.get(match[4]) : undefined;
			if (!emoji || !emoji.url) continue;
			pushText(lastIndex, start);
			parts.push({ type: 'emoji', key: `emoji:${start}`, name: match[4], url: emoji.url });
			lastIndex = start + match[0].length;
		} else if (match[1] !== undefined) {
			// 角色表情分支：不满足渲染条件时保持字面文本，不切分
			if (!renderSticker) continue;
			pushText(lastIndex, start);
			parts.push({ type: 'sticker', key: `sticker:${start}`, stickerKey: match[1] });
			lastIndex = start + match[0].length;
		} else {
			// 生图占位符分支（保持原有行为：始终切分为独立卡片）
			pushText(lastIndex, start);
			const size = match[2] === 'landscape' || match[2] === 'square' || match[2] === 'portrait' ? match[2] : 'portrait';
			parts.push({
				type: 'draw',
				key: `draw:${drawOffset + localDrawIndex}`,
				index: drawOffset + localDrawIndex,
				size,
				tag: String(match[3] ?? '').trim(),
			});
			localDrawIndex++;
			lastIndex = start + match[0].length;
		}
	}
	pushText(lastIndex, text.length);
	return parts.length > 0 ? parts : [{ type: 'text', key: 'text:all', html: renderAgentChatMarkdown(text) }];
}

function drawState(index: number): DrawResult | undefined {
	return drawResults[index];
}

function isAutoDrawn(index: number): boolean {
	return props.autoDrawEnabled !== false && index < (props.autoDrawCount ?? Infinity);
}

function shouldRefreshDrawState(current: DrawResult | undefined): boolean {
	return current == null || current.status === 'pending' || (current.status === 'failed' && current.errorCode === 'AGENT_IMAGE_FILE_REMOVED');
}

function isDrawBlocked(index: number): boolean {
	const s = drawResults[index];
	return s?.status === 'blocked' || s?.isBlocked === true || s?.file?.isAgentImageBlocked === true;
}

function drawFileList(index: number): DriveFile[] {
	if (isDrawBlocked(index)) return [];
	const file = drawResults[index]?.file;
	return file ? [file] : [];
}

/** 已知错误码的中文文案；未知码返回 null。 */
function knownDrawErrorText(code: string | null): string | null {
	switch (code) {
		case 'AGENT_IMAGE_MODEL_UNAVAILABLE':
		case 'NO_SUCH_AGENT_IMAGE_MODEL':
			return '生图模型已下架，请前往「生图」标签重新选择';
		case 'AGENT_IMAGE_DISABLED':
			return '生图功能未开启';
		case 'AGENT_IMAGE_NOT_CONFIGURED':
			return '生图功能尚未配置';
		case 'AGENT_IMAGE_NO_FREE_DRIVE_SPACE':
			return '网盘空间不足，无法保存生成图片';
		case 'AGENT_IMAGE_MAX_FILE_SIZE_EXCEEDED':
			return '图片超过账号允许的最大文件大小';
		case 'AGENT_IMAGE_UNALLOWED_FILE_TYPE':
			return '图片文件类型不允许上传';
		case 'AGENT_IMAGE_INSUFFICIENT_CREDIT':
			return '智能体额度不足';
		case 'AGENT_TOO_MANY_INFLIGHT_CALLS':
			return '当前有多个请求正在处理，请稍后重新生成';
		case 'AGENT_IMAGE_UPSTREAM_FAILED':
		case 'AGENT_IMAGE_FAILED':
			return '生图服务暂时不可用，请稍后重试';
		case 'AGENT_IMAGE_GENERATION_INTERRUPTED':
			return '生成已中断，可重新生成';
		default:
			return null;
	}
}

function drawErrorText(code: string | null): string {
	return knownDrawErrorText(code) ?? '图片生成失败';
}

function drawStatusText(index: number): string {
	if (statusCheckFailed[index]) return '图片状态读取失败';
	const s = drawState(index);
	if (!s || s.status === 'pending' || s.status === 'generating') return '图片生成中...';
	if (isDrawBlocked(index)) return '图片已被审核封禁';
	if (s.status === 'auto_cleaned') return '图片已自动清理';
	if (s.status === 'deleted') return '图片已删除';
	if (s.status === 'failed') return `生成失败：${drawErrorText(s.errorCode)}`;
	return '图片生成中...';
}

function drawErrorDiagnostic(index: number): string | null {
	const state = drawState(index);
	if (state?.status !== 'failed') return null;
	const code = state.errorCode?.trim() || 'AGENT_IMAGE_FAILED';
	const diagnostic = state.errorMessage?.trim();
	return diagnostic ? `错误码：${code}\n详细原因：${diagnostic}` : `错误码：${code}`;
}

async function generateDraw(index: number, regenerate = false) {
	if (props.review || props.isSearchResult) return;
	const current = drawResults[index];
	if (!regenerate && !shouldRefreshDrawState(current)) return;
	drawResults[index] = {
		id: current?.id ?? `${props.message.id}:${index}`,
		messageId: props.message.id,
		placeholderIndex: index,
		status: 'generating',
		fileId: current?.fileId ?? null,
		url: current?.url ?? null,
		file: current?.file ?? null,
		errorCode: null,
		errorMessage: null,
		tag: current?.tag ?? '',
		size: current?.size ?? 'portrait',
		isBlocked: false,
	};
	try {
		const regenerationOfId = regenerate && current?.id && !current.id.includes(':') ? current.id : null;
		const res = await misskeyApi(
			'agents/images/generate-placeholder' as Parameters<typeof misskeyApi>[0],
			{
				sessionId: props.sessionId,
				messageId: props.message.id,
				placeholderIndex: index,
				regenerate,
				regenerationOfId,
			} as any,
		) as DrawResult;
		drawResults[index] = res;
	} catch (e) {
		const errCode = e != null && typeof e === 'object' && 'code' in e ? String((e as { code?: unknown }).code ?? '') : '';
		// 兜底：生图不可用（模型为「无」或未配置）时不落失败态，回到「尚未生成」待手动（与关闭自动生图一致）
		if (!regenerate && (errCode === 'AGENT_IMAGE_DISABLED' || errCode === 'AGENT_IMAGE_NOT_CONFIGURED')) {
			delete drawResults[index];
			manualPending[index] = true;
			return;
		}
		drawResults[index] = {
			...drawResults[index]!,
			status: 'failed',
			file: null,
			// 只存纯错误码：中文文案映射按码查找，存整段错误文本会让映射失效并露出英文原文
			errorCode: errCode || 'AGENT_IMAGE_FAILED',
			errorMessage: e != null && typeof e === 'object' && typeof (e as { info?: { diagnostic?: unknown } }).info?.diagnostic === 'string'
				? (e as { info: { diagnostic: string } }).info.diagnostic
				: null,
		};
	}
}

function regenerateDraw(index: number) {
	void generateDraw(index, true);
}

function isManualPending(index: number): boolean {
	const s = drawResults[index];
	return manualPending[index] === true && (s == null || s.status === 'pending');
}

function manualGenerate(index: number) {
	if (props.review || props.isSearchResult) return;
	if (props.drawModelReady === false) {
		os.alert({ type: 'info', text: '请先在「生图」标签选择生图模型。' });
		return;
	}
	delete manualPending[index];
	void generateDraw(index, false);
}

/** 正在查询服务端已有生图记录的占位符索引（防止并发重复查询） */
const statusChecking = reactive<Record<number, boolean>>({});
const statusCheckFailed = reactive<Record<number, boolean>>({});
/** 状态检查代：消息内容变更时递增，使旧的异步查询结果被丢弃 */
let drawCheckGeneration = 0;

async function checkExistingDrawResult(index: number) {
	const token = drawCheckGeneration;
	statusChecking[index] = true;
	try {
		const endpoint = 'agents/images/placeholder-status';
		const data = {
			sessionId: props.sessionId,
			messageId: props.message.id,
			placeholderIndex: index,
		};
		const call = props.review
			? resolveAgentSessionReviewCall(endpoint, data, props.sessionId)
			: { endpoint, data };
		if (call == null) throw new Error('Image status is unavailable in session review.');
		const res = await misskeyApi(
			call.endpoint as Parameters<typeof misskeyApi>[0],
			call.data as any,
		) as DrawResult | null;
		// 竞态保护：消息内容已变更或状态已被其他流程写入（如手动生图）时不覆盖
		if (token !== drawCheckGeneration || drawResults[index] != null) return;
		if (res) {
			drawResults[index] = res;
		} else {
			manualPending[index] = true;
		}
	} catch {
		if (token === drawCheckGeneration && drawResults[index] == null) {
			statusCheckFailed[index] = true;
		}
	} finally {
		if (token === drawCheckGeneration) delete statusChecking[index];
	}
}

/** 将占位符分流为「待手动生成」：本地无记录时先查询服务端已有生成记录，避免已生成的图片被误标为"尚未自动生成" */
function parkDrawForManual(index: number) {
	const cur = drawResults[index];
	if (cur == null) {
		// 已确认无记录并完成分流时不重复查询
		if (manualPending[index] === true || statusCheckFailed[index] === true) return;
		if (!statusChecking[index]) void checkExistingDrawResult(index);
	} else if (cur.status === 'pending') {
		manualPending[index] = true;
	}
}

/**
 * @param allowUnpark 仅自动生图开关/张数变更时为 true：允许解除「待手动生成」分流并自动生成。
 * 生图模型切换不触发该 watch，历史占位符保持待手动，避免批量触发生成。
 */
function startDraws(allowUnpark = false) {
	if (props.message.role !== 'assistant' || props.isSearchResult) return;
	for (const segment of renderedSegments.value) {
		for (const part of segment.parts) {
			if (part.type !== 'draw') continue;
			if (props.review) {
				parkDrawForManual(part.index);
				continue;
			}
			// 生图模型为「无」：与关闭自动生图一致进入待手动生成，不发起必然失败（AGENT_IMAGE_DISABLED）的请求
			if (props.drawModelReady === false) {
				parkDrawForManual(part.index);
				continue;
			}
			if (isAutoDrawn(part.index)) {
				if (allowUnpark && manualPending[part.index] === true) {
					delete manualPending[part.index];
					void generateDraw(part.index, false);
				} else if (manualPending[part.index] !== true && props.liveArrived === true) {
					void generateDraw(part.index, false);
				} else {
					// 历史消息（非本次页面存活期间到达）：仅查询服务端已有记录，无记录则待手动生成，
					// 避免打开会话或切换生图模型后对历史占位符批量触发生成
					parkDrawForManual(part.index);
				}
			} else {
				// 超出自动生图上限（或自动生图关闭）：仅当尚未生成时标记为待手动生成
				parkDrawForManual(part.index);
			}
		}
	}
}

onMounted(() => startDraws());
watch(() => `${props.message.id}:${props.message.content}`, () => {
	drawCheckGeneration++;
	for (const key of Object.keys(statusChecking)) delete statusChecking[Number(key)];
	for (const key of Object.keys(statusCheckFailed)) delete statusCheckFailed[Number(key)];
	for (const key of Object.keys(drawResults)) delete drawResults[Number(key)];
	for (const key of Object.keys(manualPending)) delete manualPending[Number(key)];
	startDraws();
});
watch(() => props.visibleSegmentCount, () => startDraws());
// 自动生图开关/张数变更后重新分流（generateDraw 对已成功项幂等，不会重复生成）；
// 仅此处允许解除「待手动生成」分流，生图模型切换不会重跑本逻辑
watch([() => props.autoDrawEnabled, () => props.autoDrawCount], () => startDraws(true));
watch(
	() => renderedSegments.value.flatMap(segment => segment.parts.filter(part => part.type === 'draw').map(part => part.index)).join(','),
	() => startDraws(),
	{ flush: 'post' },
);

function onSearchResultClick(ev: MouseEvent) {
	if (!props.isSearchResult) return;
	const target = ev.target as HTMLElement;
	if (target.closest('a, button')) return;
	emit('navigate', props.message.id);
}

function menuItems(): MenuItem[] {
	const items: MenuItem[] = [{
		text: i18n.ts.copyContent,
		icon: 'ti ti-copy',
		action: () => {
			copyToClipboard(props.message.content ?? '');
		},
	}];
	if (props.message.role === 'user' && props.message.file) {
		items.push({
			text: i18n.ts._agents.imageRecognitionContent,
			icon: 'ti ti-eye',
			action: () => {
				void showImageRecognition();
			},
		});
	}
	// 审查模式只保留只读菜单项（复制、查看识别内容），编辑/回滚/删除全部隐藏
	if (!props.review && !props.isSearchResult && (props.message.role === 'user' || props.message.role === 'assistant')) {
		items.push({
			text: i18n.ts.edit,
			icon: 'ti ti-pencil',
			action: () => {
				emit('editRequested', {
					id: props.message.id,
					role: props.message.role,
					content: props.message.content ?? '',
				});
			},
		});
	}
	if (!props.review && !props.isSearchResult && props.message.role === 'user') {
		items.push({
			text: i18n.ts._agents.rollback,
			icon: 'ti ti-arrow-back-up',
			action: () => {
				emit('rollbackRequested', {
					id: props.message.id,
					content: props.message.content ?? '',
				});
			},
		});
	}
	if (!props.review) {
		items.push({ type: 'divider' });
		items.push({
			text: i18n.ts.delete,
			icon: 'ti ti-trash',
			danger: true,
			action: () => {
				void confirmDelete();
			},
		});
	}
	return items;
}

async function showImageRecognition() {
	const description = props.message.imageRecognitionStatus === 'succeeded'
		? props.message.imageRecognitionDescription?.trim()
		: null;
	const text = description ?? i18n.ts._agents.imageRecognitionUnavailable;
	await os.alert({ type: 'info', title: i18n.ts._agents.imageRecognitionContentTitle, text });
}

function showMenu(ev: PointerEvent) {
	os.popupMenu(menuItems(), ev.currentTarget ?? ev.target);
}

function onContextmenu(ev: PointerEvent) {
	if (ev.target && isLink(ev.target as HTMLElement)) return;
	if (window.getSelection()?.toString() !== '') return;
	os.contextMenu(menuItems(), ev);
}

async function confirmDelete() {
	if (props.review) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.ts.deleteConfirm,
	});
	if (canceled) return;
	try {
		await misskeyApi('agents/messages/delete', {
			sessionId: props.sessionId,
			messageId: props.message.id,
		});
		emit('deleted', props.message.id);
		os.toast(i18n.ts.removed);
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}
</script>

<style lang="scss" module>
.systemRoot {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	padding: 8px 12px;
	margin: 0 auto;
	max-width: 90%;
	text-align: center;
	font-size: 85%;
	opacity: 0.72;

	&.clickable {
		cursor: pointer;
		transition: background-color 0.2s;

		&:hover {
			opacity: 0.95;
			background-color: var(--MI_THEME-panelHighlight);
			border-radius: 12px;
		}
	}
}

.systemText {
	white-space: pre-wrap;
	word-break: break-word;
}

.systemFooter {
	display: flex;
	flex-direction: row;
	align-items: center;
	justify-content: center;
	gap: 0.5em;
	margin-top: 2px;
	font-size: 75%;
}

.systemTime {
	opacity: 0.55;
	font-size: 90%;
}

.root {
	position: relative;
	display: flex;

	&.isMe {
		flex-direction: row-reverse;
		text-align: right;

		.footer {
			flex-direction: row-reverse;
		}
	}

	&.highlighted {
		animation: highlightBlink 1s ease-in-out 1;
		border-radius: 12px;
	}

	&.clickable {
		cursor: pointer;
		transition: background-color 0.2s;

		&:hover {
			background-color: var(--MI_THEME-panelHighlight);
			border-radius: 12px;
		}
	}
}

/* 与私信 XMessage 一致：定位后整行背景闪烁一次 */
@keyframes highlightBlink {
	0% {
		background-color: transparent;
	}
	5% {
		background-color: var(--MI_THEME-accentedBg);
	}
	95% {
		background-color: var(--MI_THEME-accentedBg);
	}
	100% {
		background-color: transparent;
	}
}

.avatar {
	display: block;
	width: 50px;
	height: 50px;

	&.useSticky {
		position: sticky;
		top: calc(16px + var(--MI-stickyTop, 0px));
	}
}

.assistantAvatar {
	flex-shrink: 0;
}

.assistantImg {
	width: 50px;
	height: 50px;
	border-radius: 999px;
	object-fit: cover;
	display: block;
}

.assistantFallback {
	width: 50px;
	height: 50px;
	border-radius: 999px;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--MI_THEME-panel);
	border: solid 1px var(--MI_THEME-divider);
	color: var(--MI_THEME-fg);
	font-size: 1.35em;
}

@container (max-width: 450px) {
	.root {
		&.isMe {
			.avatar {
				display: none;
			}
		}
	}

	.avatar {
		width: 42px;
		height: 42px;
	}

	.assistantImg,
	.assistantFallback {
		width: 42px;
		height: 42px;
	}

	.fukidashi {
		font-size: 90%;
	}
}

.body {
	margin: 0 12px;
	min-width: 0;
}

.header {
	min-height: 4px;
	font-size: 80%;
}

.fukidashi {
	text-align: left;
}

.drawFukidashi {
	width: 328px;
	max-width: 100%;
	box-sizing: border-box;
}

/* 附图消息不应由短文本决定宽度；媒体列表会继续按图片比例及自身高度上限渲染。 */
.imageFukidashi {
	width: 328px;
	max-width: 100%;
	box-sizing: border-box;
}

.drawSegmentContent {
	width: 300px;
	max-width: 100%;
	box-sizing: border-box;
}

.segmentStack {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
}

.isMe .segmentStack {
	align-items: flex-end;
}

/* GFM（marked）渲染：仅此处 v-html，样式用 :deep 作用于 sanitize 后的子节点 */
.mdRoot {
	max-width: 100%;
	font-size: 0.95em;
	line-height: 1.45;
	word-break: break-word;

	& :global(p) {
		margin: 0.35em 0;

		&:first-child {
			margin-top: 0;
		}

		&:last-child {
			margin-bottom: 0;
		}
	}

	& :global(h1),
	& :global(h2),
	& :global(h3),
	& :global(h4),
	& :global(h5),
	& :global(h6) {
		margin: 0.5em 0 0.25em;
		font-weight: 700;
		line-height: 1.25;

		&:first-child {
			margin-top: 0;
		}
	}

	& :global(h1) { font-size: 1.25em; }
	& :global(h2) { font-size: 1.15em; }
	& :global(h3) { font-size: 1.08em; }

	& :global(ul),
	& :global(ol) {
		margin: 0.35em 0;
		padding-left: 1.35em;
	}

	& :global(li) {
		margin: 0.15em 0;
	}

	& :global(blockquote) {
		margin: 0.35em 0;
		padding: 0.2em 0 0.2em 0.65em;
		border-left: 3px solid var(--MI_THEME-divider);
		color: var(--MI_THEME-fgTransparentWeak);
	}

	& :global(hr) {
		margin: 0.6em 0;
		border: none;
		border-top: 1px solid var(--MI_THEME-divider);
	}

	& :global(pre) {
		margin: 0.4em 0;
		padding: 0.5em 0.65em;
		overflow-x: auto;
		border-radius: 6px;
		background: color-mix(in srgb, var(--MI_THEME-panel) 92%, var(--MI_THEME-fg));
		font-size: 0.88em;
	}

	& :global(code) {
		padding: 0.1em 0.35em;
		border-radius: 4px;
		background: color-mix(in srgb, var(--MI_THEME-panel) 88%, var(--MI_THEME-fg));
		font-size: 0.9em;
	}

	& :global(pre code) {
		padding: 0;
		background: transparent;
		font-size: inherit;
	}

	& :global(a) {
		color: var(--MI_THEME-link);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	& :global(table) {
		margin: 0.4em 0;
		width: 100%;
		border-collapse: collapse;
		font-size: 0.92em;
	}

	& :global(th),
	& :global(td) {
		border: 1px solid var(--MI_THEME-divider);
		padding: 0.25em 0.45em;
	}

	& :global(th) {
		background: color-mix(in srgb, var(--MI_THEME-panel) 80%, transparent);
	}

	& :global(img) {
		max-width: 100%;
		height: auto;
		vertical-align: middle;
		border-radius: 4px;
	}

	& :global(input[type="checkbox"]) {
		margin-right: 0.35em;
		vertical-align: middle;
		pointer-events: none;
	}
}

.footer {
	display: flex;
	flex-direction: row;
	gap: 0.5em;
	margin-top: 4px;
	font-size: 75%;
}

.proactiveScheduleActionSummary {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.35em;
	margin-top: 0.45em;
	color: color(from var(--MI_THEME-fg) srgb r g b / 0.58);
	font-size: 0.78em;
	line-height: 1.35;

	> i {
		flex: 0 0 auto;
	}
}

.proactiveScheduleActionFailed {
	padding-left: 0.45em;
	border-left: 1px solid color(from var(--MI_THEME-error) srgb r g b / 0.42);
	color: var(--MI_THEME-error);
	font-weight: 700;
	white-space: nowrap;
}

.attachedMedia {
	margin-bottom: 8px;
}

.time {
	opacity: 0.5;
}

.drawCard {
	position: relative;
	margin: 0.5em 0;
	width: min(100%, 300px);
	overflow: hidden;
	border-radius: 8px;
	border: solid 1px var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 92%, var(--MI_THEME-bg));
}

/* 全站/角色表情包统一贴纸展示：统一高度、宽度按原始比例，块级排布（自动独占一行；
   分段模式下独占一行的表情包自然成为独立气泡） */
.stickerWrap {
	display: flex;
	align-items: center;
	margin: 0.5em 0;
}

.stickerImg {
	height: 96px;
	width: auto;
	max-width: 100%;
	border-radius: 8px;
}

/* 全站表情贴纸：复用 MkCustomEmoji（组件内部按 2em 定高、宽度随原始比例）。
   通过自身字号把 2em 抬到 96px，与角色贴纸同尺寸；class 会透传到组件根元素 */
.stickerEmoji {
	font-size: 48px;
	max-width: 100%;

	/* MkCustomEmoji 根样式自带 :hover scale(1.2)（为行内小表情设计的反馈），
	   96px 贴纸放大后会被气泡裁切；双写类名提高优先级以覆盖同特异性的组件内规则 */
	&.stickerEmoji:hover {
		transform: none;
	}
}

.stickerMissing {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	font-size: 0.85em;
	opacity: 0.7;
}

.drawCardHead {
	position: absolute;
	top: 8px;
	right: 8px;
	left: 8px;
	z-index: 1;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	pointer-events: none;

	> span {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-height: 28px;
		padding: 0 10px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--MI_THEME-panel) 88%, #000);
		color: var(--MI_THEME-fg);
		font-size: 0.82em;
		font-weight: 700;
		box-shadow: 0 6px 18px color-mix(in srgb, #000 20%, transparent);
	}
}

.drawRetry {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 30px;
	height: 30px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, #000);
	color: var(--MI_THEME-fg);
	box-shadow: 0 6px 18px color-mix(in srgb, #000 20%, transparent);
	pointer-events: auto;

	&:disabled {
		opacity: 0.5;
		cursor: wait;
	}
}

.drawImageWrap {
	display: block;
	max-width: min(100%, 300px);
	background: var(--MI_THEME-panel);
}

.drawMediaList {
	width: 100%;
}

.drawImage {
	display: block;
	width: 100%;
	max-height: 220px;
	object-fit: contain;
	background: var(--MI_THEME-panel);
}

.drawPending {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-direction: column;
	gap: 10px;
	min-height: 180px;
	padding: 52px 18px 24px;
	color: var(--MI_THEME-fgTransparentWeak);
	text-align: center;

	> i {
		font-size: 1.7em;
		color: var(--MI_THEME-accent);
	}
}

.drawManual {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-direction: column;
	gap: 10px;
	min-height: 180px;
	padding: 52px 18px 24px;
	color: var(--MI_THEME-fgTransparentWeak);
	text-align: center;
}

.drawManualIcon {
	font-size: 1.7em;
	color: var(--MI_THEME-accent);
}

.drawManualText {
	font-size: 0.9em;
	line-height: 1.45;
}

.drawManualBtn {
	margin-top: 4px;
}

.drawErrorDiagnostic {
	max-width: 100%;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.85em;
	line-height: 1.45;
	white-space: pre-wrap;
	word-break: break-word;
}

.segmentEnterActive,
.segmentMove {
	transition: opacity 0.22s cubic-bezier(0,.5,.5,1), transform 0.22s cubic-bezier(0,.5,.5,1) !important;
}

.segmentEnterFrom {
	opacity: 0;
	transform: translateY(12px) scale(0.985);
}
</style>
