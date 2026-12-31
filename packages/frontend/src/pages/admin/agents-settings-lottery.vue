<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 额度抽奖管理（自包含组件：归属于 智能体管理 → 额度 → 抽奖） -->
<template>
<div class="_gaps">
	<!-- 创建 / 编辑抽奖表单 -->
	<MkFolder ref="editorFolder" :defaultOpen="showEditor">
		<template #icon><i :class="editingLottery ? 'ti ti-pencil' : 'ti ti-gift'"></i></template>
		<template #label>{{ editingLottery ? `编辑抽奖：${editingLottery.name}` : '发布新抽奖活动' }}</template>
		<div class="_gaps">
			<MkInfo>
				中奖额度会直接发放至用户账户，账单类型归属「奖励」，原因为此处填写的抽奖名称。开始时间默认从发布时刻立即生效。
			</MkInfo>

			<FormSplit :minWidth="260">
				<MkInput v-model="form.name" type="text" :disabled="submitting" placeholder="例如：元旦迎新抽奖">
					<template #label>抽奖名称</template>
					<template #caption>最多 120 字；将直接显示在额度奖励明细原因中</template>
				</MkInput>
				<div :class="$style.quickTimeBox">
					<div :class="$style.fieldLabel">快捷设置结束时间</div>
					<div :class="$style.quickTimeBtns">
						<MkButton small rounded :disabled="submitting" @click="applyEndPreset(24)">+24 小时</MkButton>
						<MkButton small rounded :disabled="submitting" @click="applyEndPreset(72)">+3 天</MkButton>
						<MkButton small rounded :disabled="submitting" @click="applyEndPreset(168)">+7 天</MkButton>
						<MkButton small rounded :disabled="submitting" @click="applyEndPreset(720)">+30 天</MkButton>
					</div>
				</div>
			</FormSplit>

			<MkTextarea v-model="form.description" :disabled="submitting" placeholder="例如：快来（">
				<template #label>活动简介</template>
				<template #caption>展示在引导弹窗与正式抽奖页顶部，最多 2000 字</template>
			</MkTextarea>

			<FormSplit :minWidth="240">
				<div>
					<MkSwitch v-if="!editingLottery" v-model="form.startImmediately" :disabled="submitting">
						<template #label>发布后立即开始</template>
						<template #caption>关闭后可自定义定时开始时间</template>
					</MkSwitch>
					<div v-if="!form.startImmediately || editingLottery" :class="$style.datetimeField">
						<label :class="$style.fieldLabel">开始时间</label>
						<input
							v-model="form.startsAtLocal"
							type="datetime-local"
							:class="$style.datetimeInput"
							:disabled="submitting || editPrizesLocked"
						>
						<div v-if="editPrizesLocked" :class="$style.fieldHint">已有用户中奖，开始时间不可再修改</div>
					</div>
				</div>

				<div :class="$style.datetimeField">
					<label :class="$style.fieldLabel">结束时间</label>
					<input
						v-model="form.endsAtLocal"
						type="datetime-local"
						:class="$style.datetimeInput"
						:disabled="submitting"
					>
					<div :class="$style.fieldHint">必须晚于开始时间；到期后自动结束</div>
				</div>
			</FormSplit>

			<!-- 奖品等级配置器 -->
			<div :class="$style.prizeBuilder">
				<div :class="$style.prizeBuilderHead">
					<div>
						<div :class="$style.fieldLabel"><i class="ti ti-trophy"></i> 奖品等级配置</div>
						<div :class="$style.fieldHint">等级序号 1 为最高奖（金色特效），2 为紫色特效，3 为蓝色特效，其余为主题色；支持同一等级下配置多份奖品</div>
					</div>
					<div :class="$style.prizeBuilderActions">
						<MkButton v-if="!editingLottery" small rounded :disabled="submitting" @click="fillExamplePrizes">
							<i class="ti ti-wand"></i> 填入示例
						</MkButton>
						<MkButton small rounded :disabled="submitting || editPrizesLocked || form.prizes.length >= 50" @click="addPrizeRow">
							<i class="ti ti-plus"></i> 添加奖品
						</MkButton>
					</div>
				</div>

				<MkInfo v-if="editPrizesLocked" warn>该活动已有用户中奖，为保障公平与账目一致，奖品配置已锁定，仅可修改名称、简介与结束时间。</MkInfo>

				<div :class="$style.prizeRows">
					<div v-for="(row, idx) in form.prizes" :key="row.key" :class="$style.prizeEditCard">
						<div :class="$style.prizeEditTop">
							<div :class="$style.prizeRowOrder">
								<span
									:class="[
										$style.rankDot,
										row.tierOrder <= 1 ? $style.rankDot1 :
										row.tierOrder === 2 ? $style.rankDot2 :
										row.tierOrder === 3 ? $style.rankDot3 :
										$style.rankDotOther,
									]"
								>#{{ row.tierOrder }}</span>
								<input
									v-model.number="row.tierOrder"
									type="number"
									min="1"
									max="100"
									:class="$style.numInputSmall"
									:disabled="submitting || editPrizesLocked"
									title="等级序号（决定排序与特效色）"
								>
							</div>
							<div :class="$style.prizeEditNameWrap">
								<MkInput
									v-model="row.tierName"
									type="text"
									small
									:disabled="submitting || editPrizesLocked"
									placeholder="等级名称（如：一等奖）"
								/>
							</div>
							<button
								type="button"
								class="_button"
								:class="$style.removeRowBtn"
								:disabled="submitting || editPrizesLocked || form.prizes.length <= 1"
								title="删除此奖品"
								@click="removePrizeRow(idx)"
							>
								<i class="ti ti-trash"></i>
							</button>
						</div>
						<div :class="$style.prizeEditBottom">
							<label :class="$style.miniField">
								<span>奖励额度</span>
								<MkInput
									v-model="row.creditAmount"
									type="number"
									small
									:min="0.01"
									:max="100000"
									:step="0.01"
									:disabled="submitting || editPrizesLocked"
									placeholder="如 2027"
								/>
							</label>
							<label :class="$style.miniField">
								<span>份数</span>
								<MkInput
									v-model="row.totalQuantity"
									type="number"
									small
									:min="1"
									:max="100000"
									:step="1"
									:disabled="submitting || editPrizesLocked"
									placeholder="如 2"
								/>
							</label>
							<label :class="[$style.miniField, $style.miniFieldWide]">
								<span>奖品说明（可选）</span>
								<MkInput
									v-model="row.prizeLabel"
									type="text"
									small
									:disabled="submitting || editPrizesLocked"
									placeholder="默认展示额度"
								/>
							</label>
						</div>
					</div>
				</div>

				<div :class="$style.prizeBuilderSummary">
					<span>共 <b>{{ form.prizes.length }}</b> 档奖品</span>
					<span>总份数 <b>{{ formTotalQuantity }}</b> 份</span>
					<span>奖池总额度 <b>{{ formTotalCredit.toFixed(2) }}</b> 额度</span>
				</div>
			</div>

			<div v-if="formError" :class="$style.formError"><i class="ti ti-alert-circle"></i> {{ formError }}</div>

			<div :class="$style.formSubmitRow">
				<MkButton primary rounded :disabled="submitting" :wait="submitting" @click="submitForm">
					<i :class="editingLottery ? 'ti ti-check' : 'ti ti-rocket'"></i>
					{{ editingLottery ? '保存修改' : '发布抽奖活动' }}
				</MkButton>
				<MkButton v-if="editingLottery" rounded :disabled="submitting" @click="cancelEdit">
					取消编辑
				</MkButton>
			</div>
		</div>
	</MkFolder>

	<!-- 活动列表 -->
	<MkFolder :defaultOpen="true">
		<template #icon><i class="ti ti-list-details"></i></template>
		<template #label>抽奖活动列表 ({{ total }})</template>
		<div class="_gaps">
			<div :class="$style.listToolbar">
				<div :class="$style.statusFilterBar">
					<button
						v-for="tab in statusTabs"
						:key="tab.value"
						type="button"
						class="_button"
						:class="[$style.filterTab, statusFilter === tab.value ? $style.filterTabActive : null]"
						@click="onStatusFilterChange(tab.value)"
					>{{ tab.label }}</button>
				</div>
				<MkButton small rounded :disabled="listLoading" @click="loadList()">
					<i class="ti ti-refresh"></i> 刷新
				</MkButton>
			</div>

			<MkLoading v-if="listLoading && items.length === 0"/>
			<MkResult v-else-if="listError && items.length === 0" type="error" :text="listError">
				<MkButton primary rounded @click="loadList()">重试</MkButton>
			</MkResult>
			<MkResult v-else-if="items.length === 0" type="empty" text="暂无符合条件的抽奖活动"/>

			<div v-else :class="$style.lotteryList">
				<div
					v-for="item in items"
					:key="item.id"
					:class="[$style.lotteryCard, selectedDetailId === item.id ? $style.lotteryCardSelected : null]"
				>
					<div :class="$style.lotteryCardTop">
						<div :class="$style.lotteryTitleBlock">
							<span :class="$style.lotteryName">{{ item.name }}</span>
							<span
								:class="[
									$style.statusChip,
									item.status === 'active' && item.remainingPrizes > 0 ? $style.statusActive :
									item.status === 'scheduled' ? $style.statusScheduled :
									item.status === 'stopped' ? $style.statusStopped :
									$style.statusEnded,
								]"
							>
								{{ lotteryStatusLabel(item.status, item.remainingPrizes) }}
							</span>
						</div>
						<div :class="$style.lotteryActions">
							<MkButton small rounded :primary="selectedDetailId === item.id" @click="openDetail(item.id)">
								<i class="ti ti-chart-bar"></i> 详细数据
							</MkButton>
							<MkButton small rounded @click="previewLotteryPage(item.id)">
								<i class="ti ti-external-link"></i> 预览页
							</MkButton>
							<MkButton v-if="item.status !== 'stopped'" small rounded @click="startEdit(item)">
								<i class="ti ti-pencil"></i> 编辑
							</MkButton>
							<MkButton
								v-if="item.status === 'active' || item.status === 'scheduled'"
								small
								rounded
								danger
								:disabled="stoppingId === item.id"
								@click="confirmStop(item)"
							>
								<i class="ti ti-player-stop"></i> 停止抽奖
							</MkButton>
						</div>
					</div>

					<p v-if="item.description" :class="$style.lotteryDesc">{{ item.description }}</p>

					<div :class="$style.lotteryMetaRow">
						<span><i class="ti ti-clock"></i> {{ formatLotteryDateTime(item.startsAt) }} ～ {{ formatLotteryDateTime(item.endsAt) }}</span>
						<span v-if="item.stoppedAt"><i class="ti ti-ban"></i> 停止于 {{ formatLotteryDateTime(item.stoppedAt) }}</span>
						<span><i class="ti ti-login"></i> 进入 {{ item.enteredCount }} 人</span>
						<span><i class="ti ti-trophy"></i> 中奖 {{ item.winnerCount }} / {{ item.totalPrizes }} 份</span>
						<span><i class="ti ti-eye-off"></i> 不再显示 {{ item.dismissedCount }} 人</span>
						<span><i class="ti ti-coins"></i> 已发 {{ item.totalCreditIssued.toFixed(2) }} / {{ item.totalCreditConfigured.toFixed(2) }} 额度</span>
					</div>

					<!-- 进度条 -->
					<div :class="$style.progressTrack">
						<div
							:class="$style.progressFill"
							:style="{ width: `${item.totalPrizes > 0 ? Math.min(100, Math.round(((item.totalPrizes - item.remainingPrizes) / item.totalPrizes) * 100)) : 0}%` }"
						></div>
					</div>

					<!-- 奖品余量速览 -->
					<div :class="$style.prizeChipsRow">
						<span
							v-for="p in item.prizes"
							:key="p.id"
							:class="[
								$style.miniPrizeChip,
								p.tierOrder <= 1 ? $style.chipTier1 :
								p.tierOrder === 2 ? $style.chipTier2 :
								p.tierOrder === 3 ? $style.chipTier3 :
								$style.chipTierOther,
							]"
						>
							<i :class="tierIconClass(p.tierOrder)"></i>
							{{ p.tierName }}：{{ formatLotteryCredit(p.creditAmount) }}额度（余 {{ p.remainingQuantity }}/{{ p.totalQuantity }}）
						</span>
					</div>
				</div>
			</div>

			<MkPagerBar
				v-if="total > 0"
				:page="page"
				:total="total"
				:pageSize="pageSize"
				:loading="listLoading"
				@update:page="onPageChange"
				@update:pageSize="onPageSizeChange"
			/>
		</div>
	</MkFolder>

	<!-- 单场活动详细数据面板 -->
	<div v-if="selectedDetailId" ref="detailAnchorEl" v-panel :class="$style.detailPanel">
		<div :class="$style.detailHead">
			<div>
				<h3 :class="$style.detailTitle">
					<i class="ti ti-chart-bar"></i>
					{{ detailLottery ? detailLottery.name : '加载活动数据…' }}
					<span
						v-if="detailLottery"
						:class="[
							$style.statusChip,
							detailLottery.status === 'active' && detailLottery.remainingPrizes > 0 ? $style.statusActive :
							detailLottery.status === 'scheduled' ? $style.statusScheduled :
							detailLottery.status === 'stopped' ? $style.statusStopped :
							$style.statusEnded,
						]"
					>{{ lotteryStatusLabel(detailLottery.status, detailLottery.remainingPrizes) }}</span>
				</h3>
				<div v-if="detailLottery" :class="$style.detailSub">
					活动 ID：{{ detailLottery.id }} · {{ formatLotteryDateTime(detailLottery.startsAt) }} ～ {{ formatLotteryDateTime(detailLottery.endsAt) }}
				</div>
			</div>
			<div :class="$style.detailHeadActions">
				<MkButton small rounded :disabled="detailLoading" @click="loadDetail()">
					<i class="ti ti-refresh"></i> 刷新数据
				</MkButton>
				<MkButton
					v-if="detailLottery && (detailLottery.status === 'active' || detailLottery.status === 'scheduled')"
					small
					rounded
					danger
					:disabled="stoppingId === detailLottery.id"
					@click="confirmStop(detailLottery)"
				>
					<i class="ti ti-player-stop"></i> 停止抽奖
				</MkButton>
				<MkButton small rounded @click="selectedDetailId = null">
					<i class="ti ti-x"></i> 收起
				</MkButton>
			</div>
		</div>

		<MkLoading v-if="detailLoading && !detailLottery"/>
		<MkResult v-else-if="detailError && !detailLottery" type="error" :text="detailError">
			<MkButton primary rounded @click="loadDetail()">重试</MkButton>
		</MkResult>

		<template v-else-if="detailLottery">
			<!-- KPI 统计卡 -->
			<div :class="$style.kpiGrid">
				<div :class="$style.kpiCard">
					<span :class="$style.kpiLabel">参与进入人数</span>
					<span :class="$style.kpiValue">{{ detailLottery.enteredCount }}</span>
				</div>
				<div :class="$style.kpiCard">
					<span :class="$style.kpiLabel">实际中奖人数</span>
					<span :class="$style.kpiValue">{{ detailLottery.winnerCount }}</span>
				</div>
				<div :class="$style.kpiCard">
					<span :class="$style.kpiLabel">不再显示人数</span>
					<span :class="$style.kpiValue">{{ detailLottery.dismissedCount }}</span>
				</div>
				<div :class="$style.kpiCard">
					<span :class="$style.kpiLabel">奖品领取进度</span>
					<span :class="$style.kpiValue">
						{{ detailLottery.totalPrizes - detailLottery.remainingPrizes }} / {{ detailLottery.totalPrizes }}
					</span>
				</div>
				<div :class="$style.kpiCard">
					<span :class="$style.kpiLabel">已发放额度</span>
					<span :class="[$style.kpiValue, $style.kpiAccent]">{{ detailLottery.totalCreditIssued.toFixed(2) }}</span>
				</div>
				<div :class="$style.kpiCard">
					<span :class="$style.kpiLabel">奖池总额度</span>
					<span :class="$style.kpiValue">{{ detailLottery.totalCreditConfigured.toFixed(2) }}</span>
				</div>
			</div>

			<!-- 各奖品等级发放明细表 -->
			<div :class="$style.subSection">
				<div :class="$style.subSectionTitle"><i class="ti ti-trophy"></i> 各奖品等级发放统计</div>
				<div :class="$style.prizeTable">
					<div :class="$style.tableHeadRow">
						<span>等级</span>
						<span>单份额度</span>
						<span>总份数</span>
						<span>已抽中</span>
						<span>剩余份数</span>
						<span>已发额度</span>
						<span>领取率</span>
					</div>
					<div v-for="p in detailLottery.prizes" :key="p.id" :class="$style.tableDataRow">
						<span>
							<span
								:class="[
									$style.miniPrizeChip,
									p.tierOrder <= 1 ? $style.chipTier1 :
									p.tierOrder === 2 ? $style.chipTier2 :
									p.tierOrder === 3 ? $style.chipTier3 :
									$style.chipTierOther,
								]"
							>
								<i :class="tierIconClass(p.tierOrder)"></i> {{ p.tierName }}
							</span>
							<span v-if="p.prizeLabel" :class="$style.tableSubLabel"> {{ p.prizeLabel }}</span>
						</span>
						<span :class="$style.monoCell">{{ formatLotteryCredit(p.creditAmount) }}</span>
						<span :class="$style.monoCell">{{ p.totalQuantity }}</span>
						<span :class="$style.monoCell">{{ p.drawnQuantity }}</span>
						<span :class="$style.monoCell">{{ p.remainingQuantity }}</span>
						<span :class="[$style.monoCell, $style.creditCell]">{{ (p.drawnQuantity * p.creditAmount).toFixed(2) }}</span>
						<span :class="$style.monoCell">{{ p.totalQuantity > 0 ? ((p.drawnQuantity / p.totalQuantity) * 100).toFixed(1) : '0.0' }}%</span>
					</div>
				</div>
			</div>

			<!-- 中奖用户明细表 -->
			<div :class="$style.subSection">
				<div :class="$style.recordsTitleBar">
					<div :class="$style.subSectionTitle"><i class="ti ti-users"></i> 中奖用户明细 ({{ detailRecordsTotal }})</div>
					<MkButton small rounded :disabled="detailRecords.length === 0" @click="exportCurrentRecordsCsv">
						<i class="ti ti-download"></i> 导出本页 CSV
					</MkButton>
				</div>
				<div :class="$style.recordsFilterRow">
					<select v-model="detailTierFilter" :class="$style.nativeSelect" @change="onDetailFilterChange">
						<option :value="null">全部等级</option>
						<option v-for="t in detailDistinctTiers" :key="t.tierOrder" :value="t.tierOrder">{{ t.tierName }}</option>
					</select>
					<div :class="$style.searchInputWrap">
						<MkInput
							v-model="detailSearchQuery"
							type="text"
							small
							placeholder="搜索用户名或 ID"
							@keydown.enter="onDetailFilterChange"
						/>
					</div>
					<MkButton small rounded :disabled="detailLoading" @click="onDetailFilterChange">
						<i class="ti ti-search"></i> 查询
					</MkButton>
				</div>

				<MkResult v-if="!detailLoading && detailRecords.length === 0" type="empty" text="暂无中奖记录"/>
				<div v-else :class="$style.recordsTable">
					<div :class="$style.tableHeadRow">
						<span>中奖用户</span>
						<span>中奖等级</span>
						<span>发放额度</span>
						<span>中奖时间</span>
						<span>流水 ID</span>
					</div>
					<div v-for="rec in detailRecords" :key="rec.id" :class="$style.tableDataRow">
						<span :class="$style.userCell">
							<MkAvatar v-if="rec.user" :user="rec.user" :class="$style.tableAvatar" :disablePreview="true"/>
							<MkUserAcctInline v-if="rec.user" :user="rec.user"/>
							<span v-else :class="$style.monoCell">{{ rec.userId }}</span>
						</span>
						<span>
							<span
								:class="[
									$style.miniPrizeChip,
									rec.tierOrder <= 1 ? $style.chipTier1 :
									rec.tierOrder === 2 ? $style.chipTier2 :
									rec.tierOrder === 3 ? $style.chipTier3 :
									$style.chipTierOther,
								]"
							>
								<i :class="tierIconClass(rec.tierOrder)"></i> {{ rec.tierName }}
							</span>
						</span>
						<span :class="[$style.monoCell, $style.creditCell]">+{{ formatLotteryCredit(rec.creditAmount) }}</span>
						<span :class="$style.monoCell">{{ formatLotteryDateTime(rec.drawnAt) }}</span>
						<span :class="$style.monoCell">{{ rec.usageLogId ?? '-' }}</span>
					</div>
				</div>

				<MkPagerBar
					v-if="detailRecordsTotal > 0"
					:page="detailPage"
					:total="detailRecordsTotal"
					:pageSize="detailPageSize"
					:loading="detailLoading"
					@update:page="onDetailPageChange"
					@update:pageSize="onDetailPageSizeChange"
				/>
			</div>
		</template>
	</div>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, reactive, ref, useTemplateRef } from 'vue';
