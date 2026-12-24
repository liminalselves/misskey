<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div
	v-if="message.role === 'system'"
	ref="messageRoot"
	:class="[$style.systemRoot, { [$style.highlighted]: highlighted, [$style.clickable]: isSearchResult }]"
	:data-message-id="message.id"
	@click="onSearchResultClick"
>
	<span
		:class="$style.systemText"
		data-agent-search-text
		v-html="systemHtml"
	></span>
	<div :class="$style.systemFooter" @click.stop>
		<button class="_textButton" style="color: currentColor;" @pointerdown.stop @click.stop="showMenu"><i class="ti ti-dots-circle-horizontal"></i></button>
		<MkTime :class="$style.systemTime" :time="message.createdAt"/>
	</div>
</div>
<div
	v-else
	ref="messageRoot"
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
						<div v-if="part.type === 'text'" data-agent-search-text v-html="part.html"></div>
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
						<div
							v-else
							:class="[
								$style.drawCard,
								drawCardState(part.index) === 'failed' ? $style.drawCardFailed : null,
								drawCardState(part.index) === 'warn' ? $style.drawCardWarn : null,
								drawCardState(part.index) === 'muted' ? $style.drawCardMuted : null,
							]"
						>
							<div
								:class="[
									$style.drawCardHead,
									isDrawImageShown(part.index) ? $style.drawCardHeadOverlay : $style.drawCardHeadInline,
								]"
							>
								<span :class="isDrawImageShown(part.index) ? $style.drawBadgeOverlay : $style.drawBadgeInline">
									<i class="ti ti-brush"></i> 配图
								</span>
								<div :class="$style.drawCardActions">
									<div v-if="drawHistoryState(part.index).items.length > 1" :class="[$style.drawHistoryNav, !isDrawImageShown(part.index) ? $style.drawChromeFlat : null]">
										<button
											class="_button"
											:class="$style.drawMiniBtn"
											title="上一版本"
											:disabled="drawHistoryState(part.index).cursor <= 0"
											@click.stop="stepDrawHistory(part.index, -1)"
										>
											<i class="ti ti-chevron-left"></i>
										</button>
										<span :class="$style.drawHistoryLabel">{{ drawHistoryState(part.index).cursor + 1 }}/{{ drawHistoryState(part.index).items.length }}</span>
										<button
											class="_button"
											:class="$style.drawMiniBtn"
											title="下一版本"
											:disabled="drawHistoryState(part.index).cursor >= drawHistoryState(part.index).items.length - 1"
											@click.stop="stepDrawHistory(part.index, 1)"
										>
											<i class="ti ti-chevron-right"></i>
										</button>
									</div>
									<button
										v-if="!isSearchResult && !statusCheckFailed[part.index] && !isManualPending(part.index) && drawState(part.index) && drawHistoryState(part.index).items.length <= 1"
										class="_button"
										:class="[$style.drawRetry, !isDrawImageShown(part.index) ? $style.drawChromeFlat : null]"
										title="历史版本"
										:disabled="drawHistoryState(part.index).loading"
										@click.stop="loadDrawHistory(part.index, true)"
									>
										<i class="ti ti-history"></i>
									</button>
									<button
										v-if="!review && !isSearchResult && !statusCheckFailed[part.index] && !isManualPending(part.index) && drawState(part.index)?.status === 'generating'"
										class="_button"
										:class="[$style.drawRetry, !isDrawImageShown(part.index) ? $style.drawChromeFlat : null]"
										title="取消生成"
										:disabled="drawCancelling[part.index] === true"
										@click.stop="cancelDraw(part.index)"
									>
										<i class="ti ti-player-stop-filled"></i>
									</button>
									<button
										v-if="!review && !isSearchResult && !statusCheckFailed[part.index] && !isManualPending(part.index) && drawState(part.index)?.status !== 'generating' && drawState(part.index)?.status !== 'failed'"
										class="_button"
										:class="[$style.drawRetry, !isDrawImageShown(part.index) ? $style.drawChromeFlat : null]"
										title="编辑提示词并重绘"
										@click.stop="openEditPromptAndRegenerate(part.index, part.tag, part.size)"
									>
										<i class="ti ti-pencil"></i>
									</button>
									<button
										v-if="!review && !isSearchResult && !statusCheckFailed[part.index] && !isManualPending(part.index) && drawState(part.index)?.status !== 'failed'"
										class="_button"
										:class="[$style.drawRetry, !isDrawImageShown(part.index) ? $style.drawChromeFlat : null]"
										:title="drawState(part.index)?.status === 'generating' ? '生成中' : '重新生成'"
										:disabled="drawState(part.index)?.status === 'generating'"
										@click.stop="regenerateDraw(part.index)"
									>
										<i class="ti ti-refresh"></i>
									</button>
								</div>
							</div>
							<div v-if="isDrawImageShown(part.index)" :class="$style.drawImageWrap">
								<MkMediaList v-if="drawFileList(part.index).length > 0" :key="drawState(part.index)?.fileId ?? part.index" :class="$style.drawMediaList" :mediaList="drawFileList(part.index)"/>
								<img v-else :src="drawState(part.index)?.url ?? ''" :class="$style.drawImage" alt="配图"/>
							</div>
							<div v-else-if="isManualPending(part.index)" :class="$style.drawManual">
								<div :class="[$style.drawIconBadge, $style.drawIconAccent]">
									<i class="ti ti-brush"></i>
								</div>
								<span :class="$style.drawManualText">{{ i18n.ts._agents.imageDrawManualPending }}</span>
								<MkButton v-if="!review && !isSearchResult" rounded small primary :class="$style.drawManualBtn" @click.stop="manualGenerate(part.index)">
									{{ i18n.ts._agents.imageDrawManualGenerate }}
								</MkButton>
							</div>
							<div v-else-if="!statusCheckFailed[part.index] && drawState(part.index)?.status === 'failed'" :class="$style.drawFailedBody">
								<div
									:class="[
										$style.drawIconBadge,
										drawErrorTone(drawState(part.index)?.errorCode ?? null) === 'warn'
											? $style.drawIconWarn
											: drawErrorTone(drawState(part.index)?.errorCode ?? null) === 'muted'
												? $style.drawIconMuted
												: $style.drawIconError,
									]"
								>
									<i :class="drawErrorIcon(drawState(part.index)?.errorCode ?? null)"></i>
								</div>
								<div :class="$style.drawFailedCopy">
									<div :class="$style.drawFailedTitle">{{ drawErrorMeta(drawState(part.index)?.errorCode ?? null).title }}</div>
									<div :class="$style.drawFailedDesc">{{ drawErrorMeta(drawState(part.index)?.errorCode ?? null).desc }}</div>
								</div>
								<div v-if="!review && !isSearchResult" :class="$style.drawErrorActions">
									<MkButton
										v-if="drawErrorAction(drawState(part.index)?.errorCode ?? null) === 'retry'"
										rounded small primary
										@click.stop="regenerateDraw(part.index)"
									>
										<i class="ti ti-refresh"></i> 重试
									</MkButton>
									<MkButton
										v-if="drawErrorAction(drawState(part.index)?.errorCode ?? null) === 'retry'"
										rounded small
										@click.stop="openEditPromptAndRegenerate(part.index, part.tag, part.size)"
									>
										<i class="ti ti-pencil"></i> 改词
									</MkButton>
									<MkButton
										v-else-if="drawErrorAction(drawState(part.index)?.errorCode ?? null) === 'editPrompt'"
										rounded small primary
										@click.stop="openEditPromptAndRegenerate(part.index, part.tag, part.size)"
									>
										<i class="ti ti-pencil"></i> 修改提示词重绘
									</MkButton>
									<MkButton
										v-else-if="drawErrorAction(drawState(part.index)?.errorCode ?? null) === 'switchModel'"
										rounded small primary
										@click.stop="emit('openImageSettings')"
									>
										<i class="ti ti-adjustments"></i> 切换生图设置
									</MkButton>
									<MkA
										v-else-if="drawErrorAction(drawState(part.index)?.errorCode ?? null) === 'cleanupDrive'"
										to="/my/drive"
										:class="$style.drawActionLink"
										@click.stop
									>
										<i class="ti ti-folder"></i> 前往清理网盘
									</MkA>
								</div>
								<details v-if="drawErrorDiagnosticInfo(part.index)" :class="$style.drawDiagDetails" @click.stop>
									<summary :class="$style.drawDiagSummary">
										<span>技术详情</span>
										<i class="ti ti-chevron-down"></i>
									</summary>
									<div :class="$style.drawDiagPanel">
										<code :class="$style.drawDiagCode">{{ drawErrorDiagnosticInfo(part.index)?.code }}</code>
										<div v-if="drawErrorDiagnosticInfo(part.index)?.detail" :class="$style.drawDiagText">
											{{ drawErrorDiagnosticInfo(part.index)?.detail }}
										</div>
									</div>
								</details>
							</div>
							<div v-else :class="$style.drawPending">
								<MkLoading v-if="!statusCheckFailed[part.index] && (!drawState(part.index) || drawState(part.index)?.status === 'generating' || drawState(part.index)?.status === 'pending')"/>
								<div
									v-else-if="isDrawBlocked(part.index)"
									:class="[$style.drawIconBadge, $style.drawIconError]"
								>
									<i class="ti ti-ban"></i>
								</div>
								<div v-else :class="[$style.drawIconBadge, $style.drawIconMuted]">
									<i class="ti ti-alert-circle"></i>
								</div>
								<span :class="$style.drawPendingText">{{ drawStatusText(part.index) }}</span>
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
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, useTemplateRef, watch } from 'vue';
import { clearSearchHighlightsInElement, highlightSearchTextInElement } from '@/utility/chat-locate.js';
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
	highlightQuery?: string;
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
	/** 来自主通道 agentImageGenerationUpdated 的最新状态推送信号 */
	drawUpdateSignal?: {
		messageId: string | null;
		placeholderIndex: number;
		generationId: string;
		status: string;
		seq: number;
	} | null;
}>();

