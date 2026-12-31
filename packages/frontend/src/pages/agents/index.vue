<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :tab="mainTab" :tabs="mainHeaderTabs" :swipable="false" @update:tab="onMainTabChange">
	<div v-if="mainTab === 'square'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<XSquare :initialSub="props.sub"/>
	</div>
	<div v-else-if="mainTab === 'create'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<div style="display: flex; align-items: center; gap: 10px; margin-bottom: var(--MI-margin);">
			<MkTab
				:modelValue="createSub"
				:tabs="createTabs"
				style="flex: 1;"
				@update:modelValue="onCreateSubChange"
			/>
		</div>

		<div v-if="createSub === 'characters'" class="_gaps">
			<MkButton primary rounded @click="newCharacter"><i class="ti ti-plus"></i> {{ i18n.ts._agents.newCharacter }}</MkButton>
			<MkLoading v-if="loadingCh"/>
			<MkResult v-else-if="chLoadError && characters.length === 0" type="error">
				<MkButton primary rounded @click="loadCharacters">{{ i18n.ts.retry }}</MkButton>
			</MkResult>
			<MkResult v-else-if="characters.length === 0" type="empty" text="还没有创建角色，点击上方按钮创建第一个角色"/>
			<div v-else :class="$style.grid">
				<div v-for="c in characters" :key="c.id" v-panel :class="$style.card">
					<div :class="$style.cardMain">
						<div :class="$style.charAvatarWrap">
							<MkDriveFileThumbnail
								v-if="c.avatar"
								:file="c.avatar"
								fit="cover"
								:class="$style.charThumb"
							/>
							<div v-else :class="$style.charAvatarFallback"><i class="ti ti-user"></i></div>
						</div>
						<div :class="$style.cardBody">
							<div :class="$style.cardTitleRow">
								<span :class="$style.cardTitle">{{ c.name }}</span>
								<div :class="$style.badgeRow">
									<span v-if="c.reviewStatus === 'pending'" :class="$style.metaBadge">{{ i18n.ts._agents.pendingReviewBadge }}</span>
									<span v-else-if="c.reviewStatus === 'rejected' && !c.isPublished" :class="$style.metaBadge">{{ i18n.ts._agents.rejectedReviewBadge }}</span>
									<span v-else-if="c.isPublished" :class="$style.metaBadge">{{ i18n.ts._agents.publishedBadge }}</span>
									<span v-else :class="$style.metaBadge">{{ i18n.ts._agents.draftBadge }}</span>
									<span v-if="c.publishedVersion != null" :class="$style.metaBadge">V{{ c.publishedVersion }}</span>
									<span v-if="c.hasWorldbook" :class="[$style.metaBadge, $style.worldbookBadge]"><i class="ti ti-book"></i> 世界书</span>
								</div>
							</div>
							<p v-if="c.summary" :class="$style.cardSummary">{{ c.summary }}</p>
							<div v-if="reviewRejected(c)" :class="$style.reviewRejectBox">
								<div :class="$style.reviewRejectTitle"><i class="ti ti-alert-triangle"></i> 未通过审核</div>
								<div v-if="c.reviewRejectReason" :class="$style.reviewRejectMeta">原因：{{ rejectReasonLabel(c.reviewRejectReason) }}</div>
								<p v-if="c.reviewRejectMessage">{{ c.reviewRejectMessage }}</p>
								<p v-else>管理员没有填写具体说明，请修改后重新提交审核。</p>
							</div>
							<div :class="$style.cardTimes">
								<span :class="$style.timeChip">
									<i class="ti ti-calendar-plus"></i>
									{{ i18n.ts._agents.cardCreated }}
									<MkTime :time="c.createdAt" mode="relative"/>
								</span>
								<span :class="$style.timeChip">
									<i class="ti ti-history"></i>
									{{ i18n.ts._agents.cardUpdated }}
									<MkTime :time="c.updatedAt" mode="relative"/>
								</span>
							</div>
						</div>
					</div>
					<div :class="$style.cardActions">
						<MkButton rounded @click="goEditCharacter(c.id)"><i class="ti ti-pencil"></i> {{ i18n.ts._agents.edit }}</MkButton>
						<MkButton rounded @click="testChar(c.id)">{{ i18n.ts._agents.play }}</MkButton>
						<MkButton v-if="c.reviewStatus !== 'pending'" rounded @click="publishChar(c.id)">{{ c.publishedVersion != null ? i18n.ts._agents.submitUpdateForReview : i18n.ts._agents.submitForReview }}</MkButton>
						<MkButton v-if="c.reviewStatus === 'pending' || c.isPublished" rounded @click="unpublishChar(c)">{{ unpublishButtonLabel(c) }}</MkButton>
					</div>
				</div>
				<div v-if="chHasMore">
					<MkButton v-appear="prefer.s.enableInfiniteScroll && !loadingMoreCh ? loadMoreCharacters : null" small rounded :disabled="loadingMoreCh" @click="loadMoreCharacters">
						<i class="ti ti-chevron-down"></i> {{ loadingMoreCh ? i18n.ts.loading : i18n.ts.loadMore }}
					</MkButton>
				</div>
			</div>
		</div>
		<div v-else class="_gaps">
			<MkButton primary rounded @click="newStyle"><i class="ti ti-plus"></i> {{ i18n.ts._agents.newStyle }}</MkButton>
			<MkLoading v-if="loadingSt"/>
			<MkResult v-else-if="stLoadError && styles.length === 0" type="error">
				<MkButton primary rounded @click="loadStyles">{{ i18n.ts.retry }}</MkButton>
			</MkResult>
			<MkResult v-else-if="styles.length === 0" type="empty" text="还没有创建风格，点击上方按钮创建第一个风格"/>
			<div v-else :class="$style.grid">
				<div v-for="s in styles" :key="s.id" v-panel :class="$style.card">
					<div :class="$style.cardMain">
						<div :class="$style.styleIconWrap">
							<i class="ti ti-message-cog"></i>
						</div>
						<div :class="$style.cardBody">
							<div :class="$style.cardTitleRow">
								<span :class="$style.cardTitle">{{ s.name }}</span>
								<div :class="$style.badgeRow">
									<template v-if="s.isMine">
										<span v-if="s.reviewStatus === 'pending'" :class="$style.metaBadge">{{ i18n.ts._agents.pendingReviewBadge }}</span>
										<span v-else-if="s.reviewStatus === 'rejected' && !s.isPublished" :class="$style.metaBadge">{{ i18n.ts._agents.rejectedReviewBadge }}</span>
										<span v-else-if="s.isPublished" :class="$style.metaBadge">{{ i18n.ts._agents.publishedBadge }}</span>
										<span v-else :class="$style.metaBadge">{{ i18n.ts._agents.draftBadge }}</span>
										<span v-if="s.publishedVersion != null" :class="$style.metaBadge">V{{ s.publishedVersion }}</span>
									</template>
								</div>
							</div>
							<p v-if="s.summary" :class="$style.cardSummary">{{ s.summary }}</p>
							<p v-else-if="s.bodyPreview" :class="$style.cardSummary">{{ s.bodyPreview }}</p>
							<div v-if="reviewRejected(s)" :class="$style.reviewRejectBox">
								<div :class="$style.reviewRejectTitle"><i class="ti ti-alert-triangle"></i> 未通过审核</div>
								<div v-if="s.reviewRejectReason" :class="$style.reviewRejectMeta">原因：{{ rejectReasonLabel(s.reviewRejectReason) }}</div>
								<p v-if="s.reviewRejectMessage">{{ s.reviewRejectMessage }}</p>
								<p v-else>管理员没有填写具体说明，请修改后重新提交审核。</p>
							</div>
							<div :class="$style.cardMeta">
								<span :class="$style.metaLabel"><i class="ti ti-user-heart"></i> {{ i18n.ts._agents.cardCreator }}</span>
								<div :class="$style.metaAuthor">
									<MkAvatar :user="s.user" class="_noSelect" link preview/>
									<MkUserName :user="s.user" :nowrap="false" :class="$style.metaUserName"/>
								</div>
							</div>
							<div :class="$style.cardTimes">
								<span :class="$style.timeChip">
									<i class="ti ti-calendar-plus"></i>
									{{ i18n.ts._agents.cardCreated }}
									<MkTime :time="s.createdAt" mode="relative"/>
								</span>
								<span :class="$style.timeChip">
									<i class="ti ti-history"></i>
									{{ i18n.ts._agents.cardUpdated }}
									<MkTime :time="s.updatedAt" mode="relative"/>
								</span>
							</div>
						</div>
					</div>
					<div :class="$style.cardActions">
						<MkButton v-if="s.isMine" rounded @click="goEditStyle(s.id)"><i class="ti ti-pencil"></i> {{ i18n.ts._agents.edit }}</MkButton>
						<MkButton v-if="s.isMine && s.reviewStatus !== 'pending'" rounded @click="publishStyle(s.id)">{{ s.publishedVersion != null ? i18n.ts._agents.submitUpdateForReview : i18n.ts._agents.submitForReview }}</MkButton>
						<MkButton v-if="s.isMine && (s.reviewStatus === 'pending' || s.isPublished)" rounded @click="unpublishStyle(s)">{{ unpublishButtonLabel(s) }}</MkButton>
					</div>
					</div>
				</div>
				<div v-if="stHasMore">
					<MkButton v-appear="prefer.s.enableInfiniteScroll && !loadingMoreSt ? loadMoreStyles : null" small rounded :disabled="loadingMoreSt" @click="loadMoreStyles">
						<i class="ti ti-chevron-down"></i> {{ loadingMoreSt ? i18n.ts.loading : i18n.ts.loadMore }}
					</MkButton>
				</div>
			</div>
		</div>
		<div v-else-if="mainTab === 'my-stats'" class="_spacer" style="--MI_SPACER-w: 1100px;">
		<XMyStats/>
	</div>
	<div v-else-if="mainTab === 'models'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<XModels/>
	</div>
	<div v-else-if="mainTab === 'checkin'" class="_spacer" style="--MI_SPACER-w: 700px;">
		<XCheckin/>
	</div>
	<div v-else-if="mainTab === 'lottery'" class="_spacer" style="--MI_SPACER-w: 760px;">
		<XLotteryList/>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue';
