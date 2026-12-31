<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="activeGroupKey" :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 1000px; --MI_SPACER-min: 16px; --MI_SPACER-max: 32px;">
		<div class="_gaps_m">
			<MkTabs v-if="subTabs.length > 0" v-model:tab="activeSubTab" :tabs="subTabs" :class="$style.subTabs"/>

			<template v-if="activeLeaf === 'overview'">
				<div :class="$style.overviewGrid">
					<button v-panel type="button" class="_button" :class="$style.overviewCard" @click="activeLeaf = 'basic'">
						<span>功能状态</span>
						<b>{{ form.state.agentFeatureEnabled ? i18n.ts._agents.adminEnabled : i18n.ts._agents.adminDisabled }}</b>
					</button>
					<button v-panel type="button" class="_button" :class="$style.overviewCard" @click="activeLeaf = 'models'">
						<span>上架模型</span>
						<b>{{ listedModelCount }}</b>
					</button>
					<button v-panel type="button" class="_button" :class="$style.overviewCard" @click="activeLeaf = 'models'">
						<span>默认模型</span>
						<b>{{ selectedDefaultModelName }}</b>
					</button>
					<button v-panel type="button" class="_button" :class="$style.overviewCard" @click="activeLeaf = 'reports'">
						<span>24h 请求</span>
						<b>{{ reportsData?.current.total ?? '—' }}</b>
					</button>
					<button v-panel type="button" class="_button" :class="$style.overviewCard" @click="activeLeaf = 'reports'">
						<span>24h 成功率</span>
						<b>{{ reportSuccessRate }}</b>
					</button>
				</div>

				<section v-panel :class="$style.checkCard">
					<div :class="$style.checkHead">
						<b><i class="ti ti-checklist"></i> 配置检查</b>
						<span :class="$style.checkCount">{{ configIssues.length === 0 ? '全部正常' : `${configIssues.length} 项待处理` }}</span>
					</div>
					<div v-if="configIssues.length === 0" :class="$style.checkOk"><i class="ti ti-circle-check"></i> 没有发现配置问题。</div>
					<button v-for="issue in configIssues" :key="issue.key" type="button" class="_button" :class="$style.checkItem" @click="openIssue(issue)">
						<i :class="issue.level === 'error' ? 'ti ti-alert-circle' : 'ti ti-alert-triangle'" :style="{ color: issue.level === 'error' ? 'var(--MI_THEME-error)' : 'var(--MI_THEME-warn)' }"></i>
						<span>{{ issue.text }}</span>
						<i class="ti ti-chevron-right" :class="$style.checkGo"></i>
					</button>
				</section>

				<div :class="$style.quickGrid">
					<MkButton rounded @click="activeLeaf = 'models'"><i class="ti ti-cpu"></i> 对话模型</MkButton>
					<MkButton rounded @click="activeLeaf = 'images'"><i class="ti ti-brush"></i> 绘图模型</MkButton>
					<MkButton rounded @click="activeLeaf = 'externalAudit'"><i class="ti ti-shield-check"></i> 外审</MkButton>
					<MkButton rounded @click="activeLeaf = 'credits'"><i class="ti ti-ticket"></i> 额度</MkButton>
					<MkButton rounded @click="router.push('/admin/agents-review' as any)"><i class="ti ti-shield-search"></i> {{ i18n.ts._agents.adminAgentReview }}</MkButton>
				</div>
			</template>

			<MkFolder v-if="activeLeaf === 'basic'" :defaultOpen="true">
				<template #icon><i class="ti ti-toggle-right"></i></template>
				<template #label>{{ i18n.ts._agents.adminSectionFeature }}</template>
				<div class="_gaps">
					<MkSwitch v-model="form.state.agentFeatureEnabled">
						<template #label>{{ i18n.ts._agents.featureEnabled }}</template>
					</MkSwitch>
					<MkTextarea v-model="form.state.agentGlobalSystemPrompt">
						<template #label>{{ i18n.ts._agents.globalPrompt }}</template>
					</MkTextarea>
					<MkFolder>
						<template #icon><i class="ti ti-brand-telegram"></i></template>
						<template #label>{{ i18n.ts._agents.adminAliyaRecommend }}</template>
						<template #caption>{{ i18n.ts._agents.adminAliyaRecommendCaption }}</template>
						<div class="_gaps">
							<MkInput v-model="form.state.agentAliyaCharacterId" type="text">
								<template #label>{{ i18n.ts._agents.adminAliyaCharacterId }}</template>
								<template #caption>{{ i18n.ts._agents.adminAliyaCharacterIdCaption }}</template>
							</MkInput>
							<MkInput v-model="form.state.agentAliyaWebUrl" type="url">
								<template #label>{{ i18n.ts._agents.adminAliyaWebUrl }}</template>
								<template #caption>{{ i18n.ts._agents.adminAliyaWebUrlCaption }}</template>
								<template #prefix><i class="ti ti-link"></i></template>
							</MkInput>
						</div>
					</MkFolder>
				</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'models'" :defaultOpen="true">
				<template #icon><i class="ti ti-folder"></i></template>
				<template #label>{{ i18n.ts._agents.modelGroups }}</template>
				<div class="_gaps">
					<MkInfo>{{ i18n.ts._agents.modelGroupsHint }}</MkInfo>
					<div v-if="form.state.agentLlmModelGroupRows.length === 0" :class="$style.emptyModels">
						{{ i18n.ts._agents.modelGroupsEmpty }}
					</div>
					<div v-for="(g, gi) in form.state.agentLlmModelGroupRows" :key="g.id" :class="$style.groupRow">
						<MkInput v-model="g.name" small :class="$style.groupNameInput">
							<template #label>{{ i18n.ts._agents.modelGroupName }}</template>
						</MkInput>
						<div :class="$style.groupRowActions">
							<button type="button" class="_button" :class="$style.iconMuted" :disabled="gi === 0" :title="i18n.ts._agents.adminModelMoveUp" @click="moveGroup(gi, -1)"><i class="ti ti-arrow-up"></i></button>
							<button type="button" class="_button" :class="$style.iconMuted" :disabled="gi === form.state.agentLlmModelGroupRows.length - 1" :title="i18n.ts._agents.adminModelMoveDown" @click="moveGroup(gi, 1)"><i class="ti ti-arrow-down"></i></button>
							<button type="button" class="_button" :class="$style.iconDanger" :title="i18n.ts._agents.modelGroupDelete" @click="removeGroup(g.id)"><i class="ti ti-trash"></i></button>
						</div>
					</div>
					<div :class="$style.addGroupRow">
						<MkInput v-model="newGroupName" small :class="$style.groupNameInput" @enter="addGroup">
							<template #label>{{ i18n.ts._agents.modelGroupAdd }}</template>
						</MkInput>
						<MkButton rounded @click="addGroup"><i class="ti ti-plus"></i> {{ i18n.ts._agents.modelGroupAdd }}</MkButton>
					</div>
				</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'models'" :defaultOpen="true">
				<template #icon><i class="ti ti-list-details"></i></template>
				<template #label>{{ i18n.ts._agents.adminSectionModels }}</template>
				<div class="_gaps">
					<MkInfo>{{ i18n.ts._agents.adminModelListHint }}</MkInfo>

					<div :class="$style.listToolbar">
						<MkInput v-model="llmModelQuery" type="search" :class="$style.listSearch" placeholder="搜索名称、上游模型名、Base URL">
							<template #prefix><i class="ti ti-search"></i></template>
						</MkInput>
						<MkButton small rounded @click="setAllLlmExpanded(expandedLlmModelIds.length === 0)"><i :class="expandedLlmModelIds.length === 0 ? 'ti ti-arrows-maximize' : 'ti ti-arrows-minimize'"></i> {{ expandedLlmModelIds.length === 0 ? '全部展开' : '全部收起' }}</MkButton>
					</div>

					<template v-for="section in visibleLlmModelSections" :key="section.key">
						<div v-if="section.key === 'active' || section.rows.length > 0" :class="[$style.modelSectionHead, section.key === 'unlisted' ? $style.modelSectionHeadMuted : null]">
							<span>{{ section.label }}<span :class="$style.modelSectionCount">{{ section.rows.length }}</span></span>
							<MkButton v-if="section.key === 'active'" small rounded @click="onAddModelMenu"><i class="ti ti-plus"></i> {{ i18n.ts._agents.addAgentModel }}</MkButton>
						</div>
						<div v-if="section.key === 'active' && section.rows.length === 0" :class="$style.emptyModels">
							{{ i18n.ts._agents.adminModelListEmpty }}
						</div>
						<div v-for="row in section.rows" :key="row.id" :data-settings-anchor="`llm:${row.id}`" :data-model-row-id="section.key === 'active' ? row.id : undefined" :class="[$style.modelRow, highlightedAnchor === `llm:${row.id}` ? $style.anchorHighlight : null, row.unlisted ? $style.modelRowUnlisted : null, modelRowDrag?.id === row.id ? $style.modelRowDragging : null]">
							<div :class="$style.modelRowHead" @click="toggleLlmModelExpanded(row.id)">
								<i class="ti ti-chevron-right" :class="[$style.modelRowChevron, isLlmModelExpanded(row.id) ? $style.modelRowChevronOpen : null]"></i>
								<span :class="$style.modelRowTitle">{{ row.name.trim() || '未命名模型' }}</span>
								<span v-if="row.unlisted" :class="$style.unlistedBadge">{{ i18n.ts._agents.adminModelUnlistedBadge }}</span>
								<span :class="$style.modelRowMeta">{{ llmModelRowMeta(row) }}</span>
								<div :class="$style.modelCardActions" @click.stop>
									<button type="button" class="_button" :class="$style.iconMuted" :title="i18n.ts._agents.adminModelCopy" @click="copyModelRow(row)">
										<i class="ti ti-copy"></i>
									</button>
									<template v-if="!row.unlisted">
										<button type="button" class="_button" :class="$style.iconWarn" :title="i18n.ts._agents.adminModelUnlist" @click="toggleUnlist(row, true)">
											<i class="ti ti-archive"></i>
										</button>
										<span v-if="llmModelQuery.trim() === ''" :class="$style.modelRowGrip" title="拖动排序" @pointerdown="onModelRowGripPointerDown($event, 'llm', row)" @contextmenu.prevent>
											<i class="ti ti-grip-vertical"></i>
										</span>
									</template>
									<button v-else type="button" class="_button" :class="$style.iconMuted" :title="i18n.ts._agents.adminModelRelist" @click="toggleUnlist(row, false)">
										<i class="ti ti-eye"></i>
									</button>
								</div>
							</div>
							<div v-if="isLlmModelExpanded(row.id)" :class="$style.modelRowBody" class="_gaps_s">
								<MkInput v-model="row.name" :readonly="row.unlisted">
									<template #label>{{ i18n.ts._agents.modelDisplayName }}</template>
								</MkInput>
								<div v-if="row.id.trim() !== ''" :class="$style.internalIdRow">
									<span :class="$style.internalIdLabel">{{ i18n.ts._agents.fieldModelInternalId }}</span>
									<code :class="$style.internalIdValue">{{ row.id }}</code>
									<p :class="$style.internalIdCaption">{{ i18n.ts._agents.fieldModelInternalIdCaption }}</p>
								</div>
								<MkSelect v-model="row.groupId" :items="modelGroupItems" :readonly="row.unlisted">
									<template #label>{{ i18n.ts._agents.modelGroup }}</template>
								</MkSelect>
								<MkTextarea v-model="row.description" :readonly="row.unlisted">
									<template #label>{{ i18n.ts._agents.modelDescription }}</template>
								</MkTextarea>
								<MkInput v-model="row.baseUrl" type="text" :readonly="row.unlisted">
									<template #label>{{ i18n.ts._agents.modelBaseUrl }}</template>
									<template #caption>{{ i18n.ts._agents.fieldModelBaseUrlCaption }}</template>
									<template #prefix><i class="ti ti-link"></i></template>
								</MkInput>
									<MkSwitch v-model="row.multiKeyEnabled" :disabled="row.unlisted">
										<template #label>{{ i18n.ts._agents.modelMultiKeyEnabled }}</template>
										<template #caption>{{ i18n.ts._agents.modelMultiKeyEnabledCaption }}</template>
									</MkSwitch>
									<MkInput v-if="!row.multiKeyEnabled" v-model="row.apiKeys[0]" type="password" :readonly="row.unlisted">
										<template #label>{{ i18n.ts._agents.modelApiKey }}</template>
										<template #caption>{{ i18n.ts._agents.modelSingleKeyCaption }}</template>
									</MkInput>
									<div v-else :class="$style.multiKeyList">
										<div v-for="(_, keyIndex) in row.apiKeys" :key="keyIndex" :class="$style.multiKeyRow">
											<MkInput v-model="row.apiKeys[keyIndex]" type="password" :readonly="row.unlisted">
												<template #label>{{ i18n.tsx._agents.modelApiKeyNumber({ n: keyIndex + 1 }) }}</template>
											</MkInput>
											<button type="button" class="_button" :class="$style.iconWarn" :disabled="row.unlisted || row.apiKeys.length <= 1" :title="i18n.ts._agents.modelApiKeyRemove" @click="removeLlmApiKey(row, keyIndex)">
												<i class="ti ti-trash"></i>
											</button>
										</div>
										<MkButton small rounded :disabled="row.unlisted" @click="addLlmApiKey(row)"><i class="ti ti-plus"></i> {{ i18n.ts._agents.modelApiKeyAdd }}</MkButton>
									</div>
									<MkInput v-model="row.apiModelName" :readonly="row.unlisted">
									<template #label>{{ i18n.ts._agents.modelApiName }}</template>
									<template #caption>{{ i18n.ts._agents.fieldApiModelNameCaption }}</template>
								</MkInput>
								<FormSplit :minWidth="260">
									<MkInput v-model="row.maxContextTokens" type="text" :readonly="row.unlisted">
										<template #label>{{ i18n.ts._agents.maxContextTokens }}</template>
									</MkInput>
									<MkInput v-model="row.maxOutputTokensPerCall" type="text" :readonly="row.unlisted">
										<template #label>{{ i18n.ts._agents.maxOutputTokens }}</template>
									</MkInput>
								</FormSplit>
								<MkSelect v-model="row.billingMode" :items="billingModeItems" :readonly="row.unlisted">
									<template #label>{{ i18n.ts._agents.billingMode }}</template>
									<template #caption>{{ i18n.ts._agents.billingModeCaption }}</template>
								</MkSelect>
								<template v-if="row.billingMode === 'usage'">
									<FormSplit :minWidth="200">
										<MkInput v-model="row.pricePerMillionInputCacheHitTokens" type="text" :readonly="row.unlisted">
											<template #label>{{ i18n.ts._agents.billingInputCacheHit }}</template>
											<template #caption>{{ i18n.ts._agents.billingPerMillionTokens }}</template>
											<template #prefix><i class="ti ti-coin"></i></template>
										</MkInput>
										<MkInput v-model="row.pricePerMillionInputCacheMissTokens" type="text" :readonly="row.unlisted">
											<template #label>{{ i18n.ts._agents.billingInputCacheMiss }}</template>
											<template #caption>{{ i18n.ts._agents.billingPerMillionTokens }}</template>
											<template #prefix><i class="ti ti-coin"></i></template>
										</MkInput>
										<MkInput v-model="row.pricePerMillionOutputTokens" type="text" :readonly="row.unlisted">
											<template #label>{{ i18n.ts._agents.billingOutput }}</template>
											<template #caption>{{ i18n.ts._agents.billingPerMillionTokens }}</template>
											<template #prefix><i class="ti ti-coin"></i></template>
										</MkInput>
									</FormSplit>
									<MkInput v-model="row.costPerCall" type="text" :readonly="row.unlisted">
										<template #label>{{ i18n.ts._agents.modelCostPerCall }}</template>
										<template #caption>{{ i18n.ts._agents.billingFallbackCostCaption }}</template>
										<template #prefix><i class="ti ti-coin"></i></template>
									</MkInput>
									<MkInput v-model="row.peakPriceMultiplier" type="text" :readonly="row.unlisted">
										<template #label>{{ i18n.ts._agents.billingPeakMultiplier }}</template>
										<template #caption>{{ i18n.ts._agents.billingPeakMultiplierCaption }}</template>
										<template #prefix><i class="ti ti-chart-line"></i></template>
									</MkInput>
								</template>
								<MkInput v-else v-model="row.costPerCall" type="text" :readonly="row.unlisted">
									<template #label>{{ i18n.ts._agents.modelCostPerCall }}</template>
									<template #caption>{{ i18n.ts._agents.modelCostPerCallCaption }}</template>
									<template #prefix><i class="ti ti-coin"></i></template>
								</MkInput>
								<MkInput v-model="row.dailyFreeQuota" type="text" :readonly="row.unlisted">
									<template #label>每日免费次数</template>
									<template #caption>设为 0 则无免费额度；每日 0 点（北京时间）重置</template>
								</MkInput>
							</div>
						</div>
					</template>

				<MkSelect v-model="form.state.agentDefaultModelId" data-settings-anchor="llm-default" :class="highlightedAnchor === 'llm-default' ? $style.anchorHighlight : null" :items="defaultModelItems">
					<template #label>{{ i18n.ts._agents.agentDefaultModelId }}</template>
				</MkSelect>
			</div>
		</MkFolder>

		<MkFolder v-if="activeLeaf === 'byok'" :defaultOpen="true">
			<template #icon><i class="ti ti-key"></i></template>
			<template #label>BYOK 自定义模型</template>
			<div class="_gaps">
				<MkInfo>启用后用户可自带 API Key 添加自定义模型；自定义模型调用不扣平台信用、不消耗官方免费额度，仅计入用量统计。</MkInfo>
				<MkSwitch v-model="form.state.agentByokEnabled">
					<template #label>启用 BYOK（用户自带 Key）</template>
				</MkSwitch>
				<MkInput v-model="form.state.agentByokMaxUserModels" type="text" data-settings-anchor="byok-max">
					<template #label>每用户自定义模型数量上限</template>
				</MkInput>

				<MkFolder>
					<template #icon><i class="ti ti-plug"></i></template>
					<template #label>半设置提供商模板</template>
					<template #caption>管理员预置连接信息，用户选择模板后只需填自己的 Key</template>
					<div class="_gaps">
						<MkInfo>例如配置 DeepSeek：Base URL 填 https://api.deepseek.com，模型名填 deepseek-chat 等，用户提交自己的 DeepSeek Key 即可使用。</MkInfo>
						<div v-if="form.state.agentByokProviderRows.length === 0" :class="$style.emptyModels">
							尚未配置提供商模板
						</div>
						<div v-for="(row, i) in form.state.agentByokProviderRows" :key="row.id" :data-settings-anchor="`byok:${row.id}`" :class="[$style.modelCard, $style.byokProviderCard, highlightedAnchor === `byok:${row.id}` ? $style.anchorHighlight : null]" class="_gaps_s">
							<div :class="$style.modelCardHead">
								<span :class="$style.modelCardTitle">提供商 #{{ i + 1 }}</span>
								<div :class="$style.modelCardActions">
									<button type="button" class="_button" :class="$style.iconDanger" :title="'删除'" @click="form.state.agentByokProviderRows.splice(i, 1)">
										<i class="ti ti-trash"></i>
									</button>
								</div>
							</div>
							<MkInput v-model="row.name">
								<template #label>名称（如 DeepSeek）</template>
							</MkInput>
							<MkTextarea v-model="row.description">
								<template #label>说明</template>
							</MkTextarea>
							<MkInput v-model="row.baseUrl">
								<template #label>Base URL</template>
								<template #prefix><i class="ti ti-link"></i></template>
							</MkInput>
							<MkInput v-model="row.apiModelName">
								<template #label>模型名（可留空，由用户填）</template>
							</MkInput>
							<FormSplit :minWidth="260">
								<MkInput v-model="row.maxContextTokens" type="text">
									<template #label>上下文长度（token）</template>
								</MkInput>
								<MkInput v-model="row.maxOutputTokensPerCall" type="text">
									<template #label>输出长度（token）</template>
								</MkInput>
							</FormSplit>
						</div>
						<div>
							<MkButton rounded @click="onAddByokProvider"><i class="ti ti-plus"></i> 添加提供商模板</MkButton>
						</div>
					</div>
				</MkFolder>
			</div>
		</MkFolder>

			<MkFolder v-if="activeLeaf === 'compression'" :defaultOpen="true">
				<template #icon><i class="ti ti-file-zip"></i></template>
				<template #label>{{ i18n.ts._agents.adminSectionCompression }}</template>
				<div class="_gaps">
					<MkInfo>{{ i18n.ts._agents.adminCompressionHint }}</MkInfo>
					<MkTextarea v-model="form.state.agentCompressionSystemPrompt" tall>
						<template #label>{{ i18n.ts._agents.agentCompressionSystemPrompt }}</template>
						<template #caption>{{ i18n.ts._agents.agentCompressionSystemPromptCaption }}</template>
					</MkTextarea>
					<FormSplit :minWidth="260" data-settings-anchor="compression-params">
						<MkInput v-model="form.state.agentCompressionMaxInputChars" type="text">
							<template #label>{{ i18n.ts._agents.agentCompressionMaxInputChars }}</template>
							<template #caption>{{ i18n.ts._agents.agentCompressionMaxInputCharsCaption }}</template>
						</MkInput>
						<MkInput v-model="form.state.agentCompressionMaxOutputTokens" type="text">
							<template #label>{{ i18n.ts._agents.agentCompressionMaxOutputTokens }}</template>
							<template #caption>{{ i18n.ts._agents.agentCompressionMaxOutputTokensCaption }}</template>
						</MkInput>
					</FormSplit>
					<MkInput v-model="form.state.agentCompressionInjectMaxChars" type="text">
						<template #label>便签注入上限（字符）</template>
						<template #caption>全站便签压缩会话统一使用，范围 200～50,000，默认 4,000。与阿里云记忆独立；上限越大，留给聊天原文的空间越少。</template>
					</MkInput>
					<FormSplit :minWidth="200" data-settings-anchor="compression-band">
						<MkInput v-model="form.state.agentCompressionBandT1Ratio" type="text">
							<template #label>{{ i18n.ts._agents.agentCompressionBandT1Ratio }}</template>
							<template #caption>{{ i18n.ts._agents.agentCompressionBandT1RatioCaption }}</template>
						</MkInput>
						<MkInput v-model="form.state.agentCompressionBandT2Ratio" type="text">
							<template #label>{{ i18n.ts._agents.agentCompressionBandT2Ratio }}</template>
							<template #caption>{{ i18n.ts._agents.agentCompressionBandT2RatioCaption }}</template>
						</MkInput>
					</FormSplit>
					<MkSelect v-model="form.state.agentCompressionDefaultModelId" data-settings-anchor="compression-model" :items="compressionDefaultModelItems">
						<template #label>{{ i18n.ts._agents.adminCompressionDefaultModel }}</template>
						<template #caption>{{ i18n.ts._agents.adminCompressionDefaultModelCaption }}</template>
					</MkSelect>
					<MkInfo>{{ i18n.ts._agents.agentCompressionBandRatiosEmptyHint }}</MkInfo>
				</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'externalAudit'" :defaultOpen="true">
				<template #icon><i class="ti ti-shield-check"></i></template>
				<template #label>外部审核</template>
				<div class="_gaps">
					<MkSwitch v-model="form.state.agentExternalAuditEnabled">
						<template #label>启用智能体回复外部审核</template>
						<template #caption>审核发生在 AI 回复生成后、返回前；拦截时用户会看到拦截提示并恢复输入，原对话调用仍正常扣费。</template>
					</MkSwitch>
					<MkSwitch v-model="form.state.agentReviewAutoAiEnabled">
						<template #label>自动 AI 初审待审角色与风格</template>
						<template #caption>开启后，新提交到「智能体治理 → 待处理」的角色或风格将自动调用外审模型生成简短审核建议，仅作参考，不会自动通过或拒绝。</template>
					</MkSwitch>
					<MkInfo warn>外部审核模型只用于安全判断，不展示给用户，也不设置额度。优先级数字越小越优先；模型失败会自动尝试下一个。</MkInfo>

					<div v-if="form.state.agentExternalAuditModelRows.length === 0" :class="$style.emptyModels">当前没有外审模型。启用开关打开后也会按 fail-open 放行。</div>
					<div v-for="(row, i) in form.state.agentExternalAuditModelRows" :key="row.id" :data-settings-anchor="`audit:${row.id}`" :class="[$style.modelCard, highlightedAnchor === `audit:${row.id}` ? $style.anchorHighlight : null]" class="_gaps_s">
						<div :class="$style.modelCardHead">
							<b>{{ row.name.trim() || `外审模型 #${i + 1}` }}</b>
							<div :class="$style.modelCardActions">
								<button v-if="row.autoDisabledAt" type="button" class="_button" :class="$style.iconMuted" title="解除自动禁用状态" @click="clearExternalAuditAutoDisabled(i)">
									<i class="ti ti-refresh"></i>
								</button>
								<button type="button" class="_button" :class="$style.iconWarn" title="删除模型" @click="removeExternalAuditModel(i)">
									<i class="ti ti-trash"></i>
								</button>
							</div>
						</div>
						<FormSplit :minWidth="220">
							<MkInput v-model="row.name"><template #label>模型名</template><template #caption>内部识别用，不展示给用户。</template></MkInput>
							<MkInput v-model="row.priority" type="text"><template #label>优先级</template><template #caption>数字越小越优先。</template></MkInput>
						</FormSplit>
						<MkSelect v-model="row.provider" :items="externalAuditProviderItems" @update:modelValue="onExternalAuditProviderChange(row)">
							<template #label>模型类型</template>
						</MkSelect>
						<MkInput v-model="row.baseUrl" type="text">
							<template #label>请求端点</template>
							<template #caption>{{ row.provider === 'aliyun-decision' ? '填写完整的阿里云决策模型 systemone 端点，包含业务空间 ID 和地域。' : row.provider === 'jev-decision' ? '填写完整的 JEV 决策端点，例如 https://pool.futureppo.top/v1/systemone；不会追加 /chat/completions。' : '填写 OpenAI 兼容 Base URL（版本前缀如 /v1、/v4 请写全）；末尾不是 completions 时会自动追加 /chat/completions，已以 completions 结尾则原样使用。' }}</template>
							<template #prefix><i class="ti ti-link"></i></template>
						</MkInput>
						<FormSplit :minWidth="220">
							<MkInput v-model="row.apiModelName"><template #label>上游模型名</template></MkInput>
							<MkInput v-model="row.apiKey" type="password"><template #label>API Key</template></MkInput>
						</FormSplit>
						<MkSwitch v-model="row.enabled"><template #label>启用此模型</template></MkSwitch>
						<MkInfo v-if="row.autoDisabledAt" warn>已自动禁用：{{ row.autoDisabledReason || row.autoDisabledAt }}</MkInfo>
					</div>
					<MkButton rounded @click="addExternalAuditModel"><i class="ti ti-plus"></i> 添加外审模型</MkButton>

					<FormSplit :minWidth="220" data-settings-anchor="audit-params">
						<MkInput v-model="form.state.agentExternalAuditTimeoutMs" type="text"><template #label>超时时间（毫秒）</template></MkInput>
						<MkInput v-model="form.state.agentExternalAuditFailureThresholdPercent" type="text"><template #label>自动禁用失败率（%）</template></MkInput>
						<MkInput v-model="form.state.agentExternalAuditFailureMinRequests" type="text"><template #label>自动禁用最小样本数</template></MkInput>
					</FormSplit>
					<MkTextarea v-model="form.state.agentExternalAuditNotifyEmails">
						<template #label>通知邮箱</template>
						<template #caption>多个邮箱可用换行、逗号或分号分隔。邮件服务未启用时不会发送。</template>
					</MkTextarea>
				</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'externalAuditRules'" :defaultOpen="true">
				<template #icon><i class="ti ti-list-check"></i></template>
				<template #label>判断标准与违规条目</template>
				<div class="_gaps">
						<MkTextarea v-model="form.state.agentExternalAuditSystemPrompt" tall>
							<template #label>总体判断标准</template>
							<template #caption>只描述共性审核边界、放行原则和例外。输出格式与违规条目由系统自动生成。</template>
						</MkTextarea>
						<div class="_buttons">
							<MkButton rounded @click="restoreExternalAuditPrompt"><i class="ti ti-restore"></i> 恢复默认判断标准</MkButton>
							
						</div>

								<MkInfo>模型只负责选择条目。命中普通条目后使用这里配置的固定原因；确属高风险但没有对应条目时选择“其他高风险内容”。</MkInfo>
								<div v-for="(rule, i) in form.state.agentExternalAuditRuleRows" :key="rule.id" :data-settings-anchor="`rule:${i}`" :class="[$style.modelCard, highlightedAnchor === `rule:${i}` ? $style.anchorHighlight : null]" class="_gaps_s">
									<div :class="$style.modelCardHead">
										<b>{{ rule.name.trim() || `违规条目 #${i + 1}` }}</b>
										<div :class="$style.modelCardActions">
											<button type="button" class="_button" :disabled="i === 0" title="上移" @click="moveExternalAuditRule(i, -1)"><i class="ti ti-arrow-up"></i></button>
											<button type="button" class="_button" :disabled="i === form.state.agentExternalAuditRuleRows.length - 1" title="下移" @click="moveExternalAuditRule(i, 1)"><i class="ti ti-arrow-down"></i></button>
											<button type="button" class="_button" :class="$style.iconWarn" title="删除条目" @click="removeExternalAuditRule(i)"><i class="ti ti-trash"></i></button>
										</div>
									</div>
									<FormSplit :minWidth="220">
										<MkInput v-model="rule.name"><template #label>条目名</template></MkInput>
										<MkInput v-model="rule.id"><template #label>条目 ID</template><template #caption>创建后不建议修改；使用小写字母、数字、下划线或连字符。</template></MkInput>
									</FormSplit>
									<MkInput v-model="rule.reason"><template #label>固定拦截原因</template><template #caption>命中此条目时直接展示该原因，不采用模型自由生成的原因。</template></MkInput>
									<MkTextarea v-model="rule.criteria"><template #label>判断标准</template><template #caption>写清适用范围、必要条件和不应误拦截的例外。</template></MkTextarea>
									<MkSwitch v-model="rule.enabled"><template #label>启用此条目</template></MkSwitch>
								</div>
								<MkButton rounded @click="addExternalAuditRule"><i class="ti ti-plus"></i> 添加违规条目</MkButton>

								<div data-settings-anchor="rule-other" :class="[$style.modelCard, highlightedAnchor === 'rule-other' ? $style.anchorHighlight : null]" class="_gaps_s">
									<div :class="$style.modelCardHead"><b>其他高风险内容</b><span>固定兜底项</span></div>
									<MkInput v-model="form.state.agentExternalAuditOtherRule.reason"><template #label>兜底原因</template><template #caption>决策模型无法生成原因，或 OpenAI 模型未提供有效原因时使用。</template></MkInput>
									<MkTextarea v-model="form.state.agentExternalAuditOtherRule.criteria"><template #label>判断标准</template></MkTextarea>
								</div>
								<MkButton rounded @click="restoreExternalAuditRules"><i class="ti ti-restore"></i> 恢复默认规则集</MkButton>
							</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'externalAuditReview'" :defaultOpen="true">
				<template #icon><i class="ti ti-shield-exclamation"></i></template>
				<template #label>人工复审触发条件</template>
						<div class="_gaps">
							<MkInfo>未审阅的外审拦截记录只要在任一指定时间窗口内达到设定次数，就会进入人工复审；不会因时间过去而自动消失，处理或忽略后才移除。多条规则满足任意一条即可。</MkInfo>
							<div v-for="(rule, i) in form.state.agentReviewTriggerRules" :key="rule.id" :data-settings-anchor="`trigger:${rule.id}`" :class="[$style.modelCard, highlightedAnchor === `trigger:${rule.id}` ? $style.anchorHighlight : null]" class="_gaps_s">
								<div :class="$style.modelCardHead">
									<b>规则 #{{ i + 1 }}</b>
									<button type="button" class="_button" :class="$style.iconWarn" @click="removeReviewTriggerRule(i)"><i class="ti ti-trash"></i></button>
								</div>
								<FormSplit :minWidth="200">
									<MkInput v-model="rule.timeWindowMinutes" type="text">
										<template #label>时间窗口（分钟）</template>
										<template #caption>如 60 表示 1 小时内</template>
									</MkInput>
									<MkInput v-model="rule.blockThreshold" type="text">
										<template #label>触发次数</template>
										<template #caption>如 5 表示触发 5 次</template>
									</MkInput>
								</FormSplit>
								<MkSwitch v-model="rule.enabled"><template #label>启用此规则</template></MkSwitch>
							</div>
							<MkButton rounded @click="addReviewTriggerRule"><i class="ti ti-plus"></i> 添加复审规则</MkButton>
						</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'externalAuditStats'" :defaultOpen="true">
				<template #icon><i class="ti ti-chart-bar"></i></template>
				<template #label>外审运行统计</template>
						<div class="_gaps">
							<MkTabs
								v-model:tab="externalAuditSubTab"
								:tabs="[{
									key: 'stats',
									title: '健康统计',
									icon: 'ti ti-chart-bar',
								}, {
									key: 'failures',
									title: '失败记录',
									icon: 'ti ti-alert-triangle',
								}]"
							/>
							<template v-if="externalAuditSubTab === 'stats'">
								<MkLoading v-if="externalAuditStatsLoading"/>
								<MkInfo v-else-if="externalAuditStats.length === 0">暂无外审模型统计。</MkInfo>
								<template v-else>
									<MkInfo>统计范围为最近 1 小时；API 失败指请求阶段报错（超时/网络/HTTP 错误等），解析失败指模型回复内容缺失或无法解析为审核结论。平均耗时含失败调用，成功平均耗时只算得出放行或拦截结论的调用。</MkInfo>
									<div :class="$style.auditStatsTable">
										<div :class="$style.auditStatsHead">
											<span>模型</span><span>状态</span><span>总数</span><span>API 失败</span><span>解析失败</span><span>总失败</span><span>失败率</span><span>平均耗时</span><span>成功平均耗时</span>
										</div>
										<div v-for="row in externalAuditStats" :key="row.id" :class="$style.auditStatsRow">
											<span data-label="模型">{{ row.name }}</span>
											<span data-label="状态">{{ externalAuditStatStatus(row) }}</span>
											<span data-label="总数">{{ row.total }}</span>
											<span data-label="API 失败">{{ row.apiFailed }}</span>
											<span data-label="解析失败">{{ row.parseFailed }}</span>
											<span data-label="总失败">{{ row.failed }}</span>
											<span data-label="失败率">{{ (row.failureRate * 100).toFixed(1) }}%</span>
											<span data-label="平均耗时">{{ formatAuditDuration(row.avgDurationMs) }}</span>
											<span data-label="成功平均耗时">{{ formatAuditDuration(row.avgSuccessDurationMs) }}</span>
										</div>
									</div>
								</template>
							</template>
							<template v-else>
								<div :class="$style.auditFailuresToolbar">
									<span :class="$style.auditFailuresHint">仅显示最近 50 条失败记录</span>
									<MkButton rounded :disabled="externalAuditFailuresLoading" @click="loadExternalAuditFailures"><i class="ti ti-refresh"></i> 刷新</MkButton>
								</div>
								<MkLoading v-if="externalAuditFailuresLoading"/>
								<MkInfo v-else-if="externalAuditFailures.length === 0">暂无失败记录。</MkInfo>
								<div v-else :class="$style.auditFailureList">
									<div v-for="row in externalAuditFailures" :key="row.id" :class="$style.auditFailureCard">
										<div :class="$style.auditFailureHead">
											<span :class="[$style.auditFailureKind, row.failureKind === 'parse' ? $style.auditFailureKindParse : $style.auditFailureKindApi]">{{ externalAuditFailureKindLabel(row.failureKind) }}</span>
											<b :class="$style.auditFailureModel">{{ row.modelName || row.modelId || '未知模型' }}</b>
											<time :class="$style.auditFailureTime">{{ formatExternalAuditFailureTime(row.createdAt) }}</time>
										</div>
										<template v-if="row.failureKind === 'parse'">
											<div :class="$style.auditFailureReason">AI 回复内容无法解析为结构化审核结论：</div>
											<pre :class="$style.auditFailurePre">{{ row.responseText || '（空回复）' }}</pre>
										</template>
										<template v-else>
											<div :class="$style.auditFailureReason">
												<code v-if="row.errorCode" :class="$style.auditFailureCode">{{ row.errorCode }}</code>
												<span>{{ row.errorMessage || '未知错误' }}</span>
											</div>
											<template v-if="row.responseText">
												<div :class="$style.auditFailureReason">响应体：</div>
												<pre :class="$style.auditFailurePre">{{ row.responseText }}</pre>
											</template>
										</template>
									</div>
								</div>
							</template>
						</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'images'" :defaultOpen="true">
				<template #icon><i class="ti ti-brush"></i></template>
				<template #label>绘图模型</template>
				<div class="_gaps">
					<MkSwitch v-model="form.state.agentImageGenerationEnabled">
						<template #label>站点绘图总开关</template>
					</MkSwitch>
					<MkInfo>默认不提供任何生图模型。先添加模型，填写显示名称并选择提供商；选择 Aurora 后才会展开 Aurora 专属配置。</MkInfo>
					<MkInfo v-if="form.state.agentImageModelRows.length === 0">当前没有生图模型。用户聊天界面会显示“无”，即关闭生图。</MkInfo>
					<div :class="$style.listToolbar">
						<MkInput v-model="imageModelQuery" type="search" :class="$style.listSearch" placeholder="搜索名称、提供商、上游模型名">
							<template #prefix><i class="ti ti-search"></i></template>
						</MkInput>
						<MkButton small rounded @click="setAllImageExpanded(expandedImageModelIds.length === 0)"><i :class="expandedImageModelIds.length === 0 ? 'ti ti-arrows-maximize' : 'ti ti-arrows-minimize'"></i> {{ expandedImageModelIds.length === 0 ? '全部展开' : '全部收起' }}</MkButton>
					</div>
					<template v-for="section in visibleImageModelSections" :key="section.key">
						<div v-if="section.key === 'active' || section.rows.length > 0" :class="[$style.modelSectionHead, section.key === 'unlisted' ? $style.modelSectionHeadMuted : null]">
							<span>{{ section.label }}<span :class="$style.modelSectionCount">{{ section.rows.length }}</span></span>
							<MkButton v-if="section.key === 'active'" small rounded @click="onAddImageModelMenu"><i class="ti ti-plus"></i> 添加生图模型</MkButton>
						</div>
						<div v-for="row in section.rows" :key="row.id" :data-settings-anchor="`image:${row.id}`" :data-model-row-id="section.key === 'active' ? row.id : undefined" :class="[$style.modelRow, highlightedAnchor === `image:${row.id}` ? $style.anchorHighlight : null, row.enabled ? null : $style.modelRowUnlisted, modelRowDrag?.id === row.id ? $style.modelRowDragging : null]">
							<div :class="$style.modelRowHead" @click="toggleImageModelExpanded(row.id)">
								<i class="ti ti-chevron-right" :class="[$style.modelRowChevron, isImageModelExpanded(row.id) ? $style.modelRowChevronOpen : null]"></i>
								<span :class="$style.modelRowTitle">{{ row.name.trim() || '未命名生图模型' }}</span>
								<span v-if="!row.enabled" :class="$style.unlistedBadge">{{ i18n.ts._agents.adminModelUnlistedBadge }}</span>
								<span :class="$style.modelRowMeta">{{ imageModelRowMeta(row) }}</span>
								<div :class="$style.modelCardActions" @click.stop>
									<button type="button" class="_button" :class="$style.iconMuted" :title="i18n.ts._agents.adminModelCopy" @click="copyImageModelRow(row)">
										<i class="ti ti-copy"></i>
									</button>
									<template v-if="row.enabled">
										<button type="button" class="_button" :class="$style.iconWarn" :title="i18n.ts._agents.adminModelUnlist" @click="toggleImageModelEnabled(row, false)">
											<i class="ti ti-archive"></i>
										</button>
										<span v-if="imageModelQuery.trim() === ''" :class="$style.modelRowGrip" title="拖动排序" @pointerdown="onModelRowGripPointerDown($event, 'image', row)" @contextmenu.prevent>
											<i class="ti ti-grip-vertical"></i>
										</span>
									</template>
									<button v-else type="button" class="_button" :class="$style.iconMuted" :title="i18n.ts._agents.adminModelRelist" @click="toggleImageModelEnabled(row, true)">
										<i class="ti ti-eye"></i>
									</button>
								</div>
							</div>
							<div v-if="isImageModelExpanded(row.id)" :class="$style.modelRowBody" class="_gaps_s">
								<div v-if="row.id.trim() !== ''" :class="$style.internalIdRow">
									<span :class="$style.internalIdLabel">{{ i18n.ts._agents.fieldModelInternalId }}</span>
									<code :class="$style.internalIdValue">{{ row.id }}</code>
									<p :class="$style.internalIdCaption">{{ i18n.ts._agents.fieldModelInternalIdCaption }}</p>
								</div>
								<FormSplit :minWidth="220">
									<MkInput v-model="row.name" :readonly="!row.enabled"><template #label>显示名称</template></MkInput>
									<MkSelect v-model="row.provider" :items="agentImageProviderItems" :readonly="!row.enabled"><template #label>模型提供商</template></MkSelect>
								</FormSplit>
								<MkTextarea v-model="row.description" :readonly="!row.enabled">
									<template #label>{{ i18n.ts._agents.adminImageModelDescription }}</template>
									<template #caption>{{ i18n.ts._agents.adminImageModelDescriptionCaption }}</template>
								</MkTextarea>
								<template v-if="row.provider === 'aurora'">
									<FormSplit :minWidth="220">
										<MkInput v-model="row.apiModelName" :readonly="!row.enabled"><template #label>Aurora 上游模型名</template></MkInput>
										<MkInput v-model="row.costPerCall" type="text" :readonly="!row.enabled"><template #label>每张扣费</template></MkInput>
									</FormSplit>
									<MkInput v-model="row.dailyFreeQuota" type="text" :readonly="!row.enabled">
										<template #label>每日免费次数</template>
										<template #caption>设为 0 则无免费额度；每日 0 点（北京时间）重置</template>
									</MkInput>
									<MkInput v-model="row.defaultArtistPresetId" :readonly="!row.enabled"><template #label>默认画师串 ID</template></MkInput>
									<MkInfo warn>以下是 Aurora 参数。不了解时保持默认；会话页可在此基础上个性化覆盖。</MkInfo>
									<FormSplit :minWidth="180">
										<MkInput v-model="row.steps" type="text" :readonly="!row.enabled"><template #label>Steps</template></MkInput>
										<MkInput v-model="row.scale" type="text" :readonly="!row.enabled"><template #label>Scale</template></MkInput>
										<MkInput v-model="row.cfgRescale" type="text" :readonly="!row.enabled"><template #label>CFG Rescale</template></MkInput>
									</FormSplit>
									<FormSplit :minWidth="220">
										<MkInput v-model="row.sampler" :readonly="!row.enabled"><template #label>Sampler</template></MkInput>
										<MkInput v-model="row.noiseSchedule" :readonly="!row.enabled"><template #label>Noise Schedule</template></MkInput>
									</FormSplit>
									<MkTextarea v-model="row.promptPrefix" :readonly="!row.enabled"><template #label>Prompt Prefix</template></MkTextarea>
									<MkTextarea v-model="row.promptSuffix" :readonly="!row.enabled"><template #label>Prompt Suffix</template></MkTextarea>
								</template>
								<template v-else-if="row.provider === 'qwen'">
									<FormSplit :minWidth="220">
										<MkInput v-model="row.apiUrl" :readonly="!row.enabled">
											<template #label>{{ i18n.ts._agents.adminQwenImageRequestUrl }}</template>
											<template #caption>{{ i18n.ts._agents.adminQwenImageRequestUrlCaption }}</template>
										</MkInput>
									</FormSplit>
									<MkSwitch v-model="row.multiKeyEnabled" :disabled="!row.enabled">
										<template #label>{{ i18n.ts._agents.modelMultiKeyEnabled }}</template>
										<template #caption>{{ i18n.ts._agents.modelMultiKeyEnabledCaption }}</template>
									</MkSwitch>
									<MkInput v-if="!row.multiKeyEnabled" v-model="row.apiKeys[0]" type="password" :readonly="!row.enabled">
										<template #label>{{ i18n.ts._agents.modelApiKey }}</template>
										<template #caption>{{ i18n.ts._agents.modelSingleKeyCaption }}</template>
									</MkInput>
									<div v-else :class="$style.multiKeyList">
										<div v-for="(_, keyIndex) in row.apiKeys" :key="keyIndex" :class="$style.multiKeyRow">
											<MkInput v-model="row.apiKeys[keyIndex]" type="password" :readonly="!row.enabled">
												<template #label>{{ i18n.tsx._agents.modelApiKeyNumber({ n: keyIndex + 1 }) }}</template>
											</MkInput>
											<button type="button" class="_button" :class="$style.iconWarn" :disabled="!row.enabled || row.apiKeys.length <= 1" :title="i18n.ts._agents.modelApiKeyRemove" @click="removeImageApiKey(row, keyIndex)">
												<i class="ti ti-trash"></i>
											</button>
										</div>
										<MkButton small rounded :disabled="!row.enabled" @click="row.apiKeys.push('')"><i class="ti ti-plus"></i> {{ i18n.ts._agents.modelApiKeyAdd }}</MkButton>
									</div>
									<FormSplit :minWidth="220">
										<MkInput v-model="row.apiModelName" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminQwenImageModelName }}</template></MkInput>
										<MkInput v-model="row.costPerCall" type="text" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminImageModelCost }}</template></MkInput>
									</FormSplit>
									<MkInput v-model="row.dailyFreeQuota" type="text" :readonly="!row.enabled">
										<template #label>每日免费次数</template>
										<template #caption>设为 0 则无免费额度；每日 0 点（北京时间）重置</template>
									</MkInput>
									<MkInfo warn>Qwen-Image 接口使用 DashScope 风格协议（input/parameters），同步返回 output.results 图片地址，不支持参考图。</MkInfo>
								</template>
								<template v-else-if="row.provider === 'sensenova'">
									<FormSplit :minWidth="220">
										<MkInput v-model="row.apiUrl" :readonly="!row.enabled">
											<template #label>{{ i18n.ts._agents.adminSenseNovaImageRequestUrl }}</template>
											<template #caption>{{ i18n.ts._agents.adminSenseNovaImageRequestUrlCaption }}</template>
										</MkInput>
									</FormSplit>
									<MkSwitch v-model="row.multiKeyEnabled" :disabled="!row.enabled">
										<template #label>{{ i18n.ts._agents.modelMultiKeyEnabled }}</template>
										<template #caption>{{ i18n.ts._agents.modelMultiKeyEnabledCaption }}</template>
									</MkSwitch>
									<MkInput v-if="!row.multiKeyEnabled" v-model="row.apiKeys[0]" type="password" :readonly="!row.enabled">
										<template #label>{{ i18n.ts._agents.modelApiKey }}</template>
										<template #caption>{{ i18n.ts._agents.modelSingleKeyCaption }}</template>
									</MkInput>
									<div v-else :class="$style.multiKeyList">
										<div v-for="(_, keyIndex) in row.apiKeys" :key="keyIndex" :class="$style.multiKeyRow">
											<MkInput v-model="row.apiKeys[keyIndex]" type="password" :readonly="!row.enabled">
												<template #label>{{ i18n.tsx._agents.modelApiKeyNumber({ n: keyIndex + 1 }) }}</template>
											</MkInput>
											<button type="button" class="_button" :class="$style.iconWarn" :disabled="!row.enabled || row.apiKeys.length <= 1" :title="i18n.ts._agents.modelApiKeyRemove" @click="removeImageApiKey(row, keyIndex)">
												<i class="ti ti-trash"></i>
											</button>
										</div>
										<MkButton small rounded :disabled="!row.enabled" @click="row.apiKeys.push('')"><i class="ti ti-plus"></i> {{ i18n.ts._agents.modelApiKeyAdd }}</MkButton>
									</div>
									<FormSplit :minWidth="220">
										<MkInput v-model="row.apiModelName" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminSenseNovaImageModelName }}</template></MkInput>
										<MkInput v-model="row.costPerCall" type="text" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminImageModelCost }}</template></MkInput>
									</FormSplit>
									<MkInput v-model="row.dailyFreeQuota" type="text" :readonly="!row.enabled">
										<template #label>每日免费次数</template>
										<template #caption>设为 0 则无免费额度；每日 0 点（北京时间）重置</template>
									</MkInput>
									<MkSwitch v-model="row.supportsReferenceImage" :disabled="!row.enabled">
										<template #label>{{ i18n.ts._agents.adminImageModelReferenceImage }}</template>
										<template #caption>{{ i18n.ts._agents.adminSenseNovaReferenceImageCaption }}</template>
									</MkSwitch>
									<MkInfo>{{ i18n.ts._agents.adminSenseNovaImageModeCaption }}</MkInfo>
								</template>
									<template v-else>
										<FormSplit :minWidth="220">
											<MkInput v-model="row.apiUrl" :readonly="!row.enabled">
												<template #label>{{ i18n.ts._agents.adminOpenaiImageRequestUrl }}</template>
												<template #caption>{{ i18n.ts._agents.adminOpenaiImageRequestUrlCaption }}</template>
											</MkInput>
										</FormSplit>
										<MkSwitch v-model="row.multiKeyEnabled" :disabled="!row.enabled">
											<template #label>{{ i18n.ts._agents.modelMultiKeyEnabled }}</template>
											<template #caption>{{ i18n.ts._agents.modelMultiKeyEnabledCaption }}</template>
										</MkSwitch>
										<MkInput v-if="!row.multiKeyEnabled" v-model="row.apiKeys[0]" type="password" :readonly="!row.enabled">
											<template #label>{{ i18n.ts._agents.modelApiKey }}</template>
											<template #caption>{{ i18n.ts._agents.modelSingleKeyCaption }}</template>
										</MkInput>
										<div v-else :class="$style.multiKeyList">
											<div v-for="(_, keyIndex) in row.apiKeys" :key="keyIndex" :class="$style.multiKeyRow">
												<MkInput v-model="row.apiKeys[keyIndex]" type="password" :readonly="!row.enabled">
													<template #label>{{ i18n.tsx._agents.modelApiKeyNumber({ n: keyIndex + 1 }) }}</template>
												</MkInput>
												<button type="button" class="_button" :class="$style.iconWarn" :disabled="!row.enabled || row.apiKeys.length <= 1" :title="i18n.ts._agents.modelApiKeyRemove" @click="removeImageApiKey(row, keyIndex)">
													<i class="ti ti-trash"></i>
												</button>
											</div>
											<MkButton small rounded :disabled="!row.enabled" @click="row.apiKeys.push('')"><i class="ti ti-plus"></i> {{ i18n.ts._agents.modelApiKeyAdd }}</MkButton>
										</div>
										<FormSplit :minWidth="220">
											<MkInput v-model="row.apiModelName" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminOpenaiImageModelName }}</template></MkInput>
											<MkInput v-model="row.costPerCall" type="text" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminImageModelCost }}</template></MkInput>
										</FormSplit>
										<MkInput v-model="row.dailyFreeQuota" type="text" :readonly="!row.enabled">
											<template #label>每日免费次数</template>
											<template #caption>设为 0 则无免费额度；每日 0 点（北京时间）重置</template>
										</MkInput>
										<MkSwitch v-model="row.supportsReferenceImage" :disabled="!row.enabled">
											<template #label>{{ i18n.ts._agents.adminImageModelReferenceImage }}</template>
											<template #caption>{{ i18n.ts._agents.adminImageModelReferenceImageCaption }}</template>
										</MkSwitch>
									</template>
							</div>
						</div>
					</template>
					<MkFolder v-if="hasAuroraImageModel" data-settings-anchor="aurora-provider">
						<template #icon><i class="ti ti-cloud-cog"></i></template>
						<template #label>Aurora 提供商配置</template>
						<div class="_gaps">
							<MkInput v-model="form.state.agentImageBaseUrl">
								<template #label>Aurora Base URL</template>
							</MkInput>
							<div v-for="(row, i) in form.state.agentImageTokenRows" :key="row.id" :class="$style.tokenCard" class="_gaps_s">
								<div :class="$style.modelCardHead">
									<b>Token #{{ i + 1 }}</b>
									<button type="button" class="_button" :class="$style.iconWarn" @click="removeImageToken(i)"><i class="ti ti-trash"></i></button>
								</div>
								<FormSplit :minWidth="220">
									<MkInput v-model="row.name"><template #label>备注</template></MkInput>
									<MkInput v-model="row.token" type="password"><template #label>Token</template></MkInput>
								</FormSplit>
								<FormSplit :minWidth="180">
									<MkInput v-model="row.sortOrder" type="text"><template #label>排序</template></MkInput>
									<MkSwitch v-model="row.enabled"><template #label>启用</template></MkSwitch>
								</FormSplit>
								<div :class="$style.tokenMeta">
									<span>余额：{{ row.points === '' ? '未知' : row.points }}</span>
									<span>最后使用：{{ row.lastUsedAt || '未知' }}</span>
									<span v-if="row.lastError">错误：{{ row.lastError }}</span>
								</div>
							</div>
							<div class="_buttons">
								<MkButton rounded @click="addImageToken"><i class="ti ti-plus"></i> 添加 Token</MkButton>
								<MkButton rounded :disabled="imageTokenRefreshing" @click="refreshImageTokens"><i class="ti ti-refresh"></i> 刷新余额</MkButton>
							</div>
							<MkFolder :defaultOpen="true">
								<template #icon><i class="ti ti-brush"></i></template>
								<template #label>画师串管理</template>
								<div class="_gaps">
									<MkInfo>这些画师串只作用于 Aurora / Naval AI 模型。用户和智能体只选择名称，实际前缀、后缀、负面提示词由后端填充。</MkInfo>
									<div v-if="form.state.agentImageArtistPresetRows.length === 0" :class="$style.emptyModels">当前没有画师串，聊天页将没有可选画师串。</div>
									<div :class="$style.artistPresetGrid">
										<div v-for="(preset, presetIndex) in form.state.agentImageArtistPresetRows" :key="preset.id" :data-settings-anchor="`preset:${preset.id}`" :class="[$style.artistPresetCard, highlightedAnchor === `preset:${preset.id}` ? $style.anchorHighlight : null]" class="_gaps_s">
											<div :class="$style.modelCardHead">
												<b>{{ preset.name.trim() || `画师串 #${presetIndex + 1}` }}</b>
												<button type="button" class="_button" :class="$style.iconWarn" title="删除画师串" @click="removeImageArtistPreset(presetIndex)">
													<i class="ti ti-trash"></i>
												</button>
											</div>
											<div :class="$style.artistPresetPreview">
												<img v-if="preset.thumbnailUrl" :src="preset.thumbnailUrl" alt=""/>
												<i v-else class="ti ti-brush"></i>
											</div>
											<div class="_buttons">
												<MkButton small rounded @click="selectImageArtistPresetThumbnail(presetIndex, $event)"><i class="ti ti-photo-plus"></i> 选择预览图</MkButton>
												<MkButton v-if="preset.thumbnailUrl" small rounded @click="clearImageArtistPresetThumbnail(presetIndex)"><i class="ti ti-x"></i> 清除</MkButton>
											</div>
											<FormSplit :minWidth="220">
												<MkInput v-model="preset.name"><template #label>名称</template></MkInput>
												<MkInput v-model="preset.id"><template #label>ID</template><template #caption>用于模型默认画师串和会话配置引用。</template></MkInput>
											</FormSplit>
											<MkInput v-model="preset.thumbnailUrl">
												<template #label>预览图 URL</template>
												<template #caption>可通过上方按钮上传到 Drive，也可以粘贴已有图片地址。</template>
											</MkInput>
											<MkTextarea v-model="preset.promptPrefix"><template #label>Prompt Prefix</template></MkTextarea>
											<MkTextarea v-model="preset.promptSuffix"><template #label>Prompt Suffix</template></MkTextarea>
											<MkTextarea v-model="preset.negativePrompt"><template #label>Negative Prompt</template></MkTextarea>
										</div>
									</div>
									<MkButton rounded @click="addImageArtistPreset"><i class="ti ti-plus"></i> 添加画师串</MkButton>
								</div>
							</MkFolder>
						</div>
					</MkFolder>
					<FormSplit :minWidth="180" data-settings-anchor="image-max-per-reply">
						<MkInput v-model="form.state.agentImageMaxPerReply" type="text">
							<template #label>每轮最多图片</template>
							<template #caption>作为会话「自动生图张数」的默认值。每轮解析图片指令的数量不设上限，超出自动生成上限的指令将进入待手动生成状态。</template>
						</MkInput>
						<MkInput v-if="hasAuroraImageModel" v-model="form.state.agentImageTokenMinPoints" type="text"><template #label>最低可用点数</template></MkInput>
						<MkInput v-if="hasAuroraImageModel" v-model="form.state.agentImageTokenBalanceTtlSeconds" type="text"><template #label>余额缓存秒数</template></MkInput>
					</FormSplit>
					<FormSplit :minWidth="180" data-settings-anchor="image-timeouts">
						<MkInput v-model="form.state.agentImageRequestTimeoutSeconds" type="text">
							<template #label>生图总超时（秒）</template>
							<template #caption>全局生效（10–600 秒，默认 180）。多 Key / 多 Token 重试共享同一总时间预算，避免单次生图长时间挂起。</template>
						</MkInput>
						<MkInput v-model="form.state.agentImageDownloadTimeoutSeconds" type="text">
							<template #label>结果下载超时（秒）</template>
							<template #caption>全局生效（5–300 秒，默认 60）。上游返回图片 URL 后独立计时，避免生成耗时较长时来不及下载。</template>
						</MkInput>
					</FormSplit>
					<MkTextarea v-if="hasAuroraImageModel" v-model="form.state.agentImageDefaultNegativePrompt">
						<template #label>默认负面提示词</template>
						<template #caption>留空会使用内置默认负面词；后端始终会额外追加 NSFW、未成年、暴力等安全负面标签。</template>
					</MkTextarea>
				</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'sticker'" :defaultOpen="true">
				<template #icon><i class="ti ti-sticker"></i></template>
				<template #label>{{ i18n.ts._agents.stickerTabTitle }}</template>
				<div class="_gaps">
					<MkInfo>{{ i18n.ts._agents.stickerAdminIntro }}</MkInfo>
					<MkSwitch v-model="form.state.agentStickerEnabled">
						<template #label>{{ i18n.ts._agents.stickerEnabled }}</template>
						<template #caption>{{ i18n.ts._agents.stickerEnabledCaption }}</template>
					</MkSwitch>
					<FormSplit :minWidth="180" data-settings-anchor="sticker-params">
						<MkInput v-model="form.state.agentStickerMaxPerMessage" type="text">
							<template #label>{{ i18n.ts._agents.stickerMaxPerMessage }}</template>
							<template #caption>{{ i18n.ts._agents.stickerMaxPerMessageCaption }}</template>
						</MkInput>
						<MkInput v-model="form.state.agentEmojiPromptMaxCount" type="text">
							<template #label>{{ i18n.ts._agents.emojiPromptMaxCount }}</template>
							<template #caption>{{ i18n.ts._agents.emojiPromptMaxCountCaption }}</template>
						</MkInput>
					</FormSplit>
				</div>
			</MkFolder>

			<MkFolder v-if="activeLeaf === 'pet'" :defaultOpen="true">
				<template #icon><i class="ti ti-paw"></i></template>
				<template #label>桌宠表演</template>
				<div class="_gaps">
					<MkInfo>桌宠客户端（Live2D 桌面宠物）发消息时会携带可用的表情与动作清单，后端据此注入表演协议，让回复中穿插 [[agent_cue]] 指令驱动角色表演。网页端会话不受影响。</MkInfo>
					<MkSwitch v-model="form.state.agentPerformanceEnabled">
						<template #label>启用桌宠表演协议</template>
						<template #caption>关闭后，即使请求携带表情与动作清单，也按普通网页会话处理：不注入表演协议，回复中的表演指令一律剥离。</template>
					</MkSwitch>
					<MkTextarea v-model="form.state.agentPerformanceSystemPrompt">
						<template #label>桌宠默认提示词</template>
						<template #caption>桌宠会话注入表演协议时追加的自定义提示词，位于 system 提示末尾的桌宠协议块内（示例之后）；留空不追加。</template>
					</MkTextarea>
				</div>
			</MkFolder>

			<template v-if="activeLeaf === 'knowledge'">
				<MkFolder :defaultOpen="true">
					<template #icon><i class="ti ti-database-search"></i></template>
					<template #label>知识源</template>
					<div class="_gaps">
						<MkInfo>角色作者可为角色接入外部检索服务（MCP 服务器）。每轮回复前，系统将最近几条消息发送至该服务进行检索，检索结果仅作为本轮背景资料提供给模型，不会保存到会话记录。检索失败或超时时直接跳过，不影响正常回复。</MkInfo>
						<MkSwitch v-model="form.state.agentKnowledgeEnabled">
							<template #label>启用知识源</template>
							<template #caption>关闭后，所有角色均不再检索，作者的配置保留。</template>
						</MkSwitch>
						<MkInput v-model="form.state.agentKnowledgeTimeoutMs" type="text" data-settings-anchor="knowledge-timeout">
							<template #label>检索超时（毫秒）</template>
							<template #caption>500–15000。超时后本轮不使用知识源，回复照常生成。</template>
						</MkInput>
					</div>
				</MkFolder>
				<XKnowledgePanel/>
			</template>

			<MkFolder v-if="activeLeaf === 'vision'" :defaultOpen="true">
				<template #icon><i class="ti ti-eye"></i></template>
				<template #label>{{ i18n.ts._agents.adminVisionTitle }}</template>
				<div class="_gaps">
					<MkInfo>{{ i18n.ts._agents.adminVisionCaption }}</MkInfo>
					<MkInfo>没有「默认识图模型」：用户未选择时使用列表中第一个上架模型（拖动排序即优先级）。已下架的识图模型用户侧不可选；从未被任何会话、用量记录引用过的下架模型，保存时会直接删除。</MkInfo>
					<div :class="$style.listToolbar">
						<MkInput v-model="visionModelQuery" type="search" :class="$style.listSearch" placeholder="搜索名称、上游模型名、请求地址">
							<template #prefix><i class="ti ti-search"></i></template>
						</MkInput>
						<MkButton small rounded @click="setAllVisionExpanded(expandedVisionModelIds.length === 0)"><i :class="expandedVisionModelIds.length === 0 ? 'ti ti-arrows-maximize' : 'ti ti-arrows-minimize'"></i> {{ expandedVisionModelIds.length === 0 ? '全部展开' : '全部收起' }}</MkButton>
					</div>
					<template v-for="section in visibleVisionModelSections" :key="section.key">
						<div v-if="section.key === 'active' || section.rows.length > 0" :class="[$style.modelSectionHead, section.key === 'unlisted' ? $style.modelSectionHeadMuted : null]">
							<span>{{ section.label }}<span :class="$style.modelSectionCount">{{ section.rows.length }}</span></span>
							<MkButton v-if="section.key === 'active'" small rounded @click="addVisionModel"><i class="ti ti-plus"></i> {{ i18n.ts._agents.adminVisionAddModel }}</MkButton>
						</div>
						<div v-if="section.key === 'active' && section.rows.length === 0" :class="$style.emptyModels">当前没有上架中的识图模型。</div>
						<div v-for="row in section.rows" :key="row.id" :data-settings-anchor="`vision:${row.id}`" :data-model-row-id="section.key === 'active' ? row.id : undefined" :class="[$style.modelRow, highlightedAnchor === `vision:${row.id}` ? $style.anchorHighlight : null, row.enabled ? null : $style.modelRowUnlisted, modelRowDrag?.id === row.id ? $style.modelRowDragging : null]">
							<div :class="$style.modelRowHead" @click="toggleVisionModelExpanded(row.id)">
								<i class="ti ti-chevron-right" :class="[$style.modelRowChevron, isVisionModelExpanded(row.id) ? $style.modelRowChevronOpen : null]"></i>
								<span :class="$style.modelRowTitle">{{ row.name.trim() || '未命名识图模型' }}</span>
								<span v-if="!row.enabled" :class="$style.unlistedBadge">{{ i18n.ts._agents.adminModelUnlistedBadge }}</span>
								<span :class="$style.modelRowMeta">{{ visionModelRowMeta(row) }}</span>
								<div :class="$style.modelCardActions" @click.stop>
									<button type="button" class="_button" :class="$style.iconMuted" :title="i18n.ts._agents.adminModelCopy" @click="copyVisionModelRow(row)">
										<i class="ti ti-copy"></i>
									</button>
									<template v-if="row.enabled">
										<button type="button" class="_button" :class="$style.iconWarn" :title="i18n.ts._agents.adminModelUnlist" @click="toggleVisionModelEnabled(row, false)">
											<i class="ti ti-archive"></i>
										</button>
										<span v-if="visionModelQuery.trim() === ''" :class="$style.modelRowGrip" title="拖动排序" @pointerdown="onModelRowGripPointerDown($event, 'vision', row)" @contextmenu.prevent>
											<i class="ti ti-grip-vertical"></i>
										</span>
									</template>
									<button v-else type="button" class="_button" :class="$style.iconMuted" :title="i18n.ts._agents.adminModelRelist" @click="toggleVisionModelEnabled(row, true)">
										<i class="ti ti-eye"></i>
									</button>
								</div>
							</div>
							<div v-if="isVisionModelExpanded(row.id)" :class="$style.modelRowBody" class="_gaps_s">
								<MkInput v-model="row.name" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminVisionModel }}</template></MkInput>
								<div v-if="row.id.trim() !== ''" :class="$style.internalIdRow">
									<span :class="$style.internalIdLabel">{{ i18n.ts._agents.fieldModelInternalId }}</span>
									<code :class="$style.internalIdValue">{{ row.id }}</code>
									<p :class="$style.internalIdCaption">{{ i18n.ts._agents.fieldModelInternalIdCaption }}</p>
								</div>
								<MkTextarea v-model="row.description" :readonly="!row.enabled">
									<template #label>{{ i18n.ts._agents.modelDescription }}</template>
								</MkTextarea>
								<MkInput v-model="row.apiUrl" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminVisionRequestUrl }}</template><template #caption>{{ i18n.ts._agents.adminVisionRequestUrlCaption }}</template></MkInput>
								<MkSwitch v-model="row.multiKeyEnabled" :disabled="!row.enabled">
									<template #label>{{ i18n.ts._agents.modelMultiKeyEnabled }}</template>
									<template #caption>{{ i18n.ts._agents.modelMultiKeyEnabledCaption }}</template>
								</MkSwitch>
								<MkInput v-if="!row.multiKeyEnabled" v-model="row.apiKeys[0]" type="password" :readonly="!row.enabled">
									<template #label>{{ i18n.ts._agents.adminVisionApiKey }}</template>
									<template #caption>{{ i18n.ts._agents.modelSingleKeyCaption }}</template>
								</MkInput>
								<div v-else :class="$style.multiKeyList">
									<div v-for="(_, keyIndex) in row.apiKeys" :key="keyIndex" :class="$style.multiKeyRow">
										<MkInput v-model="row.apiKeys[keyIndex]" type="password" :readonly="!row.enabled">
											<template #label>{{ i18n.tsx._agents.modelApiKeyNumber({ n: keyIndex + 1 }) }}</template>
										</MkInput>
										<button type="button" class="_button" :class="$style.iconWarn" :disabled="!row.enabled || row.apiKeys.length <= 1" :title="i18n.ts._agents.modelApiKeyRemove" @click="removeVisionApiKey(row, keyIndex)">
											<i class="ti ti-trash"></i>
										</button>
									</div>
									<MkButton small rounded :disabled="!row.enabled" @click="row.apiKeys.push('')"><i class="ti ti-plus"></i> {{ i18n.ts._agents.modelApiKeyAdd }}</MkButton>
								</div>
								<FormSplit :minWidth="220"><MkInput v-model="row.apiModelName" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminVisionUpstreamModel }}</template></MkInput><MkInput v-model="row.costPerCall" type="text" :readonly="!row.enabled"><template #label>{{ i18n.ts._agents.adminVisionCost }}</template></MkInput></FormSplit>
							</div>
						</div>
					</template>
				</div>
			</MkFolder>

			<XCheckinPanel
				v-if="activeLeaf === 'checkin'"
				:state="form.state"
				:makeupForm="checkinMakeupForm"
				:makeupSubmitting="checkinMakeupSubmitting"
				@makeup="adminMakeupCheckin"
				@revokeToday="revokeTodayCheckin"
			/>

			<XLotteryPanel v-if="activeLeaf === 'lottery'"/>

			<XCreditGrants v-if="activeLeaf === 'credits'"/>

			<XCreditsPanel
				v-if="activeLeaf === 'credits'"
				v-model:status="redeemStatus"
				v-model:query="redeemQuery"
				v-model:pageSize="redeemPageSize"
				v-model:pageInput="redeemListPageInput"
				v-model:purchaseUrl="form.state.agentRedeemPurchaseUrl"
				:redeemForm="redeemForm"
				:redeemGenerating="redeemGenerating"
				:generatedCodes="generatedCodes"
				:redeemLoading="redeemLoading"
				:redeemCodes="redeemCodes"
				:redeemRevoking="redeemRevoking"
				:hasNext="redeemHasNext"
				:listPage="redeemListPage"
				@generate="generateRedeemCodes"
				@refresh="loadRedeemListPage(1, true)"
				@revoke="revokeRedeemCode"
				@goPage="goRedeemPage"
				@goInputPage="goRedeemInputPage"
			/>

			<XMigrationPanel
				v-if="activeLeaf === 'migration'"
				:keyExists="migrationKeyExists"
				:keyGenerating="migrationKeyGenerating"
				:logsLoading="migrationLogsLoading"
				:logs="migrationLogs"
				:hasMore="migrationHasMore"
				@generateKey="generateMigrationKey"
				@refreshLogs="loadMigrationLogs()"
				@loadMore="loadMoreMigrationLogs"
			/>

			<template v-if="activeLeaf === 'reports'">
				<!-- 报表分类切换：仅切换视图区域，不触发路由跳转 -->
				<div :class="$style.reportTabRow">
					<button
						v-for="t in reportTypeTabs"
						:key="t.value"
						type="button"
						:class="[$style.reportTabBtn, reportType === t.value ? $style.reportTabBtnActive : null]"
						@click="reportType = t.value"
					>
						<i :class="t.icon"></i> {{ t.label }}
					</button>
				</div>

				<!-- 模型报表（v-show保留状态，切换不重新加载） -->
				<div v-show="reportType === 'model'">
					<XModelReports/>
				</div>

				<!-- 签到报表（KeepAlive缓存，切换回来不重新加载） -->
				<KeepAlive>
					<XCheckinReports v-if="reportType === 'checkin'"/>
				</KeepAlive>
			</template>

			<MkFolder v-if="activeLeaf === 'proactive'" :defaultOpen="true">
				<template #icon><i class="ti ti-message-chatbot"></i></template>
				<template #label>主动消息默认设置</template>
				<div class="_gaps">
					<MkInfo>以下设置作为新建智能体会话的默认值。用户可在各会话中单独覆盖。</MkInfo>
					<MkSwitch v-model="form.state.agentProactiveRandomDefaultEnabled">
						<template #label>随机主动消息默认开启</template>
						<template #caption>新建会话时是否默认启用随机主动消息（需同时开启时间感知）</template>
					</MkSwitch>
					<MkSwitch v-model="form.state.agentProactiveScheduledDefaultEnabled">
						<template #label>定时主动消息默认开启</template>
						<template #caption>新建会话时是否默认启用定时主动消息（需同时开启时间感知）</template>
					</MkSwitch>
					<hr>
					<MkInput v-model="form.state.agentProactiveMinSilenceMinutes" type="text" data-settings-anchor="proactive-params">
						<template #label>最小静默时间（分钟）</template>
						<template #caption>助手回复后至少等待多久才可能发送随机主动消息，范围 5–1440</template>
					</MkInput>
					<MkInput v-model="form.state.agentProactiveMaxWindowMinutes" type="text">
						<template #label>最大等待窗口（分钟）</template>
						<template #caption>从最小静默时间起，在多大的时间窗口内随机选取发送时刻，范围 30–10080（7 天）</template>
					</MkInput>
					<MkInput v-model="form.state.agentProactiveDaytimeWeight" type="text">
						<template #label>白天权重倍率</template>
						<template #caption>北京时间 08:00–22:00 时段被选中的权重相对于夜间的倍数，范围 1–10</template>
					</MkInput>
					<MkInput v-model="form.state.agentProactiveRecencyBias" type="text">
						<template #label>近期偏好系数</template>
						<template #caption>取值 1–10。1 = 窗口内均匀分布；值越大越偏向近期时间点发送</template>
					</MkInput>
					<MkInput v-model="form.state.agentProactiveMaxChainLength" type="text">
						<template #label>最大连续主动次数</template>
						<template #caption>限制用户在单个会话中可设置的连续主动消息次数，范围 1–100，默认 7</template>
					</MkInput>
				</div>
			</MkFolder>

			<MkAgentModelAnnouncementPublisher v-if="activeLeaf === 'announcements'"/>

			<!-- 全局保存栏：任何子页都可见，列出有改动的分区；保存只提交这些分区 -->
			<div v-if="form.modified.value" :class="$style.saveBar">
				<div :class="$style.saveBarInner">
					<div :class="$style.saveBarSections">
						<span :class="$style.saveBarLabel">未保存：</span>
						<button v-for="sec in dirtySectionList" :key="sec" type="button" class="_button" :class="$style.saveBarChip" @click="gotoSection(sec)">{{ saveSectionLabels[sec] }}</button>
					</div>
					<MkFormFooter :form="form"/>
				</div>
			</div>
			<!-- 拖拽预览浮层挂到 body，彻底逃离 MkFolder / MkStickyContainer 的 z-index: 0 层叠上下文 -->
			<Teleport to="body">
				<div
					v-if="modelRowDrag != null"
					ref="modelRowGhost"
					:class="$style.modelRowGhost"
					:style="{
						left: `${modelRowDrag.ghostLeft}px`,
						width: `${modelRowDrag.ghostWidth}px`,
						transform: `translate3d(0, ${modelRowDrag.ghostInitialTop}px, 0)`,
					}"
				>
					<div :class="$style.modelRowGhostInner">
						<i class="ti ti-chevron-right" :class="$style.modelRowChevron"></i>
						<span :class="$style.modelRowTitle">{{ modelRowDrag.ghostTitle }}</span>
						<span :class="$style.modelRowMeta">{{ modelRowDrag.ghostMeta }}</span>
						<span :class="$style.modelRowGhostGrip"><i class="ti ti-grip-vertical"></i></span>
					</div>
				</div>
			</Teleport>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from 'vue';