import MkButton from '@/components/MkButton.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkAvatar from '@/components/global/MkAvatar.vue';
import MkUserAcctInline from '@/components/MkUserAcctInline.vue';
import MkPagerBar from '@/components/agent-report/MkPagerBar.vue';
import FormSplit from '@/components/form/split.vue';
import * as os from '@/os.js';
import { useRouter } from '@/router.js';
import { formatApiError } from '@/utility/misskey-api.js';
import {
	formatLotteryCredit,
	formatLotteryDateTime,
	lotteryApi,
	lotteryStatusLabel,
	tierIconClass,
	toDatetimeLocalValue,
} from '@/utility/agent-lottery.js';
import type {
	AdminLottery,
	AdminWinnerRecord,
	LotteryPrizeInput,
	LotteryStatus,
} from '@/utility/agent-lottery.js';

const router = useRouter();
const detailAnchorEl = useTemplateRef('detailAnchorEl');

type PrizeFormRow = {
	key: number;
	tierOrder: number;
	tierName: string;
	creditAmount: number | null;
	totalQuantity: number | null;
	prizeLabel: string;
};

let nextPrizeRowKey = 1;

function createPrizeRow(tierOrder: number, tierName = '', creditAmount: number | null = null, totalQuantity: number | null = null, prizeLabel = ''): PrizeFormRow {
	return {
		key: nextPrizeRowKey++,
		tierOrder,
		tierName,
		creditAmount,
		totalQuantity,
		prizeLabel,
	};
}