import XSquare from './square.vue';
import XMyStats from './my-stats.vue';
import XModels from './models.vue';
import XCheckin from './checkin.vue';
import XLotteryList from './lottery-list.vue';
import type { AgentsCharactersListMineResponse, AgentsStylesListMineResponse } from 'misskey-js/entities.js';
import MkButton from '@/components/MkButton.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkTab from '@/components/MkTab.vue';
import MkAvatar from '@/components/global/MkAvatar.vue';
import MkUserName from '@/components/global/MkUserName.vue';
import MkTime from '@/components/global/MkTime.vue';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import { appendCursorPage, takeCursorFirstPage } from '@/utility/cursor-page.js';
import { confirmStartAgentSession } from '@/utility/confirm-start-agent-session.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import * as os from '@/os.js';
import { useRouter } from '@/router.js';
import { prefer } from '@/preferences.js';

const props = withDefaults(defineProps<{
	view?: string;
	sub?: string;
}>(), {
	view: 'square',
	sub: 'characters',
});

const router = useRouter();

type MainTab = 'square' | 'create' | 'my-stats' | 'models' | 'checkin' | 'lottery';
type CreateSub = 'characters' | 'styles';

const mainTab = ref<MainTab>('square');
const createSub = ref<CreateSub>('characters');
type ReviewRejectInfo = {
	reviewStatus?: string;
	isPublished?: boolean;
	reviewRejectReason?: string | null;
	reviewRejectMessage?: string | null;
};
type CharacterListMineItem = AgentsCharactersListMineResponse[number] & ReviewRejectInfo & { hasWorldbook?: boolean };
type StyleListMineItem = AgentsStylesListMineResponse[number] & ReviewRejectInfo;
const characters = ref<CharacterListMineItem[]>([]);
const styles = ref<StyleListMineItem[]>([]);
const loadingCh = ref(false);
const loadingSt = ref(false);
const chLoadError = ref(false);
const stLoadError = ref(false);
const chHasMore = ref(false);
const stHasMore = ref(false);
const loadingMoreCh = ref(false);
const loadingMoreSt = ref(false);