const emit = defineEmits<{
	(e: 'navigate', messageId: string): void;
	(e: 'deleted', messageId: string): void;
	(e: 'editRequested', payload: { id: string; role: string; content: string }): void;
	(e: 'rollbackRequested', payload: { id: string; content: string }): void;
	(e: 'openImageSettings'): void;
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
/** 生成中占位符的已用秒数（用于前端即时进度反馈） */
const drawElapsedSeconds = reactive<Record<number, number>>({});
/** 正在请求取消的占位符索引 */
const drawCancelling = reactive<Record<number, boolean>>({});
/** 占位符历史版本状态（按需加载） */
type DrawHistoryState = { loading: boolean; items: DrawResult[]; cursor: number };
const drawHistories = reactive<Record<number, DrawHistoryState | undefined>>({});
const drawPollTimers = new Map<number, number>();
const drawElapsedTimers = new Map<number, number>();
const drawStartedAt = new Map<number, number>();
const drawPollInFlight = new Set<number>();

function drawHistoryState(index: number): DrawHistoryState {
	return drawHistories[index] ?? { loading: false, items: [], cursor: 0 };
}

function stopDrawPolling(index?: number) {
	if (index != null) {
		const pollId = drawPollTimers.get(index);
		if (pollId != null) {
			window.clearTimeout(pollId);
			drawPollTimers.delete(index);
		}
		const elapsedId = drawElapsedTimers.get(index);
		if (elapsedId != null) {
			window.clearInterval(elapsedId);
			drawElapsedTimers.delete(index);
		}
		drawStartedAt.delete(index);
		drawPollInFlight.delete(index);
		delete drawElapsedSeconds[index];
		return;
	}
	for (const id of drawPollTimers.values()) window.clearTimeout(id);
	drawPollTimers.clear();
	for (const id of drawElapsedTimers.values()) window.clearInterval(id);
	drawElapsedTimers.clear();
	drawStartedAt.clear();
	drawPollInFlight.clear();
	for (const key of Object.keys(drawElapsedSeconds)) delete drawElapsedSeconds[Number(key)];
}

function ensureDrawTracking(index: number) {
	const current = drawResults[index];
	if (!current || (current.status !== 'generating' && current.status !== 'pending')) {
		stopDrawPolling(index);
		return;
	}
	if (!drawStartedAt.has(index)) {
		drawStartedAt.set(index, Date.now());
		drawElapsedSeconds[index] = 0;
	}
	if (!drawElapsedTimers.has(index)) {
		const id = window.setInterval(() => {
			const started = drawStartedAt.get(index);
			if (started != null) drawElapsedSeconds[index] = Math.max(0, Math.floor((Date.now() - started) / 1000));
		}, 1000);
		drawElapsedTimers.set(index, id);
	}
	if (!drawPollTimers.has(index)) {
		const token = drawCheckGeneration;
		const timerId = window.setTimeout(() => {
			drawPollTimers.delete(index);
			if (token !== drawCheckGeneration) return;
			void pollDrawStatus(index);
		}, 2000);
		drawPollTimers.set(index, timerId);
	}
}

async function pollDrawStatus(index: number) {
	if (drawPollInFlight.has(index)) return;
	const token = drawCheckGeneration;
	drawPollInFlight.add(index);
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
		if (call == null) return;
		const res = await misskeyApi(
			call.endpoint as Parameters<typeof misskeyApi>[0],
			call.data as any,
		) as DrawResult | null;
		if (token !== drawCheckGeneration) return;
		if (!res) {
			stopDrawPolling(index);
			return;
		}
		drawResults[index] = res;
		if (res.status === 'generating' || res.status === 'pending') {
			ensureDrawTracking(index);
		} else {
			stopDrawPolling(index);
			if (drawHistories[index]?.items.length) void loadDrawHistory(index, false);
		}
	} catch {
		if (token === drawCheckGeneration) ensureDrawTracking(index);
	} finally {
		drawPollInFlight.delete(index);
	}
}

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

