<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<!-- 会话被管理员封禁：专用处置页面（仅导出/删除两个入口） -->
<div v-if="isSessionBannedPage" :class="$style.bannedRoot">
	<div :class="$style.bannedCard">
		<div :class="$style.bannedIcon"><i class="ti ti-shield-x"></i></div>
		<h1 :class="$style.bannedTitle">{{ i18n.ts._agents.sessionBannedTitle }}</h1>
		<p :class="$style.bannedDesc">{{ i18n.ts._agents.sessionBannedDesc }}</p>
		<div :class="$style.bannedReasonBlock">
			<div :class="$style.bannedReasonLabel">{{ i18n.ts._agents.sessionBannedReasonLabel }}</div>
			<div :class="$style.bannedReasonText">{{ bannedReasonDisplay }}</div>
		</div>
		<div :class="$style.bannedActions">
			<MkButton rounded :wait="contextExporting" :disabled="contextExporting" @click="exportSessionContext">
				<i class="ti ti-download"></i> {{ i18n.ts._agents.sessionBannedExport }}
			</MkButton>
			<MkButton rounded danger @click="deleteAgentSession">
				<i class="ti ti-trash"></i> {{ i18n.ts._agents.deleteSession }}
			</MkButton>
		</div>
	</div>
</div>
<PageWithHeader v-else v-model:tab="tab" :reversed="tab === 'chat'" :tabs="headerTabs" :hideHeader="isEmbeddedControl" :fitContent="isEmbeddedControl" narrowMergedRow :showBack="!isEmbeddedControl" :backPath="isReviewMode ? '/admin/agents-review?view=sessions' : '/chat'" :actions="headerActions">
		<div v-if="isReviewMode && session" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 700px); --MI_SPACER-max: 12px;">
			<div v-panel :class="$style.reviewBanner">
				<i class="ti ti-eye-check" :class="$style.reviewBannerIcon"></i>
				<div :class="$style.reviewBannerBody">
					<span :class="$style.reviewBannerTitle">只读审查模式</span>
					<span v-if="session.user" :class="$style.reviewBannerOwner" :title="`正在查看 ${reviewOwnerAcct} 的会话`">
						<MkAvatar :class="$style.reviewBannerAvatar" :user="session.user" :link="false" :preview="false"/>
						{{ reviewOwnerAcct }}
					</span>
					<span :class="$style.reviewBannerDesc">所有会话操作已禁用，仅可浏览与导出。</span>
					<span v-if="session.sessionModerationBanned" :class="$style.reviewBannerBanned">
						<i class="ti ti-shield-x"></i> 已封禁：{{ bannedReasonDisplay }}
					</span>
				</div>
				<MkButton rounded small @click="goAgentsReview">
					<i class="ti ti-shield-check"></i> 返回治理页
				</MkButton>
			</div>
		</div>
		<div v-if="isEmbeddedControl && loading" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 760px);">
			<XControlLoading/>
		</div>

		<div v-else-if="tab === 'chat'" :class="['_spacer', $style.chatSpacer]" style="--MI_SPACER-w: var(--agent-control-content-max-width, 700px);">
		<div v-if="!loading && session?.characterPublished === false" :class="$style.unpublishedCharTag" role="status">
			<i class="ti ti-info-circle" aria-hidden="true"></i>
			<span>角色已下架·现有会话可继续对话</span>
		</div>
		<!-- Aliya Web 推荐横幅：每个会话仅首次打开时显示，状态存 cookie -->
		<Transition :name="prefer.s.animation ? 'fade' : ''">
			<div v-if="showAliyaBanner" :class="$style.aliyaBanner">
				<div :class="$style.aliyaBannerBody">
					<i :class="['ti ti-sparkles', $style.aliyaBannerIcon]"></i>
					<span :class="$style.aliyaBannerText"><b>{{ character?.name || 'Aliya' }}</b> {{ i18n.ts._agents.aliyaWebBanner }}</span>
					<a :class="$style.aliyaBannerLink" :href="aliyAWebUrl" target="_blank" rel="noopener noreferrer">
						{{ i18n.ts._agents.aliyaWebGo }} <i class="ti ti-arrow-up-right"></i>
					</a>
				</div>
				<button type="button" :class="$style.aliyaBannerClose" class="_button" aria-label="关闭" @click="dismissAliyaBanner">
					<i class="ti ti-x"></i>
				</button>
			</div>
		</Transition>
		<!-- 未读定位按钮：进入会话时未读占不满首屏则不显示（与私信房间一致） -->
		<Transition :name="prefer.s.animation ? 'fade' : ''">
			<button
				v-if="showAgentUnreadJump"
				type="button"
				class="_button"
				:class="$style.unreadJump"
				:style="showAliyaBanner ? { top: 'calc(var(--MI-stickyTop, 0px) + 60px)' } : undefined"
				@click="onAgentUnreadJumpClick"
			>
				<i class="ti ti-arrow-up"></i> 查看 {{ agentUnreadSnapshot?.count }} 条未读消息
			</button>
		</Transition>
		<div
			v-if="showWorldbookHitHint && sending && pendingWorldbookMatches.length > 0"
			:class="[$style.worldbookHitHint, worldbookHitPopoverOpen && $style.worldbookHitHintActive]"
			:title="pendingWorldbookTooltip"
			tabindex="0"
			role="button"
			:aria-expanded="worldbookHitPopoverOpen"
			@pointerenter="onWorldbookHitPointer($event, true)"
			@pointerleave="onWorldbookHitPointer($event, false)"
			@blur="closeWorldbookHitPopover"
			@keydown.enter.prevent="toggleWorldbookHitPopover"
			@click="toggleWorldbookHitPopover"
		>
			<i class="ti ti-book"></i>
			<span>{{ pendingWorldbookMatches.length }}</span>
			<div :class="$style.worldbookHitTooltip">
				<div :class="$style.worldbookHitTitle">本轮命中世界书</div>
				<div v-for="item in pendingWorldbookMatches" :key="item.id" :class="$style.worldbookHitItem">
					<div :class="$style.worldbookHitName">{{ item.title }}</div>
					<div :class="$style.worldbookHitMeta">
						{{ worldbookMatchedByLabel(item.matchedBy) }} · 优先级 {{ item.priority }}
						<template v-if="item.matchedKeywords.length > 0"> · {{ item.matchedKeywords.join(', ') }}</template>
					</div>
				</div>
			</div>
		</div>
		<div v-if="loading || chatInitializing" class="_gaps">
			<MkLoading/>
		</div>
		<div v-else class="_gaps">
			<div v-if="messages.length === 0">
				<div class="_gaps" style="text-align: center;">
					<div>{{ i18n.ts._agents.emptyThread }}</div>
				</div>
			</div>

			<div v-else ref="timelineEl" class="_gaps" style="container-type: inline-size;">
				<div v-if="canFetchMore">
					<MkButton :class="$style.more" :wait="moreFetching" primary rounded @click="fetchOlderMessages">{{ i18n.ts.loadMore }}</MkButton>
				</div>
				<TransitionGroup
					:enterActiveClass="prefer.s.animation ? $style.transition_x_enterActive : ''"
					:leaveActiveClass="prefer.s.animation ? $style.transition_x_leaveActive : ''"
					:enterFromClass="prefer.s.animation ? $style.transition_x_enterFrom : ''"
					:leaveToClass="prefer.s.animation ? $style.transition_x_leaveTo : ''"
					:moveClass="prefer.s.animation ? $style.transition_x_move : ''"
					tag="div" class="_gaps"
				>
					<template v-for="item in timelineForChat.toReversed()" :key="item.id">
						<div v-if="item.type === 'item' && agentUnreadSnapshot?.firstUnreadId === item.data.id" :class="$style.unreadDivider">
							<span :class="$style.unreadDividerLine"></span>
							<span :class="$style.unreadDividerLabel">以下为新消息</span>
							<span :class="$style.unreadDividerLine"></span>
						</div>
						<XAgentMessage
							v-if="item.type === 'item'"
							:sessionId="sessionId"
							:message="item.data"
							:regexRules="character?.regexRules ?? session?.characterRegexRules ?? []"
							:characterStickers="characterStickers"
							:assistantName="character?.name ?? null"
							:assistantAvatarUrl="assistantAvatarUrl"
							:review="isReviewMode"
							:messageUser="isReviewMode ? (session?.user ?? null) : undefined"
							:highlighted="highlightedMessageId === item.data.id"
							:segmentedOutputEnabled="session?.segmentedOutputEnabled === true"
							:visibleSegmentCount="segmentPlayback?.messageId === item.data.id ? segmentPlayback.visibleCount : undefined"
							:autoDrawEnabled="session?.agentImageSettings?.autoDraw !== false"
							:autoDrawCount="effectiveAutoDrawCount"
							:drawModelReady="(session?.agentImageModelId ?? '') !== ''"
							:liveArrived="liveArrivedMessageIds.has(item.data.id)"
							@deleted="onAgentMessageDeleted"
							@editRequested="onEditRequested"
							@rollbackRequested="onRollbackRequested"
						/>
						<div
							v-else-if="item.type === 'contextWindow'"
							:class="[$style.contextWindowDivider, { [$style.contextWindowDividerHighlight]: highlightedContextDivider }]"
							role="separator"
							:data-agent-context-window-divider="contextWindowBoundaryId ?? ''"
						>
							<span :class="$style.contextWindowLine"></span>
							<span :class="$style.contextWindowLabel">{{ i18n.ts._agents.contextWindowDivider }}</span>
							<span :class="$style.contextWindowLine"></span>
						</div>
						<div v-else-if="item.type === 'date'" :class="$style.dateDivider">
							<span><i class="ti ti-chevron-up"></i> {{ item.nextText }}</span>
							<span style="height: 1em; width: 1px; background: var(--MI_THEME-divider);"></span>
							<span>{{ item.prevText }} <i class="ti ti-chevron-down"></i></span>
						</div>
					</template>
				</TransitionGroup>
				<div v-if="canFetchNewer">
					<MkButton :class="$style.more" :wait="fetchingNewer" primary rounded @click="fetchNewerMessages()">{{ i18n.ts.loadMore }}</MkButton>
				</div>
			</div>
		</div>
	</div>

		<div v-else-if="tab === 'search'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 700px);">
			<XAgentSearch
				:sessionId="sessionId"
				:review="isReviewMode"
				:messageUser="isReviewMode ? (session?.user ?? null) : undefined"
				:assistantName="character?.name ?? null"
				:assistantAvatarUrl="assistantAvatarUrl"
				@scrollToMessage="handleScrollToMessageFromSearch"
				@messageDeleted="onAgentMessageDeleted"
			/>
		</div>

	<div v-else-if="tab === 'proactive'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 720px);">
		<div v-if="loading" class="_gaps">
			<MkLoading/>
		</div>
		<MkInfo v-else-if="session == null">{{ i18n.ts.somethingHappened }}</MkInfo>
		<XProactivePanel
			v-else
			v-model:randomProactiveEnabled="randomProactiveEnabled"
			v-model:scheduledProactiveEnabled="scheduledProactiveEnabled"
			v-model:minSilence="proactiveMinSilence"
			v-model:maxWindow="proactiveMaxWindow"
			v-model:daytimeWeight="proactiveDaytimeWeight"
			v-model:recencyBias="proactiveRecencyBias"
			v-model:chainLength="proactiveChainLength"
			:moderationLocked="moderationLocksSessionWrites"
			:lockNoticeVisible="moderationLockNoticeVisible"
			:lockNoticeMessage="moderationBlockUserMessage"
			:timeAwareness="timeAwarenessEnabled"
			:randomProactiveLastError="session.randomProactiveLastError"
			:scheduledProactiveLastError="session.scheduledProactiveLastError"
			:saving="proactiveSaving"
			:paramsSaving="proactiveParamsSaving"
			:paramsDirty="proactiveParamsDirty"
			:siteMaxChainLength="siteProactiveMaxChainLength"
			:schedules="proactiveSchedules"
			:schedulesLoading="proactiveSchedulesLoading"
			:scheduleMutating="proactiveScheduleMutating"
			:embedded="isEmbeddedControl"
			@update:randomProactiveEnabled="saveRandomProactiveSetting"
			@update:scheduledProactiveEnabled="saveScheduledProactiveSetting"
			@saveParams="saveProactiveParams"
			@resetParams="resetProactiveParams"
			@reloadSchedules="loadProactiveSchedules()"
			@toggleSchedule="toggleProactiveSchedule"
			@deleteSchedule="deleteProactiveSchedule"
		/>
	</div>

	<div v-else-if="tab === 'worldbook'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 760px);">
			<XWorldbookPanel
				v-model:showHitHint="showWorldbookHitHint"
				:loading="loading"
				:listLoading="worldbookListLoading"
				:entries="worldbookEntries"
				:embedded="isEmbeddedControl"
			/>
	</div>

	<div v-else-if="tab === 'rules'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 760px);">
			<XRulesPanel
				:loading="loading"
				:listLoading="sessionRulesLoading"
				:rules="sessionRules"
				:ruleSaving="ruleSaving"
				:review="isReviewMode"
				:embedded="isEmbeddedControl"
				@toggle="toggleRule"
			/>
	</div>

	<div v-else-if="tab === 'stickers'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 760px);">
			<XStickersPanel
				:loading="loading"
				:listLoading="stickerListLoading"
				:data="stickerList"
				:enabled="stickerEnabled"
				:saving="stickerSaving"
				:review="isReviewMode"
				:embedded="isEmbeddedControl"
				@toggleEnabled="toggleStickerEnabled"
				@toggleItem="toggleStickerItem"
				@setMany="setStickerItems"
				@reload="loadStickerList"
			/>
	</div>

	<div v-else-if="tab === 'draw'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 760px);">
		<div class="_gaps">
			<MkInfo>
				<div :class="$style.drawInfoContent">
					<span>生成的图片会保存到网盘里的“AI 智能体生成图片”文件夹。该文件夹使用独立 AI 生图额度；空间不足时系统会自动清理最旧图片，聊天中会显示“图片已自动清理”。</span>
					<MkButton small rounded @click="openAgentControlRelatedPage('/my/drive')"><i class="ti ti-folder"></i> 前往网盘查看</MkButton>
				</div>
			</MkInfo>
			<div v-panel :class="$style.drawPanel">
				<div :class="$style.drawHead">
					<div>
						<div :class="$style.drawTitle">生图配置</div>
						<div :class="$style.drawCaption">配置当前会话的智能体自动插图能力，更改后自动保存。模型选择为“无”时关闭生图。</div>
					</div>
					<div
						v-if="drawSaveStateLabel"
						:class="[$style.drawAutoSaveState, drawAutoSaveState === 'error' && $style.drawAutoSaveStateError]"
						role="status"
					>
						<i
							:class="[
								drawAutoSaveState === 'saving' ? 'ti ti-loader-2' : drawAutoSaveState === 'saved' ? 'ti ti-check' : drawAutoSaveState === 'error' ? 'ti ti-alert-triangle' : 'ti ti-clock-edit',
								drawAutoSaveState === 'saving' && $style.drawAutoSaveSpin,
							]"
						></i>
						{{ drawSaveStateLabel }}
					</div>
				</div>
				<div class="_gaps">
					<div :class="$style.drawModelChooser">
						<div :class="$style.drawFieldRow">
							<div :class="$style.drawFieldLabel">生图模型</div>
							<MkButton v-if="!isReviewMode" rounded small :class="$style.drawFieldAction" @click="openModelReportDialog">
								<i class="ti ti-flag"></i> 上报异常
							</MkButton>
						</div>
						<div v-if="drawImageModels.length > 0" :class="$style.drawToolbar">
							<MkInput v-model="drawModelSearch" type="search" placeholder="搜索生图模型" :class="$style.modelSearchInput">
								<template #prefix><i class="ti ti-search"></i></template>
							</MkInput>
							<div :class="$style.usageWindowSeg" role="tablist" aria-label="统计时间窗口">
								<button
									v-for="w in usageWindowOptions"
									:key="w.value"
									type="button"
									role="tab"
									class="_button"
									:aria-selected="modelUsageWindow === w.value"
									:title="w.label"
									:class="[$style.usageWindowSegItem, modelUsageWindow === w.value ? $style.usageWindowSegItemActive : '']"
									@click="setModelUsageWindow(w.value)"
								>
									{{ w.shortLabel }}
								</button>
							</div>
							<button
								type="button"
								class="_button"
								:class="[$style.modelSortBtn, effectiveDrawSortKey !== 'default' ? $style.modelSortBtnActive : '']"
								:title="`排序：${currentDrawSortLabel}`"
								@click="openDrawSortMenu"
							>
								<i class="ti ti-arrows-sort"></i><span :class="$style.modelSortBtnLabel">{{ currentDrawSortLabel }}</span>
							</button>
						</div>
						<div v-if="drawImageModels.length > 0" :class="$style.modelFilterChips" role="tablist" aria-label="生图模型筛选">
							<button
								v-for="f in drawFilterChipOptions"
								:key="f.key"
								type="button"
								role="tab"
								class="_button"
								:aria-selected="drawModelFilter === f.key"
								:class="[$style.modelFilterChip, drawModelFilter === f.key ? $style.modelFilterChipActive : '']"
								@click="drawModelFilter = f.key"
							>
								{{ f.label }}
							</button>
							<button
								v-if="drawModelFiltersActive"
								type="button"
								class="_textButton"
								:class="$style.modelFilterResetBtn"
								@click="resetDrawModelFilters"
							>
								清除筛选
							</button>
						</div>
						<div :class="$style.selectCardList">
							<div
								v-panel
								:class="[$style.selectCard, $style.modelSelectCard, drawImageModelId === '' ? $style.selectCardActive : '']"
							>
								<div :class="[$style.selectCardMain, $style.modelSelectCardMain]">
									<div :class="[$style.selectCardHead, $style.modelSelectCardHead]">
										<div :class="$style.selectCardTitleWrap">
											<div :class="$style.modelSelectCardTitle">无</div>
											<div :class="$style.modelMetaChips" role="list">
												<span :class="$style.modelMetaChip" role="listitem">
													<i class="ti ti-power" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipKicker">状态</span>
													<span :class="$style.modelMetaChipVal">关闭生图</span>
												</span>
												<span :class="$style.modelMetaChip" role="listitem">
													<i class="ti ti-coin" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelCost }}</span>
													<span :class="[$style.modelMetaChipVal, $style.modelMetaChipValHighlight]">{{ i18n.ts._agents.modelCostPerCallValueFree }}</span>
												</span>
											</div>
										</div>
										<MkButton
											rounded
											:primary="drawImageModelId !== ''"
											:disabled="isReviewMode || drawImageModelId === ''"
											@click="chooseDrawImageModel('')"
										>
											{{ drawImageModelId === '' ? i18n.ts.enabled : i18n.ts._agents.sessionPickButton }}
										</MkButton>
									</div>
								</div>
							</div>
							<MkInfo v-if="drawImageModels.length > 0 && visibleDrawImageModels.length === 0">
								没有符合条件的生图模型<template v-if="drawModelFiltersActive">，<button type="button" class="_textButton" @click="resetDrawModelFilters">清除筛选</button></template>
							</MkInfo>
							<div
								v-for="m in visibleDrawImageModels"
								:key="m.id"
								v-panel
								:class="[$style.selectCard, $style.modelSelectCard, drawImageModelId === m.id ? $style.selectCardActive : '']"
							>
								<div :class="[$style.selectCardMain, $style.modelSelectCardMain]">
									<div :class="[$style.selectCardHead, $style.modelSelectCardHead]">
										<div :class="$style.selectCardTitleWrap">
											<div :class="$style.modelSelectCardTitle">{{ m.name }}</div>
											<p v-if="m.description" :class="$style.modelDescClamp">{{ m.description }}</p>
											<div :class="$style.modelMetaChips" role="list">
												<span :class="$style.modelMetaChip" role="listitem">
													<i class="ti ti-coin" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelCost }}</span>
													<span
														:class="[
															$style.modelMetaChipVal,
															typeof m.costPerCall === 'number' && m.costPerCall === 0
																? $style.modelMetaChipValHighlight
																: '',
														]"
													>{{ formatModelCostPerCall(m.costPerCall) }}</span>
												</span>
												<span :class="$style.modelMetaChip" :title="i18n.ts._agents.successRate1h" role="listitem">
													<i class="ti ti-chart-line" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelSuccess1h }}</span>
													<template v-if="modelSuccessRates[m.id] && modelSuccessRates[m.id].total > 0">
														<span
															:class="[
																$style.modelMetaChipVal,
																$style.modelMetaChipValLong,
																(modelSuccessRates[m.id].success / modelSuccessRates[m.id].total) >= 0.9
																	? $style.successRateHigh
																	: ((modelSuccessRates[m.id].success / modelSuccessRates[m.id].total) >= 0.7 ? $style.successRateMedium : $style.successRateLow),
															]"
														>
															{{ getSuccessRatePercentage(modelSuccessRates[m.id].success, modelSuccessRates[m.id].total) }}% ({{ modelSuccessRates[m.id].success }}/{{ modelSuccessRates[m.id].total }})
														</span>
													</template>
													<span v-else :class="[$style.modelMetaChipVal, $style.modelMetaChipValMuted]">{{ i18n.ts._agents.noDataAvailable }}</span>
												</span>
												<span :class="$style.modelMetaChip" :title="`${usageWindowLabel}全站调用次数`" role="listitem">
													<i class="ti ti-activity" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipKicker">{{ usageWindowShortLabel }} 调用</span>
													<span :class="[$style.modelMetaChipVal, (modelSiteUsage[m.id] ?? 0) === 0 ? $style.modelMetaChipValMuted : '']">
														{{ formatUsageCountCompact(modelSiteUsage[m.id] ?? 0) }}
													</span>
												</span>
												<span v-if="!isReviewMode && (modelMyUsage[m.id] ?? 0) > 0" :class="$style.modelMetaChip" :title="`${usageWindowLabel}我的调用次数`" role="listitem">
													<i class="ti ti-user-check" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipKicker">我用过</span>
													<span :class="[$style.modelMetaChipVal, $style.modelMetaChipValHighlight]">{{ formatUsageCountCompact(modelMyUsage[m.id]) }} 次</span>
												</span>
												<span v-if="m.supportsReferenceImage" :class="$style.modelMetaChip" role="listitem">
													<i class="ti ti-photo" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipVal">{{ i18n.ts._agents.imageModelReferenceImage }}</span>
												</span>
												<span v-if="(m.freeQuotaTotal ?? 0) > 0" :class="$style.modelMetaChip" role="listitem">
													<i class="ti ti-gift" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
													<span :class="$style.modelMetaChipKicker">今日免费</span>
													<span :class="$style.modelMetaChipVal">已用 {{ m.freeQuotaUsed ?? 0 }} / 共 {{ m.freeQuotaTotal }} 次</span>
												</span>
											</div>
										</div>
										<MkButton
											rounded
											:primary="drawImageModelId !== m.id"
											:disabled="isReviewMode || drawImageModelId === m.id"
											@click="chooseDrawImageModel(m.id)"
										>
											{{ drawImageModelId === m.id ? i18n.ts.enabled : i18n.ts._agents.sessionPickButton }}
										</MkButton>
									</div>
								</div>
							</div>
						</div>
						<p :class="$style.drawCaption">选择“无”时关闭生图；选择模型后会显示该提供商的可配置参数。</p>
						<div v-if="drawSelectedImageModel?.supportsReferenceImage" :class="$style.drawReferenceImage">
							<div :class="$style.drawReferenceImageBody">
								<div :class="$style.drawReferenceImageTitle">{{ i18n.ts._agents.imageReferenceImage }}</div>
								<div v-if="!character?.referenceImages.length" :class="$style.drawReferenceImageCaption">{{ i18n.ts._agents.imageReferenceImageEmpty }}</div>
							</div>
							<div v-if="character?.referenceImages.length" :class="$style.drawReferenceImagePreview">
								<MkMediaList :mediaList="character.referenceImages"/>
							</div>
						</div>
					</div>
					<div :class="$style.drawAutoDraw">
						<MkSwitch v-model="drawAutoDraw" :disabled="isReviewMode">
							<template #label>{{ i18n.ts._agents.imageAutoDrawLabel }}</template>
						</MkSwitch>
						<MkInput v-model="drawAutoDrawCount" type="text" :disabled="isReviewMode || !drawAutoDraw">
							<template #label>{{ i18n.ts._agents.imageAutoDrawCountLabel }}</template>
							<template #caption>{{ i18n.ts._agents.imageAutoDrawCountCaption }}</template>
						</MkInput>
					</div>
					<MkInfo v-if="drawImageModels.length === 0">管理员还没有配置可用的生图模型。</MkInfo>
					<MkInfo v-if="drawSelectedImageModel?.provider === 'aurora'" warn>
						Naval AI 参数会直接影响出图质量、费用和稳定性。不了解时请保持默认，或使用“恢复默认设置”。
					</MkInfo>
					<div v-if="drawSelectedImageModel?.supportsSizeSelection && !drawSelectedImageModel.supportsAdvancedParams" :class="$style.drawSizeRow">
						<MkSelect v-model="drawSize" :items="drawSizeItems" :disabled="isReviewMode">
							<template #label>{{ i18n.ts._agents.adminOpenaiImageSize }}</template>
						</MkSelect>
					</div>
					<template v-if="drawSelectedImageModel?.supportsAdvancedParams">
						<div :class="$style.drawSizeRow">
							<MkSelect v-model="drawSize" :items="drawSizeItems" :disabled="isReviewMode">
								<template #label>默认尺寸</template>
							</MkSelect>
							<MkButton v-if="!isReviewMode" rounded :class="$style.drawResetButton" @click="resetAgentImageDefaults">
								<i class="ti ti-restore"></i> 恢复默认设置
							</MkButton>
						</div>
						<div v-if="drawArtistPresets.length > 0" class="_gaps_s">
							<div :class="$style.drawFieldLabel">画师串</div>
							<div :class="$style.drawPresetGrid">
								<button
									v-for="preset in drawArtistPresets"
									:key="preset.id"
									type="button"
									:disabled="isReviewMode"
									:class="[$style.drawPresetCard, drawArtistPresetId === preset.id && $style.drawPresetCardActive]"
									@click="drawArtistPresetId = preset.id"
								>
									<img v-if="preset.thumbnailUrl" :src="preset.thumbnailUrl" :class="$style.drawPresetThumb" alt=""/>
									<span v-else :class="$style.drawPresetThumbFallback"><i class="ti ti-brush"></i></span>
									<span :class="$style.drawPresetName">{{ preset.name }}</span>
								</button>
							</div>
						</div>
						<FormSplit :minWidth="180">
							<MkInput v-model="drawSteps" type="text" :disabled="isReviewMode">
								<template #label>Steps</template>
							</MkInput>
							<MkInput v-model="drawScale" type="text" :disabled="isReviewMode">
								<template #label>Scale</template>
							</MkInput>
							<MkInput v-model="drawCfgRescale" type="text" :disabled="isReviewMode">
								<template #label>CFG Rescale</template>
							</MkInput>
						</FormSplit>
						<FormSplit :minWidth="220">
							<MkInput v-model="drawSampler" :disabled="isReviewMode">
								<template #label>Sampler</template>
							</MkInput>
							<MkInput v-model="drawNoiseSchedule" :disabled="isReviewMode">
								<template #label>Noise Schedule</template>
							</MkInput>
						</FormSplit>
					</template>
				</div>
			</div>

			<div v-if="drawSelectedImageModel && !isReviewMode" v-panel :class="$style.drawPanel">
				<div :class="$style.drawHead">
					<div>
						<div :class="$style.drawTitle">测试生图</div>
							<div :class="$style.drawCaption">使用上方当前配置生成测试图，结果仅在此处显示并保存到你的网盘。</div>
					</div>
					<MkButton rounded :disabled="drawGenerating || drawTag.trim().length === 0" @click="generateAgentImage">
						<i class="ti ti-brush"></i> 生成
					</MkButton>
				</div>
				<div class="_gaps">
					<MkTextarea v-model="drawTag" tall>
						<template #label>测试提示词</template>
						<template #caption>例如：1girl, solo, blue eyes, long hair, standing, soft light</template>
					</MkTextarea>
					<MkInfo v-if="drawLastUrl">生成完成，已保存到你的网盘。</MkInfo>
					<div v-if="drawLastFile" :key="drawLastFile.id" :class="$style.drawPreviewMedia">
						<MkMediaList :mediaList="[drawLastFile]"/>
					</div>
					<img v-else-if="drawLastUrl" :src="drawLastUrl" :class="$style.drawPreview" alt="AI生成图片"/>
				</div>
			</div>
		</div>
	</div>

	<div v-else-if="tab === 'memory'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 720px);">
		<div v-if="loading" class="_gaps">
			<MkLoading/>
		</div>
		<div v-else :class="['_gaps', $style.memPage]">
			<MkInfo v-if="session == null">{{ i18n.ts.somethingHappened }}</MkInfo>
			<template v-else>
				<section v-panel :class="$style.memSection">
					<header :class="$style.memSectionHead">
						<i class="ti ti-brain" :class="$style.memSectionIcon"></i>
						<div :class="$style.memSectionHeadText">
							<div :class="$style.memSectionTitle">{{ i18n.ts._agents.sessionLongMemoryProvider }}</div>
							<div :class="$style.memSectionCaption">{{ i18n.ts._agents.sessionLongMemoryProviderCaption }}</div>
						</div>
					</header>
					<MkSelect v-model="memProvider" :items="longMemoryProviderItems" :disabled="memSaving || moderationLocksSessionWrites"/>
					<p :class="$style.memProviderDesc">{{ memProviderDescription }}</p>
					<div v-if="memoryProviderSelectionDirty" :class="$style.memProviderSaveRow">
						<MkButton primary rounded :disabled="memSaving || moderationLocksSessionWrites" @click="saveSessionLongMemoryMode">
							<template v-if="memSaving"><MkLoading :em="true"/></template>
							<template v-else>{{ i18n.ts._agents.saveSessionLongMemoryMode }}</template>
						</MkButton>
					</div>
				</section>
				<MkInfo v-if="instance.agentLlmConfigured && memProvider === 'compression' && compressionCreditInsufficient" warn>
					<span :class="$style.sessionMemoryHint">{{ i18n.tsx._agents.sessionCompressionInsufficientCredit({ cost: String(expectedCompressionCallCost), balance: String(agentCreditBalance ?? 0) }) }}</span>
				</MkInfo>
				<MkInfo v-if="moderationLockNoticeVisible" warn>{{ moderationBlockUserMessage }}</MkInfo>
				<template v-if="memProvider === 'compression' && session.dialogueStyleId">
					<section v-panel :class="$style.memSection">
						<header :class="$style.memSectionHead">
							<i class="ti ti-bookmarks" :class="$style.memSectionIcon"></i>
							<div :class="$style.memSectionHeadText">
								<div :class="$style.memSectionTitle">{{ i18n.ts._agents.sessionLongMemoryProviderCompression }}</div>
							</div>
						</header>
						<MkInfo v-if="memoryProviderSelectionDirty">{{ i18n.ts._agents.compressionPendingSaveHint }}</MkInfo>
						<template v-if="instance.agentLlmConfigured">
							<MkSelect
								v-model="memCompressionModelId"
								:items="compressionModelSelectItems"
								:disabled="memSaving || moderationLocksSessionWrites"
							>
								<template #label>{{ i18n.ts._agents.compressionModelForSession }}</template>
							</MkSelect>
							<p :class="$style.compressionBillingNote">{{ i18n.ts._agents.compressionModelSessionBillingLine }}</p>
						</template>
						<XCompression
							ref="compressionRef"
							:sessionId="sessionId"
							:review="isReviewMode"
							:moderationLocked="moderationLocksSessionWrites"
							:embedded="isEmbeddedControl"
						@jumpToMessage="jumpToChatMessage"
					/>
					</section>
				</template>
				<MkInfo v-else-if="memProvider === 'compression'" warn>{{ i18n.ts._agents.compressionNeedDialogueStyle }}</MkInfo>

					<XMessageBands
						ref="bandsRef"
						:sessionId="sessionId"
						:review="isReviewMode"
						:detailed="memProvider === 'compression'"
						:embedded="isEmbeddedControl"
					:canLocateDivider="canLocateContextDivider"
					:locateTooltip="contextDividerButtonTooltip"
					@jumpToMessage="jumpToChatMessage"
					@locateDivider="scrollToContextWindowDivider"
				/>
			</template>
		</div>
	</div>

	<div v-else-if="tab === 'operations'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 720px);">
		<div class="_gaps">
			<!-- Aliya Web 常驻推荐板块：不可关闭（审查模式隐藏） -->
			<div v-if="isAliyaSession && !isReviewMode" :class="$style.aliyaPanel">
				<div :class="$style.aliyaPanelIcon"><i class="ti ti-world"></i></div>
				<div :class="$style.aliyaPanelContent">
					<div :class="$style.aliyaPanelTitle">{{ i18n.ts._agents.aliyaWebPanelTitle }}</div>
					<div :class="$style.aliyaPanelDesc">{{ i18n.tsx._agents.aliyaWebPanelDesc({ name: character?.name || 'Aliya' }) }}</div>
					<a :class="$style.aliyaPanelLink" :href="aliyAWebUrl" target="_blank" rel="noopener noreferrer">
						<i class="ti ti-external-link"></i> {{ i18n.ts._agents.aliyaWebGo }}
					</a>
				</div>
			</div>
			<MkInfo v-if="moderationLockNoticeVisible" warn>{{ moderationBlockUserMessage }}</MkInfo>
			<div v-panel :class="[$style.memContextPorter, $style.memPorterPanel]">
				<div :class="$style.memContextPorterLabel">消息显示</div>
				<MkSwitch
					v-model="segmentedOutputEnabled"
					:disabled="segmentedOutputSaving || moderationLocksSessionWrites"
					@update:modelValue="saveSegmentedOutputSetting"
				>
					分段输出
					<template #caption>默认关闭。开启后，完整回复仍保存为一条消息，但会按换行和完整语法结构逐段显示，每段间隔 1～3 秒。</template>
				</MkSwitch>
			</div>
			<div v-panel :class="[$style.memContextPorter, $style.memPorterPanel]">
				<div :class="$style.memContextPorterLabel">{{ timeAwarenessLabel }}</div>
				<MkSwitch
					v-model="timeAwarenessEnabled"
					:disabled="timeAwarenessSaving || moderationLocksSessionWrites || randomProactiveEnabled || scheduledProactiveEnabled"
					@update:modelValue="saveTimeAwarenessSetting"
				>
					{{ timeAwarenessLabel }}
					<template #caption>{{ timeAwarenessCaption }}</template>
				</MkSwitch>
			</div>
			<div v-panel :class="[$style.memContextPorter, $style.memPorterPanel]">
				<div :class="$style.memContextPorterLabel">会话导入导出</div>
				<div :class="$style.memContextPorterActions">
					<MkButton rounded :wait="contextExporting" :disabled="contextExporting" @click="exportSessionContext">
						<i class="ti ti-download"></i>
						导出会话
					</MkButton>
					<MkButton rounded :wait="contextImporting" :disabled="contextImporting || moderationLocksSessionWrites" @click="openContextImportFileDialog">
						<i class="ti ti-upload"></i>
						导入并覆盖
					</MkButton>
					<input
						ref="contextImportInputEl"
						type="file"
						accept="application/json,.json"
						style="display: none;"
						@change="onContextImportFileChange"
					>
				</div>
				<MkInfo warn>导出文件包含聊天记录和当前会话配置（对话风格、模型、长期记忆、压缩、生图设置）。导入会先验证并应用配置，再覆盖当前会话消息；已下架或不可用的文风、模型等配置会恢复默认，并在完成后列出。旧版仅上下文文件仍可导入。</MkInfo>
			</div>
			<div v-panel :class="[$style.memContextPorter, $style.memPorterPanel]">
				<div :class="$style.memContextPorterLabel">会话管理</div>
				<div :class="$style.memContextPorterActions">
					<MkButton rounded :disabled="moderationLocksSessionWrites" @click="renameSession">
						<i class="ti ti-pencil"></i>
						{{ i18n.ts._agents.renameSession }}
					</MkButton>
					<MkButton rounded danger @click="deleteAgentSession">
						<i class="ti ti-trash"></i>
						{{ i18n.ts._agents.deleteSession }}
					</MkButton>
				</div>
				<MkInfo>这些操作只影响当前智能体会话。删除会话无法撤销。</MkInfo>
			</div>
		</div>
	</div>

	<div v-else-if="tab === 'style'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 700px);">
		<div v-if="loading" class="_gaps">
			<MkLoading/>
		</div>
		<div v-else class="_gaps">
			<MkInfo v-if="session == null">{{ i18n.ts.somethingHappened }}</MkInfo>
			<template v-else>
				<MkInfo v-if="moderationLockNoticeVisible" warn>{{ moderationBlockUserMessage }}</MkInfo>
				<MkInfo v-if="sessionDialogueStyleUnavailable" warn>当前对话风格已下架或不可用，请重新选择对话风格</MkInfo>
				<div class="_gaps_s">
					<div v-panel :class="$style.settingHero">
						<div :class="$style.settingTitleRow">
							<span :class="$style.settingLabel">{{ i18n.ts._agents.sessionDialogueStyle }}</span>
							<span :class="[$style.settingValue, sessionDialogueStyleUnavailable ? $style.settingValueWarn : '']">{{ selectedStyleDisplayName }}</span>
						</div>
					</div>
					<div v-if="usableStyles.length === 0" v-panel :class="$style.styleEmpty">
						<div :class="$style.styleEmptyTitle">{{ i18n.ts._agents.sessionNoStylesTitle }}</div>
						<p :class="$style.styleEmptyDesc">{{ i18n.ts._agents.sessionNoStylesDesc }}</p>
						<div :class="$style.styleEmptyWays">
							<div :class="$style.styleEmptyWay">
								<i class="ti ti-pencil-plus" :class="$style.styleEmptyWayIcon"></i>
								<span>{{ i18n.ts._agents.sessionNoStylesCreate }}</span>
							</div>
							<div :class="$style.styleEmptyWay">
								<i class="ti ti-layout-grid" :class="$style.styleEmptyWayIcon"></i>
								<span>{{ i18n.ts._agents.sessionNoStylesPlaza }}</span>
							</div>
						</div>
						<div>
							<MkButton rounded @click="goStylePlaza">
								<i class="ti ti-arrow-right"></i> {{ i18n.ts._agents.sessionNoStylesGoPlaza }}
							</MkButton>
						</div>
					</div>
					<div v-else :class="$style.selectCardList">
						<div
							v-for="s in usableStyles"
							:key="s.id"
							v-panel
							:class="[$style.selectCard, styleCardSelectionId === s.id ? $style.selectCardActive : '']"
						>
							<div :class="$style.selectCardMain">
								<div :class="$style.selectCardHead">
									<div :class="$style.selectCardTitleWrap">
										<div :class="$style.selectCardTitle">{{ s.name }}</div>
										<div :class="$style.selectCardSub">
											<span v-if="!s.isMine && s.subscribed" class="_acrylicBadge">{{ i18n.ts._agents.subscribedFromPlazaBadge }}</span>
											<span v-if="s.isMine && s.reviewStatus === 'pending'" class="_acrylicBadge">{{ i18n.ts._agents.pendingReviewBadge }}</span>
											<span v-else-if="s.isMine && s.reviewStatus === 'rejected' && !s.isPublished" class="_acrylicBadge">{{ i18n.ts._agents.rejectedReviewBadge }}</span>
											<span v-else-if="s.isMine && s.isPublished" class="_acrylicBadge">{{ i18n.ts._agents.publishedBadge }}</span>
											<span v-else-if="s.isMine" class="_acrylicBadge">{{ i18n.ts._agents.draftBadge }}</span>
										</div>
									</div>
									<MkButton
										rounded
										:primary="styleCardSelectionId !== s.id"
										:disabled="savingSettings || moderationLocksSessionWrites || styleCardSelectionId === s.id"
										@click="chooseStyle(s.id)"
									>
										{{ styleCardSelectionId === s.id ? i18n.ts.enabled : i18n.ts._agents.sessionPickButton }}
									</MkButton>
								</div>
								<p v-if="s.summary" :class="$style.selectCardDesc">{{ s.summary }}</p>
								<p v-else-if="s.bodyPreview" :class="$style.selectCardDesc">{{ s.bodyPreview }}</p>
								<div :class="$style.stylePlazaRow">
									<span :class="$style.stylePlazaLabel"><i class="ti ti-star"></i> {{ i18n.ts._agents.plazaMetricRating }}</span>
									<template v-if="s.rating.count === 0">
										<span :class="$style.stylePlazaMuted">{{ i18n.ts._agents.plazaRatingNone }}</span>
									</template>
									<template v-else>
										<span :class="$style.stylePlazaStars" aria-hidden="true">{{ styleUsableStarVisual(s.rating.average) }}</span>
										<span>{{ styleUsableAverageText(s.rating.average) }} · {{ s.rating.count }} {{ i18n.ts._agents.plazaRatingCountSuffix }}</span>
									</template>
									<span :class="$style.stylePlazaSep">·</span>
									<span :class="$style.stylePlazaLabel"><i class="ti ti-message-cog"></i> {{ i18n.ts._agents.plazaMetricAiReplies }}</span>
									<span>{{ s.aiReplyCount }}</span>
								</div>
								<div :class="$style.selectCardMeta">
									<span :class="$style.metaLabel"><i class="ti ti-user-heart"></i> {{ i18n.ts._agents.cardCreator }}</span>
									<div :class="$style.metaAuthor">
										<MkAvatar :user="s.user" class="_noSelect" link preview/>
										<MkUserName :user="s.user" :nowrap="false"/>
									</div>
								</div>
								<div :class="$style.selectCardTimes">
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
					</div>
				</div>
			</template>
		</div>
	</div>

	<div v-else-if="tab === 'model'" class="_spacer" style="--MI_SPACER-w: var(--agent-control-content-max-width, 700px);">
		<div v-if="loading" class="_gaps">
			<MkLoading/>
		</div>
		<div v-else class="_gaps">
			<MkInfo v-if="session == null">{{ i18n.ts.somethingHappened }}</MkInfo>
				<template v-else>
					<MkInfo v-if="moderationLockNoticeVisible" warn>{{ moderationBlockUserMessage }}</MkInfo>
						<MkInfo v-if="sessionModelUnavailable" warn>{{ i18n.ts._agents.sessionModelUnavailable }}</MkInfo>
						<MkInfo v-if="activeModelKind === 'vision' && sessionVisionModelUnavailable" warn>{{ i18n.ts._agents.sessionVisionModelUnavailable }}</MkInfo>
				<!-- 工具栏一行：对话 / 识图切换、搜索、时间窗口、排序 -->
				<div v-if="agentModels.length > 0 || visionModels.length > 0" :class="$style.modelToolbar">
					<div v-if="visionModels.length > 0" :class="$style.modelKindSeg" role="tablist">
						<button type="button" role="tab" class="_button" :aria-selected="activeModelKind === 'chat'" :class="[$style.modelKindSegItem, activeModelKind === 'chat' ? $style.modelKindSegItemActive : '']" @click="modelKind = 'chat'">对话</button>
						<button type="button" role="tab" class="_button" :aria-selected="activeModelKind === 'vision'" :class="[$style.modelKindSegItem, activeModelKind === 'vision' ? $style.modelKindSegItemActive : '']" @click="modelKind = 'vision'">识图</button>
					</div>
					<MkInput v-model="modelSearch" type="search" placeholder="搜索模型" :class="$style.modelSearchInput">
						<template #prefix><i class="ti ti-search"></i></template>
					</MkInput>
					<div :class="$style.usageWindowSeg" role="tablist" aria-label="统计时间窗口">
						<button
							v-for="w in usageWindowOptions"
							:key="w.value"
							type="button"
							role="tab"
							class="_button"
							:aria-selected="modelUsageWindow === w.value"
							:title="w.label"
							:class="[$style.usageWindowSegItem, modelUsageWindow === w.value ? $style.usageWindowSegItemActive : '']"
							@click="setModelUsageWindow(w.value)"
						>
							{{ w.shortLabel }}
						</button>
					</div>
					<button type="button" class="_button" :class="[$style.modelSortBtn, effectiveModelSortKey !== 'default' ? $style.modelSortBtnActive : '']" :title="`排序：${currentModelSortLabel}`" @click="openModelSortMenu">
						<i class="ti ti-arrows-sort"></i><span :class="$style.modelSortBtnLabel">{{ currentModelSortLabel }}</span>
					</button>
				</div>
				<!-- 使用量/属性筛选胶囊 -->
				<div v-if="agentModels.length > 0 || visionModels.length > 0" :class="$style.modelFilterChips" role="tablist" aria-label="模型筛选">
					<button
						v-for="f in modelFilterChipOptions"
						:key="f.key"
						type="button"
						role="tab"
						class="_button"
						:aria-selected="effectiveModelFilter === f.key"
						:class="[$style.modelFilterChip, effectiveModelFilter === f.key ? $style.modelFilterChipActive : '']"
						@click="modelFilter = f.key"
					>
						{{ f.label }}
					</button>
					<button
						v-if="modelFiltersActive"
						type="button"
						class="_textButton"
						:class="$style.modelFilterResetBtn"
						@click="resetModelFilters"
					>
						清除筛选
					</button>
				</div>
				<!-- 辅助信息一行：余额与单次费用为灰色小字，上报入口靠右 -->
				<div v-if="agentModels.length > 0 || visionModels.length > 0" :class="$style.modelMetaLine">
					<span v-if="agentCreditBalance != null">余额 <MkNumber :value="agentCreditBalance" :tween="false"/></span>
					<span v-if="activeModelKind === 'chat' && expectedCallCostForSession > 0">每次发送约 {{ expectedCallCostForSession.toLocaleString() }} 点</span>
					<button v-if="!isReviewMode" type="button" class="_button" :class="$style.modelReportBtn" @click="openModelReportDialog">
						<i class="ti ti-flag"></i> 上报异常
					</button>
				</div>
				<div v-if="activeModelKind === 'vision'" class="_gaps_s">
					<MkInfo v-if="visibleVisionModels.length === 0">没有符合条件的模型<template v-if="modelFiltersActive">，<button type="button" class="_textButton" @click="resetModelFilters">清除筛选</button></template></MkInfo>
					<div :class="$style.selectCardList">
						<div
							v-for="m in visibleVisionModels"
							:key="m.id"
							v-panel
							:class="[$style.selectCard, $style.modelSelectCard, visionModelSelectionId === m.id ? $style.selectCardActive : '']"
						>
							<div :class="[$style.selectCardMain, $style.modelSelectCardMain]">
								<div :class="[$style.selectCardHead, $style.modelSelectCardHead]">
									<div :class="$style.selectCardTitleWrap">
										<div :class="$style.modelSelectCardTitle">{{ m.name }}</div>
										<p v-if="m.description" :class="$style.modelDescClamp">{{ m.description }}</p>
										<div :class="$style.modelMetaChips" role="list">
											<span :class="$style.modelMetaChip" :title="i18n.ts._agents.visionModelCost" role="listitem">
												<i class="ti ti-coin" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelCost }}</span>
												<span :class="[$style.modelMetaChipVal, m.costPerCall === 0 ? $style.modelMetaChipValHighlight : '']">{{ formatModelCostPerCall(m.costPerCall) }}</span>
											</span>
											<span :class="$style.modelMetaChip" :title="i18n.ts._agents.successRate1h" role="listitem">
												<i class="ti ti-chart-line" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelSuccess1h }}</span>
												<template v-if="modelSuccessRates[m.id] && modelSuccessRates[m.id].total > 0">
													<span
														:class="[
															$style.modelMetaChipVal,
															$style.modelMetaChipValLong,
															(modelSuccessRates[m.id].success / modelSuccessRates[m.id].total) >= 0.9
																? $style.successRateHigh
																: ((modelSuccessRates[m.id].success / modelSuccessRates[m.id].total) >= 0.7 ? $style.successRateMedium : $style.successRateLow),
														]"
													>
														{{ getSuccessRatePercentage(modelSuccessRates[m.id].success, modelSuccessRates[m.id].total) }}% ({{ modelSuccessRates[m.id].success }}/{{ modelSuccessRates[m.id].total }})
													</span>
												</template>
												<span v-else :class="[$style.modelMetaChipVal, $style.modelMetaChipValMuted]">{{ i18n.ts._agents.noDataAvailable }}</span>
											</span>
											<span :class="$style.modelMetaChip" :title="`${usageWindowLabel}全站调用次数`" role="listitem">
												<i class="ti ti-activity" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ usageWindowShortLabel }} 调用</span>
												<span :class="[$style.modelMetaChipVal, (modelSiteUsage[m.id] ?? 0) === 0 ? $style.modelMetaChipValMuted : '']">
													{{ formatUsageCountCompact(modelSiteUsage[m.id] ?? 0) }}
												</span>
											</span>
											<span v-if="!isReviewMode && (modelMyUsage[m.id] ?? 0) > 0" :class="$style.modelMetaChip" :title="`${usageWindowLabel}我的调用次数`" role="listitem">
												<i class="ti ti-user-check" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">我用过</span>
												<span :class="[$style.modelMetaChipVal, $style.modelMetaChipValHighlight]">{{ formatUsageCountCompact(modelMyUsage[m.id]) }} 次</span>
											</span>
										</div>
									</div>
									<MkButton
										rounded
										:primary="visionModelSelectionId !== m.id"
										:disabled="savingSettings || moderationLocksSessionWrites || visionModelSelectionId === m.id"
										@click="selectVisionModel(m.id)"
									>
										{{ visionModelSelectionId === m.id ? i18n.ts.enabled : i18n.ts._agents.sessionPickButton }}
									</MkButton>
								</div>
							</div>
						</div>
					</div>
				</div>
				<template v-else>
					<div v-if="agentModels.length > 0" class="_gaps_s">
						<!-- 分组只在确有两个以上分组时显示，「全部 / 其他」两项相同时不出现 -->
						<div v-if="modelGroupTabs.length > 2" :class="$style.modelGroupTabs" role="tablist">
							<button
								v-for="t in modelGroupTabs"
								:key="t.key"
								type="button"
								role="tab"
								:aria-selected="modelGroupFilter === t.key"
								:class="[$style.modelGroupTab, modelGroupFilter === t.key ? $style.modelGroupTabActive : '']"
								@click="modelGroupFilter = t.key"
							>
								<span :class="$style.modelGroupTabLabel">{{ t.label }}</span>
								<span :class="$style.modelGroupTabCount">{{ t.count }}</span>
							</button>
						</div>
						<MkInfo v-if="visibleAgentModels.length === 0">没有符合条件的模型<template v-if="modelFiltersActive">，<button type="button" class="_textButton" @click="resetModelFilters">清除筛选</button></template></MkInfo>
						<div :class="$style.selectCardList">
							<div
								v-for="m in visibleAgentModels"
								:key="m.id"
								v-panel
								:class="[$style.selectCard, $style.modelSelectCard, modelCardSelectionId === m.id ? $style.selectCardActive : '']"
							>
							<div :class="[$style.selectCardMain, $style.modelSelectCardMain]">
								<div :class="[$style.selectCardHead, $style.modelSelectCardHead]">
									<div :class="$style.selectCardTitleWrap">
										<div :class="$style.modelSelectCardTitle">
											{{ m.name }}
											<span v-if="m.isUserModel" :class="$style.byokBadge">{{ i18n.ts._agents.byokCustomBadge }}</span>
										</div>
										<p v-if="m.description" :class="$style.modelDescClamp">{{ m.description }}</p>
										<div :class="$style.modelMetaChips" :aria-label="i18n.ts._agents.sessionModel" role="list">
											<span
												:class="$style.modelMetaChip"
												:title="i18n.ts._agents.maxContextTokens"
												role="listitem"
											>
												<i class="ti ti-stack-2" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelContext }}</span>
												<span :class="$style.modelMetaChipVal">{{ formatTokenCountCompact(m.maxContextTokens) }}</span>
											</span>
											<span
												:class="$style.modelMetaChip"
												:title="i18n.ts._agents.maxOutputTokens"
												role="listitem"
											>
												<i class="ti ti-message-2" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelOutput }}</span>
												<span :class="$style.modelMetaChipVal">{{ formatTokenCountCompact(m.maxOutputTokensPerCall) }}</span>
											</span>
											<span
												v-if="m.billingMode === 'usage'"
												:class="[$style.modelMetaChip, $style.modelMetaChipInteractive]"
												:title="i18n.ts._agents.billingUsageDetailTooltip"
												role="listitem"
												tabindex="0"
												@click.stop="openUsagePricingMenu(m, $event)"
												@keydown.enter.stop="openUsagePricingMenu(m, $event)"
											>
												<i class="ti ti-coin" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelCost }}</span>
												<span :class="[$style.modelMetaChipVal, $style.modelMetaChipValHighlight]">{{ i18n.ts._agents.billingUsageLabel }}</span>
												<i class="ti ti-chevron-down" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
											</span>
											<span
												v-else
												:class="$style.modelMetaChip"
												:title="i18n.ts._agents.modelCostPerCall"
												role="listitem"
											>
												<i class="ti ti-coin" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelCost }}</span>
												<span
													:class="[
														$style.modelMetaChipVal,
														typeof m.costPerCall === 'number' && m.costPerCall === 0
															? $style.modelMetaChipValHighlight
															: '',
													]"
												>{{ formatModelCostPerCall(m.costPerCall) }}</span>
											</span>
											<span
												:class="$style.modelMetaChip"
												:title="i18n.ts._agents.successRate1h"
												role="listitem"
											>
												<i class="ti ti-chart-line" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ i18n.ts._agents.modelRowLabelSuccess1h }}</span>
												<template v-if="modelSuccessRates[m.id] && modelSuccessRates[m.id].total > 0">
													<span
														:class="[
															$style.modelMetaChipVal,
															$style.modelMetaChipValLong,
															(modelSuccessRates[m.id].success / modelSuccessRates[m.id].total) >= 0.9
																? $style.successRateHigh
																: ((modelSuccessRates[m.id].success / modelSuccessRates[m.id].total) >= 0.7 ? $style.successRateMedium : $style.successRateLow),
														]"
													>
														{{ getSuccessRatePercentage(modelSuccessRates[m.id].success, modelSuccessRates[m.id].total) }}% ({{ modelSuccessRates[m.id].success }}/{{ modelSuccessRates[m.id].total }})
													</span>
												</template>
												<span v-else :class="[$style.modelMetaChipVal, $style.modelMetaChipValMuted]">{{ i18n.ts._agents.noDataAvailable }}</span>
											</span>
											<span :class="$style.modelMetaChip" :title="`${usageWindowLabel}全站调用次数`" role="listitem">
												<i class="ti ti-activity" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">{{ usageWindowShortLabel }} 调用</span>
												<span :class="[$style.modelMetaChipVal, (modelSiteUsage[m.id] ?? 0) === 0 ? $style.modelMetaChipValMuted : '']">
													{{ formatUsageCountCompact(modelSiteUsage[m.id] ?? 0) }}
												</span>
											</span>
											<span v-if="!isReviewMode && (modelMyUsage[m.id] ?? 0) > 0" :class="$style.modelMetaChip" :title="`${usageWindowLabel}我的调用次数`" role="listitem">
												<i class="ti ti-user-check" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">我用过</span>
												<span :class="[$style.modelMetaChipVal, $style.modelMetaChipValHighlight]">{{ formatUsageCountCompact(modelMyUsage[m.id]) }} 次</span>
											</span>
											<span v-if="modelFreeQuota[m.id] && modelFreeQuota[m.id].total > 0" :class="$style.modelMetaChip" role="listitem">
												<i class="ti ti-gift" :class="$style.modelMetaChipIcon" aria-hidden="true"></i>
												<span :class="$style.modelMetaChipKicker">今日免费</span>
												<span :class="$style.modelMetaChipVal">已用 {{ modelFreeQuota[m.id].used }} / 共 {{ modelFreeQuota[m.id].total }} 次</span>
											</span>
										</div>
									</div>
									<MkButton
										rounded
										:primary="modelCardSelectionId !== m.id"
										:disabled="savingSettings || moderationLocksSessionWrites || modelCardSelectionId === m.id"
										@click="chooseModel(m.id)"
									>
										{{ modelCardSelectionId === m.id ? i18n.ts.enabled : i18n.ts._agents.sessionPickButton }}
									</MkButton>
								</div>
							</div>
						</div>
					</div>
				</div>
					<MkInfo v-else warn>{{ i18n.ts._agents.sessionModelNoModels }}</MkInfo>
						</template>
				</template>
		</div>
	</div>

	<template #footer>
		<div v-if="!loading && session" v-show="tab === 'chat'" :class="$style.footer">
			<MkInfo v-if="moderationLockNoticeVisible" warn :class="$style.composeStyleHint">{{ moderationBlockUserMessage }}</MkInfo>
			<MkInfo v-else-if="sessionDialogueStyleUnavailable" warn :class="$style.composeStyleHint">
				当前对话风格已下架或不可用，请重新选择对话风格
				<template v-if="!isReviewMode && !isEmbeddedControl">
					<button type="button" class="_textButton" @click="tab = 'style'">前往选择</button>
				</template>
			</MkInfo>
			<MkInfo v-else-if="chatComposeBlockedNeedStyle" :class="$style.composeStyleHint">{{ i18n.ts._agents.chatComposeNeedStyleHint }}</MkInfo>
			<div v-if="compressionSidecarHintVisible" :class="$style.memAddHint" role="status">
				<i class="ti ti-loader-2" :class="$style.memAddHintIcon"></i>
				<span>{{ i18n.ts._agents.compressionSidecarScheduledHint }}</span>
			</div>
			<XForm v-if="!isReviewMode" ref="formRef" :class="$style.form" :sessionId="sessionId" :disabled="formDisabled" :sending="sending || editSaving" :editing="editingForForm" :attachmentEnabled="visionModels.length > 0" @submit="onFormSubmit" @cancelEdit="cancelEditingMessage" @abort="onAbortRequest"/>
		</div>
	</template>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import { getScrollContainer } from '@@/js/scroll.js';
