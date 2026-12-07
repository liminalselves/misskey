<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="activeView" :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 1440px; --MI_SPACER-min: 16px; --MI_SPACER-max: 28px;">
		<div class="_gaps_m">
			<section v-if="activeView === 'overview'" :class="$style.hero">
				<div>
					<h1>智能体治理工作台</h1>
					<p>集中处理发布审核、运行治理、外审拦截、AI 生图和治理日志。</p>
				</div>
				<div v-if="summary" :class="$style.heroStats">
					<span :class="$style.heroStat">待处理 <b>{{ summary.pendingTotal }}</b></span>
					<span :class="$style.heroStat">封禁 <b>{{ summary.bannedCharacters + summary.bannedSessions }}</b></span>
				</div>
			</section>

			<main :class="$style.mainPane">
				<section v-if="activeView === 'overview'" :class="$style.overview">
					<div :class="$style.sectionHead">
						<div>
							<h2>治理概览</h2>
							<p>汇总当前待处理审核与运行治理状态。点击卡片快速跳转。</p>
						</div>
					</div>
					<div :class="$style.summaryGrid">
						<button v-for="card in summaryCards" :key="card.key" type="button" class="_button" :class="$style.summaryCard" @click="card.go()">
							<span :class="$style.summaryLabel"><i :class="card.icon"></i> {{ card.label }}</span>
							<b :class="$style.summaryValue">{{ card.value }}</b>
						</button>
					</div>
				</section>

				<template v-else-if="activeView === 'queue' || activeView === 'library'">
					<MkFilterBand
						v-if="activeView === 'queue'"
						key="queue"
						:activeCount="queueFilterActiveCount"
						:loading="reviewLoading"
						@reset="resetQueueFilters"
					>
						<FormSplit :minWidth="190">
							<MkSelect v-model="queueFilters.kind" :items="kindItems">
								<template #label>类型</template>
							</MkSelect>
							<MkInput v-model="queueFilters.query" type="text">
								<template #label>关键词</template>
							</MkInput>
							<MkInput v-model="queueFilters.userId" type="text">
								<template #label>作者用户名 / acct</template>
							</MkInput>
						</FormSplit>
					</MkFilterBand>
					<MkFilterBand
						v-else
						key="library"
						:activeCount="libraryFilterActiveCount"
						:loading="reviewLoading"
						@reset="resetLibraryFilters"
					>
						<FormSplit :minWidth="190">
							<MkSelect v-model="libraryFilters.kind" :items="kindItems">
								<template #label>类型</template>
							</MkSelect>
							<MkSelect v-model="libraryFilters.status" :items="reviewStatusItems">
								<template #label>状态</template>
							</MkSelect>
						</FormSplit>
						<FormSplit :minWidth="240">
							<MkInput v-model="libraryFilters.query" type="text">
								<template #label>关键词</template>
							</MkInput>
							<MkInput v-model="libraryFilters.userId" type="text">
								<template #label>作者用户名 / acct</template>
							</MkInput>
						</FormSplit>
					</MkFilterBand>

					<section :class="$style.listSection">
						<div :class="$style.sectionHead">
							<div>
								<h2>{{ activeView === 'queue' ? '待处理' : '内容库' }}</h2>
								<p>{{ activeView === 'queue' ? '按提交时间优先处理等待最久的内容，点选打开审查页。' : '检索角色和对话风格，点选打开审查页查看详情或执行治理操作。' }}</p>
							</div>
							<MkButton small rounded :disabled="reviewLoading" @click="loadReviewList(true)"><i class="ti ti-refresh"></i></MkButton>
						</div>
						<div v-if="activeView === 'queue'" :class="$style.aiControlBar">
							<MkSwitch
								:modelValue="Boolean(summary?.autoAiReviewEnabled)"
								:disabled="autoAiUpdating || !iAmModerator || summary == null || (!summary.hasExternalAuditModels && !summary.autoAiReviewEnabled)"
								@update:modelValue="toggleAutoAiReview"
							>
								<template #label>自动 AI 初审</template>
								<template #caption>开启后，新提交的待审条目将自动调用外审模型生成简短审核建议，仅作参考，不会自动通过或拒绝</template>
							</MkSwitch>
							<MkInfo v-if="summary != null && !summary.hasExternalAuditModels" warn :class="$style.aiWarnHint">
								<span>尚未配置外审模型，请先前往配置。</span>
								<MkButton v-if="iAmAdmin" small rounded :class="$style.aiWarnBtn" @click="openExternalAuditSettings">
									<i class="ti ti-settings"></i> 前往配置
								</MkButton>
							</MkInfo>
						</div>
						<MkLoading v-if="reviewLoading && reviewRows.length === 0"/>
						<MkResult v-else-if="reviewPagination.error.value != null && reviewRows.length === 0" type="error" :text="formatApiError(reviewPagination.error.value)" :class="$style.listStatus">
							<MkButton rounded @click="loadReviewList(true)">重试</MkButton>
						</MkResult>
						<MkInfo v-else-if="reviewRows.length === 0">{{ activeView === 'queue' ? '暂无待处理审核。' : '没有匹配的内容。' }}</MkInfo>
						<div v-else :class="$style.list">
							<article
								v-for="row in reviewRows"
								:key="row.kind + row.id"
								role="button"
								tabindex="0"
								:class="$style.reviewRow"
								@click="openLibraryReview(row)"
								@keydown.enter.self="openLibraryReview(row)"
								@keydown.space.self.prevent="openLibraryReview(row)"
							>
								<div :class="$style.rowHead">
									<b>{{ row.name }}</b>
									<span :class="$style.rowBadges">
										<span :class="$style.typeBadge">{{ kindLabel(row.kind) }}</span>
										<!-- 生产构建的 UnwindCssModuleClassName 插件会移除运行时 __cssModules，$style 仅剩静态点访问可用（禁止 $style[动态键]） -->
										<span :class="row.reviewStatus === 'pending' ? $style.statusPending : row.reviewStatus === 'rejected' ? $style.statusRejected : row.reviewStatus === 'draft' ? $style.statusDraft : $style.statusPublished">{{ statusLabel(row.reviewStatus) }}</span>
										<span v-if="row.moderationBanned" :class="$style.warnBadge">已封禁</span>
									</span>
								</div>
								<p>{{ row.summary || '—' }}</p>
								<div :class="$style.badges">
									<span>{{ row.publishedVersion == null ? '首次提交' : `V${row.publishedVersion} 更新` }}</span>
									<span v-if="row.kind === 'character' && (row.stickerCount ?? 0) > 0">表情包 {{ row.stickerCount }}</span>
									<span v-for="tag in row.riskTags" :key="tag">{{ tag }}</span>
								</div>
								<div v-if="activeView === 'queue' && row.reviewStatus === 'pending'" :class="$style.aiSuggestionBox">
									<template v-if="isAiReviewBusy(row) || row.reviewAiSuggestion?.status === 'pending'">
										<span :class="$style.aiPendingChip"><i class="ti ti-loader-2"></i> AI 审查中…</span>
									</template>
									<template v-else-if="row.reviewAiSuggestion?.status === 'completed'">
										<div :class="$style.aiCompletedHead">
											<!-- 生产构建的 UnwindCssModuleClassName 插件会移除运行时 __cssModules，$style 仅剩静态点访问可用（禁止 $style[动态键]） -->
											<span :class="row.reviewAiSuggestion.riskLevel === 'high' ? $style.aiRiskHigh : row.reviewAiSuggestion.riskLevel === 'medium' ? $style.aiRiskMedium : $style.aiRiskLow">
												{{ aiRiskLevelLabel(row.reviewAiSuggestion.riskLevel) }}
											</span>
											<span :class="$style.aiRecChip">{{ aiRecommendationLabel(row.reviewAiSuggestion.recommendation) }}</span>
											<span v-if="row.reviewAiSuggestion.modelName" :class="$style.aiModelTag">{{ row.reviewAiSuggestion.modelName }}</span>
										</div>
										<div v-if="row.reviewAiSuggestion.summary" :class="$style.aiSummaryText">{{ row.reviewAiSuggestion.summary }}</div>
									</template>
									<template v-else-if="row.reviewAiSuggestion?.status === 'failed'">
										<div :class="$style.aiActionRow">
											<span :class="$style.aiErrorChip">AI 审查失败：{{ row.reviewAiSuggestion.errorMessage || '未知错误' }}</span>
											<MkButton
												v-if="iAmModerator"
												small
												rounded
												:disabled="isAiReviewBusy(row) || (summary != null && !summary.hasExternalAuditModels)"
												:title="summary != null && !summary.hasExternalAuditModels ? '尚未配置外审模型' : undefined"
												@click.stop="triggerItemAiReview(row)"
											>
												<i class="ti ti-refresh"></i> 重试 AI 审查
											</MkButton>
										</div>
									</template>
									<template v-else>
										<div :class="$style.aiActionRow">
											<span :class="$style.aiEmptyHint">尚未生成 AI 建议</span>
											<MkButton
												v-if="iAmModerator"
												small
												rounded
												:disabled="isAiReviewBusy(row) || (summary != null && !summary.hasExternalAuditModels)"
												:title="summary != null && !summary.hasExternalAuditModels ? '尚未配置外审模型' : undefined"
												@click.stop="triggerItemAiReview(row)"
											>
												<i class="ti ti-sparkles"></i> AI 审查
											</MkButton>
										</div>
									</template>
								</div>
								<div :class="$style.rowMeta">
									<MkUserAcctInline :user="row.user" :fallback="row.userId"/>
									<span :class="$style.metaItem"><i class="ti ti-clock"></i><time>{{ formatTime(row.updatedAt) }}</time></span>
								</div>
							</article>
						</div>
						<div v-if="reviewRows.length > 0 && reviewHasMore" :class="$style.loadMore">
							<MkButton v-appear="prefer.s.enableInfiniteScroll && !reviewLoading && !reviewPagination.error.value ? loadMoreReviews : null" small rounded :disabled="reviewLoading" @click="loadMoreReviews"><i class="ti ti-chevron-down"></i> {{ reviewLoading ? '载入中…' : '继续载入' }}</MkButton>
						</div>
					</section>
				</template>

				<template v-else-if="activeView === 'sessions'">
					<section :class="$style.searchSection">
						<div :class="$style.sectionHead">
							<div>
								<h2>消息检索</h2>
								<p>按用户、会话、角色或关键词检索历史消息。</p>
							</div>
						</div>
						<MkFilterBand :activeCount="messageFilterActiveCount" :loading="messagesLoading" @reset="resetMessageFilters">
							<FormSplit :minWidth="220">
								<MkInput v-model="messageFilters.userId" type="text"><template #label>用户名 / acct</template></MkInput>
								<MkInput v-model="messageFilters.sessionId" type="text"><template #label>会话 ID</template></MkInput>
								<MkInput v-model="messageFilters.characterId" type="text"><template #label>角色 ID</template></MkInput>
							</FormSplit>
							<FormSplit :minWidth="220">
								<MkSelect v-model="messageFilters.role" :items="roleItems"><template #label>消息角色</template></MkSelect>
								<MkInput v-model="messageFilters.query" type="text"><template #label>关键词</template></MkInput>
							</FormSplit>
						</MkFilterBand>
						<MkLoading v-if="messagesLoading && messages.length === 0"/>
						<MkInfo v-else-if="messagesSearched && messages.length === 0">没有匹配的消息。</MkInfo>
						<div v-else-if="messages.length > 0" :class="$style.messageResults">
							<article v-for="row in messages" :key="row.id" v-panel :class="$style.messageCard">
								<div :class="$style.cardHead">
									<div :class="$style.badges">
										<span>{{ roleLabel(row.role) }}</span>
										<span>{{ sessionKindLabel(row.sessionKind) }}</span>
									</div>
									<time>{{ formatTime(row.createdAt) }}</time>
								</div>
								<div :class="$style.metaGrid">
									<span>用户：<MkUserAcctInline :user="row.user" :fallback="row.userId" adminLink/></span>
									<span>会话：{{ row.sessionName }}</span>
									<span>角色：{{ row.characterName || '—' }}</span>
								</div>
								<pre :class="$style.pre">{{ row.content }}</pre>
								<div :class="$style.rowActions">
									<MkButton small rounded primary @click="openSessionReview(row.sessionId, row.id)"><i class="ti ti-focus-2"></i> 定位此消息</MkButton>
									<MkButton small rounded @click="openSessionReview(row.sessionId)"><i class="ti ti-arrow-right"></i> 打开会话</MkButton>
									<MkButton small rounded @click="copyText(row.id)"><i class="ti ti-copy"></i> 复制消息 ID</MkButton>
								</div>
							</article>
							<div v-if="messagesHasMore" :class="$style.loadMore">
								<MkButton v-appear="prefer.s.enableInfiniteScroll && !messagesLoading && !messagesPagination.error.value ? loadMoreMessages : null" small rounded :disabled="messagesLoading" @click="loadMoreMessages"><i class="ti ti-chevron-down"></i> {{ messagesLoading ? '载入中…' : '继续载入' }}</MkButton>
							</div>
						</div>
					</section>
					<section :class="$style.searchSection">
						<div :class="$style.sectionHead">
							<div>
								<h2>会话治理</h2>
								<p>在独立的会话审查页中查看完整会话（与用户侧一致的只读视图），或封禁异常会话。</p>
							</div>
						</div>
						<MkFilterBand :activeCount="sessionFilterActiveCount" :loading="sessionsLoading" @reset="resetSessionFilters">
							<FormSplit :minWidth="240">
								<MkInput v-model="sessionFilters.userId" type="text"><template #label>用户名 / acct</template></MkInput>
								<MkInput v-model="sessionFilters.sessionId" type="text"><template #label>会话 ID</template></MkInput>
							</FormSplit>
						</MkFilterBand>
						<MkLoading v-if="sessionsLoading && sessions.length === 0"/>
						<MkInfo v-else-if="sessions.length === 0">没有匹配的会话。</MkInfo>
						<div v-else :class="$style.list">
							<article v-for="row in sessions" :key="row.id" :class="[$style.sessionRow, row.moderationBanned && $style.sessionRowBanned]">
								<div :class="$style.rowHead">
									<b>{{ row.name }}</b>
									<span :class="$style.rowBadges">
										<span :class="$style.typeBadge">{{ sessionKindLabel(row.sessionKind) }}</span>
										<span v-if="row.moderationBanned" :class="$style.warnBadge">已封禁</span>
									</span>
								</div>
								<div :class="$style.sessionFoot">
									<div :class="$style.rowMeta">
										<span :class="$style.metaItem" title="角色"><i class="ti ti-robot"></i>{{ row.characterName || '—' }}</span>
										<MkUserAcctInline :user="row.user" :fallback="row.userId" adminLink/>
										<span v-if="row.messageCount != null" :class="$style.metaItem" :title="`共 ${row.messageCount} 条消息`"><i class="ti ti-messages"></i>{{ row.messageCount.toLocaleString() }}</span>
										<time :class="$style.metaItem"><i class="ti ti-clock"></i>{{ formatTime(row.lastMessageAt || row.updatedAt) }}</time>
									</div>
									<div :class="$style.sessionActions">
										<MkButton small rounded @click="openSessionReview(row.id)"><i class="ti ti-eye-check"></i> 审查</MkButton>
										<MkButton v-if="iAmModerator" small rounded :danger="!row.moderationBanned" @click="toggleSessionBan(row)"><i class="ti ti-ban"></i> {{ row.moderationBanned ? '解封' : '封禁' }}</MkButton>
										<MkButton small rounded iconOnly title="复制会话 ID" @click="copyText(row.id)"><i class="ti ti-copy"></i></MkButton>
									</div>
								</div>
							</article>
						</div>
						<div v-if="sessions.length > 0 && sessionsHasMore" :class="$style.loadMore">
							<MkButton v-appear="prefer.s.enableInfiniteScroll && !sessionsLoading && !sessionsPagination.error.value ? loadMoreSessions : null" small rounded :disabled="sessionsLoading" @click="loadMoreSessions"><i class="ti ti-chevron-down"></i> {{ sessionsLoading ? '载入中…' : '继续载入' }}</MkButton>
						</div>
					</section>
				</template>

				<template v-else-if="activeView === 'externalAudit'">
					<MkFilterBand :activeCount="externalFilterActiveCount" :loading="externalLoading" @reset="resetExternalFilters">
						<FormSplit :minWidth="220">
							<MkSelect v-model="externalFilters.status" :items="externalStatusItems"><template #label>状态</template></MkSelect>
							<MkInput v-model="externalFilters.blockCode" type="text"><template #label>拦截编码</template></MkInput>
						</FormSplit>
						<FormSplit :minWidth="220">
							<MkInput v-model="externalFilters.userId" type="text"><template #label>用户名 / acct</template></MkInput>
							<MkInput v-model="externalFilters.sessionId" type="text"><template #label>会话 ID</template></MkInput>
							<MkInput v-model="externalFilters.modelId" type="text"><template #label>外审模型 ID</template></MkInput>
						</FormSplit>
						<MkInput v-model="externalFilters.query" type="text"><template #label>关键词</template></MkInput>
					</MkFilterBand>
					<MkLoading v-if="externalLoading && externalAudits.length === 0" :class="$style.listStatus"/>
					<MkInfo v-else-if="externalAudits.length === 0" :class="$style.listStatus">暂无外审拦截记录。</MkInfo>
					<div v-else :class="$style.evidenceList">
						<article v-for="row in externalAudits" :key="row.id" v-panel :class="$style.evidenceCard">
							<div :class="$style.cardHead">
								<div :class="$style.badges">
									<span :class="row.status === 'block' ? $style.warnBadge : null">{{ externalStatusLabel(row.status) }}</span>
									<code v-if="row.blockCode">{{ row.blockCode }}</code>
								</div>
								<time>{{ formatTime(row.createdAt) }}</time>
							</div>
							<div :class="$style.metaGrid">
								<span>用户：<MkUserAcctInline :user="row.user" :fallback="row.userId || '—'" adminLink/></span>
								<span>会话：{{ row.sessionName || row.sessionId || '—' }}</span>
								<span>角色：{{ row.characterName || '—' }}</span>
								<span>模型：{{ row.modelName || row.modelId || '—' }}</span>
							</div>
							<div :class="$style.decisionBox">
								<b>{{ row.category || '未分类' }}</b>
								<p>{{ row.reason || row.errorMessage || '—' }}</p>
							</div>
							<div :class="$style.twoCol">
								<section>
									<h3>用户侧内容</h3>
									<pre :class="$style.pre">{{ row.userText || '—' }}</pre>
								</section>
								<section>
									<h3>待展示/执行内容</h3>
									<pre :class="$style.pre">{{ row.assistantText || '—' }}</pre>
								</section>
							</div>
							<div class="_buttons">
								<MkButton small rounded @click="copyText(row.blockCode || row.id)"><i class="ti ti-copy"></i> 复制编码</MkButton>
								<MkButton v-if="row.sessionId" small rounded @click="jumpSession(row.sessionId)"><i class="ti ti-arrow-right"></i> 查看会话</MkButton>
							</div>
						</article>
						<div v-if="externalHasMore" :class="$style.loadMore">
							<MkButton v-appear="prefer.s.enableInfiniteScroll && !externalLoading && !externalPagination.error.value ? loadMoreExternalAudits : null" small rounded :disabled="externalLoading" @click="loadMoreExternalAudits"><i class="ti ti-chevron-down"></i> {{ externalLoading ? '载入中…' : '继续载入' }}</MkButton>
						</div>
					</div>
				</template>

				<template v-else-if="activeView === 'review'">
					<MkFilterBand :activeCount="reviewUserFilterActiveCount" :loading="reviewListLoading" @reset="resetReviewListFilters">
						<MkInput v-model="reviewUserFilter" type="text"><template #label>用户名 / acct</template></MkInput>
					</MkFilterBand>
					<MkLoading v-if="reviewListLoading && reviewUserCards.length === 0" :class="$style.listStatus"/>
					<MkResult v-else-if="reviewListError && reviewUserCards.length === 0" type="error" :text="reviewListError" :class="$style.listStatus">
						<MkButton rounded @click="loadReviewListItems(true)">重试</MkButton>
					</MkResult>
					<MkInfo v-else-if="reviewUserCards.length === 0" :class="$style.listStatus">暂无需要复审的会话。未审阅的拦截记录满足任一触发规则后，将保留在这里，直到处理或忽略。</MkInfo>
					<div v-else :class="$style.reviewUserList">
						<article v-for="card in reviewUserCards" :key="reviewCardKey(card)" v-panel :class="[$style.reviewUserCard, card.isSuspended ? $style.reviewUserCardSuspended : null]">
							<!-- 用户头部：核心信息 + 操作入口 -->
							<div :class="$style.reviewUserHead">
								<div :class="$style.reviewUserInfo">
									<div :class="$style.reviewUserName">
										<MkUserAcctInline :user="card.user" :fallback="card.userId" adminLink/>
										<span v-if="card.isSuspended" :class="$style.warnBadge">已封禁</span>
										<span v-if="card.sessionModerationBanned" :class="$style.warnBadge">会话已封禁</span>
										<span :class="$style.reviewBadge">{{ card.blockCount }} 次拦截</span>
									</div>
									<div :class="$style.reviewUserMeta">
										<span><i class="ti ti-message-circle"></i> 会话：{{ card.sessionName || card.sessionId || '无会话' }}</span>
										<span>最近拦截：{{ formatTime(card.latestBlockAt) }}</span>
										<span v-if="card.suspendedUntil">解封时间：{{ formatTime(card.suspendedUntil) }}</span>
									</div>
								</div>
								<div :class="$style.reviewUserActions">
									<MkButton v-if="iAmModerator" small rounded @click="ignoreReviewUser(card)"><i class="ti ti-eye-off"></i> 忽略</MkButton>
									<MkButton v-if="card.sessionId" small rounded @click="jumpSession(card.sessionId)"><i class="ti ti-arrow-right"></i> 查看会话</MkButton>
									<MkButton v-if="iAmModerator" small rounded danger @click="openQuickActionForUser(card)"><i class="ti ti-gavel"></i> 处理</MkButton>
									<MkButton small rounded @click="toggleReviewUserExpand(reviewCardKey(card))"><i :class="expandedReviewUsers.has(reviewCardKey(card)) ? 'ti ti-chevron-up' : 'ti ti-chevron-down'"></i> {{ expandedReviewUsers.has(reviewCardKey(card)) ? '收起' : '展开' }}</MkButton>
								</div>
							</div>

							<!-- 管理笔记预览 -->
							<div v-if="card.moderationNote" :class="$style.reviewNotePreview">
								<i class="ti ti-notes"></i>
								<div>
									<b :class="$style.reviewNoteLabel">管理笔记</b>
									<pre>{{ card.moderationNote }}</pre>
								</div>
							</div>

							<!-- 展开的违规记录列表 -->
							<div v-if="expandedReviewUsers.has(reviewCardKey(card))" :class="$style.reviewLogList">
								<MkInfo v-if="card.blockCount > card.logs.length">共 {{ card.blockCount }} 条未审阅拦截，仅显示最近 {{ card.logs.length }} 条；忽略或处理用户时按全部记录计算。</MkInfo>
							<div v-for="log in card.logs" :key="log.id" :class="[$style.reviewLogItem, log.sessionModerationBanned ? $style.reviewLogItemBanned : null]">
									<div :class="$style.reviewLogHead">
										<div :class="$style.badges">
											<code v-if="log.blockCode">{{ log.blockCode }}</code>
											<span v-if="log.category">{{ log.category }}</span>
										</div>
										<time>{{ formatTime(log.createdAt) }}</time>
									</div>
									<div :class="$style.reviewLogMeta">
										<span>角色：{{ log.characterName || '—' }}</span>
									</div>
									<div v-if="log.reason" :class="$style.reviewLogReason">{{ log.reason }}</div>
									<div :class="$style.twoCol">
										<section>
											<h3>用户输入</h3>
											<pre :class="$style.pre">{{ log.userText || '—' }}</pre>
										</section>
										<section>
											<h3>AI 回复</h3>
											<pre :class="$style.pre">{{ log.assistantText || '—' }}</pre>
										</section>
									</div>
									<div class="_buttons">
										<MkButton small rounded @click="copyText(log.blockCode || log.id)"><i class="ti ti-copy"></i> 复制编码</MkButton>
									</div>
								</div>
							</div>
						</article>

						<div v-if="reviewListHasMore" :class="$style.loadMore">
							<MkButton small rounded :disabled="reviewListLoading" @click="loadMoreReviewUsers"><i class="ti ti-chevron-down"></i> {{ reviewListLoading ? '载入中…' : '加载更多用户' }}</MkButton>
						</div>
					</div>
				</template>

				<template v-else-if="activeView === 'images'">
					<MkFilterBand :activeCount="imageFilterActiveCount" :loading="imagesLoading" @reset="resetImageFilters">
						<FormSplit :minWidth="220">
							<MkSelect v-model="imageFilters.imageModelId" :items="imageModelItems"><template #label>绘图模型</template></MkSelect>
							<MkSelect v-model="imageFilters.status" :items="imageStatusItems"><template #label>状态</template></MkSelect>
							<MkSelect v-model="imageFilters.blocked" :items="blockedItems"><template #label>封禁状态</template></MkSelect>
						</FormSplit>
						<FormSplit :minWidth="220">
							<MkInput v-model="imageFilters.userId" type="text"><template #label>用户名 / acct</template></MkInput>
							<MkInput v-model="imageFilters.sessionId" type="text"><template #label>会话 ID</template></MkInput>
							<MkInput v-model="imageFilters.messageId" type="text"><template #label>消息 ID</template></MkInput>
						</FormSplit>
						<MkInput v-model="imageFilters.query" type="text"><template #label>提示词关键词</template></MkInput>
					</MkFilterBand>
					<MkLoading v-if="imagesLoading && images.length === 0" :class="$style.listStatus"/>
					<MkInfo v-else-if="images.length === 0" :class="$style.listStatus">没有匹配的 AI 生图记录。</MkInfo>
					<div v-else :class="$style.imageGrid">
						<article v-for="row in images" :key="row.id" v-panel :class="$style.imageCard">
							<div :class="$style.imageMain">
								<div :class="[$style.imageBox, canPreviewImage(row) ? $style.imageBoxClickable : null]" :title="canPreviewImage(row) ? '点击查看原图' : undefined" @click="openImagePreview(row)">
									<MkDriveFileThumbnail v-if="canPreviewImage(row)" :file="row.file!" fit="cover" :class="$style.imageThumb"/>
									<div v-else :class="$style.imageEmpty">
										<i :class="row.file?.isDeleted || row.status === 'auto_cleaned' ? 'ti ti-trash' : isImageBlocked(row) ? 'ti ti-ban' : row.status === 'failed' ? 'ti ti-alert-triangle' : 'ti ti-loader-2'"></i>
										<span>{{ imageStateLabel(row) }}</span>
									</div>
								</div>
								<div :class="$style.imageInfo">
									<div :class="$style.imageHead">
										<b :class="$style.imageModel" :title="row.imageModelName ?? row.imageModelId">{{ row.imageModelName ?? row.imageModelId }}</b>
										<span v-if="isImageBlocked(row)" :class="$style.warnBadge">已封禁</span>
										<span v-else-if="row.status === 'failed'" :class="$style.warnBadge">失败</span>
										<span v-else-if="row.status !== 'succeeded'" :class="$style.typeBadge">{{ imageStateLabel(row) }}</span>
									</div>
									<div :class="$style.imageMeta">
										<span :class="$style.metaItem" title="用户"><i class="ti ti-user"></i><MkUserAcctInline :user="row.user" :fallback="row.userId" adminLink/></span>
										<button type="button" class="_button" :class="[$style.metaItem, $style.imageSessionLink]" :title="row.messageId ? '定位到该会话中的这条消息' : '打开会话'" @click="openSessionReview(row.sessionId, row.messageId ?? undefined)"><i class="ti ti-messages"></i><span>{{ row.sessionName || row.sessionId }}</span></button>
										<time :class="$style.metaItem" :title="formatTime(row.createdAt)"><i class="ti ti-clock"></i>{{ formatShortTime(row.createdAt) }}</time>
									</div>
									<div v-if="isImageBlocked(row) && row.blockedReason" :class="$style.imageError">封禁原因：{{ row.blockedReason }}</div>
									<div v-else-if="row.status === 'failed' && row.errorMessage" :class="$style.imageError">{{ row.errorMessage }}</div>
								</div>
								<button v-if="iAmModerator && row.status !== 'auto_cleaned' && !row.file?.isDeleted" type="button" class="_button" :class="[$style.imageBlockBtn, row.isBlocked ? null : $style.imageBlockBtnDanger]" :title="row.isBlocked ? '解封图片' : '封禁图片'" @click="toggleImageBlocked(row)"><i :class="row.isBlocked ? 'ti ti-lock-open' : 'ti ti-ban'"></i></button>
							</div>
							<button type="button" class="_button" :class="$style.imageDetailToggle" :aria-expanded="expandedImages.has(row.id)" @click="toggleImageDetail(row.id)">
								<i class="ti ti-quote"></i>
								<span>{{ row.tag || '（无提示词）' }}</span>
								<i :class="expandedImages.has(row.id) ? 'ti ti-chevron-up' : 'ti ti-chevron-down'"></i>
							</button>
							<div v-if="expandedImages.has(row.id)" :class="$style.imageDetail">
								<div :class="$style.imagePromptHead">
									<span>提示词</span>
									<button v-if="row.tag" type="button" class="_button" :class="$style.imageCopyBtn" title="复制提示词" @click="copyText(row.tag)"><i class="ti ti-copy"></i></button>
								</div>
								<p :class="$style.imagePrompt">{{ row.tag || '（空）' }}</p>
								<dl :class="$style.imageParams">
									<dt>提供商</dt><dd>{{ row.provider }}</dd>
									<dt>尺寸</dt><dd>{{ imageSizeLabel(row.size) }}</dd>
									<dt>费用</dt><dd>{{ row.cost }}</dd>
									<dt>状态</dt><dd>{{ imageStateLabel(row) }}</dd>
									<dt>时间</dt><dd>{{ formatTime(row.createdAt) }}</dd>
									<template v-if="row.errorCode"><dt>错误码</dt><dd>{{ row.errorCode }}</dd></template>
									<dt>会话</dt><dd><button type="button" class="_button" :class="$style.imageIdBtn" title="复制会话 ID" @click="copyText(row.sessionId)">{{ row.sessionId }}</button></dd>
									<template v-if="row.messageId"><dt>消息</dt><dd><button type="button" class="_button" :class="$style.imageIdBtn" title="复制消息 ID" @click="copyText(row.messageId)">{{ row.messageId }}</button></dd></template>
								</dl>
							</div>
						</article>
						<div v-if="imagesHasMore" :class="$style.loadMore">
							<MkButton v-appear="prefer.s.enableInfiniteScroll && !imagesLoading && !imagesPagination.error.value ? loadMoreImages : null" small rounded :disabled="imagesLoading" @click="loadMoreImages"><i class="ti ti-chevron-down"></i> {{ imagesLoading ? '载入中…' : '继续载入' }}</MkButton>
						</div>
					</div>
				</template>

				<template v-else-if="activeView === 'modelReports'">
					<MkFilterBand :activeCount="modelReportFilterActiveCount" :loading="modelReportsLoading" @reset="resetModelReportFilters">
						<FormSplit :minWidth="220">
							<MkSelect v-model="modelReportFilters.status" :items="modelReportStatusItems"><template #label>状态</template></MkSelect>
							<MkSelect v-model="modelReportFilters.modelKind" :items="modelReportKindItems"><template #label>模型类型</template></MkSelect>
							<MkSelect v-model="modelReportFilters.reasonType" :items="modelReportReasonItems"><template #label>异常类型</template></MkSelect>
						</FormSplit>
						<FormSplit :minWidth="220">
							<MkInput v-model="modelReportFilters.userId" type="text"><template #label>用户名 / acct</template></MkInput>
							<MkInput v-model="modelReportFilters.modelId" type="text"><template #label>模型 ID</template></MkInput>
							<MkInput v-model="modelReportFilters.query" type="text"><template #label>关键词</template></MkInput>
						</FormSplit>
					</MkFilterBand>
					<MkLoading v-if="modelReportsLoading && modelReports.length === 0" :class="$style.listStatus"/>
					<MkInfo v-else-if="modelReports.length === 0" :class="$style.listStatus">暂无用户上报的模型异常。</MkInfo>
					<div v-else :class="$style.evidenceList">
						<article v-for="row in modelReports" :key="row.id" v-panel :class="$style.evidenceCard">
							<div :class="$style.cardHead">
								<div :class="$style.badges">
									<span :class="row.resolvedAt ? $style.typeBadge : $style.warnBadge">{{ row.resolvedAt ? '已处理' : '待处理' }}</span>
									<span :class="row.reasonType === 'other' ? $style.warnBadge : $style.typeBadge">{{ modelReportReasonLabel(row.reasonType) }}</span>
									<span>{{ row.modelKind === 'image' ? '绘图模型' : '对话模型' }}</span>
								</div>
								<time>{{ formatTime(row.createdAt) }}</time>
							</div>
							<div :class="$style.metaGrid">
								<span>用户：<MkUserAcctInline :user="row.user" :fallback="row.userId" adminLink/></span>
								<span>模型：{{ row.modelName }}</span>
								<span>模型 ID：<code>{{ row.modelId }}</code></span>
							</div>
							<div v-if="row.comment" :class="$style.decisionBox">
								<b>用户说明</b>
								<p>{{ row.comment }}</p>
							</div>
							<div v-if="row.resolvedAt" :class="$style.decisionBox">
								<b>处理结果 · {{ formatTime(row.resolvedAt) }}</b>
								<p>{{ row.resolutionMessage || '上报的模型已恢复' }}</p>
							</div>
							<div class="_buttons">
								<MkButton v-if="!row.resolvedAt && iAmModerator" primary small rounded @click="resolveModelReport(row)"><i class="ti ti-check"></i> 已处理</MkButton>
								<MkButton small rounded @click="copyText(row.modelId)"><i class="ti ti-copy"></i> 复制模型 ID</MkButton>
							</div>
						</article>
						<div v-if="modelReportsHasMore" :class="$style.loadMore">
							<MkButton v-appear="prefer.s.enableInfiniteScroll && !modelReportsLoading && !modelReportsPagination.error.value ? () => loadModelReports(false) : null" small rounded :disabled="modelReportsLoading" @click="loadModelReports(false)"><i class="ti ti-chevron-down"></i> {{ modelReportsLoading ? '载入中…' : '继续载入' }}</MkButton>
						</div>
					</div>
				</template>

				<template v-else-if="activeView === 'logs'">
					<MkFilterBand :activeCount="logFilterActiveCount" :loading="logsLoading" @reset="resetLogFilters">
						<MkSelect v-model="logType" :items="logTypeItems"><template #label>记录类型</template></MkSelect>
					</MkFilterBand>
					<MkLoading v-if="logsLoading && logs.length === 0" :class="$style.listStatus"/>
					<MkInfo v-else-if="logs.length === 0" :class="$style.listStatus">暂无治理记录。</MkInfo>
					<div v-else :class="$style.evidenceList">
						<article v-for="log in logs" :key="log.id" v-panel :class="$style.logCard">
							<div :class="$style.cardHead">
								<div>
									<b>{{ logTitle(log) }}</b>
									<span :class="$style.logDecision">{{ logDecisionLabel(log) }}</span>
								</div>
								<time>{{ formatTime(log.createdAt) }}</time>
							</div>
							<div :class="$style.rowMeta">
								<span>操作人：<MkUserAcctInline :user="log.user" :fallback="log.userId"/></span>
							</div>
							<div :class="$style.metaGrid">
								<span v-for="row in logRows(log)" :key="row.label">
									{{ row.label }}：
									<MkUserAcctInline v-if="row.copyAsAcct" :fallback="row.value"/>
									<template v-else>{{ row.value }}</template>
								</span>
							</div>
							<div v-if="logNote(log)" :class="$style.decisionBox">
								<p>{{ logNote(log) }}</p>
							</div>
						</article>
						<div v-if="logsHasMore" :class="$style.loadMore">
							<MkButton v-appear="prefer.s.enableInfiniteScroll && !logsLoading && !logsPagination.error.value ? loadMoreLogs : null" small rounded :disabled="logsLoading" @click="loadMoreLogs"><i class="ti ti-chevron-down"></i> {{ logsLoading ? '载入中…' : '继续载入' }}</MkButton>
						</div>
					</div>
				</template>
			</main>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import type * as Misskey from 'misskey-js';