function isDrawImageShown(index: number): boolean {
	const s = drawState(index);
	return s?.status === 'succeeded' && Boolean(s.url) && !isDrawBlocked(index);
}

type DrawErrorTone = 'error' | 'warn' | 'muted';

function drawErrorTone(code: string | null): DrawErrorTone {
	switch (code) {
		case 'AGENT_IMAGE_TIMEOUT':
		case 'AGENT_IMAGE_RATE_LIMITED':
		case 'AGENT_IMAGE_CONTENT_BLOCKED':
		case 'AGENT_IMAGE_PROMPT_AUDIT_BLOCKED':
		case 'AGENT_IMAGE_NO_FREE_DRIVE_SPACE':
		case 'AGENT_IMAGE_INSUFFICIENT_CREDIT':
		case 'AGENT_TOO_MANY_INFLIGHT_CALLS':
		case 'AGENT_IMAGE_GENERATION_INTERRUPTED':
			return 'warn';
		case 'AGENT_IMAGE_CANCELLED':
		case 'AGENT_IMAGE_MODEL_UNAVAILABLE':
		case 'NO_SUCH_AGENT_IMAGE_MODEL':
		case 'AGENT_IMAGE_DISABLED':
		case 'AGENT_IMAGE_NOT_CONFIGURED':
			return 'muted';
		default:
			return 'error';
	}
}

