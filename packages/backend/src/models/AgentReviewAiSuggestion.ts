/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type AgentReviewAiSuggestionStatus = 'pending' | 'completed' | 'failed';
export type AgentReviewAiRecommendation = 'approve_suggested' | 'caution' | 'reject_suggested';
export type AgentReviewAiRiskLevel = 'low' | 'medium' | 'high';

export type AgentReviewAiSuggestion = {
	/** 运行中任务的接管期限（毫秒时间戳）；排队中的自动初审尚未占用执行权。 */
	pendingUntil?: number;
	status: AgentReviewAiSuggestionStatus;
	draftRevision: number;
	recommendation: AgentReviewAiRecommendation | null;
	riskLevel: AgentReviewAiRiskLevel | null;
	summary: string | null;
	matchedRules: string[];
	modelId: string | null;
	modelName: string | null;
	provider: string | null;
	errorMessage: string | null;
	reviewedAt: string | null;
};