import type { QuickActionResult, QuickActionSession } from '@/components/MkAgentQuickActionDialog.vue';
import MkButton from '@/components/MkButton.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkFilterBand from '@/components/MkFilterBand.vue';
import MkUserAcctInline from '@/components/MkUserAcctInline.vue';
import MkDriveFileThumbnail from '@/components/MkDriveFileThumbnail.vue';
import FormSplit from '@/components/form/split.vue';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { definePage } from '@/page.js';
import { formatDateTimeString } from '@/utility/format-time-string.js';
import { acct as userAcct } from '@@/js/user.js';
import * as os from '@/os.js';
import MkAgentQuickActionDialog from '@/components/MkAgentQuickActionDialog.vue';
import { useGovernancePagination } from '@/composables/use-governance-pagination.js';
import { prefer } from '@/preferences.js';
import { iAmAdmin, iAmModerator, $i } from '@/i.js';
import { useRouter } from '@/router.js';
import { preferMobileNavigation } from '@/utility/prefer-mobile-navigation.js';
import { onGovernanceEvent } from '@/utility/agent-governance-events.js';
import type { ReviewAiSuggestion } from '@/utility/agent-governance-events.js';

type ViewKey = 'overview' | 'queue' | 'library' | 'sessions' | 'externalAudit' | 'review' | 'images' | 'modelReports' | 'logs';
type Kind = 'character' | 'style';
type ReviewRow = {
	kind: Kind;
	id: string;
	userId: string;
	name: string;
	summary: string | null;
	reviewStatus: string;
	isPublished: boolean;
	publishedVersion: number | null;
	moderationBanned: boolean;
	promptOpenSourced: boolean;
	reviewRejectReason: string | null;
	reviewRejectMessage: string | null;
	reviewInternalNote: string | null;
	createdAt: string;
	updatedAt: string;
	user: any | null;
	avatar: any | null;
	worldbookCount: number;
	stickerCount?: number;
	riskTags: string[];
	reviewAiSuggestion?: ReviewAiSuggestion | null;
};
type SessionRow = { id: string; createdAt: string; updatedAt: string; userId: string; name: string; characterId: string; dialogueStyleId: string | null; sessionKind: 'draft_test' | 'community'; lastMessageAt: string | null; agentReplyPending: boolean; moderationBanned: boolean; characterName: string; user: any | null; messageCount: number | null };
type TimelineMsg = { id: string; role: 'user' | 'assistant' | 'system'; content: string; createdAt: string };
type MessageRow = TimelineMsg & { sessionId: string; sessionName: string; sessionKind: 'draft_test' | 'community'; userId: string; user: any | null; characterId: string; characterName: string; dialogueStyleId: string | null; sessionModerationBanned: boolean; characterModerationBanned: boolean };
type ExternalStatus = 'allow' | 'block' | 'failed' | 'all_failed';
type ExternalAuditRow = { id: string; createdAt: string; completedAt: string | null; durationMs: number | null; userId: string | null; user: any | null; sessionId: string | null; sessionName: string | null; sessionModerationBanned?: boolean; characterId: string | null; characterName: string; dialogueStyleId: string | null; modelId: string | null; modelName: string | null; apiModelName: string | null; baseUrl: string | null; priority: number; attemptIndex: number; status: ExternalStatus; blockCode: string | null; category: string | null; reason: string | null; confidence: number | null; userText: string | null; assistantText: string | null; responseText: string | null; errorCode: string | null; errorMessage: string | null; userRecentBlockCount?: number; triggeredRules?: { id: string; timeWindowMinutes: number; blockThreshold: number }[] };
type ImageRow = { id: string; createdAt: string; updatedAt: string; userId: string; user: any | null; sessionId: string; sessionName: string | null; messageId: string | null; placeholderIndex: number; tag: string; size: string; provider: string; imageModelId: string; imageModelName: string | null; status: string; fileId: string | null; file: Misskey.entities.DriveFile | null; errorCode: string | null; errorMessage: string | null; cost: number; isBlocked: boolean; blockedReason: string | null; autoCleanedAt: string | null; autoCleanedReason: string | null };
type AgentLog = { id: string; createdAt: string; type: string; info: Record<string, unknown>; userId: string; user: any };
type ModelReportRow = { id: string; createdAt: string; userId: string; user: any | null; modelKind: 'chat' | 'image'; modelId: string; modelName: string; reasonType: 'unavailable' | 'degraded' | 'slow' | 'errors' | 'other'; comment: string | null; resolvedAt: string | null; resolvedByUserId: string | null; resolutionMessage: string | null };