import XAgentMessage from './agent-session.message.vue';
import XForm from './agent-session.form.vue';
import XAgentSearch from './agent-session.search.vue';
import XCompression from './agent-session.compression.vue';
import XMessageBands from './agent-session.message-bands.vue';
import XWorldbookPanel from './agent-session.worldbook.vue';
import XRulesPanel from './agent-session.rules.vue';
import XStickersPanel from './agent-session.stickers.vue';
import type { SessionStickerList } from './agent-session.stickers.vue';
import XProactivePanel from './agent-session.proactive.vue';
import XControlLoading from '@/pages/agents/control-embed-loading.vue';
import MkModelReportDialog from '@/pages/agents/model-report-dialog.vue';
import type { PageHeaderItem } from '@/types/page-header.js';
import type { DateSeparetedTimelineItem } from '@/utility/timeline-date-separate.js';
import type { AgentsStylesListUsableResponse, DriveFile, UserLite } from 'misskey-js/entities.js';
import type { MkSelectItem } from '@/components/MkSelect.vue';
import { filterModels, formatUsageCountCompact, matchesModelSearch as matchModelSearch, sortModels as sortModelList } from '@/utility/agent-model-sort.js';
import type { AgentModelFilterKey, ModelSortKey } from '@/utility/agent-model-sort.js';
import {
	AGENT_MODEL_USAGE_WINDOW_OPTIONS,
	fetchAgentModelUsageStats,
	normalizeAgentModelUsageWindow,
} from '@/utility/agent-model-usage.js';
import type { AgentModelUsageWindow } from '@/utility/agent-model-usage.js';
import type { MenuItem } from '@/types/menu.js';
import MkLoading from '@/components/global/MkLoading.vue';
import MkAvatar from '@/components/global/MkAvatar.vue';
import MkUserName from '@/components/global/MkUserName.vue';
import MkTime from '@/components/global/MkTime.vue';
import MkNumber from '@/components/MkNumber.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkMediaList from '@/components/MkMediaList.vue';
import { provideMediaGalleryScope } from '@/utility/media-gallery-scope.js';
import MkAgentAuditFeedbackDialog from '@/components/MkAgentAuditFeedbackDialog.vue';
import MkAgentModelFailureDialog from '@/components/MkAgentModelFailureDialog.vue';
import FormSplit from '@/components/form/split.vue';
import { formatDateTimeString } from '@/utility/format-time-string.js';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import * as os from '@/os.js';
import { fetchInstance, instance } from '@/instance.js';
import { useRouter } from '@/router.js';
import { goBackInApp } from '@/utility/router-history.js';
import { makeDateSeparatedTimelineComputedRef } from '@/utility/timeline-date-separate.js';
import { useMutationObserver } from '@/composables/use-mutation-observer.js';
import { prefer } from '@/preferences.js';
import { agentSegmentDelayMs, splitAgentMessageIntoSegments, stripAgentCueTokens } from '@/utility/agent-message-segments.js';
import { getStoredPendingRequestId, setStoredPendingRequestId } from '@/utility/agent-pending-requests.js';
import { agentI18nText } from '@/utility/agent-i18n.js';
import { useStream } from '@/stream.js';
import { requestAgentControlClose, requestAgentControlNavigation, requestAgentControlOpenUrl } from '@/utility/agent-control-embed.js';
import type { AgentControlPanel } from '@/utility/agent-control-embed.js';
import { resolveAgentSessionReviewCall } from '@/utility/agent-session-review.js';
import { showUnreadAgentModelAnnouncements } from '@/utility/agent-model-announcements.js';
import type * as Misskey from 'misskey-js';

const props = defineProps<{
	sessionId: string;
	messageId?: string;
	embeddedPanel?: AgentControlPanel;
	/** 会话审查模式：管理员以用户侧聊天 UI 只读查看他人会话（独立审查页使用） */
	review?: boolean;
}>();
const sessionId = props.sessionId;
const isEmbeddedControl = computed(() => props.embeddedPanel != null);
const isReviewMode = computed(() => props.review === true);
const router = useRouter();

/**
 * 审查模式的读端点统一入口：非审查模式原样透传 misskeyApi（保持类型推断与行为）；
 * 审查模式映射到 admin 镜像端点并补齐镜像所需的 sessionId，响应结构一致故沿用原类型。
 * 未在映射表中的端点（写端点）在审查模式下直接拒绝——后端属主校验为第二道防线。
 */
function callAgentApi<
	ResT = void,
	E extends keyof Misskey.Endpoints = keyof Misskey.Endpoints,
	P extends Misskey.Endpoints[E]['req'] = Misskey.Endpoints[E]['req'],
	_ResT = ResT extends void ? Misskey.api.SwitchCaseResponseType<E, P> : ResT,
>(
	endpoint: E,
	data: P & { i?: string | null } = {} as any,
): Promise<_ResT> {
	if (isReviewMode.value) {
		const call = resolveAgentSessionReviewCall(String(endpoint), data as Record<string, unknown>, sessionId);
		if (call == null) {
			return Promise.reject(new Error(`agent session review: endpoint not available: ${String(endpoint)}`));
		}
		return misskeyApi(call.endpoint as E, call.data as any) as Promise<_ResT>;
	}
	return misskeyApi<ResT, E, P>(endpoint, data) as Promise<_ResT>;
}

const PAGE_LIMIT = 30;

type AgentAuditFeedback = {
	title: string;
	guide?: string;
	blockCode?: string | null;
	category?: string | null;
	reason?: string | null;
};

function showAgentAuditFeedback(feedback: AgentAuditFeedback) {
	const { dispose } = os.popup(MkAgentAuditFeedbackDialog, feedback, {
		closed: () => dispose(),
	});
}

function agentAuditFeedbackFromError(err: unknown): Omit<AgentAuditFeedback, 'title'> {
	const info = err != null && typeof err === 'object' && 'info' in err ? (err as { info?: unknown }).info : null;
	const details = info != null && typeof info === 'object' ? info as Record<string, unknown> : {};
	return {
		blockCode: typeof details.blockCode === 'string' ? details.blockCode : null,
		category: typeof details.category === 'string' ? details.category : null,
		reason: typeof details.reason === 'string' ? details.reason : null,
	};
}

type AgentModelFailureAttempt = {
	index: number;
	code: string;
	reason: string | null;
	status: number | null;
	detail: string | null;
};

type AgentModelFailureFeedback = {
	title?: string;
	guide?: string;
	code?: string | null;
	reason?: string | null;
	status?: number | null;
	detail?: string | null;
	attempts?: AgentModelFailureAttempt[];
	retryable?: boolean;
	/** 本次调用的模型显示名（发送时捕获），截图报障时供运维定位 */
	modelName?: string | null;
};

/** 模型调用失败反馈（与外审拦截弹窗同一设计语言）；onRetry 存在且错误可重试时展示「重试发送」 */
function showAgentModelFailureFeedback(feedback: AgentModelFailureFeedback, onRetry?: () => void) {
	const { dispose } = os.popup(MkAgentModelFailureDialog, {
		retryable: onRetry != null,
		...feedback,
	}, {
		retry: () => onRetry?.(),
		closed: () => dispose(),
	});
}

/** 失败弹窗展示的模型名：会话保存的模型（未保存时为站点默认）；已下架时只剩 id，原样给出供运维对照 */
function sessionModelNameForFailure(): string | null {
	const stored = session.value?.agentModelId?.trim() ?? '';
	const id = stored !== '' ? stored : resolvedInstanceDefaultModelId.value;
	if (id === '') return null;
	return agentModels.value.find(m => m.id === id)?.name ?? id;
}

/** 识图失败弹窗展示的模型名：优先会话保存的 id（已下架时只剩 id）；未保存则取当前下拉选择（默认模型） */
function visionModelNameForFailure(): string | null {
	const stored = session.value?.agentVisionModelId?.trim() ?? '';
	if (stored !== '') return visionModels.value.find(m => m.id === stored)?.name ?? stored;
	return visionModelSelectionId.value !== '' ? visionModels.value.find(m => m.id === visionModelSelectionId.value)?.name ?? visionModelSelectionId.value : null;
}

function agentModelFailureFromError(err: unknown): Omit<AgentModelFailureFeedback, 'title' | 'guide'> {
	const o = err != null && typeof err === 'object' ? err as { code?: unknown; message?: unknown; info?: unknown } : {};
	const info = o.info != null && typeof o.info === 'object' ? o.info as Record<string, unknown> : {};
	const code = typeof o.code === 'string' ? o.code : null;
	const attempts = Array.isArray(info.attempts)
		? info.attempts.flatMap((raw): AgentModelFailureAttempt[] => {
			if (raw == null || typeof raw !== 'object') return [];
			const attempt = raw as Record<string, unknown>;
			if (typeof attempt.index !== 'number' || typeof attempt.code !== 'string') return [];
			return [{
				index: attempt.index,
				code: attempt.code,
				reason: typeof attempt.reason === 'string' ? attempt.reason : null,
				status: typeof attempt.status === 'number' ? attempt.status : null,
				detail: typeof attempt.detail === 'string' ? attempt.detail : null,
			}];
		})
		: [];
	return {
		code,
		reason: typeof info.reason === 'string' && info.reason ? info.reason : (typeof o.message === 'string' && o.message ? o.message : null),
		status: typeof info.status === 'number' ? info.status : null,
		detail: typeof info.detail === 'string' && info.detail ? info.detail : null,
		attempts,
		// 模型未配置 / 已下架 / 模型地址不可用属于配置问题，重试无意义，不展示重试按钮
		retryable: code !== 'AGENTS_MODEL_NOT_CONFIGURED' && code !== 'AGENTS_MODEL_UNAVAILABLE' && code !== 'AGENTS_LLM_UNSAFE_URL' && code !== 'AGENT_VISION_NOT_CONFIGURED' && code !== 'AGENT_VISION_DISABLED',
	};
}

type AgentRegexRule = { id: string; pattern: string; targets: ('user' | 'assistant')[]; effects: ('hide' | 'aiInvisible')[] };
type AgentMsg = {
	id: string;
	role: string;
	content: string;
	createdAt: string;
	timeTrusted?: boolean;
	file?: DriveFile | null;
	imageRecognitionStatus?: 'succeeded' | 'failed' | null;
	imageRecognitionDescription?: string | null;
	proactiveScheduleActionTypes?: ('create' | 'update' | 'cancel')[];
	proactiveScheduleControlFailed?: boolean;
};
type PendingWorldbookMatch = {
	id: string;
	title: string;
	triggerMode: string;
	priority: number;
	revision: number;
	matchedBy: string;
	matchedKeywords: string[];
};
type SessionWorldbookEntry = import('./agent-session.worldbook.vue').SessionWorldbookEntry;
type SessionRule = import('./agent-session.rules.vue').SessionRule;

const messages = ref<AgentMsg[]>([]);
/** 本次页面存活期间新到达（发送/流式）的助手消息 id：仅这些消息的占位符允许自动生图，历史消息只查已有记录 */
const liveArrivedMessageIds = reactive(new Set<string>());
const visionModels = ref<Array<{ id: string; name: string; description?: string | null; costPerCall: number }>>([]);
const visionModelSelectionId = ref('');
const selectedVisionModel = computed(() => visionModels.value.find(model => model.id === visionModelSelectionId.value) ?? null);
/** 模型 tab 子视图：对话 / 识图；没有可用识图模型时只剩对话 */
const modelKind = ref<'chat' | 'vision'>('chat');
const activeModelKind = computed(() => modelKind.value === 'vision' && visionModels.value.length > 0 ? 'vision' : 'chat');

const loading = ref(true);
const chatInitializing = ref(false);
const sending = ref(false);
const canFetchMore = ref(false);
const canFetchNewer = ref(false);
const moreFetching = ref(false);
const fetchingNewer = ref(false);
const highlightedMessageId = ref<string | null>(null);
const pendingWorldbookMatches = ref<PendingWorldbookMatch[]>([]);
const worldbookEntries = ref<SessionWorldbookEntry[]>([]);
const worldbookListLoading = ref(false);
const sessionRules = ref<SessionRule[]>([]);
const sessionRulesLoading = ref(false);
const ruleOverrides = ref<Record<string, boolean>>({});
const ruleSaving = ref(false);
// 表情包面板：总开关默认开启；禁用列表存的是 `emoji:<名字>` / `character:<key>`
const stickerList = ref<SessionStickerList | null>(null);
const stickerListLoading = ref(false);
const stickerEnabled = ref(true);
const stickerDisabled = ref<string[]>([]);
const stickerSaving = ref(false);
const showWorldbookHitHint = ref(localStorage.getItem('agent.showWorldbookHitHint') !== '0');
const worldbookHitPopoverOpen = ref(false);
let highlightTimeoutId: number | null = null;
const session = ref<{
	id: string;
	name: string;
	sessionKind: 'draft_test' | 'community';
	characterName?: string;
	characterAvatar?: DriveFile | null;
	dialogueStyleId: string | null;
	dialogueStyleUnavailable?: boolean;
	characterPublished?: boolean;
	characterRegexRules?: AgentRegexRule[];
	agentModelId: string | null;
	agentCompressionModelId?: string | null;
	agentImageModelId?: string | null;
	agentImageSettings?: Record<string, unknown>;
	agentVisionModelId?: string | null;
	segmentedOutputEnabled?: boolean;
	timeAwarenessEnabled?: boolean;
	randomProactiveEnabled?: boolean;
	scheduledProactiveEnabled?: boolean;
	randomProactiveMinSilenceMinutes?: number | null;
	randomProactiveMaxWindowMinutes?: number | null;
	randomProactiveDaytimeWeight?: number | null;
	randomProactiveRecencyBias?: number | null;
	randomProactiveChainLength?: number;
	randomProactiveLastError?: { code: string; occurredAt: string } | null;
	scheduledProactiveLastError?: { code: string; occurredAt: string } | null;
	characterId: string;
	agentLongMemoryProvider?: 'none' | 'compression';
	agentReplyPending?: boolean;
		sessionModerationBanned?: boolean;
		characterModerationBanned?: boolean;
		sessionModerationBannedReason?: string | null;
		ruleOverrides?: Record<string, boolean>;
		stickerEnabled?: boolean;
		stickerDisabled?: string[];
		/** 审查模式：会话属主（session-review/session 镜像端点附带），用于横幅与用户消息头像 */
		user?: UserLite | null;
	} | null>(null);

const character = ref<{ name: string; avatarFileId: string | null; avatar?: DriveFile | null; referenceImageFileIds: string[]; referenceImages: DriveFile[]; regexRules: AgentRegexRule[] } | null>(null);
/** 角色专属表情包（sessions/show 提供），供消息气泡渲染 [[agent_sticker]] */
const characterStickers = ref<Array<{ key: string; file: DriveFile }>>([]);
const assistantAvatarUrl = ref<string | null>(null);

// ---- Aliya Web 推荐横幅 & 常驻板块 ----
const aliyAConfiguredId = computed(() => {
	const id = (instance as any).agentAliyaCharacterId;
	return typeof id === 'string' && id.trim() !== '' ? id.trim() : null;
});
const aliyAWebUrl = computed(() => {
	const u = (instance as any).agentAliyaWebUrl;
	return typeof u === 'string' && u.trim() !== '' ? u.trim() : 'https://aliya.chat';
});
/** 当前会话是否为管理员配置的 Aliya 智能体 */
const isAliyaSession = computed(() => aliyAConfiguredId.value != null && session.value?.characterId === aliyAConfiguredId.value);

const aliyASeenCookieKey = computed(() => `aliya_web_promo_${sessionId}`);
const aliyABannerDismissed = ref(false);

/** 可关闭横幅：每个会话仅首次打开时显示，状态存 cookie（365 天）；审查模式不展示也不写 cookie */
const showAliyaBanner = computed(() => isAliyaSession.value && !isReviewMode.value && !aliyABannerDismissed.value);

function readAliyaSeenCookie(): boolean {
	try {
		return window.document.cookie.split(';').some(c => c.trim().startsWith(`${aliyASeenCookieKey.value}=`));
	} catch {
		return false;
	}
}

function writeAliyaSeenCookie() {
	try {
		window.document.cookie = `${aliyASeenCookieKey.value}=1; path=/; max-age=${365 * 24 * 3600}; SameSite=Lax`;
	} catch { /* ignore */ }
}

function dismissAliyaBanner() {
	aliyABannerDismissed.value = true;
	writeAliyaSeenCookie();
}