function drawCardState(index: number): 'normal' | 'failed' | 'warn' | 'muted' {
	if (statusCheckFailed[index]) return 'muted';
	const s = drawState(index);
	if (isDrawBlocked(index)) return 'failed';
	if (s?.status !== 'failed') return 'normal';
	const tone = drawErrorTone(s.errorCode);
	return tone === 'warn' ? 'warn' : tone === 'muted' ? 'muted' : 'failed';
}

function drawErrorIcon(code: string | null): string {
	switch (code) {
		case 'AGENT_IMAGE_TIMEOUT': return 'ti ti-clock-exclamation';
		case 'AGENT_IMAGE_RATE_LIMITED':
		case 'AGENT_TOO_MANY_INFLIGHT_CALLS': return 'ti ti-hourglass-high';
		case 'AGENT_IMAGE_CONTENT_BLOCKED':
		case 'AGENT_IMAGE_PROMPT_AUDIT_BLOCKED': return 'ti ti-shield-off';
		case 'AGENT_IMAGE_CANCELLED': return 'ti ti-player-stop';
		case 'AGENT_IMAGE_NO_FREE_DRIVE_SPACE': return 'ti ti-database-off';
		case 'AGENT_IMAGE_INSUFFICIENT_CREDIT': return 'ti ti-coin-off';
		case 'AGENT_IMAGE_MODEL_UNAVAILABLE':
		case 'NO_SUCH_AGENT_IMAGE_MODEL':
		case 'AGENT_IMAGE_DISABLED':
		case 'AGENT_IMAGE_NOT_CONFIGURED': return 'ti ti-photo-off';
		case 'AGENT_IMAGE_GENERATION_INTERRUPTED': return 'ti ti-bolt-off';
		default: return 'ti ti-photo-x';
	}
}

function drawErrorMeta(code: string | null): { title: string; desc: string } {
	switch (code) {
		case 'AGENT_IMAGE_MODEL_UNAVAILABLE':
		case 'NO_SUCH_AGENT_IMAGE_MODEL':
			return { title: '模型已下架', desc: '当前会话所选生图模型不可用，请重新选择' };
		case 'AGENT_IMAGE_DISABLED':
			return { title: '生图未开启', desc: '请先开启或配置会话生图模型' };
		case 'AGENT_IMAGE_NOT_CONFIGURED':
			return { title: '生图未配置', desc: '服务尚未完成生图参数配置' };
		case 'AGENT_IMAGE_TIMEOUT':
			return { title: '生图请求超时', desc: '上游响应较慢，可重试或微调提示词' };
		case 'AGENT_IMAGE_RATE_LIMITED':
			return { title: '服务触发限流', desc: '当前请求过于频繁，请稍后重试' };
		case 'AGENT_IMAGE_CONTENT_BLOCKED':
		case 'AGENT_IMAGE_PROMPT_AUDIT_BLOCKED':
			return { title: '内容被安全拦截', desc: '提示词或生成结果未通过安全校验' };
		case 'AGENT_IMAGE_CANCELLED':
			return { title: '已取消生成', desc: '可以随时重新生成或修改提示词' };
		case 'AGENT_IMAGE_NO_FREE_DRIVE_SPACE':
			return { title: '网盘空间不足', desc: '清理旧文件后再重新生成即可保存' };
		case 'AGENT_IMAGE_MAX_FILE_SIZE_EXCEEDED':
			return { title: '图片体积过大', desc: '超出账号允许的单文件上限' };
		case 'AGENT_IMAGE_UNALLOWED_FILE_TYPE':
			return { title: '图片格式不支持', desc: '当前账号不允许保存该图片类型' };
		case 'AGENT_IMAGE_INSUFFICIENT_CREDIT':
			return { title: '智能体额度不足', desc: '额度不足以支付本次生图消耗' };
		case 'AGENT_TOO_MANY_INFLIGHT_CALLS':
			return { title: '请求排队拥挤', desc: '已有多个请求正在处理，请稍后重试' };
		case 'AGENT_IMAGE_GENERATION_INTERRUPTED':
			return { title: '生成已中断', desc: '任务超时或服务重启，可点击重试' };
		case 'AGENT_IMAGE_UPSTREAM_FAILED':
		case 'AGENT_IMAGE_FAILED':
			return { title: '生图服务暂不可用', desc: '上游返回异常，可稍后重试或改词' };
		default:
			return { title: '图片生成失败', desc: '请稍后重试或查看下方技术详情' };
	}
}