type Summary = { pendingCharacters: number; pendingStyles: number; pendingTotal: number; bannedCharacters: number; bannedSessions: number; blockedExternalAudits: number; blockedImages: number; recentOperations: number; unresolvedModelReports?: number; pendingReviewSessions?: number; autoAiReviewEnabled?: boolean; hasExternalAuditModels?: boolean; externalAuditModelCount?: number };

const api = misskeyApi as unknown as <T>(endpoint: string, data?: Record<string, unknown>) => Promise<T>;
const props = defineProps<{ view?: string }>();
const router = useRouter();
const viewKeys: ViewKey[] = ['overview', 'queue', 'library', 'sessions', 'externalAudit', 'review', 'images', 'modelReports', 'logs'];

function resolveView(view?: string): ViewKey {
	return viewKeys.includes(view as ViewKey) ? view as ViewKey : 'overview';
}

const activeView = ref<ViewKey>(resolveView(props.view));
watch(() => props.view, view => {
	activeView.value = resolveView(view);
});

const summaryLoading = ref(false);
const summary = ref<Summary | null>(null);
// 全部翻页 tab 统一页大小：控制单页查询与关联打包的成本
const PAGE_SIZE = 30;
// queue 与 library 的筛选条件彼此独立，避免概览页跳转到待处理时覆盖内容库筛选
const queueFilters = reactive({ kind: 'all', query: '', userId: '' });
const libraryFilters = reactive({ kind: 'all', status: 'all', query: '', userId: '' });

// 审核列表分页
const reviewPagination = useGovernancePagination<ReviewRow>(async (untilId) => {
	const isQueue = activeView.value === 'queue';
	const filters = isQueue ? queueFilters : libraryFilters;
	const rows = await api<ReviewRow[]>('admin/agents/governance/review/list', {
		kind: filters.kind,
		status: isQueue ? 'pending' : libraryFilters.status,
		query: filters.query.trim() || null,
		userId: filters.userId.trim() || null,
		limit: PAGE_SIZE + 1,
		untilId,
	});
	return rows;
}, { pageSize: PAGE_SIZE });
const reviewRows = reviewPagination.items;
const reviewLoading = reviewPagination.loading;
const reviewHasMore = reviewPagination.hasMore;

const sessionFilters = reactive({ userId: '', sessionId: '' });