const mainHeaderTabs = computed(() => [
	{ key: 'square', icon: 'ti ti-layout-grid', title: i18n.ts._agents.navSquare },
	{ key: 'create', icon: 'ti ti-pencil-plus', title: i18n.ts._agents.navCreate },
	{ key: 'my-stats', icon: 'ti ti-chart-line', title: i18n.ts._agents.myStats },
	{ key: 'models', icon: 'ti ti-cpu', title: i18n.ts._agents.modelsTab },
	{ key: 'checkin', icon: 'ti ti-calendar-check', title: '签到' },
	{ key: 'lottery', icon: 'ti ti-gift', title: '抽奖' },
]);

const createTabs = computed(() => [
	{ key: 'characters', label: i18n.ts._agents.charactersTab },
	{ key: 'styles', label: i18n.ts._agents.stylesTab },
]);

definePage(() => ({
	title: i18n.ts._agents.title,
	icon: 'ti ti-robot',
}));

function normalizeMainTab(view: string | undefined): MainTab {
	if (view === 'create' || view === 'my-stats' || view === 'models' || view === 'checkin' || view === 'lottery') return view;
	return 'square';
}

function normalizeCreateSub(sub: string | undefined): CreateSub {
	return sub === 'styles' ? 'styles' : 'characters';
}

