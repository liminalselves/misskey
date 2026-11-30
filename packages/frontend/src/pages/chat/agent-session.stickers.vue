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
	<MkResult v-else-if="data == null" type="error" text="表情包列表加载失败">
		<MkButton rounded @click="emit('reload')"><i class="ti ti-refresh"></i> 重试</MkButton>
	</MkResult>
	<div v-else class="_gaps">
		<MkInfo v-if="!data.siteEnabled" warn>站点已关闭智能体表情包功能，当前会话的设置暂不生效。</MkInfo>

		<div v-panel :class="$style.master">
			<MkSwitch
				:modelValue="enabled"
				:disabled="saving || review"
				@update:modelValue="emit('toggleEnabled', $event)"
			>
				<template #label>启用表情包</template>
				<template #caption>关闭后，智能体在本会话中不再收到表情包提示词，也不会发送表情包。</template>
			</MkSwitch>
		</div>

		<div :class="[$style.groups, !enabled && $style.groupsOff]">
			<div v-if="data.emojis.length === 0 && data.characterStickers.length === 0">
				<MkInfo>当前没有可供智能体使用的表情包：全站表情需要管理员填写「智能体描述」，角色专属表情包由角色作者在角色编辑页添加。</MkInfo>
			</div>

			<section v-if="data.characterStickers.length > 0" class="_gaps_s">
				<div :class="$style.groupHead">
					<span :class="$style.groupTitle"><i class="ti ti-sticker"></i> 角色专属表情包</span>
					<span :class="$style.groupCount">{{ enabledCount(data.characterStickers.map(s => s.enabled)) }} / {{ data.characterStickers.length }} 已启用</span>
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
						<div :class="$style.thumb">
							<MkDeletedFileMedia v-if="item.file?.isDeleted" compact :file="item.file"/>
							<img v-else-if="stickerThumb(item.file)" :src="stickerThumb(item.file)!" :alt="item.key" loading="lazy" decoding="async"/>
							<i v-else class="ti ti-sticker-off"></i>
						</div>
						<div :class="$style.meta">
							<div :class="$style.name">{{ item.key }}</div>
							<div :class="$style.desc" :title="item.description">{{ item.description }}</div>
						</div>
						<MkSwitch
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
					<span :class="$style.groupTitle"><i class="ti ti-mood-happy"></i> 全站表情</span>
					<span :class="$style.groupCount">{{ enabledCount(data.emojis.map(e => e.enabled)) }} / {{ data.emojis.length }} 已启用</span>
					<span :class="$style.groupActions">
						<button class="_textButton" type="button" :disabled="saving || review" @click="emit('setMany', visibleEmojis.map(e => `emoji:${e.name}`), true)">{{ query === '' ? '全部启用' : '启用筛选结果' }}</button>
						<button class="_textButton" type="button" :disabled="saving || review" @click="emit('setMany', visibleEmojis.map(e => `emoji:${e.name}`), false)">{{ query === '' ? '全部禁用' : '禁用筛选结果' }}</button>
					</span>
				</div>
				<MkInput v-model="query" type="search" placeholder="按名称或描述筛选">
					<template #prefix><i class="ti ti-search"></i></template>
				</MkInput>
				<div v-if="visibleEmojis.length > 0" :class="$style.grid">
					<div
						v-for="item in visibleEmojis"
						:key="item.name"
						v-panel
						:class="[$style.card, !item.enabled && $style.cardOff]"
					>
						<div :class="$style.thumb">
							<img v-if="emojiUrl(item.name)" :src="emojiUrl(item.name)!" :alt="item.name" loading="lazy" decoding="async"/>
							<i v-else class="ti ti-mood-empty"></i>
						</div>
						<div :class="$style.meta">
							<div :class="$style.name">:{{ item.name }}:</div>
							<div :class="$style.desc" :title="item.description">{{ item.description }}</div>
						</div>
						<MkSwitch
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

		<MkInfo>禁用的表情包不会出现在提示词里，上下文中已有的对应标记在发给智能体前会被自动过滤；聊天记录里已经发出的表情包仍会正常显示。开关即时生效，下一轮对话将使用最新设置。</MkInfo>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import type { DriveFile } from 'misskey-js/entities.js';
import MkInfo from '@/components/MkInfo.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';
import MkResult from '@/components/global/MkResult.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkDeletedFileMedia from '@/components/MkDeletedFileMedia.vue';
import XControlLoading from '@/pages/agents/control-embed-loading.vue';
import { customEmojisMap } from '@/custom-emojis.js';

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
	gap: 12px;
	font-size: 0.85em;
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
	gap: 10px;
}

.card {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 12px;
	border-radius: var(--MI-radius);
	min-width: 0;
	transition: opacity 0.2s ease;
}

.cardOff {
	opacity: 0.55;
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
}

.name {
	font-weight: 600;
	font-size: 0.92em;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.desc {
	margin-top: 2px;
	font-size: 0.8em;
	opacity: 0.7;
	line-height: 1.35;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
}
</style>