function openSessionReview(sessionId: string, messageId?: string) {
	const query = messageId != null ? `?messageId=${encodeURIComponent(messageId)}` : '';
	const path = `/admin/agent-session/${encodeURIComponent(sessionId)}${query}`;
	if (preferMobileNavigation()) {
		router.pushByPath(path, 'forcePage');
	} else {
		window.open(path, '_blank', 'noopener');
	}
}

// 内容库审查独立页：电脑新标签页，手机/App 站内跳转（同会话审查）
function openLibraryReview(row: ReviewRow) {
	const path = `/admin/agent-library/${row.kind}/${row.id}`;
	if (preferMobileNavigation()) {
		router.pushByPath(path, 'forcePage');
	} else {
		window.open(path, '_blank', 'noopener');
	}
}

// 会话列表分页
const sessionsPagination = useGovernancePagination<SessionRow>(async (untilId) => {
		return await api<SessionRow[]>('admin/agents/governance/sessions/list', {
			userId: sessionFilters.userId.trim() || null,
			sessionId: sessionFilters.sessionId.trim() || null,
			limit: PAGE_SIZE + 1,
			untilId,
		});
	}, { pageSize: PAGE_SIZE });
const sessions = sessionsPagination.items;
const sessionsLoading = sessionsPagination.loading;
const sessionsHasMore = sessionsPagination.hasMore;

const messagesSearched = ref(false);
const messageFilters = reactive({ userId: '', sessionId: '', characterId: '', role: 'all', query: '' });

// 消息检索分页
const messagesPagination = useGovernancePagination<MessageRow>(async (untilId) => {
	const payload: Record<string, unknown> = { limit: PAGE_SIZE + 1, untilId };
	const userId = messageFilters.userId.trim();
	const sessionId = messageFilters.sessionId.trim();
	const characterId = messageFilters.characterId.trim();
	const query = messageFilters.query.trim();
	if (userId) payload.userId = userId;
	if (sessionId) payload.sessionId = sessionId;
	if (characterId) payload.characterId = characterId;
	if (messageFilters.role !== 'all') payload.role = messageFilters.role;
	if (query) payload.query = query;
	return await api<MessageRow[]>('admin/agents/governance/messages/list', payload);
}, { pageSize: PAGE_SIZE });
const messages = messagesPagination.items;
const messagesLoading = messagesPagination.loading;
const messagesHasMore = messagesPagination.hasMore;

const externalFilters = reactive({ status: 'block' as ExternalStatus | 'all', blockCode: '', userId: '', sessionId: '', modelId: '', query: '' });

// 外审列表分页；status 的 enum 不接受 null，「全部」与空筛选字段一律不发送
const externalPagination = useGovernancePagination<ExternalAuditRow>(async (untilId) => {
	const payload: Record<string, unknown> = { limit: PAGE_SIZE + 1, untilId };
	if (externalFilters.status !== 'all') payload.status = externalFilters.status;
	const blockCode = externalFilters.blockCode.trim();
	const userId = externalFilters.userId.trim();
	const sessionId = externalFilters.sessionId.trim();
	const modelId = externalFilters.modelId.trim();
	const query = externalFilters.query.trim();
	if (blockCode) payload.blockCode = blockCode;
	if (userId) payload.userId = userId;
	if (sessionId) payload.sessionId = sessionId;
	if (modelId) payload.modelId = modelId;
	if (query) payload.query = query;
	return await api<ExternalAuditRow[]>('admin/agents/governance/external-audit/list', payload);
}, { pageSize: PAGE_SIZE });
const externalAudits = externalPagination.items;
const externalLoading = externalPagination.loading;
const externalHasMore = externalPagination.hasMore;

const imageFilters = reactive({ userId: '', sessionId: '', messageId: '', imageModelId: '', status: '', blocked: '', query: '' });

// 绘图模型筛选项来自站点配置；首次载入生图列表时拉取一次
const imageModels = ref<{ id: string; name: string }[]>([]);
let imageModelsLoaded = false;
const imageModelItems = computed(() => {
	const items = [{ value: '', label: '全部' }, ...imageModels.value.map(m => ({ value: m.id, label: m.name }))];
	// 已持久化的筛选值若不在当前配置中（模型已下架），仍须能显示并清除
	if (imageFilters.imageModelId !== '' && !items.some(i => i.value === imageFilters.imageModelId)) {
		items.push({ value: imageFilters.imageModelId, label: imageFilters.imageModelId });
	}
	return items;
});

async function ensureImageModels() {
	if (imageModelsLoaded) return;
	imageModelsLoaded = true;
	try {
		imageModels.value = await api<{ id: string; name: string }[]>('admin/agents/governance/images/models', {});
	} catch {
		imageModelsLoaded = false;
	}
}

// 图片列表分页
const imagesPagination = useGovernancePagination<ImageRow>(async (untilId) => {
	return await api<ImageRow[]>('admin/agents/governance/images/list', {
		userId: imageFilters.userId.trim() || null,
		sessionId: imageFilters.sessionId.trim() || null,
		messageId: imageFilters.messageId.trim() || null,
		imageModelId: imageFilters.imageModelId || null,
		status: imageFilters.status || null,
		blocked: imageFilters.blocked === '' ? null : imageFilters.blocked === 'true',
		query: imageFilters.query.trim() || null,
		limit: PAGE_SIZE + 1,
		untilId,
	});
}, { pageSize: PAGE_SIZE });
const images = imagesPagination.items;
const imagesLoading = imagesPagination.loading;
const imagesHasMore = imagesPagination.hasMore;

const logType = ref('all');

// 日志列表分页
const logsPagination = useGovernancePagination<AgentLog>(async (untilId) => {
	return await api<AgentLog[]>('admin/agents/governance/logs/list', { type: logType.value, limit: PAGE_SIZE + 1, untilId });
}, { pageSize: PAGE_SIZE });
const logs = logsPagination.items;
const logsLoading = logsPagination.loading;
const logsHasMore = logsPagination.hasMore;

const modelReportFilters = reactive({ status: 'unresolved', modelKind: '', reasonType: '', userId: '', modelId: '', query: '' });

// 模型上报列表分页
const modelReportsPagination = useGovernancePagination<ModelReportRow>(async (untilId) => {
	const payload: Record<string, unknown> = { limit: PAGE_SIZE + 1, untilId };
	if (modelReportFilters.status) payload.status = modelReportFilters.status;
	if (modelReportFilters.modelKind) payload.modelKind = modelReportFilters.modelKind;
	if (modelReportFilters.reasonType) payload.reasonType = modelReportFilters.reasonType;
	if (modelReportFilters.userId.trim()) payload.userId = modelReportFilters.userId.trim();
	if (modelReportFilters.modelId.trim()) payload.modelId = modelReportFilters.modelId.trim();
	if (modelReportFilters.query.trim()) payload.query = modelReportFilters.query.trim();
	return await api<ModelReportRow[]>('admin/agents/governance/model-reports/list', payload);
}, { pageSize: PAGE_SIZE });
const modelReports = modelReportsPagination.items;
const modelReportsLoading = modelReportsPagination.loading;
const modelReportsHasMore = modelReportsPagination.hasMore;

async function loadModelReports(reset: boolean) {
	await modelReportsPagination.load(reset);
	if (modelReportsPagination.error.value) {
		os.alert({ type: 'error', text: formatApiError(modelReportsPagination.error.value) });
	}
}

function resetModelReportFilters() {
	Object.assign(modelReportFilters, { status: 'unresolved', modelKind: '', reasonType: '', userId: '', modelId: '', query: '' });
	saveFilters();
}

const modelReportKindItems = [{ value: '', label: '全部' }, { value: 'chat', label: '对话模型' }, { value: 'image', label: '绘图模型' }];
const modelReportStatusItems = [{ value: '', label: '全部' }, { value: 'resolved', label: '已处理' }, { value: 'unresolved', label: '未处理' }];
const modelReportReasonItems = [{ value: '', label: '全部' }, { value: 'unavailable', label: '长时间不可用' }, { value: 'degraded', label: '降智' }, { value: 'slow', label: '响应缓慢' }, { value: 'errors', label: '频繁报错' }, { value: 'other', label: '其他' }];

function modelReportReasonLabel(t: string): string {
	return modelReportReasonItems.find(i => i.value === t)?.label ?? t;
}

async function resolveModelReport(row: ModelReportRow) {
	const { canceled, result } = await os.form('标记上报已处理', {
		message: {
			type: 'string',
			label: '通知用户的信息',
			description: '可留空。留空时将通知用户：“上报的模型已恢复”。',
			required: false,
			multiline: true,
		},
	});
	if (canceled) return;
	const message = typeof result.message === 'string' ? result.message.trim() : '';
	if (message.length > 2000) {
		os.alert({ type: 'warning', text: '通知信息不能超过 2000 字。' });
		return;
	}
	try {
		await api('admin/agents/governance/model-reports/resolve', {
			id: row.id,
			message: message || null,
		});
		os.toast('已标记处理并通知用户');
		modelReports.value = modelReportFilters.status === 'unresolved'
			? modelReports.value.filter(r => r.id !== row.id)
			: modelReports.value.map(r => r.id === row.id ? { ...r, resolvedAt: new Date().toISOString(), resolutionMessage: message || null } : r);
		logsPagination.reset();
		void loadSummary();
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	}
}

// 复审列表 - 以用户为中心（offset 真实分页：与 useGovernancePagination 相同的 reset 语义——
// 在途请求期间收到 reset 不丢弃、按世代作废旧响应，避免旧筛选结果落地或 reset 被吞）
const reviewUserFilter = ref('');
const reviewListLoading = ref(false);
const reviewListError = ref<string | null>(null);
const reviewListHasMore = ref(false);
const reviewUserCards = ref<ReviewUserCard[]>([]);
const expandedReviewUsers = reactive(new Set<string>());
const reviewOffset = ref(0);
let reviewListEpoch = 0;
let reviewListQueuedReset = false;

type ReviewUserCard = {
	userId: string;
	sessionId: string | null;
	sessionName: string | null;
	sessionModerationBanned: boolean;
	user: any | null;
	isSuspended: boolean;
	suspendedUntil: string | null;
	moderationNote: string | null;
	blockCount: number;
	latestBlockAt: string | null;
	reviewUntilId: string;
	userReviewUntilId: string;
	logs: ReviewLogEntry[];
};

type ReviewLogEntry = {
	id: string;
	createdAt: string;
	sessionId: string | null;
	sessionName: string | null;
	sessionModerationBanned: boolean;
	characterName: string;
	blockCode: string | null;
	category: string | null;
	reason: string | null;
	userText: string | null;
	assistantText: string | null;
};

async function loadReviewListItems(reset: boolean) {
	if (reviewListLoading.value) {
		if (reset) {
			reviewListEpoch++;
			reviewListQueuedReset = true;
		}
		return;
	}
	if (reset) {
		reviewListEpoch++;
		reviewOffset.value = 0;
		reviewListHasMore.value = false;
		expandedReviewUsers.clear();
	}
	reviewListLoading.value = true;
	reviewListError.value = null;
	const myEpoch = reviewListEpoch;
	try {
		const rows = await api<ReviewUserCard[]>('admin/agents/governance/external-audit/review-list', {
			userId: reviewUserFilter.value.trim() || null,
			limit: PAGE_SIZE + 1,
			offset: reviewOffset.value,
		});
		if (myEpoch !== reviewListEpoch) return; // 已被后续 reset 作废的旧响应
		const existingIds = new Set(reset ? [] : reviewUserCards.value.map(reviewCardKey));
		const rawPage = rows.slice(0, PAGE_SIZE);
		const pageRows = rawPage.filter(card => {
			const key = reviewCardKey(card);
			if (existingIds.has(key)) return false;
			existingIds.add(key);
			return true;
		});
		reviewListHasMore.value = rows.length > PAGE_SIZE;
		reviewUserCards.value = reset ? pageRows : [...reviewUserCards.value, ...pageRows];
		// The server offset advances over raw rows, including duplicates from changing sort order.
		reviewOffset.value += rawPage.length;
	} catch (err) {
		if (myEpoch !== reviewListEpoch) return;
		reviewListError.value = formatApiError(err);
		if (reviewUserCards.value.length > 0) os.alert({ type: 'error', text: reviewListError.value });
	} finally {
		reviewListLoading.value = false;
		if (reviewListQueuedReset) {
			reviewListQueuedReset = false;
			void loadReviewListItems(true);
		}
	}
}

function loadMoreReviewUsers() {
	void loadReviewListItems(false);
}

function resetReviewListFilters() {
	reviewUserFilter.value = '';
	saveFilters();
}

// 复审卡片以「用户 + 会话」为一组
function reviewCardKey(card: { userId: string; sessionId: string | null }): string {
	return `${card.userId}:${card.sessionId ?? ''}`;
}

function toggleReviewUserExpand(key: string) {
	if (expandedReviewUsers.has(key)) {
		expandedReviewUsers.delete(key);
	} else {
		expandedReviewUsers.add(key);
	}
}

async function ignoreReviewUser(card: ReviewUserCard) {
	const userName = card.user ? `@${userAcct(card.user)}` : card.userId;
	const { canceled } = await os.confirm({
		type: 'question',
		title: '忽略复审',
		text: `确定忽略用户 ${userName} 在会话「${card.sessionName || card.sessionId || '无会话'}」的 ${card.blockCount} 条外审拦截记录？忽略后这批记录将标记为已审阅，该用户后续再次触发复审时仍会出现在列表中。`,
	});
	if (canceled) return;
	try {
		await api('admin/agents/governance/external-audit/review-ignore', {
			userId: card.userId,
			untilId: card.reviewUntilId,
			sessionId: card.sessionId,
		});
		os.toast('已忽略');
		await Promise.all([loadSummary(), loadReviewListItems(true)]);
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	}
}

