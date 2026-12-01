<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div>
	<div v-if="loading || listLoading" class="_gaps">
		<XControlLoading v-if="embedded" compact/>
		<MkLoading v-else/>
	</div>
	<MkResult v-else-if="data == null" type="error" text="表情包列表加载失败，请稍后重试。">
		<MkButton rounded @click="emit('reload')"><i class="ti ti-refresh"></i> 重试</MkButton>
	</MkResult>
	<div v-else class="_gaps">
		<MkInfo v-if="!data.siteEnabled" warn>站点管理员已关闭表情包功能，以下设置暂不生效。</MkInfo>

		<div v-panel :class="$style.master">
			<MkSwitch
				:modelValue="enabled"
				:disabled="saving || review"
				@update:modelValue="emit('toggleEnabled', $event)"
			>
					<template #label>启用表情包</template>
					<template #caption>关闭后，本会话中的智能体将不再发送表情包。</template>
			</MkSwitch>
		</div>

		<div :class="[$style.groups, !enabled && $style.groupsOff]">
			<MkInfo v-if="data.emojis.length === 0 && data.characterStickers.length === 0">
				当前暂无可用的表情包。角色专属表情包由角色作者在角色编辑页添加；站点表情须由站点管理员补充说明后方可使用。
			</MkInfo>

			<section v-if="data.characterStickers.length > 0" class="_gaps_s">
				<div :class="$style.groupHead">
					<span :class="$style.groupTitle"><i class="ti ti-sticker"></i> 角色专属表情包</span>
					<span :class="$style.groupCount">已启用 {{ enabledCount(data.characterStickers.map(s => s.enabled)) }} / {{ data.characterStickers.length }}</span>
					<span :class="$style.groupActions">
						<button class="_textButton" type="button" :disabled="saving || review" @click="emit('setMany', data.characterStickers.map(s => `character:${s.key}`), true)">全部启用</button>
						<button class="_textButton" type="button" :disabled="saving || review" @click="emit('setMany', data.characterStickers.map(s => `character:${s.key}`), false)">全部禁用</button>
					</span>
				</div>
				<div :class="$style.grid">
					<div
						v-for="item in data.characterStickers"
						:key="item.key"
						v-panel
						:class="[$style.card, !item.enabled && $style.cardOff]"
					>
						<button class="_button" type="button" :class="$style.open" :aria-label="`查看表情包 ${item.key}`" @click="openPreview(`character:${item.key}`)">
							<span :class="$style.thumb">
								<MkDeletedFileMedia v-if="item.file?.isDeleted" compact :file="item.file"/>
								<img v-else-if="stickerThumb(item.file)" :src="stickerThumb(item.file)!" :alt="item.key" loading="lazy" decoding="async"/>
								<i v-else class="ti ti-sticker-off"></i>
							</span>
							<span :class="$style.meta">
								<span :class="$style.name">{{ item.key }}</span>
								<span :class="$style.desc">{{ item.description }}</span>
							</span>
						</button>
						<MkSwitch
							:class="$style.toggle"
							noBody
							:modelValue="item.enabled"
							:disabled="saving || review"
							@update:modelValue="emit('toggleItem', `character:${item.key}`, $event)"
						/>
					</div>
				</div>
			</section>

			<section v-if="data.emojis.length > 0" class="_gaps_s">
				<div :class="$style.groupHead">
					<span :class="$style.groupTitle"><i class="ti ti-mood-happy"></i> 站点表情</span>
					<span :class="$style.groupCount">已启用 {{ enabledCount(data.emojis.map(e => e.enabled)) }} / {{ data.emojis.length }}</span>
					<span :class="$style.groupActions">
						<button class="_textButton" type="button" :disabled="saving || review || visibleEmojis.length === 0" @click="emit('setMany', visibleEmojis.map(e => `emoji:${e.name}`), true)">{{ query.trim() === '' ? '全部启用' : '启用筛选结果' }}</button>
						<button class="_textButton" type="button" :disabled="saving || review || visibleEmojis.length === 0" @click="emit('setMany', visibleEmojis.map(e => `emoji:${e.name}`), false)">{{ query.trim() === '' ? '全部禁用' : '禁用筛选结果' }}</button>
					</span>
				</div>
				<MkInput v-model="query" type="search" placeholder="按名称或说明筛选">
					<template #prefix><i class="ti ti-search"></i></template>
				</MkInput>
				<div v-if="visibleEmojis.length > 0" :class="$style.grid">
					<div
						v-for="item in visibleEmojis"
						:key="item.name"
						v-panel
						:class="[$style.card, !item.enabled && $style.cardOff]"
					>
						<button class="_button" type="button" :class="$style.open" :aria-label="`查看表情 ${item.name}`" @click="openPreview(`emoji:${item.name}`)">
							<span :class="$style.thumb">
								<img v-if="emojiUrl(item.name)" :src="emojiUrl(item.name)!" :alt="item.name" loading="lazy" decoding="async"/>
								<i v-else class="ti ti-mood-empty"></i>
							</span>
							<span :class="$style.meta">
								<span :class="$style.name">:{{ item.name }}:</span>
								<span :class="$style.desc">{{ item.description }}</span>
							</span>
						</button>
						<MkSwitch
							:class="$style.toggle"
							noBody
							:modelValue="item.enabled"
							:disabled="saving || review"
							@update:modelValue="emit('toggleItem', `emoji:${item.name}`, $event)"
						/>
					</div>
				</div>
				<MkResult v-else type="notFound"/>
			</section>
		</div>

		<MkInfo>选择任一表情包可查看大图及详细信息。已禁用的表情包将不再被智能体使用；聊天记录中已发送的表情包不受影响，仍正常显示。设置变更后立即生效。</MkInfo>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type { DriveFile } from 'misskey-js/entities.js';