function defaultEndLocal(): string {
	return toDatetimeLocalValue(new Date(Date.now() + 7 * 24 * 3600_000));
}

const showEditor = ref(true);
const editingLottery = ref<AdminLottery | null>(null);
const submitting = ref(false);
const formError = ref<string | null>(null);

const form = reactive({
	name: '',
	description: '',
	startImmediately: true,
	startsAtLocal: toDatetimeLocalValue(new Date()),
	endsAtLocal: defaultEndLocal(),
	prizes: [
		createPrizeRow(1, '一等奖', null, null),
		createPrizeRow(2, '二等奖', null, null),
		createPrizeRow(3, '三等奖', null, null),
	] as PrizeFormRow[],
});

const editPrizesLocked = computed(() => Boolean(editingLottery.value && editingLottery.value.winnerCount > 0));

const formTotalQuantity = computed(() =>
	form.prizes.reduce((sum, r) => sum + (Number.isFinite(Number(r.totalQuantity)) && Number(r.totalQuantity) > 0 ? Math.trunc(Number(r.totalQuantity)) : 0), 0),
);

const formTotalCredit = computed(() =>
	form.prizes.reduce((sum, r) => {
		const amt = Number(r.creditAmount);
		const qty = Math.trunc(Number(r.totalQuantity));
		if (Number.isFinite(amt) && amt > 0 && Number.isFinite(qty) && qty > 0) {
			return sum + amt * qty;
		}
		return sum;
	}, 0),
);