const headerTabs = computed(() => [
	{ key: 'overview', title: '概览', icon: 'ti ti-dashboard' },
	{ key: 'queue', title: summary.value?.pendingTotal ? `待处理 ${summary.value.pendingTotal}` : '待处理', icon: 'ti ti-inbox', indicated: (summary.value?.pendingTotal ?? 0) > 0 },
	{ key: 'modelReports', title: summary.value?.unresolvedModelReports ? `模型上报 ${summary.value.unresolvedModelReports}` : '模型上报', icon: 'ti ti-flag', indicated: (summary.value?.unresolvedModelReports ?? 0) > 0 },
	{ key: 'library', title: '内容库', icon: 'ti ti-cards' },
	{ key: 'sessions', title: '会话治理', icon: 'ti ti-messages' },
	{ key: 'externalAudit', title: '外审拦截', icon: 'ti ti-shield-check' },
	{ key: 'review', title: summary.value?.pendingReviewSessions ? `复审 ${summary.value.pendingReviewSessions}` : '复审', icon: 'ti ti-shield-exclamation', indicated: (summary.value?.pendingReviewSessions ?? 0) > 0 },
	{ key: 'images', title: 'AI 生图', icon: 'ti ti-photo-shield' },
	{ key: 'logs', title: '操作日志', icon: 'ti ti-history' },
]);
const headerActions = computed(() => [{
	icon: 'ti ti-refresh',
	text: '刷新',
	handler: refreshCurrentView,
}]);
const summaryCards = computed(() => [
	{ key: 'pending', label: '待处理审核', value: summary.value?.pendingTotal ?? '—', icon: 'ti ti-inbox', go: () => openFiltered('queue', () => { Object.assign(queueFilters, { kind: 'all', query: '', userId: '' }); }) },
	{ key: 'characters', label: '待审角色', value: summary.value?.pendingCharacters ?? '—', icon: 'ti ti-user', go: () => openFiltered('queue', () => { Object.assign(queueFilters, { kind: 'character', query: '', userId: '' }); }) },
	{ key: 'styles', label: '待审风格', value: summary.value?.pendingStyles ?? '—', icon: 'ti ti-palette', go: () => openFiltered('queue', () => { Object.assign(queueFilters, { kind: 'style', query: '', userId: '' }); }) },
	{ key: 'reports', label: '未处理上报', value: summary.value?.unresolvedModelReports ?? '—', icon: 'ti ti-flag', go: () => openFiltered('modelReports', () => { Object.assign(modelReportFilters, { status: 'unresolved', modelKind: '', reasonType: '', userId: '', modelId: '', query: '' }); }) },
	{ key: 'bannedCharacters', label: '封禁角色', value: summary.value?.bannedCharacters ?? '—', icon: 'ti ti-user-off', go: () => openFiltered('library', () => { Object.assign(libraryFilters, { kind: 'character', status: 'all', query: '', userId: '' }); }) },
	{ key: 'review', label: '待复审会话', value: summary.value?.pendingReviewSessions ?? '—', icon: 'ti ti-shield-exclamation', go: () => openFiltered('review', () => { reviewUserFilter.value = ''; }) },
	{ key: 'external', label: '外审拦截', value: summary.value?.blockedExternalAudits ?? '—', icon: 'ti ti-shield-check', go: () => openFiltered('externalAudit', () => { Object.assign(externalFilters, { status: 'block', blockCode: '', userId: '', sessionId: '', modelId: '', query: '' }); }) },
	{ key: 'images', label: '封禁图片', value: summary.value?.blockedImages ?? '—', icon: 'ti ti-photo-shield', go: () => openFiltered('images', () => { Object.assign(imageFilters, { userId: '', sessionId: '', messageId: '', imageModelId: '', status: '', blocked: 'true', query: '' }); }) },
	{ key: 'sessions', label: '封禁会话', value: summary.value?.bannedSessions ?? '—', icon: 'ti ti-messages', go: () => openFiltered('sessions', () => { Object.assign(sessionFilters, { userId: '', sessionId: '' }); }) },
	{ key: 'logs', label: '治理操作', value: summary.value?.recentOperations ?? '—', icon: 'ti ti-history', go: () => openFiltered('logs', () => { logType.value = 'all'; }) },
]);

let skipFilterAutoApply = false;
let forceReloadOnNextView: ViewKey | null = null;

function cancelViewApplier(view: ViewKey) {
	if (view === 'queue') queueApplier.cancel();
	else if (view === 'library') libraryApplier.cancel();
	else if (view === 'sessions') sessionsApplier.cancel();
	else if (view === 'externalAudit') externalApplier.cancel();
	else if (view === 'review') reviewUsersApplier.cancel();
	else if (view === 'images') imagesApplier.cancel();
	else if (view === 'modelReports') modelReportsApplier.cancel();
	else if (view === 'logs') logsApplier.cancel();
}

function resetViewPagination(view: ViewKey) {
	if (view === 'queue' || view === 'library') reviewPagination.reset();
	else if (view === 'sessions') sessionsPagination.reset();
	else if (view === 'externalAudit') externalPagination.reset();
	else if (view === 'images') imagesPagination.reset();
	else if (view === 'modelReports') modelReportsPagination.reset();
	else if (view === 'logs') logsPagination.reset();
}

function loadView(view: ViewKey) {
	if (view === 'overview') void loadSummary();
	else if (view === 'queue' || view === 'library') void loadReviewList(true);
	else if (view === 'sessions') void loadSessions(true);
	else if (view === 'externalAudit') void loadExternalAudits(true);
	else if (view === 'review') void loadReviewListItems(true);
	else if (view === 'images') void loadImages(true);
	else if (view === 'modelReports') void loadModelReports(true);
	else void loadLogs(true);
}

/** 概览卡片跳转：抑制筛选防抖、取消在途 applier 并重置旧分页，切 tab 后立即单次加载目标列表 */
function openFiltered(view: ViewKey, applyFilter: () => void) {
	skipFilterAutoApply = true;
	cancelViewApplier(view);
	resetViewPagination(view);
	applyFilter();
	saveFilters();
	void nextTick(() => { skipFilterAutoApply = false; });
	if (activeView.value === view) {
		loadView(view);
		return;
	}
	forceReloadOnNextView = view;
	activeView.value = view;
}

const kindItems = [{ value: 'all', label: '全部' }, { value: 'character', label: '角色' }, { value: 'style', label: '风格提示词' }];
const reviewStatusItems = [{ value: 'all', label: '全部' }, { value: 'pending', label: '待审' }, { value: 'published', label: '已发布' }, { value: 'rejected', label: '已拒绝' }, { value: 'draft', label: '草稿' }];
const roleItems = [{ value: 'all', label: '全部' }, { value: 'user', label: '用户' }, { value: 'assistant', label: '智能体' }, { value: 'system', label: '系统' }];
const externalStatusItems = [{ value: 'block', label: '已拦截' }, { value: 'allow', label: '已放行' }, { value: 'failed', label: '模型失败' }, { value: 'all_failed', label: '全部失败放行' }, { value: 'all', label: '全部' }];
const imageStatusItems = [{ value: '', label: '全部' }, { value: 'generating', label: '生成中' }, { value: 'succeeded', label: '成功' }, { value: 'failed', label: '失败' }, { value: 'blocked', label: '已封禁' }, { value: 'auto_cleaned', label: '图片已被清理' }];
const blockedItems = [{ value: '', label: '全部' }, { value: 'true', label: '已封禁' }, { value: 'false', label: '未封禁' }];
const logTypeItems = [{ value: 'all', label: '全部' }, { value: 'resolveAgentReview', label: '审核处理' }, { value: 'resolveAgentModelReport', label: '上报已处理' }, { value: 'setAgentCharacterModerationBan', label: '角色封禁' }, { value: 'setAgentSessionModerationBan', label: '会话封禁' }];

definePage({ title: '智能体治理', icon: 'ti ti-shield-check' });

// 筛选条件持久化：全部 tab 的筛选随改随存，下次进入原样回填
const FILTER_STORAGE_KEY = 'agents-review-filters';

function saveFilters() {
	try {
		localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({
			queue: { kind: queueFilters.kind, query: queueFilters.query, userId: queueFilters.userId },
			library: { kind: libraryFilters.kind, status: libraryFilters.status, query: libraryFilters.query, userId: libraryFilters.userId },
			session: { userId: sessionFilters.userId, sessionId: sessionFilters.sessionId },
			message: { userId: messageFilters.userId, sessionId: messageFilters.sessionId, characterId: messageFilters.characterId, role: messageFilters.role, query: messageFilters.query },
			external: { status: externalFilters.status, blockCode: externalFilters.blockCode, userId: externalFilters.userId, sessionId: externalFilters.sessionId, modelId: externalFilters.modelId, query: externalFilters.query },
			image: { userId: imageFilters.userId, sessionId: imageFilters.sessionId, messageId: imageFilters.messageId, imageModelId: imageFilters.imageModelId, status: imageFilters.status, blocked: imageFilters.blocked, query: imageFilters.query },
			modelReport: { status: modelReportFilters.status, modelKind: modelReportFilters.modelKind, reasonType: modelReportFilters.reasonType, userId: modelReportFilters.userId, modelId: modelReportFilters.modelId, query: modelReportFilters.query },
			reviewUser: reviewUserFilter.value,
			logType: logType.value,
		}));
	} catch { /* ignore */ }
}

function restoreFilters() {
	try {
		const saved = localStorage.getItem(FILTER_STORAGE_KEY);
		if (!saved) return;
		const data = JSON.parse(saved);
		if (data.queue) Object.assign(queueFilters, data.queue);
		else if (data.review) Object.assign(queueFilters, { kind: data.review.kind ?? 'all', query: data.review.query ?? '', userId: data.review.userId ?? '' });
		if (data.library) Object.assign(libraryFilters, data.library);
		else if (data.review) Object.assign(libraryFilters, data.review);
		if (data.session) Object.assign(sessionFilters, data.session);
		if (data.message) Object.assign(messageFilters, data.message);
		if (data.external) Object.assign(externalFilters, data.external);
		if (data.image) Object.assign(imageFilters, data.image);
		if (data.modelReport) Object.assign(modelReportFilters, data.modelReport);
		if (typeof data.reviewUser === 'string') reviewUserFilter.value = data.reviewUser;
		if (data.logType) logType.value = data.logType;
	} catch { /* ignore */ }
}

// 须在 watcher 注册前、子组件读取 activeCount 前恢复（activeCount 决定筛选条默认展开）
restoreFilters();

function countActiveFilters(conditions: boolean[]): number {
	return conditions.reduce((n, c) => n + (c ? 1 : 0), 0);
}

const queueFilterActiveCount = computed(() => countActiveFilters([
	queueFilters.kind !== 'all',
	queueFilters.query.trim() !== '',
	queueFilters.userId.trim() !== '',
]));
const libraryFilterActiveCount = computed(() => countActiveFilters([
	libraryFilters.kind !== 'all',
	libraryFilters.status !== 'all',
	libraryFilters.query.trim() !== '',
	libraryFilters.userId.trim() !== '',
]));
const sessionFilterActiveCount = computed(() => countActiveFilters([
	sessionFilters.userId.trim() !== '',
	sessionFilters.sessionId.trim() !== '',
]));
const messageFilterActiveCount = computed(() => countActiveFilters([
	messageFilters.userId.trim() !== '',
	messageFilters.sessionId.trim() !== '',
	messageFilters.characterId.trim() !== '',
	messageFilters.role !== 'all',
	messageFilters.query.trim() !== '',
]));
const externalFilterActiveCount = computed(() => countActiveFilters([
	externalFilters.status !== 'block',
	externalFilters.blockCode.trim() !== '',
	externalFilters.userId.trim() !== '',
	externalFilters.sessionId.trim() !== '',
	externalFilters.modelId.trim() !== '',
	externalFilters.query.trim() !== '',
]));
const reviewUserFilterActiveCount = computed(() => countActiveFilters([reviewUserFilter.value.trim() !== '']));
const imageFilterActiveCount = computed(() => countActiveFilters([
	imageFilters.userId.trim() !== '',
	imageFilters.sessionId.trim() !== '',
	imageFilters.messageId.trim() !== '',
	imageFilters.imageModelId !== '',
	imageFilters.status !== '',
	imageFilters.blocked !== '',
	imageFilters.query.trim() !== '',
]));
const modelReportFilterActiveCount = computed(() => countActiveFilters([
	modelReportFilters.status !== 'unresolved',
	modelReportFilters.modelKind !== '',
	modelReportFilters.reasonType !== '',
	modelReportFilters.userId.trim() !== '',
	modelReportFilters.modelId.trim() !== '',
	modelReportFilters.query.trim() !== '',
]));
const logFilterActiveCount = computed(() => countActiveFilters([logType.value !== 'all']));

// 筛选自动应用：变更后 350ms 防抖触发；上次应用未完成时排队补发一次，避免条件与结果错位
function createFilterApplier(apply: () => Promise<void>) {
	let timer: number | null = null;
	let running = false;
	let queued = false;

	const flush = async () => {
		if (running) {
			queued = true;
			return;
		}
		running = true;
		try {
			await apply();
		} finally {
			running = false;
		}
		if (queued) {
			queued = false;
			void flush();
		}
	};

	const trigger = () => {
		if (timer != null) window.clearTimeout(timer);
		timer = window.setTimeout(() => {
			timer = null;
			void flush();
		}, 350);
	};

	const cancel = () => {
		queued = false;
		if (timer != null) {
			window.clearTimeout(timer);
			timer = null;
		}
	};

	onUnmounted(cancel);
	return { trigger, cancel };
}

const queueApplier = createFilterApplier(() => loadReviewList(true));
const libraryApplier = createFilterApplier(() => loadReviewList(true));
const sessionsApplier = createFilterApplier(() => loadSessions(true));
const messagesApplier = createFilterApplier(() => searchMessages());
const externalApplier = createFilterApplier(() => loadExternalAudits(true));
const imagesApplier = createFilterApplier(() => loadImages(true));
const modelReportsApplier = createFilterApplier(() => loadModelReports(true));
const reviewUsersApplier = createFilterApplier(() => loadReviewListItems(true));
const logsApplier = createFilterApplier(() => loadLogs(true));

// 消息检索保持「未检索不拉取」语义：重置仅清空条件与结果，不触发自动检索
let skipMessageAutoApply = false;

watch(queueFilters, () => {
	saveFilters();
	if (!skipFilterAutoApply && activeView.value === 'queue') queueApplier.trigger();
});
watch(libraryFilters, () => {
	saveFilters();
	if (!skipFilterAutoApply && activeView.value === 'library') libraryApplier.trigger();
});
watch(sessionFilters, () => { saveFilters(); if (!skipFilterAutoApply) sessionsApplier.trigger(); });
watch(messageFilters, () => {
	saveFilters();
	if (skipMessageAutoApply || skipFilterAutoApply) return;
	messagesApplier.trigger();
});
watch(externalFilters, () => { saveFilters(); if (!skipFilterAutoApply) externalApplier.trigger(); });
watch(imageFilters, () => { saveFilters(); if (!skipFilterAutoApply) imagesApplier.trigger(); });
watch(modelReportFilters, () => { saveFilters(); if (!skipFilterAutoApply) modelReportsApplier.trigger(); });
watch(reviewUserFilter, () => { saveFilters(); if (!skipFilterAutoApply) reviewUsersApplier.trigger(); });
watch(logType, () => { saveFilters(); if (!skipFilterAutoApply) logsApplier.trigger(); });