import MkInfo from '@/components/MkInfo.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';
import MkResult from '@/components/global/MkResult.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkDeletedFileMedia from '@/components/MkDeletedFileMedia.vue';
import XControlLoading from '@/pages/agents/control-embed-loading.vue';
import XPreview from './agent-session.stickers.preview.vue';
import type { StickerPreviewItem } from './agent-session.stickers.preview.vue';
import { customEmojisMap } from '@/custom-emojis.js';
import * as os from '@/os.js';

/** agents/sessions/sticker-list 响应（与审查镜像同形） */
export type SessionStickerList = {
	siteEnabled: boolean;
	emojis: { name: string; description: string; enabled: boolean }[];
	characterStickers: { key: string; description: string; file: DriveFile | null; enabled: boolean }[];
};

const props = withDefaults(defineProps<{
	loading: boolean;
	listLoading: boolean;
	data: SessionStickerList | null;
	/** 会话级总开关 */
	enabled: boolean;
	saving: boolean;
	/** 会话审查模式：开关禁用（写操作在父级/后端双重拦截） */
	review?: boolean;
	embedded?: boolean;
}>(), {
	review: false,
	embedded: false,
});

const emit = defineEmits<{
	(ev: 'toggleEnabled', enabled: boolean): void;
	(ev: 'toggleItem', id: string, enabled: boolean): void;
	(ev: 'setMany', ids: string[], enabled: boolean): void;
	(ev: 'reload'): void;
}>();

const query = ref('');

const visibleEmojis = computed(() => {
	const list = props.data?.emojis ?? [];
	const q = query.value.trim().toLowerCase();
	if (q === '') return list;
	return list.filter(e => e.name.toLowerCase().includes(q) || e.description.toLowerCase().includes(q));
});

function enabledCount(flags: boolean[]): number {
	return flags.filter(Boolean).length;
}

function emojiUrl(name: string): string | null {
	return customEmojisMap.get(name)?.url ?? null;
}

/** 动图用原图保持动画，其余优先缩略图（与聊天气泡口径一致） */
function stickerThumb(file: DriveFile | null): string | null {
	if (file == null) return null;
	if (file.type === 'image/gif' || file.type === 'image/apng') return file.url;
	return file.thumbnailUrl ?? file.url ?? null;
}

/** 预览里看大图：同样动图用原图，静态图优先原图以便看清细节 */
function stickerFull(file: DriveFile | null): string | null {
	if (file == null || file.isDeleted) return null;
	return file.url ?? file.thumbnailUrl ?? null;
}

//#region 预览弹窗
// 弹窗里的开关状态要跟着列表走（保存失败回滚、批量操作都会改变它），所以每次从当前数据重新整理，不保存快照
const previewId = ref<string | null>(null);
let previewHandle: { dispose: () => void } | null = null;

const previewItem = computed<StickerPreviewItem | null>(() => {
	const id = previewId.value;
	const data = props.data;
	if (id == null || data == null) return null;
	if (id.startsWith('character:')) {
		const item = data.characterStickers.find(s => `character:${s.key}` === id);
		if (item == null) return null;
		return {
			id,
			title: item.key,
			kindLabel: '角色专属表情包',
			usageLabel: '',
			usage: null,
			category: null,
			description: item.description,
			imageUrl: stickerFull(item.file),
			file: item.file,
			enabled: item.enabled,
		};
	}
	const item = data.emojis.find(e => `emoji:${e.name}` === id);
	if (item == null) return null;
	const meta = customEmojisMap.get(item.name);
	return {
		id,
		title: `:${item.name}:`,
		kindLabel: '站点表情',
		usageLabel: '输入格式',
		usage: `:${item.name}:`,
		category: meta?.category ?? null,
		description: item.description,
		imageUrl: meta?.url ?? null,
		file: null,
		enabled: item.enabled,
	};
});