aliyABannerDismissed.value = readAliyaSeenCookie();
let aliyaSeenCookieWritten = false;
// 会话加载后 isAliyaSession 才变为 true；首次展示横幅时写入 cookie，确保每个会话仅出现一次（审查模式不算）
watch(showAliyaBanner, (visible) => {
	if (visible && !aliyaSeenCookieWritten) {
		aliyaSeenCookieWritten = true;
		writeAliyaSeenCookie();
	}
}, { immediate: true });
// ---- Aliya Web 推荐 END ----

// 时间线内各消息的图片合并进同一个灯箱，可左右切换前后图片
provideMediaGalleryScope();

const timelineEl = useTemplateRef('timelineEl');
const formRef = useTemplateRef<InstanceType<typeof XForm>>('formRef');
const timeline = makeDateSeparatedTimelineComputedRef(messages);
const pendingWorldbookTooltip = computed(() => pendingWorldbookMatches.value
	.map(item => {
		const keywords = item.matchedKeywords.length > 0 ? ` / ${item.matchedKeywords.join(', ')}` : '';
		return `${item.title} (${worldbookMatchedByLabel(item.matchedBy)}, priority ${item.priority}${keywords})`;
	})
	.join('\n'));

function worldbookMatchedByLabel(matchedBy: string): string {
	if (matchedBy === 'always') return '常驻';
	if (matchedBy === 'manual') return '手动';
	if (matchedBy === 'keyword') return '关键词';
	return matchedBy;
}

// Only a real mouse hovers. Touch pointers fire enter/leave around a tap, which would fight the click toggle.
function onWorldbookHitPointer(ev: PointerEvent, entering: boolean) {
	if (ev.pointerType !== 'mouse') return;
	worldbookHitPopoverOpen.value = entering;
}

function closeWorldbookHitPopover() {
	worldbookHitPopoverOpen.value = false;
}

function toggleWorldbookHitPopover() {
	worldbookHitPopoverOpen.value = !worldbookHitPopoverOpen.value;
}

watch(showWorldbookHitHint, value => {
	localStorage.setItem('agent.showWorldbookHitHint', value ? '1' : '0');
	if (!value) worldbookHitPopoverOpen.value = false;
});

const timelineForChat = computed((): AgentChatTimelineItem[] => {
	const base = timeline.value;
	const boundary = contextWindowBoundaryId.value;
	if (!contextWindowTruncated.value || boundary == null || boundary === '') {
		return base;
	}
	const rev = [...base].reverse();
	const out: AgentChatTimelineItem[] = [];
	for (const it of rev) {
		if (it.type === 'item' && it.data.id === boundary) {
			out.push({ id: `ctx-win-${boundary}`, type: 'contextWindow' });
		}
		out.push(it);
	}
	return out.reverse();
});

async function refreshContextWindow() {
	if (!session.value) return;
	if (!session.value.dialogueStyleId) {
		contextWindowTruncated.value = false;
		contextWindowBoundaryId.value = null;
		return;
	}
	try {
		const res = await callAgentApi('agents/sessions/context-window', { sessionId });
		contextWindowTruncated.value = res.truncated;
		contextWindowBoundaryId.value = res.oldestIncludedMessageId;
	} catch {
		contextWindowTruncated.value = false;
		contextWindowBoundaryId.value = null;
	}
}

const SCROLL_HEAD_THRESHOLD = 200;

useMutationObserver(timelineEl, {
	subtree: true,
	childList: true,
	attributes: false,
}, () => {
	if (canFetchNewer.value) return;
	const el = timelineEl.value;
	if (el == null) return;
	const scrollContainer = getScrollContainer(el);
	if (scrollContainer == null) return;
	if (-scrollContainer.scrollTop < SCROLL_HEAD_THRESHOLD) {
		scrollContainer.scrollTo({
			top: 0,
			behavior: 'instant',
		});
	}
});

const savingSettings = ref(false);
const segmentedOutputEnabled = ref(false);
const timeAwarenessEnabled = ref(true);
const timeAwarenessSaving = ref(false);
const agentText = (key: string, fallback: string) => agentI18nText(`_agents.${key}`, fallback);
const timeAwarenessLabel = computed(() => agentText('timeAwareness', '时间感知'));
const timeAwarenessCaption = computed(() => agentText('timeAwarenessCaption', '将当前北京时间提供给智能体，默认开启。时间不会显示在聊天消息或编辑框中。'));
const timeAwarenessSaved = computed(() => agentText('timeAwarenessSaved', '时间感知设置已保存'));
const randomProactiveEnabled = ref(false);
const scheduledProactiveEnabled = ref(false);
const proactiveSaving = ref(false);
const proactiveParamsSaving = ref(false);
const proactiveMinSilence = ref<number | null>(null);
const proactiveMaxWindow = ref<number | null>(null);
const proactiveDaytimeWeight = ref<number | null>(null);
const proactiveRecencyBias = ref<number | null>(null);
const proactiveChainLength = ref(1);
const proactiveSavedMinSilence = ref<number | null>(null);
const proactiveSavedMaxWindow = ref<number | null>(null);
const proactiveSavedDaytimeWeight = ref<number | null>(null);
const proactiveSavedRecencyBias = ref<number | null>(null);
const proactiveSavedChainLength = ref(1);
const siteProactiveMinSilence = computed(() => Number((instance as any).agentProactiveMinSilenceMinutes) || 30);
const siteProactiveMaxWindow = computed(() => Number((instance as any).agentProactiveMaxWindowMinutes) || 1410);
const siteProactiveDaytimeWeight = computed(() => Number((instance as any).agentProactiveDaytimeWeight) || 3);
const siteProactiveRecencyBias = computed(() => Number((instance as any).agentProactiveRecencyBias) || 1);
const siteProactiveMaxChainLength = computed(() => Math.max(1, Math.min(100, Number((instance as any).agentProactiveMaxChainLength) || 7)));
const proactiveParamsDirty = computed(() => {
	return proactiveMinSilence.value !== proactiveSavedMinSilence.value
		|| proactiveMaxWindow.value !== proactiveSavedMaxWindow.value
		|| proactiveDaytimeWeight.value !== proactiveSavedDaytimeWeight.value
		|| proactiveRecencyBias.value !== proactiveSavedRecencyBias.value
		|| proactiveChainLength.value !== proactiveSavedChainLength.value;
});
const proactiveSchedulesLoading = ref(false);
const proactiveScheduleMutating = ref<string | null>(null);
type ProactiveSchedule = import('./agent-session.proactive.vue').ProactiveSchedule;
const proactiveSchedules = ref<ProactiveSchedule[]>([]);
const proactiveMessagesLabel = computed(() => agentText('proactiveMessages', '主动消息'));
// 关闭时间感知的拦截提示（主动消息面板内的同文案提示由 agent-session.proactive.vue 自行渲染）
const proactiveTimeAwarenessRequired = computed(() => agentText('proactiveTimeAwarenessRequired', '开启主动消息前需要先开启时间感知。'));
const segmentedOutputSaving = ref(false);
const usableStyles = ref<AgentsStylesListUsableResponse>([]);
const usableStylesLoaded = ref(false);
const usableStylesLoading = ref(false);

function styleUsableStarVisual(avg: number | null | undefined): string {
	if (avg == null || !Number.isFinite(avg)) return '—';
	const full = Math.max(0, Math.min(5, Math.round(avg)));
	return '★'.repeat(full) + '☆'.repeat(5 - full);
}

function styleUsableAverageText(avg: number | null | undefined): string {
	if (avg == null || !Number.isFinite(avg)) return '—';
	return avg.toFixed(2);
}

const selectedModelId = ref('');
const selectedStyleId = ref('');
const tab = ref<AgentControlPanel | 'chat' | 'search'>(props.embeddedPanel ?? 'chat');
type AgentImageArtistPreset = {
	id: string;
	name: string;
	thumbnailUrl: string | null;
};
type AgentImageModel = {
	id: string;
	name: string;
	description: string | null;
	provider: 'aurora' | 'openai' | 'tiptotip' | 'qwen' | 'sensenova';
	supportsReferenceImage: boolean;
	supportsSizeSelection: boolean;
	supportsAdvancedParams: boolean;
	supportsArtistPreset: boolean;
	apiModelName: string | null;
	costPerCall: number;
	freeQuotaUsed?: number;
	freeQuotaTotal?: number;
	defaultParams: Record<string, unknown>;
	defaultArtistPresetId: string | null;
};
const drawTag = ref('');
const drawImageModels = ref<AgentImageModel[]>([]);
const drawImageModelId = ref('');
const drawSize = ref<'portrait' | 'landscape' | 'square'>('portrait');
const drawSteps = ref('28');
const drawScale = ref('5');
const drawCfgRescale = ref('0');
const drawSampler = ref('k_euler_ancestral');
const drawNoiseSchedule = ref('karras');
const drawSaving = ref(false);
const drawGenerating = ref(false);
const drawLastUrl = ref<string | null>(null);
const drawLastFile = ref<DriveFile | null>(null);
const drawArtistPresets = ref<AgentImageArtistPreset[]>([]);
const drawArtistPresetId = ref<string | null>(null);
const drawAutoDraw = ref(true);
const drawAutoDrawCount = ref('');

const drawSizeItems: MkSelectItem[] = [
	{ value: 'portrait', label: '竖图' },
	{ value: 'landscape', label: '横图' },
	{ value: 'square', label: '方图' },
];
const drawSelectedImageModel = computed(() => drawImageModels.value.find(m => m.id === drawImageModelId.value) ?? null);
const drawCurrentSettings = computed(() => {
	const base = !drawSelectedImageModel.value?.supportsAdvancedParams
		? { size: drawSize.value }
		: {
			size: drawSize.value,
			artistPresetId: drawArtistPresetId.value,
			steps: nullableNumberInput(drawSteps.value),
			scale: nullableNumberInput(drawScale.value),
			cfgRescale: nullableNumberInput(drawCfgRescale.value),
			sampler: drawSampler.value.trim() || null,
			noiseSchedule: drawNoiseSchedule.value.trim() || null,
		};
	// 会话级自动生图开关与张数（与提供商无关，无条件携带）；张数留空时不写入，后端回退管理后台默认值
	const autoDrawCount = Number(drawAutoDrawCount.value);
	return {
		...base,
		autoDraw: drawAutoDraw.value,
		...(Number.isFinite(autoDrawCount) ? { autoDrawCount } : {}),
	};
});
const drawModelsLoaded = ref(false);
const drawConfigDirty = computed(() => {
	const s = session.value;
	if (!s || !drawModelsLoaded.value) return false;
	if ((s.agentImageModelId ?? '') !== drawImageModelId.value) return true;
	return JSON.stringify(normalizeAgentImageSettingsForCompare(s.agentImageSettings ?? {})) !== JSON.stringify(normalizeAgentImageSettingsForCompare(drawCurrentSettings.value));
});
/** 传递给消息组件的自动生图张数生效值：show 已合并管理后台默认值；缺失时 Infinity（全部自动） */
const effectiveAutoDrawCount = computed(() => {
	const n = Number(session.value?.agentImageSettings?.autoDrawCount);
	return Number.isFinite(n) && n >= 0 ? n : Infinity;
});
const settingsHydrating = ref(false);
let settingsHydrationDepth = 0;

function beginSettingsHydration() {
	settingsHydrationDepth++;
	settingsHydrating.value = true;
}

async function endSettingsHydration() {
	await nextTick();
	settingsHydrationDepth = Math.max(0, settingsHydrationDepth - 1);
	settingsHydrating.value = settingsHydrationDepth > 0;
}

const memSaving = ref(false);
const memProvider = ref<'none' | 'compression'>('none');
/** 记忆页为便签摘要选择的会话模型，与会话字段 `agentCompressionModelId` 一致 */
const memCompressionModelId = ref('');
const longMemoryProviderItems = computed((): { value: 'none' | 'compression'; label: string }[] => {
	const items: { value: 'none' | 'compression'; label: string }[] = [
		{ value: 'none', label: i18n.ts._agents.sessionLongMemoryProviderNone },
	];
	if (instance.agentLlmConfigured === true) {
		items.push({ value: 'compression', label: i18n.ts._agents.sessionLongMemoryProviderCompression });
	}
	if (!items.some(x => x.value === 'compression') && memProvider.value === 'compression') {
		items.push({ value: 'compression', label: i18n.ts._agents.sessionLongMemoryProviderCompressionSavedButUnavailable });
	}
	return items;
});

const memoryProviderSelectionDirty = computed(() => {
	const s = session.value;
	if (s == null) return false;
	const raw = s.agentLongMemoryProvider;
	const saved: 'none' | 'compression' =
		raw === 'compression' ? 'compression' : 'none';
	return memProvider.value !== saved;
});

const memProviderDescription = computed((): string => {
	if (memProvider.value === 'compression') return i18n.ts._agents.sessionLongMemoryProviderDescCompression;
	return i18n.ts._agents.sessionLongMemoryProviderDescNone;
});

import type { CompressionOverviewPayload } from './agent-session.compression.vue';

const compressionRef = useTemplateRef<InstanceType<typeof XCompression>>('compressionRef');
const bandsRef = useTemplateRef<InstanceType<typeof XMessageBands>>('bandsRef');

const showLongMemoryTab = computed(() => true);

const moderationLocksSessionWrites = computed(() => {
	if (isReviewMode.value) return true;
	const s = session.value;
	if (s == null) return false;
	return s.characterModerationBanned === true || s.sessionModerationBanned === true;
});

/** 展示文案：角色封禁优先于会话封禁 */
const moderationBlockKind = computed((): 'character' | 'session' | null => {
	const s = session.value;
	if (s == null) return null;
	if (s.characterModerationBanned === true) return 'character';
	if (s.sessionModerationBanned === true) return 'session';
	return null;
});

const moderationBlockUserMessage = computed((): string => {
	if (moderationBlockKind.value === 'character') return i18n.ts._agents.chatModerationBlockedCharacter;
	if (moderationBlockKind.value === 'session') return i18n.ts._agents.chatModerationBlockedSession;
	return '';
});

/** 封禁警示条仅面向会话属主展示；审查模式下锁定来自只读限制，由审查横幅说明 */
const moderationLockNoticeVisible = computed(() => moderationLocksSessionWrites.value && !isReviewMode.value && moderationBlockKind.value != null);

/** 会话被管理员封禁：进入专用封禁页，不再展示普通会话内容（审查模式例外：封禁会话正是审查重点） */
const isSessionBannedPage = computed(() => !isReviewMode.value && session.value?.sessionModerationBanned === true);

/** 审查模式：横幅展示的属主 acct */
const reviewOwnerAcct = computed(() => {
	const u = session.value?.user;
	if (u == null) return '';
	return u.host != null && u.host !== '' ? `@${u.username}@${u.host}` : `@${u.username}`;
});

function goAgentsReview() {
	goBackInApp(router, '/admin/agents-review?view=sessions');
}

/** 封禁原因展示：管理员未填写时使用平台默认文案 */
const bannedReasonDisplay = computed((): string => {
	const r = session.value?.sessionModerationBannedReason;
	return typeof r === 'string' && r.trim() !== '' ? r.trim() : i18n.ts._agents.sessionBannedReasonDefault;
});

const chatComposeDisabled = computed(() => {
	if (loading.value || chatInitializing.value || session.value == null) return true;
	if (moderationLocksSessionWrites.value) return true;
	if (sessionDialogueStyleUnavailable.value) return true;
	return session.value.dialogueStyleId == null || session.value.dialogueStyleId === '';
});

/**
 * 站点关闭表情包功能时，用户侧不显示「表情包」tab；审查模式仍保留，管理员需要看到会话当时的设置。
 * 嵌入面板按 URL 直达，不受 tab 列表影响，面板内自带「站点已关闭」提示。
 */
const showStickersTab = computed(() => instance.agentStickerEnabled === true || isReviewMode.value);

watch(showStickersTab, (v) => {
	if (!v && tab.value === 'stickers' && !isEmbeddedControl.value) {
		tab.value = 'chat';
	}
});

/** 仅因未选对话风格而禁用输入时，在输入区上方展示说明（与加载中、风格下架区分）。 */
const chatComposeBlockedNeedStyle = computed(() => {
	if (session.value == null || loading.value || chatInitializing.value) return false;
	if (sessionDialogueStyleUnavailable.value) return false;
	return session.value.dialogueStyleId == null || session.value.dialogueStyleId === '';
});

/** 编辑既有消息不需要对话风格，因此编辑模式下放宽禁用条件。 */
const formDisabled = computed(() => {
	if (loading.value || chatInitializing.value || session.value == null) return true;
	if (moderationLocksSessionWrites.value) return true;
	if (editingMessage.value != null) return false;
	return chatComposeDisabled.value;
});

let memoryAddHintTimer: number | null = null;
const compressionSidecarHintVisible = ref(false);
let compressionLlmPollGen = 0;
let compressionLlmPollTimeout: number | null = null;

const editingMessage = ref<{ id: string; role: string; originalContent: string } | null>(null);
const editSaving = ref(false);

const modelSuccessRates = ref<Record<string, { success: number; total: number }>>({});
const modelFreeQuota = ref<Record<string, { used: number; total: number }>>({});
const modelSiteUsage = ref<Record<string, number>>({});
const modelMyUsage = ref<Record<string, number>>({});

const editingForForm = computed(() => {
	if (editingMessage.value == null) return null;
	const preview = editingMessage.value.originalContent.replace(/\s+/g, ' ').trim().slice(0, 80);
	return { id: editingMessage.value.id, preview };
});

async function onEditRequested(payload: { id: string; role: string; content: string }) {
	if (moderationLocksSessionWrites.value) {
		os.alert({ type: 'info', text: moderationBlockUserMessage.value });
		return;
	}
	let originalContent = payload.content;
	try {
		// 编辑前拉全文：读端点统一走 callAgentApi（审查模式下映射到镜像端点）
		const full = await callAgentApi('agents/messages/show', { sessionId, messageId: payload.id }) as { content: string };
		originalContent = full.content;
	} catch {
		// Fall back to the visible timeline content when the full-message fetch fails.
	}
	editingMessage.value = {
		id: payload.id,
		role: payload.role,
		originalContent,
	};
	void nextTick(() => {
		formRef.value?.setText(originalContent);
		formRef.value?.focus();
	});
}

function cancelEditingMessage() {
	editingMessage.value = null;
	formRef.value?.clearText();
}

async function onRollbackRequested(payload: { id: string; content: string }) {
	if (moderationLocksSessionWrites.value) {
		os.alert({ type: 'info', text: moderationBlockUserMessage.value });
		return;
	}
	if (sending.value || session.value?.agentReplyPending) {
		os.alert({ type: 'info', text: i18n.ts._agents.replyStillGenerating });
		return;
	}
	const anchor = messages.value.find(m => m.id === payload.id);
	if (!anchor) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.ts._agents.rollbackConfirm,
	});
	if (canceled) return;
	try {
		await (misskeyApi as unknown as (
			endpoint: 'agents/messages/rollback',
			data: { sessionId: string; messageId: string },
		) => Promise<{ deletedCount: number; content: string }>)(
			'agents/messages/rollback',
			{ sessionId, messageId: payload.id },
		);
		// 消息按 createdAt 降序存储，回溯即删除锚点及其之后（时间戳更新）的条目
		const anchorTs = new Date(anchor.createdAt).getTime();
		messages.value = messages.value.filter(m => {
			const ts = new Date(m.createdAt).getTime();
			if (ts > anchorTs) return false;
			if (m.id === anchor.id) return false;
			return true;
		});
		if (editingMessage.value != null) cancelEditingMessage();
		formRef.value?.setText(payload.content);
		formRef.value?.setAttachment(anchor.file ?? null);
		void nextTick(() => formRef.value?.focus());
		os.toast(i18n.ts._agents.rollbackDone);
		void refreshContextWindow();
		void loadSession();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
		try { await loadInitialTimeline(); } catch { /* ignore */ }
	}
}

async function saveEditingMessage(text: string) {
	const target = editingMessage.value;
	if (target == null) return;
	const content = text.trim();
	if (!content) {
		os.alert({ type: 'error', text: i18n.ts._agents.editMessageEmpty });
		return;
	}
	if (content === target.originalContent) {
		cancelEditingMessage();
		return;
	}
	editSaving.value = true;
	try {
		// 自动生成的 misskey-js 类型尚未包含本端点，运行时仍走标准 API 通道。
		const updated = await (misskeyApi as unknown as (
			endpoint: 'agents/messages/update',
			data: { sessionId: string; messageId: string; content: string },
		) => Promise<{
			id: string;
			role: string;
			content: string;
			createdAt: string;
			auditBlocked: boolean;
			auditBlockCode: string | null;
			auditCategory: string | null;
			auditReason: string | null;
		}>)(
			'agents/messages/update',
			{ sessionId, messageId: target.id, content },
		);
		if (updated.auditBlocked) {
			showAgentAuditFeedback({
				title: '修改内容未通过外审',
				guide: '你的修改已保留在输入框中，不会丢失。',
				blockCode: updated.auditBlockCode ?? '未知',
				category: updated.auditCategory,
				reason: updated.auditReason,
			});
			await nextTick();
			formRef.value?.focus();
			return;
		}
		const idx = messages.value.findIndex(m => m.id === target.id);
		if (idx !== -1) {
			messages.value[idx] = {
				...messages.value[idx]!,
				content: updated.content,
			};
		}
		os.toast(i18n.ts._agents.editingMessageSaved);
		cancelEditingMessage();
	} catch (e) {
		showAgentModelFailureFeedback({
			...agentModelFailureFromError(e),
			guide: i18n.ts._agents.modelFailureGuideEdit,
			modelName: sessionModelNameForFailure(),
		}, () => {
			void saveEditingMessage(content);
		});
	} finally {
		editSaving.value = false;
	}
}

const contextWindowTruncated = ref(false);
const contextWindowBoundaryId = ref<string | null>(null);
const highlightedContextDivider = ref(false);
let contextDividerHighlightTimer: number | null = null;

const canLocateContextDivider = computed(() => {
	if (!contextWindowTruncated.value) return false;
	const b = contextWindowBoundaryId.value;
	return b != null && b !== '';
});

const contextDividerButtonTooltip = computed((): string | undefined => {
	if (canLocateContextDivider.value) return undefined;
	return i18n.ts._agents.sessionMemoryLocateContextDividerDisabled;
});

type AgentChatTimelineItem =
	| DateSeparetedTimelineItem<AgentMsg>
	| { id: string; type: 'contextWindow' };

let replyPollTimer: number | null = null;

/** 组件已卸载标记：卸载后仍在飞的异步回调（如 send 请求）不得再清未读——用户已离开本页、没有看到回复，应保持未读并在列表点亮 */
let isComponentUnmounted = false;

/** KeepAlive 激活态：页面被路由缓存（KeepAlive）时点返回不会卸载组件，只会 deactivate；
未激活（用户不在本会话页）时不得清未读，否则会把用户没看到的新消息误清，导致列表未读光标不亮 */
let isPageActivated = true;

function stopReplyPendingPoll() {
	if (replyPollTimer != null) {
		window.clearTimeout(replyPollTimer);
		replyPollTimer = null;
	}
}

async function pollSessionReplyState() {
	try {
		const row = await callAgentApi('agents/sessions/show', { sessionId }) as NonNullable<typeof session.value>;
		if (session.value != null) {
			Object.assign(session.value, row);
		} else {
			session.value = row;
		}
	} catch {
		// ignore
	}
}

function startReplyPendingPoll() {
	stopReplyPendingPoll();
	const tick = async () => {
		await pollSessionReplyState();
		if (!session.value?.agentReplyPending) {
			stopReplyPendingPoll();
			// 服务端生成已结束，持久化的在途 ID 不再有效
			setStoredPendingRequestId(sessionId, null);
			try {
				const previousIds = new Set(messages.value.map(message => message.id));
				const list = await loadInitialTimeline();
				const assistant = list.find(message => message.role === 'assistant' && !previousIds.has(message.id));
				if (assistant != null) {
					// 页面可见、仍停留在本页且处于激活态时立即清未读，避免 3 秒延迟事件误触发声音/徽标
					if (!window.document.hidden && isPageActivated && !isComponentUnmounted) void markAgentSessionRead();
					await playSegmentedReply(assistant);
				}
			} catch {
				// ignore
			} finally {
				sending.value = false;
			}
			return;
		}
		replyPollTimer = window.setTimeout(() => void tick(), 2500);
	};
	void tick();
}

function isAgentReplyPendingError(e: unknown): boolean {
	return e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_REPLY_PENDING';
}

const contextImportInputEl = useTemplateRef<HTMLInputElement>('contextImportInputEl');
const contextExporting = ref(false);
const contextImporting = ref(false);

/** 用户侧可见的模型摘要（来自 MetaLite agentModels，含按量计费展示字段） */
type AgentModelLite = {
	id: string;
	name: string;
	description: string | null;
	maxContextTokens: number;
	maxOutputTokensPerCall: number;
	costPerCall: number;
	billingMode?: 'per_call' | 'usage';
	pricePerMillionInputCacheHitTokens?: number;
	pricePerMillionInputCacheMissTokens?: number;
	pricePerMillionOutputTokens?: number;
	peakPriceMultiplier?: number | null;
	/** 所属分组名（来自 MetaLite agentModels.group）；null/无 表示未分组（归入「其他」） */
	group?: string | null;
	/** 用户自定义模型（BYOK）标记 */
	isUserModel?: boolean;
};

/** 用户自定义模型（BYOK）列表；仅 when 实例启用 BYOK 时非空 */
const userModels = ref<AgentModelLite[]>([]);

const agentModels = computed(() => {
	const raw = (instance as Record<string, unknown>).agentModels;
	const official = Array.isArray(raw) ? raw as AgentModelLite[] : [];
	return [...official, ...userModels.value];
});

/** 模型 tab 次级分组导航的当前筛选：'__all__' 全部、'__none__' 其他（无分组）、其余为分组名 */
const modelGroupFilter = ref<string>('__all__');

type ModelGroupTab = { key: string; label: string; count: number };

/** 模型 tab 次级分组导航：全部 / 各分组（按站点分组顺序，仅显示有可见模型者）/ 其他 */
const modelGroupTabs = computed<ModelGroupTab[]>(() => {
	const models = agentModels.value;
	const tabs: ModelGroupTab[] = [{ key: '__all__', label: i18n.ts._agents.modelGroupAll, count: models.length }];
	const rawGroups = (instance as Record<string, unknown>).agentLlmModelGroups;
	const groupOrder = Array.isArray(rawGroups) ? rawGroups.filter((g): g is string => typeof g === 'string') : [];
	for (const g of groupOrder) {
		const count = models.filter(m => m.group === g).length;
		if (count > 0) tabs.push({ key: g, label: g, count });
	}
	const ungrouped = models.filter(m => !m.group);
	if (ungrouped.length > 0) {
		tabs.push({ key: '__none__', label: i18n.ts._agents.modelGroupOther, count: ungrouped.length });
	}
	return tabs;
});

/** 模型 tab 搜索词：对话 / 识图两个子视图共用 */
const modelSearch = ref('');
const modelFilter = ref<AgentModelFilterKey>('all');

const MODEL_SORT_STORAGE_KEY = 'agentModelSortKey';
const MODEL_USAGE_WINDOW_STORAGE_KEY = 'agentModelUsageWindow';
const usageWindowOptions = AGENT_MODEL_USAGE_WINDOW_OPTIONS;

function loadModelUsageWindow(): AgentModelUsageWindow {
	try {
		return normalizeAgentModelUsageWindow(window.localStorage.getItem(MODEL_USAGE_WINDOW_STORAGE_KEY));
	} catch {
		return '24h';
	}
}

const modelUsageWindow = ref<AgentModelUsageWindow>(loadModelUsageWindow());
watch(modelUsageWindow, (v) => {
	try {
		window.localStorage.setItem(MODEL_USAGE_WINDOW_STORAGE_KEY, v);
	} catch { /* ignore */ }
});

const usageWindowLabel = computed(() => usageWindowOptions.find(o => o.value === modelUsageWindow.value)?.label ?? '近 24 小时');
const usageWindowShortLabel = computed(() => usageWindowOptions.find(o => o.value === modelUsageWindow.value)?.shortLabel ?? '24h');

function setModelUsageWindow(next: AgentModelUsageWindow) {
	if (modelUsageWindow.value === next) return;
	modelUsageWindow.value = next;
	void loadModelUsageStats();
}

function matchesModelSearch(m: { name: string; description?: string | null; group?: string | null }): boolean {
	return matchModelSearch(m, modelSearch.value);
}

const byokEnabledInInstance = computed(() => (instance as Record<string, unknown>).agentByokEnabled === true);

const modelFilterChipOptions = computed<ReadonlyArray<{ key: AgentModelFilterKey; label: string }>>(() => {
	const items: Array<{ key: AgentModelFilterKey; label: string }> = [
		{ key: 'all', label: '全部' },
	];
	if (!isReviewMode.value) {
		items.push({ key: 'mineUsed', label: '我用过' });
	}
	items.push({ key: 'sitePopular', label: '热门(有调用)' });
	if (activeModelKind.value === 'chat') {
		items.push({ key: 'freeQuota', label: '免费额度' });
		if (byokEnabledInInstance.value || userModels.value.length > 0) {
			items.push({ key: 'byok', label: 'BYOK' });
		}
	}
	return items;
});

const effectiveModelFilter = computed<AgentModelFilterKey>(() => {
	if (isReviewMode.value && modelFilter.value === 'mineUsed') return 'all';
	if (activeModelKind.value === 'vision' && (modelFilter.value === 'freeQuota' || modelFilter.value === 'byok')) return 'all';
	return modelFilter.value;
});

/** 搜索词、属性或分组筛选生效中；用于无结果时提供「清除筛选」 */
const modelFiltersActive = computed(() =>
	modelSearch.value.trim() !== ''
	|| (activeModelKind.value === 'chat' && modelGroupFilter.value !== '__all__')
	|| effectiveModelFilter.value !== 'all',
);

function resetModelFilters() {
	modelSearch.value = '';
	modelFilter.value = 'all';
	modelGroupFilter.value = '__all__';
}

const allChatModelSortOptions: ReadonlyArray<{ value: ModelSortKey; label: string }> = [
	{ value: 'default', label: '默认排序' },
	{ value: 'siteUsageDesc', label: '全站使用量：高到低' },
	{ value: 'siteUsageAsc', label: '全站使用量：低到高' },
	{ value: 'myUsageDesc', label: '我的使用量：高到低' },
	{ value: 'successDesc', label: '成功率最高' },
	{ value: 'priceAsc', label: '价格最低' },
	{ value: 'priceDesc', label: '价格最高' },
	{ value: 'contextDesc', label: '上下文最长' },
	{ value: 'outputDesc', label: '输出最长' },
];

const chatModelSortItems = computed<MkSelectItem[]>(() =>
	allChatModelSortOptions.filter(i => !(isReviewMode.value && i.value === 'myUsageDesc')),
);
const visionModelSortItems = computed<MkSelectItem[]>(() =>
	allChatModelSortOptions.filter(i => i.value !== 'contextDesc' && i.value !== 'outputDesc' && !(isReviewMode.value && i.value === 'myUsageDesc')),
);

const modelSortKeys = new Set<string>(allChatModelSortOptions.map(i => i.value));

/** 排序偏好随浏览器记忆；存储值失效时回到默认顺序 */
function loadModelSortKey(): ModelSortKey {
	try {
		const raw = window.localStorage.getItem(MODEL_SORT_STORAGE_KEY);
		if (raw != null && modelSortKeys.has(raw)) return raw as ModelSortKey;
	} catch {
		// 存储不可用时按默认处理
	}
	return 'default';
}

const modelSortKey = ref<ModelSortKey>(loadModelSortKey());
watch(modelSortKey, v => {
	try {
		window.localStorage.setItem(MODEL_SORT_STORAGE_KEY, v);
	} catch {
		// 偏好只是便利，写失败不影响使用
	}
});

/** 当前视图实际生效的排序键：识图视图没有上下文/输出两个维度，对话专属键在其中按默认顺序处理 */
const effectiveModelSortKey = computed<ModelSortKey>({
	get: () => {
		if (isReviewMode.value && modelSortKey.value === 'myUsageDesc') return 'default';
		if (activeModelKind.value === 'vision' && (modelSortKey.value === 'contextDesc' || modelSortKey.value === 'outputDesc')) {
			return 'default';
		}
		return modelSortKey.value;
	},
	set: v => { modelSortKey.value = v; },
});

const currentModelSortLabel = computed(() => {
	const items = activeModelKind.value === 'vision' ? visionModelSortItems.value : chatModelSortItems.value;
	const hit = items.find(i => 'value' in i && i.value === effectiveModelSortKey.value) as { label: string } | undefined;
	return hit?.label ?? '默认排序';
});

/**
 * 排序菜单：用普通按钮项，点选后菜单自动关闭，当前项以 active 高亮。
 * 不用 radioOption：它点选后不关闭菜单，且 active 传普通布尔值时选中态不随点选刷新。
 */
function openModelSortMenu(ev: MouseEvent) {
	const items = activeModelKind.value === 'vision' ? visionModelSortItems.value : chatModelSortItems.value;
	os.popupMenu(items.map(i => {
		const item = i as { value: ModelSortKey; label: string };
		return {
			text: item.label,
			active: effectiveModelSortKey.value === item.value,
			action: () => { effectiveModelSortKey.value = item.value; },
		};
	}), ev.currentTarget ?? ev.target);
}

/** 稳定排序；默认顺序保持后端/分组给出的原序（排序逻辑与单测见 utility/agent-model-sort.ts） */
function sortModels<T extends Parameters<typeof sortModelList>[0][number]>(list: T[], sortKey: ModelSortKey = effectiveModelSortKey.value): T[] {
	return sortModelList(list, sortKey, modelSuccessRates.value, {
		siteUsage: modelSiteUsage.value,
		myUsage: isReviewMode.value ? {} : modelMyUsage.value,
	});
}

const modelFilterContext = computed(() => ({
	siteUsage: modelSiteUsage.value,
	myUsage: isReviewMode.value ? {} : modelMyUsage.value,
	freeQuota: modelFreeQuota.value,
}));

/** 按当前分组、属性筛选、搜索过滤并排序后的模型列表 */
const visibleAgentModels = computed(() => {
	const models = agentModels.value;
	const grouped = modelGroupFilter.value === '__all__'
		? models
		: modelGroupFilter.value === '__none__'
			? models.filter(m => !m.group)
			: models.filter(m => m.group === modelGroupFilter.value);
	const filtered = filterModels(grouped, effectiveModelFilter.value, modelFilterContext.value).filter(matchesModelSearch);
	return sortModels(filtered);
});

const visibleVisionModels = computed(() => {
	const filtered = filterModels(visionModels.value, effectiveModelFilter.value, modelFilterContext.value).filter(matchesModelSearch);
	return sortModels(filtered);
});

/** 生图页模型搜索、筛选与排序 */
const drawModelSearch = ref('');
const drawModelFilter = ref<AgentModelFilterKey>('all');
const drawSortKey = ref<ModelSortKey>('default');

const drawSortItems = computed<MkSelectItem[]>(() =>
	allChatModelSortOptions.filter(i => i.value !== 'contextDesc' && i.value !== 'outputDesc' && !(isReviewMode.value && i.value === 'myUsageDesc')),
);

const effectiveDrawSortKey = computed<ModelSortKey>(() =>
	isReviewMode.value && drawSortKey.value === 'myUsageDesc' ? 'default' : drawSortKey.value,
);

const currentDrawSortLabel = computed(() => {
	const hit = drawSortItems.value.find(i => 'value' in i && i.value === effectiveDrawSortKey.value) as { label: string } | undefined;
	return hit?.label ?? '默认排序';
});

function openDrawSortMenu(ev: MouseEvent) {
	os.popupMenu(drawSortItems.value.map(i => {
		const item = i as { value: ModelSortKey; label: string };
		return {
			text: item.label,
			active: effectiveDrawSortKey.value === item.value,
			action: () => { drawSortKey.value = item.value; },
		};
	}), ev.currentTarget ?? ev.target);
}

const drawFilterChipOptions = computed<ReadonlyArray<{ key: AgentModelFilterKey; label: string }>>(() => {
	const items: Array<{ key: AgentModelFilterKey; label: string }> = [
		{ key: 'all', label: '全部' },
	];
	if (!isReviewMode.value) {
		items.push({ key: 'mineUsed', label: '我用过' });
	}
	items.push(
		{ key: 'sitePopular', label: '热门(有调用)' },
		{ key: 'freeQuota', label: '免费额度' },
	);
	return items;
});

const drawModelFiltersActive = computed(() =>
	drawModelSearch.value.trim() !== '' || drawModelFilter.value !== 'all',
);

function resetDrawModelFilters() {
	drawModelSearch.value = '';
	drawModelFilter.value = 'all';
}

const visibleDrawImageModels = computed(() => {
	const filtered = filterModels(drawImageModels.value, drawModelFilter.value, modelFilterContext.value)
		.filter(m => matchModelSearch(m, drawModelSearch.value));
	return sortModels(filtered, effectiveDrawSortKey.value);
});

/** 上报模型异常：对话框内可选对话 + 绘图全部模型 */
function openModelReportDialog() {
	if (byokEnabledInInstance.value && userModels.value.length === 0) void loadUserModels();
	if (drawImageModels.value.length === 0) void loadDrawImageModels();
	const { dispose } = os.popup(MkModelReportDialog, {
		chatModels: agentModels.value.map(m => ({ id: m.id, name: m.name })),
		imageModels: drawImageModels.value.map(m => ({ id: m.id, name: m.name })),
	}, {
		closed: () => { dispose(); },
	});
}