function applyEndPreset(hours: number) {
	const base = (!form.startImmediately && form.startsAtLocal)
		? new Date(form.startsAtLocal)
		: new Date();
	const startMs = Number.isNaN(base.getTime()) ? Date.now() : base.getTime();
	form.endsAtLocal = toDatetimeLocalValue(new Date(startMs + hours * 3600_000));
}

function fillExamplePrizes() {
	if (!form.name.trim()) form.name = '元旦迎新抽奖';
	if (!form.description.trim()) form.description = '快来（';
	form.prizes = [
		createPrizeRow(1, '一等奖', 2027, 2),
		createPrizeRow(2, '二等奖', 202.7, 30),
		createPrizeRow(3, '三等奖', 20.27, 100),
	];
	formError.value = null;
}

function addPrizeRow() {
	const nextOrder = form.prizes.length + 1;
	form.prizes.push(createPrizeRow(nextOrder, `${nextOrder}等奖`, null, null));
}

function removePrizeRow(index: number) {
	if (form.prizes.length <= 1) return;
	form.prizes.splice(index, 1);
}

function resetForm() {
	editingLottery.value = null;
	form.name = '';
	form.description = '';
	form.startImmediately = true;
	form.startsAtLocal = toDatetimeLocalValue(new Date());
	form.endsAtLocal = defaultEndLocal();
	form.prizes = [
		createPrizeRow(1, '一等奖', null, null),
		createPrizeRow(2, '二等奖', null, null),
		createPrizeRow(3, '三等奖', null, null),
	];
	formError.value = null;
}

