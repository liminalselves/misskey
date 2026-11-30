/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MiAgentSession } from '@/models/AgentSession.js';
import type { MiAgentMessage } from '@/models/AgentMessage.js';
import type { MiAgentProactiveSchedule } from '@/models/AgentProactiveSchedule.js';
import type { MiAgentSessionCompressionSticky } from '@/models/AgentSessionCompressionSticky.js';

/** 会话导出 v7 的唯一构造点：`agents/sessions/export` 与封禁账号数据导出共用，保证两处格式一致。 */
export function buildAgentSessionExportPayload(
	session: MiAgentSession,
	messages: MiAgentMessage[],
	proactiveSchedules: MiAgentProactiveSchedule[],
	compressionStickies: MiAgentSessionCompressionSticky[],
) {
	return {
		format: 'misskey-agent-session-export-v7' as const,
		version: 7 as const,
		sessionId: session.id,
		exportedAt: new Date().toISOString(),
		source: {
			characterId: session.characterId,
			sessionKind: session.sessionKind,
			createdAt: session.createdAt.toISOString(),
		},
		settings: {
			name: session.name,
			dialogueStyleId: session.dialogueStyleId,
			plazaStatsDialogueStyleId: session.plazaStatsDialogueStyleId,
			agentModelId: session.agentModelId,
			agentCompressionModelId: session.agentCompressionModelId,
			agentImageModelId: session.agentImageModelId,
			agentVisionModelId: session.agentVisionModelId,
			agentImageSettings: session.agentImageSettings ?? {},
			agentLongMemoryProvider: session.agentLongMemoryProvider,
			segmentedOutputEnabled: session.segmentedOutputEnabled,
			timeAwarenessEnabled: session.timeAwarenessEnabled,
			randomProactiveEnabled: session.randomProactiveEnabled,
			scheduledProactiveEnabled: session.scheduledProactiveEnabled,
			randomProactiveMinSilenceMinutes: session.randomProactiveMinSilenceMinutes,
			randomProactiveMaxWindowMinutes: session.randomProactiveMaxWindowMinutes,
			randomProactiveDaytimeWeight: session.randomProactiveDaytimeWeight,
			randomProactiveRecencyBias: session.randomProactiveRecencyBias,
			randomProactiveChainLength: session.randomProactiveChainLength,
			ruleOverrides: session.ruleOverrides ?? {},
			stickerEnabled: session.stickerEnabled !== false,
			stickerDisabled: session.stickerDisabled ?? [],
		},
		proactiveSchedules: proactiveSchedules.map(schedule => ({
			sourceId: schedule.id,
			createdAt: schedule.createdAt.toISOString(),
			updatedAt: schedule.updatedAt.toISOString(),
			status: schedule.status,
			description: schedule.description,
			trigger: schedule.trigger,
			nextRunAt: schedule.nextRunAt?.toISOString() ?? null,
			lastRunAt: schedule.lastRunAt?.toISOString() ?? null,
			remainingRuns: schedule.remainingRuns,
		})),
		compressionStickies: compressionStickies.map(sticky => ({
			sourceId: sticky.id,
			createdAt: sticky.createdAt.toISOString(),
			updatedAt: sticky.updatedAt.toISOString(),
			fromMessageId: sticky.fromMessageId,
			toMessageId: sticky.toMessageId,
			summaryText: sticky.summaryText,
			state: sticky.state,
			userOverridden: sticky.userOverridden,
			sourceFingerprint: sticky.sourceFingerprint,
			errorMessage: sticky.errorMessage,
			lastModelId: sticky.lastModelId,
			sortIndex: sticky.sortIndex,
			retryCount: sticky.retryCount,
		})),
		messages: messages.map(message => ({
			sourceId: message.id,
			createdAt: message.createdAt.toISOString(),
			timeTrusted: message.timeTrusted,
			role: message.role,
			content: message.content,
			imageFileId: message.imageFileId,
			imageRecognitionStatus: message.imageRecognitionStatus,
			imageRecognitionDescription: message.imageRecognitionDescription,
			rawContent: message.rawContent,
			proactiveScheduleControlRaw: message.proactiveScheduleControlRaw,
			proactiveScheduleControlError: message.proactiveScheduleControlError,
			isInternal: message.isInternal,
			statsDialogueStyleId: message.statsDialogueStyleId,
			promptTokens: message.promptTokens,
			completionTokens: message.completionTokens,
		})),
	};
}