import { getScrollContainer, getStickyBottom, getStickyTop } from '@@/js/scroll.js';
import type * as Misskey from 'misskey-js';
import type { MkSelectItem } from '@/components/MkSelect.vue';
import type { MenuItem } from '@/types/menu.js';
import MkInput from '@/components/MkInput.vue';
import MkTextarea from '@/components/MkTextarea.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkFolder from '@/components/MkFolder.vue';
import MkAgentModelAnnouncementPublisher from '@/components/MkAgentModelAnnouncementPublisher.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkFormFooter from '@/components/MkFormFooter.vue';
import MkButton from '@/components/MkButton.vue';
import MkSelect from '@/components/MkSelect.vue';
import MkLoading from '@/components/global/MkLoading.vue';
import FormSplit from '@/components/form/split.vue';
import MkTabs from '@/components/MkTabs.vue';
import XCheckinReports from './agents-checkin-reports.vue';
import XModelReports from '@/components/agent-report/site/SiteModelReport.vue';
import XCheckinPanel from './agents-settings-checkin.vue';
import XLotteryPanel from './agents-settings-lottery.vue';
import XCreditsPanel from './agents-settings-credits.vue';
import XCreditGrants from './agents-settings-credit-grants.vue';
import XMigrationPanel from './agents-settings-migration.vue';
import XKnowledgePanel from './agents-settings-knowledge.vue';
import type { RedeemCodeRow } from './agents-settings-credits.vue';
import type { MigrationLogRow } from './agents-settings-migration.vue';
import { SettingsValidationError, dirtyLeaves, dirtySections, groupOfLeaf, leafDef, resolveLeaf, saveSectionHomeLeaf, saveSectionLabels, settingsGroups } from './agents-settings-sections.js';
import type { LeafKey, SaveSection } from './agents-settings-sections.js';
import * as os from '@/os.js';
import { misskeyApi, formatApiError } from '@/utility/misskey-api.js';
import { fetchInstance } from '@/instance.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { useForm } from '@/composables/use-form.js';
import { genId } from '@/utility/id.js';
import { useRouter } from '@/router.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { selectFile } from '@/utility/drive.js';
import { formatDateTimeString } from '@/utility/format-time-string.js';