function drawErrorDiagnosticInfo(index: number): { code: string; detail: string | null } | null {
	const state = drawState(index);
	if (state?.status !== 'failed') return null;
	if (state.errorCode === 'AGENT_IMAGE_CANCELLED' && !state.errorMessage?.trim()) return null;
	return {
		code: state.errorCode?.trim() || 'AGENT_IMAGE_FAILED',
		detail: state.errorMessage?.trim() || null,
	};
}

function drawErrorAction(code: string | null): 'retry' | 'editPrompt' | 'switchModel' | 'cleanupDrive' | null {
	switch (code) {
		case 'AGENT_IMAGE_MODEL_UNAVAILABLE':
		case 'NO_SUCH_AGENT_IMAGE_MODEL':
		case 'AGENT_IMAGE_DISABLED':
		case 'AGENT_IMAGE_INSUFFICIENT_CREDIT':
			return 'switchModel';
		case 'AGENT_IMAGE_CONTENT_BLOCKED':
		case 'AGENT_IMAGE_PROMPT_AUDIT_BLOCKED':
			return 'editPrompt';
		case 'AGENT_IMAGE_NO_FREE_DRIVE_SPACE':
			return 'cleanupDrive';
		case 'AGENT_IMAGE_TIMEOUT':
		case 'AGENT_IMAGE_RATE_LIMITED':
		case 'AGENT_IMAGE_CANCELLED':
		case 'AGENT_IMAGE_UPSTREAM_FAILED':
		case 'AGENT_IMAGE_FAILED':
		case 'AGENT_IMAGE_GENERATION_INTERRUPTED':
		case 'AGENT_TOO_MANY_INFLIGHT_CALLS':
			return 'retry';
		default:
			return 'retry';
	}
}

function drawStatusText(index: number): string {
	if (statusCheckFailed[index]) return '图片状态读取失败';
	const s = drawState(index);
	if (!s || s.status === 'pending' || s.status === 'generating') {
		const elapsed = drawElapsedSeconds[index];
		return elapsed != null && elapsed > 0 ? `图片生成中... ${elapsed}s` : '图片生成中...';
	}
	if (isDrawBlocked(index)) return '图片已被审核封禁';
	if (s.status === 'auto_cleaned') return '图片已自动清理';
	if (s.status === 'deleted') return '图片已删除';
	if (s.status === 'failed') return drawErrorMeta(s.errorCode).title;
	return '图片生成中...';
}