function startEdit(item: AdminLottery) {
	editingLottery.value = item;
	form.name = item.name;
	form.description = item.description;
	form.startImmediately = false;
	form.startsAtLocal = toDatetimeLocalValue(new Date(item.startsAt));
	form.endsAtLocal = toDatetimeLocalValue(new Date(item.endsAt));
	form.prizes = item.prizes.map(p => createPrizeRow(
		p.tierOrder,
		p.tierName,
		p.creditAmount,
		p.totalQuantity,
		p.prizeLabel ?? '',
	));
	formError.value = null;
	window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cancelEdit() {
	resetForm();
}

function validateAndBuildPrizes(): LotteryPrizeInput[] | null {
	const built: LotteryPrizeInput[] = [];
	for (let i = 0; i < form.prizes.length; i++) {
		const row = form.prizes[i];
		const tierName = row.tierName.trim();
		if (!tierName || tierName.length > 64) {
			formError.value = `第 ${i + 1} 档奖品等级名称需为 1～64 字。`;
			return null;
		}
		const tierOrder = Math.trunc(Number(row.tierOrder));
		if (!Number.isInteger(tierOrder) || tierOrder < 1 || tierOrder > 100) {
			formError.value = `第 ${i + 1} 档等级序号需为 1～100 的整数。`;
			return null;
		}
		const creditAmount = Number(row.creditAmount);
		const rounded = Math.round(creditAmount * 100) / 100;
		if (!Number.isFinite(creditAmount) || creditAmount < 0.01 || creditAmount > 100000 || Math.abs(creditAmount - rounded) > 1e-9) {
			formError.value = `第 ${i + 1} 档「${tierName}」的奖励额度需在 0.01～100000 之间且最多两位小数。`;
			return null;
		}
		const totalQuantity = Number(row.totalQuantity);
		if (!Number.isInteger(totalQuantity) || totalQuantity < 1 || totalQuantity > 100000) {
			formError.value = `第 ${i + 1} 档「${tierName}」的份数需为 1～100000 的整数。`;
			return null;
		}
		const label = row.prizeLabel.trim();
		if (label.length > 120) {
			formError.value = `第 ${i + 1} 档奖品说明最多 120 字。`;
			return null;
		}
		built.push({
			tierOrder,
			tierName,
			creditAmount: rounded,
			totalQuantity,
			prizeLabel: label === '' ? null : label,
		});
	}
	return built;
}

async function submitForm() {
	formError.value = null;
	const name = form.name.trim();
	if (!name || name.length > 120) {
		formError.value = '请填写 1～120 字的抽奖名称。';
		return;
	}
	const description = form.description.trim();
	if (description.length > 2000) {
		formError.value = '活动简介最多 2000 字。';
		return;
	}
	const endsAtDate = new Date(form.endsAtLocal);
	if (!form.endsAtLocal || Number.isNaN(endsAtDate.getTime())) {
		formError.value = '请选择有效的结束时间。';
		return;
	}

	let startsAtIso: string | null = null;
	if (!form.startImmediately || editingLottery.value) {
		const startsAtDate = new Date(form.startsAtLocal);
		if (!form.startsAtLocal || Number.isNaN(startsAtDate.getTime())) {
			formError.value = '请选择有效的开始时间。';
			return;
		}
		if (endsAtDate.getTime() <= startsAtDate.getTime()) {
			formError.value = '结束时间必须晚于开始时间。';
			return;
		}
		startsAtIso = startsAtDate.toISOString();
	} else if (endsAtDate.getTime() <= Date.now()) {
		formError.value = '立即开始时，结束时间必须晚于当前时间。';
		return;
	}

	const prizes = editPrizesLocked.value ? null : validateAndBuildPrizes();
	if (!editPrizesLocked.value && !prizes) return;

	if (!editingLottery.value) {
		const { canceled } = await os.confirm({
			type: 'question',
			text: `确定发布抽奖「${name}」吗？共 ${prizes!.length} 档奖品、${formTotalQuantity.value} 份、奖池合计 ${formTotalCredit.value.toFixed(2)} 额度。`,
		});
		if (canceled) return;
	}

	submitting.value = true;
	try {
		if (editingLottery.value) {
			const payload: Parameters<typeof lotteryApi.adminUpdate>[0] = {
				lotteryId: editingLottery.value.id,
				name,
				description,
				endsAt: endsAtDate.toISOString(),
			};
			if (!editPrizesLocked.value && startsAtIso && prizes) {
				payload.startsAt = startsAtIso;
				payload.prizes = prizes;
			}
			const updated = await lotteryApi.adminUpdate(payload);
			os.success();
			resetForm();
			await loadList();
			if (selectedDetailId.value === updated.id) {
				await loadDetail();
			}
		} else {
			const created = await lotteryApi.adminCreate({
				name,
				description,
				startsAt: startsAtIso,
				endsAt: endsAtDate.toISOString(),
				prizes: prizes!,
			});
			os.success();
			resetForm();
			page.value = 1;
			await loadList();
			openDetail(created.id);
		}
	} catch (err) {
		formError.value = formatApiError(err);
	} finally {
		submitting.value = false;
	}
}

// 活动列表状态
const statusTabs: Array<{ value: 'all' | LotteryStatus; label: string }> = [
	{ value: 'all', label: '全部' },
	{ value: 'active', label: '进行中' },
	{ value: 'scheduled', label: '即将开始' },
	{ value: 'ended', label: '已结束' },
	{ value: 'stopped', label: '已停止' },
];

const statusFilter = ref<'all' | LotteryStatus>('all');
const page = ref(1);
const pageSize = ref(10);
const total = ref(0);
const items = ref<AdminLottery[]>([]);
const listLoading = ref(false);
const listError = ref<string | null>(null);
const stoppingId = ref<string | null>(null);
let listSeq = 0;

async function loadList() {
	const seq = ++listSeq;
	listLoading.value = true;
	listError.value = null;
	try {
		const res = await lotteryApi.adminList({
			status: statusFilter.value,
			page: page.value,
			pageSize: pageSize.value,
		});
		if (seq !== listSeq) return;
		items.value = res.items;
		total.value = res.total;
	} catch (err) {
		if (seq !== listSeq) return;
		listError.value = formatApiError(err);
	} finally {
		if (seq === listSeq) listLoading.value = false;
	}
}

function onStatusFilterChange(next: 'all' | LotteryStatus) {
	if (statusFilter.value === next) return;
	statusFilter.value = next;
	page.value = 1;
	void loadList();
}

function onPageChange(p: number) {
	page.value = p;
	void loadList();
}

function onPageSizeChange(sz: number) {
	pageSize.value = sz;
	page.value = 1;
	void loadList();
}

function previewLotteryPage(id: string) {
	router.push(`/agents/lottery/${id}` as '/agents/lottery/:lotteryId');
}

async function confirmStop(item: AdminLottery) {
	const { canceled } = await os.confirm({
		type: 'warning',
		text: `确定要立即停止抽奖「${item.name}」吗？停止后用户将无法再参与或抽奖，且不可恢复（已发放的额度不受影响）。`,
	});
	if (canceled) return;
	stoppingId.value = item.id;
	try {
		await lotteryApi.adminStop(item.id);
		os.success();
		await loadList();
		if (selectedDetailId.value === item.id) {
			await loadDetail();
		}
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		stoppingId.value = null;
	}
}

// 详情数据状态
const selectedDetailId = ref<string | null>(null);
const detailLottery = ref<AdminLottery | null>(null);
const detailRecords = ref<AdminWinnerRecord[]>([]);
const detailRecordsTotal = ref(0);
const detailPage = ref(1);
const detailPageSize = ref(20);
const detailTierFilter = ref<number | null>(null);
const detailSearchQuery = ref('');
const detailLoading = ref(false);
const detailError = ref<string | null>(null);
let detailSeq = 0;

const detailDistinctTiers = computed(() => {
	const seen = new Map<number, string>();
	for (const p of detailLottery.value?.prizes ?? []) {
		if (!seen.has(p.tierOrder)) seen.set(p.tierOrder, p.tierName);
	}
	return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([tierOrder, tierName]) => ({ tierOrder, tierName }));
});