const router = useRouter();

const props = defineProps<{ view?: string }>();

// view query 只记录子页 key；旧链接里的 ?view=images 等仍是合法子页
const activeLeaf = ref<LeafKey>(resolveLeaf(props.view));
const activeGroup = computed(() => groupOfLeaf(activeLeaf.value));
const activeLeafDef = computed(() => leafDef(activeLeaf.value));

watch(() => props.view, view => {
	const resolved = resolveLeaf(view);
	if (resolved !== activeLeaf.value) activeLeaf.value = resolved;
});

// 顶部 tab 绑定分组；切分组时落到该组第一个子页（有未保存改动的子页优先）
const activeGroupKey = computed<string>({
	get: () => activeGroup.value.key,
	set: (key) => {
		const group = settingsGroups.find(g => g.key === key);
		if (group == null || group.key === activeGroup.value.key) return;
		activeLeaf.value = group.leaves.find(l => dirtyLeafSet.value.has(l.key))?.key ?? group.leaves[0].key;
	},
});

const meta = await misskeyApi('admin/meta') as Record<string, unknown>;

// 总览页 24h 小卡片仅需整体统计，完整报表见 components/agent-report/site/SiteModelReport.vue
type ReportsOverview = {
	current: { total: number; success: number; pending: number };
};

type AgentLlmModelRow = {
	id: string;
	name: string;
	description: string;
	baseUrl: string;
	apiKeys: string[];
	multiKeyEnabled: boolean;
	apiModelName: string;
	maxContextTokens: string;
	maxOutputTokensPerCall: string;
	unlisted: boolean;
	/** 所属模型分组 id；'' 表示无分组 */
	groupId: string;
	costPerCall: string;
	/** 计费方式：per_call 按次；usage 按量（token 单价） */
	billingMode: 'per_call' | 'usage';
	pricePerMillionInputCacheHitTokens: string;
	pricePerMillionInputCacheMissTokens: string;
	pricePerMillionOutputTokens: string;
	/** 高峰时段价格倍率（留空/1 不启用） */
	peakPriceMultiplier: string;
	dailyFreeQuota: string;
};

type AgentLlmModelGroupRow = {
	id: string;
	name: string;
};

type AgentImageTokenRow = {
	id: string;
	token: string;
	name: string;
	enabled: boolean;
	sortOrder: string;
	points: string;
	lastUsedAt: string;
	lastCheckedAt: string;
	lastError: string;
};

type AgentImageModelRow = {
	id: string;
	name: string;
	description: string;
	/** 保留 meta 中的原始字符串：未知提供商（如新版后端先发布）不回退改写，保存时显式校验 */
	provider: string;
	enabled: boolean;
	apiModelName: string;
	apiUrl: string;
	apiKeys: string[];
	multiKeyEnabled: boolean;
	supportsReferenceImage: boolean;
	costPerCall: string;
	dailyFreeQuota: string;
	defaultArtistPresetId: string;
	steps: string;
	scale: string;
	cfgRescale: string;
	sampler: string;
	noiseSchedule: string;
	promptPrefix: string;
	promptSuffix: string;
};

type AgentImageArtistPresetRow = {
	id: string;
	name: string;
	promptPrefix: string;
	promptSuffix: string;
	negativePrompt: string;
	thumbnailUrl: string;
};

type AgentVisionModelRow = { id: string; name: string; description: string; enabled: boolean; apiUrl: string; apiKeys: string[]; multiKeyEnabled: boolean; apiModelName: string; costPerCall: string };

type AgentExternalAuditModelRow = {
	id: string;
	name: string;
	provider: string;
	baseUrl: string;
	apiKey: string;
	apiModelName: string;
	priority: string;
	enabled: boolean;
	autoDisabledAt: string;
	autoDisabledReason: string;
	lastError: string;
};

type AgentExternalAuditRuleRow = {
	id: string;
	name: string;
	reason: string;
	criteria: string;
	enabled: boolean;
};

type AgentExternalAuditOtherRuleRow = {
	reason: string;
	criteria: string;
};

type AgentExternalAuditModelStat = {
	id: string;
	name: string;
	enabled: boolean;
	autoDisabledAt: string | null;
	autoDisabledReason: string | null;
	total: number;
	allow: number;
	block: number;
	failed: number;
	/** 请求阶段失败数（URL 非法/超时/网络错误/HTTP 错误/响应体非 JSON） */
	apiFailed: number;
	/** 回复解析失败数（回复内容缺失或无法解析为结构化审核结论） */
	parseFailed: number;
	failureRate: number;
	avgDurationMs: number | null;
	avgSuccessDurationMs: number | null;
};

type AgentExternalAuditFailureRow = {
	id: string;
	createdAt: string;
	durationMs: number | null;
	modelId: string | null;
	modelName: string | null;
	failureKind: 'api' | 'parse' | null;
	errorCode: string | null;
	errorMessage: string | null;
	responseText: string | null;
};

type AgentByokProviderRow = {
	id: string;
	name: string;
	description: string;
	baseUrl: string;
	apiModelName: string;
	maxContextTokens: string;
	maxOutputTokensPerCall: string;
};

type AgentReviewTriggerRule = {
	id: string;
	timeWindowMinutes: string;
	blockThreshold: string;
	enabled: boolean;
};

const agentImageProviderItems: MkSelectItem[] = [
	{ value: 'aurora', label: 'Aurora / Naval AI' },
	{ value: 'openai', label: i18n.ts._agents.imageProviderOpenai },
	{ value: 'tiptotip', label: i18n.ts._agents.imageProviderTiptotip },
	{ value: 'qwen', label: i18n.ts._agents.imageProviderQwen },
	{ value: 'sensenova', label: i18n.ts._agents.imageProviderSenseNova },
];