function loadActiveCreateTab() {
	if (mainTab.value !== 'create') return;
	if (createSub.value === 'characters') void loadCharacters();
	else void loadStyles();
}

onMounted(() => {
	loadActiveCreateTab();
});

watch([() => props.view, () => props.sub], ([view, sub]) => {
	mainTab.value = normalizeMainTab(view);
	createSub.value = normalizeCreateSub(sub);
}, { immediate: true });

watch([mainTab, createSub], () => {
	loadActiveCreateTab();
});

function onMainTabChange(value: string | undefined) {
	const t = normalizeMainTab(value);
	if (mainTab.value === t) return;
	mainTab.value = t;
	void router.replace('/agents', {
		query: t === 'create' ? { view: t, sub: createSub.value } : { view: t },
	});
}

function onCreateSubChange(value: string | undefined) {
	const s = normalizeCreateSub(value);
	if (createSub.value === s) return;
	createSub.value = s;
	if (mainTab.value !== 'create') return;
	void router.replace('/agents', {
		query: { view: 'create', sub: s },
	});
}

function goEditCharacter(id: string) {
	router.push(('/agents/character/' + id) as '/agents/character/:characterId');
}

function goEditStyle(id: string) {
	router.push(('/agents/style/' + id) as '/agents/style/:styleId');
}

function reviewRejected(item: ReviewRejectInfo) {
	return item.reviewStatus === 'rejected' && item.isPublished !== true;
}

function rejectReasonLabel(reason: string) {
	const labels: Record<string, string> = {
		policy: '违反社区规范',
		sexual: '色情或露骨内容',
		violence: '暴力或危险内容',
		hate: '仇恨或骚扰',
		illegal: '违法或侵权',
		prompt_injection: '提示词注入/越权',
		spam: '广告或低质内容',
		other: '其他',
	};
	return labels[reason] ?? reason;
}

// list-mine 新增可选 limit/untilId 页面游标（(updatedAt,id) 复合游标的裸数组）：
// 首页 limit+1 探测 hasMore，翻页带 untilId 按需加载，避免 take-100/200 截断，也不串行全量拉取
const MINE_LIST_PAGE_SIZE = 30;
// 端点新增参数未进 misskey-js 类型，按惯例页面内强转
const fetchCharactersMine = misskeyApi as unknown as (endpoint: 'agents/characters/list-mine', data: { limit?: number; untilId?: string | null }) => Promise<CharacterListMineItem[]>;
const fetchStylesMine = misskeyApi as unknown as (endpoint: 'agents/styles/list-mine', data: { limit?: number; untilId?: string | null }) => Promise<StyleListMineItem[]>;

let chLoadSeq = 0;
let stLoadSeq = 0;

async function loadCharacters() {
	const seq = ++chLoadSeq;
	loadingCh.value = true;
	chLoadError.value = false;
	try {
		const rows = await fetchCharactersMine('agents/characters/list-mine', { limit: MINE_LIST_PAGE_SIZE + 1 });
		if (seq !== chLoadSeq) return;
		const page = takeCursorFirstPage(rows, MINE_LIST_PAGE_SIZE);
		chHasMore.value = page.hasMore;
		characters.value = page.items;
	} catch {
		if (seq !== chLoadSeq) return;
		// 失败保留已有数据；从未加载成功时展示错误态与重试入口
		chLoadError.value = true;
	} finally {
		if (seq === chLoadSeq) loadingCh.value = false;
	}
}

async function loadMoreCharacters() {
	if (loadingCh.value || loadingMoreCh.value || !chHasMore.value) return;
	const untilId = characters.value.at(-1)?.id;
	if (untilId == null) return;
	const seq = chLoadSeq;
	loadingMoreCh.value = true;
	try {
		const rows = await fetchCharactersMine('agents/characters/list-mine', { limit: MINE_LIST_PAGE_SIZE + 1, untilId });
		if (seq !== chLoadSeq) return;
		const page = appendCursorPage(characters.value, rows, MINE_LIST_PAGE_SIZE);
		chHasMore.value = page.hasMore;
		characters.value = page.items;
	} catch (e) {
		if (seq === chLoadSeq) os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		loadingMoreCh.value = false;
	}
}