async function generateDraw(
	index: number,
	regenerate = false,
	overrides?: { tagOverride?: string; sizeOverride?: 'portrait' | 'landscape' | 'square' },
) {
	if (props.review || props.isSearchResult) return;
	const current = drawResults[index];
	if (!regenerate && !shouldRefreshDrawState(current)) return;
	stopDrawPolling(index);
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
		tag: overrides?.tagOverride ?? current?.tag ?? '',
		size: overrides?.sizeOverride ?? current?.size ?? 'portrait',
		isBlocked: false,
	};
	ensureDrawTracking(index);
	try {
		const regenerationOfId = regenerate && current?.id && !current.id.includes(':') ? current.id : null;
		const payload: Record<string, unknown> = {
			sessionId: props.sessionId,
			messageId: props.message.id,
			placeholderIndex: index,
			regenerate,
			regenerationOfId,
			async: true,
		};
		if (regenerate && overrides?.tagOverride != null && overrides.tagOverride.trim() !== '') {
			payload.tagOverride = overrides.tagOverride.trim();
		}
		if (regenerate && overrides?.sizeOverride != null) {
			payload.sizeOverride = overrides.sizeOverride;
		}
		const res = await misskeyApi(
			'agents/images/generate-placeholder' as Parameters<typeof misskeyApi>[0],
			payload as any,
		) as DrawResult;
		drawResults[index] = res;
		if (res.status === 'generating' || res.status === 'pending') {
			ensureDrawTracking(index);
		} else {
			stopDrawPolling(index);
			if (regenerate && drawHistories[index]?.items.length) void loadDrawHistory(index, false);
		}
	} catch (e) {
		stopDrawPolling(index);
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

async function cancelDraw(index: number) {
	if (props.review || props.isSearchResult) return;
	const current = drawResults[index];
	if (!current || (current.status !== 'generating' && current.status !== 'pending')) return;
	drawCancelling[index] = true;
	try {
		const res = await misskeyApi(
			'agents/images/cancel-placeholder' as Parameters<typeof misskeyApi>[0],
			{
				sessionId: props.sessionId,
				messageId: props.message.id,
				placeholderIndex: index,
				generationId: current.id && !current.id.includes(':') ? current.id : null,
			} as any,
		) as DrawResult | null;
		stopDrawPolling(index);
		if (res) drawResults[index] = res;
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		delete drawCancelling[index];
	}
}

async function loadDrawHistory(index: number, notifyIfSingle: boolean) {
	if (!drawHistories[index]) {
		drawHistories[index] = { loading: false, items: [], cursor: 0 };
	}
	const state = drawHistories[index]!;
	if (state.loading) return;
	state.loading = true;
	const token = drawCheckGeneration;
	try {
		const endpoint = 'agents/images/placeholder-history';
		const data = {
			sessionId: props.sessionId,
			messageId: props.message.id,
			placeholderIndex: index,
			limit: 20,
		};
		const call = props.review
			? resolveAgentSessionReviewCall(endpoint, data, props.sessionId)
			: { endpoint, data };
		if (call == null) return;
		const res = await misskeyApi(
			call.endpoint as Parameters<typeof misskeyApi>[0],
			call.data as any,
		) as { total: number; items: DrawResult[] };
		if (token !== drawCheckGeneration) return;
		const chronological = [...(res.items ?? [])].reverse();
		state.items = chronological;
		state.cursor = Math.max(0, chronological.length - 1);
		if (chronological.length > 0) {
			const selected = chronological[state.cursor];
			if (selected && selected.status !== 'generating') {
				drawResults[index] = selected;
			}
		}
		if (notifyIfSingle && chronological.length <= 1) {
			os.toast('暂无更多历史版本');
		}
	} catch (e) {
		if (notifyIfSingle) os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		state.loading = false;
	}
}

function stepDrawHistory(index: number, delta: number) {
	const state = drawHistories[index];
	if (!state || state.items.length === 0) return;
	const next = Math.max(0, Math.min(state.items.length - 1, state.cursor + delta));
	state.cursor = next;
	const item = state.items[next];
	if (item) drawResults[index] = item;
}

async function openEditPromptAndRegenerate(
	index: number,
	fallbackTag: string,
	fallbackSize: 'portrait' | 'landscape' | 'square',
) {
	if (props.review || props.isSearchResult) return;
	const current = drawResults[index];
	const { canceled, result } = await os.form('编辑提示词并重绘', {
		tag: {
			type: 'string',
			label: '提示词 (Tag)',
			multiline: true,
			default: current?.tag || fallbackTag,
			required: true,
		},
		size: {
			type: 'enum',
			label: '尺寸',
			enum: [
				{ label: '竖图 (portrait)', value: 'portrait' },
				{ label: '横图 (landscape)', value: 'landscape' },
				{ label: '方图 (square)', value: 'square' },
			],
			default: current?.size || fallbackSize,
		},
	});
	if (canceled) return;
	const tagOverride = String(result.tag ?? '').trim();
	if (tagOverride === '') return;
	const sizeOverride = result.size === 'landscape' || result.size === 'square' || result.size === 'portrait'
		? result.size
		: fallbackSize;
	void generateDraw(index, true, { tagOverride, sizeOverride });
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
			if (res.status === 'generating' || res.status === 'pending') {
				ensureDrawTracking(index);
			}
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
onUnmounted(() => {
	drawCheckGeneration++;
	stopDrawPolling();
	clearSearchHighlights();
});

const messageRootRef = useTemplateRef('messageRoot');

function clearSearchHighlights() {
	const root = messageRootRef.value;
	if (!root) return;
	for (const el of root.querySelectorAll<HTMLElement>('[data-agent-search-text]')) {
		clearSearchHighlightsInElement(el);
	}
}

function applySearchHighlights() {
	const root = messageRootRef.value;
	if (!root) return;
	const q = props.highlightQuery?.trim() ?? '';
	for (const el of root.querySelectorAll<HTMLElement>('[data-agent-search-text]')) {
		if (q === '') {
			clearSearchHighlightsInElement(el);
		} else {
			highlightSearchTextInElement(el, q);
		}
	}
}

watch(
	[() => props.highlightQuery, () => props.message.content, () => props.message.role, messageRootRef],
	async () => {
		if (!props.highlightQuery?.trim()) {
			clearSearchHighlights();
			return;
		}
		await nextTick();
		applySearchHighlights();
	},
	{ immediate: true },
);
watch(() => props.drawUpdateSignal?.seq, () => {
	const signal = props.drawUpdateSignal;
	if (!signal || signal.messageId !== props.message.id) return;
	if (drawResults[signal.placeholderIndex] != null || statusChecking[signal.placeholderIndex]) {
		void pollDrawStatus(signal.placeholderIndex);
	}
});
watch(() => `${props.message.id}:${props.message.content}`, () => {
	drawCheckGeneration++;
	stopDrawPolling();
	for (const key of Object.keys(statusChecking)) delete statusChecking[Number(key)];
	for (const key of Object.keys(statusCheckFailed)) delete statusCheckFailed[Number(key)];
	for (const key of Object.keys(drawResults)) delete drawResults[Number(key)];
	for (const key of Object.keys(manualPending)) delete manualPending[Number(key)];
	for (const key of Object.keys(drawHistories)) delete drawHistories[Number(key)];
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
	position: relative;
	isolation: isolate;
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

	&::after {
		content: '';
		position: absolute;
		inset: -4px -8px;
		border-radius: 12px;
		background-color: var(--MI_THEME-accentedBg);
		box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--MI_THEME-accent) 42%, transparent);
		opacity: 0;
		pointer-events: none;
		z-index: -1;
	}

	&.highlighted {
		opacity: 1;

		&::after {
			animation: highlightPulse 1.6s ease-out 1 forwards;
		}
	}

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

	:global(mark[data-chat-search-mark]) {
		background: color-mix(in srgb, var(--MI_THEME-accent) 26%, transparent);
		color: inherit;
		border-radius: 4px;
		padding: 0 3px;
		box-shadow: inset 0 -1.5px 0 color-mix(in srgb, var(--MI_THEME-accent) 65%, transparent);
		font-weight: 600;
	}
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
	isolation: isolate;
	display: flex;

	&::after {
		content: '';
		position: absolute;
		inset: -5px -8px;
		border-radius: 12px;
		background-color: var(--MI_THEME-accentedBg);
		box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--MI_THEME-accent) 42%, transparent);
		opacity: 0;
		pointer-events: none;
		z-index: -1;
	}

	&.isMe {
		flex-direction: row-reverse;
		text-align: right;

		.footer {
			flex-direction: row-reverse;
		}
	}

	&.highlighted::after {
		animation: highlightPulse 1.6s ease-out 1 forwards;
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

/* 与私信 XMessage 一致：仅驱动 ::after 透明度，避免布局抖动与闪断 */
@keyframes highlightPulse {
	0% {
		opacity: 0;
	}
	12% {
		opacity: 1;
	}
	32% {
		opacity: 0.55;
	}
	52% {
		opacity: 1;
	}
	100% {
		opacity: 0;
	}
}

@media (prefers-reduced-motion: reduce) {
	.root.highlighted::after,
	.systemRoot.highlighted::after {
		animation: highlightFade 1.6s ease-out 1 forwards;
	}
}

@keyframes highlightFade {
	0% {
		opacity: 0;
	}
	15%, 75% {
		opacity: 1;
	}
	100% {
		opacity: 0;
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

	:global(mark[data-chat-search-mark]) {
		background: color-mix(in srgb, var(--MI_THEME-accent) 26%, transparent);
		color: inherit;
		border-radius: 4px;
		padding: 0 3px;
		box-shadow: inset 0 -1.5px 0 color-mix(in srgb, var(--MI_THEME-accent) 65%, transparent);
		font-weight: 600;
	}
}

.root.isMe .fukidashi :global(mark[data-chat-search-mark]) {
	background: color-mix(in srgb, var(--MI_THEME-fgOnAccent) 22%, transparent);
	color: var(--MI_THEME-fgOnAccent);
	box-shadow: inset 0 -1.5px 0 color-mix(in srgb, var(--MI_THEME-fgOnAccent) 70%, transparent);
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
	border-radius: 12px;
	border: solid 1px var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 94%, var(--MI_THEME-bg));
	transition: border-color 0.18s ease, background-color 0.18s ease;
}

.drawCardFailed {
	border-color: color-mix(in srgb, var(--MI_THEME-error) 28%, var(--MI_THEME-divider));
	background: linear-gradient(
		180deg,
		color-mix(in srgb, var(--MI_THEME-error) 6%, var(--MI_THEME-panel)) 0%,
		var(--MI_THEME-panel) 56%
	);
}

.drawCardWarn {
	border-color: color-mix(in srgb, var(--MI_THEME-warn) 32%, var(--MI_THEME-divider));
	background: linear-gradient(
		180deg,
		color-mix(in srgb, var(--MI_THEME-warn) 6%, var(--MI_THEME-panel)) 0%,
		var(--MI_THEME-panel) 56%
	);
}

.drawCardMuted {
	border-color: var(--MI_THEME-divider);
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
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	pointer-events: none;
}

.drawCardHeadOverlay {
	position: absolute;
	top: 8px;
	right: 8px;
	left: 8px;
	z-index: 1;
}

.drawCardHeadInline {
	padding: 10px 10px 0;
}

.drawBadgeOverlay,
.drawBadgeInline {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	min-height: 26px;
	padding: 0 9px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 700;
}

.drawBadgeOverlay {
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, #000);
	color: var(--MI_THEME-fg);
	box-shadow: 0 6px 18px color-mix(in srgb, #000 20%, transparent);
}

.drawBadgeInline {
	background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
	color: var(--MI_THEME-fgTransparentWeak);
}

.drawCardActions {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	pointer-events: auto;
}

.drawHistoryNav {
	display: inline-flex;
	align-items: center;
	gap: 2px;
	padding: 0 4px;
	height: 28px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, #000);
	color: var(--MI_THEME-fg);
	box-shadow: 0 6px 18px color-mix(in srgb, #000 20%, transparent);
}

.drawMiniBtn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	border-radius: 999px;
	color: inherit;

	&:disabled {
		opacity: 0.4;
		cursor: default;
	}
}

.drawHistoryLabel {
	font-size: 0.76em;
	font-variant-numeric: tabular-nums;
	min-width: 2.2em;
	text-align: center;
}

.drawRetry {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	height: 28px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, #000);
	color: var(--MI_THEME-fg);
	box-shadow: 0 6px 18px color-mix(in srgb, #000 20%, transparent);
	pointer-events: auto;
	transition: background-color 0.15s ease, color 0.15s ease;

	&:disabled {
		opacity: 0.5;
		cursor: wait;
	}
}

.drawChromeFlat {
	background: color-mix(in srgb, var(--MI_THEME-fg) 6%, transparent);
	color: var(--MI_THEME-fgTransparentWeak);
	box-shadow: none;

	&:hover:not(:disabled) {
		background: color-mix(in srgb, var(--MI_THEME-fg) 12%, transparent);
		color: var(--MI_THEME-fg);
	}
}

.drawIconBadge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 44px;
	border-radius: 999px;
	font-size: 1.35em;
	flex-shrink: 0;
}

.drawIconAccent {
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent);
	color: var(--MI_THEME-accent);
}

.drawIconError {
	background: color-mix(in srgb, var(--MI_THEME-error) 14%, transparent);
	color: var(--MI_THEME-error);
}

.drawIconWarn {
	background: color-mix(in srgb, var(--MI_THEME-warn) 16%, transparent);
	color: var(--MI_THEME-warn);
}

.drawIconMuted {
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	color: var(--MI_THEME-fgTransparentWeak);
}

.drawFailedBody {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 16px 18px 18px;
	text-align: center;
}

.drawFailedCopy {
	display: flex;
	flex-direction: column;
	gap: 3px;
	max-width: 100%;
}

.drawFailedTitle {
	font-size: 0.94em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
	line-height: 1.35;
}

.drawFailedDesc {
	font-size: 0.8em;
	color: var(--MI_THEME-fgTransparentWeak);
	line-height: 1.45;
}

.drawErrorActions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 8px;
	margin-top: 2px;
}