const agentImageProviderValues = new Set(agentImageProviderItems.flatMap(item => 'value' in item ? [item.value] : []));

const billingModeItems: MkSelectItem[] = [
	{ value: 'per_call', label: i18n.ts._agents.billingModePerCall },
	{ value: 'usage', label: i18n.ts._agents.billingModeUsage },
];

function numFromMeta(v: unknown, fallback: number): number {
	if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
	const n = Number(v);
	return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function ratioFromMeta(v: unknown, fallback: number): string {
	if (v == null) return String(fallback);
	if (typeof v === 'number' && Number.isFinite(v)) return String(v);
	const n = Number(v);
	return Number.isFinite(n) ? String(n) : String(fallback);
}

function initAgentLlmModelRows(): AgentLlmModelRow[] {
	const raw = meta.agentLlmModels;
	if (raw == null || !Array.isArray(raw) || raw.length === 0) return [];
	const rows: AgentLlmModelRow[] = [];
	for (const item of raw) {
		if (typeof item !== 'object' || item == null) continue;
		const o = item as Record<string, unknown>;
		const idRaw = typeof o.id === 'string' ? o.id.trim() : '';
		const name = typeof o.name === 'string' ? o.name : '';
		const apiModelName = typeof o.apiModelName === 'string' ? o.apiModelName : '';
		if (!name.trim() || !apiModelName.trim()) continue;
		let description = '';
		if (typeof o.description === 'string') description = o.description;
		const apiKeys = Array.isArray(o.apiKeys)
			? o.apiKeys.filter((key): key is string => typeof key === 'string')
			: [];
		const legacyApiKey = typeof o.apiKey === 'string' ? o.apiKey : '';
		if (apiKeys.length === 0) apiKeys.push(legacyApiKey);
		rows.push({
			id: idRaw || genId(),
			name,
			description,
			baseUrl: typeof o.baseUrl === 'string' ? o.baseUrl : '',
			apiKeys,
			multiKeyEnabled: o.multiKeyEnabled === true,
			apiModelName,
			maxContextTokens: String(numFromMeta(o.maxContextTokens, 8192)),
			maxOutputTokensPerCall: String(numFromMeta(o.maxOutputTokensPerCall, 2048)),
			unlisted: o.unlisted === true,
			groupId: typeof o.groupId === 'string' ? o.groupId.trim() : '',
			costPerCall: typeof o.costPerCall === 'number' && Number.isFinite(o.costPerCall) ? String(o.costPerCall) : '0',
			billingMode: o.billingMode === 'usage' ? 'usage' : 'per_call',
			pricePerMillionInputCacheHitTokens: typeof o.pricePerMillionInputCacheHitTokens === 'number' && Number.isFinite(o.pricePerMillionInputCacheHitTokens) ? String(o.pricePerMillionInputCacheHitTokens) : '',
			pricePerMillionInputCacheMissTokens: typeof o.pricePerMillionInputCacheMissTokens === 'number' && Number.isFinite(o.pricePerMillionInputCacheMissTokens) ? String(o.pricePerMillionInputCacheMissTokens) : '',
			pricePerMillionOutputTokens: typeof o.pricePerMillionOutputTokens === 'number' && Number.isFinite(o.pricePerMillionOutputTokens) ? String(o.pricePerMillionOutputTokens) : '',
			peakPriceMultiplier: typeof o.peakPriceMultiplier === 'number' && Number.isFinite(o.peakPriceMultiplier) ? String(o.peakPriceMultiplier) : '',
			dailyFreeQuota: typeof o.dailyFreeQuota === 'number' && Number.isFinite(o.dailyFreeQuota) ? String(o.dailyFreeQuota) : '0',
		});
	}
	return rows;
}

function rowIsBlank(row: AgentLlmModelRow): boolean {
	return !row.name.trim() && !row.description.trim() && !row.baseUrl.trim()
		&& !row.apiKeys.some(key => key.trim() !== '') && !row.apiModelName.trim();
}

function initAgentLlmModelGroupRows(): AgentLlmModelGroupRow[] {
	const raw = (meta as Record<string, unknown>).agentLlmModelGroups;
	if (raw == null || !Array.isArray(raw)) return [];
	const rows: AgentLlmModelGroupRow[] = [];
	for (const item of raw) {
		if (typeof item !== 'object' || item == null) continue;
		const o = item as Record<string, unknown>;
		const id = typeof o.id === 'string' ? o.id.trim() : '';
		const name = typeof o.name === 'string' ? o.name.trim() : '';
		if (!id || !name) continue;
		rows.push({ id, name });
	}
	return rows;
}

function initAgentByokProviderRows(): AgentByokProviderRow[] {
	const raw = meta.agentByokProviders;
	if (raw == null || !Array.isArray(raw) || raw.length === 0) return [];
	return raw.map(item => {
		const o = (item && typeof item === 'object') ? item as Record<string, unknown> : {};
		return {
			id: typeof o.id === 'string' && o.id.trim() ? o.id.trim() : genId(),
			name: typeof o.name === 'string' ? o.name : '',
			description: typeof o.description === 'string' ? o.description : '',
			baseUrl: typeof o.baseUrl === 'string' ? o.baseUrl : '',
			apiModelName: typeof o.apiModelName === 'string' ? o.apiModelName : '',
			maxContextTokens: String(numFromMeta(o.maxContextTokens, 8192)),
			maxOutputTokensPerCall: String(numFromMeta(o.maxOutputTokensPerCall, 2048)),
		};
	});
}

function initAgentImageTokenRows(): AgentImageTokenRow[] {
	const raw = meta.agentImageTokens;
	if (!Array.isArray(raw)) return [];
	return raw.map((item, i) => {
		const o = (item && typeof item === 'object') ? item as Record<string, unknown> : {};
		return {
			id: typeof o.id === 'string' && o.id ? o.id : genId(),
			token: typeof o.token === 'string' ? o.token : '',
			name: typeof o.name === 'string' ? o.name : '',
			enabled: o.enabled !== false,
			sortOrder: String(numFromMeta(o.sortOrder, i)),
			points: typeof o.points === 'number' ? String(o.points) : '',
			lastUsedAt: typeof o.lastUsedAt === 'string' ? o.lastUsedAt : '',
			lastCheckedAt: typeof o.lastCheckedAt === 'string' ? o.lastCheckedAt : '',
			lastError: typeof o.lastError === 'string' ? o.lastError : '',
		};
	});
}

function initImageApiKeys(o: Record<string, unknown>): string[] {
	const keys = Array.isArray(o.apiKeys) ? o.apiKeys.filter((key): key is string => typeof key === 'string') : [];
	if (keys.length === 0) keys.push(typeof o.apiKey === 'string' ? o.apiKey : '');
	return keys;
}

function initAgentImageModelRows(): AgentImageModelRow[] {
	const raw = meta.agentImageModels;
	if (!Array.isArray(raw)) return [];
	return raw.map((item) => {
		const o = (item && typeof item === 'object') ? item as Record<string, unknown> : {};
		const p = (o.defaultParams && typeof o.defaultParams === 'object') ? o.defaultParams as Record<string, unknown> : {};
		return {
			id: typeof o.id === 'string' && o.id ? o.id : genId(),
			name: typeof o.name === 'string' ? o.name : '',
			description: typeof o.description === 'string' ? o.description : '',
			provider: typeof o.provider === 'string' && o.provider !== '' ? o.provider : 'aurora',
			enabled: o.enabled !== false,
			apiModelName: typeof o.apiModelName === 'string' ? o.apiModelName : '',
			apiUrl: typeof o.apiUrl === 'string' ? o.apiUrl : '',
			apiKeys: initImageApiKeys(o),
			multiKeyEnabled: o.multiKeyEnabled === true,
			supportsReferenceImage: (o.provider === 'openai' || o.provider === 'tiptotip' || o.provider === 'sensenova') && o.supportsReferenceImage === true,
			costPerCall: typeof o.costPerCall === 'number' ? String(o.costPerCall) : '',
			dailyFreeQuota: typeof o.dailyFreeQuota === 'number' ? String(o.dailyFreeQuota) : '0',
			defaultArtistPresetId: typeof o.defaultArtistPresetId === 'string' ? o.defaultArtistPresetId : '',
			steps: String(numFromMeta(p.steps, 28)),
			scale: typeof p.scale === 'number' ? String(p.scale) : '5',
			cfgRescale: typeof p.cfgRescale === 'number' ? String(p.cfgRescale) : '0',
			sampler: typeof p.sampler === 'string' ? p.sampler : 'k_euler_ancestral',
			noiseSchedule: typeof p.noiseSchedule === 'string' ? p.noiseSchedule : 'karras',
			promptPrefix: typeof p.promptPrefix === 'string' ? p.promptPrefix : '',
			promptSuffix: typeof p.promptSuffix === 'string' ? p.promptSuffix : 'masterpiece,best quality,very aesthetic,highres,absurdres',
		};
	});
}

function initAgentImageArtistPresetRows(): AgentImageArtistPresetRow[] {
	const configured = Array.isArray(meta.agentImageArtistPresets) ? meta.agentImageArtistPresets : [];
	const resolved = Array.isArray(meta.agentImageArtistPresetsResolved) ? meta.agentImageArtistPresetsResolved : [];
	const raw = configured.length > 0 ? configured : resolved;
	return raw.map((item) => {
		const o = (item && typeof item === 'object') ? item as Record<string, unknown> : {};
		return {
			id: typeof o.id === 'string' && o.id.trim() !== '' ? o.id.trim() : genId(),
			name: typeof o.name === 'string' ? o.name : '',
			promptPrefix: typeof o.promptPrefix === 'string' ? o.promptPrefix : '',
			promptSuffix: typeof o.promptSuffix === 'string' ? o.promptSuffix : '',
			negativePrompt: typeof o.negativePrompt === 'string' ? o.negativePrompt : '',
			thumbnailUrl: typeof o.thumbnailUrl === 'string' ? o.thumbnailUrl : '',
		};
	});
}

function initAgentVisionModelRows(): AgentVisionModelRow[] {
	const raw = meta.agentVisionModels;
	if (!Array.isArray(raw)) return [];
	return raw.map(item => {
		const o = item && typeof item === 'object' ? item as Record<string, unknown> : {};
		const apiKeys = Array.isArray(o.apiKeys) ? o.apiKeys.filter((key): key is string => typeof key === 'string') : [];
		if (apiKeys.length === 0) apiKeys.push(typeof o.apiKey === 'string' ? o.apiKey : '');
		return {
			id: typeof o.id === 'string' && o.id ? o.id : genId(),
			name: typeof o.name === 'string' ? o.name : '',
			description: typeof o.description === 'string' ? o.description : '',
			enabled: o.enabled !== false,
			apiUrl: typeof o.apiUrl === 'string' ? o.apiUrl : '',
			apiKeys,
			multiKeyEnabled: o.multiKeyEnabled === true,
			apiModelName: typeof o.apiModelName === 'string' ? o.apiModelName : '',
			costPerCall: typeof o.costPerCall === 'number' ? String(o.costPerCall) : '0',
		};
	});
}

function initAgentExternalAuditModelRows(): AgentExternalAuditModelRow[] {
	const raw = meta.agentExternalAuditModels;
	if (!Array.isArray(raw)) return [];
	return raw.map((item, i) => {
		const o = (item && typeof item === 'object') ? item as Record<string, unknown> : {};
		return {
			id: typeof o.id === 'string' && o.id ? o.id : genId(),
			name: typeof o.name === 'string' ? o.name : '',
				provider: typeof o.provider === 'string' && o.provider !== '' ? o.provider : 'openai',
			baseUrl: typeof o.baseUrl === 'string' ? o.baseUrl : '',
			apiKey: typeof o.apiKey === 'string' ? o.apiKey : '',
			apiModelName: typeof o.apiModelName === 'string' ? o.apiModelName : '',
			priority: String(numFromMeta(o.priority, i)),
			enabled: o.enabled !== false,
			autoDisabledAt: typeof o.autoDisabledAt === 'string' ? o.autoDisabledAt : '',
			autoDisabledReason: typeof o.autoDisabledReason === 'string' ? o.autoDisabledReason : '',
			lastError: typeof o.lastError === 'string' ? o.lastError : '',
		};
	});
}

function parseExternalAuditRuleRows(value: unknown): AgentExternalAuditRuleRow[] {
	if (!Array.isArray(value)) return [];
	return value.map(item => {
		const o = item && typeof item === 'object' ? item as Record<string, unknown> : {};
		return {
			id: typeof o.id === 'string' ? o.id : '',
			name: typeof o.name === 'string' ? o.name : '',
			reason: typeof o.reason === 'string' ? o.reason : '',
			criteria: typeof o.criteria === 'string' ? o.criteria : '',
			enabled: o.enabled !== false,
		};
	});
}

function initAgentExternalAuditRuleRows(): AgentExternalAuditRuleRow[] {
	return parseExternalAuditRuleRows(meta.agentExternalAuditRules);
}

function initAgentExternalAuditOtherRule(): AgentExternalAuditOtherRuleRow {
	const value = meta.agentExternalAuditOtherRule;
	const o = value && typeof value === 'object' ? value as Record<string, unknown> : {};
	return {
		reason: typeof o.reason === 'string' ? o.reason : '',
		criteria: typeof o.criteria === 'string' ? o.criteria : '',
	};
}

function initAgentReviewTriggerRules(): AgentReviewTriggerRule[] {
	const raw = meta.agentReviewTriggerRules;
	if (!Array.isArray(raw)) return [];
	return raw.map((item) => {
		const o = (item && typeof item === 'object') ? item as Record<string, unknown> : {};
		return {
			id: typeof o.id === 'string' && o.id ? o.id : genId(),
			timeWindowMinutes: String(numFromMeta(o.timeWindowMinutes, 60)),
			blockThreshold: String(numFromMeta(o.blockThreshold, 5)),
			enabled: o.enabled !== false,
		};
	});
}

function imageParamsFromMeta(): Record<string, unknown> {
	return (meta.agentImageDefaultParams && typeof meta.agentImageDefaultParams === 'object')
		? meta.agentImageDefaultParams as Record<string, unknown>
		: {};
}

const imageParams = imageParamsFromMeta();

const initialFormState = {
	agentFeatureEnabled: Boolean(meta.agentFeatureEnabled),
	agentGlobalSystemPrompt: typeof meta.agentGlobalSystemPrompt === 'string' ? meta.agentGlobalSystemPrompt : '',
	agentLlmModelRows: initAgentLlmModelRows(),
	agentLlmModelGroupRows: initAgentLlmModelGroupRows(),
	agentDefaultModelId: typeof meta.agentDefaultModelId === 'string' ? meta.agentDefaultModelId : '',
	agentByokEnabled: Boolean(meta.agentByokEnabled),
	agentByokProviderRows: initAgentByokProviderRows(),
	agentByokMaxUserModels: String(numFromMeta(meta.agentByokMaxUserModels, 20)),
	agentCompressionSystemPrompt: typeof meta.agentCompressionSystemPrompt === 'string' ? meta.agentCompressionSystemPrompt : '',
	agentCompressionInjectMaxChars: String(numFromMeta(meta.agentCompressionInjectMaxChars, 4000)),
	agentCompressionMaxInputChars: String(numFromMeta(meta.agentCompressionMaxInputChars, 12000)),
	agentCompressionMaxOutputTokens: String(numFromMeta(meta.agentCompressionMaxOutputTokens, 2048)),
	agentCompressionBandT1Ratio: ratioFromMeta((meta as Record<string, unknown>).agentCompressionBandT1Ratio, 0.8),
	agentCompressionBandT2Ratio: ratioFromMeta((meta as Record<string, unknown>).agentCompressionBandT2Ratio, 0.9),
	agentCompressionDefaultModelId: typeof (meta as Record<string, unknown>).agentCompressionDefaultModelId === 'string'
		? String((meta as Record<string, unknown>).agentCompressionDefaultModelId)
		: '',
	agentImageGenerationEnabled: Boolean(meta.agentImageGenerationEnabled),
	agentImageBaseUrl: typeof meta.agentImageBaseUrl === 'string' ? meta.agentImageBaseUrl : 'https://love.auroralove.cc',
	agentImageTokenRows: initAgentImageTokenRows(),
	agentImageModelRows: initAgentImageModelRows(),
	agentImageArtistPresetRows: initAgentImageArtistPresetRows(),
	agentImageDefaultModel: typeof meta.agentImageDefaultModel === 'string' ? meta.agentImageDefaultModel : 'nai-diffusion-4-5-full',
	agentImageDefaultArtistPresetId: typeof meta.agentImageDefaultArtistPresetId === 'string' ? meta.agentImageDefaultArtistPresetId : '',
	agentImageDefaultNegativePrompt: typeof meta.agentImageDefaultNegativePrompt === 'string' ? meta.agentImageDefaultNegativePrompt : (typeof meta.agentImageDefaultNegativePromptResolved === 'string' ? meta.agentImageDefaultNegativePromptResolved : ''),
	agentImageMaxPerReply: String(numFromMeta(meta.agentImageMaxPerReply, 2)),
	agentStickerEnabled: Boolean(meta.agentStickerEnabled),
	agentStickerMaxPerMessage: String(numFromMeta(meta.agentStickerMaxPerMessage, 3)),
	agentEmojiPromptMaxCount: String(numFromMeta(meta.agentEmojiPromptMaxCount, 200)),
	agentPerformanceEnabled: meta.agentPerformanceEnabled !== false,
	agentPerformanceSystemPrompt: typeof meta.agentPerformanceSystemPrompt === 'string' ? meta.agentPerformanceSystemPrompt : '',
	agentKnowledgeEnabled: meta.agentKnowledgeEnabled === true,
	agentKnowledgeTimeoutMs: String(numFromMeta(meta.agentKnowledgeTimeoutMs, 3000)),
	agentImageCostPerCall: typeof meta.agentImageCostPerCall === 'number' ? String(meta.agentImageCostPerCall) : '0',
	agentImageTokenMinPoints: String(numFromMeta(meta.agentImageTokenMinPoints, 1)),
	agentImageTokenBalanceTtlSeconds: String(numFromMeta(meta.agentImageTokenBalanceTtlSeconds, 300)),
	agentImageRequestTimeoutSeconds: String(numFromMeta((meta as Record<string, unknown>).agentImageRequestTimeoutSeconds, 180)),
	agentImageDownloadTimeoutSeconds: String(numFromMeta((meta as Record<string, unknown>).agentImageDownloadTimeoutSeconds, 60)),
	agentImageSteps: String(numFromMeta(imageParams.steps, 28)),
	agentImageScale: typeof imageParams.scale === 'number' ? String(imageParams.scale) : '5',
	agentImageCfgRescale: typeof imageParams.cfgRescale === 'number' ? String(imageParams.cfgRescale) : '0',
	agentImageSampler: typeof imageParams.sampler === 'string' ? imageParams.sampler : 'k_euler_ancestral',
	agentImageNoiseSchedule: typeof imageParams.noiseSchedule === 'string' ? imageParams.noiseSchedule : 'karras',
	agentImagePromptPrefix: typeof imageParams.promptPrefix === 'string' ? imageParams.promptPrefix : '',
	agentImagePromptSuffix: typeof imageParams.promptSuffix === 'string' ? imageParams.promptSuffix : 'masterpiece,best quality,very aesthetic,highres,absurdres',
	agentVisionModelRows: initAgentVisionModelRows(),
	agentExternalAuditEnabled: Boolean(meta.agentExternalAuditEnabled),
	agentReviewAutoAiEnabled: Boolean(meta.agentReviewAutoAiEnabled),
	agentExternalAuditModelRows: initAgentExternalAuditModelRows(),
	agentExternalAuditTimeoutMs: String(numFromMeta(meta.agentExternalAuditTimeoutMs, 10000)),
	agentExternalAuditFailureThresholdPercent: String(numFromMeta(meta.agentExternalAuditFailureThresholdPercent, 60)),
	agentExternalAuditFailureMinRequests: String(numFromMeta(meta.agentExternalAuditFailureMinRequests, 10)),
	agentExternalAuditNotifyEmails: typeof meta.agentExternalAuditNotifyEmails === 'string' ? meta.agentExternalAuditNotifyEmails : '',
		agentExternalAuditSystemPrompt: typeof meta.agentExternalAuditSystemPrompt === 'string'
			? meta.agentExternalAuditSystemPrompt
			: (typeof meta.agentExternalAuditSystemPromptResolved === 'string' ? meta.agentExternalAuditSystemPromptResolved : ''),
		agentExternalAuditRuleRows: initAgentExternalAuditRuleRows(),
		agentExternalAuditOtherRule: initAgentExternalAuditOtherRule(),
		agentReviewTriggerRules: initAgentReviewTriggerRules(),
	checkinEnabled: Boolean((meta as any).agentCheckinSettings?.enabled ?? true),
	checkinStreakMaxDays: String((meta as any).agentCheckinSettings?.streakMaxDays ?? 365),
	checkinStreakMaxMultiplier: String((meta as any).agentCheckinSettings?.streakMaxMultiplier ?? 2.0),
	checkinSpecialDayMultiplier: String((meta as any).agentCheckinSettings?.specialDayMultiplier ?? 2.0),
	checkinSpecialDays: Array.isArray((meta as any).agentCheckinSettings?.specialDays) ? ((meta as any).agentCheckinSettings.specialDays as string[]).join(',') : '01-01,02-14,05-01,10-01,12-25',
	checkinMakeupEnabled: Boolean((meta as any).agentCheckinSettings?.makeupEnabled ?? true),
	checkinMakeupMaxPerMonth: String((meta as any).agentCheckinSettings?.makeupMaxPerMonth ?? 3),
	checkinMakeupBaseCost: String((meta as any).agentCheckinSettings?.makeupBaseCost ?? 20),
	checkinMakeupCostIncrement: String((meta as any).agentCheckinSettings?.makeupCostIncrement ?? 10),
	checkinMakeupAllowedWindowDays: String((meta as any).agentCheckinSettings?.makeupAllowedWindowDays ?? 7),
	agentRedeemPurchaseUrl: typeof meta.agentRedeemPurchaseUrl === 'string' ? meta.agentRedeemPurchaseUrl : '',
	agentAliyaCharacterId: typeof (meta as any).agentAliyaCharacterId === 'string' ? (meta as any).agentAliyaCharacterId : '',
	agentAliyaWebUrl: typeof (meta as any).agentAliyaWebUrl === 'string' ? (meta as any).agentAliyaWebUrl : '',
	agentProactiveRandomDefaultEnabled: Boolean(meta.agentProactiveRandomDefaultEnabled ?? false),
	agentProactiveScheduledDefaultEnabled: Boolean(meta.agentProactiveScheduledDefaultEnabled ?? false),
	agentProactiveMinSilenceMinutes: String(numFromMeta(meta.agentProactiveMinSilenceMinutes, 30)),
	agentProactiveMaxWindowMinutes: String(numFromMeta(meta.agentProactiveMaxWindowMinutes, 1410)),
	agentProactiveDaytimeWeight: String(numFromMeta(meta.agentProactiveDaytimeWeight, 3)),
	agentProactiveRecencyBias: String(numFromMeta(meta.agentProactiveRecencyBias, 1)),
	agentProactiveMaxChainLength: String(numFromMeta(meta.agentProactiveMaxChainLength, 7)),
};

type FormState = typeof initialFormState;

const checkinSettingsExtras: Record<string, unknown> = (() => {
	const raw = (meta as Record<string, any>).agentCheckinSettings;
	return raw && typeof raw === 'object' ? { ...raw } : {};
})();

const form = useForm(initialFormState, async (state) => {
	const sections = dirtySections(form.modifiedStates as Record<string, boolean>);
	const payload: Record<string, unknown> = {};
	try {
		for (const section of sections) Object.assign(payload, buildSectionPayload(section, state));
	} catch (err) {
		if (err instanceof SettingsValidationError) {
			void revealValidationError(err);
			os.alert({ type: 'error', title: `「${saveSectionLabels[err.section]}」未保存`, text: err.message });
		}
		throw err;
	}
	if (Object.keys(payload).length === 0) return;
	try {
		await os.promiseDialog(misskeyApi('admin/update-meta', payload as Misskey.Endpoints['admin/update-meta']['req']), null, () => {});
	} catch (err) {
		os.alert({ type: 'error', title: '保存失败', text: formatApiError(err) });
		throw err;
	}
	await syncPrunedModelRows(payload);
	void fetchInstance(true);
});

/**
 * 后端保存时会直接删除「已下架且从未被引用」的模型：以服务端结果为准，把表单里对应的行同步移除并提示，
 * 避免已删除的模型还留在列表里、下次保存又被重新提交。
 */
async function syncPrunedModelRows(payload: Record<string, unknown>) {
	const submittedUnlisted = (key: string, isUnlisted: (m: Record<string, unknown>) => boolean): boolean =>
		Array.isArray(payload[key]) && (payload[key] as Record<string, unknown>[]).some(isUnlisted);
	const hasLlm = submittedUnlisted('agentLlmModels', m => m.unlisted === true);
	const hasImage = submittedUnlisted('agentImageModels', m => m.enabled === false);
	const hasVision = submittedUnlisted('agentVisionModels', m => m.enabled === false);
	if (!hasLlm && !hasImage && !hasVision) return;
	let latest: Record<string, unknown>;
	try {
		latest = await misskeyApi('admin/meta') as Record<string, unknown>;
	} catch {
		return;
	}
	const idsOf = (key: string): Set<string> => new Set(
		(Array.isArray(latest[key]) ? latest[key] as Record<string, unknown>[] : []).map(m => String(m.id)),
	);
	const removed: string[] = [];
	if (hasLlm) {
		const alive = idsOf('agentLlmModels');
		form.state.agentLlmModelRows = form.state.agentLlmModelRows.filter(row => {
			const gone = row.unlisted && !rowIsBlank(row) && !alive.has(row.id.trim());
			if (gone) removed.push(row.name.trim() || row.id);
			return !gone;
		});
	}
	if (hasImage) {
		const alive = idsOf('agentImageModels');
		form.state.agentImageModelRows = form.state.agentImageModelRows.filter(row => {
			const gone = !row.enabled && !alive.has(row.id.trim());
			if (gone) removed.push(row.name.trim() || row.id);
			return !gone;
		});
	}
	if (hasVision) {
		const alive = idsOf('agentVisionModels');
		form.state.agentVisionModelRows = form.state.agentVisionModelRows.filter(row => {
			const gone = !row.enabled && !visionRowIsBlank(row) && !alive.has(row.id.trim());
			if (gone) removed.push(row.name.trim() || row.id);
			return !gone;
		});
	}
	if (removed.length > 0) os.toast(`已清理 ${removed.length} 个从未被使用的下架模型：${removed.join('、')}`);
}

// ---- 分区保存：只校验、只提交有改动的分区 ----
function fail(section: SaveSection, message: string, anchor: string | null = null, leaf: LeafKey | null = null): never {
	throw new SettingsValidationError(section, message, anchor, leaf);
}

/** 整数字段：空串/非数字/越界一律报错，不再静默回退默认值 */
function intField(section: SaveSection, raw: string, min: number, max: number, label: string, anchor: string): number {
	const t = String(raw ?? '').trim();
	const v = Number(t);
	if (t === '' || !Number.isInteger(v) || v < min || v > max) fail(section, `「${label}」须为 ${min}～${max} 之间的整数。`, anchor);
	return v;
}

function numField(section: SaveSection, raw: string, min: number, max: number, label: string, anchor: string): number {
	const t = String(raw ?? '').trim();
	const v = Number(t);
	if (t === '' || !Number.isFinite(v) || v < min || v > max) fail(section, `「${label}」须为 ${min}～${max} 之间的数字。`, anchor);
	return v;
}

function nullIfBlank(v: string): string | null {
	return v.trim() === '' ? null : v.trim();
}

function buildModelsPayload(state: FormState): Record<string, unknown> {
	const normalized: Record<string, unknown>[] = [];
	const seen = new Set<string>();
	for (const row of state.agentLlmModelRows) {
		if (rowIsBlank(row)) continue;
		const anchor = `llm:${row.id}`;
		const label = row.name.trim() || '未命名模型';
		const id = row.id.trim() || genId();
		const apiKeys = [...new Set(row.apiKeys.map(key => key.trim()).filter(key => key !== ''))];
		if (!row.name.trim() || !row.baseUrl.trim() || apiKeys.length === 0 || !row.apiModelName.trim()) {
			fail('models', `模型「${label}」缺少显示名称、Base URL、API Key 或上游模型名。`, anchor);
		}
		if (seen.has(id)) fail('models', i18n.ts._agents.agentLlmModelsDuplicateId, anchor);
		seen.add(id);
		const price = (raw: string, name: string) => {
			const t = raw.trim();
			const v = t === '' ? 0 : Number(t);
			if (!Number.isFinite(v) || v < 0 || v > 1_000_000) fail('models', `模型「${label}」的「${name}」须为 0～1,000,000 之间的数字。`, anchor);
			return v;
		};
		const peakRaw = row.peakPriceMultiplier.trim();
		let peak: number | undefined;
		if (peakRaw !== '') {
			const v = Number(peakRaw);
			if (!Number.isFinite(v) || v < 1 || v > 10) fail('models', i18n.tsx._agents.billingPeakMultiplierInvalid({ name: label }), anchor);
			peak = v <= 1 ? undefined : v;
		}
		const quotaRaw = row.dailyFreeQuota.trim();
		const quota = quotaRaw === '' ? 0 : Number(quotaRaw);
		if (!Number.isInteger(quota) || quota < 0) fail('models', `模型「${label}」的每日免费次数须为非负整数。`, anchor);
		normalized.push({
			id,
			name: row.name.trim(),
			description: nullIfBlank(row.description),
			baseUrl: row.baseUrl.trim(),
			apiKey: apiKeys[0],
			apiKeys,
			multiKeyEnabled: row.multiKeyEnabled,
			apiModelName: row.apiModelName.trim(),
			maxContextTokens: intField('models', row.maxContextTokens, 256, 2_000_000, `${label} · 上下文长度`, anchor),
			maxOutputTokensPerCall: intField('models', row.maxOutputTokensPerCall, 1, 128_000, `${label} · 输出长度`, anchor),
			unlisted: row.unlisted === true,
			groupId: nullIfBlank(row.groupId),
			costPerCall: price(row.costPerCall, '每次扣费'),
			billingMode: row.billingMode === 'usage' ? 'usage' : 'per_call',
			pricePerMillionInputCacheHitTokens: price(row.pricePerMillionInputCacheHitTokens, i18n.ts._agents.billingInputCacheHit),
			pricePerMillionInputCacheMissTokens: price(row.pricePerMillionInputCacheMissTokens, i18n.ts._agents.billingInputCacheMiss),
			pricePerMillionOutputTokens: price(row.pricePerMillionOutputTokens, i18n.ts._agents.billingOutput),
			peakPriceMultiplier: peak,
			dailyFreeQuota: quota > 0 ? quota : undefined,
		});
	}
	if (normalized.length === 0) fail('models', i18n.ts._agents.agentLlmModelsNeedOne);
	const listedIds = new Set(normalized.filter(m => m.unlisted !== true).map(m => m.id as string));
	const def = state.agentDefaultModelId.trim();
	if (def !== '' && !listedIds.has(def)) fail('models', '默认模型已下架或不存在，请重新选择。', 'llm-default');

	const byokProviders: Record<string, unknown>[] = [];
	for (const row of state.agentByokProviderRows) {
		if (row.name.trim() === '' && row.baseUrl.trim() === '') continue;
		const anchor = `byok:${row.id}`;
		if (!row.name.trim() || !row.baseUrl.trim()) fail('models', 'BYOK 提供商模板需要填写名称和 Base URL。', anchor, 'byok');
		byokProviders.push({
			id: row.id.trim() || genId(),
			name: row.name.trim(),
			description: nullIfBlank(row.description),
			baseUrl: row.baseUrl.trim(),
			apiModelName: nullIfBlank(row.apiModelName),
			maxContextTokens: row.maxContextTokens.trim() === '' ? undefined : intField('models', row.maxContextTokens, 256, 2_000_000, `${row.name} · 上下文长度`, anchor),
			maxOutputTokensPerCall: row.maxOutputTokensPerCall.trim() === '' ? undefined : intField('models', row.maxOutputTokensPerCall, 1, 128_000, `${row.name} · 输出长度`, anchor),
		});
	}

	return {
		agentLlmModels: normalized,
		agentLlmModelGroups: state.agentLlmModelGroupRows
			.filter(g => g.name.trim() !== '')
			.map(g => ({ id: g.id.trim() || genId(), name: g.name.trim() })),
		agentDefaultModelId: def === '' ? null : def,
		agentByokEnabled: state.agentByokEnabled,
		agentByokMaxUserModels: intField('models', state.agentByokMaxUserModels, 1, 500, '每用户自定义模型数量上限', 'byok-max'),
		agentByokProviders: byokProviders,
	};
}

const endpointImageProviders = new Set(['openai', 'tiptotip', 'qwen', 'sensenova']);
const referenceImageProviders = new Set(['openai', 'tiptotip', 'sensenova']);

function buildImagesPayload(state: FormState): Record<string, unknown> {
	const imageModels: Record<string, unknown>[] = [];
	const ids = new Set<string>();
	for (const row of state.agentImageModelRows) {
		if (row.name.trim() === '' && row.apiModelName.trim() === '' && row.apiUrl.trim() === '') continue;
		const anchor = `image:${row.id}`;
		const label = row.name.trim() || '未命名生图模型';
		const id = row.id.trim() || genId();
		if (!row.name.trim()) fail('images', '生图模型需要填写显示名称。', anchor);
		if (ids.has(id)) fail('images', `生图模型 ID 重复：${id}`, anchor);
		ids.add(id);
		if (!agentImageProviderValues.has(row.provider)) fail('images', `生图模型「${label}」的提供商「${row.provider}」无法识别，请重新选择。`, anchor);
		const needsEndpoint = endpointImageProviders.has(row.provider);
		if (!row.apiModelName.trim()) fail('images', `生图模型「${label}」需要填写上游模型名。`, anchor);
		const imageApiKeys = [...new Set(row.apiKeys.map(key => key.trim()).filter(key => key !== ''))];
		if (needsEndpoint && (!row.apiUrl.trim() || imageApiKeys.length === 0)) fail('images', `生图模型「${label}」需要填写请求地址和 API Key。`, anchor);
		if (row.provider === 'sensenova' && !/\/images\/generations\/?$/.test(row.apiUrl.trim())) fail('images', i18n.ts._agents.adminSenseNovaImageRequestUrlInvalid, anchor);
		const cost = row.costPerCall.trim() === '' ? null : numField('images', row.costPerCall, 0, 1_000_000, `${label} · 每张扣费`, anchor);
		const quotaRaw = row.dailyFreeQuota.trim();
		const quota = quotaRaw === '' ? 0 : intField('images', quotaRaw, 0, 1_000_000, `${label} · 每日免费次数`, anchor);
		imageModels.push({
			id,
			name: row.name.trim(),
			description: nullIfBlank(row.description),
			provider: row.provider,
			enabled: row.enabled,
			apiModelName: row.apiModelName.trim(),
			apiUrl: needsEndpoint ? row.apiUrl.trim() : null,
			apiKey: needsEndpoint ? imageApiKeys[0] : null,
			apiKeys: needsEndpoint ? imageApiKeys : null,
			multiKeyEnabled: needsEndpoint && row.multiKeyEnabled,
			supportsReferenceImage: referenceImageProviders.has(row.provider) && row.supportsReferenceImage,
			costPerCall: cost,
			dailyFreeQuota: quota > 0 ? quota : null,
			defaultArtistPresetId: nullIfBlank(row.defaultArtistPresetId),
			defaultParams: row.provider === 'aurora' ? {
				steps: intField('images', row.steps, 1, 80, `${label} · Steps`, anchor),
				scale: numField('images', row.scale, 0, 30, `${label} · Scale`, anchor),
				cfgRescale: numField('images', row.cfgRescale, 0, 1, `${label} · CFG Rescale`, anchor),
				sampler: row.sampler.trim() || 'k_euler_ancestral',
				noiseSchedule: row.noiseSchedule.trim() || 'karras',
				promptPrefix: row.promptPrefix,
				promptSuffix: row.promptSuffix.trim() || 'masterpiece,best quality,very aesthetic,highres,absurdres',
			} : null,
		});
	}

	const presets: Record<string, unknown>[] = [];
	const presetIds = new Set<string>();
	for (const row of state.agentImageArtistPresetRows) {
		if ([row.id, row.name, row.promptPrefix, row.promptSuffix, row.negativePrompt, row.thumbnailUrl].every(v => v.trim() === '')) continue;
		const anchor = `preset:${row.id}`;
		const id = row.id.trim();
		if (!id || !row.name.trim()) fail('images', i18n.ts._agents.adminArtistPresetInvalid, anchor);
		if (presetIds.has(id)) fail('images', i18n.tsx._agents.adminArtistPresetDuplicate({ id }), anchor);
		presetIds.add(id);
		presets.push({
			id,
			name: row.name.trim(),
			promptPrefix: row.promptPrefix,
			promptSuffix: row.promptSuffix,
			negativePrompt: row.negativePrompt,
			thumbnailUrl: nullIfBlank(row.thumbnailUrl),
		});
	}

	return {
		agentImageGenerationEnabled: state.agentImageGenerationEnabled,
		agentImageBaseUrl: state.agentImageBaseUrl.trim() || 'https://love.auroralove.cc',
		agentImageTokens: state.agentImageTokenRows
			.filter(row => row.token.trim() !== '')
			.map((row, i) => ({
				id: row.id || genId(),
				token: row.token.trim(),
				name: nullIfBlank(row.name),
				enabled: row.enabled,
				sortOrder: Number.isFinite(Number(row.sortOrder)) ? Math.trunc(Number(row.sortOrder)) : i,
				points: row.points === '' ? null : Number(row.points),
				lastUsedAt: row.lastUsedAt || null,
				lastCheckedAt: row.lastCheckedAt || null,
				lastError: row.lastError || null,
			})),
		agentImageModels: imageModels,
		agentImageArtistPresets: presets,
		agentImageDefaultModel: state.agentImageDefaultModel.trim() || 'nai-diffusion-4-5-full',
		agentImageDefaultArtistPresetId: nullIfBlank(state.agentImageDefaultArtistPresetId),
		agentImageDefaultParams: {
			steps: intField('images', state.agentImageSteps, 1, 80, '默认 Steps', 'image-params'),
			scale: numField('images', state.agentImageScale, 0, 30, '默认 Scale', 'image-params'),
			cfgRescale: numField('images', state.agentImageCfgRescale, 0, 1, '默认 CFG Rescale', 'image-params'),
			sampler: state.agentImageSampler.trim() || 'k_euler_ancestral',
			noiseSchedule: state.agentImageNoiseSchedule.trim() || 'karras',
			promptPrefix: state.agentImagePromptPrefix,
			promptSuffix: state.agentImagePromptSuffix,
		},
		agentImageDefaultNegativePrompt: state.agentImageDefaultNegativePrompt.trim() === '' ? null : state.agentImageDefaultNegativePrompt,
		agentImageMaxPerReply: intField('images', state.agentImageMaxPerReply, 0, 12, '每轮最多图片', 'image-max-per-reply'),
		agentImageCostPerCall: numField('images', state.agentImageCostPerCall || '0', 0, 1_000_000, '默认每张扣费', 'image-params'),
		agentImageTokenMinPoints: intField('images', state.agentImageTokenMinPoints, 0, 1_000_000_000, '最低可用点数', 'image-max-per-reply'),
		agentImageTokenBalanceTtlSeconds: intField('images', state.agentImageTokenBalanceTtlSeconds, 0, 86_400 * 30, '余额缓存秒数', 'image-max-per-reply'),
		agentImageRequestTimeoutSeconds: intField('images', state.agentImageRequestTimeoutSeconds, 10, 600, '生图总超时（秒）', 'image-timeouts'),
		agentImageDownloadTimeoutSeconds: intField('images', state.agentImageDownloadTimeoutSeconds, 5, 300, '结果下载超时（秒）', 'image-timeouts'),
	};
}

function visionRowIsBlank(row: AgentVisionModelRow): boolean {
	return !row.name.trim() && !row.description.trim() && !row.apiUrl.trim()
		&& !row.apiKeys.some(key => key.trim() !== '') && !row.apiModelName.trim();
}

function buildVisionPayload(state: FormState): Record<string, unknown> {
	const models: Record<string, unknown>[] = [];
	const ids = new Set<string>();
	for (const row of state.agentVisionModelRows) {
		if (visionRowIsBlank(row)) continue;
		const anchor = `vision:${row.id}`;
		const id = row.id.trim() || genId();
		const apiKeys = [...new Set(row.apiKeys.map(key => key.trim()).filter(key => key !== ''))];
		if (!row.name.trim() || !row.apiUrl.trim() || apiKeys.length === 0 || !row.apiModelName.trim() || ids.has(id)) fail('vision', i18n.ts._agents.adminVisionInvalid, anchor);
		ids.add(id);
		models.push({
			id,
			name: row.name.trim(),
			description: nullIfBlank(row.description),
			enabled: row.enabled,
			apiUrl: row.apiUrl.trim(),
			apiKey: apiKeys[0],
			apiKeys,
			multiKeyEnabled: row.multiKeyEnabled,
			apiModelName: row.apiModelName.trim(),
			costPerCall: numField('vision', row.costPerCall || '0', 0, 1_000_000, `${row.name} · 每次扣费`, anchor),
		});
	}
	return { agentVisionModels: models };
}

function buildExternalAuditPayload(state: FormState): Record<string, unknown> {
	const models: Record<string, unknown>[] = [];
	const ids = new Set<string>();
	state.agentExternalAuditModelRows.forEach((row, i) => {
		if ([row.name, row.baseUrl, row.apiModelName, row.apiKey].every(v => v.trim() === '')) return;
		const anchor = `audit:${row.id}`;
		const label = row.name.trim() || `外审模型 #${i + 1}`;
		const id = row.id.trim() || genId();
		if (!externalAuditProviderValues.has(row.provider)) fail('externalAudit', `外审模型「${label}」的类型不受支持：${row.provider}`, anchor);
		if (!row.name.trim() || !row.baseUrl.trim() || !row.apiKey.trim() || !row.apiModelName.trim()) fail('externalAudit', `外审模型「${label}」需要填写模型名、请求端点、上游模型名和 API Key。`, anchor);
		if (ids.has(id)) fail('externalAudit', i18n.tsx._agents.adminExternalAuditDuplicate({ id }), anchor);
		ids.add(id);
		models.push({
			id,
			name: row.name.trim(),
			provider: row.provider,
			baseUrl: row.baseUrl.trim(),
			apiKey: row.apiKey.trim(),
			apiModelName: row.apiModelName.trim(),
			priority: intField('externalAudit', row.priority, -1_000_000, 1_000_000, `${label} · 优先级`, anchor),
			enabled: row.enabled,
			autoDisabledAt: nullIfBlank(row.autoDisabledAt),
			autoDisabledReason: nullIfBlank(row.autoDisabledReason),
			lastError: nullIfBlank(row.lastError),
		});
	});

	const rules = state.agentExternalAuditRuleRows.map(rule => ({
		id: rule.id.trim(),
		name: rule.name.trim(),
		reason: rule.reason.trim(),
		criteria: rule.criteria.trim(),
		enabled: rule.enabled,
	}));
	const ruleIds = new Set<string>();
	state.agentExternalAuditRuleRows.forEach((raw, i) => {
		const rule = rules[i];
		const anchor = `rule:${i}`;
		const label = rule.name || `违规条目 #${i + 1}`;
		if (!rule.name || !rule.reason || !rule.criteria) fail('externalAudit', `「${label}」的名称、固定原因和判断标准不能为空。`, anchor, 'externalAuditRules');
		if (!/^[a-z][a-z0-9_-]{0,63}$/.test(rule.id) || rule.id === 'allow' || rule.id === 'other_high_risk') fail('externalAudit', `「${label}」的 ID 须以小写字母开头，只含小写字母、数字、下划线或连字符，且不能是保留值。`, anchor, 'externalAuditRules');
		if (ruleIds.has(rule.id)) fail('externalAudit', `违规条目 ID 重复：${rule.id}`, anchor, 'externalAuditRules');
		ruleIds.add(rule.id);
	});
	const otherRule = {
		reason: state.agentExternalAuditOtherRule.reason.trim(),
		criteria: state.agentExternalAuditOtherRule.criteria.trim(),
	};
	if (!otherRule.reason || !otherRule.criteria) fail('externalAudit', '「其他高风险内容」的兜底原因和判断标准不能为空。', 'rule-other', 'externalAuditRules');

	const triggerRules = state.agentReviewTriggerRules.map((r, i) => ({
		id: r.id,
		timeWindowMinutes: intField('externalAudit', r.timeWindowMinutes, 1, 10080, `复审规则 #${i + 1} · 时间窗口`, `trigger:${r.id}`),
		blockThreshold: intField('externalAudit', r.blockThreshold, 1, 1000, `复审规则 #${i + 1} · 触发次数`, `trigger:${r.id}`),
		enabled: r.enabled,
	}));

	return {
		agentExternalAuditEnabled: state.agentExternalAuditEnabled,
		agentReviewAutoAiEnabled: state.agentReviewAutoAiEnabled,
		agentExternalAuditModels: models,
		agentExternalAuditTimeoutMs: intField('externalAudit', state.agentExternalAuditTimeoutMs, 1000, 120000, '超时时间（毫秒）', 'audit-params'),
		agentExternalAuditFailureThresholdPercent: intField('externalAudit', state.agentExternalAuditFailureThresholdPercent, 1, 100, '自动禁用失败率', 'audit-params'),
		agentExternalAuditFailureMinRequests: intField('externalAudit', state.agentExternalAuditFailureMinRequests, 1, 100000, '自动禁用最小样本数', 'audit-params'),
		agentExternalAuditNotifyEmails: state.agentExternalAuditNotifyEmails.trim() === '' ? null : state.agentExternalAuditNotifyEmails,
		agentExternalAuditSystemPrompt: state.agentExternalAuditSystemPrompt.trim() === '' ? null : state.agentExternalAuditSystemPrompt,
		agentExternalAuditRules: rules,
		agentExternalAuditOtherRule: otherRule,
		agentReviewTriggerRules: triggerRules,
	};
}

function buildCompressionPayload(state: FormState): Record<string, unknown> {
	const t1s = String(state.agentCompressionBandT1Ratio ?? '').trim();
	const t2s = String(state.agentCompressionBandT2Ratio ?? '').trim();
	let bandT1: number | null = null;
	let bandT2: number | null = null;
	if (t1s !== '' || t2s !== '') {
		bandT1 = numField('compression', t1s, 0.01, 0.99, i18n.ts._agents.agentCompressionBandT1Ratio, 'compression-band');
		bandT2 = numField('compression', t2s, 0.01, 0.99, i18n.ts._agents.agentCompressionBandT2Ratio, 'compression-band');
		if (bandT1 >= bandT2) fail('compression', i18n.ts._agents.adminCompressionInvalidBandT1T2, 'compression-band');
	}
	const def = state.agentCompressionDefaultModelId.trim();
	if (def !== '' && !state.agentLlmModelRows.some(r => r.id.trim() === def && !r.unlisted)) {
		fail('compression', '压缩默认模型已下架或不存在，请重新选择。', 'compression-model');
	}
	return {
		agentCompressionSystemPrompt: state.agentCompressionSystemPrompt.trim() === '' ? null : state.agentCompressionSystemPrompt,
		agentCompressionInjectMaxChars: intField('compression', state.agentCompressionInjectMaxChars, 200, 50000, '便签注入上限', 'compression-params'),
		agentCompressionMaxInputChars: intField('compression', state.agentCompressionMaxInputChars, 500, 200000, i18n.ts._agents.agentCompressionMaxInputChars, 'compression-params'),
		agentCompressionMaxOutputTokens: intField('compression', state.agentCompressionMaxOutputTokens, 1, 32000, i18n.ts._agents.agentCompressionMaxOutputTokens, 'compression-params'),
		agentCompressionBandT1Ratio: bandT1,
		agentCompressionBandT2Ratio: bandT2,
		agentCompressionDefaultModelId: def === '' ? null : def,
	};
}

function buildSectionPayload(section: SaveSection, state: FormState): Record<string, unknown> {
	switch (section) {
		case 'basic': return {
			agentFeatureEnabled: state.agentFeatureEnabled,
			agentGlobalSystemPrompt: state.agentGlobalSystemPrompt === '' ? null : state.agentGlobalSystemPrompt,
			agentAliyaCharacterId: nullIfBlank(state.agentAliyaCharacterId),
			agentAliyaWebUrl: nullIfBlank(state.agentAliyaWebUrl),
		};
		case 'models': return buildModelsPayload(state);
		case 'compression': return buildCompressionPayload(state);
		case 'externalAudit': return buildExternalAuditPayload(state);
		case 'images': return buildImagesPayload(state);
		case 'vision': return buildVisionPayload(state);
		case 'sticker': return {
			agentStickerEnabled: state.agentStickerEnabled === true,
			agentStickerMaxPerMessage: intField('sticker', state.agentStickerMaxPerMessage, 0, 10, i18n.ts._agents.stickerMaxPerMessage, 'sticker-params'),
			agentEmojiPromptMaxCount: intField('sticker', state.agentEmojiPromptMaxCount, 1, 2000, i18n.ts._agents.emojiPromptMaxCount, 'sticker-params'),
		};
		case 'pet': return {
			agentPerformanceEnabled: state.agentPerformanceEnabled === true,
			agentPerformanceSystemPrompt: state.agentPerformanceSystemPrompt.trim() === '' ? null : state.agentPerformanceSystemPrompt,
		};
		case 'knowledge': return {
			agentKnowledgeEnabled: state.agentKnowledgeEnabled === true,
			agentKnowledgeTimeoutMs: intField('knowledge', state.agentKnowledgeTimeoutMs, 500, 15000, '检索超时', 'knowledge-timeout'),
		};
		case 'credits': return {
			agentRedeemPurchaseUrl: nullIfBlank(state.agentRedeemPurchaseUrl),
		};
		case 'checkin': {
			const specialDays = state.checkinSpecialDays.split(',').map(s => s.trim()).filter(s => s !== '');
			const badDay = specialDays.find(s => !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s));
			if (badDay != null) fail('checkin', `特殊日子「${badDay}」格式错误，应为 MM-DD。`, 'checkin-params');
			return {
				agentCheckinSettings: {
					// 身份组倍率在本页不编辑，原样保留，避免保存签到设置时被清空
					...checkinSettingsExtras,
					enabled: state.checkinEnabled,
					streakMaxDays: intField('checkin', state.checkinStreakMaxDays, 1, 3650, '连续达标天数', 'checkin-params'),
					streakMaxMultiplier: numField('checkin', state.checkinStreakMaxMultiplier, 1, 100, '连续最大倍率', 'checkin-params'),
					specialDayMultiplier: numField('checkin', state.checkinSpecialDayMultiplier, 1, 100, '节日倍率', 'checkin-params'),
					specialDays,
					makeupEnabled: state.checkinMakeupEnabled,
					makeupMaxPerMonth: intField('checkin', state.checkinMakeupMaxPerMonth, 0, 31, '每月补签上限', 'checkin-params'),
					makeupBaseCost: numField('checkin', state.checkinMakeupBaseCost, 0, 1_000_000, '补签基础消耗', 'checkin-params'),
					makeupCostIncrement: numField('checkin', state.checkinMakeupCostIncrement, 0, 1_000_000, '补签消耗递增', 'checkin-params'),
					makeupAllowedWindowDays: intField('checkin', state.checkinMakeupAllowedWindowDays, 1, 365, '可补签回溯天数', 'checkin-params'),
				},
			};
		}
		case 'proactive': return {
			agentProactiveRandomDefaultEnabled: state.agentProactiveRandomDefaultEnabled,
			agentProactiveScheduledDefaultEnabled: state.agentProactiveScheduledDefaultEnabled,
			agentProactiveMinSilenceMinutes: intField('proactive', state.agentProactiveMinSilenceMinutes, 5, 1440, '最小静默时间', 'proactive-params'),
			agentProactiveMaxWindowMinutes: intField('proactive', state.agentProactiveMaxWindowMinutes, 30, 10080, '最大等待窗口', 'proactive-params'),
			agentProactiveDaytimeWeight: intField('proactive', state.agentProactiveDaytimeWeight, 1, 10, '白天权重倍率', 'proactive-params'),
			agentProactiveRecencyBias: intField('proactive', state.agentProactiveRecencyBias, 1, 10, '近期偏好系数', 'proactive-params'),
			agentProactiveMaxChainLength: intField('proactive', state.agentProactiveMaxChainLength, 1, 100, '最大连续主动次数', 'proactive-params'),
		};
	}
}