async function loadSummary() {
	summaryLoading.value = true;
	try {
		summary.value = await api<Summary>('admin/agents/governance/summary', {});
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		summaryLoading.value = false;
	}
}

watch(activeView, view => {
	const url = new URL(router.getCurrentFullPath(), window.location.origin);
	if (view === 'overview') url.searchParams.delete('view');
	else url.searchParams.set('view', view);
	const path = `${url.pathname}${url.search}${url.hash}`;
	if (path !== router.getCurrentFullPath()) router.replaceByPath(path);
	const force = forceReloadOnNextView === view;
	if (force) forceReloadOnNextView = null;
	if (view === 'overview') {
		void loadSummary();
		return;
	} else if (view === 'queue' || view === 'library') {
		void loadReviewList(true);
	} else if (view === 'sessions' && (force || sessions.value.length === 0)) {
		void loadSessions(true);
	} else if (view === 'externalAudit' && (force || externalAudits.value.length === 0)) {
		void loadExternalAudits(true);
	} else if (view === 'review') {
		void loadReviewListItems(true);
	} else if (view === 'images' && (force || images.value.length === 0)) {
		void loadImages(true);
	} else if (view === 'modelReports' && (force || modelReports.value.length === 0)) {
		void loadModelReports(true);
	} else if (view === 'logs' && (force || logs.value.length === 0)) {
		void loadLogs(true);
	}
});

async function refreshCurrentView() {
	await loadSummary();
	if (activeView.value === 'overview') return;
	if (activeView.value === 'queue' || activeView.value === 'library') await loadReviewList(true);
	else if (activeView.value === 'sessions') await loadSessions(true);
	else if (activeView.value === 'externalAudit') await loadExternalAudits(true);
	else if (activeView.value === 'review') await loadReviewListItems(true);
	else if (activeView.value === 'images') await loadImages(true);
	else if (activeView.value === 'modelReports') await loadModelReports(true);
	else await loadLogs(true);
}

async function loadReviewList(reset: boolean) {
	await reviewPagination.load(reset);
	if (reviewPagination.error.value && (!reset || reviewRows.value.length > 0)) {
		os.alert({ type: 'error', text: formatApiError(reviewPagination.error.value) });
	}
}

function loadMoreReviews() {
	reviewPagination.error.value = null;
	void loadReviewList(false);
}

// 各重置函数只恢复默认值并落盘，列表刷新由对应 watcher 的自动应用统一触发
function resetQueueFilters() {
	Object.assign(queueFilters, { kind: 'all', query: '', userId: '' });
	saveFilters();
}

function resetLibraryFilters() {
	Object.assign(libraryFilters, { kind: 'all', status: 'all', query: '', userId: '' });
	saveFilters();
}

const autoAiUpdating = ref(false);
const aiReviewBusyKeys = reactive(new Set<string>());
let queueAiPollTimer: number | null = null;
let queueAiPollEpoch = 0;

function aiItemKey(row: Pick<ReviewRow, 'kind' | 'id'>): string {
	return `${row.kind}:${row.id}`;
}

function isAiReviewBusy(row: Pick<ReviewRow, 'kind' | 'id'>): boolean {
	return aiReviewBusyKeys.has(aiItemKey(row));
}

function aiRiskLevelLabel(level: ReviewAiSuggestion['riskLevel']): string {
	if (level === 'low') return '低风险';
	if (level === 'medium') return '需关注';
	if (level === 'high') return '高风险';
	return '未评级';
}

function aiRecommendationLabel(rec: ReviewAiSuggestion['recommendation']): string {
	if (rec === 'approve_suggested') return '建议通过';
	if (rec === 'caution') return '建议复核';
	if (rec === 'reject_suggested') return '建议拒绝';
	return '暂无倾向';
}

function openExternalAuditSettings() {
	router.pushByPath('/admin/agents-settings?view=externalAudit');
}

async function toggleAutoAiReview(enabled: boolean) {
	if (autoAiUpdating.value || !iAmModerator) return;
	if (enabled && summary.value != null && !summary.value.hasExternalAuditModels) {
		os.alert({ type: 'warning', text: '尚未配置外审模型，请先前往配置。' });
		return;
	}
	autoAiUpdating.value = true;
	try {
		const res = await api<{ ok?: boolean; autoAiReviewEnabled: boolean; hasExternalAuditModels?: boolean }>('admin/agents/governance/review/set-auto-ai', { enabled });
		if (summary.value) {
			summary.value = {
				...summary.value,
				autoAiReviewEnabled: res.autoAiReviewEnabled,
				...(typeof res.hasExternalAuditModels === 'boolean' ? { hasExternalAuditModels: res.hasExternalAuditModels } : {}),
			};
		}
		os.toast(res.autoAiReviewEnabled ? '已开启自动 AI 初审' : '已关闭自动 AI 初审');
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		autoAiUpdating.value = false;
	}
}

async function triggerItemAiReview(row: ReviewRow) {
	const key = aiItemKey(row);
	if (aiReviewBusyKeys.has(key) || !iAmModerator) return;
	if (summary.value != null && !summary.value.hasExternalAuditModels) {
		os.alert({ type: 'warning', text: '尚未配置外审模型，请先前往配置。' });
		return;
	}
	aiReviewBusyKeys.add(key);
	try {
		const res = await api<{ reviewAiSuggestion: ReviewAiSuggestion }>('admin/agents/governance/review/ai-review', {
			kind: row.kind,
			id: row.id,
		});
		reviewRows.value = reviewRows.value.map(item => (
			item.kind === row.kind && item.id === row.id
				? { ...item, reviewAiSuggestion: res.reviewAiSuggestion }
				: item
		));
		if (res.reviewAiSuggestion.status === 'failed') {
			os.alert({ type: 'error', text: res.reviewAiSuggestion.errorMessage || 'AI 审查失败' });
		} else {
			os.toast('AI 审查已完成');
		}
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		aiReviewBusyKeys.delete(key);
	}
}

function stopQueueAiPoll() {
	queueAiPollEpoch++;
	if (queueAiPollTimer != null) {
		window.clearTimeout(queueAiPollTimer);
		queueAiPollTimer = null;
	}
}

function syncQueueAiPoll() {
	stopQueueAiPoll();
	if (activeView.value !== 'queue') return;
	const hasPendingAi = reviewRows.value.some(r => r.reviewStatus === 'pending' && r.reviewAiSuggestion?.status === 'pending');
	if (!hasPendingAi) return;
	const myEpoch = queueAiPollEpoch;
	queueAiPollTimer = window.setTimeout(async () => {
		queueAiPollTimer = null;
		if (myEpoch !== queueAiPollEpoch || activeView.value !== 'queue') return;
		const filterSnapshot = JSON.stringify({
			kind: queueFilters.kind,
			query: queueFilters.query.trim(),
			userId: queueFilters.userId.trim(),
		});
		try {
			const freshRows = await api<ReviewRow[]>('admin/agents/governance/review/list', {
				kind: queueFilters.kind,
				status: 'pending',
				query: queueFilters.query.trim() || null,
				userId: queueFilters.userId.trim() || null,
				limit: Math.min(200, Math.max(PAGE_SIZE, reviewRows.value.length) + 1),
				untilId: null,
			});
			const latestSnapshot = JSON.stringify({
				kind: queueFilters.kind,
				query: queueFilters.query.trim(),
				userId: queueFilters.userId.trim(),
			});
			if (myEpoch !== queueAiPollEpoch || activeView.value !== 'queue' || latestSnapshot !== filterSnapshot) return;
			const freshByKey = new Map(freshRows.map(r => [aiItemKey(r), r]));
			reviewRows.value = reviewRows.value.map(existing => {
				const fresh = freshByKey.get(aiItemKey(existing));
				if (fresh == null) return existing;
				return { ...existing, reviewAiSuggestion: fresh.reviewAiSuggestion ?? null };
			});
		} catch {
			// 静默轮询失败不影响当前列表展示，下个周期继续检查
		}
		if (myEpoch === queueAiPollEpoch) syncQueueAiPoll();
	}, 4000);
}

watch([activeView, reviewRows], () => {
	syncQueueAiPoll();
}, { flush: 'post' });

onUnmounted(stopQueueAiPoll);

async function loadSessions(reset: boolean) {
	await sessionsPagination.load(reset);
	if (sessionsPagination.error.value) {
		os.alert({ type: 'error', text: formatApiError(sessionsPagination.error.value) });
	}
}

function loadMoreSessions() {
	sessionsPagination.error.value = null;
	void loadSessions(false);
}

function resetSessionFilters() {
	Object.assign(sessionFilters, { userId: '', sessionId: '' });
	saveFilters();
}

async function toggleSessionBan(row: SessionRow) {
	// 解封保持简单流程
	if (row.moderationBanned) {
		const { canceled, result } = await os.form('解封会话', {
			reason: { type: 'string', label: '处理原因', required: false, multiline: true },
		});
		if (canceled) return;
		try {
			await api('admin/agents/governance/sessions/set-banned', { sessionId: row.id, banned: false, reason: result.reason || null });
			patchSessionBanned([row.id], false);
			os.toast('已解封');
			void loadSummary();
		} catch (err) {
			os.alert({ type: 'error', text: formatApiError(err) });
		}
		return;
	}

	// 封禁走与复审处理相同的快捷处理对话框，支持同时封禁用户
	let dialogSessions: QuickActionSession[] = [{ id: row.id, name: row.name, banned: row.moderationBanned }];
	try {
		const userSessions = await api<SessionRow[]>('admin/agents/governance/sessions/list', { userId: row.userId, limit: 100 });
		if (userSessions.length > 0) {
			dialogSessions = userSessions.map(s => ({ id: s.id, name: s.name, banned: s.moderationBanned }));
		}
	} catch {
		// 拉取失败时兜底只用当前会话，保证操作可用
	}

	const result = await new Promise<QuickActionResult | null>(resolve => {
		const { dispose } = os.popup(MkAgentQuickActionDialog, {
			userName: row.user ? `@${userAcct(row.user)}` : row.userId,
			sessions: dialogSessions,
			defaultSelectedIds: [row.id],
			defaultSuspendHours: -1,
			moderatorName: $i?.username ?? '',
		}, {
			done: (res) => { resolve(res); dispose(); },
			cancel: () => { resolve(null); dispose(); },
			closed: () => { resolve(null); dispose(); },
		});
	});
	if (!result) return;

	try {
		const res = await api<Record<string, unknown>>('admin/agents/governance/quick-action', {
			sessionIds: result.sessionIds,
			sessionBanReason: result.sessionBanReason,
			suspendDurationHours: result.suspendDurationHours,
			userSuspendReason: result.userSuspendReason,
			violationCategory: result.violationCategory,
			moderationNote: result.moderationNote,
		});
		const parts: string[] = [];
		if (res.sessionsBanned) parts.push(`${res.sessionsBanned} 个会话已封禁`);
		if (res.userSuspended) parts.push(`用户已封禁（${res.suspendDurationHours === 0 ? '永久' : `${res.suspendDurationHours}小时`}）`);
		if (res.noteAdded) parts.push('管理笔记已记录');
		os.toast(parts.join('，') || '处理完成');
		patchSessionBanned(result.sessionIds, true);
		void loadSummary();
		if (reviewUserCards.value.length > 0) void loadReviewListItems(true);
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	}
}

/** 封禁/解封后就地改行状态，保留当前翻页与滚动位置 */
function patchSessionBanned(ids: string[], banned: boolean) {
	const set = new Set(ids);
	sessions.value = sessions.value.map(s => set.has(s.id) ? { ...s, moderationBanned: banned } : s);
}

async function searchMessages() {
	messagesSearched.value = true;
	await messagesPagination.load(true);
	if (messagesPagination.error.value) {
		os.alert({ type: 'error', text: formatApiError(messagesPagination.error.value) });
	}
}

async function loadMoreMessages() {
	messagesPagination.error.value = null;
	await messagesPagination.load(false);
	if (messagesPagination.error.value) {
		os.alert({ type: 'error', text: formatApiError(messagesPagination.error.value) });
	}
}

function resetMessageFilters() {
	skipMessageAutoApply = true;
	messagesApplier.cancel();
	Object.assign(messageFilters, { userId: '', sessionId: '', characterId: '', role: 'all', query: '' });
	saveFilters();
	messagesPagination.reset();
	messagesSearched.value = false;
	// watcher 为 pre-flush，先于 nextTick 回调执行，此时抑制标记仍在
	void nextTick(() => { skipMessageAutoApply = false; });
}

async function loadExternalAudits(reset: boolean) {
	await externalPagination.load(reset);
	if (externalPagination.error.value) {
		os.alert({ type: 'error', text: formatApiError(externalPagination.error.value) });
	}
}

function loadMoreExternalAudits() {
	externalPagination.error.value = null;
	void loadExternalAudits(false);
}

function resetExternalFilters() {
	Object.assign(externalFilters, { status: 'block', blockCode: '', userId: '', sessionId: '', modelId: '', query: '' });
	saveFilters();
}

async function loadImages(reset: boolean) {
	void ensureImageModels();
	await imagesPagination.load(reset);
	if (imagesPagination.error.value) {
		os.alert({ type: 'error', text: formatApiError(imagesPagination.error.value) });
	}
}

function loadMoreImages() {
	imagesPagination.error.value = null;
	void loadImages(false);
}

function resetImageFilters() {
	Object.assign(imageFilters, { userId: '', sessionId: '', messageId: '', imageModelId: '', status: '', blocked: '', query: '' });
	saveFilters();
}

async function toggleImageBlocked(row: ImageRow) {
	let reason: string | null = null;
	if (!row.isBlocked) {
		const result = await os.inputText({ title: '封禁原因', text: '可留空。' });
		if (result.canceled) return;
		reason = result.result || null;
	}
	try {
		const blocked = !row.isBlocked;
		await api('admin/agents/governance/images/set-blocked', { id: row.id, blocked, reason });
		images.value = images.value.map(r => r.id === row.id ? { ...r, isBlocked: blocked, blockedReason: blocked ? reason : null } : r);
		os.toast(blocked ? '已封禁图片' : '已解封图片');
		void loadSummary();
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	}
}

async function loadLogs(reset: boolean) {
	await logsPagination.load(reset);
	if (logsPagination.error.value) {
		os.alert({ type: 'error', text: formatApiError(logsPagination.error.value) });
	}
}

function loadMoreLogs() {
	logsPagination.error.value = null;
	void loadLogs(false);
}

function resetLogFilters() {
	logType.value = 'all';
	saveFilters();
}