async function loadUserModels() {
	if ((instance as Record<string, unknown>).agentByokEnabled !== true) {
		userModels.value = [];
		return;
	}
	try {
		const rows = await callAgentApi(
			'agents/byok/models/list' as Parameters<typeof misskeyApi>[0],
			{} as any,
		) as {
			id: string;
			name: string;
			baseUrl: string;
			apiModelName: string;
			maxContextTokens: number;
			maxOutputTokensPerCall: number;
			providerId: string | null;
			enabled: boolean;
		}[];
		userModels.value = rows
			.filter(r => r.enabled)
			.map(r => ({
				id: r.id,
				name: r.name,
				description: null,
				maxContextTokens: r.maxContextTokens,
				maxOutputTokensPerCall: r.maxOutputTokensPerCall,
				costPerCall: 0,
				billingMode: 'per_call' as const,
				group: null,
				isUserModel: true,
			}));
	} catch {
		userModels.value = [];
	}
}

/** Matches server MetaLite: site default id, or first configured model. */
const resolvedInstanceDefaultModelId = computed(() => {
	const models = agentModels.value;
	if (models.length === 0) return '';
	const raw = (instance as Record<string, unknown>).agentDefaultModelId;
	if (typeof raw === 'string' && raw.trim() !== '') {
		const id = raw.trim();
		if (models.some(m => m.id === id)) return id;
	}
	return models[0]!.id;
});

function displayModelIdForSession(agentModelId: string | null | undefined): string {
	const stored = typeof agentModelId === 'string' ? agentModelId.trim() : '';
	if (stored !== '') {
		// 会话明确保存过模型时，只认该模型本身；已下架/停用不得静默回退到默认模型，
		// 否则 UI 会误显示另一个模型已启用，而实际发送仍携带悬空 id 并失败。
		return agentModels.value.some(m => m.id === stored) ? stored : '';
	}
	return resolvedInstanceDefaultModelId.value;
}

const resolvedSiteCompressionDefaultModelId = computed(() => {
	const raw = (instance as Record<string, unknown>).agentCompressionDefaultModelId;
	if (typeof raw === 'string' && raw.trim() !== '' && agentModels.value.some(m => m.id === raw.trim())) {
		return raw.trim();
	}
	return resolvedInstanceDefaultModelId.value;
});

/** 记忆页展示用：会话里保存的模型若仍在列表中则用保存值，否则用站点压缩默认 */
function displayCompressionModelIdForSession(stored: string | null | undefined): string {
	const t = typeof stored === 'string' ? stored.trim() : '';
	if (t && agentModels.value.some(m => m.id === t)) return t;
	const fb = resolvedSiteCompressionDefaultModelId.value;
	if (fb !== '') return fb;
	return agentModels.value[0]?.id ?? '';
}

const compressionModelSelectItems = computed((): MkSelectItem[] => {
	const items: MkSelectItem[] = [];
	for (const m of agentModels.value) {
		items.push({ value: m.id, label: m.name });
	}
	const cur = memCompressionModelId.value.trim();
	if (cur && !agentModels.value.some(m => m.id === cur)) {
		items.push({ value: cur, label: `${cur} (${i18n.ts._agents.compressionModelOrphanLabel})` });
	}
	return items;
});

/** 卡片高亮与「启用」按钮仅针对列表内存在的 id（与会话解析后的模型一致）。 */
const modelCardSelectionId = computed(() => {
	const id = selectedModelId.value;
	if (!id || !agentModels.value.some(m => m.id === id)) {
		return '';
	}
	return id;
});

/** 仅在可用列表内高亮，避免会话引用已不可用预设时误显示「启用」。 */
const styleCardSelectionId = computed(() => {
	const id = selectedStyleId.value;
	if (!id || !usableStyles.value.some(s => s.id === id)) {
		return '';
	}
	return id;
});

/** 会话明确保存的模型已不在可用列表中：要求用户主动选择，不静默改用默认模型。 */
const sessionModelUnavailable = computed(() => {
	const stored = session.value?.agentModelId?.trim() ?? '';
	return stored !== '' && !agentModels.value.some(m => m.id === stored);
});

/** 会话明确保存的识图模型已不在可用列表中：与对话模型同一口径，要求用户主动选择。 */
const sessionVisionModelUnavailable = computed(() => {
	const stored = session.value?.agentVisionModelId?.trim() ?? '';
	return stored !== '' && !visionModels.value.some(m => m.id === stored);
});

const selectedStyleMeta = computed(() => usableStyles.value.find(s => s.id === selectedStyleId.value) ?? null);
const sessionDialogueStyleUnavailable = computed(() => {
	const s = session.value;
	if (!s) return false;
	if (s.dialogueStyleUnavailable === true) return true;
	if (usableStylesLoaded.value && s.dialogueStyleId != null && s.dialogueStyleId !== '') {
		return !usableStyles.value.some(st => st.id === s.dialogueStyleId);
	}
	return false;
});
const selectedStyleDisplayName = computed(() => {
	if (selectedStyleMeta.value?.name) return selectedStyleMeta.value.name;
	if (sessionDialogueStyleUnavailable.value) return '已下架或不可用';
	if (session.value?.dialogueStyleId) {
		return usableStylesLoading.value || !usableStylesLoaded.value ? '加载中…' : '已下架或不可用';
	}
	return i18n.ts._agents.sessionStyleNotSelected;
});
const selectedModelMeta = computed(() => agentModels.value.find(m => m.id === selectedModelId.value) ?? null);
const selectedModelDisplayName = computed(() => selectedModelMeta.value?.name ?? i18n.ts._agents.sessionModelNotSelected);

/** 主对话单次扣点示意：按会话当前模型单价换算；按量计费模型无法预知单次费用，不显示 */
const expectedCallCostForSession = computed(() => {
	if (!session.value) return 0;
	const id = displayModelIdForSession(session.value.agentModelId);
	if (!id) return 0;
	const m = agentModels.value.find(x => x.id === id);
	if (m?.billingMode === 'usage') return 0;
	const c = m?.costPerCall;
	if (typeof c === 'number' && Number.isFinite(c)) return Math.max(0, c);
	if (c != null && Number.isFinite(Number(c))) return Math.max(0, Number(c));
	return 0;
});

/** 便签摘要单次扣点示意：按会话实际采用的压缩模型单价换算 */
const effectiveCompressionModelIdForCost = computed((): string => {
	if (memProvider.value !== 'compression') return '';
	const id = memCompressionModelId.value.trim();
	if (id && agentModels.value.some(m => m.id === id)) return id;
	return resolvedSiteCompressionDefaultModelId.value;
});

const expectedCompressionCallCost = computed((): number => {
	if (memProvider.value !== 'compression') return 0;
	if (!instance.agentLlmConfigured) return 0;
	const id = effectiveCompressionModelIdForCost.value;
	if (!id) return 0;
	const m = agentModels.value.find(x => x.id === id);
	const c = m?.costPerCall;
	if (typeof c === 'number' && Number.isFinite(c)) return Math.max(0, c);
	if (c != null && Number.isFinite(Number(c))) return Math.max(0, Number(c));
	return 0;
});

const compressionCreditInsufficient = computed((): boolean => {
	if (expectedCompressionCallCost.value <= 0) return false;
	if (agentCreditBalance.value == null) return false;
	return agentCreditBalance.value < expectedCompressionCallCost.value;
});

const agentCreditBalance = ref<number | null>(null);

async function loadAgentCreditBalance() {
	// 审查模式不展示属主余额（属主的用量/账单在管理端用户页查看），余额相关提示一并隐藏
	if (isReviewMode.value) {
		agentCreditBalance.value = null;
		return;
	}
	try {
		const r = await misskeyApi('agents/credit-balance' as any, {}) as { creditBalance: number };
		agentCreditBalance.value = r.creditBalance;
	} catch {
		agentCreditBalance.value = null;
	}
}

function formatTokenCount(value: unknown): string {
	const n = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(n)) {
		return '—';
	}
	return `${Math.max(0, Math.trunc(n)).toLocaleString()} tokens`;
}

/** 模型列表行内展示用（无单位后缀，缩短数字） */
function formatTokenCountCompact(value: unknown): string {
	const n = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(n)) {
		return '—';
	}
	const t = Math.max(0, Math.trunc(n));
	if (t >= 1_000_000) {
		const m = t / 1_000_000;
		const s = m >= 10 ? String(Math.round(m)) : String(Math.round(m * 10) / 10).replace(/\.0$/, '');
		return `${s}M`;
	}
	if (t >= 1000) {
		const k = t / 1000;
		const rounded = k >= 100 ? Math.round(k) : Math.round(k * 10) / 10;
		const s = String(rounded).replace(/\.0$/, '');
		return `${s}k`;
	}
	return String(t);
}

function formatModelCostPerCall(value: unknown): string {
	const n = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(n) || n < 0) {
		return '—';
	}
	if (n === 0) {
		return i18n.ts._agents.modelCostPerCallValueFree;
	}
	return n.toLocaleString();
}

/** 高峰时段判定（仅展示提示用，与后端结算口径一致：北京时间 9:00～12:00、14:00～18:00） */
function isBeijingPeakTimeNow(): boolean {
	const h = (new Date().getUTCHours() + 8) % 24;
	return (h >= 9 && h < 12) || (h >= 14 && h < 18);
}

/** 按量计费明细弹窗：三档单价 + 峰谷与当前状态 + 兜底（均为展示项） */
function openUsagePricingMenu(m: AgentModelLite, ev: MouseEvent | KeyboardEvent) {
	if (m.billingMode !== 'usage') return;
	const price = (v: number | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? v : 0).toLocaleString();
	const peak = typeof m.peakPriceMultiplier === 'number' && m.peakPriceMultiplier > 1 ? m.peakPriceMultiplier : null;
	const inPeak = peak != null && isBeijingPeakTimeNow();
	const noop = () => {};
	const t = i18n.ts._agents;
	const items: MenuItem[] = [
		{ type: 'label', text: t.billingUsageDetailTitle },
		{ type: 'button', text: `${t.billingInputCacheHit} ${price(m.pricePerMillionInputCacheHitTokens)}`, action: noop },
		{ type: 'button', text: `${t.billingInputCacheMiss} ${price(m.pricePerMillionInputCacheMissTokens)}`, action: noop },
		{ type: 'button', text: `${t.billingOutput} ${price(m.pricePerMillionOutputTokens)}`, action: noop },
	];
	if (peak != null) {
		items.push(
			{ type: 'divider' },
			{
				type: 'button',
				icon: inPeak ? 'ti ti-sun' : 'ti ti-moon',
				text: i18n.tsx._agents.billingPeakShort({ mult: peak, state: inPeak ? t.billingPeakState : t.billingOffPeakState }),
				caption: t.billingPeakCaption,
				action: noop,
			},
		);
	}
	if (typeof m.costPerCall === 'number' && m.costPerCall > 0) {
		items.push({ type: 'button', icon: 'ti ti-shield', text: `${t.billingFallbackPerCall} ${m.costPerCall.toLocaleString()}`, caption: t.billingFallbackCaption, action: noop });
	}
	os.popupMenu(items, ev.currentTarget ?? ev.target);
}

function getSuccessRatePercentage(success: number, total: number): string {
	if (total === 0) return '—';
	const percentage = (success / total) * 100;
	return Math.round(percentage).toFixed(0);
}

const headerTabs = computed(() => {
	if (props.embeddedPanel != null) return [];
	const tabs = [
		{
			key: 'chat',
			title: i18n.ts._chat.messages,
			icon: 'ti ti-messages',
		},
		{
			key: 'search',
			title: i18n.ts.search,
			icon: 'ti ti-search',
		},
	];
	tabs.push({
		key: 'model',
		title: i18n.ts._agents.sessionModelTab,
		icon: 'ti ti-cpu',
	});
	tabs.push({
		key: 'draw',
		title: '生图',
		icon: 'ti ti-brush',
	});
	tabs.push({
		key: 'proactive',
		title: proactiveMessagesLabel.value,
		icon: 'ti ti-bell-ringing',
	});
	if (showLongMemoryTab.value) {
		tabs.push({
			key: 'memory',
			title: i18n.ts._agents.sessionMemoryTab,
			icon: 'ti ti-brain',
		});
	}
	tabs.push({
		key: 'worldbook',
		title: '世界书',
		icon: 'ti ti-book',
	});
	tabs.push({
		key: 'rules',
		title: '规则',
		icon: 'ti ti-shield-check',
	});
	if (showStickersTab.value) {
		tabs.push({
			key: 'stickers',
			title: i18n.ts._agents.stickerTabTitle,
			icon: 'ti ti-sticker',
		});
	}
	tabs.push({
		key: 'style',
		title: i18n.ts._agents.sessionDialogueStyle,
		icon: 'ti ti-message-cog',
	});
	tabs.push({
		key: 'operations',
		title: '会话',
		icon: 'ti ti-tool',
	});
	return tabs;
});

function openDrawTab() {
	tab.value = 'draw';
}

const headerActions = computed<PageHeaderItem[]>(() => isEmbeddedControl.value ? [] : [
	{
		icon: 'ti ti-help-circle',
		text: i18n.ts._agents.syntaxGuideShort,
		handler: () => { router.push('/agents/syntax-guide'); },
	},
]);

definePage(computed(() => ({
	title: isReviewMode.value
		? `会话审查 · ${session.value?.name ?? i18n.ts._agents.sessionChat}`
		: (session.value?.name ?? i18n.ts._agents.sessionChat),
	icon: isReviewMode.value ? 'ti ti-eye-check' : 'ti ti-message',
	subtitle: session.value
		? (session.value.sessionKind === 'draft_test' ? i18n.ts._agents.sessionKindDraft : i18n.ts._agents.sessionKindCommunity)
		: undefined,
	hideMobileFooter: tab.value === 'chat' || tab.value === 'search',
})));

watch(tab, (v) => {
	if (v === 'chat') {
		void nextTick(() => {
			formRef.value?.focus();
			if (session.value != null && messages.value.length > 0) {
				void refreshContextWindow();
			}
		});
	} else {
		refreshPanelLiveData(v, 'enter');
	}
});

watch(() => props.embeddedPanel, (nextPanel) => {
	if (nextPanel == null) return;
	tab.value = nextPanel;
	if (nextPanel === 'model' && !loading.value && !isSessionBannedPage.value) {
		void loadUserModels();
		void loadVisionModels();
	}
});

/**
 * 子面板动态数据统一刷新入口。
 * - enter：切到该面板时刷新全部数据（含世界书条目等重数据）
 * - live：驻留轮询 / 页面重新可见时的轻量刷新，静默进行，跳过会打断编辑或闪加载态的数据
 */
function refreshPanelLiveData(panel: AgentControlPanel | 'chat' | 'search', mode: 'enter' | 'live') {
	if (isComponentUnmounted || isSessionBannedPage.value) return;
	if (mode === 'live' && (!isPageActivated || window.document.hidden)) return;
	switch (panel) {
		case 'model':
			if (mode === 'enter') {
				void loadUserModels();
				void loadVisionModels();
			}
			void loadModelSuccessRates();
			void loadModelFreeQuota();
			void loadModelUsageStats();
			void loadAgentCreditBalance();
			break;
		case 'draw': {
			void loadAgentCreditBalance();
			void loadModelSuccessRates();
			void loadModelUsageStats();
			// 配置未落库（防抖等待或保存在途）时跳过列表重载：水合会用会话值覆盖正在编辑的输入
			if (!drawConfigDirty.value && drawAutoSaveTimer == null && !drawSaving.value) {
				void loadDrawImageModels();
				void loadDrawArtistPresets();
			}
			break;
		}
		case 'style':
			void loadUsableStyles();
			break;
		case 'proactive':
			// 静默刷新不切换加载态，避免列表被 loading 反复替换
			void loadProactiveSchedules(mode === 'live');
			if (mode === 'enter') void loadSession();
			break;
		case 'memory':
			if (mode === 'enter' && byokEnabledInInstance.value && userModels.value.length === 0) {
				void loadUserModels();
			}
			void loadAgentCreditBalance();
			if (mode === 'enter' && session.value != null) {
				void refreshContextWindow();
			}
			break;
		case 'worldbook':
			if (mode === 'enter' && session.value != null) void loadWorldbookEntries();
			break;
		case 'rules':
			if (mode === 'enter' && session.value != null) void loadSessionRules();
			break;
		case 'stickers':
			// 进入面板时加载；驻留轮询只静默刷新列表（角色作者改动表情包后能自然同步），不动正在保存的开关
			if (session.value != null && !stickerSaving.value) void loadStickerList();
			break;
	}
}

/** 驻留面板的易变数据（成功率/免费额度/余额等）轮询周期 */
const PANEL_LIVE_REFRESH_INTERVAL_MS = 60_000;
let panelLiveRefreshTimer: number | null = null;

function startPanelLiveDataRefresh() {
	if (panelLiveRefreshTimer != null) return;
	panelLiveRefreshTimer = window.setInterval(() => {
		refreshPanelLiveData(tab.value, 'live');
	}, PANEL_LIVE_REFRESH_INTERVAL_MS);
}

function stopPanelLiveDataRefresh() {
	if (panelLiveRefreshTimer != null) {
		window.clearInterval(panelLiveRefreshTimer);
		panelLiveRefreshTimer = null;
	}
}

function onDocumentVisibilityForPanelRefresh() {
	if (window.document.visibilityState !== 'visible') return;
	checkModelAnnouncements();
	// 页面从后台切回可见时补清未读：消息在后台期间到达时 onNewAgentMessage 会跳过清未读（用户当时没看到），
	// 但消息已渲染进时间线，切回即视为看到，不补的话返回列表会出现未读点（审查/嵌入模式永不清未读）
	if (isPageActivated && !isComponentUnmounted && !isEmbeddedControl.value && !isReviewMode.value) {
		void markAgentSessionRead();
	}
	// 回到页面立即刷新当前面板的易变数据，不必等下一个轮询周期
	refreshPanelLiveData(tab.value, 'live');
	// 后台期间可能错过新消息（流被断开或其他客户端写入）：补拉并核对卡住的发送
	if (!isEmbeddedControl.value && !isReviewMode.value) resyncSessionAfterResume();
}

watch(
	[tab, memProvider, () => session.value?.dialogueStyleId],
	() => {
		if (tab.value !== 'memory' || session.value == null) return;
		if (memProvider.value === 'compression') {
			void loadAgentCreditBalance();
		}
		if (session.value.dialogueStyleId) {
			void loadCompressionOverview();
		}
	},
);

let compressionOverviewMessagesDebounce: number | null = null;
watch(
	[() => messages.value[0]?.id, () => messages.value.length],
	() => {
		if (tab.value !== 'memory' || !session.value?.dialogueStyleId) return;
		if (compressionOverviewMessagesDebounce != null) {
			window.clearTimeout(compressionOverviewMessagesDebounce);
		}
		compressionOverviewMessagesDebounce = window.setTimeout(() => {
			compressionOverviewMessagesDebounce = null;
			if (tab.value === 'memory' && session.value?.dialogueStyleId) {
				void loadCompressionOverview();
			}
		}, 900);
	},
);

watch(showLongMemoryTab, (v) => {
	if (!v && tab.value === 'memory') {
		tab.value = 'chat';
	}
});

/** Instance meta（含 agentModels）晚于会话加载时，或本地 id 已不在列表中时，与会话解析结果对齐。 */
watch(
	[agentModels, () => session.value?.agentModelId],
		() => {
			if (!session.value || settingsHydrating.value || savingSettings.value) return;
			const resolved = displayModelIdForSession(session.value.agentModelId);
			if (selectedModelId.value !== resolved) {
				selectedModelId.value = resolved;
			}
		},
);

watch(drawImageModelId, (next, prev) => {
	if (next === prev || settingsHydrating.value) return;
	// 会话水合也会改变模型 id；只有偏离已保存模型时才视为用户切换并应用默认参数。
	if (next !== (session.value?.agentImageModelId ?? '')) {
		applyAgentImageDefaultsForModel(drawSelectedImageModel.value);
	}
});

// 生图配置自动保存：模型、尺寸、参数、自动生图开关等任何变化都进入防抖队列。
// schedule 内用 drawConfigDirty 兜底，水合回填造成的输入变化不会误触发保存。
watch(
	[drawImageModelId, drawCurrentSettings],
	() => {
		if (!settingsHydrating.value) scheduleDrawSettingsSave();
	},
);

async function saveSegmentedOutputSetting(enabled: boolean) {
	if (!session.value || segmentedOutputSaving.value || moderationLocksSessionWrites.value) return;
	const previous = session.value.segmentedOutputEnabled === true;
	segmentedOutputSaving.value = true;
	try {
		await (misskeyApi as unknown as (
			endpoint: 'agents/sessions/update',
			data: { sessionId: string; segmentedOutputEnabled: boolean },
		) => Promise<unknown>)('agents/sessions/update', {
			sessionId,
			segmentedOutputEnabled: enabled,
		});
		session.value.segmentedOutputEnabled = enabled;
		os.toast('分段输出设置已保存');
	} catch (e) {
		segmentedOutputEnabled.value = previous;
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		segmentedOutputSaving.value = false;
	}
}

async function saveTimeAwarenessSetting(enabled: boolean) {
	if (!session.value || timeAwarenessSaving.value || moderationLocksSessionWrites.value) return;
	if (!enabled && (randomProactiveEnabled.value || scheduledProactiveEnabled.value)) {
		timeAwarenessEnabled.value = true;
		os.alert({ type: 'warning', text: proactiveTimeAwarenessRequired.value });
		return;
	}
	const previous = session.value.timeAwarenessEnabled !== false;
	timeAwarenessSaving.value = true;
	try {
		await (misskeyApi as unknown as (
			endpoint: 'agents/sessions/update',
			data: { sessionId: string; timeAwarenessEnabled: boolean },
		) => Promise<unknown>)('agents/sessions/update', {
			sessionId,
			timeAwarenessEnabled: enabled,
		});
		session.value.timeAwarenessEnabled = enabled;
		os.toast(timeAwarenessSaved.value);
	} catch (e) {
		timeAwarenessEnabled.value = previous;
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		timeAwarenessSaving.value = false;
	}
}

async function saveRandomProactiveSetting(enabled: boolean) {
	if (!session.value || proactiveSaving.value || moderationLocksSessionWrites.value || !timeAwarenessEnabled.value) return;
	const previous = session.value.randomProactiveEnabled === true;
	proactiveSaving.value = true;
	try {
		await (misskeyApi as unknown as (
			endpoint: 'agents/sessions/update',
			data: { sessionId: string; randomProactiveEnabled: boolean },
		) => Promise<unknown>)('agents/sessions/update', { sessionId, randomProactiveEnabled: enabled });
		session.value.randomProactiveEnabled = enabled;
	} catch (e) {
		randomProactiveEnabled.value = previous;
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		proactiveSaving.value = false;
	}
}

async function saveScheduledProactiveSetting(enabled: boolean) {
	if (!session.value || proactiveSaving.value || moderationLocksSessionWrites.value || !timeAwarenessEnabled.value) return;
	const previous = session.value.scheduledProactiveEnabled === true;
	proactiveSaving.value = true;
	try {
		await (misskeyApi as unknown as (
			endpoint: 'agents/sessions/update',
			data: { sessionId: string; scheduledProactiveEnabled: boolean },
		) => Promise<unknown>)('agents/sessions/update', { sessionId, scheduledProactiveEnabled: enabled });
		session.value.scheduledProactiveEnabled = enabled;
		if (enabled) await loadProactiveSchedules();
	} catch (e) {
		scheduledProactiveEnabled.value = previous;
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		proactiveSaving.value = false;
	}
}

async function saveProactiveParams() {
	if (!session.value || proactiveParamsSaving.value || moderationLocksSessionWrites.value) return;
	proactiveParamsSaving.value = true;
	try {
		const minSilence = Math.max(5, Math.min(1440, proactiveMinSilence.value ?? siteProactiveMinSilence.value));
		const maxWindow = Math.max(30, Math.min(10080, proactiveMaxWindow.value ?? siteProactiveMaxWindow.value));
		const daytimeWeight = Math.max(1, Math.min(10, proactiveDaytimeWeight.value ?? siteProactiveDaytimeWeight.value));
		const recencyBias = Math.max(1, Math.min(10, proactiveRecencyBias.value ?? siteProactiveRecencyBias.value));
		const chainLength = Math.max(1, Math.min(siteProactiveMaxChainLength.value, Math.trunc(Number(proactiveChainLength.value) || 1)));
		const payload: Record<string, unknown> = { sessionId };
		payload.randomProactiveMinSilenceMinutes = minSilence === siteProactiveMinSilence.value ? null : minSilence;
		payload.randomProactiveMaxWindowMinutes = maxWindow === siteProactiveMaxWindow.value ? null : maxWindow;
		payload.randomProactiveDaytimeWeight = daytimeWeight === siteProactiveDaytimeWeight.value ? null : daytimeWeight;
		payload.randomProactiveRecencyBias = recencyBias === siteProactiveRecencyBias.value ? null : recencyBias;
		payload.randomProactiveChainLength = chainLength;
		await (misskeyApi as unknown as (
			endpoint: 'agents/sessions/update',
			data: Record<string, unknown>,
		) => Promise<unknown>)('agents/sessions/update', payload);
		if (session.value) {
			session.value.randomProactiveMinSilenceMinutes = payload.randomProactiveMinSilenceMinutes as number | null;
			session.value.randomProactiveMaxWindowMinutes = payload.randomProactiveMaxWindowMinutes as number | null;
			session.value.randomProactiveDaytimeWeight = payload.randomProactiveDaytimeWeight as number | null;
			session.value.randomProactiveRecencyBias = payload.randomProactiveRecencyBias as number | null;
			session.value.randomProactiveChainLength = chainLength;
		}
		// 同步输入框为实际保存的 clamp 值，避免显示超限值与实际存储不一致
		proactiveMinSilence.value = minSilence;
		proactiveMaxWindow.value = maxWindow;
		proactiveDaytimeWeight.value = daytimeWeight;
		proactiveRecencyBias.value = recencyBias;
		proactiveChainLength.value = chainLength;
		proactiveSavedMinSilence.value = minSilence;
		proactiveSavedMaxWindow.value = maxWindow;
		proactiveSavedDaytimeWeight.value = daytimeWeight;
		proactiveSavedRecencyBias.value = recencyBias;
		proactiveSavedChainLength.value = chainLength;
		os.alert({ type: 'success', text: '主动消息参数已保存' });
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		proactiveParamsSaving.value = false;
	}
}

async function resetProactiveParams() {
	if (!session.value || proactiveParamsSaving.value || moderationLocksSessionWrites.value) return;
	proactiveParamsSaving.value = true;
	try {
		await (misskeyApi as unknown as (
			endpoint: 'agents/sessions/update',
			data: Record<string, unknown>,
		) => Promise<unknown>)('agents/sessions/update', {
			sessionId,
			randomProactiveMinSilenceMinutes: null,
			randomProactiveMaxWindowMinutes: null,
			randomProactiveDaytimeWeight: null,
			randomProactiveRecencyBias: null,
			randomProactiveChainLength: 1,
		});
		if (session.value) {
			session.value.randomProactiveMinSilenceMinutes = null;
			session.value.randomProactiveMaxWindowMinutes = null;
			session.value.randomProactiveDaytimeWeight = null;
			session.value.randomProactiveRecencyBias = null;
			session.value.randomProactiveChainLength = 1;
		}
		proactiveMinSilence.value = siteProactiveMinSilence.value;
		proactiveMaxWindow.value = siteProactiveMaxWindow.value;
		proactiveDaytimeWeight.value = siteProactiveDaytimeWeight.value;
		proactiveRecencyBias.value = siteProactiveRecencyBias.value;
		proactiveChainLength.value = 1;
		proactiveSavedMinSilence.value = siteProactiveMinSilence.value;
		proactiveSavedMaxWindow.value = siteProactiveMaxWindow.value;
		proactiveSavedDaytimeWeight.value = siteProactiveDaytimeWeight.value;
		proactiveSavedRecencyBias.value = siteProactiveRecencyBias.value;
		proactiveSavedChainLength.value = 1;
		os.alert({ type: 'success', text: '已恢复为站点默认参数' });
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		proactiveParamsSaving.value = false;
	}
}

async function loadProactiveSchedules(silent = false) {
	if (!session.value || (!silent && proactiveSchedulesLoading.value)) return;
	if (!silent) proactiveSchedulesLoading.value = true;
	try {
		proactiveSchedules.value = await (misskeyApi as unknown as (
			endpoint: 'agents/proactive-schedules/list',
			data: { sessionId: string },
		) => Promise<ProactiveSchedule[]>)((isReviewMode.value
			? 'admin/agents/governance/session-review/proactive-schedules'
			: 'agents/proactive-schedules/list') as 'agents/proactive-schedules/list', { sessionId });
	} catch (e) {
		// 静默轮询失败保留旧列表且不弹窗，避免后台刷新打扰
		if (!silent) {
			proactiveSchedules.value = [];
			os.alert({ type: 'error', text: formatApiError(e) });
		}
	} finally {
		if (!silent) proactiveSchedulesLoading.value = false;
	}
}

async function toggleProactiveSchedule(schedule: ProactiveSchedule) {
	if (proactiveScheduleMutating.value || moderationLocksSessionWrites.value) return;
	const status = schedule.status === 'active' ? 'paused' : 'active';
	proactiveScheduleMutating.value = schedule.id;
	try {
		const result = await (misskeyApi as unknown as (
			endpoint: 'agents/proactive-schedules/set-status',
			data: { sessionId: string; scheduleId: string; status: 'active' | 'paused' },
		) => Promise<{ ok: boolean; status: 'active' | 'paused' | 'completed' }>)('agents/proactive-schedules/set-status', { sessionId, scheduleId: schedule.id, status });
		await loadProactiveSchedules();
		if (result.status === 'completed') {
			os.toast(agentText('proactiveScheduleExpired', '一次性定时计划已过期，无法恢复。'));
		}
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		proactiveScheduleMutating.value = null;
	}
}

async function deleteProactiveSchedule(schedule: ProactiveSchedule) {
	if (proactiveScheduleMutating.value || moderationLocksSessionWrites.value) return;
	const { canceled } = await os.confirm({
		type: 'warning',
		title: i18n.ts.delete,
		text: schedule.description,
	});
	if (canceled) return;
	proactiveScheduleMutating.value = schedule.id;
	try {
		await (misskeyApi as unknown as (
			endpoint: 'agents/proactive-schedules/delete',
			data: { sessionId: string; scheduleId: string },
		) => Promise<unknown>)('agents/proactive-schedules/delete', { sessionId, scheduleId: schedule.id });
		await loadProactiveSchedules();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		proactiveScheduleMutating.value = null;
	}
}