/** 校验失败：切到对应子页、展开对应卡片并滚动高亮 */
async function revealValidationError(err: SettingsValidationError) {
	const leaf = err.leaf ?? (err.anchor?.startsWith('byok:') || err.anchor === 'byok-max' ? 'byok' : saveSectionHomeLeaf[err.section]);
	activeLeaf.value = leaf;
	if (err.anchor?.startsWith('llm:')) expandLlmModel(err.anchor.slice(4));
	if (err.anchor?.startsWith('image:')) expandImageModel(err.anchor.slice(6));
	await nextTick();
	if (err.anchor == null) return;
	const el = window.document.querySelector<HTMLElement>(`[data-settings-anchor="${CSS.escape(err.anchor)}"]`);
	if (el == null) return;
	el.scrollIntoView({ behavior: 'smooth', block: 'center' });
	highlightedAnchor.value = err.anchor;
	window.setTimeout(() => {
		if (highlightedAnchor.value === err.anchor) highlightedAnchor.value = null;
	}, 2400);
}

const highlightedAnchor = ref<string | null>(null);

const defaultModelItems = computed((): MkSelectItem[] => {
	const items: MkSelectItem[] = [{ value: '', label: i18n.ts._agents.agentsMetaDefaultModelUnset }];
	const seen = new Set<string>();
	for (const row of form.state.agentLlmModelRows) {
		if (row.unlisted) continue;
		const id = row.id.trim();
		if (!id || seen.has(id)) continue;
		seen.add(id);
		const label = row.name.trim() || id;
		items.push({ value: id, label });
	}
	return items;
});

const compressionDefaultModelItems = computed((): MkSelectItem[] => {
	const items: MkSelectItem[] = [{ value: '', label: i18n.ts._agents.agentsMetaDefaultModelUnset }];
	const seen = new Set<string>();
	for (const row of form.state.agentLlmModelRows) {
		if (row.unlisted) continue;
		const id = row.id.trim();
		if (!id || seen.has(id)) continue;
		seen.add(id);
		items.push({ value: id, label: row.name.trim() || id });
	}
	return items;
});

const externalAuditProviderItems = [
	{ value: 'openai', label: 'OpenAI 兼容 Chat Completions' },
	{ value: 'aliyun-decision', label: '阿里云百炼决策模型' },
	{ value: 'jev-decision', label: 'JEV 决策模型' },
] satisfies MkSelectItem[];
const externalAuditProviderValues = new Set(externalAuditProviderItems.map(item => item.value));

