/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import type {
	AgentCharactersRepository,
	AgentDialogueStylesRepository,
	AgentMessagesRepository,
	AgentSessionsRepository,
	UserProfilesRepository,
} from '@/models/_.js';
import type { MiAgentMessage } from '@/models/AgentMessage.js';
import type { MiAgentModelUsageLog } from '@/models/AgentModelUsageLog.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import {
	AGENT_KNOWLEDGE_SYSTEM_PROTOCOL,
	AgentService,
	escapeAgentXmlText,
	normalizeAgentLlmTurns,
} from '@/core/AgentService.js';
import { AgentModelUsageService } from '@/core/AgentModelUsageService.js';
import { ChatService } from '@/core/ChatService.js';
import { MetaService } from '@/core/MetaService.js';
import { AgentCompressionMemoryService, AGENT_OVERVIEW_SCAN_LIMIT } from '@/core/AgentCompressionMemoryService.js';
import { AgentTokenService } from '@/core/AgentTokenService.js';
import { AgentImageService } from '@/core/AgentImageService.js';
import { AgentVisionService } from '@/core/AgentVisionService.js';
import { AgentKnowledgeService } from '@/core/AgentKnowledgeService.js';
import { AgentStickerService, type AgentStickerReplyContext } from '@/core/AgentStickerService.js';
import { AgentExternalAuditService } from '@/core/AgentExternalAuditService.js';
import { AgentProactiveScheduleService } from '@/core/AgentProactiveScheduleService.js';
import { AgentMessageNotifyService } from '@/core/AgentMessageNotifyService.js';
import { AgentAchievementService } from '@/core/AgentAchievementService.js';
import { buildAgentProactiveNotificationText } from '@/core/agent-proactive-notification-text.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import { AGENT_IMAGE_WORLD_PROMPT } from '@/core/agent-image-presets.js';
import {
	buildPerformanceSystemBlock,
	enforcePerformanceCues,
	normalizePerformanceCapabilities,
	performanceAllowedNames,
	stripPerformanceCues,
} from '@/core/agent-performance-cue.js';