async function loadStyles() {
	const seq = ++stLoadSeq;
	loadingSt.value = true;
	stLoadError.value = false;
	try {
		const rows = await fetchStylesMine('agents/styles/list-mine', { limit: MINE_LIST_PAGE_SIZE + 1 });
		if (seq !== stLoadSeq) return;
		const page = takeCursorFirstPage(rows, MINE_LIST_PAGE_SIZE);
		stHasMore.value = page.hasMore;
		styles.value = page.items;
	} catch {
		if (seq !== stLoadSeq) return;
		// 失败保留已有数据；从未加载成功时展示错误态与重试入口
		stLoadError.value = true;
	} finally {
		if (seq === stLoadSeq) loadingSt.value = false;
	}
}

async function loadMoreStyles() {
	if (loadingSt.value || loadingMoreSt.value || !stHasMore.value) return;
	const untilId = styles.value.at(-1)?.id;
	if (untilId == null) return;
	const seq = stLoadSeq;
	loadingMoreSt.value = true;
	try {
		const rows = await fetchStylesMine('agents/styles/list-mine', { limit: MINE_LIST_PAGE_SIZE + 1, untilId });
		if (seq !== stLoadSeq) return;
		const page = appendCursorPage(styles.value, rows, MINE_LIST_PAGE_SIZE);
		stHasMore.value = page.hasMore;
		styles.value = page.items;
	} catch (e) {
		if (seq === stLoadSeq) os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		loadingMoreSt.value = false;
	}
}