function jumpSession(sessionId: string) {
	openSessionReview(sessionId);
}

// 一键违规处理
const quickActionProcessing = ref(false);

async function openQuickActionForUser(card: ReviewUserCard) {
	// 本组会话排在最前，默认只勾选本组会话；其余会话可在对话框中补选
	const sessionMap = new Map<string, { name: string; banned: boolean }>();
	if (card.sessionId) {
		sessionMap.set(card.sessionId, {
			name: card.sessionName || card.sessionId,
			banned: card.sessionModerationBanned,
		});
	}
	// 补齐该用户的其他会话（拦截记录只覆盖涉事会话），涉事会话保持在前
	try {
		const userSessions = await api<SessionRow[]>('admin/agents/governance/sessions/list', { userId: card.userId, limit: 100 });
		for (const s of userSessions) {
			if (!sessionMap.has(s.id)) sessionMap.set(s.id, { name: s.name, banned: s.moderationBanned });
		}
	} catch {
		// 拉取失败时只用涉事会话，保证处理可用
	}
	if (sessionMap.size === 0) {
		os.alert({ type: 'info', text: '该用户没有相关会话记录。' });
		return;
	}
	const involvedIds = card.sessionId ? [card.sessionId] : [];

	const userName = card.user ? `@${userAcct(card.user)}` : card.userId;
	const sessions = [...sessionMap.entries()].map(([id, s]) => ({ id, name: s.name, banned: s.banned }));
	const defaultCategory = card.logs[0]?.category || '色情内容';
	const defaultSuspendHours = card.blockCount >= 4 ? 0 : card.blockCount >= 3 ? 720 : card.blockCount >= 2 ? 168 : -1;

	const result = await new Promise<{ sessionIds: string[]; sessionBanReason: string | null; suspendDurationHours: number; userSuspendReason: string | null; moderationNote: string | null; violationCategory: string } | null>(resolve => {
		const { dispose } = os.popup(MkAgentQuickActionDialog, {
			userName,
			sessions,
			defaultSelectedIds: involvedIds,
			defaultCategory,
			defaultSuspendHours,
			moderatorName: $i?.username ?? '',
		}, {
			done: (res) => { resolve(res); dispose(); },
			cancel: () => { resolve(null); dispose(); },
			closed: () => { resolve(null); dispose(); },
		});
	});
	if (!result) return;

	quickActionProcessing.value = true;
	try {
		const res = await api<Record<string, unknown>>('admin/agents/governance/quick-action', {
			sessionIds: result.sessionIds,
			sessionBanReason: result.sessionBanReason,
			suspendDurationHours: result.suspendDurationHours,
			userSuspendReason: result.userSuspendReason,
			violationCategory: result.violationCategory,
			moderationNote: result.moderationNote,
			// 用户级上界：对话框可补选其他会话或同时封禁用户，证据范围不止本组
			reviewUntilId: card.userReviewUntilId,
		});
		const parts: string[] = [];
		if (res.sessionsBanned) parts.push(`${res.sessionsBanned} 个会话已封禁`);
		if (res.userSuspended) parts.push(`用户已封禁（${res.suspendDurationHours === 0 ? '永久' : `${res.suspendDurationHours}小时`}）`);
		if (res.noteAdded) parts.push('管理笔记已记录');
		os.toast(parts.join('，') || '处理完成');
		patchSessionBanned(result.sessionIds, true);
		await Promise.all([loadSummary(), loadReviewListItems(true)]);
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		quickActionProcessing.value = false;
	}
}

function copyText(text: string) {
	copyToClipboard(text);
	os.toast('已复制');
}

function formatTime(v: string | null | undefined) {
	return v ? formatDateTimeString(new Date(v), 'yyyy-MM-dd HH:mm') : '—';
}

// 卡片内紧凑时间：今年省略年份
function formatShortTime(v: string | null | undefined) {
	if (!v) return '—';
	const d = new Date(v);
	return formatDateTimeString(d, d.getFullYear() === new Date().getFullYear() ? 'MM-dd HH:mm' : 'yyyy-MM-dd');
}

// 生图卡片的提示词与参数默认折叠
const expandedImages = reactive(new Set<string>());

function toggleImageDetail(id: string) {
	if (expandedImages.has(id)) expandedImages.delete(id);
	else expandedImages.add(id);
}

function kindLabel(kind: string) {
	return kind === 'character' ? '角色' : '风格提示词';
}

function statusLabel(status: string) {
	if (status === 'pending') return '待审';
	if (status === 'published') return '已发布';
	if (status === 'rejected') return '已拒绝';
	if (status === 'draft') return '草稿';
	return status;
}

function sessionKindLabel(kind: string) {
	return kind === 'draft_test' ? '草稿测试' : '社区会话';
}

function roleLabel(role: string) {
	if (role === 'user') return '用户';
	if (role === 'assistant') return '智能体';
	return '系统';
}

function externalStatusLabel(status: string) {
	if (status === 'block') return '已拦截';
	if (status === 'allow') return '已放行';
	if (status === 'failed') return '模型失败';
	return '全部失败放行';
}

function isImageBlocked(row: ImageRow) {
	return row.isBlocked || row.status === 'blocked';
}

// 只有可预览的图才允许点击看原图：封禁/已清理/无文件的一律不出全图
function canPreviewImage(row: ImageRow): boolean {
	return row.file != null && !row.file.isDeleted && !isImageBlocked(row) && row.status === 'succeeded';
}

// 点击缩略图用上游原生灯箱加载全图（封禁/已清理/无文件已在 canPreviewImage 拦下）
async function openImagePreview(row: ImageRow) {
	if (!canPreviewImage(row) || row.file == null) return;
	const file = row.file;
	const { dispose } = await os.popupAsyncWithDialog(import('@/components/MkLightbox.vue').then(x => x.default), {
		defaultIndex: 0,
		contents: [{
			id: file.id,
			type: 'image' as const,
			url: file.url,
			thumbnailUrl: file.thumbnailUrl,
			width: file.properties.width ?? null,
			height: file.properties.height ?? null,
			filename: file.name,
			file,
		}],
	}, {
		closed: () => dispose(),
	});
}

function imageSizeLabel(size: string) {
	if (size === 'portrait') return '竖图';
	if (size === 'landscape') return '横图';
	if (size === 'square') return '方图';
	return size;
}

function imageStateLabel(row: ImageRow) {
	if (row.status === 'auto_cleaned' || row.file?.isDeleted) return '图片已被清理';
	if (isImageBlocked(row)) return '已封禁';
	if (row.status === 'succeeded') return '成功';
	if (row.status === 'failed') return '失败';
	if (row.status === 'generating') return '生成中';
	if (row.status === 'pending') return '等待中';
	if (row.status === 'deleted') return '已删除';
	return row.status;
}