async function openDetail(id: string) {
	selectedDetailId.value = id;
	detailPage.value = 1;
	detailTierFilter.value = null;
	detailSearchQuery.value = '';
	await loadDetail();
	await nextTick();
	detailAnchorEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadDetail() {
	const id = selectedDetailId.value;
	if (!id) return;
	const seq = ++detailSeq;
	detailLoading.value = true;
	detailError.value = null;
	try {
		const params: Parameters<typeof lotteryApi.adminDetail>[0] = {
			lotteryId: id,
			page: detailPage.value,
			pageSize: detailPageSize.value,
		};
		if (detailTierFilter.value != null) params.tierOrder = detailTierFilter.value;
		const q = detailSearchQuery.value.trim();
		if (q !== '') params.query = q;

		const res = await lotteryApi.adminDetail(params);
		if (seq !== detailSeq) return;
		detailLottery.value = res.lottery;
		detailRecords.value = res.records.items;
		detailRecordsTotal.value = res.records.total;
	} catch (err) {
		if (seq !== detailSeq) return;
		detailError.value = formatApiError(err);
	} finally {
		if (seq === detailSeq) detailLoading.value = false;
	}
}

function onDetailFilterChange() {
	detailPage.value = 1;
	void loadDetail();
}

function onDetailPageChange(p: number) {
	detailPage.value = p;
	void loadDetail();
}

function onDetailPageSizeChange(sz: number) {
	detailPageSize.value = sz;
	detailPage.value = 1;
	void loadDetail();
}

function escapeCsvCell(val: string | number | null | undefined): string {
	const s = val == null ? '' : String(val);
	if (s.includes(',') || s.includes('"') || s.includes('\n')) {
		return `"${s.replace(/"/g, '""')}"`;
	}
	return s;
}

function exportCurrentRecordsCsv() {
	if (!detailLottery.value || detailRecords.value.length === 0) return;
	const header = ['用户ID', '用户名', '中奖等级', '发放额度', '中奖时间', '流水ID'];
	const lines = [header.join(',')];
	for (const rec of detailRecords.value) {
		const acct = rec.user ? (rec.user.host ? `@${rec.user.username}@${rec.user.host}` : `@${rec.user.username}`) : rec.userId;
		lines.push([
			escapeCsvCell(rec.userId),
			escapeCsvCell(acct),
			escapeCsvCell(rec.tierName),
			escapeCsvCell(rec.creditAmount.toFixed(2)),
			escapeCsvCell(formatLotteryDateTime(rec.drawnAt)),
			escapeCsvCell(rec.usageLogId ?? ''),
		].join(','));
	}
	const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
	const url = URL.createObjectURL(blob);
	const a = window.document.createElement('a');
	a.href = url;
	a.download = `lottery-${detailLottery.value.id}-winners-p${detailPage.value}.csv`;
	a.click();
	URL.revokeObjectURL(url);
}

onMounted(() => {
	void loadList();
});
</script>

<style lang="scss" module>
.fieldLabel {
	font-size: 0.85em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
	margin-bottom: 6px;
}

.fieldHint {
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
	margin-top: 4px;
}

.quickTimeBox {
	display: flex;
	flex-direction: column;
	justify-content: flex-end;
}

.quickTimeBtns {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.datetimeField {
	display: flex;
	flex-direction: column;
	margin-top: 6px;
}

.datetimeInput {
	width: 100%;
	box-sizing: border-box;
	padding: 9px 12px;
	border-radius: 10px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	font: inherit;
	font-size: 14px;

	&:disabled {
		opacity: 0.55;
	}
}

.prizeBuilder {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 14px;
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
}

.prizeBuilderHead {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 10px;
}

.prizeBuilderActions {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.prizeRows {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.prizeEditCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px 12px;
	border-radius: 12px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
}

.prizeEditTop {
	display: flex;
	align-items: center;
	gap: 8px;
}

.prizeEditNameWrap {
	flex: 1;
	min-width: 0;
}

.prizeEditBottom {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
}

.miniField {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;

	> span {
		font-size: 0.74em;
		font-weight: 600;
		color: var(--MI_THEME-fgTransparentWeak);
	}
}

.miniFieldWide {
	min-width: 0;
}

.prizeRowOrder {
	display: flex;
	align-items: center;
	gap: 6px;
}

.rankDot {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 28px;
	height: 24px;
	padding: 0 5px;
	border-radius: 999px;
	font-size: 0.76em;
	font-weight: 800;
	flex-shrink: 0;
}

.rankDot1 {
	background: rgba(245, 158, 11, 0.2);
	color: #d97706;
}

.rankDot2 {
	background: rgba(139, 92, 246, 0.18);
	color: #8b5cf6;
}

.rankDot3 {
	background: rgba(14, 165, 233, 0.18);
	color: #0284c7;
}

.rankDotOther {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}

.numInputSmall {
	width: 52px;
	padding: 6px 6px;
	border-radius: 8px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font: inherit;
	font-size: 0.85em;
	text-align: center;
}

.removeRowBtn {
	width: 32px;
	height: 32px;
	border-radius: 8px;
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover:not(:disabled) {
		color: #ef4444;
		background: rgba(239, 68, 68, 0.12);
	}

	&:disabled {
		opacity: 0.35;
	}
}

.prizeBuilderSummary {
	display: flex;
	flex-wrap: wrap;
	gap: 16px;
	padding-top: 8px;
	border-top: 1px dashed var(--MI_THEME-divider);
	font-size: 0.86em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;

	b {
		color: var(--MI_THEME-fg);
	}
}

.formError {
	padding: 10px 12px;
	border-radius: 10px;
	font-size: 0.86em;
	font-weight: 600;
	color: #ef4444;
	background: rgba(239, 68, 68, 0.1);
	border: 1px solid rgba(239, 68, 68, 0.28);
}

.formSubmitRow {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}

/* 活动列表 */
.listToolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 10px;
}

.statusFilterBar {
	display: flex;
	flex-wrap: nowrap;
	overflow-x: auto;
	gap: 3px;
	padding: 3px;
	border-radius: 9px;
	background: var(--MI_THEME-bg);
	max-width: 100%;
}

.filterTab {
	padding: 5px 11px;
	border-radius: 7px;
	font-size: 0.8em;
	font-weight: 600;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);
	transition: background-color 0.15s ease, color 0.15s ease;

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.filterTabActive {
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.lotteryList {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.lotteryCard {
	padding: 16px;
	border-radius: 14px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.lotteryCardSelected {
	border-color: var(--MI_THEME-accent);
	box-shadow: 0 0 0 1px var(--MI_THEME-accent);
}

.lotteryCardTop {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 10px;
}

.lotteryTitleBlock {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.lotteryName {
	font-size: 1.06em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
}

.lotteryActions {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.statusChip {
	display: inline-flex;
	align-items: center;
	padding: 3px 9px;
	border-radius: 999px;
	font-size: 0.76em;
	font-weight: 700;
}

.statusActive {
	background: rgba(16, 185, 129, 0.16);
	color: #10b981;
}

.statusScheduled {
	background: rgba(59, 130, 246, 0.16);
	color: #3b82f6;
}

.statusStopped {
	background: rgba(239, 68, 68, 0.14);
	color: #ef4444;
}

.statusEnded {
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fgTransparentWeak);
}

.lotteryDesc {
	margin: 0;
	font-size: 0.86em;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: pre-wrap;
	word-break: break-word;
}

.lotteryMetaRow {
	display: flex;
	flex-wrap: wrap;
	gap: 12px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.progressTrack {
	height: 6px;
	border-radius: 999px;
	background: var(--MI_THEME-divider);
	overflow: hidden;
}

.progressFill {
	height: 100%;
	border-radius: 999px;
	background: var(--MI_THEME-accent);
	transition: width 0.3s ease;
}

.prizeChipsRow {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.miniPrizeChip {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 9px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 700;
}

.chipTier1 {
	background: rgba(245, 158, 11, 0.18);
	color: #d97706;
}

.chipTier2 {
	background: rgba(139, 92, 246, 0.16);
	color: #8b5cf6;
}

.chipTier3 {
	background: rgba(14, 165, 233, 0.16);
	color: #0284c7;
}

.chipTierOther {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}

/* 详细数据面板 */
.detailPanel {
	padding: 20px;
	border-radius: 16px;
	display: flex;
	flex-direction: column;
	gap: 18px;
}

.detailHead {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 12px;
}

.detailTitle {
	margin: 0;
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
	font-size: 1.15em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
}

.detailSub {
	margin-top: 4px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.detailHeadActions {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}

.kpiGrid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 10px;
}

.kpiCard {
	padding: 12px 14px;
	border-radius: 12px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.kpiLabel {
	font-size: 0.78em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.kpiValue {
	font-size: 1.35em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
	font-variant-numeric: tabular-nums;
}

.kpiAccent {
	color: var(--MI_THEME-accent);
}

.subSection {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.subSectionTitle {
	font-size: 0.94em;
	font-weight: 800;
	color: var(--MI_THEME-fg);
	display: inline-flex;
	align-items: center;
	gap: 6px;
}

.recordsTitleBar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 8px;
}

.recordsFilterRow {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.searchInputWrap {
	flex: 1;
	min-width: 150px;
}

.nativeSelect {
	padding: 7px 10px;
	border-radius: 10px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fg);
	font: inherit;
	font-size: 0.85em;
}

/* 遵循 AGENTS.md 多列数据表规范：表级 grid + overflow-x:auto + display:contents 行 */
.prizeTable {
	display: grid;
	grid-template-columns: minmax(max-content, 1.8fr) repeat(6, minmax(max-content, 1fr));
	overflow-x: auto;
	border-radius: 12px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-bg);
}

.recordsTable {
	display: grid;
	grid-template-columns: minmax(max-content, 1.8fr) minmax(max-content, 1fr) minmax(max-content, 0.9fr) minmax(max-content, 1.2fr) minmax(max-content, 1.2fr);
	overflow-x: auto;
	border-radius: 12px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-bg);
}

.tableHeadRow {
	display: contents;

	> * {
		padding: 10px 10px;
		font-size: 0.8em;
		font-weight: 700;
		color: var(--MI_THEME-fgTransparentWeak);
		background: var(--MI_THEME-panel);
		border-bottom: 1px solid var(--MI_THEME-divider);
		white-space: nowrap;
	}

	> *:first-child {
		padding-left: 14px;
	}

	> *:last-child {
		padding-right: 14px;
	}
}

.tableDataRow {
	display: contents;

	> * {
		padding: 10px 10px;
		font-size: 0.86em;
		color: var(--MI_THEME-fg);
		border-bottom: 1px solid var(--MI_THEME-divider);
		display: flex;
		align-items: center;
		white-space: nowrap;
	}

	> *:first-child {
		padding-left: 14px;
	}

	> *:last-child {
		padding-right: 14px;
	}

	&:hover > * {
		background: var(--MI_THEME-accentedBg);
	}
}

.tableSubLabel {
	margin-left: 6px;
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.monoCell {
	font-variant-numeric: tabular-nums;
}

.creditCell {
	font-weight: 800;
	color: var(--MI_THEME-accent);
}

.userCell {
	gap: 8px;
}

.tableAvatar {
	width: 24px;
	height: 24px;
	border-radius: 50%;
	flex-shrink: 0;
}

@media (max-width: 560px) {
	.kpiGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.lotteryCard {
		padding: 13px;
	}

	.lotteryCardTop {
		flex-direction: column;
		align-items: stretch;
	}

	.detailPanel {
		padding: 14px;
	}

	.detailHead {
		flex-direction: column;
		align-items: stretch;
	}

	.prizeEditBottom {
		grid-template-columns: 1fr 1fr;
	}

	.miniFieldWide {
		grid-column: 1 / -1;
	}

	.datetimeInput,
	.nativeSelect,
	.numInputSmall {
		font-size: 16px;
	}
}
</style>