export const meta = {
	tags: ['agents'],
	requireCredential: true,
	prohibitMoved: true,
	kind: 'write:chat',
	limit: { duration: ms('1hour'), max: 120 },
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			userMessageId: { type: 'string', format: 'misskey:id', nullable: true },
			assistantMessageId: { type: 'string', format: 'misskey:id', nullable: true },
			userImageRecognitionStatus: { type: 'string', nullable: true },
			userImageRecognitionDescription: { type: 'string', nullable: true },
			assistantText: { type: 'string' },
			compressionLlmPending: { type: 'boolean' },
			compressionStickiesBaselineCount: { type: 'number' },
			compressionStickiesBaselineMaxUpdatedAt: { type: 'string', nullable: true },
			proactiveScheduleControlFailed: { type: 'boolean' },
			proactiveScheduleActionTypes: { type: 'array', items: { type: 'string', enum: ['create', 'update', 'cancel'] } },
			aborted: { type: 'boolean' },
			auditBlocked: { type: 'boolean' },
			auditBlockCode: { type: 'string', nullable: true },
			auditCategory: { type: 'string', nullable: true },
			auditReason: { type: 'string', nullable: true },
		},
	},
	errors: {
		agentsLlmAborted: {
			message: 'LLM request was aborted by the client.',
			code: 'AGENTS_LLM_ABORTED',
			id: 'ac65031e-5b21-4d61-b8a4-9822e52f7a2b',
			httpStatusCode: 409,
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		sessionId: { type: 'string', format: 'misskey:id' },
		text: { type: 'string', minLength: 0, maxLength: 16000, nullable: true },
		fileId: { type: 'string', format: 'misskey:id', nullable: true },
			/** 前端生成的客户端请求 ID；用于请求幂等与通过 agents/messages/abort 取消本次请求 */
			clientRequestId: { type: 'string', minLength: 1, maxLength: 64 },
			/** 桌宠表演能力清单；携带即桌宠环境：注入表演协议、历史保留指令，缺失则全程剥离 */
			performance: {
				type: 'object',
				nullable: true,
				properties: {
					expressions: {
						type: 'array', maxItems: 32,
						items: {
							type: 'object',
							properties: {
								name: { type: 'string', minLength: 1, maxLength: 64 },
								hint: { type: 'string', maxLength: 64 },
							},
							required: ['name'],
						},
					},
					actions: {
						type: 'array', maxItems: 32,
						items: {
							type: 'object',
							properties: {
								name: { type: 'string', minLength: 1, maxLength: 64 },
								hint: { type: 'string', maxLength: 64 },
							},
							required: ['name'],
						},
					},
				},
			},
		},
	required: ['sessionId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.agentDialogueStylesRepository)
		private agentDialogueStylesRepository: AgentDialogueStylesRepository,

		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private agentService: AgentService,
		private agentModelUsageService: AgentModelUsageService,
		private chatService: ChatService,
	private metaService: MetaService,
	private agentCompressionMemoryService: AgentCompressionMemoryService,
	private agentImageService: AgentImageService,
	private agentVisionService: AgentVisionService,
	private agentKnowledgeService: AgentKnowledgeService,
	private agentStickerService: AgentStickerService,
	private agentExternalAuditService: AgentExternalAuditService,
	private agentProactiveScheduleService: AgentProactiveScheduleService,
	private agentTokenService: AgentTokenService,
	private agentMessageNotifyService: AgentMessageNotifyService,
	private driveFileEntityService: DriveFileEntityService,
	private agentAchievementService: AgentAchievementService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			await this.chatService.checkChatAvailability(me.id, 'write');
			const userText = typeof ps.text === 'string' ? ps.text : '';
			const imageFileId = typeof ps.fileId === 'string' && ps.fileId.trim() !== '' ? ps.fileId : null;
			// 请求携带表演清单即桌宠客户端；是否生效还取决于全站开关（见 instanceMeta.agentPerformanceEnabled）
			const performanceRequested = normalizePerformanceCapabilities(ps.performance);
			if (userText.trim() === '' && imageFileId == null) {
				throw new ApiError({ message: 'A message must contain text or one image.', code: 'AGENT_MESSAGE_EMPTY', id: 'bc0ef6d8-644f-4d2e-83f7-a44c06ea3ed2', kind: 'client', httpStatusCode: 400 });
			}

			const session = await this.agentSessionsRepository.findOneBy({ id: ps.sessionId });
			if (!session || session.userId !== me.id) {
				throw new ApiError({ message: 'No such session.', code: 'NO_SUCH_SESSION', id: 'eaaf419d-5dff-4ba1-96e1-7ea983241a04' });
			}

			const clientRequestId = ps.clientRequestId ?? this.agentService.newId();
			if (ps.clientRequestId) {
				const priorUserMessage = await this.agentMessagesRepository.findOneBy({
					sessionId: session.id,
					clientRequestId,
					role: 'user',
				});
				if (priorUserMessage) {
					if (priorUserMessage.content !== userText || (priorUserMessage.imageFileId ?? null) !== imageFileId) {
						throw new ApiError({
							message: 'This client request ID has already been used with different content.',
							code: 'AGENT_CLIENT_REQUEST_ID_REUSED',
							id: '8f5a6680-8a9c-4ae8-b46e-84ff821f9952',
							kind: 'client',
							httpStatusCode: 409,
						});
					}
					const priorAssistantMessage = await this.agentMessagesRepository.findOneBy({
						sessionId: session.id,
						clientRequestId,
						role: 'assistant',
					});
					if (priorAssistantMessage) {
						return {
							userMessageId: priorUserMessage.id,
							assistantMessageId: priorAssistantMessage.id,
							userImageRecognitionStatus: priorUserMessage.imageRecognitionStatus,
							userImageRecognitionDescription: priorUserMessage.imageRecognitionDescription,
							assistantText: priorAssistantMessage.content,
							compressionLlmPending: false,
							compressionStickiesBaselineCount: 0,
							compressionStickiesBaselineMaxUpdatedAt: null,
							proactiveScheduleControlFailed: priorAssistantMessage.proactiveScheduleControlError != null,
							proactiveScheduleActionTypes: this.agentProactiveScheduleService.actionTypes(priorAssistantMessage),
							aborted: false,
							auditBlocked: false,
							auditBlockCode: null,
							auditCategory: null,
							auditReason: null,
						};
					}
					throw new ApiError({
						message: 'A reply is still being generated for this client request.',
						code: 'AGENT_REPLY_PENDING',
						id: '8d99fad8-c487-4a7e-bb28-5df37a590116',
						httpStatusCode: 409,
					});
				}
			}

			const characterRow = await this.agentCharactersRepository.findOneByOrFail({ id: session.characterId });
			this.agentService.assertAgentUserSessionChatAllowed(characterRow, session);
			if (!session.dialogueStyleId) {
				throw new ApiError({
					message: 'Pick a dialogue style before sending messages.',
					code: 'AGENT_DIALOGUE_STYLE_REQUIRED',
					id: 'a6b7c8d9-e0f1-2345-9012-567890123456',
				});
			}
			const styleRow = await this.agentDialogueStylesRepository.findOneBy({ id: session.dialogueStyleId });
			if (!styleRow) {
				await this.reapDeadDialogueStyle(session.id, session.dialogueStyleId);
				throw new ApiError({
					message: 'This dialogue style is not available.',
					code: 'STYLE_NOT_AVAILABLE',
					id: '05e2bbfe-7d0e-4c10-9f40-b04c1c8a13a0',
				});
			}

			try {
				await this.agentService.assertCanUseDialogueStyle(me.id, styleRow, {
					forNewSession: false,
					sessionDialogueStyleId: session.dialogueStyleId,
					sessionKind: session.sessionKind,
				});
			} catch (e) {
				if (e instanceof ApiError && e.code === 'STYLE_NOT_AVAILABLE') {
					await this.reapDeadDialogueStyle(session.id, session.dialogueStyleId);
				}
				throw e;
			}

			try {
				this.agentService.assertSessionCharacterPolicy({
					sessionKind: session.sessionKind,
					character: characterRow,
					userId: me.id,
				});
			} catch {
				throw new ApiError({ message: 'Forbidden.', code: 'FORBIDDEN', id: 'e9f0a1b2-c3d4-5678-2345-789012345678' });
			}

			this.agentService.assertSessionStylePolicy({ sessionKind: session.sessionKind, style: styleRow, userId: me.id });

			const usePublishedFace = session.sessionKind === 'community';
			const character = typeof this.agentService.resolveEffectiveCharacterForSession === 'function'
				? await this.agentService.resolveEffectiveCharacterForSession(characterRow, session)
				: this.agentService.effectiveCharacterForLlm(characterRow, usePublishedFace);
			const style = this.agentService.effectiveStyleForSession(styleRow, session);

			// 关于「并发互斥」与「失败状态清理」的设计契约（修改前必读）：
			//
			// 旧实现的两条故障路径：
			//   (a) 「读 if(agentReplyPending) 抛错」与「save(pending=true)」之间存在非原子窗口，
			//       并发同会话两路 send 都可能通过预检查，导致双轮 LLM 与双轮扣费。
			//   (b) `insertOne(user)`、`registerAbortable`、`startLog` 均位于 try/catch 之前。
			//       其中任何一步抛错都会让会话停留在 `agentReplyPending=true`、abort 控制器悬挂、
			//       用户消息变孤儿，且没有任何路径会清理。
			//
			// 新实现做了两件事：
			//   1) 用一条 UPDATE ... WHERE id=... AND "agentReplyPending"=false 把「检查」与「置位」合一；
			//      包含旧主动消息在内的历史轮次异常由发往模型前的只读规范化处理，不能再阻断用户继续对话。
			//      affected!==1 即代表已被并发请求占走，直接抛 AGENT_REPLY_PENDING。
			//   2) 把 userMsg / abortController / usageLog 三个副作用全部纳入同一 try；
			//      catch 据它们是否为 null 决定清理动作，finally 兜底取消注册 abort。

			const instanceMeta = await this.metaService.fetch(true);
			// 全站桌宠开关关闭时视为普通网页会话：协议不注入、历史与落库全程剥离指令
			const performance = instanceMeta.agentPerformanceEnabled === false ? null : performanceRequested;
			const performanceNames = performance != null ? performanceAllowedNames(performance) : null;
			let visionModel = null;
			if (imageFileId != null) {
				await this.agentVisionService.assertImageFileOwnedByUser(imageFileId, me.id);
				visionModel = await this.agentVisionService.assertConfigured(instanceMeta, session.agentVisionModelId);
				const visionCost = Math.max(0, Number(visionModel.costPerCall) || 0);
				if (visionCost > 0) {
					const profile = await this.userProfilesRepository.findOneBy({ userId: me.id });
					if ((profile?.agentCreditBalance ?? 0) < visionCost) {
						throw new ApiError({ message: 'Insufficient agent credit for image recognition.', code: 'AGENT_VISION_INSUFFICIENT_CREDIT', id: 'b3f23fcc-0b08-4400-8cbf-cf2f9a57bc24', kind: 'client', httpStatusCode: 402 });
					}
				}
				}
				// 会话显式保存的模型可能已被管理员下架。余额预检会把无效模型视为零费用，
				// 因此必须先做可用性校验，确保返回 AGENTS_MODEL_UNAVAILABLE 而不是进入后续调用才报模糊错误。
				await this.agentService.resolveModelApiNameForUser(instanceMeta, session.agentModelId ?? null, me.id);
				// 余额预检（发信/压缩侧车/主动消息共用口径）：usage 按量模式要求余额 > 0；per_call 要求余额 >= 按次价；免费额度剩余时放行
				if (!await this.agentModelUsageService.canAffordModelCall(instanceMeta, session.agentModelId, me.id)) {
				throw new ApiError({
					message: 'Insufficient agent model credit for this call.',
					code: 'AGENT_INSUFFICIENT_CREDIT',
					id: 'd7e8f9a0-b1c2-4567-8901-123456789abc',
					kind: 'client',
					httpStatusCode: 402,
				});
			}

			const now = new Date();
			// 原子占位：失败说明并发请求已抢占。WHERE 子句里的 "agentReplyPending" 须显式引号，PostgreSQL 才认识 camelCase 列名。
			const occupy = await this.agentSessionsRepository.createQueryBuilder()
				.update()
				.set({
					agentReplyPending: true,
						randomProactiveAt: null,
						randomProactiveNeedsUserMessage: false,
						randomProactiveChainRemaining: 0,
						randomProactiveAwaitingDraw: false,
						updatedAt: now,
				})
				.where('id = :id AND "agentReplyPending" = false', { id: session.id })
				.execute();
			if ((occupy.affected ?? 0) !== 1) {
				throw new ApiError({
					message: 'A reply is still being generated for this session.',
					code: 'AGENT_REPLY_PENDING',
					id: '8d99fad8-c487-4a7e-bb28-5df37a590116',
				});
			}
			// 与库侧 UPDATE 同步内存视图；后续仅窄列释放回复锁，不再整行 save 旧快照。
			session.agentReplyPending = true;
				session.randomProactiveAt = null;
				session.randomProactiveNeedsUserMessage = false;
				session.randomProactiveChainRemaining = 0;
				session.randomProactiveAwaitingDraw = false;
				session.updatedAt = now;

			let userMsg: MiAgentMessage | null = null;
			let abortController: AbortController | null = null;
			let usageLog: MiAgentModelUsageLog | null = null;
			let assistantPersisted = false;

			try {
				userMsg = await this.agentMessagesRepository.insertOne({
					id: this.agentService.newId(),
					createdAt: now,
					sessionId: session.id,
					role: 'user',
					content: userText,
					imageFileId,
					imageRecognitionStatus: null,
					imageRecognitionDescription: null,
					clientRequestId,
					statsDialogueStyleId: session.dialogueStyleId,
					promptTokens: null,
					completionTokens: null,
				});

				// 尽早注册 abort 控制器，使后续所有异步阶段（图片识别、记忆搜索、LLM 调用）均可被中断
				abortController = this.agentService.registerAbortable(session.id, clientRequestId);

				if (imageFileId != null && visionModel != null) {
					// 图片识别前检查 abort，避免长时间识别操作无法被中断
					if (abortController.signal.aborted) {
						throw new ApiError({ message: 'LLM request was aborted by the client.', code: 'AGENTS_LLM_ABORTED', id: 'ac65031e-5b21-4d61-b8a4-9822e52f7a2b', httpStatusCode: 409 });
					}
					const recognition = await this.agentVisionService.recognize({
						instance: instanceMeta,
						user: me,
						session,
						model: visionModel,
						fileId: imageFileId,
						externalAbortSignal: abortController.signal,
					});
					userMsg.imageRecognitionStatus = recognition.status;
					userMsg.imageRecognitionDescription = recognition.status === 'succeeded' ? recognition.description : null;
					await this.agentMessagesRepository.save(userMsg);
				}
				const modelApiName = (await this.agentService.resolveModelApiNameForUser(instanceMeta, session.agentModelId ?? null, me.id).catch(() => null)) ?? null;
				usageLog = await this.agentModelUsageService.startLog({
					userId: me.id,
					sessionId: session.id,
					characterId: session.characterId,
					dialogueStyleId: session.dialogueStyleId,
					// 日志记录解析后的实际生效模型（未指定时为全站默认），计费/免费额度/报表均依赖 modelId
					modelId: this.agentService.resolveEffectiveModelId(instanceMeta, session.agentModelId),
					modelApiName,
					usageKind: 'chat',
				});

				// 外部知识源检索与提示词组装并行；结果只进本轮 runtime-directive，不入库
				const knowledgePromise = this.agentKnowledgeService.retrieveForSession({
					instance: instanceMeta,
					character,
					sessionId: session.id,
					excludeMessageIds: [userMsg.id],
					extraUserText: [userMsg.imageRecognitionDescription ?? '', userText].filter(t => t.trim().length > 0).join('\n'),
					signal: abortController.signal,
				});
				const longMemProvider = this.agentCompressionMemoryService.resolveEffectiveProvider(
					session.agentLongMemoryProvider,
					instanceMeta,
				);
				const selectedWorldbook = this.agentService.selectWorldbookEntriesForPrompt(character, userText);
				const activeRules = this.agentService.resolveActiveRules(
					this.agentService.normalizeRules(character.rules),
					session.ruleOverrides,
				);
				const systemBase = this.agentService.buildSystemPrompt({
					globalPrompt: instanceMeta.agentGlobalSystemPrompt,
					character,
					style,
					timeAwarenessEnabled: session.timeAwarenessEnabled === true,
					activeRules,
				});
				// 表情包协议（全站 :name: + 角色专属 [[agent_sticker]]）；emojiList/stickerKeys 同时用于
				// 用户消息 LLM 视图转义与回复入库前的数量过滤，一次查询全程复用
					// 会话级过滤（功能开关 + 禁用条目）：关闭/禁用的表情不注入提示词，且历史里对应的标记符
					// 在发给模型前抹掉（仅 LLM 视图，入库原文与展示不动），避免模型照着上下文旧标记输出
					const stickerFilter = await this.agentStickerService.resolveSessionFilter(session);
					const stickerBlocks = await this.agentStickerService.buildSystemBlocks(instanceMeta, character, stickerFilter);
					const emojiListForLlm = stickerBlocks.emojiList;
					const convertUserStickersForLlm = (text: string) => this.agentStickerService.convertUserTextForLlm(
						this.agentStickerService.stripBlockedTokensForLlm(text, stickerFilter, 'user'),
						emojiListForLlm,
					);
					const stripAssistantStickersForLlm = (text: string) => this.agentStickerService.stripBlockedTokensForLlm(text, stickerFilter, 'assistant');
				const activeImageModel = this.agentImageService.resolveImageModel(instanceMeta, session.agentImageModelId);
				const knowledge = await knowledgePromise;
				let systemSuffix = stickerBlocks.block;
				if (knowledge.active) systemSuffix += `\n${AGENT_KNOWLEDGE_SYSTEM_PROTOCOL}`;
				if (session.scheduledProactiveEnabled) systemSuffix += `\n${this.agentProactiveScheduleService.systemPromptBlock}`;
				if (activeImageModel != null) systemSuffix += `\n\n<agent_image_generation_protocol>\n${AGENT_IMAGE_WORLD_PROMPT}\n</agent_image_generation_protocol>`;
				if (performance != null) systemSuffix += `\n\n${buildPerformanceSystemBlock(performance, instanceMeta.agentPerformanceSystemPrompt)}`;
				const scheduledDirective = await this.agentProactiveScheduleService.prependScheduleContext('', session);
				const directiveText = this.agentService.buildLatestUserDirectiveBlock(style, selectedWorldbook, activeRules, knowledge.items)
					+ scheduledDirective
					+ (session.timeAwarenessEnabled === true ? this.agentService.buildCurrentBeijingTimeBlock() : '');
				const budgets = await this.agentCompressionMemoryService.buildSendPathBudgets({
					instanceMeta, session, character, style, provider: longMemProvider,
					additionalSystemTexts: [systemSuffix], directiveText,
				});
				const { historyBudgetTokens } = budgets;
				const sendTokenConfig = await this.agentTokenService.resolveTokenConfigForUser(instanceMeta, session.agentModelId ?? instanceMeta.agentDefaultModelId, me.id);
				const sendExactCounter = this.agentTokenService.makeCounter(sendTokenConfig);

				const { messages: history, dMap: historyDMap } = await this.agentService.loadRecentMessagesForContextWithMeta(session.id, historyBudgetTokens, AGENT_OVERVIEW_SCAN_LIMIT, { exactTokenCounter: sendExactCounter, timeAwarenessEnabled: session.timeAwarenessEnabled === true });
				const historyForApi = history.filter(m => (m.role === 'user' || m.role === 'assistant') && m.id !== userMsg!.id);
				const regexRules = this.agentService.normalizeRegexRules(character.regexRules);
				const regexFiltered = await this.agentService.applyRegexRulesBatch(
					regexRules,
					'aiInvisible',
					[
						{ role: 'user', text: userText },
						...historyForApi.map(m => ({ role: m.role as 'user' | 'assistant', text: m.content })),
					],
				);
				const filteredUserText = regexFiltered[0];
				const filteredHistoryTexts = regexFiltered.slice(1);
				// 网页端没有表演协议：assistant 历史中的 [[agent_cue]] 指令一并剥离，避免诱导输出
					const historyForAi = (text: string, role: 'user' | 'assistant') => role === 'assistant'
						? stripAssistantStickersForLlm(performance == null ? stripPerformanceCues(text) : text)
						: text;
				const llmUserText = convertUserStickersForLlm(filteredUserText);
				const aiUserText = imageFileId == null
					? llmUserText
					: userMsg.imageRecognitionStatus === 'succeeded' && userMsg.imageRecognitionDescription
						? `<image-recognition source="server" not-user-input="true">${escapeAgentXmlText(userMsg.imageRecognitionDescription)}</image-recognition>${llmUserText.length > 0 ? `\n${llmUserText}` : ''}`
						: `<image-recognition source="server" not-user-input="true" status="unavailable" />${llmUserText.length > 0 ? `\n${llmUserText}` : ''}`;
				const compInject = longMemProvider === 'compression'
					? await this.agentCompressionMemoryService.buildCompressionContext({
						session, character, style, instanceMeta,
						sidecar: historyDMap ? { dMap: historyDMap, hSend: historyBudgetTokens } : undefined,
					})
					: { block: '', injectedStickies: [], boundaries: new Map() };
				const { injectedStickies, boundaries } = compInject;
				let pairs: { role: 'user' | 'assistant'; content: string }[] = [];
				if (injectedStickies.length > 0) {
					pairs = this.agentCompressionMemoryService.buildPairsExcludingInjectedCompression(
						historyForApi.map((m, index) => ({ ...m, content: m.role === 'user' ? convertUserStickersForLlm(filteredHistoryTexts[index]) : historyForAi(filteredHistoryTexts[index], m.role as 'user' | 'assistant') })),
						injectedStickies,
						boundaries,
					);
				} else {
					for (const [index, m] of historyForApi.entries()) {
						if (m.role === 'user' || m.role === 'assistant') {
							const content = filteredHistoryTexts[index];
							pairs.push({ role: m.role, content: m.role === 'user' ? convertUserStickersForLlm(content) : historyForAi(content, m.role) });
						}
					}
				}
				pairs = normalizeAgentLlmTurns(pairs);

				// 记忆检索/写入复用 pairs 但剥离历史发送时间 XML 与表演指令（与现有 runtime-directive「不进记忆」原则一致）
			let system = systemBase + systemSuffix;
					if (compInject.block.length > 0) {
						// 便签摘要里可能复述历史中的表情标记符，同样抹掉
						system += this.agentStickerService.stripBlockedTokensForLlm(compInject.block, stickerFilter, 'user');
					}

				// 上下文窗口、压缩总览与实际发送共用 buildSendPathBudgets 的 Token 历史预算。

				// 风格 directive 仅在「发往 LLM 的最新 user」一处注入：
				// - DB、压缩侧车与 UI 时间线均见原始用户文本，不受 directive 污染；
				// - directive 长度已通过 `buildSendPathBudgets` 预扣到 historyBudget，对应 system 仅保留
				//   `<dialogue_style_protocol>` 安全网说明，与 `AgentService.buildLatestUserDirectiveBlock` 一一呼应。
				// 历史发送时间 `<time>` 块随 formatMessageForLlmHistory 注入到发往 LLM 的 user 消息（仅
				// timeAwarenessEnabled 且消息时间可信时；导入消息 timeTrusted=false 不注入），长度随滑窗 D 自动计入预算；

				const proactiveUserText = await this.agentProactiveScheduleService.prependScheduleContext(aiUserText, session);
				const wrappedUserText = this.agentService.wrapLatestUserTextWithStyleDirective(
					this.agentService.prependCurrentBeijingTime(proactiveUserText, session.timeAwarenessEnabled === true),
					style,
					selectedWorldbook,
					activeRules,
					knowledge.items,
				);

				// 统一中断行为：per_call 和 usage 均直接中断 LLM 请求，按 costPerCall 扣费。
				// 中断后用户消息被回滚、助手消息不落库、会话锁立即释放，用户可马上发新消息。
				if (abortController.signal.aborted) {
					throw new ApiError({ message: 'LLM request was aborted by the client.', code: 'AGENTS_LLM_ABORTED', id: 'ac65031e-5b21-4d61-b8a4-9822e52f7a2b', httpStatusCode: 409 });
				}

				const llmResult = await this.agentService.invokeChatCompletions({
					system,
					messages: pairs,
					userText: wrappedUserText,
					sessionModelId: session.agentModelId ?? null,
					userId: me.id,
					externalAbortSignal: abortController.signal,
				});
				const rawAssistantText = llmResult.text;
				// 计费 token 数一律取自响应 usage（禁止本地估算）；缺失时由 finishLog 按策略兜底
				const llmUsageFields = llmResult.usage ? {
					promptTokens: llmResult.usage.promptTokens,
					completionTokens: llmResult.usage.completionTokens,
					promptCacheHitTokens: llmResult.usage.promptCacheHitTokens ?? null,
					promptCacheMissTokens: llmResult.usage.promptCacheMissTokens ?? null,
				} : {};
				const proactiveControl = this.agentProactiveScheduleService.extractControl(rawAssistantText);
				// 生图模型为「无」时协议未注入 system，但历史中的 [[agent_draw ...]] 占位符可能诱导
				// 模型继续输出生图标记：落库前整体过滤本次回复（历史消息不动），如同模型从未输出。
				const preStickerAssistantText = activeImageModel == null
					? this.agentImageService.stripDrawPlaceholders(proactiveControl.visibleContent)
					: proactiveControl.visibleContent;
				// 表情包数量上限/合法性过滤：功能关闭、超限、未知 key 一并剥离（历史消息不动）
					const stickerAssistantText = this.agentStickerService.enforceReplyLimits(preStickerAssistantText, {
					enabled: instanceMeta.agentStickerEnabled === true && stickerFilter.enabled,
					max: Math.max(0, Math.min(10, Math.trunc(Number(instanceMeta.agentStickerMaxPerMessage)))),
					emojiNames: new Set(emojiListForLlm.map(e => e.name)),
					stickerKeys: new Set(stickerBlocks.stickerKeys),
					blockedEmojiNames: stickerFilter.blockRule.emojiNames,
				});
				// 表演指令落库前过滤：网页端整体剥离（协议未注入，历史残留可能诱导输出）；
				// 桌宠端只保留清单内名字的合法指令（对齐表情包 enforceReplyLimits 的先例）
				const assistantText = enforcePerformanceCues(stickerAssistantText, performanceNames);
				const hasVisibleAssistantText = assistantText.trim().length > 0;

				const auditResult = await this.agentExternalAuditService.auditReply({
					instance: instanceMeta,
					user: me,
					session,
					userText,
					assistantText,
				}).catch(() => ({ blocked: false as const, allFailed: true }));
				if (auditResult.blocked === true) {
					if (userMsg) {
						try {
							await this.agentMessagesRepository.delete({ id: userMsg.id });
							userMsg = null;
						} catch {
							// 与主动停止一致：删除失败时 turn 校验会阻止下一次不一致发送。
						}
					}
					const blockedAt = new Date();
					// 窄列更新：LLM/外审调用期间用户可能并发修改会话（改名/切模型等），只写回本流程拥有的列
					session.updatedAt = blockedAt;
					session.agentReplyPending = false;
					await this.agentSessionsRepository.createQueryBuilder()
						.update()
						.set({ updatedAt: blockedAt, agentReplyPending: false })
						.where('id = :id', { id: session.id })
						.execute();
					await this.agentModelUsageService.finishLog(usageLog, instanceMeta, { status: 'success', ...llmUsageFields });
					return {
						userMessageId: null,
						assistantMessageId: null,
						userImageRecognitionStatus: null,
						userImageRecognitionDescription: null,
						assistantText: '',
						compressionLlmPending: false,
					compressionStickiesBaselineCount: 0,
					compressionStickiesBaselineMaxUpdatedAt: null,
					proactiveScheduleControlFailed: false,
					proactiveScheduleActionTypes: [],
					aborted: false,
						auditBlocked: true,
						auditBlockCode: auditResult.blockCode,
						auditCategory: auditResult.category,
						auditReason: auditResult.reason,
					};
				}
				// 二次 abort 检查：LLM 可能在 abort 后仍返回了结果（abort 与完成竞态）。
				// 落库前拦截，避免被中断的回复写入数据库。
				if (abortController.signal.aborted) {
					throw new ApiError({ message: 'LLM request was aborted by the client.', code: 'AGENTS_LLM_ABORTED', id: 'ac65031e-5b21-4d61-b8a4-9822e52f7a2b', httpStatusCode: 409 });
				}
				const asstNow = new Date();
				const assistantMsg = await this.agentMessagesRepository.insertOne({
					id: this.agentService.newId(),
					createdAt: asstNow,
					sessionId: session.id,
					role: 'assistant',
					content: assistantText,
					rawContent: proactiveControl.controlRaw ? rawAssistantText : null,
					proactiveScheduleControlRaw: proactiveControl.controlRaw,
					proactiveScheduleControlError: null,
					// Keep control-only replies in private history to preserve turn ordering without
					// rendering an empty assistant bubble to the user.
					isInternal: !hasVisibleAssistantText,
					clientRequestId,
					statsDialogueStyleId: session.dialogueStyleId,
					promptTokens: null,
					completionTokens: null,
				});
				assistantPersisted = true;
				await this.agentProactiveScheduleService.applyAssistantControl(session, assistantMsg, proactiveControl);
				this.agentMessageNotifyService.publishSessionMessagesChanged(me.id, session.id, 'created', {
					messageId: hasVisibleAssistantText ? assistantMsg.id : undefined,
					clientRequestId,
				});

				if (hasVisibleAssistantText) {
					// 与私信一致：不落 notification 通知表，走 newAgentMessage 消息渠道（Redis 未读标记 + 延迟事件）。
					// 用户停留在会话页时前端会立即调用已读端点清标记，3 秒后不会真正触发事件。
					try {
						const avatarFileId = character.avatarFileId ?? characterRow.avatarFileId;
						const packedAvatar = avatarFileId
							? await this.driveFileEntityService.pack(avatarFileId, {}).catch(() => null)
							: null;
						const agentAvatarUrl = packedAvatar?.thumbnailUrl ?? packedAvatar?.url ?? null;
						this.agentMessageNotifyService.notifyAgentMessage(me.id, {
							sessionId: session.id,
							sessionName: session.name,
							messageId: assistantMsg.id,
							messageText: buildAgentProactiveNotificationText(assistantText),
							agentAvatarUrl,
						});
					} catch {
						// Notification delivery does not change an already persisted message.
					}
				}

				session.lastMessageAt = asstNow;
				const nextRandomProactiveAt = hasVisibleAssistantText
					? this.agentProactiveScheduleService.drawRandomProactiveAt(asstNow, {
						minSilenceMinutes: session.randomProactiveMinSilenceMinutes ?? instanceMeta.agentProactiveMinSilenceMinutes,
						maxWindowMinutes: session.randomProactiveMaxWindowMinutes ?? instanceMeta.agentProactiveMaxWindowMinutes,
						daytimeWeight: session.randomProactiveDaytimeWeight ?? instanceMeta.agentProactiveDaytimeWeight,
						recencyBias: session.randomProactiveRecencyBias ?? instanceMeta.agentProactiveRecencyBias,
					})
					: null;
				const chainLength = Math.max(1, Math.min(
					Math.max(1, Math.trunc(instanceMeta.agentProactiveMaxChainLength)),
					Math.trunc(session.randomProactiveChainLength),
				));
				const releaseQuery = this.agentSessionsRepository.createQueryBuilder()
					.update()
					.set({
						lastMessageAt: asstNow,
						updatedAt: asstNow,
						agentReplyPending: false,
					randomProactiveAt: nextRandomProactiveAt == null
						? null
						: () => 'CASE WHEN "randomProactiveEnabled" = true AND "timeAwarenessEnabled" = true AND "moderationBanned" = false AND "randomProactiveNeedsUserMessage" = false THEN CAST(:nextRandomProactiveAt AS timestamptz) ELSE NULL END',
						randomProactiveChainRemaining: nextRandomProactiveAt == null
							? 0
							: () => 'CASE WHEN "randomProactiveEnabled" = true AND "timeAwarenessEnabled" = true AND "moderationBanned" = false AND "randomProactiveNeedsUserMessage" = false THEN CAST(:chainLength AS integer) ELSE 0 END',
						randomProactiveAwaitingDraw: false,
						randomProactiveNeedsUserMessage: nextRandomProactiveAt == null
							? true
							: () => 'NOT ("randomProactiveEnabled" = true AND "timeAwarenessEnabled" = true AND "moderationBanned" = false AND "randomProactiveNeedsUserMessage" = false)',
					})
					.where('id = :id', { id: session.id });
				if (nextRandomProactiveAt != null) {
					releaseQuery.setParameters({ nextRandomProactiveAt, chainLength });
				}
				await releaseQuery.execute();
				session.updatedAt = asstNow;
				session.agentReplyPending = false;

				const compressionProviderOn =
					this.agentCompressionMemoryService.resolveEffectiveProvider(session.agentLongMemoryProvider, instanceMeta) === 'compression';
				let compressionLlmPending = false;
				let compressionStickiesBaselineCount = 0;
				let compressionStickiesBaselineMaxUpdatedAt: string | null = null;
				if (compressionProviderOn && hasVisibleAssistantText) {
					// 基线同时记录条数与最新 updatedAt：压缩侧车「新建」或「重试更新」便签都会使
					// max(updatedAt) 超过基线，供前端轮询据此判定本轮压缩已落定（重试不增加条数，仅靠条数会漏判）
					const baselineStickies = await this.agentCompressionMemoryService.listStickies(session.id);
					compressionStickiesBaselineCount = baselineStickies.length;
					let baselineMaxMs = 0;
					for (const s of baselineStickies) baselineMaxMs = Math.max(baselineMaxMs, s.updatedAt.getTime());
					compressionStickiesBaselineMaxUpdatedAt = baselineMaxMs > 0 ? new Date(baselineMaxMs).toISOString() : null;
					// The pre-call snapshot omits the new assistant and cannot define the post-reply window.
					const compressionRows = await this.agentMessagesRepository.find({
						where: { sessionId: session.id },
						order: { createdAt: 'DESC', id: 'DESC' },
						take: AGENT_OVERVIEW_SCAN_LIMIT,
						select: { id: true, role: true, content: true, createdAt: true, imageFileId: true, imageRecognitionStatus: true, imageRecognitionDescription: true, proactiveScheduleControlRaw: true, proactiveScheduleControlError: true, timeTrusted: true },
					});
					const compressionSidecar = await this.agentCompressionMemoryService.computeSidecarTokenD({
						session, character, style, instanceMeta, rows: compressionRows,
					});
					compressionLlmPending = await this.agentCompressionMemoryService.peekWillInvokeCompressionLlm(
						session, character, style, instanceMeta, me.id, compressionRows, compressionSidecar,
					);
					void this.agentCompressionMemoryService.afterAssistantForCompression(session, character, style, instanceMeta, me.id, compressionRows, compressionSidecar)
						.catch(() => { /* 压缩为侧车，不阻断主回复 */ });
				}

				await this.agentModelUsageService.finishLog(usageLog, instanceMeta, { status: 'success', ...llmUsageFields });

				// After the usage log settles: cumulative tiers count its successful rows.
				// `now` is when the user's message arrived, since an LLM call can straddle an hour boundary.
				if (hasVisibleAssistantText) {
					void this.agentAchievementService.onChatReplied({
						userId: me.id,
						sessionId: session.id,
						characterId: session.characterId,
						sessionCreatedAt: session.createdAt,
						at: now,
					});
				}

				return {
					userMessageId: userMsg.id,
					assistantMessageId: hasVisibleAssistantText ? assistantMsg.id : null,
					userImageRecognitionStatus: userMsg.imageRecognitionStatus,
					userImageRecognitionDescription: userMsg.imageRecognitionDescription,
					assistantText,
					compressionLlmPending,
					compressionStickiesBaselineCount,
					compressionStickiesBaselineMaxUpdatedAt,
					proactiveScheduleControlFailed: assistantMsg.proactiveScheduleControlError != null,
					proactiveScheduleActionTypes: this.agentProactiveScheduleService.actionTypes(assistantMsg),
					aborted: false,
					auditBlocked: false,
					auditBlockCode: null,
					auditCategory: null,
					auditReason: null,
				};
			} catch (err) {
				const aborted = (abortController?.signal.aborted === true)
					|| (err instanceof ApiError && err.code === 'AGENTS_LLM_ABORTED');
				// 助手消息未落库时（主动取消、LLM 失败、或 startLog 之前的副作用阶段失败）移除已插入的用户消息；
				// userMsg 为 null 说明插入本身就失败了——不存在要清理的孤儿行。
				if (userMsg && !assistantPersisted) {
					try {
						await this.agentMessagesRepository.delete({ id: userMsg.id });
					} catch {
						// 删除失败不应吞掉原始 err；下一次发信时 turn 校验会拦下不一致状态
					}
				}
				// 始终释放 pending 锁：与开头的原子 occupy 配对，无论中途哪一步失败都不能让会话卡死。
				session.agentReplyPending = false;
				session.updatedAt = new Date();
				try {
					await this.agentSessionsRepository.createQueryBuilder()
						.update()
						.set({ agentReplyPending: false, updatedAt: session.updatedAt })
						.where('id = :id', { id: session.id })
						.execute();
				} catch {
					// 极端：更新失败时 pending 仍为 true 落库；sessions/show 的孤儿锁自愈会在超时后释放
				}
				// startLog 失败时 usageLog 为 null；非 null 才结算
				if (usageLog) {
					try {
						await this.agentModelUsageService.finishLog(usageLog, instanceMeta, {
							status: aborted ? 'aborted' : 'failed',
							errorCode: err instanceof ApiError ? err.code : null,
						});
					} catch {
						// 日志结算失败不应淹没原始错误
					}
				}

				if (aborted) {
					return {
						userMessageId: null,
						assistantMessageId: null,
						userImageRecognitionStatus: null,
						userImageRecognitionDescription: null,
						assistantText: '',
						compressionLlmPending: false,
						compressionStickiesBaselineCount: 0,
						compressionStickiesBaselineMaxUpdatedAt: null,
						proactiveScheduleControlFailed: false,
						proactiveScheduleActionTypes: [],
						aborted: true,
						auditBlocked: false,
						auditBlockCode: null,
						auditCategory: null,
						auditReason: null,
					};
				}
				throw err;
			} finally {
				// abortController 为 null 说明 registerAbortable 阶段之前就抛了；无需取消注册。
				if (abortController) {
					this.agentService.unregisterAbortable(session.id, clientRequestId, abortController);
				}
			}
		});
	}

	/**
	 * 文风已删除（行缺失）或已被作者下架：视为「会话引用了不存在的文风」，
	 * 清空 dialogueStyleId 使会话回到未选择文风状态，避免每次发送都撞同一错误。
	 * 只清 dialogueStyleId：plazaStatsDialogueStyleId 是历史统计快照不清；
	 * where 带上当前值做乐观判据，与并发修改文风互不覆盖。
	 */
	private async reapDeadDialogueStyle(sessionId: string, deadStyleId: string): Promise<void> {
		await this.agentSessionsRepository.createQueryBuilder()
			.update()
			.set({ dialogueStyleId: null })
			.where('id = :id AND "dialogueStyleId" = :deadStyleId', { id: sessionId, deadStyleId })
			.execute();
	}
}