async function newCharacter() {
	const { canceled, result } = await os.form(i18n.ts._agents.newCharacter, {
		name: { type: 'string', label: i18n.ts._agents.fieldName, minLength: 1 },
	});
	if (canceled) return;
	try {
		const created = await misskeyApi('agents/characters/create', { name: result.name });
		loadCharacters();
		router.push(('/agents/character/' + created.id) as '/agents/character/:characterId');
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

async function newStyle() {
	const { canceled, result } = await os.form(i18n.ts._agents.newStyle, {
		name: { type: 'string', label: i18n.ts._agents.fieldStyleName, minLength: 1 },
	});
	if (canceled) return;
	try {
		const created = await misskeyApi('agents/styles/create', { name: result.name });
		loadStyles();
		router.push(('/agents/style/' + created.id) as '/agents/style/:styleId');
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

function unpublishButtonLabel(item: { reviewStatus?: string; publishedVersion?: number | null }): string {
	if (item.reviewStatus === 'pending') {
		return item.publishedVersion != null ? '撤回更新审核' : '撤回审核';
	}
	return i18n.ts._agents.unpublish;
}

async function publishChar(id: string) {
	try {
		await misskeyApi('agents/characters/publish', { characterId: id });
		loadCharacters();
	} catch (e) {
		if (e && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_PUBLISH_NO_CONTENT_CHANGE') {
			os.alert({ type: 'info', text: i18n.ts._agents.publishNoContentChange });
			return;
		}
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

async function unpublishChar(c: CharacterListMineItem) {
	const isPending = c.reviewStatus === 'pending';
	const confirmText = isPending
		? (c.publishedVersion != null
			? '确定要撤回本次更新审核吗？撤回后当前已上线的版本将继续保留在广场中。'
			: '确定要撤回审核吗？撤回后将恢复为草稿状态。')
		: '确定要下架该角色吗？下架角色不会影响其他用户已创建的会话，仅停止对外展示并禁止创建新会话。';
	const { canceled } = await os.confirm({
		type: 'warning',
		text: confirmText,
	});
	if (canceled) return;
	try {
		await misskeyApi('agents/characters/unpublish', { characterId: c.id });
		loadCharacters();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

async function publishStyle(id: string) {
	try {
		await misskeyApi('agents/styles/publish', { styleId: id });
		loadStyles();
	} catch (e) {
		if (e && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_PUBLISH_NO_CONTENT_CHANGE') {
			os.alert({ type: 'info', text: i18n.ts._agents.publishNoContentChange });
			return;
		}
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

async function unpublishStyle(s: StyleListMineItem) {
	const isPending = s.reviewStatus === 'pending';
	const confirmText = isPending
		? (s.publishedVersion != null
			? '确定要撤回本次更新审核吗？撤回后当前已上线的版本将继续保留在广场中。'
			: '确定要撤回审核吗？撤回后将恢复为草稿状态。')
		: '确定要下架该对话风格吗？下架对话风格后，所有用户（含已有会话）将立即无法继续使用该风格。';
	const { canceled } = await os.confirm({
		type: 'warning',
		text: confirmText,
	});
	if (canceled) return;
	try {
		await misskeyApi('agents/styles/unpublish', { styleId: s.id });
		loadStyles();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

async function testChar(characterId: string) {
	if (!await confirmStartAgentSession()) return;

	try {
		const session = await misskeyApi('agents/sessions/create', {
			characterId,
			sessionKind: 'draft_test',
		});
		router.push(('/chat/agent/' + session.id) as '/chat/agent/:sessionId');
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}
</script>

<style lang="scss" module>
.grid {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.card {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 16px;
	border-radius: var(--MI-radius);
}

.cardMain {
	display: flex;
	gap: 14px;
	align-items: flex-start;
	min-width: 0;
}

.charAvatarWrap {
	flex-shrink: 0;
	width: 64px;
	height: 64px;
	border-radius: 999px;
	overflow: hidden;
	background: var(--MI_THEME-panel);
	border: solid 1px var(--MI_THEME-divider);
}

.charThumb {
	width: 100%;
	height: 100%;
	border-radius: 999px;

	:global(.root) {
		width: 100%;
		height: 100%;
		border-radius: 999px;
	}
}

.charAvatarFallback {
	width: 100%;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.75rem;
	color: var(--MI_THEME-fgTransparentWeak);
}

.styleIconWrap {
	flex-shrink: 0;
	width: 64px;
	height: 64px;
	border-radius: 16px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 1.85rem;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	border: solid 1px var(--MI_THEME-divider);
}

.cardBody {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.cardTitleRow {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	justify-content: space-between;
}

.cardTitle {
	font-weight: 700;
	font-size: 1.05em;
	line-height: 1.35;
	flex: 1;
	min-width: 0;
}

.badgeRow {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin-left: auto;
	justify-content: flex-end;
	align-items: center;
}

.metaBadge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 4px;
	height: 26px;
	padding: 0 11px;
	border-radius: 999px;
	font-size: 0.82em;
	font-weight: 700;
	line-height: 1;
	white-space: nowrap;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 88%, transparent);
	background: color-mix(in srgb, var(--MI_THEME-panel) 86%, transparent);
	color: var(--MI_THEME-fg);
}

.worldbookBadge {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 34%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-accent) 12%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
}

.reviewRejectBox {
	padding: 10px 12px;
	border-radius: 8px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-warn) 40%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-warn) 10%, var(--MI_THEME-panel));
}
.reviewRejectTitle {
	display: flex;
	align-items: center;
	gap: 6px;
	font-weight: 700;
	color: var(--MI_THEME-warn);
}
.reviewRejectMeta {
	margin-top: 4px;
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}
.reviewRejectBox p {
	margin: 6px 0 0;
	white-space: pre-wrap;
	word-break: break-word;
	line-height: 1.5;
}

.cardSummary {
	margin: 0;
	font-size: 0.92em;
	line-height: 1.5;
	color: var(--MI_THEME-fg);
	opacity: 0.88;
	display: block;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.cardMeta {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.metaLabel {
	font-size: 0.78em;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	opacity: 0.55;
	display: flex;
	align-items: center;
	gap: 6px;
}

.metaAuthor {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.metaUserName {
	min-width: 0;
	font-weight: 600;
}

.cardTimes {
	display: flex;
	flex-wrap: wrap;
	gap: 10px 16px;
	font-size: 0.82em;
	opacity: 0.72;
}

.timeChip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	white-space: nowrap;
}

.cardActions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	padding-top: 4px;
	border-top: solid 1px var(--MI_THEME-divider);
}

@media (min-width: 520px) {
	.card {
		flex-direction: row;
		align-items: stretch;
		justify-content: space-between;
	}

	.cardActions {
		border-top: none;
		padding-top: 0;
		border-left: solid 1px var(--MI_THEME-divider);
		padding-left: 16px;
		margin-left: 4px;
		flex-direction: column;
		justify-content: center;
		align-items: stretch;
		min-width: 148px;
	}
}
</style>