const listedModelCount = computed(() => form.state.agentLlmModelRows.filter(r => !r.unlisted && r.name.trim() && r.apiModelName.trim()).length);
const hasAuroraImageModel = computed(() => form.state.agentImageModelRows.some(r => r.provider === 'aurora'));
const selectedDefaultModelName = computed(() => {
	const id = form.state.agentDefaultModelId.trim();
	if (!id) return '未设置';
	return form.state.agentLlmModelRows.find(r => r.id.trim() === id)?.name || id;
});

type ConfigIssue = { key: string; level: 'error' | 'warn'; text: string; leaf: LeafKey; anchor?: string };

/** 总览「配置检查」：只读推导，点击跳到对应子页/卡片 */
const configIssues = computed((): ConfigIssue[] => {
	const s = form.state;
	const issues: ConfigIssue[] = [];
	if (!s.agentFeatureEnabled) issues.push({ key: 'feature', level: 'warn', text: '智能体功能总开关未开启，用户侧不可用。', leaf: 'basic' });
	if (listedModelCount.value === 0) issues.push({ key: 'noModel', level: 'error', text: '没有上架中的对话模型。', leaf: 'models' });
	for (const r of s.agentLlmModelRows) {
		if (r.unlisted || rowIsBlank(r)) continue;
		if (!r.apiKeys.some(k => k.trim() !== '')) issues.push({ key: `llmKey:${r.id}`, level: 'error', text: `对话模型「${r.name || '未命名'}」没有填写 API Key。`, leaf: 'models', anchor: `llm:${r.id}` });
	}
	const def = s.agentDefaultModelId.trim();
	if (def === '') issues.push({ key: 'noDefault', level: 'warn', text: '未设置默认对话模型，新会话将使用列表第一个模型。', leaf: 'models', anchor: 'llm-default' });
	else if (!s.agentLlmModelRows.some(r => r.id === def && !r.unlisted)) issues.push({ key: 'badDefault', level: 'error', text: '默认对话模型已下架或不存在。', leaf: 'models', anchor: 'llm-default' });
	if (s.agentImageGenerationEnabled && !s.agentImageModelRows.some(r => r.enabled)) issues.push({ key: 'noImage', level: 'warn', text: '已开启绘图，但没有上架中的生图模型。', leaf: 'images' });
	if (s.agentImageModelRows.some(r => r.enabled && r.provider === 'aurora') && !s.agentImageTokenRows.some(t => t.enabled && t.token.trim() !== '')) {
		issues.push({ key: 'auroraToken', level: 'error', text: 'Aurora 生图模型已上架，但没有可用的 Token。', leaf: 'images', anchor: 'aurora-provider' });
	}
	if (s.agentExternalAuditEnabled && !s.agentExternalAuditModelRows.some(r => r.enabled && !r.autoDisabledAt)) {
		issues.push({ key: 'auditModel', level: 'warn', text: '外审已开启，但没有可用的外审模型（将按 fail-open 全部放行）。', leaf: 'externalAudit' });
	}
	if (s.agentReviewAutoAiEnabled && !s.agentExternalAuditModelRows.some(r => r.enabled && !r.autoDisabledAt)) {
		issues.push({ key: 'reviewAutoAiModel', level: 'warn', text: '内容库自动 AI 初审已开启，但没有可用的外审模型（提交时将无法自动生成建议）。', leaf: 'externalAudit' });
	}
	for (const r of s.agentExternalAuditModelRows) {
		if (r.autoDisabledAt) issues.push({ key: `auditAuto:${r.id}`, level: 'warn', text: `外审模型「${r.name || '未命名'}」已被自动禁用。`, leaf: 'externalAudit', anchor: `audit:${r.id}` });
	}
	return issues;
});

