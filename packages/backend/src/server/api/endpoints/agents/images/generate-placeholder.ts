/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ms from 'ms';
import { Inject, Injectable } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import type { AgentImageGenerationsRepository, AgentMessagesRepository, AgentSessionsRepository, AgentCharactersRepository, DriveFilesRepository } from '@/models/_.js';
import { DI } from '@/di-symbols.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { AgentImageService, agentImageErrors, getAgentImageErrorDiagnostic, resolveAgentImageTimeouts } from '@/core/AgentImageService.js';
import { AgentExternalAuditService } from '@/core/AgentExternalAuditService.js';
import { GlobalEventService } from '@/core/GlobalEventService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import type { MiAgentImageGeneration } from '@/models/AgentImageGeneration.js';
import type { MiUser } from '@/models/User.js';
import { packAgentImagePlaceholder } from './_pack-placeholder.js';

const noSuchMessageError = {
	message: 'No such message.',
	code: 'NO_SUCH_AGENT_MESSAGE',
	id: 'a44266f8-a65b-4147-95f9-c42ef7a963c7',
};

const noSuchPlaceholderError = {
	message: 'No such image placeholder.',
	code: 'NO_SUCH_AGENT_IMAGE_PLACEHOLDER',
	id: 'dbb305d5-98c9-47bd-a97a-ddb8a5f6c278',
};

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
			id: { type: 'string', format: 'misskey:id' },
			messageId: { type: 'string', format: 'misskey:id' },
			placeholderIndex: { type: 'integer' },
			status: { type: 'string' },
			fileId: { type: 'string', nullable: true },
			url: { type: 'string', nullable: true },
			file: { type: 'object', nullable: true, ref: 'DriveFile' },
			errorCode: { type: 'string', nullable: true },
			errorMessage: { type: 'string', nullable: true },
			tag: { type: 'string' },
			size: { type: 'string' },
			isBlocked: { type: 'boolean' },
			autoCleanedAt: { type: 'string', format: 'date-time', nullable: true },
			autoCleanedReason: { type: 'string', nullable: true },
		},
	},
	errors: {
		promptAuditBlocked: {
			message: 'Image prompt was blocked by safety audit.',
			code: 'AGENT_IMAGE_PROMPT_AUDIT_BLOCKED',
			id: '2f29502c-2b55-43f9-b044-16c9d2b5c4d2',
			kind: 'permission',
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		sessionId: { type: 'string', format: 'misskey:id' },
		messageId: { type: 'string', format: 'misskey:id' },
		placeholderIndex: { type: 'integer', minimum: 0, maximum: 99 },
		regenerate: { type: 'boolean', default: false },
		regenerationOfId: { type: 'string', nullable: true, format: 'misskey:id' },
		async: { type: 'boolean', default: false },
		tagOverride: { type: 'string', nullable: true, minLength: 1, maxLength: 4000 },
		sizeOverride: { type: 'string', nullable: true, enum: ['portrait', 'landscape', 'square', null] },
	},
	required: ['sessionId', 'messageId', 'placeholderIndex'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		@Inject(DI.agentImageGenerationsRepository)
		private agentImageGenerationsRepository: AgentImageGenerationsRepository,

		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		private agentService: AgentService,
		private agentImageService: AgentImageService,
		private agentExternalAuditService: AgentExternalAuditService,
		private globalEventService: GlobalEventService,
		private driveFileEntityService: DriveFileEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const session = await this.agentSessionsRepository.findOneBy({ id: ps.sessionId });
			if (!session || session.userId !== me.id) {
				throw new ApiError({ message: 'No such session.', code: 'NO_SUCH_SESSION', id: '5886f91e-145f-42e8-b202-856356f6810d' });
			}
			const message = await this.agentMessagesRepository.findOneBy({ id: ps.messageId, sessionId: session.id });
			if (!message || message.role !== 'assistant') throw new ApiError(noSuchMessageError);
			const character = await this.agentCharactersRepository.findOneBy({ id: session.characterId });
			if (character) this.agentService.assertAgentUserSessionChatAllowed(character, session);

			const placeholders = this.agentImageService.parseDrawPlaceholders(message.content);
			const placeholder = placeholders[ps.placeholderIndex];
			if (!placeholder) throw new ApiError(noSuchPlaceholderError);

			if (!ps.regenerate) {
				const existing = await this.agentImageGenerationsRepository.findOne({
					where: {
						messageId: message.id,
						placeholderIndex: ps.placeholderIndex,
					},
					order: { createdAt: 'DESC' },
				});
				if (existing) {
					if (ps.async && existing.status === 'generating') {
						return await this.pack(existing);
					}
					const instanceForWait = await this.agentImageService.fetchMetaForImageGeneration();
					const waitMs = resolveAgentImageTimeouts(instanceForWait).staleGenerationMs;
					return await this.pack(await this.waitForExistingGeneration(existing, waitMs));
				}
			}

			const instance = await this.agentImageService.fetchMetaForImageGeneration();
			const imageModel = this.agentImageService.resolveImageModel(instance, session.agentImageModelId);
			if (!imageModel) {
				// 区分「会话保存的模型已下架」与「生图功能关闭」：前者需要用户重新选择模型
				throw new ApiError(session.agentImageModelId ? agentImageErrors.modelUnavailable : agentImageErrors.disabled);
			}

			const effectiveTag = ps.regenerate && typeof ps.tagOverride === 'string' && ps.tagOverride.trim() !== ''
				? ps.tagOverride.trim()
				: placeholder.tag;
			const effectiveSize = ps.regenerate && (ps.sizeOverride === 'portrait' || ps.sizeOverride === 'landscape' || ps.sizeOverride === 'square')
				? ps.sizeOverride
				: placeholder.size;

			// 用户编辑过提示词时必须经过安全外审，避免绕过内容审查
			if (ps.regenerate && typeof ps.tagOverride === 'string' && ps.tagOverride.trim() !== '') {
				const audit = await this.agentExternalAuditService.auditImagePrompt({
					instance,
					user: me,
					session,
					tag: effectiveTag,
				});
				if (audit.blocked) {
					throw new ApiError(meta.errors.promptAuditBlocked, {
						blockCode: audit.blockCode,
						category: audit.category,
						reason: audit.reason,
					});
				}
			}

			let regenerationOfId: MiAgentImageGeneration['id'] | null = null;
			if (ps.regenerate) {
				const source = ps.regenerationOfId
					? await this.agentImageGenerationsRepository.findOneBy({
						id: ps.regenerationOfId,
						sessionId: session.id,
						messageId: message.id,
						placeholderIndex: ps.placeholderIndex,
					})
					: await this.agentImageGenerationsRepository.findOne({
						where: {
							sessionId: session.id,
							messageId: message.id,
							placeholderIndex: ps.placeholderIndex,
						},
						order: { createdAt: 'DESC' },
					});
				regenerationOfId = source?.id ?? null;
			}
			const isInitialGeneration = regenerationOfId == null;
			const now = new Date();
			let row: MiAgentImageGeneration;
			try {
				row = await this.agentImageGenerationsRepository.insertOne({
					id: this.agentService.newId(),
					createdAt: now,
					updatedAt: now,
					userId: me.id,
					sessionId: session.id,
					messageId: message.id,
					characterId: session.characterId,
					dialogueStyleId: session.dialogueStyleId,
					placeholderIndex: ps.placeholderIndex,
					tag: effectiveTag,
					size: effectiveSize,
					provider: imageModel.provider,
					imageModelId: imageModel.id,
					status: 'generating',
					fileId: null,
					url: null,
					errorCode: null,
					errorMessage: null,
					cost: 0,
					regenerationOfId,
					isBlocked: false,
					blockedReason: null,
					blockedByUserId: null,
					blockedAt: null,
				});
			} catch (err) {
				if (isInitialGeneration && this.isUniqueViolation(err)) {
					const existing = await this.agentImageGenerationsRepository.findOne({
						where: {
							messageId: message.id,
							placeholderIndex: ps.placeholderIndex,
						},
						order: { createdAt: 'DESC' },
					});
					if (existing) {
						if (ps.async && existing.status === 'generating') {
							return await this.pack(existing);
						}
						const waitMs = resolveAgentImageTimeouts(instance).staleGenerationMs;
						return await this.pack(await this.waitForExistingGeneration(existing, waitMs));
					}
				}
				if (this.isForeignKeyViolation(err)) {
					throw new ApiError(noSuchMessageError);
				}
				throw err;
			}

			let referenceImageFileIds: string[] | undefined;
			if (character && session.sessionKind === 'community') {
				const snap = await this.agentService.resolvePublishedCharacterSnapshot(character);
				referenceImageFileIds = snap
					? (snap.referenceImageFileIds !== undefined
						? snap.referenceImageFileIds
						: (Array.isArray(character.referenceImageFileIds) ? character.referenceImageFileIds : character.referenceImageFileId ? [character.referenceImageFileId] : []))
					: [];
			}

			const runTask = this.runGeneration({
				row,
				user: me,
				sessionId: session.id,
				characterId: session.characterId,
				dialogueStyleId: session.dialogueStyleId,
				referenceImageFileIds,
				usePublishedSnapshot: session.sessionKind === 'community',
				tag: effectiveTag,
				size: effectiveSize,
				imageModelId: imageModel.id,
				imageSettings: session.agentImageSettings ?? null,
			});

			if (ps.async) {
				this.emitUpdated(row);
				void runTask.catch(() => { /* 错误已在 runGeneration 内落库并广播 */ });
				return await this.pack(row);
			}

			const finalRow = await runTask;
			return await this.pack(finalRow);
		});
	}

	private async runGeneration(params: {
		row: MiAgentImageGeneration;
		user: MiUser;
		sessionId: string;
		characterId: string | null;
		dialogueStyleId: string | null;
		referenceImageFileIds?: string[];
		usePublishedSnapshot: boolean;
		tag: string;
		size: 'portrait' | 'landscape' | 'square';
		imageModelId: string;
		imageSettings: Record<string, unknown> | null;
	}): Promise<MiAgentImageGeneration> {
		const { row } = params;
		try {
			const generated = await this.agentImageService.generateToDrive({
				user: params.user,
				generationId: row.id,
				sessionId: params.sessionId,
				characterId: params.characterId,
				dialogueStyleId: params.dialogueStyleId,
				referenceImageFileIds: params.referenceImageFileIds,
				usePublishedSnapshot: params.usePublishedSnapshot,
				tag: params.tag,
				size: params.size,
				imageModelId: params.imageModelId,
				imageSettings: params.imageSettings,
				insertMessage: false,
			});
			const now = new Date();
			const updateResult = await this.agentImageGenerationsRepository.update(
				{ id: row.id, status: 'generating' },
				{
					status: 'succeeded',
					fileId: generated.fileId,
					url: generated.url,
					cost: generated.cost,
					errorCode: null,
					errorMessage: null,
					updatedAt: now,
				},
			);
			const updated = (updateResult.affected ?? 0) > 0
				? Object.assign(row, {
					status: 'succeeded' as const,
					fileId: generated.fileId,
					url: generated.url,
					cost: generated.cost,
					errorCode: null,
					errorMessage: null,
					updatedAt: now,
				})
				: await this.agentImageGenerationsRepository.findOneBy({ id: row.id }) ?? row;
			this.emitUpdated(updated);
			return updated;
		} catch (err) {
			const errorCode = err instanceof ApiError ? err.code : 'AGENT_IMAGE_FAILED';
			const errorMessage = getAgentImageErrorDiagnostic(err);
			const now = new Date();
			// 条件更新：若期间已被用户取消（status 已变），不覆盖取消状态
			await this.agentImageGenerationsRepository.update(
				{ id: row.id, status: 'generating' },
				{
					status: 'failed',
					errorCode,
					errorMessage,
					updatedAt: now,
				},
			);
			const updated = await this.agentImageGenerationsRepository.findOneBy({ id: row.id }) ?? Object.assign(row, {
				status: 'failed' as const,
				errorCode,
				errorMessage,
				updatedAt: now,
			});
			this.emitUpdated(updated);
			return updated;
		}
	}

	private emitUpdated(row: MiAgentImageGeneration): void {
		this.globalEventService.publishMainStream(row.userId, 'agentImageGenerationUpdated', {
			sessionId: row.sessionId,
			messageId: row.messageId,
			placeholderIndex: row.placeholderIndex,
			generationId: row.id,
			status: row.status,
		});
	}

	private isUniqueViolation(err: unknown): boolean {
		return err instanceof QueryFailedError && (err.driverError as { code?: string } | undefined)?.code === '23505';
	}

	private isForeignKeyViolation(err: unknown): boolean {
		return err instanceof QueryFailedError && (err.driverError as { code?: string } | undefined)?.code === '23503';
	}

	private async waitForExistingGeneration(row: MiAgentImageGeneration, waitMs: number): Promise<MiAgentImageGeneration> {
		const deadline = Date.now() + waitMs;
		let current = row;
		while (current.status === 'generating' && Date.now() < deadline) {
			await new Promise(resolve => setTimeout(resolve, 1000));
			current = await this.agentImageGenerationsRepository.findOneBy({ id: row.id }) ?? current;
		}
		if (current.status !== 'generating') return current;

		await this.agentImageGenerationsRepository.update(
			{ id: current.id, status: 'generating' },
			{
				status: 'failed',
				errorCode: 'AGENT_IMAGE_GENERATION_INTERRUPTED',
				errorMessage: null,
				updatedAt: new Date(),
			},
		);
		const updated = await this.agentImageGenerationsRepository.findOneBy({ id: current.id }) ?? {
			...current,
			status: 'failed' as const,
			errorCode: 'AGENT_IMAGE_GENERATION_INTERRUPTED',
			errorMessage: null,
		};
		this.emitUpdated(updated);
		return updated;
	}

	private async pack(row: MiAgentImageGeneration) {
		const packed = await packAgentImagePlaceholder(row, this.driveFilesRepository, this.driveFileEntityService);
		if (!packed) throw new ApiError(noSuchMessageError);
		return packed;
	}
}