async function renameSession() {
	if (!session.value || isReviewMode.value) return;
	const { canceled, result } = await os.inputText({
		title: i18n.ts._agents.renameSession,
		default: session.value.name,
		minLength: 1,
		maxLength: 256,
	});
	if (canceled || result == null) return;
	const name = result.trim();
	if (!name) return;
	try {
		await misskeyApi('agents/sessions/update', { sessionId, name });
		await loadSession();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

async function deleteAgentSession() {
	if (!session.value || isReviewMode.value) return;
	const { canceled } = await os.confirm({
		type: 'error',
		title: i18n.ts._agents.deleteSessionConfirmTitle,
		text: i18n.ts._agents.deleteSessionConfirmText,
		okText: i18n.ts._agents.deleteSessionConfirmOk,
	});
	if (canceled) return;
	try {
		await misskeyApi('agents/sessions/delete' as Parameters<typeof misskeyApi>[0], {
			sessionId,
		});
		os.toast(i18n.ts._agents.deleteSessionDone);
		if (isEmbeddedControl.value) {
			requestAgentControlClose('session-deleted');
		} else {
			await router.push('/chat');
		}
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	}
}

async function scrollToLatest() {
	await nextTick();
	const el = timelineEl.value;
	if (el == null) return;
	const scrollContainer = getScrollContainer(el);
	scrollContainer?.scrollTo({ top: 0, behavior: 'instant' });
}

async function loadSession() {
	beginSettingsHydration();
	try {
		session.value = (await callAgentApi('agents/sessions/show', { sessionId })) as typeof session.value;
		// 角色专属表情包（与 LLM 视图同源：社区会话走发布快照，测试会话跟随草稿）
		const stickersRow = session.value as typeof session.value & { characterStickers?: Array<{ key: string; file: DriveFile | null }> };
		characterStickers.value = Array.isArray(stickersRow.characterStickers)
			? stickersRow.characterStickers.filter((s): s is { key: string; file: DriveFile } => s != null && typeof s.key === 'string' && s.file != null)
			: [];
		if (session.value) {
			selectedModelId.value = displayModelIdForSession(session.value.agentModelId);
			syncVisionModelSelection();
			selectedStyleId.value = session.value.dialogueStyleId ?? '';
			{
				const p = session.value.agentLongMemoryProvider;
				if (p === 'compression') {
					memProvider.value = p;
				} else {
					memProvider.value = 'none';
				}
			}
			memCompressionModelId.value = displayCompressionModelIdForSession(session.value.agentCompressionModelId);
			segmentedOutputEnabled.value = session.value.segmentedOutputEnabled === true;
			timeAwarenessEnabled.value = session.value.timeAwarenessEnabled !== false;
			randomProactiveEnabled.value = session.value.randomProactiveEnabled === true;
			scheduledProactiveEnabled.value = session.value.scheduledProactiveEnabled === true;
			proactiveMinSilence.value = session.value.randomProactiveMinSilenceMinutes ?? siteProactiveMinSilence.value;
			proactiveMaxWindow.value = session.value.randomProactiveMaxWindowMinutes ?? siteProactiveMaxWindow.value;
			proactiveDaytimeWeight.value = session.value.randomProactiveDaytimeWeight ?? siteProactiveDaytimeWeight.value;
			proactiveRecencyBias.value = session.value.randomProactiveRecencyBias ?? siteProactiveRecencyBias.value;
			proactiveChainLength.value = Math.max(1, Math.min(siteProactiveMaxChainLength.value, session.value.randomProactiveChainLength ?? 1));
			proactiveSavedMinSilence.value = proactiveMinSilence.value;
			proactiveSavedMaxWindow.value = proactiveMaxWindow.value;
			proactiveSavedDaytimeWeight.value = proactiveDaytimeWeight.value;
			proactiveSavedRecencyBias.value = proactiveRecencyBias.value;
			proactiveSavedChainLength.value = proactiveChainLength.value;
			await hydrateAgentImageSettingsFromSession();
			await loadCharacter(session.value.characterId);
			if (tab.value === 'worldbook') {
				await loadWorldbookEntries();
			}
				if (tab.value === 'rules') {
					await loadSessionRules();
				}
				hydrateStickerSettings();
				if (tab.value === 'stickers') {
					await loadStickerList();
				}
		}
	} catch {
		session.value = null;
		character.value = null;
		assistantAvatarUrl.value = null;
		contextWindowTruncated.value = false;
		contextWindowBoundaryId.value = null;
	} finally {
		await endSettingsHydration();
	}
	if (tab.value === 'chat' && session.value != null && messages.value.length > 0) {
		void refreshContextWindow();
	}
}

function syncVisionModelSelection() {
	const savedId = session.value?.agentVisionModelId?.trim() || '';
	if (savedId !== '') {
		// 与对话模型同一口径：会话明确保存过的模型已下架/不存在时不得静默高亮其他模型，
		// 否则 UI 误显示另一个模型已启用而实际发送仍报错（见 sessionVisionModelUnavailable 警告）
		visionModelSelectionId.value = visionModels.value.some(model => model.id === savedId) ? savedId : '';
		return;
	}
	// 未选择（null）= 跟随列表第一个上架模型
	visionModelSelectionId.value = visionModels.value[0]?.id ?? '';
}

async function loadVisionModels() {
	try {
		const result = await misskeyApi('agents/vision-models/list' as Parameters<typeof misskeyApi>[0], {}) as { models: Array<{ id: string; name: string; description?: string | null; costPerCall: number }> };
		visionModels.value = result.models;
		syncVisionModelSelection();
	} catch {
		visionModels.value = [];
		visionModelSelectionId.value = '';
	}
}

async function selectVisionModel(value: unknown) {
	if (typeof value !== 'string') return;
	const modelId = value.trim();
	if (!session.value || !modelId || savingSettings.value || moderationLocksSessionWrites.value) return;
	const previousModelId = visionModelSelectionId.value;
	// 显式点选即固定写入 id；没有「默认识图模型」概念，未选择时跟随列表第一个上架模型
	const writeId: string | null = modelId;
	visionModelSelectionId.value = modelId;
	savingSettings.value = true;
	try {
		const updated = await misskeyApi('agents/sessions/update' as Parameters<typeof misskeyApi>[0], {
			sessionId,
			agentVisionModelId: writeId,
		} as any) as { agentVisionModelId?: string | null };
		if ((updated.agentVisionModelId ?? null) !== writeId) {
			throw new Error(i18n.ts._agents.visionModelSaveFailed);
		}
		if (session.value) {
			session.value.agentVisionModelId = writeId;
		}
	} catch (error) {
		visionModelSelectionId.value = previousModelId;
		await loadSession();
		await os.alert({ type: 'error', text: formatApiError(error) });
	} finally {
		savingSettings.value = false;
	}
}

function driveFilePreviewUrl(file: DriveFile | null | undefined): string | null {
	return file?.thumbnailUrl ?? file?.url ?? null;
}

async function loadCharacter(characterId: string) {
	const sessionCharacterName = session.value?.characterName ?? null;
	const sessionCharacterAvatar = session.value?.characterAvatar ?? null;
	const sessionRegexRules = Array.isArray(session.value?.characterRegexRules) ? session.value.characterRegexRules : [];
	try {
			const c = await callAgentApi('agents/characters/show', { characterId }) as {
			name: string;
			avatarFileId: string | null;
			avatar?: DriveFile | null;
			referenceImageFileId?: string | null;
			referenceImage?: DriveFile | null;
			referenceImageFileIds?: string[];
			referenceImages?: DriveFile[];
			regexRules?: AgentRegexRule[];
		};
		const avatar = c.avatar ?? sessionCharacterAvatar;
		character.value = {
			name: c.name || sessionCharacterName || '',
			avatarFileId: c.avatarFileId,
			avatar,
			referenceImageFileIds: Array.isArray(c.referenceImageFileIds)
				? c.referenceImageFileIds.filter((id): id is string => typeof id === 'string').slice(0, 5)
				: c.referenceImageFileId ? [c.referenceImageFileId] : [],
			referenceImages: Array.isArray(c.referenceImages)
				? c.referenceImages.filter((file): file is DriveFile => file != null).slice(0, 5)
				: c.referenceImage ? [c.referenceImage] : [],
			regexRules: Array.isArray(c.regexRules) ? c.regexRules : sessionRegexRules,
		};
		assistantAvatarUrl.value = driveFilePreviewUrl(avatar);
	} catch {
		if (sessionCharacterName || sessionCharacterAvatar || sessionRegexRules.length > 0) {
			character.value = {
				name: sessionCharacterName ?? '',
				avatarFileId: null,
				avatar: sessionCharacterAvatar,
				referenceImageFileIds: [],
				referenceImages: [],
				regexRules: sessionRegexRules,
			};
			assistantAvatarUrl.value = driveFilePreviewUrl(sessionCharacterAvatar);
		} else {
			character.value = null;
			assistantAvatarUrl.value = null;
		}
	}
}

async function loadWorldbookEntries() {
	worldbookListLoading.value = true;
	try {
		const rows = await callAgentApi(
			'agents/sessions/worldbook-list' as Parameters<typeof misskeyApi>[0],
			{ sessionId } as any,
		) as SessionWorldbookEntry[];
		worldbookEntries.value = Array.isArray(rows) ? rows : [];
	} catch {
		worldbookEntries.value = [];
	} finally {
		worldbookListLoading.value = false;
	}
}

async function loadSessionRules() {
	sessionRulesLoading.value = true;
	try {
		const rows = await callAgentApi(
			'agents/sessions/rule-list' as Parameters<typeof misskeyApi>[0],
			{ sessionId } as any,
		) as SessionRule[];
		sessionRules.value = Array.isArray(rows) ? rows : [];
		// Initialize ruleOverrides from session data.
		if (session.value?.ruleOverrides) {
			ruleOverrides.value = { ...session.value.ruleOverrides };
		}
	} catch {
		sessionRules.value = [];
	} finally {
		sessionRulesLoading.value = false;
	}
}

async function toggleRule(rule: SessionRule, enabled: boolean) {
	if (ruleSaving.value || isReviewMode.value) return;
	ruleSaving.value = true;
	try {
		ruleOverrides.value = { ...ruleOverrides.value, [rule.id]: enabled };
		await misskeyApi('agents/sessions/update', {
			sessionId,
			ruleOverrides: ruleOverrides.value,
		});
		rule.currentEnabled = enabled;
	} catch {
		// Revert on failure.
		delete ruleOverrides.value[rule.id];
		os.alert({ type: 'error', text: i18n.ts.somethingHappened });
	} finally {
		ruleSaving.value = false;
	}
}

/** 从会话数据同步表情包设置（总开关与禁用列表）；保存在途时不覆盖本地乐观值 */
function hydrateStickerSettings() {
	if (stickerSaving.value) return;
	stickerEnabled.value = session.value?.stickerEnabled !== false;
	stickerDisabled.value = Array.isArray(session.value?.stickerDisabled) ? [...session.value.stickerDisabled] : [];
}

let stickerListSeq = 0;

async function loadStickerList() {
	const seq = ++stickerListSeq;
	// 已有数据时静默刷新，不闪加载态；失败保留旧数据，从未成功才出错误态
	if (stickerList.value == null) stickerListLoading.value = true;
	try {
		const res = await callAgentApi(
			'agents/sessions/sticker-list' as Parameters<typeof misskeyApi>[0],
			{ sessionId } as any,
		) as unknown as SessionStickerList;
		if (seq !== stickerListSeq) return;
		stickerList.value = res;
	} catch {
		// 保留已有数据
	} finally {
		if (seq === stickerListSeq) stickerListLoading.value = false;
	}
}

/** 统一的表情包设置保存：乐观更新，失败回滚并提示；同一时间只允许一次保存在途 */
async function saveStickerSettings(patch: { stickerEnabled?: boolean; stickerDisabled?: string[] }) {
	if (stickerSaving.value || isReviewMode.value) return;
	const prevEnabled = stickerEnabled.value;
	const prevDisabled = stickerDisabled.value;
	const prevList = stickerList.value;
	if (patch.stickerEnabled !== undefined) stickerEnabled.value = patch.stickerEnabled;
	if (patch.stickerDisabled !== undefined) {
		stickerDisabled.value = patch.stickerDisabled;
		if (stickerList.value != null) {
			const off = new Set(patch.stickerDisabled);
			stickerList.value = {
				...stickerList.value,
				emojis: stickerList.value.emojis.map(e => ({ ...e, enabled: !off.has(`emoji:${e.name}`) })),
				characterStickers: stickerList.value.characterStickers.map(s => ({ ...s, enabled: !off.has(`character:${s.key}`) })),
			};
		}
	}
	stickerSaving.value = true;
	try {
		await (misskeyApi as unknown as (ep: string, data: Record<string, unknown>) => Promise<unknown>)('agents/sessions/update', { sessionId, ...patch });
		if (session.value != null) {
			if (patch.stickerEnabled !== undefined) session.value.stickerEnabled = patch.stickerEnabled;
			if (patch.stickerDisabled !== undefined) session.value.stickerDisabled = patch.stickerDisabled;
		}
	} catch {
		stickerEnabled.value = prevEnabled;
		stickerDisabled.value = prevDisabled;
		stickerList.value = prevList;
		os.alert({ type: 'error', text: i18n.ts.somethingHappened });
	} finally {
		stickerSaving.value = false;
	}
}

function toggleStickerEnabled(enabled: boolean) {
	void saveStickerSettings({ stickerEnabled: enabled });
}

function setStickerItems(ids: string[], enabled: boolean) {
	const off = new Set(stickerDisabled.value);
	for (const id of ids) {
		if (enabled) off.delete(id);
		else off.add(id);
	}
	void saveStickerSettings({ stickerDisabled: [...off] });
}

function toggleStickerItem(id: string, enabled: boolean) {
	setStickerItems([id], enabled);
}

let usableStylesSeq = 0;

async function loadUsableStyles() {
	const seq = ++usableStylesSeq;
	usableStylesLoading.value = true;
	try {
		const rows = await callAgentApi('agents/styles/list-usable', {});
		if (seq !== usableStylesSeq) return;
		usableStyles.value = rows;
		usableStylesLoaded.value = true;
	} catch {
		if (seq !== usableStylesSeq) return;
		if (!usableStylesLoaded.value) usableStyles.value = [];
	} finally {
		if (seq === usableStylesSeq) usableStylesLoading.value = false;
	}
}

let modelUsageStatsSeq = 0;

async function loadModelUsageStats() {
	const seq = ++modelUsageStatsSeq;
	const stats = await fetchAgentModelUsageStats({
		window: modelUsageWindow.value,
		includeMine: !isReviewMode.value,
	});
	if (seq !== modelUsageStatsSeq) return;
	modelSiteUsage.value = stats.siteUsage;
	modelMyUsage.value = stats.myUsage;
}

async function loadModelSuccessRates() {
	try {
		const res = await misskeyApi(
			'agents/models/success-rates' as Parameters<typeof misskeyApi>[0],
			{ windowMs: 60 * 60 * 1000 } as any,
		) as {
			windowMs: number;
			rates: { modelId: string; total: number; success: number; failed: number; aborted: number }[];
		};
		const rates: Record<string, { success: number; total: number }> = {};
		for (const r of res.rates) {
			rates[r.modelId] = { success: r.success, total: r.total };
		}
		modelSuccessRates.value = rates;
	} catch {
		modelSuccessRates.value = {};
	}
}

async function loadModelFreeQuota() {
	// 审查模式不拉管理员自己的免费额度（免费额度按调用者结算，展示会误导）
	if (isReviewMode.value) {
		modelFreeQuota.value = {};
		return;
	}
	try {
		const res = await misskeyApi(
			'agents/models/free-quota' as Parameters<typeof misskeyApi>[0],
			{} as any,
		) as { modelId: string; freeQuotaUsed: number; freeQuotaTotal: number }[];
		const quotas: Record<string, { used: number; total: number }> = {};
		for (const q of res) {
			quotas[q.modelId] = { used: q.freeQuotaUsed, total: q.freeQuotaTotal };
		}
		modelFreeQuota.value = quotas;
	} catch {
		modelFreeQuota.value = {};
	}
}

function onModelSelect() {
	if (settingsHydrating.value || !session.value || savingSettings.value || moderationLocksSessionWrites.value) return;
	void applyModel();
}

function onStyleSelect() {
	if (settingsHydrating.value || !session.value || savingSettings.value || moderationLocksSessionWrites.value) return;
	void applyStyle();
}

function chooseStyle(styleId: string) {
	selectedStyleId.value = styleId;
	void onStyleSelect();
}

/** 跳转到智能体广场的「对话风格」子标签（风格广场） */
function openAgentControlRelatedPage(path: string): void {
	if (isEmbeddedControl.value) {
		requestAgentControlOpenUrl(path);
	} else {
		void router.push(path as any);
	}
}

function goStylePlaza() {
	if (isEmbeddedControl.value) {
		requestAgentControlOpenUrl('/agents?view=square&sub=stylesPlaza');
	} else {
		router.push('/agents', { query: { view: 'square', sub: 'stylesPlaza' } });
	}
}

function chooseModel(modelId: string) {
	selectedModelId.value = modelId;
	void onModelSelect();
}

function chooseDrawImageModel(modelId: string) {
	drawImageModelId.value = modelId;
}

async function applyModel() {
	if (!session.value || savingSettings.value || moderationLocksSessionWrites.value) return;
	savingSettings.value = true;
	try {
		const defId = resolvedInstanceDefaultModelId.value;
		const picked = selectedModelId.value;
		const agentModelId = picked === '' || picked === defId ? null : picked;
		await misskeyApi('agents/sessions/update', { sessionId, agentModelId });
		await loadSession();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
		await loadSession();
	} finally {
		savingSettings.value = false;
	}
}

async function applyStyle() {
	if (!session.value || savingSettings.value || moderationLocksSessionWrites.value) return;
	const sid = selectedStyleId.value.trim();
	if (!sid) return;
	savingSettings.value = true;
	try {
		await misskeyApi('agents/sessions/update', { sessionId, dialogueStyleId: sid });
		await loadSession();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
		await loadSession();
	} finally {
		savingSettings.value = false;
	}
}

function normalizeAgentMessage(message: Omit<AgentMsg, 'imageRecognitionStatus'> & { imageRecognitionStatus?: string | null }): AgentMsg {
	const imageRecognitionStatus = message.imageRecognitionStatus;
	return {
		...message,
		imageRecognitionStatus: imageRecognitionStatus === 'succeeded' || imageRecognitionStatus === 'failed' ? imageRecognitionStatus : null,
	};
}

function normalizeAgentMessages(messages: (Omit<AgentMsg, 'imageRecognitionStatus'> & { imageRecognitionStatus?: string | null })[]): AgentMsg[] {
	return messages.map(normalizeAgentMessage);
}

async function loadInitialTimeline(): Promise<AgentMsg[]> {
	const list = normalizeAgentMessages(await callAgentApi('agents/messages/timeline', {
		sessionId,
		limit: PAGE_LIMIT,
	}));
	messages.value = list;
	canFetchMore.value = list.length === PAGE_LIMIT;
	canFetchNewer.value = false;
	await scrollToLatest();
	void refreshContextWindow();
	return list;
}

/**
 * 消息被删除/回滚/修改/导入后的同步：按当前已加载条数重取最新一段并原地替换，不滚动。
 * 本页自己的编辑/删除也会收到该事件，原地替换保证不打断阅读位置。
 */
async function reloadLoadedTimelineInPlace(): Promise<void> {
	if (canFetchNewer.value) return;
	const limit = Math.max(PAGE_LIMIT, Math.min(100, messages.value.length));
	const list = normalizeAgentMessages(await callAgentApi('agents/messages/timeline', { sessionId, limit }));
	messages.value = list;
	canFetchMore.value = list.length === limit;
	void refreshContextWindow();
}

async function loadContextAround(targetId: string, limit = PAGE_LIMIT) {
	chatInitializing.value = true;
	messages.value = [];
	canFetchMore.value = false;
	canFetchNewer.value = false;
	try {
		const target = await callAgentApi('agents/messages/show', {
			sessionId,
			messageId: targetId,
		}) as AgentMsg;
		const [older, newer] = await Promise.all([
			callAgentApi('agents/messages/timeline', { sessionId, limit, untilId: targetId }),
			callAgentApi('agents/messages/timeline', { sessionId, limit, sinceId: targetId }),
		]) as [AgentMsg[], AgentMsg[]];
		const newerDesc = [...newer].reverse();
		messages.value = [...newerDesc, target, ...older];
		canFetchMore.value = older.length === limit;
		canFetchNewer.value = newer.length === limit;
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
		await loadInitialTimeline();
	} finally {
		chatInitializing.value = false;
	}
	void refreshContextWindow();
}

async function fetchOlderMessages() {
	if (moreFetching.value || messages.value.length === 0) return;
	const tailId = messages.value.findLast(message => !message.id.startsWith(OPTIMISTIC_MESSAGE_ID_PREFIX))?.id;
	if (tailId == null) return;
	moreFetching.value = true;
	try {
		const list = await callAgentApi('agents/messages/timeline', {
			sessionId,
			limit: PAGE_LIMIT,
			untilId: tailId,
		}) as AgentMsg[];
		messages.value.push(...list);
		canFetchMore.value = list.length === PAGE_LIMIT;
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		moreFetching.value = false;
	}
	void refreshContextWindow();
}

async function fetchNewerMessages(opts: { silent?: boolean } = {}) {
	if (fetchingNewer.value || messages.value.length === 0) return;
	const headId = messages.value.find(message => !message.id.startsWith(OPTIMISTIC_MESSAGE_ID_PREFIX))?.id;
	if (headId == null) return;
	fetchingNewer.value = true;
	try {
		const list = await callAgentApi('agents/messages/timeline', {
			sessionId,
			limit: PAGE_LIMIT,
			sinceId: headId,
		}) as AgentMsg[];
		if (list.length > 0) {
			const reversed = [...list].reverse();
			messages.value.unshift(...reversed);
		}
		canFetchNewer.value = list.length === PAGE_LIMIT;
	} catch (e) {
		// 后台同步（重连/回到前台/跨端事件）失败不打扰用户，下次同步会补齐
		if (!opts.silent) os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		fetchingNewer.value = false;
	}
	void refreshContextWindow();
}

let proactiveNotificationConnection: { dispose: () => void } | null = null;
/** 根流引用：仅用于卸载时解绑 agentModelsChanged 广播监听（根流本身是全局单例，不 dispose） */
let agentModelsNotificationStream: Misskey.IStream | null = null;
let proactiveMessageSyncing = false;

// 清除本会话的智能体消息未读标记（与私信 chat/read 对齐），后端会广播 agentRead 更新全局徽标
async function markAgentSessionRead(): Promise<void> {
	// 审查模式绝不清属主的未读标记
	if (isReviewMode.value) return;
	try {
		await misskeyApi('agents/sessions/read' as Parameters<typeof misskeyApi>[0], { sessionId } as any);
	} catch { /* ignore */ }
}

/**
 * 进入会话时（清未读之前）抓取的未读快照：count 条数、firstUnreadId 首条未读消息 id。
 * 用于「查看 X 条未读消息」跳转按钮与「以下为新消息」分割线。
 * 条数/首条 id 未知（存量未读数据无计数）时不置位，退化为不展示。审查/嵌入模式不启用。
 */
const agentUnreadSnapshot = ref<{ count: number; firstUnreadId: string } | null>(null);
const showAgentUnreadJump = ref(false);
let agentUnreadScrollListenerEl: HTMLElement | null = null;

async function captureAgentUnreadSnapshot(): Promise<void> {
	agentUnreadSnapshot.value = null;
	showAgentUnreadJump.value = false;
	unbindAgentUnreadScrollListener();
	if (isReviewMode.value || isEmbeddedControl.value) return;
	try {
		const res = await (misskeyApi as unknown as (endpoint: string, data: Record<string, string>) => Promise<{ count: number | null; firstUnreadId: string | null }>)(
			'agents/sessions/unread-info',
			{ sessionId },
		);
		if (res.count != null && res.count > 0 && res.firstUnreadId != null) {
			agentUnreadSnapshot.value = { count: res.count, firstUnreadId: res.firstUnreadId };
		}
	} catch {
		// 未读信息获取失败不影响会话加载
	}
}

/** 消息元素当前是否显示在滚动视口内（fully=true 要求完整可见） */
function isAgentMessageVisibleInTimeline(messageId: string, fully = false): boolean {
	const root = timelineEl.value;
	if (root == null) return false;
	const el = root.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`) as HTMLElement | null;
	if (el == null) return false;
	const container = getScrollContainer(root);
	const elRect = el.getBoundingClientRect();
	const containerRect = container != null ? container.getBoundingClientRect() : new DOMRect(0, 0, window.innerWidth, window.innerHeight);
	return fully
		? elRect.top >= containerRect.top && elRect.bottom <= containerRect.bottom
		: elRect.bottom > containerRect.top && elRect.top < containerRect.bottom;
}

function onAgentUnreadScroll() {
	if (!showAgentUnreadJump.value || agentUnreadSnapshot.value == null) return;
	// 用户手动滚动看到首条未读后收起按钮
	if (isAgentMessageVisibleInTimeline(agentUnreadSnapshot.value.firstUnreadId)) {
		showAgentUnreadJump.value = false;
		unbindAgentUnreadScrollListener();
	}
}

function bindAgentUnreadScrollListener() {
	unbindAgentUnreadScrollListener();
	const root = timelineEl.value;
	if (root == null) return;
	const container = getScrollContainer(root);
	if (container == null) return;
	agentUnreadScrollListenerEl = container;
	container.addEventListener('scroll', onAgentUnreadScroll, { passive: true });
}

function unbindAgentUnreadScrollListener() {
	agentUnreadScrollListenerEl?.removeEventListener('scroll', onAgentUnreadScroll);
	agentUnreadScrollListenerEl = null;
}

/**
 * 未读消息在当前屏幕显示不完（首条未读不在视口内）时展示跳转按钮。
 * 进入页面时停在底部（最新消息），首条未读不可见即说明未读占满/超出首屏。
 */
async function evaluateAgentUnreadJump(): Promise<void> {
	if (agentUnreadSnapshot.value == null) return;
	await nextTick();
	await new Promise(r => window.setTimeout(r, 300));
	const snapshot = agentUnreadSnapshot.value;
	if (snapshot == null || messages.value.length === 0) return;
	showAgentUnreadJump.value = !isAgentMessageVisibleInTimeline(snapshot.firstUnreadId, true);
	if (showAgentUnreadJump.value) bindAgentUnreadScrollListener();
}

async function onAgentUnreadJumpClick() {
	const snapshot = agentUnreadSnapshot.value;
	if (snapshot == null) return;
	showAgentUnreadJump.value = false;
	unbindAgentUnreadScrollListener();
	// 首条未读不在已加载列表时逐页向上加载；仍找不到则由 scrollToMessage 退化到上下文定位
	const isLoaded = () => messages.value.some(m => m.id === snapshot.firstUnreadId);
	let guard = 0;
	while (!isLoaded() && canFetchMore.value && guard < 20) {
		await fetchOlderMessages();
		guard++;
		const tail = messages.value[messages.value.length - 1];
		// 时序 id：加载范围已越过目标仍不存在，说明目标消息已被删除，放弃定位
		if (!isLoaded() && (tail == null || tail.id < snapshot.firstUnreadId)) return;
	}
	await scrollToMessage(snapshot.firstUnreadId);
}

/** 审查模式的新消息轮询周期：管理员的流通道收不到属主的 newAgentMessage 事件 */
const REVIEW_POLL_INTERVAL_MS = 30_000;
let reviewPollTimer: number | null = null;

function startReviewPoll() {
	if (!isReviewMode.value || reviewPollTimer != null) return;
	reviewPollTimer = window.setInterval(() => {
		// 仅在停留在聊天 tab 且页面可见时轻量拉取新消息；不打断阅读位置（不自动滚动）
		if (window.document.hidden || !isPageActivated || isComponentUnmounted) return;
		if (tab.value !== 'chat' || messages.value.length === 0) return;
		void fetchNewerMessages();
	}, REVIEW_POLL_INTERVAL_MS);
}

function stopReviewPoll() {
	if (reviewPollTimer != null) {
		window.clearInterval(reviewPollTimer);
		reviewPollTimer = null;
	}
}

let pendingAgentMessageNotification: unknown = null;

function flushPendingAgentMessageNotification(): void {
	if (sending.value || proactiveMessageSyncing || isComponentUnmounted || pendingAgentMessageNotification == null) return;
	const payload = pendingAgentMessageNotification;
	pendingAgentMessageNotification = null;
	void onNewAgentMessage(payload);
}

watch(sending, value => {
	if (!value) {
		flushPendingAgentMessageNotification();
		flushPendingTimelineReload();
	}
});

async function onNewAgentMessage(payload: unknown): Promise<void> {
	const data = payload as { sessionId?: unknown; messageId?: unknown };
	if (data.sessionId !== sessionId) return;

	// Coalesce notifications until the send response and segmented playback settle.
	if (sending.value || proactiveMessageSyncing) {
		pendingAgentMessageNotification = payload;
		return;
	}

	// 页面可见且正在查看本会话（KeepAlive 缓存页未激活时用户不在本页，不得误清未读）：立即清未读，避免徒增徽标
	if (!window.document.hidden && isPageActivated && !isComponentUnmounted) {
		void markAgentSessionRead();
	}

	proactiveMessageSyncing = true;
	try {
		const existingIds = new Set(messages.value.map(message => message.id));
		if (messages.value.length === 0) {
			await loadInitialTimeline();
		} else {
			await fetchNewerMessages({ silent: true });
		}
		const incoming = typeof data.messageId === 'string'
			? messages.value.find(message => message.id === data.messageId)
			: null;
		if (incoming && !existingIds.has(incoming.id)) {
			liveArrivedMessageIds.add(incoming.id);
		}
		if (incoming && !existingIds.has(incoming.id) && tab.value === 'chat') {
			await scrollToLatest();
			void playSegmentedReply(incoming);
		}
	} finally {
		proactiveMessageSyncing = false;
		flushPendingAgentMessageNotification();
		flushPendingTimelineReload();
	}
}

/**
 * 同账号其他客户端（第三方客户端、另一台设备）写入/修改本会话消息时的即时同步。
 * 本页自己发出的 send 由 onFormSubmit 处理，忽略其回声。
 */
let pendingTimelineReload = false;

function onAgentSessionMessagesChanged(payload: { sessionId: string; reason: 'created' | 'changed'; messageId: string | null; clientRequestId: string | null }): void {
	if (payload.sessionId !== sessionId) return;
	if (payload.clientRequestId != null && localClientRequestIds.has(payload.clientRequestId)) return;
	if (payload.reason === 'created') {
		// 与 newAgentMessage 同一套增量同步：拉新消息、逐段播放、可见时清未读（随后的延迟通知因此不再触发）
		void onNewAgentMessage({ sessionId: payload.sessionId, messageId: payload.messageId });
		return;
	}
	pendingTimelineReload = true;
	flushPendingTimelineReload();
}

/** 删除/回滚/修改/导入无法增量合并：整段重载最新时间线；发送或同步进行中时延后到其结束 */
function flushPendingTimelineReload(): void {
	if (!pendingTimelineReload || sending.value || proactiveMessageSyncing || isComponentUnmounted) return;
	pendingTimelineReload = false;
	proactiveMessageSyncing = true;
	void reloadLoadedTimelineInPlace().catch(() => {}).finally(() => {
		proactiveMessageSyncing = false;
		flushPendingAgentMessageNotification();
		flushPendingTimelineReload();
	});
}

/**
 * 回到前台 / 流重连：后台期间 WebSocket 常被系统断开，错过的事件不会补发，主动补拉。
 * 发送仍未返回时同时核对其服务端结果（见 checkStalledSendOnResume）。
 */
function resyncSessionAfterResume(): void {
	// loading：首次连接的 _connected_ 与首屏加载同时发生，不重复拉取
	if (loading.value || isComponentUnmounted || !isPageActivated || window.document.hidden || isSessionBannedPage.value) return;
	if (sending.value) {
		void checkStalledSendOnResume();
		return;
	}
	// 用户正在浏览历史定位窗口（上方还有更新消息未加载）时不打断阅读位置
	if (canFetchNewer.value) return;
	void onNewAgentMessage({ sessionId, messageId: null });
}

function onStreamReconnected(): void {
	resyncSessionAfterResume();
}

function onAgentMessageDeleted(messageId: string) {
	const idx = messages.value.findIndex(m => m.id === messageId);
	if (idx !== -1) messages.value.splice(idx, 1);
	if (highlightedMessageId.value === messageId) highlightedMessageId.value = null;
	if (editingMessage.value?.id === messageId) cancelEditingMessage();
	void refreshContextWindow();
}

async function scrollToMessage(targetMessageId: string) {
	if (highlightTimeoutId != null) {
		window.clearTimeout(highlightTimeoutId);
		highlightTimeoutId = null;
	}
	highlightedMessageId.value = null;

	const performScrollAndHighlight = (targetEl: HTMLElement) => {
		targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
		highlightTimeoutId = window.setTimeout(() => {
			highlightedMessageId.value = targetMessageId;
			highlightTimeoutId = window.setTimeout(() => {
				highlightedMessageId.value = null;
				highlightTimeoutId = null;
			}, 1000);
		}, 500);
	};

	const queryTargetEl = (): HTMLElement | null => {
		const sel = `[data-message-id="${CSS.escape(targetMessageId)}"]`;
		const root = timelineEl.value;
		if (root) {
			const inTimeline = root.querySelector(sel) as HTMLElement | null;
			if (inTimeline) return inTimeline;
		}
		return window.document.querySelector(sel) as HTMLElement | null;
	};

	const tryScrollToTarget = async (maxRetries: number, intervalMs: number): Promise<boolean> => {
		for (let i = 0; i < maxRetries; i++) {
			const el = queryTargetEl();
			if (el) {
				performScrollAndHighlight(el);
				return true;
			}
			if (i < maxRetries - 1) {
				await new Promise(r => window.setTimeout(r, intervalMs));
			}
		}
		return false;
	};

	if (await tryScrollToTarget(4, 100)) return;

	if (messages.value.some(m => m.id === targetMessageId)) {
		await nextTick();
		await nextTick();
		if (await tryScrollToTarget(12, 80)) return;
	}

	await loadContextAround(targetMessageId);
	await nextTick();
	await nextTick();
	await new Promise(r => window.setTimeout(r, 300));
	if (await tryScrollToTarget(20, 100)) return;
	await new Promise(r => window.setTimeout(r, 200));
	await tryScrollToTarget(15, 100);
}

async function handleScrollToMessageFromSearch(messageId: string) {
	tab.value = 'chat';
	await nextTick();
	await nextTick();
	await new Promise(r => window.setTimeout(r, 50));
	await scrollToMessage(messageId);
}

function clearContextDividerHighlight() {
	if (contextDividerHighlightTimer != null) {
		window.clearTimeout(contextDividerHighlightTimer);
		contextDividerHighlightTimer = null;
	}
	highlightedContextDivider.value = false;
}

/** 记忆页等：切换到对话并滚动到「上下文边界」分割线（与搜索定位消息类似）。 */
async function scrollToContextWindowDivider() {
	const boundary = contextWindowBoundaryId.value;
	if (!contextWindowTruncated.value || boundary == null || boundary === '') return;
	if (isEmbeddedControl.value) {
		requestAgentControlNavigation('context-divider', boundary);
		return;
	}

	clearContextDividerHighlight();

	const queryDividerEl = (): HTMLElement | null => {
		const root = timelineEl.value;
		if (root == null) return null;
		return root.querySelector(`[data-agent-context-window-divider="${CSS.escape(boundary)}"]`) as HTMLElement | null;
	};

	const performScroll = (targetEl: HTMLElement) => {
		targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
		clearContextDividerHighlight();
		contextDividerHighlightTimer = window.setTimeout(() => {
			highlightedContextDivider.value = true;
			contextDividerHighlightTimer = window.setTimeout(() => {
				highlightedContextDivider.value = false;
				contextDividerHighlightTimer = null;
			}, 1200);
		}, 500);
	};

	const tryScrollOnce = (): boolean => {
		const el = queryDividerEl();
		if (el) {
			performScroll(el);
			return true;
		}
		return false;
	};

	tab.value = 'chat';
	await nextTick();
	await nextTick();
	await new Promise(r => window.setTimeout(r, 50));

	if (tryScrollOnce()) return;

	if (messages.value.some(m => m.id === boundary)) {
		await nextTick();
		await nextTick();
		await new Promise(r => window.setTimeout(r, 100));
		if (tryScrollOnce()) return;
	}

	await loadContextAround(boundary);
	await refreshContextWindow();
	await nextTick();
	await nextTick();
	await new Promise(r => window.setTimeout(r, 300));
	if (tryScrollOnce()) return;
	await new Promise(r => window.setTimeout(r, 200));
	if (tryScrollOnce()) return;

	os.alert({ type: 'error', text: i18n.ts._agents.sessionMemoryLocateContextDividerFailed });
}

function normalizeAgentImageSettingsForCompare(raw: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	if (typeof raw.size === 'string') out.size = raw.size;
	if (typeof raw.artistPresetId === 'string' && raw.artistPresetId !== '') out.artistPresetId = raw.artistPresetId;
	for (const key of ['steps', 'scale', 'cfgRescale'] as const) {
		const n = Number(raw[key]);
		if (Number.isFinite(n)) out[key] = n;
	}
	for (const key of ['sampler', 'noiseSchedule'] as const) {
		if (typeof raw[key] === 'string' && raw[key] !== '') out[key] = raw[key];
	}
	if (typeof raw.autoDraw === 'boolean') out.autoDraw = raw.autoDraw;
	const autoDrawCount = Number(raw.autoDrawCount);
	if (Number.isFinite(autoDrawCount)) out.autoDrawCount = autoDrawCount;
	return out;
}

function applyAgentImageSettings(settings: Record<string, unknown>) {
	drawSize.value = settings.size === 'landscape' || settings.size === 'square' || settings.size === 'portrait' ? settings.size : 'portrait';
	drawArtistPresetId.value = typeof settings.artistPresetId === 'string' ? settings.artistPresetId : drawSelectedImageModel.value?.defaultArtistPresetId ?? drawArtistPresets.value[0]?.id ?? null;
	drawSteps.value = String(Number.isFinite(Number(settings.steps)) ? Number(settings.steps) : 28);
	drawScale.value = String(Number.isFinite(Number(settings.scale)) ? Number(settings.scale) : 5);
	drawCfgRescale.value = String(Number.isFinite(Number(settings.cfgRescale)) ? Number(settings.cfgRescale) : 0);
	drawSampler.value = typeof settings.sampler === 'string' && settings.sampler !== '' ? settings.sampler : 'k_euler_ancestral';
	drawNoiseSchedule.value = typeof settings.noiseSchedule === 'string' && settings.noiseSchedule !== '' ? settings.noiseSchedule : 'karras';
}

function applyAgentImageDefaultsForModel(model: AgentImageModel | null) {
	if (!model) {
		applyAgentImageSettings({});
		return;
	}
	applyAgentImageSettings({
		...(model.defaultParams ?? {}),
		artistPresetId: model.defaultArtistPresetId ?? drawArtistPresets.value[0]?.id ?? null,
	});
}

async function hydrateAgentImageSettingsFromSession() {
	if (!session.value) return;
	beginSettingsHydration();
	try {
		drawImageModelId.value = session.value.agentImageModelId ?? '';
		const model = drawImageModels.value.find(m => m.id === drawImageModelId.value) ?? null;
		if (model) {
			applyAgentImageSettings({
				...(model.defaultParams ?? {}),
				artistPresetId: model.defaultArtistPresetId ?? drawArtistPresets.value[0]?.id ?? null,
				...(session.value.agentImageSettings ?? {}),
			});
		} else {
			applyAgentImageSettings(session.value.agentImageSettings ?? {});
		}
		// 自动生图开关/张数为会话级配置（不随模型切换重置），仅从会话水合；show 已合并管理后台默认值
		const autoDrawSettings = session.value.agentImageSettings ?? {};
		drawAutoDraw.value = autoDrawSettings.autoDraw !== false;
		const autoDrawCount = Number(autoDrawSettings.autoDrawCount);
		drawAutoDrawCount.value = Number.isFinite(autoDrawCount) ? String(autoDrawCount) : '';
	} finally {
		await endSettingsHydration();
	}
}

function resetAgentImageDefaults() {
	applyAgentImageDefaultsForModel(drawSelectedImageModel.value);
}

/** 生图配置自动保存：输入停止 800ms 后触发，连点/连输只发一次请求 */
const DRAW_AUTO_SAVE_DEBOUNCE_MS = 800;
const drawAutoSaveState = ref<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
let drawAutoSaveTimer: number | null = null;
/** 模型配置广播到达时生图配置尚未落库：延后到保存完成再重载列表 */
let drawModelsStale = false;

/** 管理员变更模型配置（下架/调价/改默认等）的广播：不刷新页面即时更新模型数据 */
function onAgentModelsChanged(payload: { kind: 'chat' | 'image' }) {
	if (isComponentUnmounted || isSessionBannedPage.value) return;
	if (payload.kind === 'chat') {
		if (tab.value === 'model') {
			void loadModelFreeQuota();
			void loadModelUsageStats();
		}
		return;
	}
	if (payload.kind !== 'image') return;
	if (tab.value !== 'draw' && !drawModelsLoaded.value) return;
	if (drawConfigDirty.value || drawAutoSaveTimer != null || drawSaving.value) {
		// 绘图配置未落库时延后重载，避免水合用会话值覆盖正在编辑的输入
		drawModelsStale = true;
	} else {
		void loadDrawImageModels();
		void loadDrawArtistPresets();
	}
}

const drawSaveStateLabel = computed(() => {
	switch (drawAutoSaveState.value) {
		case 'pending': return '待自动保存';
		case 'saving': return '正在保存…';
		case 'saved': return '已自动保存';
		case 'error': return '自动保存失败';
		default: return '更改后自动保存';
	}
});

function clearDrawAutoSaveTimer() {
	if (drawAutoSaveTimer != null) {
		window.clearTimeout(drawAutoSaveTimer);
		drawAutoSaveTimer = null;
	}
}

function scheduleDrawSettingsSave() {
	if (isComponentUnmounted || moderationLocksSessionWrites.value) return;
	if (!drawConfigDirty.value) {
		clearDrawAutoSaveTimer();
		return;
	}
	if (settingsHydrating.value) return;
	drawAutoSaveState.value = 'pending';
	clearDrawAutoSaveTimer();
	drawAutoSaveTimer = window.setTimeout(() => {
		drawAutoSaveTimer = null;
		void flushDrawSettingsSave();
	}, DRAW_AUTO_SAVE_DEBOUNCE_MS);
}

let drawSaveInFlight: Promise<boolean> | null = null;

/** 立即保存未落库的生图配置（测试生图、离开页面前调用）；干净时直接视为成功 */
async function flushDrawSettingsSave(): Promise<boolean> {
	clearDrawAutoSaveTimer();
	while (drawSaveInFlight) {
		// 上一笔保存在途：等待落库完成（若期间又有新修改则继续串行保存），避免测试生图被静默丢弃
		const prevOk = await drawSaveInFlight;
		if (!prevOk) return false;
	}
	if (!session.value || settingsHydrating.value || moderationLocksSessionWrites.value) return false;
	if (!drawConfigDirty.value) return true;
	let run!: Promise<boolean>;
	run = (async (): Promise<boolean> => {
		drawSaving.value = true;
		drawAutoSaveState.value = 'saving';
		try {
			const res = await misskeyApi(
				'agents/sessions/update' as Parameters<typeof misskeyApi>[0],
				{
					sessionId,
					agentImageModelId: drawImageModelId.value === '' ? null : drawImageModelId.value,
					agentImageSettings: drawCurrentSettings.value,
				} as any,
			) as { agentImageModelId?: string | null; agentImageSettings?: Record<string, unknown> };
			if (session.value) {
				session.value.agentImageModelId = res.agentImageModelId ?? null;
				session.value.agentImageSettings = res.agentImageSettings ?? {};
				// 后端会 clamp（如每轮张数上限），回填输入避免「输入 20 → 存 12」的脏状态循环重存
				await hydrateAgentImageSettingsFromSession();
			}
			drawAutoSaveState.value = 'saved';
			if (drawModelsStale) {
				drawModelsStale = false;
				void loadDrawImageModels();
				void loadDrawArtistPresets();
			}
			return true;
		} catch (e) {
			drawAutoSaveState.value = 'error';
			os.alert({ type: 'error', text: formatApiError(e) });
			return false;
		} finally {
			drawSaving.value = false;
			if (drawSaveInFlight === run) {
				drawSaveInFlight = null;
			}
		}
	})();
	drawSaveInFlight = run;
	return run;
}

async function loadDrawImageModels() {
	try {
		const rows = await misskeyApi(
			'agents/images/models/list' as Parameters<typeof misskeyApi>[0],
			{} as any,
		) as AgentImageModel[];
		drawImageModels.value = Array.isArray(rows) ? rows : [];
		drawModelsLoaded.value = true;
		await hydrateAgentImageSettingsFromSession();
		// 已选模型被管理员下架：自动切回「无」，watcher 会触发自动保存；不处理会留下
		// 悬空 id —— 前端无高亮卡片、后端保存与生成都会拒绝该模型
		const savedId = session.value?.agentImageModelId ?? '';
		if (savedId !== '' && !drawImageModels.value.some(m => m.id === savedId)) {
			drawImageModelId.value = '';
		}
	} catch {
		// 首次加载失败保持空（展示无模型提示）；驻留轮询失败保留旧列表，避免界面闪空
	}
}

async function loadDrawArtistPresets() {
	try {
		const rows = await misskeyApi(
			'agents/images/presets/list' as Parameters<typeof misskeyApi>[0],
			{} as any,
		) as AgentImageArtistPreset[];
		drawArtistPresets.value = Array.isArray(rows) ? rows : [];
		if (drawArtistPresetId.value == null && drawArtistPresets.value.length > 0) {
			drawArtistPresetId.value = drawArtistPresets.value[0]!.id;
		}
		await hydrateAgentImageSettingsFromSession();
	} catch {
		// 同上：轮询失败保留旧列表
	}
}

async function loadEmbeddedPanelResources(panel: AgentControlPanel): Promise<void> {
	if (panel === 'model') {
		await Promise.all([
			loadUserModels(),
			loadVisionModels(),
			loadModelSuccessRates(),
			loadModelFreeQuota(),
			loadModelUsageStats(),
			loadAgentCreditBalance(),
		]);
	} else if (panel === 'draw') {
		await Promise.all([
			loadDrawArtistPresets(),
			loadDrawImageModels(),
			loadModelSuccessRates(),
			loadModelUsageStats(),
		]);
	} else if (panel === 'style') {
		await loadUsableStyles();
	} else if (panel === 'proactive') {
		await loadProactiveSchedules();
	} else if (panel === 'memory') {
		await Promise.all([
			loadUserModels(),
			loadAgentCreditBalance(),
			refreshContextWindow(),
		]);
		if (session.value?.dialogueStyleId) await loadCompressionOverview();
	}
}

function checkModelAnnouncements() {
	if (loading.value || isEmbeddedControl.value || isReviewMode.value) return;
	void showUnreadAgentModelAnnouncements(() => isPageActivated && !isComponentUnmounted && !window.document.hidden);
}

onMounted(async () => {
	if (!isEmbeddedControl.value && !isReviewMode.value) {
		const stream = useStream();
		const connection = stream.useChannel('main');
		connection.on('newAgentMessage', onNewAgentMessage);
		connection.on('agentSessionMessagesChanged', onAgentSessionMessagesChanged);
		proactiveNotificationConnection = connection;
		agentModelsNotificationStream = stream;
		// 断线期间错过的事件不会补发：重连后补拉一次
		stream.on('_connected_', onStreamReconnected);
		// 模型配置广播（管理员下架/调价等）挂在根流上，离开页面时解绑
		stream.on('agentModelsChanged', onAgentModelsChanged);
		// 进入会话页即清未读（与私信房间行为一致）；清未读前先抓未读快照供定位按钮/分割线使用
		void captureAgentUnreadSnapshot().then(() => markAgentSessionRead());
	}
	try {
		if (props.embeddedPanel != null) {
			await fetchInstance(true);
			await loadSession();
			if (!isSessionBannedPage.value) await loadEmbeddedPanelResources(props.embeddedPanel);
		} else {
			// 首屏对话仅拉必要基础数据；其余面板资源延迟到切入对应 tab 时再加载
			await Promise.all([fetchInstance(true), loadVisionModels()]);
			await loadSession();
			// 被封禁会话：不加载聊天记录与会话内容，仅展示专用封禁页
			if (!isSessionBannedPage.value) {
				if (tab.value !== 'chat') {
					refreshPanelLiveData(tab.value, 'enter');
				}
				if (props.messageId) {
					await loadContextAround(props.messageId);
					await nextTick();
					await new Promise(r => window.setTimeout(r, 300));
					await scrollToMessage(props.messageId);
				} else {
					await loadInitialTimeline();
					void evaluateAgentUnreadJump();
				}
			}
		}
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		loading.value = false;
	}
	// 当前驻留面板的易变数据（成功率/额度/余额/计划等）驻留轮询 + 回到页面即时刷新
	window.document.addEventListener('visibilitychange', onDocumentVisibilityForPanelRefresh);
	startPanelLiveDataRefresh();
	if (isReviewMode.value) startReviewPoll();
	if (!isEmbeddedControl.value) {
		if (session.value?.agentReplyPending) {
			sending.value = true;
			// 刷新前发出的请求仍在服务端生成：恢复其 clientRequestId，让中断按钮
			// 能通过 abort 端点真正终止生成并回滚用户消息，而不是只停本地轮询
			currentClientRequestId = getStoredPendingRequestId(sessionId);
			startReplyPendingPoll();
		} else {
			// 会话不在生成中：清掉可能残留的过期在途 ID（如生成在页面关闭期间已完成）
			setStoredPendingRequestId(sessionId, null);
		}
		await nextTick();
		formRef.value?.focus();
	}
	checkModelAnnouncements();
});

onActivated(() => {
	isPageActivated = true;
	checkModelAnnouncements();
	// KeepAlive 缓存页重进：恢复面板数据轮询，并立即刷一次当前面板（离开期间数据可能已变化）
	startPanelLiveDataRefresh();
	startReviewPoll();
	refreshPanelLiveData(tab.value, 'live');
	if (isEmbeddedControl.value) return;
	// KeepAlive 缓存页重新进入时 onMounted 不会再次执行：与首次进入一致，看到会话即清未读
	// 清未读前先抓未读快照（离开期间可能有新消息）；审查模式不抓快照也不清未读（markAgentSessionRead 的守卫只剩兜底）
	if (!isReviewMode.value) {
		void captureAgentUnreadSnapshot().then(() => {
			void markAgentSessionRead();
			void evaluateAgentUnreadJump();
		});
	}
	// 返回本页时若回复仍在生成则恢复轮询（onDeactivated 已将其停止）
	if (session.value?.agentReplyPending) startReplyPendingPoll();
	// 离开期间（含在其他客户端）产生的新消息：缓存页不会重新加载，补拉一次
	else if (!isReviewMode.value && messages.value.length > 0) resyncSessionAfterResume();
});

onDeactivated(() => {
	// 被 KeepAlive 缓存（用户点返回离开）：组件仍存活，但不得再清未读
	isPageActivated = false;
	// 后台页不再需要 2.5s 轮询会话状态，避免多个缓存页叠加出后台请求风暴
	stopReplyPendingPoll();
	stopPanelLiveDataRefresh();
	stopReviewPoll();
	// 离开页面时把仍在防抖等待的生图配置立刻落库
	if (drawConfigDirty.value && !drawSaving.value) void flushDrawSettingsSave();
});

onBeforeUnmount(() => {
	// 必须最先置位：阻止在飞异步回调（send 返回、轮询 tick）在卸载后误清未读
	isComponentUnmounted = true;
	unbindAgentUnreadScrollListener();
	proactiveNotificationConnection?.dispose();
	proactiveNotificationConnection = null;
		agentModelsNotificationStream?.off('agentModelsChanged', onAgentModelsChanged);
	agentModelsNotificationStream?.off('_connected_', onStreamReconnected);
	agentModelsNotificationStream = null;
	stopReplyPendingPoll();
	stopPanelLiveDataRefresh();
	stopReviewPoll();
	window.document.removeEventListener('visibilitychange', onDocumentVisibilityForPanelRefresh);
	clearDrawAutoSaveTimer();
	// 卸载前冲刷未保存的生图配置；drawSaving 中则交由在飞请求完成
	if (drawConfigDirty.value && !drawSaving.value) void flushDrawSettingsSave();
	finishSegmentPlayback(false);
	clearContextDividerHighlight();
	if (memoryAddHintTimer != null) {
		window.clearTimeout(memoryAddHintTimer);
		memoryAddHintTimer = null;
	}
	if (compressionLlmPollTimeout != null) {
		window.clearTimeout(compressionLlmPollTimeout);
		compressionLlmPollTimeout = null;
	}
	if (compressionOverviewMessagesDebounce != null) {
		window.clearTimeout(compressionOverviewMessagesDebounce);
		compressionOverviewMessagesDebounce = null;
	}
	for (const id of compressionOverviewSidecarTimeoutIds) {
		window.clearTimeout(id);
	}
	compressionOverviewSidecarTimeoutIds = [];
	compressionLlmPollGen++;
	compressionSidecarHintVisible.value = false;
});

async function saveSessionLongMemoryMode() {
	if (!session.value || memSaving.value || moderationLocksSessionWrites.value) return;
	if (!memoryProviderSelectionDirty.value) return;
	memSaving.value = true;
	try {
		await misskeyApi('agents/sessions/update', {
			sessionId,
			agentLongMemoryProvider: memProvider.value,
			agentCompressionModelId: memProvider.value === 'compression'
				? (memCompressionModelId.value.trim() || displayCompressionModelIdForSession(session.value.agentCompressionModelId))
				: null,
		});
		await loadSession();
		if (session.value?.dialogueStyleId) {
			void loadCompressionOverview();
		}
		os.toast(i18n.ts._agents.sessionLongMemoryModeSaved);
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
		await loadSession();
	} finally {
		memSaving.value = false;
	}
}

async function loadCompressionOverview() {
	if (!session.value?.dialogueStyleId) return;
	// 消息分段在所有记忆方式下都展示；便签列表仅在便签压缩模式下挂载
	await Promise.all([
		bandsRef.value?.refresh(),
		memProvider.value === 'compression' ? compressionRef.value?.refresh() : undefined,
	]);
}

async function persistMemCompressionModelId() {
	if (!session.value || settingsHydrating.value || memProvider.value !== 'compression' || moderationLocksSessionWrites.value) {
		return;
	}
	const next = memCompressionModelId.value.trim();
	if (next === '') return;
	const prev = session.value.agentCompressionModelId?.trim() ?? null;
	if (next === prev) {
		return;
	}
	if ((prev == null || prev === '') && next === displayCompressionModelIdForSession(null)) {
		return;
	}
	memSaving.value = true;
	try {
		await misskeyApi('agents/sessions/update', {
			sessionId,
			agentCompressionModelId: next,
		});
		await loadSession();
		void loadCompressionOverview();
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
		await loadSession();
	} finally {
		memSaving.value = false;
	}
}

watch(memCompressionModelId, () => {
	if (settingsHydrating.value) return;
	void persistMemCompressionModelId();
});

/** 发送后便签在后台写出，多次延迟刷新记忆总览，让便签列表与消息分段尽快与服务器一致 */
let compressionOverviewSidecarTimeoutIds: number[] = [];

function scheduleCompressionOverviewAfterSidecar() {
	for (const id of compressionOverviewSidecarTimeoutIds) {
		window.clearTimeout(id);
	}
	compressionOverviewSidecarTimeoutIds = [];
	// 便签模式需等多轮侧车写入；其余模式仅消息分段随新消息变化，两次刷新足够
	const delaysMs = memProvider.value === 'compression' ? [1200, 3500, 8000] : [1500, 6000];
	for (const ms of delaysMs) {
		const tid = window.setTimeout(() => {
			compressionOverviewSidecarTimeoutIds = compressionOverviewSidecarTimeoutIds.filter(x => x !== tid);
			if (session.value?.dialogueStyleId) {
				void loadCompressionOverview();
			}
		}, ms);
		compressionOverviewSidecarTimeoutIds.push(tid);
	}
}

/** 在即将调用压缩模型后轮询总览，直到便签条数变化或超时，并在私信区给出进行中的提示 */
function startCompressionLlmProgressPoll(baselineCount: number, baselineMaxUpdatedAt: string | null) {
	compressionLlmPollGen++;
	if (compressionLlmPollTimeout != null) {
		window.clearTimeout(compressionLlmPollTimeout);
		compressionLlmPollTimeout = null;
	}
	const myGen = compressionLlmPollGen;
	compressionSidecarHintVisible.value = true;
	const t0 = Date.now();
	const maxMs = 120_000;
	const tickDelay = 1600;

	const scheduleNext = () => {
		compressionLlmPollTimeout = window.setTimeout(() => { void tick(); }, tickDelay);
	};

	const tick = async () => {
		if (myGen !== compressionLlmPollGen) return;
		compressionLlmPollTimeout = null;
		try {
			const ov = await callAgentApi(
				'agents/sessions/compression-overview' as Parameters<typeof misskeyApi>[0],
				{ sessionId } as any,
			) as CompressionOverviewPayload;
			if (myGen !== compressionLlmPollGen) return;
			// 落定判定分两路：
			// - 成功：出现新增/更新的非失败便签（条数增加或 max(updatedAt) 超基线）；
			// - 失败：失败便签不加入列表，据 compressionSidecarFailedAt 超过基线检出。
			const baselineMs = baselineMaxUpdatedAt ? Date.parse(baselineMaxUpdatedAt) : 0;
			const maxUpdatedMs = ov.stickies.reduce((mx, s) => Math.max(mx, Date.parse(s.updatedAt)), 0);
			const failedAtMs = ov.compressionSidecarFailedAt ? Date.parse(ov.compressionSidecarFailedAt) : 0;
			const successSettled = ov.stickies.length > baselineCount || maxUpdatedMs > baselineMs;
			const failedSettled = failedAtMs > baselineMs;
			if (successSettled || failedSettled) {
				compressionSidecarHintVisible.value = false;
				if (failedSettled && !successSettled) {
					os.alert({ type: 'error', text: i18n.ts._agents.compressionSidecarLlmFailed });
				}
				if (session.value?.dialogueStyleId) {
					bandsRef.value?.setOverview(ov);
					if (memProvider.value === 'compression') {
						compressionRef.value?.setOverview(ov);
					}
				}
				return;
			}
		} catch {
			// 继续轮询
		}
		if (myGen !== compressionLlmPollGen) return;
		if (Date.now() - t0 > maxMs) {
			compressionSidecarHintVisible.value = false;
			os.alert({ type: 'warning', text: i18n.ts._agents.compressionSidecarLlmTimeout });
			return;
		}
		scheduleNext();
	};
	void tick();
}

async function jumpToChatMessage(messageId: string) {
	if (isEmbeddedControl.value) {
		requestAgentControlNavigation('message', messageId);
		return;
	}
	tab.value = 'chat';
	await nextTick();
	await nextTick();
	await new Promise(r => window.setTimeout(r, 50));
	await scrollToMessage(messageId);
}

type SessionContextRole = 'user' | 'assistant' | 'system';
type SessionContextRow = {
	sourceId?: string | null;
	role: SessionContextRole;
	content: string;
	createdAt?: string;
	timeTrusted?: boolean;
	imageFileId?: string | null;
	imageRecognitionStatus?: 'succeeded' | 'failed' | null;
	imageRecognitionDescription?: string | null;
	rawContent?: string | null;
	proactiveScheduleControlRaw?: string | null;
	proactiveScheduleControlError?: { code: string; message: string; processedAt: string } | null;
	isInternal?: boolean;
	statsDialogueStyleId?: string | null;
	promptTokens?: number | null;
	completionTokens?: number | null;
};
const SESSION_IMPORT_MAX_MESSAGES = 10_000;
const SESSION_IMPORT_MAX_MESSAGE_CHARS = 16_000;
const SESSION_IMPORT_MAX_SCHEDULES = 5000;
const SESSION_IMPORT_MAX_STICKIES = 500;
type SessionExportSettings = {
	name?: string;
	dialogueStyleId?: string | null;
	plazaStatsDialogueStyleId?: string | null;
	agentModelId?: string | null;
	agentVisionModelId?: string | null;
	agentLongMemoryProvider?: 'none' | 'compression';
	agentCompressionModelId?: string | null;
	agentImageModelId?: string | null;
	agentImageSettings?: Record<string, unknown>;
	segmentedOutputEnabled?: boolean;
	timeAwarenessEnabled?: boolean;
	randomProactiveEnabled?: boolean;
	scheduledProactiveEnabled?: boolean;
	randomProactiveMinSilenceMinutes?: number | null;
	randomProactiveMaxWindowMinutes?: number | null;
	randomProactiveDaytimeWeight?: number | null;
	randomProactiveRecencyBias?: number | null;
	randomProactiveChainLength?: number;
	ruleOverrides?: Record<string, boolean>;
	stickerEnabled?: boolean;
	stickerDisabled?: string[];
};
type SessionExportProactiveSchedule = {
	sourceId?: string;
	createdAt?: string;
	updatedAt?: string;
	description: string;
	status: 'active' | 'paused' | 'completed' | 'cancelled';
	trigger: { type: 'once'; at: string } | { type: 'recurring'; cron: string; repeat: { mode: 'count'; count: number } | { mode: 'unlimited' } };
	nextRunAt?: string | null;
	lastRunAt?: string | null;
	remainingRuns?: number | null;
};
type SessionExportCompressionSticky = {
	sourceId?: string;
	createdAt?: string;
	updatedAt?: string;
	fromMessageId?: string | null;
	toMessageId?: string | null;
	summaryText: string;
	state: 'queued' | 'compressing' | 'dormant' | 'active' | 'stale' | 'failed';
	userOverridden: boolean;
	sourceFingerprint?: string | null;
	errorMessage?: string | null;
	lastModelId?: string | null;
	sortIndex: number;
	retryCount?: number;
};
type SessionExportPayload = {
	format: 'misskey-agent-session-export-v7';
	version: 7;
	sessionId: string;
	exportedAt: string;
	source: {
		characterId: string;
		sessionKind: 'draft_test' | 'community';
		createdAt: string;
	};
	settings: SessionExportSettings;
	proactiveSchedules: SessionExportProactiveSchedule[];
	compressionStickies: SessionExportCompressionSticky[];
	messages: SessionContextRow[];
};
type ParsedSessionImportPayload = {
	messages: SessionContextRow[];
	settings: SessionExportSettings | null;
	proactiveSchedules: SessionExportProactiveSchedule[];
	compressionStickies: SessionExportCompressionSticky[];
	legacy: boolean;
	version: number | null;
	sessionCreatedAt: string | null;
};

function normalizeImportedMessageCreatedAt(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const time = new Date(value).getTime();
	return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function downloadJsonFile(filename: string, content: string) {
	const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
	const url = URL.createObjectURL(blob);
	const a = window.document.createElement('a');
	a.href = url;
	a.download = filename;
	a.click();
	window.setTimeout(() => {
		URL.revokeObjectURL(url);
	}, 0);
}

async function exportSessionContext() {
	if (contextExporting.value) return;
	contextExporting.value = true;
	try {
		const payload = await (callAgentApi as unknown as (
			endpoint: 'agents/sessions/export',
			data: { sessionId: string },
		) => Promise<SessionExportPayload>)('agents/sessions/export', { sessionId });
		const json = JSON.stringify(payload, null, 2);
		const filename = `agent-session-${sessionId}-${Date.now()}.json`;
		downloadJsonFile(filename, json);
		os.toast(i18n.ts._agents.sessionMemoryExportContextDone);
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		contextExporting.value = false;
	}
}

function openContextImportFileDialog() {
	if (contextImporting.value || moderationLocksSessionWrites.value) return;
	contextImportInputEl.value?.click();
}

function parseImportedContext(text: string): ParsedSessionImportPayload {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error(i18n.ts._agents.sessionMemoryImportContextInvalidJson);
	}
	if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new Error(i18n.ts._agents.sessionMemoryImportContextInvalidFormat);
	}
	const root = parsed as Record<string, unknown>;
	const formatVersion = typeof root.format === 'string' ? /^misskey-agent-session-export-v(\d+)$/.exec(root.format)?.[1] : undefined;
	const version = typeof root.version === 'number' && Number.isInteger(root.version) && root.version >= 1 && root.version <= 7
		? root.version
		: formatVersion != null && Number(formatVersion) >= 1 && Number(formatVersion) <= 7 ? Number(formatVersion) : null;
	const legacy = version == null;
	const isV7 = version === 7;
	const rawMessages = root.messages;
	if (!Array.isArray(rawMessages)) {
		throw new Error(i18n.ts._agents.sessionMemoryImportContextInvalidFormat);
	}
	if (rawMessages.length > SESSION_IMPORT_MAX_MESSAGES) {
		throw new Error(`导入失败：最多只能导入 ${SESSION_IMPORT_MAX_MESSAGES} 条消息。`);
	}
	const messages: SessionContextRow[] = rawMessages.map(row => parseImportedMessage(row, isV7));
	const settings = parseImportedSessionSettings(root.settings);
	const proactiveSchedules = parseImportedProactiveSchedules(root.proactiveSchedules, isV7);
	const compressionStickies = parseImportedCompressionStickies(root.compressionStickies, isV7);
	if (messages.length === 0 && (legacy || settings == null || Object.keys(settings).length === 0)) {
		throw new Error(i18n.ts._agents.sessionMemoryImportContextInvalidFormat);
	}
	const source = root.source != null && typeof root.source === 'object' && !Array.isArray(root.source)
		? root.source as Record<string, unknown>
		: null;
	const sessionCreatedAt = isV7 ? normalizeImportedMessageCreatedAt(source?.createdAt) : null;
	return { messages, settings, proactiveSchedules, compressionStickies, legacy, version, sessionCreatedAt };
}

function parseImportedMessage(raw: unknown, isV7: boolean): SessionContextRow {
	if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
		throw new Error(i18n.ts._agents.sessionMemoryImportContextInvalidFormat);
	}
	const row = raw as Record<string, unknown>;
	const role = row.role;
	const content = row.content;
	if ((role !== 'user' && role !== 'assistant' && !(isV7 && role === 'system')) || typeof content !== 'string') {
		throw new Error(i18n.ts._agents.sessionMemoryImportContextInvalidFormat);
	}
	if (!isV7 && content.trim() === '') {
		throw new Error(i18n.ts._agents.sessionMemoryImportContextEmptyContent);
	}
	if (!isV7 && content.length > SESSION_IMPORT_MAX_MESSAGE_CHARS) {
		throw new Error(`导入失败：旧版文件的单条消息不能超过 ${SESSION_IMPORT_MAX_MESSAGE_CHARS} 字符。`);
	}
	const createdAt = normalizeImportedMessageCreatedAt(row.createdAt);
	const result: SessionContextRow = {
		role,
		content,
		...(createdAt != null ? { createdAt } : {}),
		imageFileId: typeof row.imageFileId === 'string' ? row.imageFileId : null,
		imageRecognitionStatus: row.imageRecognitionStatus === 'succeeded' || row.imageRecognitionStatus === 'failed' ? row.imageRecognitionStatus : null,
		imageRecognitionDescription: typeof row.imageRecognitionDescription === 'string' ? row.imageRecognitionDescription : null,
	};
	if (!isV7) return result;
	result.sourceId = validateImportNullableString(row.sourceId, 'messages.sourceId', 128);
	result.timeTrusted = row.timeTrusted === true;
	result.rawContent = validateImportNullableText(row.rawContent, 'messages.rawContent');
	result.proactiveScheduleControlRaw = validateImportNullableText(row.proactiveScheduleControlRaw, 'messages.proactiveScheduleControlRaw');
	result.proactiveScheduleControlError = parseImportedScheduleControlError(row.proactiveScheduleControlError);
	result.isInternal = row.isInternal === true;
	result.statsDialogueStyleId = validateImportNullableString(row.statsDialogueStyleId, 'messages.statsDialogueStyleId', 128);
	result.promptTokens = validateImportNullableInteger(row.promptTokens, 'messages.promptTokens');
	result.completionTokens = validateImportNullableInteger(row.completionTokens, 'messages.completionTokens');
	return result;
}

function parseImportedScheduleControlError(raw: unknown): SessionContextRow['proactiveScheduleControlError'] {
	if (raw == null) return null;
	if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('消息配置无效：proactiveScheduleControlError 必须是对象或 null。');
	const value = raw as Record<string, unknown>;
	if (typeof value.code !== 'string' || typeof value.message !== 'string' || typeof value.processedAt !== 'string') {
		throw new Error('消息配置无效：proactiveScheduleControlError 字段不完整。');
	}
	return { code: value.code.slice(0, 128), message: value.message.slice(0, 10000), processedAt: value.processedAt.slice(0, 128) };
}

function parseImportedProactiveSchedules(raw: unknown, isV7: boolean): SessionExportProactiveSchedule[] {
	if (raw == null) return [];
	if (!Array.isArray(raw) || raw.length > SESSION_IMPORT_MAX_SCHEDULES) throw new Error(`导入失败：定时计划最多 ${SESSION_IMPORT_MAX_SCHEDULES} 条。`);
	const out: SessionExportProactiveSchedule[] = [];
	for (const item of raw) {
		if (item == null || typeof item !== 'object' || Array.isArray(item)) {
			if (isV7) throw new Error('定时计划格式无效。');
			continue;
		}
		const rec = item as Record<string, unknown>;
		if (typeof rec.description !== 'string' || rec.description.trim() === '') {
			// 历史数据里控制流可能落库空描述；跳过该条而非拒收整个文件
			continue;
		}
		const validStatus = rec.status === 'active' || rec.status === 'paused' || (isV7 && (rec.status === 'completed' || rec.status === 'cancelled'));
		if (!validStatus) {
			if (isV7) throw new Error('定时计划状态无效。');
			continue;
		}
		const trigger = parseImportedScheduleTrigger(rec.trigger);
		if (trigger == null) {
			if (isV7) throw new Error('定时计划触发器无效。');
			continue;
		}
		out.push({
			sourceId: validateImportNullableString(rec.sourceId, 'proactiveSchedules.sourceId', 128) ?? undefined,
			createdAt: normalizeImportedMessageCreatedAt(rec.createdAt) ?? undefined,
			updatedAt: normalizeImportedMessageCreatedAt(rec.updatedAt) ?? undefined,
			description: rec.description.trim().slice(0, 80),
			status: rec.status as SessionExportProactiveSchedule['status'],
			trigger,
			nextRunAt: normalizeImportedNullableDate(rec.nextRunAt),
			lastRunAt: normalizeImportedNullableDate(rec.lastRunAt),
			remainingRuns: rec.remainingRuns === undefined
				? undefined
				: validateImportNullableInteger(rec.remainingRuns, 'proactiveSchedules.remainingRuns'),
		});
	}
	return out;
}

function parseImportedScheduleTrigger(raw: unknown): SessionExportProactiveSchedule['trigger'] | null {
	if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const trigger = raw as Record<string, unknown>;
	if (trigger.type === 'once' && typeof trigger.at === 'string') return { type: 'once', at: trigger.at };
	if (trigger.type !== 'recurring' || typeof trigger.cron !== 'string' || trigger.repeat == null || typeof trigger.repeat !== 'object' || Array.isArray(trigger.repeat)) return null;
	const repeat = trigger.repeat as Record<string, unknown>;
	if (repeat.mode === 'unlimited') return { type: 'recurring', cron: trigger.cron, repeat: { mode: 'unlimited' } };
	if (repeat.mode === 'count' && typeof repeat.count === 'number' && Number.isInteger(repeat.count)) return { type: 'recurring', cron: trigger.cron, repeat: { mode: 'count', count: repeat.count } };
	return null;
}

function parseImportedCompressionStickies(raw: unknown, isV7: boolean): SessionExportCompressionSticky[] {
	if (raw == null) return [];
	if (!Array.isArray(raw) || raw.length > SESSION_IMPORT_MAX_STICKIES) throw new Error(`导入失败：压缩便签最多 ${SESSION_IMPORT_MAX_STICKIES} 条。`);
	const validStates = new Set(['queued', 'compressing', 'dormant', 'active', 'stale', 'failed']);
	const out: SessionExportCompressionSticky[] = [];
	for (const item of raw) {
		if (item == null || typeof item !== 'object' || Array.isArray(item)) {
			if (isV7) throw new Error('压缩便签格式无效。');
			continue;
		}
		const rec = item as Record<string, unknown>;
		if (typeof rec.summaryText !== 'string' || rec.summaryText.trim() === '') {
			// 压缩失败的便签没有摘要文本，导出会带出这些空行；导入侧跳过而非拒收整个文件
			continue;
		}
		const state = typeof rec.state === 'string' && validStates.has(rec.state)
			? rec.state as SessionExportCompressionSticky['state']
			: 'active';
		out.push({
			sourceId: validateImportNullableString(rec.sourceId, 'compressionStickies.sourceId', 128) ?? undefined,
			createdAt: normalizeImportedMessageCreatedAt(rec.createdAt) ?? undefined,
			updatedAt: normalizeImportedMessageCreatedAt(rec.updatedAt) ?? undefined,
			fromMessageId: validateImportNullableString(rec.fromMessageId, 'compressionStickies.fromMessageId', 128),
			toMessageId: validateImportNullableString(rec.toMessageId, 'compressionStickies.toMessageId', 128),
			summaryText: rec.summaryText,
			state,
			userOverridden: rec.userOverridden === true,
			sourceFingerprint: validateImportNullableString(rec.sourceFingerprint, 'compressionStickies.sourceFingerprint', 128),
			errorMessage: validateImportNullableString(rec.errorMessage, 'compressionStickies.errorMessage', 50000),
			lastModelId: validateImportNullableString(rec.lastModelId, 'compressionStickies.lastModelId', 64),
			sortIndex: typeof rec.sortIndex === 'number' && Number.isInteger(rec.sortIndex) ? rec.sortIndex : 0,
			retryCount: validateImportNullableInteger(rec.retryCount, 'compressionStickies.retryCount') ?? 0,
		});
	}
	return out;
}

function validateImportNullableText(value: unknown, field: string): string | null {
	if (value == null) return null;
	if (typeof value !== 'string') throw new Error(`导入字段无效：${field} 必须是字符串或 null。`);
	return value;
}

function validateImportNullableString(value: unknown, field: string, maxLength: number): string | null {
	const text = validateImportNullableText(value, field);
	if (text != null && text.length > maxLength) throw new Error(`导入字段无效：${field} 不能超过 ${maxLength} 字符。`);
	return text;
}

function validateImportNullableInteger(value: unknown, field: string): number | null {
	if (value == null) return null;
	if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw new Error(`导入字段无效：${field} 必须是非负整数或 null。`);
	return value;
}

function normalizeImportedNullableDate(value: unknown): string | null | undefined {
	if (value === undefined) return undefined;
	if (value === null) return null;
	const normalized = normalizeImportedMessageCreatedAt(value);
	if (normalized == null) throw new Error('导入字段无效：日期必须是可解析的字符串或 null。');
	return normalized;
}

function parseImportedSessionSettings(raw: unknown): SessionExportSettings | null {
	if (raw === undefined || raw === null) return null;
	if (typeof raw !== 'object' || Array.isArray(raw)) {
		throw new Error('会话配置格式无效：settings 必须是对象。');
	}
	const src = raw as Record<string, unknown>;
	const out: SessionExportSettings = {};

		if ('name' in src) {
			// 纯空白的会话名（历史数据可能落库）跳过该字段，导入时保留当前名称
			if (typeof src.name === 'string' && src.name.trim() !== '') out.name = validateOptionalString(src.name, 'name', 1, 256, false) ?? undefined;
			else if (src.name != null) throw new Error('会话配置无效：name 必须是字符串。');
		}
	if ('dialogueStyleId' in src) out.dialogueStyleId = validateOptionalString(src.dialogueStyleId, 'dialogueStyleId', 1, 128, true);
	if ('plazaStatsDialogueStyleId' in src) out.plazaStatsDialogueStyleId = validateOptionalString(src.plazaStatsDialogueStyleId, 'plazaStatsDialogueStyleId', 1, 128, true);
	if ('agentModelId' in src) out.agentModelId = validateOptionalString(src.agentModelId, 'agentModelId', 1, 64, true);
	if ('agentVisionModelId' in src) out.agentVisionModelId = validateOptionalString(src.agentVisionModelId, 'agentVisionModelId', 1, 128, true);
	if ('agentLongMemoryProvider' in src) {
		if (src.agentLongMemoryProvider !== 'none' && src.agentLongMemoryProvider !== 'compression') {
			throw new Error('会话配置无效：agentLongMemoryProvider 必须是 none 或 compression。');
		}
		out.agentLongMemoryProvider = src.agentLongMemoryProvider === 'compression' ? 'compression' : 'none';
	}
	if ('agentCompressionModelId' in src) out.agentCompressionModelId = validateOptionalString(src.agentCompressionModelId, 'agentCompressionModelId', 1, 64, true);
	if ('agentImageModelId' in src) out.agentImageModelId = validateOptionalString(src.agentImageModelId, 'agentImageModelId', 1, 128, true);
	if ('agentImageSettings' in src) out.agentImageSettings = validateAgentImageSettings(src.agentImageSettings);
	if ('segmentedOutputEnabled' in src) out.segmentedOutputEnabled = validateBoolean(src.segmentedOutputEnabled, 'segmentedOutputEnabled');
	if ('timeAwarenessEnabled' in src) out.timeAwarenessEnabled = validateBoolean(src.timeAwarenessEnabled, 'timeAwarenessEnabled');
	if ('randomProactiveEnabled' in src) out.randomProactiveEnabled = validateBoolean(src.randomProactiveEnabled, 'randomProactiveEnabled');
	if ('scheduledProactiveEnabled' in src) out.scheduledProactiveEnabled = validateBoolean(src.scheduledProactiveEnabled, 'scheduledProactiveEnabled');
	// v5 新增：主动消息高级设置
	if ('randomProactiveMinSilenceMinutes' in src) out.randomProactiveMinSilenceMinutes = validateNullableInteger(src.randomProactiveMinSilenceMinutes, 'randomProactiveMinSilenceMinutes', 5, 1440);
	if ('randomProactiveMaxWindowMinutes' in src) out.randomProactiveMaxWindowMinutes = validateNullableInteger(src.randomProactiveMaxWindowMinutes, 'randomProactiveMaxWindowMinutes', 30, 10080);
	if ('randomProactiveDaytimeWeight' in src) out.randomProactiveDaytimeWeight = validateNullableInteger(src.randomProactiveDaytimeWeight, 'randomProactiveDaytimeWeight', 1, 10);
	if ('randomProactiveRecencyBias' in src) out.randomProactiveRecencyBias = validateNullableInteger(src.randomProactiveRecencyBias, 'randomProactiveRecencyBias', 1, 10);
	if ('randomProactiveChainLength' in src) out.randomProactiveChainLength = validateInteger(src.randomProactiveChainLength, 'randomProactiveChainLength', 1, 100);
	if ('ruleOverrides' in src) out.ruleOverrides = validateRuleOverrides(src.ruleOverrides);
	// 旧版导出没有表情包设置：缺省即保持目标会话当前值
	if ('stickerEnabled' in src) out.stickerEnabled = validateBoolean(src.stickerEnabled, 'stickerEnabled');
	if ('stickerDisabled' in src) out.stickerDisabled = validateStickerDisabled(src.stickerDisabled);

	return out;
}

function validateStickerDisabled(value: unknown): string[] {
	if (!Array.isArray(value)) throw new Error('会话配置无效：stickerDisabled 必须是数组。');
	if (value.length > 1000) throw new Error('会话配置无效：stickerDisabled 条目过多。');
	const out: string[] = [];
	for (const id of value) {
		if (typeof id !== 'string' || !/^(?:emoji:[a-zA-Z0-9_]{1,128}|character:[a-zA-Z0-9_-]{1,32})$/.test(id)) {
			throw new Error('会话配置无效：stickerDisabled 的条目无效。');
		}
		out.push(id);
	}
	return out;
}

function validateBoolean(value: unknown, field: string): boolean {
	if (typeof value !== 'boolean') throw new Error(`会话配置无效：${field} 必须是布尔值。`);
	return value;
}

function validateRuleOverrides(value: unknown): Record<string, boolean> {
	if (value == null || typeof value !== 'object' || Array.isArray(value)) {
		throw new Error('会话配置无效：ruleOverrides 必须是对象。');
	}
	const entries = Object.entries(value as Record<string, unknown>);
	if (entries.length > 1000) throw new Error('会话配置无效：ruleOverrides 条目过多。');
	const out: Record<string, boolean> = {};
	for (const [key, enabled] of entries) {
		if (key.length < 1 || key.length > 128 || typeof enabled !== 'boolean') {
			throw new Error('会话配置无效：ruleOverrides 的键和值无效。');
		}
		out[key] = enabled;
	}
	return out;
}

function validateOptionalString(value: unknown, field: string, min: number, max: number, nullable: boolean): string | null {
	if (value === null && nullable) return null;
	if (typeof value !== 'string') throw new Error(`会话配置无效：${field} 必须是字符串${nullable ? '或 null' : ''}。`);
	const trimmed = value.trim();
	if (trimmed.length < min || trimmed.length > max) throw new Error(`会话配置无效：${field} 长度必须在 ${min}-${max} 之间。`);
	return trimmed;
}

function validateInteger(value: unknown, field: string, min: number, max: number): number {
	if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
		throw new Error(`会话配置无效：${field} 必须是 ${min}-${max} 的整数。`);
	}
	return value;
}

function validateNullableInteger(value: unknown, field: string, min: number, max: number): number | null {
	if (value === null) return null;
	return validateInteger(value, field, min, max);
}

function validateNullableNumber(value: unknown, field: string, min: number, max: number): number | null {
	if (value === null) return null;
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
		throw new Error(`会话配置无效：${field} 必须是 ${min}-${max} 的数字或 null。`);
	}
	return value;
}

function validateAgentImageSettings(raw: unknown): Record<string, unknown> {
	if (raw === null) return {};
	if (typeof raw !== 'object' || Array.isArray(raw)) {
		throw new Error('会话配置无效：agentImageSettings 必须是对象或 null。');
	}
	const src = raw as Record<string, unknown>;
	const out: Record<string, unknown> = {};
	if ('size' in src) {
		if (src.size !== 'portrait' && src.size !== 'landscape' && src.size !== 'square') {
			throw new Error('会话配置无效：agentImageSettings.size 必须是 portrait、landscape 或 square。');
		}
		out.size = src.size;
	}
	if ('artistPresetId' in src) out.artistPresetId = validateOptionalString(src.artistPresetId, 'agentImageSettings.artistPresetId', 1, 128, true);
	if ('steps' in src && src.steps !== null) out.steps = validateNullableNumber(src.steps, 'agentImageSettings.steps', 1, 150);
	if ('scale' in src && src.scale !== null) out.scale = validateNullableNumber(src.scale, 'agentImageSettings.scale', 0, 30);
	if ('cfgRescale' in src && src.cfgRescale !== null) out.cfgRescale = validateNullableNumber(src.cfgRescale, 'agentImageSettings.cfgRescale', 0, 1);
	if ('sampler' in src) out.sampler = validateOptionalString(src.sampler, 'agentImageSettings.sampler', 1, 128, true);
	if ('noiseSchedule' in src) out.noiseSchedule = validateOptionalString(src.noiseSchedule, 'agentImageSettings.noiseSchedule', 1, 128, true);
	if ('autoDraw' in src) out.autoDraw = validateBoolean(src.autoDraw, 'agentImageSettings.autoDraw');
	if ('autoDrawCount' in src) out.autoDrawCount = validateInteger(src.autoDrawCount, 'agentImageSettings.autoDrawCount', 0, 12);
	return out;
}

async function applyImportedSessionSettings(settings: SessionExportSettings | null): Promise<{ applied: boolean; defaultedFields: string[] }> {
	if (settings == null || Object.keys(settings).length === 0) return { applied: false, defaultedFields: [] };
	const result = await (misskeyApi as unknown as (
		endpoint: 'agents/sessions/update',
		data: SessionExportSettings & { sessionId: string; importSettings: boolean },
	) => Promise<{ defaultedFields: string[] }>)('agents/sessions/update', {
		sessionId,
		...settings,
		importSettings: true,
	});
	return { applied: true, defaultedFields: result.defaultedFields };
}

async function applyImportedProactiveSchedules(schedules: SessionExportProactiveSchedule[]): Promise<number> {
	const res = await (misskeyApi as unknown as (
		endpoint: 'agents/proactive-schedules/import',
		data: { sessionId: string; schedules: SessionExportProactiveSchedule[] },
	) => Promise<{ importedCount: number }>)('agents/proactive-schedules/import', {
		sessionId,
		schedules,
	});
	return res.importedCount;
}

async function applyImportedCompressionStickies(
	stickies: SessionExportCompressionSticky[],
	messageIdMap: Map<string, string>,
): Promise<number> {
	const resolved = stickies.map(sticky => ({
		...sticky,
		fromMessageId: sticky.fromMessageId == null ? null : (messageIdMap.get(sticky.fromMessageId) ?? sticky.fromMessageId),
		toMessageId: sticky.toMessageId == null ? null : (messageIdMap.get(sticky.toMessageId) ?? sticky.toMessageId),
	}));
	const res = await (misskeyApi as unknown as (
		endpoint: 'agents/compression-sticky/import',
		data: { sessionId: string; stickies: SessionExportCompressionSticky[] },
	) => Promise<{ importedCount: number }>)('agents/compression-sticky/import', {
		sessionId,
		stickies: resolved,
	});
	return res.importedCount;
}

async function onContextImportFileChange(ev: Event) {
	const input = ev.target as HTMLInputElement | null;
	if (input == null || input.files == null || input.files.length === 0) return;
	const file = input.files[0]!;
	input.value = '';
	if (contextImporting.value || moderationLocksSessionWrites.value) return;
	contextImporting.value = true;
	const completedSteps: string[] = [];
	let defaultedFields: string[] = [];
	const defaultedNotice = () => defaultedFields.length > 0
		? `\n\n以下配置已下架、不存在或当前账号不可用，已恢复默认：\n${defaultedFields.map(field => `• ${field}`).join('\n')}`
		: '';
	try {
		const text = await file.text();
		const importedPayload = parseImportedContext(text);
		const importedMessages = importedPayload.messages;
		const { canceled } = await os.confirm({
			type: 'warning',
			text: importedPayload.settings == null
				? i18n.ts._agents.sessionMemoryImportContextConfirm
				: '导入将先应用文件中的会话配置，再覆盖当前会话中的全部消息记录，且无法撤销。是否继续？',
		});
		if (canceled) return;
		const settingsResult = await applyImportedSessionSettings(importedPayload.settings);
		defaultedFields = settingsResult.defaultedFields;
		if (settingsResult.applied) completedSteps.push('会话配置');
		const shouldReplaceAllResources = importedPayload.version === 7;
		let skippedImageCount = 0;
		let messageIdMap = new Map<string, string>();
		if (importedMessages.length > 0 || shouldReplaceAllResources) {
			const messageResult = await (misskeyApi as unknown as (
				endpoint: 'agents/messages/import-context',
				data: { sessionId: string; sessionCreatedAt?: string | null; messages: SessionContextRow[] },
			) => Promise<{ importedCount: number; skippedImageCount: number; messageIdMap: Array<{ sourceId: string; messageId: string }> }>)('agents/messages/import-context', {
				sessionId,
				sessionCreatedAt: importedPayload.sessionCreatedAt,
				messages: importedMessages,
			});
			skippedImageCount = messageResult.skippedImageCount;
			messageIdMap = new Map(messageResult.messageIdMap.map(item => [item.sourceId, item.messageId]));
			completedSteps.push('消息记录');
		}
		const schedulesImported = importedPayload.proactiveSchedules.length > 0 || shouldReplaceAllResources
			? await applyImportedProactiveSchedules(importedPayload.proactiveSchedules)
			: 0;
		if (importedPayload.proactiveSchedules.length > 0 || shouldReplaceAllResources) completedSteps.push('定时计划');
		const stickiesImported = importedPayload.compressionStickies.length > 0 || shouldReplaceAllResources
			? await applyImportedCompressionStickies(importedPayload.compressionStickies, messageIdMap)
			: 0;
		if (importedPayload.compressionStickies.length > 0 || shouldReplaceAllResources) completedSteps.push('压缩便签');
		await loadInitialTimeline();
		await loadSession();
		if (schedulesImported > 0) {
			await loadProactiveSchedules();
		}
		if (stickiesImported > 0) {
			// 刷新便签列表显示
			await loadCompressionOverview();
		}
		// 构建导入结果提示
		let toastText = settingsResult.applied
			? `已导入会话配置并覆盖 ${importedMessages.length} 条消息`
			: i18n.tsx._agents.sessionMemoryImportContextDone({ n: importedMessages.length });
		if (schedulesImported > 0) {
			toastText += `，含 ${schedulesImported} 条定时计划`;
		}
		if (stickiesImported > 0) {
			toastText += `，含 ${stickiesImported} 条便签`;
		}
		if (skippedImageCount > 0) {
			toastText += `；${skippedImageCount} 个原图片附件在当前账号不可用，已跳过附件但保留消息与识别文本`;
		}
		if (defaultedFields.length > 0) {
			os.alert({ type: 'success', title: '导入完成', text: `${toastText}${defaultedNotice()}` });
		} else {
			os.toast(toastText);
		}
	} catch (e) {
		const errorText = e instanceof Error ? e.message : formatApiError(e);
		const progressText = completedSteps.length > 0
			? `\n\n已完成：${completedSteps.join('、')}。未完成的部分未导入，请修正问题后重新导入同一文件。`
			: '';
		os.alert({ type: 'error', text: `${errorText}${progressText}${defaultedNotice()}` });
	} finally {
		contextImporting.value = false;
	}
}

const OPTIMISTIC_MESSAGE_ID_PREFIX = 'agent-opt:';

/** 当前正在进行的发送请求 ID；由 abort 端点使用；跨刷新持久化见 utility/agent-pending-requests.js */
let currentClientRequestId: string | null = null;
/**
 * 已被用户主动中断的请求 ID 集合（兜底守卫）。
 * 发送请求的 Promise 无法被真正取消：即便后端已中断，原 send 请求仍可能迟到地
 * settle（成功或失败）。一旦某个 clientRequestId 在此集合中，onFormSubmit 收到其
 * 任何响应都必须忽略——绝不渲染 user/assistant 气泡，也不弹错或回填草稿。
 */
const abortedRequestIds = new Set<string>();
/**
 * 当前 send 请求的 AbortController。
 * 右上角全局加载指示器由 pendingApiRequestsCount 驱动，只在 HTTP 请求 settle 时递减；
 * 中断时主动 abort 此连接，浏览器立即断开、promise 立即 reject，转圈随之停止。
 */
let sendAbortController: AbortController | null = null;
/** 本页发出过的 clientRequestId：agentSessionMessagesChanged 回声由 send 自身流程处理，不再重复同步 */
const localClientRequestIds = new Set<string>();
/** 回到前台时经对账确认服务端已完成的请求（id → 助手消息 id）：主动断开卡住的 HTTP 后按成功收尾 */
const recoveredSendRequests = new Map<string, string | null>();

/** 连接层失败（无 API 错误码：fetch 断开、网关返回非 JSON）或本地超时：服务端结果未知，须对账 */
function isSendOutcomeUnknownError(e: unknown): boolean {
	if (e == null || typeof e !== 'object') return true;
	const code = (e as { code?: unknown }).code;
	return typeof code !== 'string' || code === 'REQUEST_TIMEOUT';
}

type SendRequestStatus = { state: 'pending' | 'completed' | 'none'; assistantMessageId: string | null };

function fetchSendRequestStatus(clientRequestId: string): Promise<SendRequestStatus> {
	return (misskeyApi as unknown as (endpoint: string, data: Record<string, string>) => Promise<SendRequestStatus>)(
		'agents/messages/request-status',
		{ sessionId, clientRequestId },
	);
}

function waitUntilDocumentVisible(): Promise<void> {
	if (!window.document.hidden) return Promise.resolve();
	return new Promise(resolve => {
		const onChange = () => {
			if (window.document.hidden) return;
			window.document.removeEventListener('visibilitychange', onChange);
			resolve();
		};
		window.document.addEventListener('visibilitychange', onChange);
	});
}

const SEND_RECONCILE_POLL_MS = 2500;
/** 服务端单次 LLM 预算 120s × 多 Key 回退，留足余量 */
const SEND_RECONCILE_DEADLINE_MS = 6 * 60 * 1000;
const SEND_RECONCILE_MAX_STATUS_FAILURES = 6;

/**
 * 按 clientRequestId 向服务端核对一次 send 的真实结果。
 * 页面在后台时先等回到前台（后台网络常被系统挂起）；仍在生成则轮询至结束；
 * 用户期间点了中断返回 aborted；连状态都查不到时返回 unknown，交由原失败流程处理。
 */
async function reconcileSendOutcome(clientRequestId: string): Promise<{ state: 'completed'; assistantMessageId: string | null } | { state: 'none' | 'unknown' | 'aborted' }> {
	const deadline = Date.now() + SEND_RECONCILE_DEADLINE_MS;
	let statusFailures = 0;
	while (!isComponentUnmounted && Date.now() < deadline) {
		await waitUntilDocumentVisible();
		if (abortedRequestIds.has(clientRequestId)) return { state: 'aborted' };
		try {
			const res = await fetchSendRequestStatus(clientRequestId);
			if (res.state === 'completed') return { state: 'completed', assistantMessageId: res.assistantMessageId };
			if (res.state === 'none') return { state: 'none' };
			statusFailures = 0;
		} catch {
			if (++statusFailures >= SEND_RECONCILE_MAX_STATUS_FAILURES) return { state: 'unknown' };
		}
		await new Promise(r => window.setTimeout(r, SEND_RECONCILE_POLL_MS));
	}
	return { state: 'unknown' };
}

/** 对账确认服务端已完成：与正常成功路径一致地同步时间线、播放回复与刷新会话状态 */
async function applyRecoveredSendReply(assistantMessageId: string | null): Promise<void> {
	if (isComponentUnmounted) return;
	if (isPageActivated && !window.document.hidden) void markAgentSessionRead();
	try {
		const list = await loadInitialTimeline();
		const assistant = assistantMessageId != null ? list.find(m => m.id === assistantMessageId) : null;
		if (assistant != null) {
			liveArrivedMessageIds.add(assistant.id);
			await playSegmentedReply(assistant);
		}
	} catch {
		// 时间线拉取失败时保持现状，下次同步（重连/回到前台）会补齐
	}
	await loadSession();
	void loadAgentCreditBalance();
	if (session.value?.dialogueStyleId) scheduleCompressionOverviewAfterSidecar();
}

/** 回到前台时发送仍未返回：HTTP 可能已被系统挂起成半开连接，核对到服务端已完成就主动收尾 */
async function checkStalledSendOnResume(): Promise<void> {
	const reqId = currentClientRequestId;
	if (!sending.value || reqId == null || sendAbortController == null || recoveredSendRequests.has(reqId)) return;
	try {
		const res = await fetchSendRequestStatus(reqId);
		if (res.state !== 'completed' || currentClientRequestId !== reqId || sendAbortController == null) return;
		recoveredSendRequests.set(reqId, res.assistantMessageId);
		sendAbortController.abort();
	} catch {
		// 网络尚未恢复：交给原请求自身的成功/失败流程
	}
}

const segmentPlayback = ref<{
	token: number;
	messageId: string;
	segments: string[];
	visibleCount: number;
	completed: boolean;
	canceled: boolean;
} | null>(null);
let segmentPlaybackTimer: number | null = null;
let releaseSegmentDelay: (() => void) | null = null;
let segmentPlaybackToken = 0;

function playableSegmentsFor(content: string): string[] {
	if (session.value?.segmentedOutputEnabled !== true) return [];
	// 表演指令只服务桌宠：网页的逐气泡回放取段前先剥离，避免把指令当正文念出
	const segments = splitAgentMessageIntoSegments(stripAgentCueTokens(content));
	return segments.length > 1 ? segments : [];
}

function waitForSegmentDelay(ms: number, state: NonNullable<typeof segmentPlayback.value>): Promise<void> {
	const current = segmentPlayback.value;
	if (state.canceled || current == null || current.token !== state.token) return Promise.resolve();
	return new Promise(resolve => {
		let timerId: number | null = null;
		const release = () => {
			if (timerId != null) {
				window.clearTimeout(timerId);
			}
			if (segmentPlaybackTimer === timerId) {
				segmentPlaybackTimer = null;
			}
			if (releaseSegmentDelay === release) {
				releaseSegmentDelay = null;
			}
			resolve();
		};
		releaseSegmentDelay = release;
		timerId = window.setTimeout(release, ms);
		segmentPlaybackTimer = timerId;
	});
}

async function waitForSegmentRender() {
	await nextTick();
	await new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));
}

function finishSegmentPlayback(complete = true): boolean {
	const playback = segmentPlayback.value;
	if (playback == null) return false;
	playback.completed = complete;
	playback.canceled = !complete;
	releaseSegmentDelay?.();
	segmentPlayback.value = null;
	return true;
}

async function playSegmentedReply(message: AgentMsg, precomputedSegments?: string[]): Promise<boolean> {
	if (session.value?.segmentedOutputEnabled !== true) return true;
	const segments = precomputedSegments ?? playableSegmentsFor(message.content);
	if (segments.length <= 1) return true;
	// 后台标签页不做逐段回放：rAF 停发、定时器被节流会让播放冻结在半路，
	// 用户回到前台时看到的不是已完成的消息，而是还要逐段放完的陈旧动画
	if (window.document.hidden) return true;

	const state = {
		token: ++segmentPlaybackToken,
		messageId: message.id,
		segments,
		visibleCount: 1,
		completed: false,
		canceled: false,
	};
	// 播放中途切到后台：立即快进完成（清空回放状态即完整渲染），
	// 被 rAF 冻结的循环醒来后经 completed 检查自然退出，不再继续逐段播放
	const onVisibilityChange = () => {
		if (window.document.hidden && segmentPlayback.value?.token === state.token) finishSegmentPlayback();
	};
	window.document.addEventListener('visibilitychange', onVisibilityChange);
	try {
		segmentPlayback.value = state;
		void scrollToLatest().catch(() => {});
		await waitForSegmentRender();

		for (let i = 1; i < segments.length; i++) {
			if (state.completed) return true;
			let current = segmentPlayback.value;
			if (state.canceled || current == null || current.token !== state.token) {
				return false;
			}
			await waitForSegmentDelay(agentSegmentDelayMs(segments[i]!), state);
			if (state.completed) return true;
			current = segmentPlayback.value;
			if (state.canceled || current == null || current.token !== state.token) {
				return false;
			}
			current.visibleCount = i + 1;
			await waitForSegmentRender();
		}

		if (segmentPlayback.value?.token === state.token) segmentPlayback.value = null;
		return true;
	} catch (err) {
		console.error('[agents] segmented reply playback failed', err);
		if (segmentPlayback.value?.token === state.token) segmentPlayback.value = null;
		return true;
	} finally {
		window.document.removeEventListener('visibilitychange', onVisibilityChange);
	}
}

/** 与后端 send 中 safeAgentMemEveryNRounds 一致，用于在缺少 API 字段时推断是否应显示写入提示 */
function safeMemEveryNForHint(sessionVal: number | null | undefined, metaVal: unknown): number {
	const raw = sessionVal ?? (typeof metaVal === 'number' && Number.isFinite(metaVal) ? metaVal : null) ?? 1;
	const t = Math.trunc(Number(raw));
	if (!Number.isFinite(t)) return 1;
	return Math.max(1, Math.min(48, t));
}

async function previewPendingWorldbookMatches(text: string) {
	pendingWorldbookMatches.value = [];
	try {
		const rows = await callAgentApi(
			'agents/sessions/worldbook-match-preview' as Parameters<typeof misskeyApi>[0],
			{ sessionId, text, maxItems: 12 } as any,
		) as PendingWorldbookMatch[];
		pendingWorldbookMatches.value = Array.isArray(rows) ? rows : [];
	} catch {
		pendingWorldbookMatches.value = [];
	}
}

async function onFormSubmit(payload: { text: string; file: DriveFile | null }) {
	if (isReviewMode.value) return;
	if (editingMessage.value != null) {
		await saveEditingMessage(payload.text);
		return;
	}
	if (sending.value) return;
	stopReplyPendingPoll();
	const trimmed = payload.text.trim();
	if (!trimmed && payload.file == null) return;
	if (!session.value?.dialogueStyleId || sessionDialogueStyleUnavailable.value) {
		os.alert({
			type: sessionDialogueStyleUnavailable.value ? 'warning' : 'info',
			text: sessionDialogueStyleUnavailable.value
				? '当前对话风格已下架或不可用，请重新选择对话风格。'
				: i18n.ts._agents.needDialogueStyleBeforeSend,
		});
		tab.value = 'style';
		return;
	}

	const callCost = expectedCallCostForSession.value;
	if (callCost > 0) {
		try {
			const balRes = await misskeyApi('agents/credit-balance' as any, {}) as { creditBalance: number };
			if (balRes.creditBalance < callCost) {
				os.alert({ type: 'error', text: i18n.ts._agents.insufficientAgentCredit });
				return;
			}
		} catch {
			// 额度无法获取时不阻止发送，由服务端校验
		}
	}

	sending.value = true;
	let leaveSendingSpinner = false;
	const clientRequestId = crypto.randomUUID();
	currentClientRequestId = clientRequestId;
	localClientRequestIds.add(clientRequestId);
	// 发送时捕获：等待回复期间用户可能切换模型，失败弹窗须展示实际调用的那个
	const failureModelName = sessionModelNameForFailure();
	const failureVisionModelName = visionModelNameForFailure();
	// 持久化在途 ID（刷新后中断依赖）；若本请求因 AGENT_REPLY_PENDING 被拒，
	// 真正在途的是更早的请求，catch 里要用旧值恢复
	const previousPendingRequestId = getStoredPendingRequestId(sessionId);
	setStoredPendingRequestId(sessionId, clientRequestId);
	// 为本次 send 建立可取消的 HTTP 连接：中断时 abort 它，浏览器立即断开，
	// pendingApiRequestsCount 递减，右上角全局加载转圈随之停止。
	sendAbortController?.abort();
	sendAbortController = new AbortController();
	const sendSignal = sendAbortController.signal;
	// 在异步世界书预览前先插入乐观气泡：若用户在预览期间点中断，onAbortRequest 可立即据此回填刚提交的草稿，
	// 不会误将上一条已发送用户消息当作回滚目标
	const optimisticId = OPTIMISTIC_MESSAGE_ID_PREFIX + crypto.randomUUID();
	const userCreatedAt = new Date().toISOString();
	messages.value.unshift({
		id: optimisticId,
		role: 'user',
		content: trimmed,
		createdAt: userCreatedAt,
		file: payload.file,
	});

	try {
		await previewPendingWorldbookMatches(trimmed);
		if (abortedRequestIds.has(clientRequestId)) {
			abortedRequestIds.delete(clientRequestId);
			messages.value = messages.value.filter(m => m.id !== optimisticId);
			if (getStoredPendingRequestId(sessionId) === clientRequestId) {
				setStoredPendingRequestId(sessionId, previousPendingRequestId);
			}
			return;
		}
		const res = await misskeyApi('agents/messages/send', { sessionId, text: trimmed, fileId: payload.file?.id ?? null, clientRequestId } as any, undefined, sendSignal) as {
			userMessageId: string | null;
			assistantMessageId: string | null;
			userImageRecognitionStatus?: 'succeeded' | 'failed' | null;
			userImageRecognitionDescription?: string | null;
			assistantText: string;
			compressionLlmPending?: boolean;
			compressionStickiesBaselineCount?: number;
			compressionStickiesBaselineMaxUpdatedAt?: string | null;
			proactiveScheduleControlFailed?: boolean;
			proactiveScheduleActionTypes?: ('create' | 'update' | 'cancel')[];
			aborted?: boolean;
			auditBlocked?: boolean;
			auditBlockCode?: string | null;
			auditCategory?: string | null;
			auditReason?: string | null;
		};
		// 兜底守卫：用户已中断此请求。无论后端迟到地返回什么（哪怕正常成功结果），
		// 都忽略——不渲染任何气泡、不回填草稿，避免被中断的消息“突然出现”。
		if (abortedRequestIds.has(clientRequestId)) {
			abortedRequestIds.delete(clientRequestId);
			messages.value = messages.value.filter(m => m.id !== optimisticId);
			return;
		}
		if (res.auditBlocked === true) {
			messages.value = messages.value.filter(m => m.id !== optimisticId);
			formRef.value?.restoreDraft(trimmed, payload.file ?? null);
			void loadAgentCreditBalance();
			showAgentAuditFeedback({
				title: 'AI 回复未通过外审',
				guide: '本次回复已被拦截，不会写入会话。你发送的内容已恢复到输入框。',
				blockCode: res.auditBlockCode,
				category: res.auditCategory,
				reason: res.auditReason,
			});
			return;
		}
		if (res.aborted === true || !res.userMessageId) {
			// 服务端已回滚用户消息，回填文本到输入框
			messages.value = messages.value.filter(m => m.id !== optimisticId);
			formRef.value?.restoreDraft(trimmed, payload.file ?? null);
			return;
		}
		// 与私信一致：用户已在本页收到回复，立即清未读标记，避免 3 秒延迟事件误触发声音/徽标；
		// 若用户在等待回复期间已离开本页（如点击返回，组件被 KeepAlive 缓存仅 deactivate），则没有看到回复，不清未读，让列表正常点亮
		if (isPageActivated && !isComponentUnmounted) void markAgentSessionRead();
		const assistantCreatedAt = new Date().toISOString();
		const withoutOpt = messages.value.filter(m => m.id !== optimisticId);
		const userMsg: AgentMsg = {
			id: res.userMessageId,
			role: 'user',
			content: trimmed,
			createdAt: userCreatedAt,
			file: payload.file,
			imageRecognitionStatus: res.userImageRecognitionStatus ?? null,
			imageRecognitionDescription: res.userImageRecognitionDescription ?? null,
		};
		if (res.assistantMessageId) {
			const asstMsg: AgentMsg = {
				id: res.assistantMessageId,
				role: 'assistant',
				content: res.assistantText,
				createdAt: assistantCreatedAt,
				proactiveScheduleActionTypes: res.proactiveScheduleActionTypes ?? [],
				proactiveScheduleControlFailed: res.proactiveScheduleControlFailed === true,
			};
			const segments = playableSegmentsFor(asstMsg.content);
			messages.value = [asstMsg, userMsg, ...withoutOpt];
			liveArrivedMessageIds.add(asstMsg.id);
			const playbackCompleted = await playSegmentedReply(asstMsg, segments);
			if (!playbackCompleted) return;
		} else {
			messages.value = [userMsg, ...withoutOpt];
		}
		if (res.compressionLlmPending === true) {
			startCompressionLlmProgressPoll(
				typeof res.compressionStickiesBaselineCount === 'number' ? res.compressionStickiesBaselineCount : 0,
				typeof res.compressionStickiesBaselineMaxUpdatedAt === 'string' ? res.compressionStickiesBaselineMaxUpdatedAt : null,
			);
		}
		if (res.proactiveScheduleControlFailed === true) {
			await os.alert({ type: 'warning', text: i18n.ts._agents.proactiveScheduleSettingFailed });
		}
		await loadSession();
		void loadAgentCreditBalance();
		if (session.value?.dialogueStyleId) {
			scheduleCompressionOverviewAfterSidecar();
		}
	} catch (e) {
		// 兜底守卫：用户已中断此请求。迟到的任何错误都忽略——
		// 不弹错、不回填草稿、不触发回复轮询。
		if (abortedRequestIds.has(clientRequestId)) {
			abortedRequestIds.delete(clientRequestId);
			messages.value = messages.value.filter(m => m.id !== optimisticId);
			return;
		}
		// 回到前台对账确认已完成、由本页主动断开的卡住连接：按成功收尾
		if (recoveredSendRequests.has(clientRequestId)) {
			const assistantMessageId = recoveredSendRequests.get(clientRequestId) ?? null;
			messages.value = messages.value.filter(m => m.id !== optimisticId);
			await applyRecoveredSendReply(assistantMessageId);
			return;
		}
		// 用户主动中断导致 fetch 被 abort 时抛 AbortError：静默处理，
		// 不弹错、不回填草稿（中断是用户明确的意图）。
		if (e instanceof DOMException && e.name === 'AbortError') {
			return;
		}
		// 连接层失败（App 切后台被系统断网、网关超时等）不代表服务端失败：先按 clientRequestId 对账，
		// 服务端已生成回复时按成功处理，避免「报错但刷新后其实已回复」
		if (isSendOutcomeUnknownError(e)) {
			const outcome = await reconcileSendOutcome(clientRequestId);
			// 对账期间已离开本页：结果由会话列表未读与下次进入时的时间线体现，不在已卸载页面弹窗
			if (isComponentUnmounted) return;
			if (outcome.state === 'aborted') {
				abortedRequestIds.delete(clientRequestId);
				messages.value = messages.value.filter(m => m.id !== optimisticId);
				return;
			}
			if (outcome.state === 'completed') {
				messages.value = messages.value.filter(m => m.id !== optimisticId);
				await applyRecoveredSendReply(outcome.assistantMessageId);
				return;
			}
		}
		const isAborted = e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENTS_LLM_ABORTED';
		// 中断或失败时均移除乐观气泡
		messages.value = messages.value.filter(m => m.id !== optimisticId);
		if (isAgentReplyPendingError(e)) {
			os.toast(i18n.ts._agents.replyStillGenerating);
			leaveSendingSpinner = true;
			startReplyPendingPoll();
			// 本请求被拒未注册到服务端：在途的仍是更早的请求，恢复其 ID 供中断使用
			setStoredPendingRequestId(sessionId, previousPendingRequestId);
		} else if (isAborted) {
			// 服务端已回滚用户消息，回填文本到输入框
			formRef.value?.restoreDraft(trimmed, payload.file ?? null);
		} else {
			formRef.value?.restoreDraft(trimmed, payload.file ?? null);
			try {
				await loadInitialTimeline();
			} catch {
				// ignore secondary failure
			}
			if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_DIALOGUE_STYLE_REQUIRED') {
				os.alert({ type: 'info', text: i18n.ts._agents.needDialogueStyleBeforeSend });
				tab.value = 'style';
			} else if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'STYLE_NOT_AVAILABLE') {
				// 会话引用的文风已被作者下架或删除：服务端已清空会话的 dialogueStyleId，
				// 这里同步本地状态回到「未选择文风」，提示用户重新选择；不走模型失败弹窗。
				if (session.value) session.value.dialogueStyleId = null;
				selectedStyleId.value = '';
				await refreshContextWindow();
				os.alert({ type: 'info', text: '该会话使用的文风已从广场下架或已被作者删除，请重新选择文风后再发送。' });
				tab.value = 'style';
			} else if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_INSUFFICIENT_CREDIT') {
				os.alert({ type: 'error', text: i18n.ts._agents.insufficientAgentCredit });
			} else if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_VISION_INSUFFICIENT_CREDIT') {
				// 识图费用不足与对话费用不足同一口径，直接提示余额不足
				os.alert({ type: 'error', text: i18n.ts._agents.insufficientAgentCredit });
			} else if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_TOO_MANY_INFLIGHT_CALLS') {
				// 并发在途调用达到上限：并非模型故障，不走模型失败反馈，提示稍后再发
				os.alert({ type: 'warning', text: AGENT_TOO_MANY_INFLIGHT_TEXT });
			} else if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_VISION_NOT_CONFIGURED') {
				// 会话未选择识图模型且全站无任何可用识图模型（或选中的已下架且无默认可回退）。
				// 后端已对下架/失效的选择自动回退默认模型，走到这里说明无可回退对象，
				// 重试无意义：引用户去「模型」页重新选择识图模型。
				modelKind.value = 'vision';
				tab.value = 'model';
				showAgentModelFailureFeedback({
					...agentModelFailureFromError(e),
					title: i18n.ts._agents.modelFailureTitleVisionNotConfigured,
					guide: i18n.ts._agents.modelFailureGuideVisionNotConfigured,
					reason: null,
					modelName: failureVisionModelName,
				});
			} else if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_VISION_DISABLED') {
				// 选中的识图模型已被管理员停用：停用不回退默认模型，须用户改选其他识图模型
				modelKind.value = 'vision';
				tab.value = 'model';
				showAgentModelFailureFeedback({
					...agentModelFailureFromError(e),
					title: i18n.ts._agents.modelFailureTitleVisionDisabled,
					guide: i18n.ts._agents.modelFailureGuideVisionDisabled,
					reason: null,
					modelName: failureVisionModelName,
				});
			} else if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENTS_MODEL_UNAVAILABLE') {
				// 已下架模型不允许静默切默认模型：明确要求用户在模型 tab 重新选择。
				selectedModelId.value = '';
				modelKind.value = 'chat';
				tab.value = 'model';
				showAgentModelFailureFeedback({
					...agentModelFailureFromError(e),
					title: i18n.ts._agents.modelFailureTitleUnavailable,
					guide: i18n.ts._agents.modelFailureGuideUnavailable,
					reason: i18n.ts._agents.sessionModelUnavailable,
					modelName: failureModelName,
				});
			} else {
				showAgentModelFailureFeedback({ ...agentModelFailureFromError(e), modelName: failureModelName }, () => {
					// 重试走表单自身的 submit：与手动再次发送完全一致（含清空草稿、附件一并重发）
					formRef.value?.setText(trimmed);
					formRef.value?.setAttachment(payload.file ?? null);
					formRef.value?.submit();
				});
			}
		}
	} finally {
		// 仅当本请求仍是「当前请求」时才复位全局状态：
		// 避免看门狗提前复位后，旧请求慢速 settle 时误清已发起的新请求状态。
		// 正常路径下 currentClientRequestId 恒等于 clientRequestId，行为与原先完全一致。
		if (currentClientRequestId === clientRequestId) {
			currentClientRequestId = null;
			if (!leaveSendingSpinner) {
				sending.value = false;
				// 请求已落定（成功/中断/失败），服务端不再有对应的在途生成，清掉持久化 ID。
				// leaveSendingSpinner 时在途的是更早的请求，其 ID 已在 catch 中恢复，不得覆盖。
				setStoredPendingRequestId(sessionId, null);
			}
		}
		if (sendAbortController?.signal === sendSignal) {
			sendAbortController = null;
		}
		recoveredSendRequests.delete(clientRequestId);
		if (currentClientRequestId === clientRequestId || currentClientRequestId == null) {
			pendingWorldbookMatches.value = [];
		}
	}
}

function nullableNumberInput(v: string): number | null {
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
}

const AGENT_TOO_MANY_INFLIGHT_TEXT = '当前有多个请求正在处理，请等待其完成后再试。';

function formatAgentImageError(err: unknown): string {
	const code = err != null && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
	const diagnostic = err != null && typeof err === 'object' && typeof (err as { info?: { diagnostic?: unknown } }).info?.diagnostic === 'string'
		? (err as { info: { diagnostic: string } }).info.diagnostic
		: null;
	let message: string;
	switch (code) {
		case 'AGENT_IMAGE_MODEL_UNAVAILABLE':
		case 'NO_SUCH_AGENT_IMAGE_MODEL':
			message = '所选生图模型已下架，请重新选择后再试。';
			break;
		case 'AGENT_IMAGE_DISABLED':
			message = '生图功能未开启。';
			break;
		case 'AGENT_IMAGE_NOT_CONFIGURED':
			message = '生图功能尚未配置。';
			break;
		case 'AGENT_IMAGE_NO_FREE_DRIVE_SPACE':
			message = i18n.ts._agents.agentImageErrorNoSpace;
			break;
		case 'AGENT_IMAGE_MAX_FILE_SIZE_EXCEEDED':
			message = i18n.ts._agents.agentImageErrorMaxSize;
			break;
		case 'AGENT_IMAGE_UNALLOWED_FILE_TYPE':
			message = i18n.ts._agents.agentImageErrorUnallowedType;
			break;
		case 'AGENT_IMAGE_INSUFFICIENT_CREDIT':
			message = i18n.ts._agents.agentImageErrorInsufficientCredit;
			break;
		case 'AGENT_TOO_MANY_INFLIGHT_CALLS':
			message = AGENT_TOO_MANY_INFLIGHT_TEXT;
			break;
		default:
			message = formatApiError(err);
	}
	return diagnostic ? `${message}\n${diagnostic}` : message;
}

async function generateAgentImage() {
	// 审查模式禁止测试生图：会以管理员身份扣费并写入管理员的网盘
	if (isReviewMode.value) return;
	const tag = drawTag.value.trim();
	if (!tag || drawGenerating.value) return;
	if (drawImageModelId.value === '') {
		os.alert({ type: 'info', text: '请先选择生图模型。' });
		return;
	}
	drawGenerating.value = true;
	drawLastUrl.value = null;
	drawLastFile.value = null;
	try {
		// 生成前确保配置已落库（含仍在防抖等待的更改）
		const saved = await flushDrawSettingsSave();
		if (!saved) return;
		const res = await misskeyApi(
			'agents/images/generate' as Parameters<typeof misskeyApi>[0],
			{
				sessionId,
				tag,
				size: drawSize.value,
			} as any,
		) as { fileId: string; url: string; file: DriveFile };
		drawLastUrl.value = res.url;
		drawLastFile.value = res.file;
		void loadAgentCreditBalance();
		os.toast('生图完成，已保存到网盘');
	} catch (e) {
		if (e != null && typeof e === 'object' && (e as { code?: string }).code === 'AGENT_IMAGE_PROMPT_AUDIT_BLOCKED') {
			showAgentAuditFeedback({
				title: '测试生图提示词未通过外审',
				guide: '图片尚未生成，也不会扣除生图调用费用。',
				...agentAuditFeedbackFromError(e),
			});
		} else {
			os.alert({ type: 'error', text: formatAgentImageError(e) });
		}
	} finally {
		drawGenerating.value = false;
	}
}

async function onAbortRequest() {
	const sess = session.value;
	if (!sending.value || !sess) return;

	const playback = segmentPlayback.value;
	if (playback) {
		finishSegmentPlayback();
		currentClientRequestId = null;
		// 播放中断时 send 的 finally 会因 currentClientRequestId 已被清空而跳过清理，这里补上
		setStoredPendingRequestId(sessionId, null);
		sending.value = false;
		return;
	}

	// 刷新后 currentClientRequestId 已丢失：从 localStorage 恢复刷新前发出的在途 ID，
	// 让中断依旧能真正终止服务端生成（未恢复到时才退化为仅停止本地轮询）
	const reqId = currentClientRequestId ?? getStoredPendingRequestId(sess.id);
	if (!reqId) {
		// 无 clientRequestId 的两种残留路径：
		//  (a) 会话的生成由其它端（或主动消息等）触发，本页从未持有其 clientRequestId；
		//  (b) 发送遭遇 AGENT_REPLY_PENDING 后转入回复轮询，且存储中亦无在途 ID。
		// 此时无法调用 abort 端点；若不止血，X 按钮会静默失效、sending 永久为 true（死锁）。
		stopReplyPendingPoll();
		sending.value = false;
		// 同步后端 pending 状态，避免前端已复位但后端仍标记为生成中
		if (sess.agentReplyPending) {
			sess.agentReplyPending = false;
		}
		return;
	}

	// 立即标记为已中断：无论后端 abort 是否及时生效，原 send 请求迟到 settle 时
	// 都会被 onFormSubmit 的兜底守卫拦截，不会再渲染气泡。
	abortedRequestIds.add(reqId);

	// 回滚目标：未刷新时是乐观气泡；刷新后乐观气泡已不存在，在途生成由服务端
	// 已入库的最新用户消息触发，abort 成功后该消息会被服务端回滚删除
	const optimisticMsg = messages.value.find(m => m.id.startsWith(OPTIMISTIC_MESSAGE_ID_PREFIX) && m.role === 'user') ?? null;
	const rollbackMsg = optimisticMsg ?? (messages.value.find(m => m.role === 'user') ?? null);

	if (optimisticMsg != null) {
		// 中断即回滚：被中断的用户消息会被服务端撤销，这里先把内容（含附件）回填
		// 到输入框，让用户可以修改后重新发送。必须在下方 await 之前同步完成：
		// 否则旧 send 请求若抢先 settle 并移除乐观气泡，文本将无处可寻。
		if (optimisticMsg.content || optimisticMsg.file != null) formRef.value?.restoreDraft(optimisticMsg.content, optimisticMsg.file ?? null);
	}

	let serverAborted = true;
	try {
		const res = await misskeyApi(
			'agents/messages/abort' as Parameters<typeof misskeyApi>[0],
			{ sessionId: sess.id, clientRequestId: reqId } as any,
		) as { aborted?: boolean };
		serverAborted = res.aborted !== false;
	} catch {
		// 中断请求本身失败时静默处理（服务端可能已经完成了）
	}

	if (serverAborted) {
		// 已真正终止：停掉刷新场景的 pending 轮询（否则 2.5s 后还会无谓地重拉时间线）；
		// aborted=false 时生成其实已结束，保留轮询让它自然收尾（补拉回复、清存储 ID）
		stopReplyPendingPoll();
		setStoredPendingRequestId(sessionId, null);
		// 刷新后场景：服务端确认回滚后才回填并移除气泡。若 aborted=false，说明服务端
		// 已无此在途请求（生成已结束），消息应保留、内容不回填，避免气泡与输入框重复
		if (optimisticMsg == null && rollbackMsg != null) {
			if (rollbackMsg.content || rollbackMsg.file != null) formRef.value?.restoreDraft(rollbackMsg.content, rollbackMsg.file ?? null);
			messages.value = messages.value.filter(m => m.id !== rollbackMsg.id);
		}
	}

	// 真正取消 send 的 HTTP 连接：浏览器立即断开，pendingApiRequestsCount 递减，
	// 右上角全局加载转圈随之停止；onFormSubmit 将收到 AbortError 并被静默处理。
	if (sendAbortController && !sendAbortController.signal.aborted) {
		sendAbortController.abort();
	}

	// abort 成功或失败后均移除乐观气泡（若仍存在），避免残留
	messages.value = messages.value.filter(m => !m.id.startsWith(OPTIMISTIC_MESSAGE_ID_PREFIX));

	// 立即复位状态，让用户能马上发新消息。
	// 原 send 请求的 finally 块会检查 currentClientRequestId === clientRequestId，
	// 由于此处已清空，旧请求的 finally 不会误清新请求的状态。
	if (currentClientRequestId === reqId) {
		currentClientRequestId = null;
	}
	sending.value = false;
	// 同步后端 pending 状态，确保前端立即允许发新消息
	if (sess.agentReplyPending) {
		sess.agentReplyPending = false;
	}
}
</script>

<style lang="scss" module>
.transition_x_move,
.transition_x_enterActive,
.transition_x_leaveActive {
	transition: opacity 0.2s cubic-bezier(0,.5,.5,1), transform 0.2s cubic-bezier(0,.5,.5,1) !important;
}
.transition_x_enterFrom,
.transition_x_leaveTo {
	opacity: 0;
	transform: translateY(80px);
}
.transition_x_leaveActive {
	position: absolute;
}

.chatSpacer {
	position: relative;
}

.unpublishedCharTag {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 10px;
	padding: 5px 12px;
	border-radius: 999px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-warn, #f59e0b) 28%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-warn, #f59e0b) 8%, var(--MI_THEME-panel));
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.82em;
	line-height: 1.4;

	> i {
		color: var(--MI_THEME-warn, #f59e0b);
		font-size: 1em;
	}
}

.worldbookHitHint {
	position: fixed;
	top: 216px;
	right: clamp(16px, 21vw, 440px);
	z-index: 3;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 3px;
	width: 42px;
	height: 34px;
	border-radius: 999px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-accent) 36%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, var(--MI_THEME-accent));
	color: var(--MI_THEME-accent);
	font-size: 0.88rem;
	font-weight: 800;
	box-shadow: 0 8px 24px color-mix(in srgb, #000 24%, transparent);
	outline: none;
	cursor: help;
}

.worldbookHitTooltip {
	position: absolute;
	top: 42px;
	right: 0;
	width: min(320px, calc(100vw - 32px));
	max-height: 320px;
	overflow: auto;
	padding: 12px;
	border-radius: var(--MI-radius);
	border: solid 1px var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 96%, #000);
	color: var(--MI_THEME-fg);
	box-shadow: 0 14px 38px color-mix(in srgb, #000 32%, transparent);
	opacity: 0;
	pointer-events: none;
	transform: translateY(-4px);
	transition: opacity 0.15s ease, transform 0.15s ease;
}

.worldbookHitHint:focus-visible .worldbookHitTooltip,
.worldbookHitHintActive .worldbookHitTooltip {
	opacity: 1;
	pointer-events: auto;
	transform: translateY(0);
}

.worldbookHitTitle {
	font-size: 0.86rem;
	font-weight: 800;
	margin-bottom: 8px;
}

.worldbookHitItem {
	padding: 8px 0;
	border-top: solid 1px var(--MI_THEME-divider);

	&:first-of-type {
		border-top: none;
		padding-top: 0;
	}
}

.worldbookHitName {
	font-weight: 800;
	line-height: 1.35;
}

.worldbookHitMeta {
	margin-top: 3px;
	font-size: 0.8rem;
	line-height: 1.4;
	color: var(--MI_THEME-fgTransparentWeak);
	word-break: break-word;
}

/* 会话审查模式横幅：管理员视角提示，常驻各 tab 顶部 */
.reviewBanner {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 14px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 10px;
	font-size: 0.9em;
}

.reviewBannerIcon {
	flex-shrink: 0;
	font-size: 1.15em;
	color: var(--MI_THEME-accent);
}

.reviewBannerBody {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px 10px;
}

.reviewBannerTitle {
	font-weight: 700;
	white-space: nowrap;
}

.reviewBannerOwner {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	height: 24px;
	padding: 0 9px 0 2px;
	border-radius: 999px;
	font-size: 0.85em;
	font-weight: 700;
	color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 10%, transparent);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-accent) 24%, var(--MI_THEME-divider));
}

.reviewBannerAvatar {
	flex-shrink: 0;
	width: 20px;
	height: 20px;
}

.reviewBannerDesc {
	color: var(--MI_THEME-fgTransparentWeak);
}

.reviewBannerBanned {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-height: 24px;
	padding: 2px 9px;
	border-radius: 999px;
	font-size: 0.85em;
	font-weight: 700;
	color: var(--MI_THEME-error);
	background: color-mix(in srgb, var(--MI_THEME-error) 10%, transparent);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-error) 24%, var(--MI_THEME-divider));
}

/* 会话封禁专用页：系统公告/平台处置风格，严肃端庄 */
.bannedRoot {
	min-height: 100cqh;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 24px 16px;
	box-sizing: border-box;
}

.bannedCard {
	width: 100%;
	max-width: 560px;
	padding: 40px 32px 32px;
	box-sizing: border-box;
	text-align: center;
	background: var(--MI_THEME-panel);
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 12px;
}

.bannedIcon {
	width: 64px;
	height: 64px;
	margin: 0 auto 20px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	font-size: 1.9em;
	color: var(--MI_THEME-error);
	background: color-mix(in srgb, var(--MI_THEME-error) 12%, transparent);
}

.bannedTitle {
	margin: 0 0 12px;
	font-size: 1.35em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.bannedDesc {
	margin: 0 0 24px;
	font-size: 0.92em;
	line-height: 1.7;
	color: var(--MI_THEME-fgTransparentWeak);
}

.bannedReasonBlock {
	margin: 0 0 28px;
	padding: 14px 16px;
	text-align: left;
	background: var(--MI_THEME-bg);
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 8px;
}

.bannedReasonLabel {
	margin-bottom: 6px;
	font-size: 0.78em;
	font-weight: 600;
	letter-spacing: 0.05em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.bannedReasonText {
	font-size: 0.92em;
	line-height: 1.7;
	color: var(--MI_THEME-fg);
	word-break: break-word;
	white-space: pre-wrap;
}

.bannedActions {
	display: flex;
	align-items: center;
	justify-content: center;
	flex-wrap: wrap;
	gap: 12px;
}

.footer {
	width: 100%;
	padding-top: 8px;
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: 0.5em;
}

.composeStyleHint {
	margin: 0 auto;
	width: 100%;
	max-width: var(--agent-control-content-max-width, 700px);
	box-sizing: border-box;
	font-size: 0.9em;
	line-height: 1.5;
	white-space: normal;
}

.form {
	margin: 0 auto;
	width: 100%;
	max-width: var(--agent-control-content-max-width, 700px);
	box-sizing: border-box;
	min-width: 0;
}

.more {
	margin: 0 auto;
}

.contextWindowDivider {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.65em;
	width: 100%;
	max-width: var(--agent-control-content-max-width, 700px);
	margin: 0.35em auto;
	padding: 0 0.25em;
	box-sizing: border-box;
}

.contextWindowLine {
	flex: 1;
	height: 0;
	border-top: 1px dashed var(--MI_THEME-divider);
	opacity: 0.85;
	min-width: 1em;
}

.contextWindowLabel {
	flex-shrink: 0;
	font-size: 0.78em;
	font-weight: 600;
	letter-spacing: 0.02em;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: nowrap;
}

.contextWindowDividerHighlight {
	animation: agentContextDividerHighlight 1.2s ease-in-out 1;
}

@container (max-width: 820px) {
	.worldbookHitHint {
		top: 76px;
		right: 16px;
	}
}

@keyframes agentContextDividerHighlight {
	0%, 100% {
		filter: none;
	}
	40%, 60% {
		filter: drop-shadow(0 0 6px color-mix(in srgb, var(--MI_THEME-accent) 55%, transparent));
	}
}

.memPage {
	width: 100%;
	max-width: min(100%, var(--agent-control-content-max-width, 720px));
	margin-inline: auto;
	padding-bottom: 0.15em;
}

/* 记忆 tab 分区卡片：统一 Misskey 面板风格（图标 + 标题 + 说明） */
.memSection {
	display: flex;
	flex-direction: column;
	gap: 0.75em;
	padding: 0.95em 1.05em;
	border-radius: 12px;
}

.memSectionHead {
	display: flex;
	align-items: center;
	gap: 0.55em;
	padding-bottom: 0.6em;
	border-bottom: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 70%, transparent);
}

.memSectionIcon {
	flex-shrink: 0;
	font-size: 1.1em;
	color: var(--MI_THEME-accent);
}

.memSectionHeadText {
	display: flex;
	flex-direction: column;
	gap: 0.1em;
	min-width: 0;
	flex: 1;
}

.memSectionTitle {
	font-weight: 700;
	font-size: 0.95em;
	line-height: 1.3;
}

.memSectionCaption {
	font-size: 0.78em;
	line-height: 1.4;
	color: var(--MI_THEME-fgTransparentWeak);
}

.memSectionHeadBtn {
	flex-shrink: 0;
	padding: 0.35em;
	border-radius: 6px;
	color: var(--MI_THEME-fgTransparentWeak);
	transition: color 0.12s ease;
	@media (hover: hover) {
		&:hover { color: var(--MI_THEME-accent); }
	}
}

.memPorterPanel {
	padding: 1em 1.1em;
	border-radius: 12px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-divider));
	background: linear-gradient(160deg, color-mix(in srgb, var(--MI_THEME-accent) 6.5%, var(--MI_THEME-panel)), var(--MI_THEME-panel));
	box-shadow: 0 1px 2px color-mix(in srgb, var(--MI_THEME-fg) 3.5%, transparent);
}

.memNodesList {
	gap: 12px;
}

.dateDivider {
	display: flex;
	font-size: 85%;
	align-items: center;
	justify-content: center;
	gap: 0.5em;
	opacity: 0.75;
	border: solid 0.5px var(--MI_THEME-divider);
	border-radius: 999px;
	width: fit-content;
	padding: 0.5em 1em;
	margin: 0 auto;
}

.settingLabel {
	display: block;
	font-size: 0.88em;
	opacity: 0.85;
}

.settingTitleRow {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.75em;
}

.settingHero {
	padding: 0.9em 1.05em;
	border-radius: 12px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-accent) 16%, var(--MI_THEME-divider));
	background: linear-gradient(145deg, color-mix(in srgb, var(--MI_THEME-accent) 11%, var(--MI_THEME-panel)), var(--MI_THEME-panel));
	box-shadow: 0 1px 2px color-mix(in srgb, var(--MI_THEME-fg) 3%, transparent);
}

.memProviderSaveRow {
	margin-top: 0.85em;
}

.memProviderDesc {
	margin: 0.4em 0 0;
	font-size: 0.82em;
	line-height: 1.45;
	color: var(--MI_THEME-fgTransparentWeak);
}

.settingValue {
	font-size: 0.9em;
	font-weight: 700;
	color: var(--MI_THEME-accent);
	max-width: 65%;
	text-align: end;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.settingValueWarn {
	color: var(--MI_THEME-warn, #f59e0b);
}

.selectCardList {
	display: grid;
	gap: 0.75em;
}

/* 模型 tab 分组胶囊：单行横向滚动 */
.modelGroupTabs {
	display: flex;
	gap: 0.4em;
	overflow-x: auto;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

/* 模型 tab 工具栏：切换、搜索、排序固定一行；吸顶便于长列表里随时改条件 */
.modelToolbar {
	position: sticky;
	top: var(--MI-stickyTop, 0px);
	z-index: 2;
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 0;
	background: var(--MI_THEME-bg);
}

.modelKindSeg {
	display: inline-flex;
	flex-shrink: 0;
	padding: 3px;
	border-radius: 999px;
	background: var(--MI_THEME-panel);
}

.modelKindSegItem {
	padding: 6px 12px;
	border-radius: 999px;
	font-size: 0.88em;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.modelKindSegItemActive {
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	font-weight: 600;

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

.modelSearchInput {
	flex: 1 1 0;
	min-width: 0;
}

.modelSortBtn {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: 5px;
	height: 36px;
	padding: 0 8px;
	border-radius: 8px;
	font-size: 0.88em;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover {
		color: var(--MI_THEME-fg);
		background: var(--MI_THEME-panelHighlight);
	}
}

.modelSortBtnActive {
	color: var(--MI_THEME-accent);

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

.usageWindowSeg {
	display: inline-flex;
	flex-shrink: 0;
	padding: 3px;
	border-radius: 999px;
	background: var(--MI_THEME-panel);
	border: solid 1px var(--MI_THEME-divider);
}

.usageWindowSegItem {
	padding: 4px 9px;
	border-radius: 999px;
	font-size: 0.82em;
	white-space: nowrap;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover {
		color: var(--MI_THEME-fg);
	}
}

.usageWindowSegItemActive {
	color: var(--MI_THEME-accent);
	background: var(--MI_THEME-accentedBg);
	font-weight: 600;

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

.modelFilterChips {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 0.4em;
}

.modelFilterChip {
	display: inline-flex;
	align-items: center;
	padding: 0.26em 0.72em;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: 0.84em;
	white-space: nowrap;
	transition: border-color 0.15s, background 0.15s, color 0.15s;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
	}
}

.modelFilterChipActive {
	border-color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.modelFilterResetBtn {
	margin-left: 0.2em;
	font-size: 0.84em;
}

.drawToolbar {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.modelMetaLine {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 14px;
	margin-top: -4px;
	padding: 0 2px;
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
	font-variant-numeric: tabular-nums;
}

.modelReportBtn {
	margin-left: auto;
	color: var(--MI_THEME-fgTransparentWeak);

	&:hover {
		color: var(--MI_THEME-accent);
	}
}

@container (max-width: 450px) {
	.modelSortBtnLabel {
		display: none;
	}

	.modelSortBtn {
		width: 36px;
		justify-content: center;
		padding: 0;
	}
}

.drawFieldRow {
	display: flex;
	align-items: center;
	gap: 0.5em;
}

.drawFieldAction {
	margin-left: auto;
	flex-shrink: 0;
}

.modelGroupTab {
	display: inline-flex;
	align-items: center;
	gap: 0.45em;
	padding: 0.32em 0.8em;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: 0.9em;
	cursor: pointer;
	transition: border-color 0.15s, background 0.15s;

	&:hover {
		border-color: color-mix(in srgb, var(--MI_THEME-accent) 45%, var(--MI_THEME-divider));
	}
}

.modelGroupTabActive {
	border-color: var(--MI_THEME-accent);
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
	font-weight: 600;
}

.modelGroupTabLabel {
	white-space: nowrap;
}

.modelGroupTabCount {
	padding: 0 0.45em;
	border-radius: 999px;
	font-size: 0.82em;
	line-height: 1.5;
	background: color-mix(in srgb, var(--MI_THEME-fg) 12%, transparent);
	opacity: 0.75;
}

/* 对话风格空状态引导 */
.styleEmpty {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 0.9em;
	padding: 1.6em 1.2em;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 12px;
	text-align: center;
}

.styleEmptyTitle {
	font-size: 1.05em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
}

.styleEmptyDesc {
	margin: 0;
	max-width: 34em;
	font-size: 0.88em;
	line-height: 1.6;
	color: var(--MI_THEME-fgTransparentWeak);
}

.styleEmptyWays {
	display: flex;
	flex-direction: column;
	gap: 0.5em;
	width: 100%;
	max-width: 26em;
	text-align: start;
}

.styleEmptyWay {
	display: flex;
	align-items: flex-start;
	gap: 0.6em;
	font-size: 0.88em;
	line-height: 1.5;
	color: var(--MI_THEME-fg);
}

.styleEmptyWayIcon {
	flex-shrink: 0;
	margin-top: 0.15em;
	color: var(--MI_THEME-accent);
}

.selectCard {
	border: solid 1px var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	background: linear-gradient(155deg, color-mix(in srgb, var(--MI_THEME-panel) 88%, transparent), var(--MI_THEME-panel));
	transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;
}

.selectCardActive {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 60%, var(--MI_THEME-divider));
	box-shadow: 0 0 0 1px color-mix(in srgb, var(--MI_THEME-accent) 28%, transparent), 0 10px 24px rgba(0, 0, 0, 0.08);
	transform: translateY(-1px);
}

.selectCardMain {
	padding: 0.9em 1em;
	display: flex;
	flex-direction: column;
	gap: 0.75em;
}

.selectCardHead {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 0.75em;
}

.selectCardTitleWrap {
	min-width: 0;
}

.selectCardTitle {
	font-size: 1em;
	font-weight: 700;
	line-height: 1.3;
	word-break: break-word;
}

.selectCardSub {
	display: flex;
	flex-wrap: wrap;
	gap: 0.35em;
	margin-top: 0.35em;
}

.selectCardDesc {
	margin: 0;
	opacity: 0.86;
	line-height: 1.5;
	white-space: pre-wrap;
	word-break: break-word;
	padding: 0.55em 0.7em;
	border-radius: calc(var(--MI-radius) * 0.75);
	background: color-mix(in srgb, var(--MI_THEME-bg) 24%, transparent);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 75%, transparent);
}

.stylePlazaRow {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 0.35em 0.5em;
	font-size: 0.86em;
	margin-top: 0.15em;
	line-height: 1.45;
	padding: 0.55em 0.7em;
	border-radius: calc(var(--MI-radius) * 0.75);
	background: color-mix(in srgb, var(--MI_THEME-bg) 20%, transparent);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 72%, transparent);
}

.stylePlazaLabel {
	font-weight: 700;
	opacity: 0.72;
	display: inline-flex;
	align-items: center;
	gap: 0.25em;
}

.stylePlazaStars {
	color: var(--MI_THEME-warn);
	letter-spacing: 0.03em;
	font-weight: 700;
}

.stylePlazaMuted {
	opacity: 0.58;
	font-weight: 600;
}

.stylePlazaSep {
	opacity: 0.45;
	user-select: none;
}

.selectCardMeta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.55em 0.8em;
	padding-top: 0.1em;
}

.metaLabel {
	opacity: 0.8;
	font-size: 0.85em;
}

.metaAuthor {
	display: inline-flex;
	align-items: center;
	gap: 0.45em;
}

.selectCardTimes {
	display: flex;
	flex-wrap: wrap;
	gap: 0.45em;
}

.timeChip {
	display: inline-flex;
	align-items: center;
	gap: 0.35em;
	font-size: 0.82em;
	opacity: 0.8;
	padding: 0.28em 0.6em;
	border-radius: 999px;
	background: var(--MI_THEME-bg);
	border: solid 1px var(--MI_THEME-divider);
}

.modelSelectCard {
	border-radius: calc(var(--MI-radius) * 0.92);
}

.modelSelectCardMain {
	padding: 0.5em 0.65em;
	gap: 0.35em;
}

.modelSelectCardHead {
	align-items: center;
}

.modelSelectCardTitle {
	font-size: 0.95em;
	font-weight: 700;
	line-height: 1.25;
	word-break: break-word;
}

.byokBadge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	height: 20px;
	padding: 0 8px;
	margin-left: 6px;
	border-radius: 999px;
	font-size: 0.74em;
	font-weight: 700;
	line-height: 1;
	vertical-align: middle;
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-panel));
	color: var(--MI_THEME-accent);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-accent) 34%, var(--MI_THEME-divider));
}

.modelMetaChips {
	display: flex;
	flex-wrap: wrap;
	align-items: stretch;
	gap: 0.4em 0.45em;
	margin-top: 0.45em;
	font-size: 0.78em;
	line-height: 1.25;
}

.modelMetaChip {
	display: inline-flex;
	align-items: center;
	gap: 0.32em 0.4em;
	min-height: 1.85em;
	padding: 0.28em 0.55em 0.28em 0.42em;
	border-radius: 8px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 85%, var(--MI_THEME-accent) 4%);
	background: color-mix(in srgb, var(--MI_THEME-bg) 38%, var(--MI_THEME-panel));
	box-shadow: 0 1px 0 color-mix(in srgb, var(--MI_THEME-fg) 4%, transparent);
}

.modelMetaChipIcon {
	font-size: 0.95em;
	opacity: 0.48;
	flex-shrink: 0;
	line-height: 1;
}

.modelMetaChipKicker {
	font-weight: 600;
	opacity: 0.58;
	white-space: nowrap;
	flex-shrink: 0;
}

.modelMetaChipVal {
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	min-width: 0;
	white-space: nowrap;
}

.modelMetaChipValHighlight {
	color: color-mix(in srgb, var(--MI_THEME-success, #22c55e) 88%, var(--MI_THEME-fg) 12%);
}

.modelMetaChipInteractive {
	cursor: pointer;
}

.modelMetaChipInteractive:hover {
	opacity: 0.8;
}

.modelMetaChipValMuted {
	font-weight: 600;
	opacity: 0.52;
	white-space: normal;
}

.modelMetaChipValLong {
	text-align: end;
	line-height: 1.25;
	max-width: min(12.5em, 100%);
	white-space: normal;
	word-break: break-word;
}

.modelDescClamp {
	margin: 0;
	padding-top: 0.2em;
	font-size: 0.82em;
	line-height: 1.4;
	opacity: 0.78;
	overflow-wrap: anywhere;
	white-space: pre-line;
}

.successRateHigh {
	color: var(--MI_THEME-success, #84cc16);
}

.successRateMedium {
	color: var(--MI_THEME-warn, #f59e0b);
}

.successRateLow {
	color: var(--MI_THEME-error, #ef4444);
}

.sessionMemoryHint {
	white-space: pre-line;
	line-height: 1.55;
}

.compressionBillingNote {
	margin: 0;
	font-size: 0.84em;
	line-height: 1.45;
	color: var(--MI_THEME-fgTransparentWeak);
}

.memCard {
	padding: 0.95em 1.05em;
	border-radius: 12px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	box-shadow: 0 1px 2px color-mix(in srgb, var(--MI_THEME-fg) 2.5%, transparent);
	transition: border-color 0.12s ease, box-shadow 0.12s ease;

	@media (hover: hover) {
		&:hover {
			border-color: color-mix(in srgb, var(--MI_THEME-accent) 20%, var(--MI_THEME-divider));
			box-shadow: 0 2px 6px color-mix(in srgb, var(--MI_THEME-fg) 4%, transparent);
		}
	}
}

.memMeta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.4em 0.55em;
	font-size: 0.8em;
	margin-bottom: 0.45em;
}

.memTimeChip {
	display: inline-flex;
	align-items: center;
	font-size: 0.95em;
	font-weight: 500;
	padding: 0.22em 0.6em;
	border-radius: 999px;
	color: var(--MI_THEME-fg);
	background: color-mix(in srgb, var(--MI_THEME-fg) 4.5%, var(--MI_THEME-panel));
	border: solid 1px color-mix(in srgb, var(--MI_THEME-divider) 75%, transparent);
}

.memContent {
	white-space: pre-wrap;
	word-break: break-word;
	font-size: 0.95em;
	line-height: 1.45;
}

.memCardActions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5em;
	justify-content: flex-end;
	margin-top: 0.65em;
}

.memCardActionsSticky {
	gap: 0.35em;
	margin-top: 0.5em;
}

.memPager {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.75em;
	margin-top: 0.5em;
	padding: 0.5em 0.9em;
	font-size: 0.9em;
	font-variant-numeric: tabular-nums;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-fg) 2.2%, var(--MI_THEME-panel));
	max-width: 20em;
	margin-left: auto;
	margin-right: auto;
}

.memContextPorter {
	display: flex;
	flex-direction: column;
	gap: 0.6em;
}

.memContextPorterLabel {
	font-size: 0.9em;
	font-weight: 700;
	opacity: 0.9;
}

.memContextPorterActions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5em;
}

.memAddHint {
	display: flex;
	align-items: center;
	gap: 0.5em;
	padding: 0.55em 0.85em;
	font-size: 0.88em;
	border-radius: var(--MI-radius);
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	margin: 0 auto;
	width: 100%;
	max-width: var(--agent-control-content-max-width, 700px);
	box-sizing: border-box;
}

.memAddHintIcon {
	flex-shrink: 0;
	animation: memAddHintSpin 0.85s linear infinite;
}

@keyframes memAddHintSpin {
	to {
		transform: rotate(360deg);
	}
}

.memEnableCaption {
	font-size: 0.82em;
	line-height: 1.45;
	opacity: 0.72;
	margin: -0.15em 0 0.35em;
}

.drawPanel {
	padding: 16px;
	border-radius: 8px;
}
.drawInfoContent {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;

	> span {
		min-width: 0;
		line-height: 1.55;
	}
}
.drawHead {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 16px;
}
.drawTitle {
	font-size: 1.1em;
	font-weight: 700;
}
.drawCaption {
	margin-top: 4px;
	font-size: 0.9em;
	opacity: 0.72;
}
.drawAutoSaveState {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: 6px;
	margin-top: 2px;
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
	white-space: nowrap;
}
.drawAutoSaveStateError {
	color: var(--MI_THEME-error);
}
.drawAutoSaveSpin {
	animation: drawAutoSaveSpin 1s linear infinite;
}
@keyframes drawAutoSaveSpin {
	to {
		transform: rotate(360deg);
	}
}
.drawAutoDraw {
	display: flex;
	flex-direction: column;
	gap: 12px;
	margin-top: 12px;
}
.drawReferenceImage {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	margin-top: 12px;
	padding: 10px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 8px;
	background: var(--MI_THEME-panel);
}
.drawReferenceImageBody {
	min-width: 0;
}
.drawReferenceImageTitle {
	font-size: 0.9em;
	font-weight: 700;
}
.drawReferenceImageCaption {
	margin-top: 4px;
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}
.drawReferenceImagePreview {
	flex: 0 1 320px;
	width: min(320px, 45vw);
	border-radius: 6px;
	overflow: hidden;
}
.drawFieldLabel {
	font-size: 0.9em;
	font-weight: 700;
	color: var(--MI_THEME-fg);
}
.drawModelChooser {
	display: flex;
	flex-direction: column;
	gap: 0.6em;

	.modelMetaChip {
		max-width: 100%;
	}

	.modelMetaChipVal {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
}
.drawSizeRow {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: end;
	gap: 12px;
}
.drawResetButton {
	margin-bottom: 0;
	white-space: nowrap;
	align-self: end;
}
@container (max-width: 560px) {
	.drawInfoContent {
		align-items: flex-start;
		flex-direction: column;
	}

	.drawSizeRow {
		grid-template-columns: 1fr;
		align-items: stretch;
	}

	.drawReferenceImage {
		align-items: flex-start;
	}

	.drawHead {
		align-items: stretch;
		flex-direction: column;
	}

	.drawModelChooser {
		.modelSelectCardHead {
			align-items: stretch;
			flex-direction: column;
		}
	}

	.drawResetButton {
		justify-self: start;
	}
}
.drawPresetGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
	gap: 10px;
}
.drawPresetCard {
	display: grid;
	grid-template-rows: 84px auto;
	gap: 8px;
	width: 100%;
	min-width: 0;
	padding: 8px;
	border: solid 1px var(--MI_THEME-divider);
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	text-align: left;
	cursor: pointer;
}
.drawPresetCardActive {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 70%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-accent) 9%, var(--MI_THEME-panel));
}
.drawPresetThumb,
.drawPresetThumbFallback {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	height: 84px;
	border-radius: 6px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 7%, var(--MI_THEME-panel));
	object-fit: cover;
	overflow: hidden;
}
.drawPresetThumbFallback {
	font-size: 1.4em;
	color: color-mix(in srgb, var(--MI_THEME-accent) 70%, var(--MI_THEME-fg));
}
.drawPresetName {
	display: block;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 0.92em;
	font-weight: 700;
}
.drawPreview {
	display: block;
	width: min(100%, 280px);
	max-height: 220px;
	height: auto;
	object-fit: contain;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
}

.drawPreviewMedia {
	width: min(100%, 280px);
}

/* ---- Aliya Web 推荐横幅 ---- */
.unreadJump {
	position: sticky;
	top: calc(var(--MI-stickyTop, 0px) + 8px);
	z-index: 3;
	display: flex;
	align-items: center;
	gap: 6px;
	width: fit-content;
	margin-left: auto;
	padding: 6px 12px;
	border-radius: 999px;
	font-size: 0.85em;
	font-weight: 600;
	color: var(--MI_THEME-accent);
	background: color(from var(--MI_THEME-panel) srgb r g b / 0.85);
	border: solid 1px color-mix(in srgb, var(--MI_THEME-accent) 36%, var(--MI_THEME-divider));
	box-shadow: 0 2px 10px color-mix(in srgb, var(--MI_THEME-shadow, #000) 25%, transparent);
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
}

.unreadDivider {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.65em;
	width: 100%;
	max-width: var(--agent-control-content-max-width, 700px);
	margin: 0.35em auto;
	padding: 0 0.25em;
	box-sizing: border-box;
}

.unreadDividerLine {
	flex: 1;
	height: 0;
	border-top: 1px solid color-mix(in srgb, var(--MI_THEME-accent) 40%, var(--MI_THEME-divider));
	min-width: 1em;
}

.unreadDividerLabel {
	flex-shrink: 0;
	font-size: 0.78em;
	font-weight: 600;
	color: var(--MI_THEME-accent);
	white-space: nowrap;
}

.aliyaBanner {
	position: sticky;
	top: calc(var(--MI-stickyTop, 0px) + 8px);
	z-index: 2;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 7px 8px 7px 14px;
	border-radius: var(--MI-radius);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-accent) 16%, var(--MI_THEME-divider));
	background: color(from var(--MI_THEME-panel) srgb r g b / 0.82);
	-webkit-backdrop-filter: var(--MI-blur, blur(15px));
	backdrop-filter: var(--MI-blur, blur(15px));
	box-shadow: 0 2px 10px color-mix(in srgb, var(--MI_THEME-shadow, #000) 25%, transparent);
	font-size: 0.85em;
	margin-bottom: 12px;
}

.aliyaBannerBody {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px 10px;
	flex: 1;
	min-width: 0;
}

.aliyaBannerIcon {
	color: var(--MI_THEME-accent);
	font-size: 1.05em;
	flex-shrink: 0;
	opacity: 0.9;
}

.aliyaBannerText {
	min-width: 0;
	line-height: 1.45;
	color: var(--MI_THEME-fgTransparentWeak);

	> b {
		color: var(--MI_THEME-fg);
		font-weight: 600;
	}
}

.aliyaBannerLink {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	flex-shrink: 0;
	padding: 4px 12px;
	border-radius: 999px;
	background: color-mix(in srgb, var(--MI_THEME-accent) 13%, transparent);
	color: var(--MI_THEME-accent);
	font-size: 0.85em;
	font-weight: 700;
	text-decoration: none;
	transition: background 0.15s, color 0.15s;

	&:hover {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent, #fff);
	}
}

.aliyaBannerClose {
	flex-shrink: 0;
	display: grid;
	place-items: center;
	width: 26px;
	height: 26px;
	border-radius: 999px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.85em;
	opacity: 0.7;

	&:hover {
		opacity: 1;
		color: var(--MI_THEME-fg);
		background: color-mix(in srgb, var(--MI_THEME-fg) 8%, transparent);
	}
}

/* ---- Aliya Web 常驻推荐板块 ---- */
.aliyaPanel {
	display: flex;
	align-items: flex-start;
	gap: 14px;
	padding: 14px 16px;
	border-radius: var(--MI-radius);
	border: 1px solid color-mix(in srgb, var(--MI_THEME-accent) 14%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-accent) 4%, var(--MI_THEME-panel));
}

.aliyaPanelIcon {
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	flex-shrink: 0;
	border-radius: 12px;
	background: color-mix(in srgb, var(--MI_THEME-accent) 14%, transparent);
	color: var(--MI_THEME-accent);
	font-size: 1.25em;
}

.aliyaPanelContent {
	flex: 1;
	min-width: 0;
}

.aliyaPanelTitle {
	font-weight: 700;
	font-size: 0.95em;
	line-height: 1.4;
}

.aliyaPanelDesc {
	margin-top: 3px;
	font-size: 0.82em;
	line-height: 1.55;
	color: var(--MI_THEME-fgTransparentWeak);
}

.aliyaPanelLink {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	margin-top: 10px;
	padding: 5px 14px;
	border-radius: 999px;
	border: 1px solid color-mix(in srgb, var(--MI_THEME-accent) 45%, transparent);
	color: var(--MI_THEME-accent);
	font-size: 0.84em;
	font-weight: 700;
	text-decoration: none;
	transition: background 0.15s, color 0.15s;

	&:hover {
		background: var(--MI_THEME-accent);
		color: var(--MI_THEME-fgOnAccent, #fff);
	}
}
</style>