async function openIssue(issue: ConfigIssue) {
	activeLeaf.value = issue.leaf;
	if (issue.anchor == null) return;
	if (issue.anchor.startsWith('llm:')) expandLlmModel(issue.anchor.slice(4));
	await nextTick();
	const el = window.document.querySelector<HTMLElement>(`[data-settings-anchor="${CSS.escape(issue.anchor)}"]`);
	el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function gotoSection(section: SaveSection) {
	const leaf = saveSectionHomeLeaf[section];
	const dirtyLeaf = settingsGroups.flatMap(g => g.leaves).find(l => l.sections.includes(section) && dirtyLeafSet.value.has(l.key));
	activeLeaf.value = dirtyLeaf?.key ?? leaf;
}

const checkinMakeupForm = reactive({
	userId: '',
	date: '',
});
const checkinMakeupSubmitting = ref(false);

async function adminMakeupCheckin() {
	const userId = checkinMakeupForm.userId.trim();
	const date = checkinMakeupForm.date;
	if (!userId || !date) return;

	const { canceled } = await os.confirm({
		type: 'question',
		title: i18n.ts._agents.adminCheckinMakeupTitle,
		text: i18n.tsx._agents.adminCheckinMakeupConfirm({ user: userId, date }),
	});
	if (canceled) return;

	checkinMakeupSubmitting.value = true;
	try {
		await misskeyApi('admin/agents-checkin-makeup', { userId, date });
		os.alert({ type: 'success', text: i18n.tsx._agents.adminCheckinMakeupSuccess({ user: userId, date }) });
		checkinMakeupForm.date = '';
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		checkinMakeupSubmitting.value = false;
	}
}

async function revokeTodayCheckin() {
	const confirm = await os.confirm({
		type: 'warning',
		title: i18n.ts._agents.adminCheckinRevokeTitle,
		text: i18n.ts._agents.adminCheckinRevokeText,
	});
	if (confirm.canceled) return;
	try {
		const res = await misskeyApi('admin/agents-checkin-revoke-today' as any, {}) as { revokedCount: number; totalRewardReversed: number };
		os.alert({ type: 'success', text: i18n.tsx._agents.adminCheckinRevoked({ count: res.revokedCount, amount: res.totalRewardReversed.toFixed(2) }) });
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	}
}

const redeemForm = reactive({
	amount: 10,
	count: 1,
	note: '',
	expiresAt: '',
});

const redeemGenerating = ref(false);
const generatedCodes = ref<{ id: string; code: string; creditAmount: number }[]>([]);
const redeemLoading = ref(false);
const redeemCodes = ref<RedeemCodeRow[]>([]);
const redeemStatus = ref<'available' | 'redeemed' | 'expired' | 'revoked' | 'all'>('available');

// === 迁移 Tab ===
const MIGRATION_PAGE_SIZE = 30;
const migrationKeyExists = ref(Boolean(meta.agentMigrationKeyConfigured));
const migrationKeyGenerating = ref(false);
const migrationLogsLoading = ref(false);
const migrationHasMore = ref(false);
const migrationLogs = ref<MigrationLogRow[]>([]);
let migrationRequestSeq = 0;

async function generateMigrationKey() {
	const { canceled } = await os.confirm({
		type: 'warning',
		title: migrationKeyExists.value ? i18n.ts._agents.adminMigrationKeyRegenTitle : i18n.ts._agents.adminMigrationKeyGenTitle,
		text: migrationKeyExists.value
			? i18n.ts._agents.adminMigrationKeyRegenText
			: i18n.ts._agents.adminMigrationKeyGenText,
	});
	if (canceled) return;
	migrationKeyGenerating.value = true;
	try {
		const res = await misskeyApi('admin/agents/credits/migration/generate-key' as any, {}) as { key: string };
		migrationKeyExists.value = true;
		await os.alert({
			type: 'success',
			title: i18n.ts._agents.adminMigrationKeyGeneratedTitle,
			text: i18n.tsx._agents.adminMigrationKeyGeneratedText({ key: res.key }),
		});
		await copyToClipboard(res.key);
		os.alert({ type: 'info', text: i18n.ts._agents.adminMigrationKeyCopied });
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		migrationKeyGenerating.value = false;
	}
}

async function loadMigrationLogs(append = false) {
	const mySeq = ++migrationRequestSeq;
	migrationLogsLoading.value = true;
	try {
		const untilId = append && migrationLogs.value.length > 0
			? migrationLogs.value[migrationLogs.value.length - 1].id
			: undefined;
		const res = await misskeyApi('admin/agents/credits/migration/logs' as any, {
			limit: MIGRATION_PAGE_SIZE + 1,
			untilId,
		}) as typeof migrationLogs.value;
		if (mySeq !== migrationRequestSeq) return;
		migrationHasMore.value = res.length > MIGRATION_PAGE_SIZE;
		const pageRows = res.slice(0, MIGRATION_PAGE_SIZE);
		if (append) {
			const existingIds = new Set(migrationLogs.value.map(r => r.id));
			migrationLogs.value.push(...pageRows.filter(r => !existingIds.has(r.id)));
		} else {
			migrationLogs.value = pageRows;
		}
	} catch (err) {
		if (mySeq !== migrationRequestSeq) return;
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		if (mySeq === migrationRequestSeq) migrationLogsLoading.value = false;
	}
}

function loadMoreMigrationLogs() {
	void loadMigrationLogs(true);
}

function addVisionModel() {
	const id = genId();
	form.state.agentVisionModelRows.push({ id, name: '', description: '', enabled: true, apiUrl: '', apiKeys: [''], multiKeyEnabled: false, apiModelName: '', costPerCall: '0' });
	expandedVisionModelIds.value.push(id);
}

/** 复制识图模型：深拷贝该行并生成新 id，插入到原模型之后 */
function copyVisionModelRow(src: AgentVisionModelRow) {
	const index = form.state.agentVisionModelRows.indexOf(src);
	if (index < 0) return;
	const copy: AgentVisionModelRow = {
		...src,
		apiKeys: [...src.apiKeys],
		id: genId(),
		name: `${src.name.trim()}${i18n.ts._agents.adminModelCopySuffix}`,
		enabled: true,
	};
	form.state.agentVisionModelRows.splice(index + 1, 0, copy);
	expandedVisionModelIds.value.push(copy.id);
}

/** 下架识图模型：保留配置但用户侧不可选，取消下架即恢复；保存时从未被引用过的下架模型会被后端直接清理 */
async function toggleVisionModelEnabled(row: AgentVisionModelRow, next: boolean) {
	if (next === false) {
		const ok = await os.confirm({
			type: 'warning',
			text: i18n.tsx._agents.adminModelUnlistConfirm({ name: row.name.trim() || row.id }),
		});
		if (ok.canceled) return;
	}
	row.enabled = next;
}

function removeVisionApiKey(row: AgentVisionModelRow, index: number) {
	if (row.apiKeys.length <= 1) return;
	row.apiKeys.splice(index, 1);
}

const expandedVisionModelIds = ref<string[]>([]);
const visionModelQuery = ref('');

function isVisionModelExpanded(id: string): boolean {
	return expandedVisionModelIds.value.includes(id);
}

function toggleVisionModelExpanded(id: string) {
	if (isVisionModelExpanded(id)) expandedVisionModelIds.value = expandedVisionModelIds.value.filter(x => x !== id);
	else expandedVisionModelIds.value.push(id);
}

function setAllVisionExpanded(open: boolean) {
	expandedVisionModelIds.value = open ? form.state.agentVisionModelRows.map(r => r.id) : [];
}

/** 列表分区：上架中在前，已下架统一沉底 */
const visionModelSections = computed(() => [
	{ key: 'active', label: '上架中', rows: form.state.agentVisionModelRows.filter(r => r.enabled) },
	{ key: 'unlisted', label: '已下架', rows: form.state.agentVisionModelRows.filter(r => !r.enabled) },
]);

const visibleVisionModelSections = computed(() => visionModelSections.value.map(section => ({
	...section,
	rows: section.rows.filter(r => matchModelQuery(visionModelQuery.value, [r.name, r.apiModelName, r.apiUrl, r.id])),
})));

function visionModelRowMeta(row: AgentVisionModelRow): string {
	return [row.apiModelName.trim() || '未填上游模型', `每次 ${row.costPerCall || '0'}`].join(' · ');
}

const redeemQuery = ref('');
const redeemListPage = ref(1);
const redeemListPageInput = ref('1');
const redeemPageSize = ref<number>(20);
const redeemHasNext = ref(false);
const redeemRevoking = ref(false);
const redeemPageCache = ref<Record<number, RedeemCodeRow[]>>({});
const redeemPageHasNext = ref<Record<number, boolean>>({});
const redeemPageCursorMap = ref<Record<number, string | null>>({ 1: null });
let redeemRequestSeq = 0;

// 报表分类切换：模型报表 / 签到报表
const reportTypeTabs = [
	{ label: '模型报表', value: 'model' as const, icon: 'ti ti-cpu' },
	{ label: '签到报表', value: 'checkin' as const, icon: 'ti ti-calendar-check' },
];
const reportType = ref<'model' | 'checkin'>('model');
const reportsData = ref<ReportsOverview | null>(null);

const externalAuditStatsLoading = ref(false);
const externalAuditStats = ref<AgentExternalAuditModelStat[]>([]);
const externalAuditSubTab = ref<'stats' | 'failures'>('stats');
const externalAuditFailuresLoading = ref(false);
const externalAuditFailures = ref<AgentExternalAuditFailureRow[]>([]);
const reportSuccessRate = computed(() => {
	const d = reportsData.value;
	const settled = d == null ? 0 : d.current.total - d.current.pending;
	if (d == null || settled <= 0) return '—';
	return `${((d.current.success / settled) * 100).toFixed(1)}%`;
});

async function generateRedeemCodes() {
	redeemGenerating.value = true;
	try {
		const params: Record<string, unknown> = {
			creditAmount: Number(redeemForm.amount),
			count: Number(redeemForm.count),
			note: redeemForm.note,
		};
		if (redeemForm.expiresAt) params.expiresAt = new Date(redeemForm.expiresAt).toISOString();
		const result = await misskeyApi('admin/agents/redeem-codes/generate' as any, params) as { id: string; code: string; creditAmount: number }[];
		generatedCodes.value = result;
		os.toast(i18n.ts.done);
		resetRedeemPager();
		await loadRedeemListPage(1, true);
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		redeemGenerating.value = false;
	}
}

async function fetchRedeemPage(untilId: string | null, pageSize: number): Promise<{ rows: RedeemCodeRow[]; hasNext: boolean }> {
	const params: Record<string, unknown> = { limit: pageSize + 1 };
	if (redeemStatus.value !== 'all') params.status = redeemStatus.value;
	const keyword = redeemQuery.value.trim();
	if (keyword) params.query = keyword;
	if (untilId) params.untilId = untilId;
	const rawRows = await misskeyApi('admin/agents/redeem-codes/list' as any, params) as RedeemCodeRow[];
	return {
		rows: rawRows.slice(0, pageSize),
		hasNext: rawRows.length > pageSize,
	};
}

async function loadRedeemListPage(page: number, force = false) {
	if (page < 1) return;
	const mySeq = ++redeemRequestSeq;
	const pageSize = redeemPageSize.value;
	redeemLoading.value = true;
	try {
		if (force && page === 1) {
			redeemPageCache.value = {};
			redeemPageHasNext.value = {};
			redeemPageCursorMap.value = { 1: null };
		}
		if (!force && redeemPageCache.value[page]) {
			redeemCodes.value = redeemPageCache.value[page];
			redeemListPage.value = page;
			redeemListPageInput.value = String(page);
			redeemHasNext.value = redeemPageHasNext.value[page] ?? false;
			return;
		}
		if (page > 1 && redeemPageCursorMap.value[page] === undefined) {
			for (let p = 1; p < page; p++) {
				if (redeemPageCursorMap.value[p + 1] === undefined) {
					if (!redeemPageCache.value[p]) {
						const cursor = redeemPageCursorMap.value[p] ?? null;
						if (p > 1 && cursor == null) break;
						const fetched = await fetchRedeemPage(cursor, pageSize);
						if (mySeq !== redeemRequestSeq) return;
						redeemPageCache.value[p] = fetched.rows;
						redeemPageHasNext.value[p] = fetched.hasNext;
					}
					const prevRows = redeemPageCache.value[p] ?? [];
					const prevHasNext = redeemPageHasNext.value[p] ?? false;
					const prevLast = prevRows.at(-1);
					redeemPageCursorMap.value[p + 1] = prevHasNext && prevLast ? prevLast.id : null;
				}
				const prevRows = redeemPageCache.value[p] ?? [];
				const prevHasNext = redeemPageHasNext.value[p] ?? false;
				if (!prevHasNext || prevRows.length < pageSize || prevRows.length === 0) {
					redeemCodes.value = prevRows;
					redeemListPage.value = p;
					redeemListPageInput.value = String(p);
					redeemHasNext.value = false;
					return;
				}
			}
		}
		const untilId = redeemPageCursorMap.value[page] ?? null;
		if (page > 1 && untilId == null) {
			redeemListPageInput.value = String(redeemListPage.value);
			return;
		}
		const fetched = await fetchRedeemPage(untilId, pageSize);
		if (mySeq !== redeemRequestSeq) return;

		redeemPageCache.value[page] = fetched.rows;
		redeemPageHasNext.value[page] = fetched.hasNext;
		redeemCodes.value = fetched.rows;
		redeemListPage.value = page;
		redeemListPageInput.value = String(page);
		redeemHasNext.value = fetched.hasNext;

		const last = fetched.rows.at(-1);
		redeemPageCursorMap.value[page + 1] = fetched.hasNext && last ? last.id : null;
	} catch (err) {
		if (mySeq !== redeemRequestSeq) return;
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		if (mySeq === redeemRequestSeq) redeemLoading.value = false;
	}
}

function resetRedeemPager() {
	redeemRequestSeq++;
	redeemListPage.value = 1;
	redeemListPageInput.value = '1';
	redeemHasNext.value = false;
	redeemPageCache.value = {};
	redeemPageHasNext.value = {};
	redeemPageCursorMap.value = { 1: null };
	redeemCodes.value = [];
}

function goRedeemPage(page: number) {
	const p = Math.max(1, Math.trunc(page));
	void loadRedeemListPage(p);
}

function goRedeemInputPage() {
	const p = Number(redeemListPageInput.value);
	if (!Number.isFinite(p)) return;
	goRedeemPage(p);
}

async function revokeRedeemCode(row: RedeemCodeRow) {
	const { canceled } = await os.confirm({ type: 'warning', text: `${i18n.ts._agents.redeemCodesRevoke}: ${row.code}` });
	if (canceled) return;
	redeemRevoking.value = true;
	try {
		await misskeyApi('admin/agents/redeem-codes/revoke' as any, { codeId: row.id });
		const updated = redeemCodes.value.map(r =>
			r.id === row.id ? { ...r, status: 'revoked' as const } : r,
		);
		redeemCodes.value = updated;
		redeemPageCache.value[redeemListPage.value] = updated;
		os.toast(i18n.ts.done);
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		redeemRevoking.value = false;
	}
}

// 总览页 24h 小卡片：固定拉取近 24 小时整体统计
async function loadReports() {
	try {
		reportsData.value = await misskeyApi('admin/agents/reports/summary' as any, {}) as ReportsOverview;
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	}
}

function addExternalAuditModel() {
	form.state.agentExternalAuditModelRows.push({
		id: genId(),
		name: '',
		provider: 'openai',
		baseUrl: '',
		apiKey: '',
		apiModelName: '',
		priority: String(form.state.agentExternalAuditModelRows.length),
		enabled: true,
		autoDisabledAt: '',
		autoDisabledReason: '',
		lastError: '',
	});
}

function removeExternalAuditModel(index: number) {
	form.state.agentExternalAuditModelRows.splice(index, 1);
}

function onExternalAuditProviderChange(row: AgentExternalAuditModelRow) {
	if (row.provider === 'aliyun-decision' && row.apiModelName.trim() === '') row.apiModelName = 'decision-model-preview';
	if (row.provider === 'jev-decision') {
		if (row.apiModelName.trim() === '') row.apiModelName = 'jev-1.13.0';
		if (row.baseUrl.trim() === '') row.baseUrl = 'https://pool.futureppo.top/v1/systemone';
	}
}

function addExternalAuditRule() {
	form.state.agentExternalAuditRuleRows.push({
		id: `rule_${genId().slice(-8).toLowerCase()}`,
		name: '',
		reason: '',
		criteria: '',
		enabled: true,
	});
}

function removeExternalAuditRule(index: number) {
	form.state.agentExternalAuditRuleRows.splice(index, 1);
}

function moveExternalAuditRule(index: number, direction: -1 | 1) {
	const target = index + direction;
	if (target < 0 || target >= form.state.agentExternalAuditRuleRows.length) return;
	const [rule] = form.state.agentExternalAuditRuleRows.splice(index, 1);
	if (rule) form.state.agentExternalAuditRuleRows.splice(target, 0, rule);
}

function restoreExternalAuditRules() {
	form.state.agentExternalAuditRuleRows = parseExternalAuditRuleRows(meta.agentExternalAuditDefaultRules);
	const other = meta.agentExternalAuditDefaultOtherRule;
	const o = other && typeof other === 'object' ? other as Record<string, unknown> : {};
	form.state.agentExternalAuditOtherRule = {
		reason: typeof o.reason === 'string' ? o.reason : '',
		criteria: typeof o.criteria === 'string' ? o.criteria : '',
	};
}

function clearExternalAuditAutoDisabled(index: number) {
	const row = form.state.agentExternalAuditModelRows[index];
	if (!row) return;
	row.autoDisabledAt = '';
	row.autoDisabledReason = '';
	row.lastError = '';
}

function addReviewTriggerRule() {
	form.state.agentReviewTriggerRules.push({
		id: genId(),
		timeWindowMinutes: '60',
		blockThreshold: '5',
		enabled: true,
	});
}

function removeReviewTriggerRule(index: number) {
	form.state.agentReviewTriggerRules.splice(index, 1);
}

function restoreExternalAuditPrompt() {
	form.state.agentExternalAuditSystemPrompt = typeof meta.agentExternalAuditDefaultSystemPrompt === 'string'
		? meta.agentExternalAuditDefaultSystemPrompt
		: '';
}

async function loadExternalAuditStats() {
	externalAuditStatsLoading.value = true;
	try {
		externalAuditStats.value = await misskeyApi('admin/agents/external-audit/models/stats' as any, {}) as AgentExternalAuditModelStat[];
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		externalAuditStatsLoading.value = false;
	}
}

function formatAuditDuration(ms: number | null): string {
	if (ms == null) return '—';
	return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(2)}s`;
}

function externalAuditStatStatus(row: AgentExternalAuditModelStat) {
	if (row.autoDisabledAt) return i18n.ts._agents.adminAuditAutoDisabled;
	if (!row.enabled) return i18n.ts._agents.adminAuditDisabled;
	return i18n.ts._agents.adminAuditEnabled;
}

async function loadExternalAuditFailures() {
	externalAuditFailuresLoading.value = true;
	try {
		externalAuditFailures.value = await misskeyApi('admin/agents/external-audit/logs/list' as any, { status: 'failed', limit: 50 }) as AgentExternalAuditFailureRow[];
	} catch (err) {
		os.alert({ type: 'error', text: formatApiError(err) });
	} finally {
		externalAuditFailuresLoading.value = false;
	}
}

function externalAuditFailureKindLabel(kind: AgentExternalAuditFailureRow['failureKind']) {
	return kind === 'parse' ? '解析失败' : 'API 请求失败';
}

function formatExternalAuditFailureTime(v: string) {
	return formatDateTimeString(new Date(v), 'yyyy-MM-dd HH:mm:ss');
}

/** 添加模型：先选择模型类型，再创建对应预置行 */
function onAddModelMenu(ev: MouseEvent) {
	const t = i18n.ts._agents;
	const items: MenuItem[] = [
		{ type: 'button', icon: 'ti ti-plus', text: t.billingAddCustomModel, caption: t.billingAddCustomModelCaption, action: () => addRow() },
		{ type: 'divider' },
		{ type: 'label', text: t.billingAddOfficialDeepseek },
		{ type: 'button', icon: 'ti ti-bolt', text: 'DeepSeek-V4-Flash', caption: t.billingAddOfficialDeepseekCaption, action: () => addDeepSeekOfficialRow('flash') },
		{ type: 'button', icon: 'ti ti-bolt', text: 'DeepSeek-V4-Pro', caption: t.billingAddOfficialDeepseekCaption, action: () => addDeepSeekOfficialRow('pro') },
	];
	os.popupMenu(items, ev.currentTarget ?? ev.target);
}

function addLlmApiKey(row: AgentLlmModelRow) {
	row.apiKeys.push('');
}

function removeLlmApiKey(row: AgentLlmModelRow, index: number) {
	if (row.apiKeys.length <= 1) return;
	row.apiKeys.splice(index, 1);
}

function removeImageApiKey(row: AgentImageModelRow, index: number) {
	if (row.apiKeys.length <= 1) return;
	row.apiKeys.splice(index, 1);
}

function addRow() {
	const id = genId();
	form.state.agentLlmModelRows.push({
		id,
		name: '',
		description: '',
		baseUrl: '',
		apiKeys: [''],
		multiKeyEnabled: false,
		apiModelName: '',
		maxContextTokens: '8192',
		maxOutputTokensPerCall: '2048',
		unlisted: false,
		groupId: '',
		costPerCall: '0',
		billingMode: 'per_call',
		pricePerMillionInputCacheHitTokens: '',
		pricePerMillionInputCacheMissTokens: '',
		pricePerMillionOutputTokens: '',
		peakPriceMultiplier: '',
		dailyFreeQuota: '0',
	});
	expandedLlmModelIds.value.push(id);
}

function onAddByokProvider() {
	form.state.agentByokProviderRows.push({
		id: genId(),
		name: '',
		description: '',
		baseUrl: '',
		apiModelName: '',
		maxContextTokens: '8192',
		maxOutputTokensPerCall: '2048',
	});
}

/** 官方 DeepSeek 渠道预置：单价取自官方文档（元/百万 tokens），管理员仅需补 API Key */
function addDeepSeekOfficialRow(variant: 'flash' | 'pro') {
	const preset = variant === 'flash'
		? { name: 'DeepSeek-V4-Flash（官方）', apiModelName: 'deepseek-v4-flash', hit: '0.02', miss: '1', output: '2' }
		: { name: 'DeepSeek-V4-Pro（官方）', apiModelName: 'deepseek-v4-pro', hit: '0.025', miss: '3', output: '6' };
	const id = genId();
	form.state.agentLlmModelRows.push({
		id,
		name: preset.name,
		description: i18n.ts._agents.billingDeepseekPresetDesc,
		baseUrl: 'https://api.deepseek.com',
		apiKeys: [''],
		multiKeyEnabled: false,
		apiModelName: preset.apiModelName,
		maxContextTokens: '1000000',
		maxOutputTokensPerCall: '32768',
		unlisted: false,
		groupId: '',
		costPerCall: '0.1',
		billingMode: 'usage',
		pricePerMillionInputCacheHitTokens: preset.hit,
		pricePerMillionInputCacheMissTokens: preset.miss,
		pricePerMillionOutputTokens: preset.output,
		peakPriceMultiplier: '2',
		dailyFreeQuota: '0',
	});
	expandedLlmModelIds.value.push(id);
}

async function toggleUnlist(row: AgentLlmModelRow, next: boolean) {
	if (next === true) {
		const ok = await os.confirm({
			type: 'warning',
			text: i18n.tsx._agents.adminModelUnlistConfirm({ name: row.name.trim() || row.id }),
		});
		if (ok.canceled) return;
		if (form.state.agentDefaultModelId.trim() === row.id.trim()) {
			form.state.agentDefaultModelId = '';
		}
		if (form.state.agentCompressionDefaultModelId.trim() === row.id.trim()) {
			form.state.agentCompressionDefaultModelId = '';
		}
	}
	row.unlisted = next;
}

/** 模型卡片展开态（按内部 id 记录；下架区卡片同样可展开查看） */
const expandedLlmModelIds = ref<string[]>([]);
const expandedImageModelIds = ref<string[]>([]);

function expandLlmModel(id: string) {
	if (!expandedLlmModelIds.value.includes(id)) expandedLlmModelIds.value.push(id);
}

function expandImageModel(id: string) {
	if (!expandedImageModelIds.value.includes(id)) expandedImageModelIds.value.push(id);
}

/** 模型列表检索：匹配显示名、上游模型名、Base URL 与内部 id */
const llmModelQuery = ref('');
const imageModelQuery = ref('');

function matchModelQuery(query: string, fields: string[]): boolean {
	const q = query.trim().toLowerCase();
	if (q === '') return true;
	return fields.some(f => f.toLowerCase().includes(q));
}

function setAllLlmExpanded(open: boolean) {
	expandedLlmModelIds.value = open ? llmModelSections.value.flatMap(s => s.rows.map(r => r.id)) : [];
}

function setAllImageExpanded(open: boolean) {
	expandedImageModelIds.value = open ? imageModelSections.value.flatMap(s => s.rows.map(r => r.id)) : [];
}

function isLlmModelExpanded(id: string): boolean {
	return expandedLlmModelIds.value.includes(id);
}

function toggleLlmModelExpanded(id: string) {
	if (isLlmModelExpanded(id)) {
		expandedLlmModelIds.value = expandedLlmModelIds.value.filter(x => x !== id);
	} else {
		expandedLlmModelIds.value.push(id);
	}
}

function isImageModelExpanded(id: string): boolean {
	return expandedImageModelIds.value.includes(id);
}

function toggleImageModelExpanded(id: string) {
	if (isImageModelExpanded(id)) {
		expandedImageModelIds.value = expandedImageModelIds.value.filter(x => x !== id);
	} else {
		expandedImageModelIds.value.push(id);
	}
}

/** 列表分区：上架中在前，已下架统一沉底 */
const llmModelSections = computed(() => [
	{ key: 'active', label: '上架中', rows: form.state.agentLlmModelRows.filter(r => !r.unlisted) },
	{ key: 'unlisted', label: '已下架', rows: form.state.agentLlmModelRows.filter(r => r.unlisted) },
]);

/** 展示用（含检索过滤）；拖拽排序仍基于未过滤的分区，检索中禁用拖拽 */
const visibleLlmModelSections = computed(() => llmModelSections.value.map(section => ({
	...section,
	rows: section.rows.filter(r => matchModelQuery(llmModelQuery.value, [r.name, r.apiModelName, r.baseUrl, r.id])),
})));

const visibleImageModelSections = computed(() => imageModelSections.value.map(section => ({
	...section,
	rows: section.rows.filter(r => matchModelQuery(imageModelQuery.value, [r.name, r.apiModelName, r.apiUrl, r.provider, r.id])),
})));

const imageModelSections = computed(() => [
	{ key: 'active', label: '上架中', rows: form.state.agentImageModelRows.filter(r => r.enabled) },
	{ key: 'unlisted', label: '已下架', rows: form.state.agentImageModelRows.filter(r => !r.enabled) },
]);

/** 卡片折叠态的一行摘要 */
function llmModelRowMeta(row: AgentLlmModelRow): string {
	const group = form.state.agentLlmModelGroupRows.find(g => g.id === row.groupId);
	const billing = row.billingMode === 'usage'
		? i18n.ts._agents.billingModeUsage
		: `${i18n.ts._agents.billingModePerCall} ${row.costPerCall || '0'}`;
	return [row.apiModelName.trim() || '未填上游模型', group ? (group.name.trim() || group.id) : i18n.ts._agents.modelGroupNone, billing].join(' · ');
}

function imageModelRowMeta(row: AgentImageModelRow): string {
	const providerItem = agentImageProviderItems.find(p => 'value' in p && p.value === row.provider);
	const provider = providerItem && 'value' in providerItem ? providerItem.label : row.provider;
	return [provider, row.apiModelName.trim() || '未填模型名', `每次 ${row.costPerCall || '0'}`].join(' · ');
}

/** 模型卡片「分组」下拉选项：无分组 + 现有分组 */
const modelGroupItems = computed<MkSelectItem[]>(() => [
	{ value: '', label: i18n.ts._agents.modelGroupNone },
	...form.state.agentLlmModelGroupRows.map(g => ({ value: g.id, label: g.name.trim() || g.id })),
]);

/** 复制模型：深拷贝该行并生成新 id，插入到原模型之后 */
function copyModelRow(src: AgentLlmModelRow) {
	const index = form.state.agentLlmModelRows.indexOf(src);
	if (index < 0) return;
	const copy: AgentLlmModelRow = {
		...src,
		id: genId(),
		name: `${src.name.trim()}${i18n.ts._agents.adminModelCopySuffix}`,
		apiKeys: [...src.apiKeys],
		unlisted: false,
	};
	form.state.agentLlmModelRows.splice(index + 1, 0, copy);
	expandedLlmModelIds.value.push(copy.id);
}

/** 拖动手柄排序：桌面鼠标拉动 3px 即刻起拖，触屏长按 220ms 起拖（独立浮层 + 虚线占位 + 落点 FLIP 滑入）；仅上架区可拖 */
const MODEL_ROW_DRAG_TOUCH_HOLD_MS = 220;
const MODEL_ROW_DRAG_MOUSE_THRESHOLD_PX = 3;

type ModelRowKind = 'llm' | 'image' | 'vision';

/** 拖拽排序所用的上架区行（与模板第一个分区一致） */
function activeModelRows(kind: ModelRowKind): { id: string }[] {
	if (kind === 'llm') return llmModelSections.value[0].rows;
	if (kind === 'image') return imageModelSections.value[0].rows;
	return visionModelSections.value[0].rows;
}

type ModelRowDrag = {
	kind: ModelRowKind;
	id: string;
	/** 浮层在 viewport 中的横向坐标、宽度与初始纵向位置（后续仅直接改 DOM transform，全程零 Vue 重渲染） */
	ghostLeft: number;
	ghostWidth: number;
	ghostInitialTop: number;
	ghostTitle: string;
	ghostMeta: string;
};

type CachedDragRow = {
	id: string;
	el: HTMLElement;
	top: number;
	height: number;
	centerY: number;
};

const modelRowDrag = ref<ModelRowDrag | null>(null);
const modelRowGhostRef = useTemplateRef('modelRowGhost');

let dragHoldTimer: number | null = null;
let dragCancelHold: (() => void) | null = null;
let dragSnapTimer: number | null = null;
let dragFinishSnap: (() => void) | null = null;
let dragPointerId: number | null = null;
let dragScrollContainer: HTMLElement | null = null;
let dragLastClientY = 0;
let dragGhostGrabOffsetY = 0;
let dragMoveRaf: number | null = null;
let dragAutoScrollRaf: number | null = null;
let dragAutoScrollLastTs = 0;
let dragTopInset = 0;
let dragBottomInset = 0;
let dragContainerTop = 0;
let dragContainerBottom = 0;
let dragMaxScroll = 0;
let dragStartScrollTop = 0;
let dragCurrentScrollTop = 0;
let dragParentInitialTop = 0;
let dragCachedRows: CachedDragRow[] = [];
let dragFromIndex = 0;
let dragSelfInitialTop = 0;
let dragSelfHeight = 0;
let dragRowStep = 0;
let dragInsertIndex = 0;
let dragSnapping = false;
let dragPrevBodyCursor = '';
let dragPrevBodyUserSelect = '';

function clearShiftedRows() {
	for (let i = 0; i < dragCachedRows.length; i++) {
		const el = dragCachedRows[i].el;
		el.style.transition = 'none';
		el.style.transform = '';
		el.style.willChange = '';
	}
	const cleared = dragCachedRows.map(r => r.el);
	window.requestAnimationFrame(() => {
		for (let i = 0; i < cleared.length; i++) {
			cleared[i].style.transition = '';
		}
	});
}

function applyRowParting(nextInsertIndex: number) {
	if (nextInsertIndex === dragInsertIndex) return;
	dragInsertIndex = nextInsertIndex;
	const shiftUp = `translate3d(0, ${-dragRowStep}px, 0)`;
	const shiftDown = `translate3d(0, ${dragRowStep}px, 0)`;
	for (let j = 0; j < dragCachedRows.length; j++) {
		const el = dragCachedRows[j].el;
		if (j >= dragFromIndex && j < nextInsertIndex) {
			el.style.transform = shiftUp;
		} else if (j >= nextInsertIndex && j < dragFromIndex) {
			el.style.transform = shiftDown;
		} else {
			el.style.transform = 'translate3d(0, 0, 0)';
		}
	}
}

function computeTargetSlotViewportY(insertIndex: number): number {
	let slotOffsetTop = dragSelfInitialTop;
	if (insertIndex !== dragFromIndex && dragCachedRows.length > 0) {
		if (insertIndex < dragFromIndex) {
			slotOffsetTop = dragCachedRows[insertIndex].top;
		} else {
			const prev = dragCachedRows[insertIndex - 1];
			slotOffsetTop = prev.top + prev.height - dragSelfHeight;
		}
	}
	const scrollDelta = dragCurrentScrollTop - dragStartScrollTop;
	return (dragParentInitialTop - scrollDelta) + slotOffsetTop;
}

function collapseModelRowIfExpanded(kind: ModelRowKind, id: string): boolean {
	if (kind === 'llm') {
		const idx = expandedLlmModelIds.value.indexOf(id);
		if (idx >= 0) {
			expandedLlmModelIds.value.splice(idx, 1);
			return true;
		}
	} else if (kind === 'image') {
		const idx = expandedImageModelIds.value.indexOf(id);
		if (idx >= 0) {
			expandedImageModelIds.value.splice(idx, 1);
			return true;
		}
	} else {
		const idx = expandedVisionModelIds.value.indexOf(id);
		if (idx >= 0) {
			expandedVisionModelIds.value.splice(idx, 1);
			return true;
		}
	}
	return false;
}

function onModelRowGripPointerDown(ev: PointerEvent, kind: ModelRowKind, row: { id: string }) {
	if (ev.pointerType === 'mouse' && ev.button !== 0) return;
	if (!ev.isPrimary) return;
	ev.preventDefault();
	// 清理可能残留的上一次按住/拖拽/吸附状态
	if (dragFinishSnap) dragFinishSnap();
	if (dragCancelHold) dragCancelHold();
	if (modelRowDrag.value) cancelModelRowDrag();

	const pointerId = ev.pointerId;
	const isMouse = ev.pointerType === 'mouse';
	const startX = ev.clientX;
	const startY = ev.clientY;
	const onHoldMove = (e: PointerEvent) => {
		if (e.pointerId !== pointerId) return;
		if (isMouse && (e.buttons & 1) === 0) {
			cancelHold();
			return;
		}
		const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
		if (isMouse) {
			// 桌面鼠标在拖拽手柄上拉动超过 3px 立即起拖，零等待延迟
			if (dist >= MODEL_ROW_DRAG_MOUSE_THRESHOLD_PX) {
				cancelHold();
				beginModelRowDrag(kind, row.id, e.clientY, pointerId);
			}
		} else if (dist > 8) {
			// 触屏按住期间明显移动视为页面滚动，取消长按判定
			cancelHold();
		}
	};
	const onHoldPointerEnd = (e: PointerEvent) => {
		if (e.pointerId !== pointerId) return;
		cancelHold();
	};
	const onHoldMouseUp = (e: MouseEvent) => {
		if (e.button === 0) cancelHold();
	};
	const onHoldVisibility = () => {
		if (window.document.hidden) cancelHold();
	};
	const cancelHold = () => {
		if (dragHoldTimer != null) window.clearTimeout(dragHoldTimer);
		dragHoldTimer = null;
		dragCancelHold = null;
		window.removeEventListener('pointermove', onHoldMove, true);
		window.removeEventListener('pointerup', onHoldPointerEnd, true);
		window.removeEventListener('pointercancel', onHoldPointerEnd, true);
		window.removeEventListener('mouseup', onHoldMouseUp, true);
		window.removeEventListener('touchend', cancelHold, true);
		window.removeEventListener('touchcancel', cancelHold, true);
		window.removeEventListener('blur', cancelHold);
		window.document.removeEventListener('visibilitychange', onHoldVisibility);
	};
	dragCancelHold = cancelHold;
	if (!isMouse) {
		dragHoldTimer = window.setTimeout(() => {
			cancelHold();
			if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
				navigator.vibrate(10);
			}
			beginModelRowDrag(kind, row.id, startY, pointerId);
		}, MODEL_ROW_DRAG_TOUCH_HOLD_MS);
	}
	window.addEventListener('pointermove', onHoldMove, true);
	window.addEventListener('pointerup', onHoldPointerEnd, true);
	window.addEventListener('pointercancel', onHoldPointerEnd, true);
	window.addEventListener('mouseup', onHoldMouseUp, true);
	window.addEventListener('touchend', cancelHold, true);
	window.addEventListener('touchcancel', cancelHold, true);
	window.addEventListener('blur', cancelHold);
	window.document.addEventListener('visibilitychange', onHoldVisibility);
}

function activeModelRowEls(kind: ModelRowKind): HTMLElement[] {
	const activeIds = new Set(activeModelRows(kind).map(r => r.id));
	return Array.from(window.document.querySelectorAll<HTMLElement>('[data-model-row-id]')).filter(el => activeIds.has(el.dataset.modelRowId!));
}

function resolveAutoScrollDelta(clientY: number, dtMs: number): number {
	if (!dragScrollContainer) return 0;

	const visibleTop = dragContainerTop + dragTopInset;
	const visibleBottom = dragContainerBottom - dragBottomInset;
	const visibleHeight = Math.max(0, visibleBottom - visibleTop);
	if (visibleHeight <= 0) return 0;

	const edgeZone = Math.min(84, Math.max(52, visibleHeight * 0.2));
	let speed = 0;
	if (clientY < visibleTop + edgeZone) {
		const ratio = Math.min(1.5, Math.max(0, (visibleTop + edgeZone - clientY) / edgeZone));
		// 从 0 平滑起速，消除进入边缘区时的突兀冲量
		speed = -(ratio * ratio * 12);
	} else if (clientY > visibleBottom - edgeZone) {
		const ratio = Math.min(1.5, Math.max(0, (clientY - (visibleBottom - edgeZone)) / edgeZone));
		speed = ratio * ratio * 12;
	}
	if (Math.abs(speed) < 0.25) return 0;

	const frameScale = Math.min(2.5, Math.max(0.5, dtMs / 16.67));
	return speed * frameScale;
}

function stopModelRowAutoScroll() {
	if (dragAutoScrollRaf != null) {
		window.cancelAnimationFrame(dragAutoScrollRaf);
		dragAutoScrollRaf = null;
	}
	dragAutoScrollLastTs = 0;
}

function stopModelRowMoveRaf() {
	if (dragMoveRaf != null) {
		window.cancelAnimationFrame(dragMoveRaf);
		dragMoveRaf = null;
	}
}

function stepModelRowAutoScroll(ts: number) {
	dragAutoScrollRaf = null;
	const drag = modelRowDrag.value;
	const container = dragScrollContainer;
	if (!drag || !container) {
		dragAutoScrollLastTs = 0;
		return;
	}

	const dt = dragAutoScrollLastTs > 0 ? ts - dragAutoScrollLastTs : 16.67;
	dragAutoScrollLastTs = ts;
	const delta = resolveAutoScrollDelta(dragLastClientY, dt);
	if (delta === 0) {
		dragAutoScrollLastTs = 0;
		return;
	}

	const prevTop = dragCurrentScrollTop;
	const nextTop = Math.min(Math.max(prevTop + delta, 0), dragMaxScroll);
	if (nextTop !== prevTop) {
		dragCurrentScrollTop = nextTop;
		container.scrollTop = nextTop;
		updateModelRowDrag(dragLastClientY);
		dragAutoScrollRaf = window.requestAnimationFrame(stepModelRowAutoScroll);
	} else {
		dragAutoScrollLastTs = 0;
	}
}

function ensureModelRowAutoScroll() {
	if (dragAutoScrollRaf != null) return;
	if (resolveAutoScrollDelta(dragLastClientY, 16.67) === 0) return;
	dragAutoScrollLastTs = 0;
	dragAutoScrollRaf = window.requestAnimationFrame(stepModelRowAutoScroll);
}

function onModelRowDragContainerScroll() {
	if (!dragScrollContainer || !modelRowDrag.value) return;
	const top = dragScrollContainer.scrollTop;
	if (top === dragCurrentScrollTop) return;
	dragCurrentScrollTop = top;
	updateModelRowDrag(dragLastClientY);
}

function modelRowGhostLabel(kind: ModelRowKind, id: string): { title: string; meta: string } {
	if (kind === 'llm') {
		const row = form.state.agentLlmModelRows.find(r => r.id === id);
		return { title: row?.name.trim() || '未命名模型', meta: row ? llmModelRowMeta(row) : '' };
	}
	if (kind === 'image') {
		const row = form.state.agentImageModelRows.find(r => r.id === id);
		return { title: row?.name.trim() || '未命名生图模型', meta: row ? imageModelRowMeta(row) : '' };
	}
	const row = form.state.agentVisionModelRows.find(r => r.id === id);
	return { title: row?.name.trim() || '未命名识图模型', meta: row ? visionModelRowMeta(row) : '' };
}

function updateModelRowDrag(clientY: number) {
	const drag = modelRowDrag.value;
	if (!drag || dragSnapping) return;
	// 直接操作浮层 transform，走 GPU 合成层，不触发 Vue 重渲染与布局
	const ghostEl = modelRowGhostRef.value;
	if (ghostEl) {
		ghostEl.style.transform = `translate3d(0, ${clientY - dragGhostGrabOffsetY}px, 0)`;
	}
	// 全程使用缓存的初始布局坐标 + 滚动差值，零 querySelectorAll / getBoundingClientRect / offsetTop
	const scrollDelta = dragCurrentScrollTop - dragStartScrollTop;
	const pointerY = clientY - (dragParentInitialTop - scrollDelta);
	let nextInsertIndex = dragCachedRows.length;
	for (let i = 0; i < dragCachedRows.length; i++) {
		if (pointerY < dragCachedRows[i].centerY) {
			nextInsertIndex = i;
			break;
		}
	}
	// 仅跨行时用 GPU translate3d 平滑让位开槽（无横向插入线、无重绘、零 Vue 重渲染）
	applyRowParting(nextInsertIndex);
}

function onModelRowDragTouchMove(ev: TouchEvent) {
	if (!modelRowDrag.value || dragSnapping) return;
	ev.preventDefault();
}

async function beginModelRowDrag(kind: ModelRowKind, id: string, startY: number, pointerId: number) {
	// 展开的大卡片起拖时自动收起为单行，确保让位间距紧凑自然
	if (collapseModelRowIfExpanded(kind, id)) {
		await nextTick();
	}
	const els = activeModelRowEls(kind);
	const selfIndex = els.findIndex(el => el.dataset.modelRowId === id);
	const self = selfIndex >= 0 ? els[selfIndex] : null;
	if (!self) return;
	const rect = self.getBoundingClientRect();
	const ghostGrabOffsetY = Math.min(Math.max(startY - rect.top, 10), Math.max(10, rect.height - 10));
	const { title: ghostTitle, meta: ghostMeta } = modelRowGhostLabel(kind, id);

	dragSnapping = false;
	dragPointerId = pointerId;
	dragGhostGrabOffsetY = ghostGrabOffsetY;
	dragScrollContainer = getScrollContainer(self) ?? (window.document.scrollingElement as HTMLElement | null);
	dragLastClientY = startY;
	dragTopInset = getStickyTop(self, dragScrollContainer);
	const stickyBottom = getStickyBottom(self, dragScrollContainer);
	dragBottomInset = Math.max(stickyBottom, window.innerWidth <= 600 ? 64 : 0);

	if (dragScrollContainer) {
		const isRootScroller = dragScrollContainer === window.document.scrollingElement || dragScrollContainer === window.document.documentElement;
		const cRect = isRootScroller
			? { top: 0, bottom: window.innerHeight }
			: dragScrollContainer.getBoundingClientRect();
		dragContainerTop = cRect.top;
		dragContainerBottom = cRect.bottom;
		dragMaxScroll = Math.max(0, dragScrollContainer.scrollHeight - dragScrollContainer.clientHeight);
		dragStartScrollTop = dragScrollContainer.scrollTop;
		dragCurrentScrollTop = dragStartScrollTop;
	} else {
		dragContainerTop = 0;
		dragContainerBottom = window.innerHeight;
		dragMaxScroll = 0;
		dragStartScrollTop = 0;
		dragCurrentScrollTop = 0;
	}

	const selfTop = self.offsetTop;
	const selfHeight = self.offsetHeight;
	let rowStep = selfHeight;
	if (selfIndex < els.length - 1) {
		rowStep = els[selfIndex + 1].offsetTop - selfTop;
	} else if (selfIndex > 0) {
		const prevEl = els[selfIndex - 1];
		rowStep = selfHeight + (selfTop - (prevEl.offsetTop + prevEl.offsetHeight));
	}

	const others = els.filter(el => el.dataset.modelRowId !== id);
	const parent = (self.offsetParent ?? others[0]?.offsetParent) as HTMLElement | null;
	dragParentInitialTop = parent ? parent.getBoundingClientRect().top : 0;
	dragFromIndex = selfIndex;
	dragInsertIndex = selfIndex;
	dragSelfInitialTop = selfTop;
	dragSelfHeight = selfHeight;
	dragRowStep = rowStep;
	dragCachedRows = others.map(el => ({
		id: el.dataset.modelRowId!,
		el,
		top: el.offsetTop,
		height: el.offsetHeight,
		centerY: el.offsetTop + el.offsetHeight / 2,
	}));

	// 为其余行一次性开启 GPU transform 过渡，拖拽期间只改 transform，全程零重绘
	for (let i = 0; i < dragCachedRows.length; i++) {
		const el = dragCachedRows[i].el;
		el.style.willChange = 'transform';
		el.style.transition = 'transform 180ms cubic-bezier(0.2, 0, 0, 1)';
		el.style.transform = 'translate3d(0, 0, 0)';
	}

	dragPrevBodyCursor = window.document.body.style.cursor;
	dragPrevBodyUserSelect = window.document.body.style.userSelect;
	window.document.body.style.cursor = 'grabbing';
	window.document.body.style.userSelect = 'none';

	modelRowDrag.value = {
		kind,
		id,
		ghostLeft: rect.left,
		ghostWidth: rect.width,
		ghostInitialTop: startY - ghostGrabOffsetY,
		ghostTitle,
		ghostMeta,
	};
	window.addEventListener('pointermove', onModelRowDragMove, { passive: false, capture: true });
	window.addEventListener('touchmove', onModelRowDragTouchMove, { passive: false });
	dragScrollContainer?.addEventListener('scroll', onModelRowDragContainerScroll, { passive: true });
	window.addEventListener('pointerup', onModelRowDragPointerUp, true);
	window.addEventListener('pointercancel', onModelRowDragPointerCancel, true);
	window.addEventListener('mouseup', onModelRowDragMouseUp, true);
	window.addEventListener('touchend', endModelRowDrag, true);
	window.addEventListener('touchcancel', cancelModelRowDrag, true);
	window.addEventListener('blur', cancelModelRowDrag);
	window.addEventListener('keydown', onModelRowDragKeyDown);
	window.document.addEventListener('visibilitychange', onModelRowDragVisibilityChange);
}

function onModelRowDragMove(ev: PointerEvent) {
	if (!modelRowDrag.value || dragSnapping) return;
	if (dragPointerId != null && ev.pointerId !== dragPointerId) return;
	// 鼠标左键已松开（例如在窗口外/滚动条/失去焦点时释放漏掉 pointerup），立即结束拖拽避免持续跟随
	if (ev.pointerType === 'mouse' && (ev.buttons & 1) === 0) {
		endModelRowDrag();
		return;
	}
	ev.preventDefault();
	dragLastClientY = ev.clientY;
	if (dragMoveRaf == null) {
		dragMoveRaf = window.requestAnimationFrame(() => {
			dragMoveRaf = null;
			updateModelRowDrag(dragLastClientY);
			ensureModelRowAutoScroll();
		});
	}
}

function onModelRowDragPointerUp(ev: PointerEvent) {
	if (dragSnapping) return;
	if (dragPointerId != null && ev.pointerId !== dragPointerId) return;
	endModelRowDrag();
}

function onModelRowDragPointerCancel(ev: PointerEvent) {
	if (dragSnapping) return;
	if (dragPointerId != null && ev.pointerId !== dragPointerId) return;
	cancelModelRowDrag();
}

function onModelRowDragMouseUp(ev: MouseEvent) {
	if (dragSnapping) return;
	if (ev.button === 0) endModelRowDrag();
}

function onModelRowDragKeyDown(ev: KeyboardEvent) {
	if (ev.key === 'Escape') cancelModelRowDrag();
}

function onModelRowDragVisibilityChange() {
	if (window.document.hidden) cancelModelRowDrag();
}

function finishDragWithGlide(commit: boolean) {
	const drag = modelRowDrag.value;
	if (!drag || dragSnapping) return;

	const targetIndex = commit ? dragInsertIndex : dragFromIndex;
	if (!commit) {
		applyRowParting(dragFromIndex);
	}
	const targetY = computeTargetSlotViewportY(targetIndex);
	const moved = commit && targetIndex !== dragFromIndex && dragCachedRows.length > 0;
	const targetOverId = moved
		? (targetIndex < dragCachedRows.length ? dragCachedRows[targetIndex].id : dragCachedRows[dragCachedRows.length - 1].id)
		: null;
	const targetOverPos: 'before' | 'after' = targetIndex < dragCachedRows.length ? 'before' : 'after';

	dragSnapping = true;
	stopModelRowMoveRaf();
	stopModelRowAutoScroll();
	detachDragListeners();

	const ghostEl = modelRowGhostRef.value;
	const finalize = () => {
		if (dragSnapTimer != null) {
			window.clearTimeout(dragSnapTimer);
			dragSnapTimer = null;
		}
		dragFinishSnap = null;
		dragSnapping = false;
		clearShiftedRows();
		dragCachedRows = [];
		window.document.body.style.cursor = dragPrevBodyCursor;
		window.document.body.style.userSelect = dragPrevBodyUserSelect;
		modelRowDrag.value = null;
		if (moved && targetOverId != null) {
			if (drag.kind === 'llm') {
				reorderModelRowById(form.state.agentLlmModelRows, drag.id, targetOverId, targetOverPos);
			} else if (drag.kind === 'image') {
				reorderModelRowById(form.state.agentImageModelRows, drag.id, targetOverId, targetOverPos);
			} else {
				reorderModelRowById(form.state.agentVisionModelRows, drag.id, targetOverId, targetOverPos);
			}
		}
	};

	if (ghostEl) {
		dragFinishSnap = finalize;
		ghostEl.style.transition = 'transform 170ms cubic-bezier(0.2, 0, 0, 1)';
		ghostEl.style.transform = `translate3d(0, ${targetY}px, 0)`;
		const inner = ghostEl.firstElementChild as HTMLElement | null;
		if (inner) {
			inner.style.transition = 'transform 170ms cubic-bezier(0.2, 0, 0, 1), box-shadow 170ms ease';
			inner.style.transform = 'scale(1)';
			inner.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.16)';
		}
		dragSnapTimer = window.setTimeout(finalize, 175);
	} else {
		finalize();
	}
}

function endModelRowDrag() {
	finishDragWithGlide(true);
}

function cancelModelRowDrag() {
	if (dragFinishSnap) {
		dragFinishSnap();
		return;
	}
	finishDragWithGlide(false);
}

/** 把 fromId 行移动到 overId 行的前/后；目标缺失时放回原位 */
function reorderModelRowById<T extends { id: string }>(rows: T[], fromId: string, overId: string, overPos: 'before' | 'after') {
	const from = rows.findIndex(r => r.id === fromId);
	if (from < 0) return;
	const [row] = rows.splice(from, 1);
	const target = rows.findIndex(r => r.id === overId);
	if (target < 0) {
		rows.splice(from, 0, row);
		return;
	}
	rows.splice(overPos === 'after' ? target + 1 : target, 0, row);
}

function detachDragListeners() {
	dragScrollContainer?.removeEventListener('scroll', onModelRowDragContainerScroll);
	dragPointerId = null;
	dragScrollContainer = null;
	window.removeEventListener('pointermove', onModelRowDragMove, true);
	window.removeEventListener('touchmove', onModelRowDragTouchMove);
	window.removeEventListener('pointerup', onModelRowDragPointerUp, true);
	window.removeEventListener('pointercancel', onModelRowDragPointerCancel, true);
	window.removeEventListener('mouseup', onModelRowDragMouseUp, true);
	window.removeEventListener('touchend', endModelRowDrag, true);
	window.removeEventListener('touchcancel', cancelModelRowDrag, true);
	window.removeEventListener('blur', cancelModelRowDrag);
	window.removeEventListener('keydown', onModelRowDragKeyDown);
	window.document.removeEventListener('visibilitychange', onModelRowDragVisibilityChange);
}

function cleanupModelRowDragListeners() {
	stopModelRowMoveRaf();
	stopModelRowAutoScroll();
	if (dragSnapTimer != null) {
		window.clearTimeout(dragSnapTimer);
		dragSnapTimer = null;
	}
	dragFinishSnap = null;
	dragSnapping = false;
	clearShiftedRows();
	dragCachedRows = [];
	if (modelRowDrag.value != null) {
		window.document.body.style.cursor = dragPrevBodyCursor;
		window.document.body.style.userSelect = dragPrevBodyUserSelect;
	}
	detachDragListeners();
}

onBeforeUnmount(() => {
	if (dragCancelHold) dragCancelHold();
	if (dragHoldTimer != null) window.clearTimeout(dragHoldTimer);
	cleanupModelRowDragListeners();
});

const newGroupName = ref('');

function addGroup() {
	const name = newGroupName.value.trim();
	if (!name) {
		os.alert({ type: 'error', text: i18n.ts._agents.modelGroupNameRequired });
		return;
	}
	if (form.state.agentLlmModelGroupRows.some(g => g.name.trim() === name)) {
		os.alert({ type: 'error', text: i18n.ts._agents.modelGroupDuplicate });
		return;
	}
	form.state.agentLlmModelGroupRows.push({ id: genId(), name });
	newGroupName.value = '';
}

/** 删除分组：引用该分组的模型回到「无分组」 */
async function removeGroup(groupId: string) {
	const group = form.state.agentLlmModelGroupRows.find(g => g.id === groupId);
	const count = form.state.agentLlmModelRows.filter(r => r.groupId.trim() === groupId).length;
	const ok = await os.confirm({
		type: 'warning',
		text: count > 0
			? i18n.tsx._agents.modelGroupDeleteConfirmWithModels({ name: group?.name.trim() ?? groupId, count })
			: i18n.tsx._agents.modelGroupDeleteConfirm({ name: group?.name.trim() ?? groupId }),
	});
	if (ok.canceled) return;
	form.state.agentLlmModelGroupRows = form.state.agentLlmModelGroupRows.filter(g => g.id !== groupId);
	for (const r of form.state.agentLlmModelRows) {
		if (r.groupId.trim() === groupId) r.groupId = '';
	}
}

/** 移动分组顺序：dir 为 -1（上移）或 1（下移） */
function moveGroup(index: number, dir: -1 | 1) {
	const rows = form.state.agentLlmModelGroupRows;
	const target = index + dir;
	if (target < 0 || target >= rows.length) return;
	const [row] = rows.splice(index, 1);
	rows.splice(target, 0, row);
}

const imageTokenRefreshing = ref(false);

function addImageToken() {
	form.state.agentImageTokenRows.push({
		id: genId(),
		token: '',
		name: '',
		enabled: true,
		sortOrder: String(form.state.agentImageTokenRows.length),
		points: '',
		lastUsedAt: '',
		lastCheckedAt: '',
		lastError: '',
	});
}

function removeImageToken(index: number) {
	form.state.agentImageTokenRows.splice(index, 1);
}

/** 添加生图模型：先选提供商模板，再创建对应预置行 */
function onAddImageModelMenu(ev: MouseEvent) {
	const items: MenuItem[] = [
		{ type: 'button', icon: 'ti ti-plus', text: '自定义模型', caption: '空白模型，手动填写全部配置', action: () => addImageModel() },
		{ type: 'divider' },
		{ type: 'label', text: '提供商预置' },
		{ type: 'button', icon: 'ti ti-bolt', text: 'SenseNova U1.5 Lite', caption: '预填日日新生图端点、模型名与参考图能力，补 API Key 即可', action: () => addImageModel('sensenova-lite') },
		{ type: 'button', icon: 'ti ti-bolt', text: 'SenseNova U1.5 Fast', caption: '预填日日新加速版生图端点、模型名与参考图能力，补 API Key 即可', action: () => addImageModel('sensenova-fast') },
		{ type: 'button', icon: 'ti ti-bolt', text: 'Tiptotip 网关', caption: '预填 ai.tiptotip.cn 生图端点，补 Key 与模型名即可', action: () => addImageModel('tiptotip') },
		{ type: 'button', icon: 'ti ti-bolt', text: 'OpenAI 官方', caption: '预填 api.openai.com 生图端点，补 Key 与模型名即可', action: () => addImageModel('openai') },
	];
	os.popupMenu(items, ev.currentTarget ?? ev.target);
}

function addImageModel(providerPreset?: 'tiptotip' | 'openai' | 'sensenova-lite' | 'sensenova-fast') {
	const id = genId();
	const isSenseNova = providerPreset === 'sensenova-lite' || providerPreset === 'sensenova-fast';
	form.state.agentImageModelRows.push({
		id,
		name: isSenseNova ? (providerPreset === 'sensenova-fast' ? 'SenseNova U1.5 Fast' : 'SenseNova U1.5 Lite') : '',
		description: '',
		provider: isSenseNova ? 'sensenova' : (providerPreset ?? 'aurora'),
		enabled: true,
		apiModelName: isSenseNova
			? (providerPreset === 'sensenova-fast' ? 'sensenova-u1.5-fast' : 'sensenova-u1.5-lite')
			: providerPreset != null ? '' : (form.state.agentImageDefaultModel || 'nai-diffusion-4-5-full'),
		apiUrl: providerPreset === 'tiptotip'
			? 'https://ai.tiptotip.cn/v1/images/generations'
			: providerPreset === 'openai'
				? 'https://api.openai.com/v1/images/generations'
				: isSenseNova
					? 'https://token.sensenova.cn/v1/images/generations'
					: '',
		apiKeys: [''],
		multiKeyEnabled: false,
		supportsReferenceImage: isSenseNova,
		costPerCall: form.state.agentImageCostPerCall || '',
		dailyFreeQuota: '0',
		defaultArtistPresetId: form.state.agentImageDefaultArtistPresetId || '',
		steps: form.state.agentImageSteps || '28',
		scale: form.state.agentImageScale || '5',
		cfgRescale: form.state.agentImageCfgRescale || '0',
		sampler: form.state.agentImageSampler || 'k_euler_ancestral',
		noiseSchedule: form.state.agentImageNoiseSchedule || 'karras',
		promptPrefix: form.state.agentImagePromptPrefix || '',
		promptSuffix: form.state.agentImagePromptSuffix || 'masterpiece,best quality,very aesthetic,highres,absurdres',
	});
	expandedImageModelIds.value.push(id);
}

/** 复制生图模型：深拷贝该行并生成新 id，插入到原模型之后 */
function copyImageModelRow(src: AgentImageModelRow) {
	const index = form.state.agentImageModelRows.indexOf(src);
	if (index < 0) return;
	const copy: AgentImageModelRow = {
		...src,
		apiKeys: [...src.apiKeys],
		id: genId(),
		name: `${src.name.trim()}${i18n.ts._agents.adminModelCopySuffix}`,
		enabled: true,
	};
	form.state.agentImageModelRows.splice(index + 1, 0, copy);
	expandedImageModelIds.value.push(copy.id);
}

/** 下架生图模型：保留配置但用户侧不可选，取消下架即恢复；不提供删除，避免用量等历史记录成为脏数据 */
async function toggleImageModelEnabled(row: AgentImageModelRow, next: boolean) {
	if (next === false) {
		const ok = await os.confirm({
			type: 'warning',
			text: i18n.tsx._agents.adminModelUnlistConfirm({ name: row.name.trim() || row.id }),
		});
		if (ok.canceled) return;
	}
	row.enabled = next;
}

function addImageArtistPreset() {
	form.state.agentImageArtistPresetRows.push({
		id: genId(),
		name: '',
		promptPrefix: '',
		promptSuffix: 'masterpiece,best quality,very aesthetic,highres,absurdres',
		negativePrompt: '',
		thumbnailUrl: '',
	});
}

function removeImageArtistPreset(index: number) {
	form.state.agentImageArtistPresetRows.splice(index, 1);
}

async function selectImageArtistPresetThumbnail(index: number, ev: MouseEvent) {
	const row = form.state.agentImageArtistPresetRows[index];
	if (!row) return;
	const file = await selectFile({
		anchorElement: ev.currentTarget,
		multiple: false,
		label: '选择画师串预览图',
	});
	row.thumbnailUrl = (file.thumbnailUrl ?? file.url ?? '').trim();
}

function clearImageArtistPresetThumbnail(index: number) {
	const row = form.state.agentImageArtistPresetRows[index];
	if (!row) return;
	row.thumbnailUrl = '';
}

async function refreshImageTokens() {
	imageTokenRefreshing.value = true;
	try {
		const rows = await misskeyApi(
			'admin/agents/images/tokens/refresh' as Parameters<typeof misskeyApi>[0],
			{} as any,
		) as Array<Record<string, unknown>>;
		form.state.agentImageTokenRows = rows.map((o, i) => ({
			id: typeof o.id === 'string' ? o.id : genId(),
			token: form.state.agentImageTokenRows.find(r => r.id === o.id)?.token ?? '',
			name: typeof o.name === 'string' ? o.name : '',
			enabled: o.enabled !== false,
			sortOrder: String(numFromMeta(o.sortOrder, i)),
			points: typeof o.points === 'number' ? String(o.points) : '',
			lastUsedAt: typeof o.lastUsedAt === 'string' ? o.lastUsedAt : '',
			lastCheckedAt: typeof o.lastCheckedAt === 'string' ? o.lastCheckedAt : '',
			lastError: typeof o.lastError === 'string' ? o.lastError : '',
		}));
		os.toast(i18n.ts._agents.adminImageTokensRefreshed);
	} catch (e) {
		os.alert({ type: 'error', text: formatApiError(e) });
	} finally {
		imageTokenRefreshing.value = false;
	}
}

const dirtyLeafSet = computed(() => dirtyLeaves(form.modifiedStates as Record<string, boolean>));

const headerTabs = computed(() => settingsGroups.map(g => ({
	key: g.key,
	title: g.title,
	icon: g.icon,
	indicated: g.leaves.some(l => dirtyLeafSet.value.has(l.key)),
})));

const subTabs = computed(() => activeGroup.value.leaves.length > 1
	? activeGroup.value.leaves.map(l => ({ key: l.key, title: l.title, icon: l.icon, indicated: dirtyLeafSet.value.has(l.key) }))
	: []);

const activeSubTab = computed<LeafKey>({
	get: () => activeLeaf.value,
	set: (key) => { activeLeaf.value = resolveLeaf(key); },
});

/** 保存栏：列出有未保存改动的分区，可点击前往 */
const dirtySectionList = computed(() => dirtySections(form.modifiedStates as Record<string, boolean>));

const headerActions = computed(() => []);

definePage(() => ({
	title: i18n.ts._agents.adminSettings,
	icon: 'ti ti-robot',
}));

watch(redeemStatus, () => {
	if (activeLeaf.value === 'credits') {
		resetRedeemPager();
		void loadRedeemListPage(1, true);
	}
});

watch(redeemPageSize, () => {
	if (activeLeaf.value === 'credits') {
		resetRedeemPager();
		void loadRedeemListPage(1, true);
	}
});

let redeemSearchDebounceTimer: number | null = null;

watch(redeemQuery, () => {
	if (redeemSearchDebounceTimer) window.clearTimeout(redeemSearchDebounceTimer);
	redeemSearchDebounceTimer = window.setTimeout(() => {
		if (activeLeaf.value === 'credits') {
			resetRedeemPager();
			void loadRedeemListPage(1, true);
		}
	}, 300);
});

watch(externalAuditSubTab, sub => {
	if (activeLeaf.value === 'externalAuditStats' && sub === 'failures' && externalAuditFailures.value.length === 0) void loadExternalAuditFailures();
});

watch(activeLeaf, tab => {
	const url = new URL(router.getCurrentFullPath(), window.location.origin);
	if (tab === 'overview') url.searchParams.delete('view');
	else url.searchParams.set('view', tab);
	const path = `${url.pathname}${url.search}${url.hash}`;
	if (path !== router.getCurrentFullPath()) router.replaceByPath(path);
});

// immediate: 直接带 ?view 进入（刷新/分享链接）时也触发对应 tab 的懒加载
watch(activeLeaf, tab => {
	if (tab === 'overview' && reportsData.value == null) void loadReports();
	if ((tab === 'externalAuditStats' || tab === 'overview') && externalAuditStats.value.length === 0) void loadExternalAuditStats();
	if (tab === 'externalAuditStats' && externalAuditSubTab.value === 'failures' && externalAuditFailures.value.length === 0) void loadExternalAuditFailures();
	if (tab === 'credits' && redeemCodes.value.length === 0) void loadRedeemListPage(1, true);
	if (tab === 'migration' && migrationLogs.value.length === 0) void loadMigrationLogs();
}, { immediate: true });

onMounted(() => {
});
</script>

<style lang="scss" module>
.modelCard {
	padding: 14px 16px;
	border-radius: 12px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
}

.tokenCard {
	padding: 12px;
	border-radius: 8px;
	border: solid 1px var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 90%, var(--MI_THEME-bg));
}

.tokenMeta {
	display: flex;
	flex-wrap: wrap;
	gap: 0.45em 0.8em;
	font-size: 0.9em;
	opacity: 0.75;
}

.modelCardHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 2px;
}

.modelCardTitle {
	font-size: 0.92em;
	font-weight: 600;
	opacity: 0.9;
}

.byokProviderCard {
	border-color: color-mix(in srgb, var(--MI_THEME-accent) 35%, var(--MI_THEME-divider));
	background: color-mix(in srgb, var(--MI_THEME-accent) 5%, var(--MI_THEME-panel));
}

.iconDanger {
	color: var(--MI_THEME-error);

	&:hover {
		opacity: 0.85;
	}
}

.iconWarn {
	color: var(--MI_THEME-warn);

	&:hover {
		opacity: 0.85;
	}
}

.iconMuted {
	color: var(--MI_THEME-fg);
	opacity: 0.72;

	&:hover {
		opacity: 1;
	}
}

.modelCardActions {
	display: flex;
	gap: 4px;
	align-items: center;
	flex-shrink: 0;
}

.modelSectionHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 0.92em;
	font-weight: 600;
}

.modelSectionHeadMuted {
	opacity: 0.7;
}

.modelSectionCount {
	margin-left: 6px;
	padding: 1px 8px;
	border-radius: 999px;
	font-size: 0.78em;
	font-weight: 600;
	background: color-mix(in srgb, var(--MI_THEME-fg) 10%, transparent);
	opacity: 0.85;
}

.modelRow {
	position: relative;
	border-radius: 10px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	overflow: hidden;
}

.modelRowDragging {
	visibility: hidden;
	pointer-events: none;
}

.modelRowGhost {
	position: fixed;
	top: 0;
	z-index: 2000;
	pointer-events: none;
	will-change: transform;
}

.modelRowGhostInner {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 10px 12px;
	border-radius: 10px;
	border: solid 1.5px var(--MI_THEME-accent);
	background: var(--MI_THEME-panel);
	box-shadow: 0 12px 30px rgba(0, 0, 0, 0.42);
	color: var(--MI_THEME-fg);
	box-sizing: border-box;
	animation: modelRowGhostLift 0.14s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
}

@keyframes modelRowGhostLift {
	from {
		opacity: 0.9;
		transform: scale(1);
	}
	to {
		opacity: 0.98;
		transform: scale(1.015);
	}
}

.modelRowGhostGrip {
	display: inline-flex;
	align-items: center;
	margin-left: 4px;
	color: var(--MI_THEME-accent);
	flex-shrink: 0;
}

.modelRowGrip {
	display: inline-flex;
	align-items: center;
	padding: 4px 2px;
	cursor: grab;
	opacity: 0.55;
	color: var(--MI_THEME-fg);
	touch-action: none;
	-webkit-touch-callout: none;

	&:hover {
		opacity: 0.95;
	}
}

.modelRowUnlisted {
	opacity: 0.78;
	background: color-mix(in srgb, var(--MI_THEME-panel) 88%, var(--MI_THEME-warn) 12%);
}

.modelRowHead {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 10px 12px;
	cursor: pointer;
	user-select: none;

	&:hover {
		background: color-mix(in srgb, var(--MI_THEME-fg) 4%, transparent);
	}
}

.modelRowChevron {
	font-size: 0.85em;
	opacity: 0.6;
	flex-shrink: 0;
	transition: transform 0.15s ease;
}

.modelRowChevronOpen {
	transform: rotate(90deg);
}

.modelRowTitle {
	font-size: 0.92em;
	font-weight: 600;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	min-width: 0;
}

.modelRowMeta {
	flex: 1;
	min-width: 0;
	font-size: 0.8em;
	opacity: 0.6;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.modelRowBody {
	padding: 12px 14px;
	border-top: solid 1px var(--MI_THEME-divider);
}

.groupRow {
	display: flex;
	align-items: center;
	gap: 8px;
}

.groupNameInput {
	flex: 1;
	min-width: 0;
}

.groupRowActions {
	display: flex;
	gap: 4px;
	align-items: center;
}

.addGroupRow {
	display: flex;
	align-items: center;
	gap: 8px;
}

.unlistedBadge {
	margin-left: 8px;
	padding: 2px 8px;
	border-radius: 999px;
	font-size: 0.75em;
	font-weight: 600;
	background: var(--MI_THEME-warn);
	color: var(--MI_THEME-fgOnWarn, #fff);
}

.emptyModels {
	text-align: center;
	padding: 20px 12px;
	font-size: 0.92em;
	opacity: 0.72;
	border-radius: 12px;
	border: 1px dashed var(--MI_THEME-divider);
}

.internalIdRow {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 10px 12px;
	border-radius: 8px;
	background: var(--MI_THEME-panel);
	border: solid 1px var(--MI_THEME-divider);
}

.internalIdLabel {
	font-size: 0.78em;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	opacity: 0.55;
}

.internalIdValue {
	font-size: 0.88em;
	word-break: break-all;
}

.internalIdCaption {
	margin: 0;
	font-size: 0.82em;
	opacity: 0.72;
	line-height: 1.45;
}

.internalId {
	display: inline-flex;
	align-items: center;
	min-height: 34px;
	padding: 0 10px;
	border-radius: 6px;
	border: solid 1px var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 86%, transparent);
	color: var(--MI_THEME-fgTransparentWeak);
	word-break: break-all;
}

.saveBar {
	position: sticky;
	bottom: max(12px, env(safe-area-inset-bottom, 0px));
	z-index: 5;
	margin-top: 8px;
}

.saveBarInner {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px 16px;
	padding: 10px 14px;
	border-radius: 12px;
	border: solid 1px color-mix(in srgb, var(--MI_THEME-warn) 45%, var(--MI_THEME-divider));
	background: var(--MI_THEME-panel);
	box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);

	> :last-child {
		flex: 1;
		min-width: 260px;
	}
}

.saveBarSections {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}

.saveBarLabel {
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.saveBarChip {
	padding: 2px 10px;
	border-radius: 999px;
	font-size: 0.82em;
	font-weight: 600;
	background: color-mix(in srgb, var(--MI_THEME-warn) 16%, transparent);
	color: var(--MI_THEME-warn);

	&:hover {
		background: color-mix(in srgb, var(--MI_THEME-warn) 26%, transparent);
	}
}

.subTabs {
	border-radius: 10px;
	background: var(--MI_THEME-panel);
}

.listToolbar {
	display: flex;
	align-items: center;
	gap: 8px;
}

.listSearch {
	flex: 1;
	min-width: 0;
}

.anchorHighlight {
	outline: 2px solid var(--MI_THEME-error);
	outline-offset: 3px;
	border-radius: 10px;
}

.checkCard {
	display: grid;
	gap: 4px;
	padding: 12px 14px;
	border-radius: 10px;
}

.checkHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 4px;
}

.checkCount {
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.checkOk {
	color: var(--MI_THEME-success, var(--MI_THEME-accent));
	font-size: 0.92em;
}

.checkItem {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 8px 10px;
	border-radius: 8px;
	text-align: left;
	font-size: 0.92em;

	&:hover {
		background: color-mix(in srgb, var(--MI_THEME-fg) 5%, transparent);
	}

	> span {
		flex: 1;
		min-width: 0;
	}
}

.checkGo {
	opacity: 0.5;
}

.overviewGrid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
	gap: 12px;
}

.overviewCard {
	padding: 14px 16px;
	border-radius: 8px;
	text-align: left;

	&:hover {
		outline: 1px solid var(--MI_THEME-accent);
	}

	> span {
		display: block;
		font-size: 0.86em;
		color: var(--MI_THEME-fgTransparentWeak);
	}

	> b {
		display: block;
		margin-top: 4px;
		font-size: 1.35em;
		word-break: break-word;
	}
}

.quickGrid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	gap: 10px;
}

.userCell {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
}

/* 卡密列表（自 agents-redeem-codes.vue 合并，与 my-stats.vue 分页条规范一致） */

/* 分页条（与 my-stats.vue 一致：native input，三无盒与左中栏对齐） */

.reportTabRow {
	display: flex;
	gap: 8px;
}

.reportTabBtn {
	padding: 8px 20px;
	border-radius: 999px;
	border: solid 1px var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	color: var(--MI_THEME-fg);
	font-size: 0.92em;
	font-weight: 600;
	cursor: pointer;
	transition: background 0.15s, border-color 0.15s;
	display: inline-flex;
	align-items: center;
	gap: 6px;

	&:hover {
		border-color: var(--MI_THEME-accent);
	}
}

.reportTabBtnActive {
	background: var(--MI_THEME-accent);
	border-color: var(--MI_THEME-accent);
	color: var(--MI_THEME-fgOnAccent, #fff);
}

.auditStatsTable {
	display: grid;
	gap: 8px;
	width: 100%;
	min-width: 0;
	overflow-x: auto;
	overflow-y: hidden;
	overscroll-behavior-inline: contain;
	padding-bottom: 4px;
}

.auditStatsHead,
.auditStatsRow {
	display: grid;
	min-width: 900px;
	grid-template-columns: minmax(140px, 1.4fr) minmax(70px, 0.8fr) minmax(56px, 0.5fr) minmax(72px, 0.6fr) minmax(72px, 0.6fr) minmax(56px, 0.5fr) minmax(72px, 0.7fr) minmax(76px, 0.7fr) minmax(96px, 0.8fr);
	gap: 10px;
	align-items: center;
	padding: 10px 12px;
	border-radius: 8px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	font-size: 0.9em;

	> * {
		min-width: 0;
		word-break: break-word;
	}
}

.multiKeyList {
	display: grid;
	gap: 10px;
}

.multiKeyRow {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: end;
	gap: 10px;
}

.multiKeyRow > button {
	display: grid;
	place-items: center;
	width: 36px;
	height: 36px;
	margin-bottom: 2px;
	border-radius: 8px;
}

.auditStatsHead {
	font-weight: 700;
	color: var(--MI_THEME-fgTransparentWeak);
	background: color-mix(in srgb, var(--MI_THEME-panel) 86%, var(--MI_THEME-bg));
	border-color: transparent;
}

.auditFailuresToolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	flex-wrap: wrap;
}

.auditFailuresHint {
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.auditFailureList {
	display: grid;
	gap: 8px;
}

.auditFailureCard {
	display: grid;
	gap: 6px;
	padding: 10px 12px;
	border-radius: 8px;
	border: 1px solid var(--MI_THEME-divider);
	background: var(--MI_THEME-panel);
	font-size: 0.9em;
}

.auditFailureHead {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.auditFailureKind {
	flex-shrink: 0;
	padding: 2px 8px;
	border-radius: 6px;
	font-size: 0.85em;
	font-weight: 700;
}

.auditFailureKindApi {
	background: color-mix(in srgb, var(--MI_THEME-error) 16%, transparent);
	color: var(--MI_THEME-error);
}

.auditFailureKindParse {
	background: color-mix(in srgb, var(--MI_THEME-warn) 18%, transparent);
	color: var(--MI_THEME-warn);
}

.auditFailureModel {
	min-width: 0;
	word-break: break-word;
}

.auditFailureTime {
	margin-left: auto;
	flex-shrink: 0;
	font-size: 0.85em;
	color: var(--MI_THEME-fgTransparentWeak);
}

.auditFailureReason {
	display: flex;
	align-items: baseline;
	gap: 8px;
	flex-wrap: wrap;
	color: var(--MI_THEME-fg);
	word-break: break-word;
}

.auditFailureCode {
	padding: 1px 6px;
	border-radius: 4px;
	background: color-mix(in srgb, var(--MI_THEME-fg) 10%, transparent);
	font-size: 0.85em;
}

.auditFailurePre {
	margin: 0;
	padding: 8px 10px;
	border-radius: 6px;
	border: 1px solid var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 70%, var(--MI_THEME-bg));
	max-height: 200px;
	overflow: auto;
	white-space: pre-wrap;
	word-break: break-word;
	font-size: 0.85em;
}

.artistPresetGrid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
	gap: 12px;
}

.artistPresetCard {
	min-width: 0;
	padding: 12px;
	border-radius: 8px;
	border: 1px solid var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 92%, var(--MI_THEME-bg));
}

.artistPresetPreview {
	display: grid;
	place-items: center;
	width: 100%;
	aspect-ratio: 16 / 9;
	overflow: hidden;
	border-radius: 8px;
	border: 1px solid var(--MI_THEME-divider);
	background: color-mix(in srgb, var(--MI_THEME-panel) 72%, var(--MI_THEME-bg));
	color: var(--MI_THEME-accent);
	font-size: 28px;

	> img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
}

@media (max-width: 800px) {
	.overviewGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.quickGrid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.artistPresetGrid {
		grid-template-columns: 1fr;
	}

	.reportTabRow {
		flex-wrap: wrap;
	}
}

@media (max-width: 480px) {
	.overviewGrid {
		grid-template-columns: 1fr;
	}

	.quickGrid {
		grid-template-columns: 1fr;
	}
}

.roleMulSection {
	padding: 4px 0;
}

.roleMulRow {
	display: flex;
	align-items: flex-end;
	gap: 10px;
	margin-bottom: 10px;
}

.roleMulDel {
	padding: 8px 10px;
	border-radius: 8px;
	color: var(--MI_THEME-error);
	cursor: pointer;
	&:hover { background: color-mix(in srgb, var(--MI_THEME-error) 10%, transparent); }
}

</style>