.drawActionLink {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 6px 14px;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent);
	font-size: 0.85em;
	font-weight: 600;
	text-decoration: none;
}

.drawDiagDetails {
	width: 100%;
	margin-top: 2px;
	border-top: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 80%, transparent);
	padding-top: 8px;
	text-align: left;

	&[open] > .drawDiagSummary i {
		transform: rotate(180deg);
	}
}

.drawDiagSummary {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 4px;
	list-style: none;
	cursor: pointer;
	user-select: none;
	font-size: 0.76em;
	color: var(--MI_THEME-fgTransparentWeak);
	transition: color 0.15s ease;

	&::-webkit-details-marker {
		display: none;
	}

	&:hover {
		color: var(--MI_THEME-fg);
	}

	> i {
		font-size: 1em;
		transition: transform 0.18s ease;
	}
}

.drawDiagPanel {
	margin-top: 8px;
	padding: 8px 10px;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 4%, transparent);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 70%, transparent);
	display: flex;
	flex-direction: column;
	gap: 5px;
}

.drawDiagCode {
	align-self: flex-start;
	padding: 1px 6px;
	border-radius: 4px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	color: var(--MI_THEME-fg);
	font-size: 0.72em;
	font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
	word-break: break-all;
}

.drawDiagText {
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.74em;
	line-height: 1.45;
	white-space: pre-wrap;
	word-break: break-word;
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
	min-height: 148px;
	padding: 16px 18px 22px;
	color: var(--MI_THEME-fgTransparentWeak);
	text-align: center;
}

.drawPendingText {
	font-size: 0.88em;
	line-height: 1.4;
}

.drawManual {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-direction: column;
	gap: 10px;
	min-height: 148px;
	padding: 16px 18px 22px;
	color: var(--MI_THEME-fgTransparentWeak);
	text-align: center;
}

.drawManualText {
	font-size: 0.86em;
	line-height: 1.45;
}

.drawManualBtn {
	margin-top: 2px;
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