const previewDisabledReason = computed(() => {
	if (props.review) return '审查模式下仅可查看，不可修改。';
	if (props.saving) return '正在保存，请稍候。';
	return null;
});

function closePreview() {
	previewHandle?.dispose();
	previewHandle = null;
	previewId.value = null;
	popupProps.item = null;
}

// 弹窗的 props 是一个 reactive 对象，由下面的 watch 持续同步最新状态，
// 这样保存失败回滚、批量操作、角色作者改动后，弹窗里的开关和说明都会跟着变。
const popupProps = reactive<{ item: StickerPreviewItem | null; disabled: boolean; disabledReason: string | null; sessionEnabled: boolean }>({
	item: null,
	disabled: false,
	disabledReason: null,
	sessionEnabled: true,
});

function openPreview(id: string) {
	closePreview();
	previewId.value = id;
	syncPopupProps();
	if (popupProps.item == null) return;
	previewHandle = os.popup(XPreview, popupProps as never, {
		toggle: (itemId: string, enabled: boolean) => emit('toggleItem', itemId, enabled),
		closed: () => {
			previewHandle?.dispose();
			previewHandle = null;
			previewId.value = null;
		},
	});
}

function syncPopupProps() {
	// 弹窗关闭动画期间条目可能已不存在，保留最后一份内容避免闪空
	if (previewItem.value != null) popupProps.item = previewItem.value;
	popupProps.disabled = props.saving || props.review;
	popupProps.disabledReason = previewDisabledReason.value;
	popupProps.sessionEnabled = props.enabled;
}

watch([previewItem, () => props.saving, () => props.review, () => props.enabled], () => {
	if (previewId.value == null) return;
	// 条目被移除（例如角色作者删了它、或站点表情说明被清空）时自动关闭弹窗
	if (previewItem.value == null) {
		closePreview();
		return;
	}
	syncPopupProps();
});

onBeforeUnmount(closePreview);
//#endregion
</script>

<style lang="scss" module>
.master {
	padding: 14px 16px;
	border-radius: var(--MI-radius);
}

.groups {
	display: flex;
	flex-direction: column;
	gap: 20px;
	transition: opacity 0.2s ease;
}

.groupsOff {
	opacity: 0.55;
}

.groupHead {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 12px;
}

.groupTitle {
	font-weight: 600;
	display: flex;
	align-items: center;
	gap: 6px;
}

.groupCount {
	font-size: 0.85em;
	opacity: 0.7;
}

.groupActions {
	margin-left: auto;
	display: flex;
	gap: 16px;
	font-size: 0.85em;

	button {
		// 手机上拇指好点：不撑高整行，只给文字一个够大的点击范围
		padding: 6px 0;
	}
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
	gap: 10px;
}

.card {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	padding: 6px 12px 6px 6px;
	border-radius: var(--MI-radius);
	transition: opacity 0.2s ease, border-color 0.2s ease;
}

.cardOff {
	opacity: 0.55;
}

// 点击区（缩略图 + 文字）占满卡片剩余宽度，开关独立在右侧，点开关不会误开预览
.open {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 4px;
	border-radius: calc(var(--MI-radius) - 2px);
	text-align: left;
	color: inherit;

	&:hover {
		background: color-mix(in srgb, var(--MI_THEME-accent) 8%, transparent);
	}

	&:focus-visible {
		outline: solid 2px var(--MI_THEME-focus);
		outline-offset: -2px;
	}
}

.thumb {
	flex: none;
	box-sizing: border-box;
	width: 56px;
	height: 56px;
	display: grid;
	place-items: center;
	border-radius: 8px;
	background: color-mix(in srgb, var(--MI_THEME-panel) 60%, transparent);
	overflow: hidden;

	> img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	> i {
		font-size: 1.4em;
		opacity: 0.5;
	}
}

.meta {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

.name {
	font-weight: 600;
	font-size: 0.92em;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.desc {
	font-size: 0.8em;
	opacity: 0.7;
	line-height: 1.35;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
}

.toggle {
	flex: none;
}

// 窄屏：卡片占满一行，缩略图略小，给文字更多空间
@container (max-width: 420px) {
	.thumb {
		width: 48px;
		height: 48px;
	}
}

@media (max-width: 500px) {
	.groupActions {
		margin-left: 0;
		width: 100%;
	}

	.thumb {
		width: 48px;
		height: 48px;
	}
}
</style>