function logInfoString(log: AgentLog, key: string) {
	const value = log.info[key];
	return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function logInfoBoolean(log: AgentLog, key: string) {
	const value = log.info[key];
	return typeof value === 'boolean' ? value : null;
}

function logTitle(log: AgentLog) {
	if (log.type === 'resolveAgentReview') return '审核处理';
	if (log.type === 'resolveAgentModelReport') return '模型上报处理';
	if (log.type === 'setAgentSessionModerationBan') return '会话封禁处理';
	if (log.type === 'setAgentCharacterModerationBan') return '角色封禁处理';
	return log.type;
}

function logDecisionLabel(log: AgentLog) {
	if (log.type === 'resolveAgentReview') return logInfoString(log, 'decision') === 'approve' ? '通过' : '拒绝';
	if (log.type === 'resolveAgentModelReport') return '已处理';
	if (log.type === 'setAgentSessionModerationBan' || log.type === 'setAgentCharacterModerationBan') return logInfoBoolean(log, 'banned') ? '封禁' : '解封';
	return '记录';
}

function logRows(log: AgentLog) {
	if (log.type === 'resolveAgentReview') {
		return [
			{ label: '对象', value: logInfoString(log, 'name') ?? '—' },
			{ label: '类型', value: kindLabel(logInfoString(log, 'kind') ?? '') },
			{ label: '对象 ID', value: logInfoString(log, 'id') ?? '—' },
			{ label: '作者用户名 / acct', value: logInfoString(log, 'ownerAcct') ?? logInfoString(log, 'ownerUserId') ?? '-', copyAsAcct: true },
			{ label: '状态', value: logInfoString(log, 'reviewStatus') ?? '—' },
		];
	}
	if (log.type === 'resolveAgentModelReport') {
		return [
			{ label: '模型', value: logInfoString(log, 'modelName') ?? '—' },
			{ label: '模型 ID', value: logInfoString(log, 'modelId') ?? '—' },
			{ label: '类型', value: logInfoString(log, 'modelKind') === 'image' ? '绘图模型' : '对话模型' },
			{ label: '上报用户 / acct', value: logInfoString(log, 'reporterAcct') ?? logInfoString(log, 'reporterUserId') ?? '-', copyAsAcct: true },
			{ label: '上报 ID', value: logInfoString(log, 'reportId') ?? '—' },
		];
	}
	if (log.type === 'setAgentSessionModerationBan') {
		return [
			{ label: '会话', value: logInfoString(log, 'sessionName') ?? '—' },
			{ label: '会话 ID', value: logInfoString(log, 'sessionId') ?? '—' },
			{ label: '用户名 / acct', value: logInfoString(log, 'userAcct') ?? logInfoString(log, 'userId') ?? '-', copyAsAcct: true },
		];
	}
	if (log.type === 'setAgentCharacterModerationBan') {
		return [
			{ label: '角色', value: logInfoString(log, 'characterName') ?? '—' },
			{ label: '角色 ID', value: logInfoString(log, 'characterId') ?? '—' },
			{ label: '作者用户名 / acct', value: logInfoString(log, 'ownerAcct') ?? logInfoString(log, 'ownerUserId') ?? '-', copyAsAcct: true },
		];
	}
	return Object.entries(log.info).map(([label, value]) => ({ label, value: String(value) }));
}

function logNote(log: AgentLog) {
	if (log.type === 'resolveAgentModelReport') return logInfoString(log, 'message');
	return logInfoString(log, 'rejectMessage') ?? logInfoString(log, 'rejectReason') ?? logInfoString(log, 'reason') ?? logInfoString(log, 'internalNote');
}

// 审查页（常在新标签页）处理完成后，就地更新列表，避免已处理条目滞留在「待处理」
const stopGovernanceEvents = onGovernanceEvent(event => {
	if (event.type === 'reviewResolved') {
		if (activeView.value === 'queue' || event.reviewStatus !== 'pending') {
			reviewRows.value = activeView.value === 'queue'
				? reviewRows.value.filter(r => !(r.kind === event.kind && r.id === event.id))
				: reviewRows.value.map(r => r.kind === event.kind && r.id === event.id ? { ...r, reviewStatus: event.reviewStatus } : r);
		}
	} else if (event.type === 'reviewAiUpdated') {
		reviewRows.value = reviewRows.value.map(r => (
			r.kind === event.kind && r.id === event.id
				? { ...r, reviewAiSuggestion: event.reviewAiSuggestion }
				: r
		));
		return;
	} else if (event.type === 'characterBanChanged') {
		reviewRows.value = reviewRows.value.map(r => r.kind === 'character' && r.id === event.id ? { ...r, moderationBanned: event.banned } : r);
	}
	void loadSummary();
});
onUnmounted(stopGovernanceEvents);

onMounted(() => {
	void loadSummary();
	if (activeView.value === 'overview') return;
	if (activeView.value === 'queue') void loadReviewList(true);
	else if (activeView.value === 'library') void loadReviewList(true);
	else if (activeView.value === 'sessions') void loadSessions(true);
	else if (activeView.value === 'externalAudit') void loadExternalAudits(true);
	else if (activeView.value === 'review') void loadReviewListItems(true);
	else if (activeView.value === 'images') void loadImages(true);
	else if (activeView.value === 'modelReports') void loadModelReports(true);
	else void loadLogs(true);
});
</script>

<style lang="scss" module>
.hero {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
}
.hero > div:first-child {
	min-width: 0;
}
.hero h1 {
	margin: 0;
	font-size: 1.35em;
	overflow-wrap: anywhere;
}
.hero p {
	margin: 6px 0 0;
	color: var(--MI_THEME-fgTransparentWeak);
	line-height: 1.5;
	overflow-wrap: anywhere;
}
.heroStats {
	display: flex;
	gap: 16px;
	flex-shrink: 0;
}
.heroStat {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 8px 14px;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	font-size: 0.9em;
	color: var(--MI_THEME-fgTransparentWeak);
}
.heroStat b {
	color: var(--MI_THEME-accent);
	font-size: 1.2em;
}
.mainPane,
.overview {
	min-width: 0;
}
.summaryGrid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 12px;
}
.summaryCard {
	display: flex;
	min-width: 0;
	min-height: 96px;
	flex-direction: column;
	justify-content: space-between;
	gap: 10px;
	padding: 16px;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	cursor: pointer;
	transition: border-color 0.15s, box-shadow 0.15s;
	text-align: left;
}
.summaryCard:hover {
	border-color: var(--MI_THEME-accent);
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}
.summaryLabel {
	display: flex;
	align-items: center;
	gap: 6px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.88em;
	line-height: 1.4;
	overflow-wrap: anywhere;
}
.summaryLabel i {
	font-size: 1.1em;
}
.summaryValue {
	display: block;
	color: var(--MI_THEME-accent);
	font-size: 1.8em;
	line-height: 1;
}
.searchSection {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 14px;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
}
.rowActions {
	display: flex;
	justify-content: flex-end;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 10px;
	padding-top: 10px;
	border-top: 1px solid var(--MI_THEME-divider);
}
/* queue/library 列表区：紧跟筛选区须显式拉开间距（_gaps_m 只管 main 的直接子元素） */
.listSection {
	margin-top: 14px;
}
.sectionHead {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 10px;
}
.sectionHead > div {
	min-width: 0;
}
.sectionHead h2 {
	margin: 0;
	font-size: 1.06em;
	overflow-wrap: anywhere;
}
.sectionHead p {
	margin: 4px 0 0;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.9em;
	line-height: 1.45;
	overflow-wrap: anywhere;
}
.list {
	display: grid;
	gap: 8px;
}
.aiControlBar {
	display: flex;
	flex-direction: column;
	gap: 10px;
	margin-bottom: 12px;
	padding: 12px 14px;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
}
.aiWarnHint {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 8px;
}
.aiWarnBtn {
	margin-left: auto;
}
.aiSuggestionBox {
	margin-top: 8px;
	padding: 8px 10px;
	border-radius: 6px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	display: grid;
	gap: 6px;
}
.aiCompletedHead,
.aiActionRow {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px 10px;
}
.aiActionRow {
	justify-content: space-between;
}
.aiPendingChip,
.aiRiskLow,
.aiRiskMedium,
.aiRiskHigh,
.aiRecChip,
.aiModelTag {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-height: 22px;
	padding: 1px 8px;
	border-radius: 999px;
	font-size: 0.8em;
}
.aiPendingChip {
	background: var(--MI_THEME-infoWarnBg);
	color: var(--MI_THEME-infoWarnFg);
	justify-self: start;
}
.aiRiskLow {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-weight: 600;
}
.aiRiskMedium {
	background: var(--MI_THEME-infoWarnBg);
	color: var(--MI_THEME-infoWarnFg);
	font-weight: 600;
}
.aiRiskHigh {
	background: var(--MI_THEME-errorBg);
	color: var(--MI_THEME-error);
	font-weight: 600;
}
.aiRecChip {
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	color: var(--MI_THEME-fg);
}
.aiModelTag {
	background: transparent;
	color: var(--MI_THEME-fgTransparentWeak);
	padding-left: 0;
}
.aiSummaryText {
	font-size: 0.88em;
	line-height: 1.45;
	color: var(--MI_THEME-fg);
	overflow-wrap: anywhere;
}
.aiErrorChip {
	font-size: 0.84em;
	color: var(--MI_THEME-error);
	overflow-wrap: anywhere;
}
.aiEmptyHint {
	font-size: 0.84em;
	color: var(--MI_THEME-fgTransparentWeak);
}
.reviewRow,
.sessionRow {
	width: 100%;
	box-sizing: border-box;
	padding: 12px;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	text-align: left;
}
.reviewRow {
	cursor: pointer;
	transition: border-color 0.15s;
}
.reviewRow:hover {
	border-color: var(--MI_THEME-accent);
}
.statusPending,
.statusPublished,
.statusRejected,
.statusDraft {
	display: inline-flex;
	align-items: center;
	min-height: 22px;
	padding: 1px 8px;
	border-radius: 999px;
	font-size: 0.82em;
	flex-shrink: 0;
}
.statusPublished {
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
}
.statusPending {
	background: var(--MI_THEME-infoWarnBg);
	color: var(--MI_THEME-infoWarnFg);
}
.statusRejected {
	background: var(--MI_THEME-errorBg);
	color: var(--MI_THEME-error);
}
.statusDraft {
	background: var(--MI_THEME-bg);
	color: var(--MI_THEME-fgTransparentWeak);
}
.rowHead,
.cardHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	min-width: 0;
}
.rowHead b {
	min-width: 0;
	overflow: hidden;
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	overflow-wrap: anywhere;
}
.cardHead {
	flex-wrap: wrap;
}
.cardHead > div,
.cardHead > b {
	min-width: 0;
	overflow-wrap: anywhere;
}
.reviewRow p,
.sessionRow p {
	margin: 8px 0;
	color: var(--MI_THEME-fgTransparentWeak);
	line-height: 1.4;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
}
.typeBadge,
.warnBadge,
.badges span,
.badges code,
.logDecision {
	display: inline-flex;
	align-items: center;
	min-height: 22px;
	padding: 1px 8px;
	border-radius: 999px;
	background: var(--MI_THEME-accentedBg);
	color: var(--MI_THEME-accent);
	font-size: 0.82em;
}
.warnBadge {
	background: var(--MI_THEME-errorBg);
	color: var(--MI_THEME-error);
}
.badges {
	display: flex;
	gap: 6px;
	flex-wrap: wrap;
}
.rowMeta {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px 14px;
	margin-top: 6px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.86em;
}
.metaItem {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	font-variant-numeric: tabular-nums;
}
.metaItem i {
	font-size: 0.95em;
	opacity: 0.7;
}
.rowBadges {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
	flex-wrap: wrap;
	justify-content: flex-end;
}
.sessionRowBanned {
	border-color: color-mix(in srgb, var(--MI_THEME-error) 40%, var(--MI_THEME-divider));
}
.sessionFoot {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px 12px;
	margin-top: 6px;
}
.sessionFoot > .rowMeta {
	margin-top: 0;
	flex: 1 1 auto;
}
.sessionActions {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-left: auto;
	flex-shrink: 0;
}
.rowMeta > *,
.metaGrid > * {
	min-width: 0;
	overflow-wrap: anywhere;
	word-break: break-word;
}
.loadMore {
	display: flex;
	justify-content: center;
	grid-column: 1 / -1;
	margin-top: 10px;
}
/* 紧跟筛选区的加载/空态提示：MkLoading/MkInfo 无自带外边距，须显式与上方区块拉开 */
.listStatus {
	margin-top: 12px;
}
.searchSection {
	margin-top: 14px;
}
/* tab 内首个区块不带上边距（会话治理 tab 以 searchSection 开头） */
.searchSection:first-child {
	margin-top: 0;
}
.messageResults,
.evidenceList {
	display: grid;
	gap: 10px;
	margin-top: 12px;
}
.messageCard,
.evidenceCard,
.logCard {
	padding: 12px 14px;
	border-radius: 8px;
}
.evidenceCardReview {
	border-color: var(--MI_THEME-warn) !important;
	background: color-mix(in srgb, var(--MI_THEME-panel) 92%, var(--MI_THEME-warn) 8%) !important;
}
.reviewBadge {
	display: inline-flex;
	align-items: center;
	min-height: 22px;
	padding: 1px 8px;
	border-radius: 999px;
	background: var(--MI_THEME-warn);
	color: var(--MI_THEME-fgOnWarn, #fff);
	font-size: 0.82em;
	font-weight: 600;
}
.reviewTriggerInfo {
	display: flex;
	align-items: center;
	gap: 6px;
	margin: 8px 0;
	padding: 8px 10px;
	border-radius: 6px;
	background: var(--MI_THEME-warn);
	color: var(--MI_THEME-fgOnWarn, #fff);
	font-size: 0.85em;
}

/* 复审用户卡片 */
.reviewUserList {
	display: grid;
	gap: 12px;
	margin-top: 12px;
}
.reviewUserCard {
	border-radius: 12px;
	overflow: hidden;
	transition: border-color 0.15s, box-shadow 0.15s;
}
.reviewUserCard:hover {
	border-color: var(--MI_THEME-accent);
	box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
}
.reviewUserCardSuspended {
	opacity: 0.7;
	border-color: var(--MI_THEME-error);
}
.reviewUserHead {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
	padding: 14px 16px;
}
.reviewUserInfo {
	min-width: 0;
	flex: 1;
}
.reviewUserName {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
	font-size: 1.05em;
	font-weight: 600;
}
.reviewUserMeta {
	display: flex;
	gap: 16px;
	margin-top: 6px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.85em;
	flex-wrap: wrap;
}
.reviewUserActions {
	display: flex;
	gap: 8px;
	flex-shrink: 0;
}
.reviewNotePreview {
	display: flex;
	gap: 8px;
	margin: 0 16px 12px;
	padding: 10px 12px;
	border-radius: 8px;
	background: var(--MI_THEME-infoBg);
	border: 1px solid var(--MI_THEME-divider);
	font-size: 0.85em;
}
.reviewNotePreview i {
	flex-shrink: 0;
	margin-top: 2px;
}
.reviewNotePreview pre {
	margin: 4px 0 0;
	white-space: pre-wrap;
	word-break: break-word;
	line-height: 1.4;
}
.reviewNoteLabel {
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
}
.reviewLogList {
	display: grid;
	gap: 8px;
	padding: 0 16px 14px;
}
.reviewLogItem {
	padding: 12px;
	border-radius: 8px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
}
.reviewLogItemBanned {
	opacity: 0.6;
}
.reviewLogHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	flex-wrap: wrap;
}
.reviewLogMeta {
	display: flex;
	gap: 16px;
	margin-top: 6px;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.85em;
	flex-wrap: wrap;
}
.reviewLogReason {
	margin-top: 8px;
	padding: 8px 10px;
	border-radius: 6px;
	background: var(--MI_THEME-infoBg);
	font-size: 0.88em;
	line-height: 1.4;
}
.metaGrid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
	gap: 8px;
	margin: 10px 0;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.9em;
}
.pre {
	margin: 0;
	padding: 10px 12px;
	border-radius: 8px;
	background: var(--MI_THEME-bg);
	border: 1px solid var(--MI_THEME-divider);
	white-space: pre-wrap;
	word-break: break-word;
	overflow-wrap: anywhere;
	max-height: 280px;
	overflow: auto;
	line-height: 1.45;
}
.decisionBox {
	margin: 10px 0;
	padding: 10px 12px;
	border-radius: 8px;
	background: var(--MI_THEME-infoBg);
	border: 1px solid var(--MI_THEME-divider);
}
.decisionBox p {
	margin: 4px 0 0;
	line-height: 1.45;
}
.twoCol {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 10px;
	margin: 10px 0;
}
.twoCol h3 {
	margin: 0 0 6px;
	font-size: 0.9em;
	color: var(--MI_THEME-fgTransparentWeak);
}
.imageGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
	align-items: start;
	gap: 12px;
	margin-top: 12px;
}
.imageCard {
	display: flex;
	flex-direction: column;
	gap: 8px;
	min-width: 0;
	padding: 10px;
	border-radius: 12px;
	transition: border-color 0.15s;
}
.imageCard:hover {
	border-color: var(--MI_THEME-accent);
}
.imageMain {
	position: relative;
	display: flex;
	gap: 12px;
	min-width: 0;
}
.imageBox {
	position: relative;
	flex: 0 0 auto;
	display: grid;
	place-items: center;
	width: 96px;
	aspect-ratio: 3 / 4;
	overflow: hidden;
	border-radius: 8px;
	background: var(--MI_THEME-bg);
}
.imageBoxClickable {
	cursor: zoom-in;
}
.imageThumb {
	width: 100%;
	height: 100%;
	border-radius: 0;
}
.imageEmpty {
	display: grid;
	place-items: center;
	justify-items: center;
	gap: 6px;
	padding: 6px;
	text-align: center;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.75em;
}
.imageEmpty i {
	font-size: 1.8em;
}
.imageInfo {
	flex: 1;
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
	padding-right: 34px;
}
.imageHead {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 4px 8px;
	min-width: 0;
}
.imageModel {
	min-width: 0;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}
.imageMeta {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 4px;
	min-width: 0;
	color: var(--MI_THEME-fgTransparentWeak);
	font-size: 0.86em;
}
.imageMeta .metaItem {
	min-width: 0;
	max-width: 100%;
}
.imageSessionLink {
	justify-content: flex-start;
	text-align: left;
	cursor: pointer;
}
.imageSessionLink > span {
	min-width: 0;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}
.imageSessionLink:hover {
	color: var(--MI_THEME-accent);
}
.imageError {
	padding: 6px 8px;
	border-radius: 6px;
	background: var(--MI_THEME-errorBg);
	color: var(--MI_THEME-error);
	font-size: 0.78em;
	line-height: 1.45;
	word-break: break-word;
	overflow-wrap: anywhere;
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
}
.imageBlockBtn {
	position: absolute;
	top: 0;
	right: 0;
	display: inline-grid;
	place-items: center;
	width: 30px;
	height: 30px;
	border-radius: 8px;
	background: var(--MI_THEME-buttonBg);
}
.imageBlockBtn:hover {
	background: var(--MI_THEME-buttonHoverBg);
}
.imageBlockBtnDanger {
	color: var(--MI_THEME-error);
}
.imageDetailToggle {
	display: flex;
	align-items: center;
	gap: 6px;
	width: 100%;
	box-sizing: border-box;
	padding: 6px 8px;
	border-radius: 8px;
	background: var(--MI_THEME-bg);
	font-size: 0.82em;
	color: var(--MI_THEME-fgTransparentWeak);
}
.imageDetailToggle:hover {
	color: var(--MI_THEME-accent);
}
.imageDetailToggle > span {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
	text-align: left;
}
.imageDetail {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px 10px;
	border-radius: 8px;
	background: var(--MI_THEME-bg);
	font-size: 0.82em;
	min-width: 0;
}
.imagePromptHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	color: var(--MI_THEME-fgTransparentWeak);
}
.imageCopyBtn {
	padding: 2px 4px;
	border-radius: 4px;
	color: var(--MI_THEME-fgTransparentWeak);
}
.imageCopyBtn:hover {
	color: var(--MI_THEME-accent);
}
.imagePrompt {
	margin: 0;
	max-height: 200px;
	overflow-y: auto;
	line-height: 1.5;
	white-space: pre-wrap;
	word-break: break-word;
	overflow-wrap: anywhere;
	user-select: text;
}
.imageParams {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr);
	gap: 3px 10px;
	margin: 4px 0 0;
	padding-top: 6px;
	border-top: 1px solid var(--MI_THEME-divider);
}
.imageParams dt {
	color: var(--MI_THEME-fgTransparentWeak);
}
.imageParams dd {
	margin: 0;
	min-width: 0;
	overflow-wrap: anywhere;
	font-variant-numeric: tabular-nums;
}
.imageIdBtn {
	max-width: 100%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-family: monospace;
	font-size: 0.95em;
	color: var(--MI_THEME-accent);
}
@media (max-width: 900px) {
	.twoCol {
		grid-template-columns: 1fr;
	}
	.summaryGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.heroStats {
		display: none;
	}
}
@media (max-width: 600px) {
	.hero {
		align-items: flex-start;
		flex-wrap: wrap;
	}
	.hero > div:last-child {
		flex: 0 0 auto;
	}
	.searchSection {
		padding: 12px;
	}
	.imageGrid {
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
	}
	.imageCard {
		padding: 8px;
		border-radius: 10px;
	}
	.imageBox {
		width: 84px;
	}
	.sectionHead,
	.rowMeta {
		align-items: flex-start;
	}
	.summaryGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	.summaryCard {
		min-height: 72px;
		padding: 12px;
	}
	.summaryValue {
		font-size: 1.4em;
	}

	/* 复审用户卡片：头部纵向堆叠，操作按钮组换行，避免挤压信息区 */
	.reviewUserHead {
		flex-direction: column;
		align-items: stretch;
		gap: 10px;
	}
	.reviewUserActions {
		width: 100%;
		flex-wrap: wrap;
	}
	.reviewUserActions :global(._button) {
		flex: 1 1 auto;
		min-width: 0;
	}
	.reviewLogHead {
		align-items: flex-start;
	}
}

@media (max-width: 380px) {
	.summaryGrid {
		grid-template-columns: 1fr;
	}
}
</style>
