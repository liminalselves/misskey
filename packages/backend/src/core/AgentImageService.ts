/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { Inject, Injectable } from '@nestjs/common';
import Redis from 'ioredis';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { IdService } from '@/core/IdService.js';
import { DriveService } from '@/core/DriveService.js';
import { MetaService } from '@/core/MetaService.js';
import { AgentModelUsageService } from '@/core/AgentModelUsageService.js';
import { RoleService } from '@/core/RoleService.js';
import { DriveFileEntityService } from '@/core/entities/DriveFileEntityService.js';
import type { MiAgentImageDefaultParams, MiAgentImageModel, MiAgentImageToken, MiMeta } from '@/models/Meta.js';
import type { MiUser } from '@/models/User.js';
import { MiDriveFolder } from '@/models/DriveFolder.js';
import type { AgentCharactersRepository, AgentImageGenerationsRepository, DriveFilesRepository, DriveFoldersRepository, UserProfilesRepository } from '@/models/_.js';
import { ApiError } from '@/server/api/error.js';
import { IdentifiableError } from '@/misc/identifiable-error.js';
import { assertSafeLlmHttpsUrl, describeUnsafeLlmUrlReason, UnsafeLlmUrlError } from '@/misc/validate-llm-endpoint-url.js';
import { readBodyWithLimit, UpstreamBodyTooLargeError } from '@/misc/read-body-with-limit.js';
import { getEffectiveImageModels, normalizeImageParams } from '@/misc/agent-image-models.js';
import { normalizeAgentLlmApiKeys } from '@/misc/agent-llm-models.js';
import { rotateAgentLlmApiKeys } from '@/core/AgentService.js';
import { getAgentImagePreset } from './agent-image-presets.js';
import { resolveAgentImageNegativePrompt } from './agent-image-defaults.js';
import {
	getAgentImageProviderDefinition,
	type AgentImageResult,
	type AgentImageSize,
	type AgentReferenceImage,
} from './agent-image-providers.js';

export {
	agentImageProviderIds,
	buildOpenAiChatImageGenerationRequest,
	buildOpenAiChatImageGenerationRequestInit,
	buildOpenAiImageGenerationRequest,
	buildOpenAiImageGenerationRequestInit,
	buildQwenImageGenerationRequest,
	buildQwenImageGenerationRequestInit,
	buildSenseNovaImageEditRequest,
	buildSenseNovaImageGenerationRequest,
	buildSenseNovaImageRequestInit,
	buildTiptotipImageGenerationRequest,
	buildTiptotipImageGenerationRequestInit,
	getAgentImageProviderDefinition,
	openAiImageSize,
	parseOpenAiChatImageResult,
	parseOpenAiImageResult,
	parseQwenImageResult,
	qwenImageSize,
	senseNovaImageSize,
	tiptotipImageResolution,
} from './agent-image-providers.js';
export type { AgentImageProviderCapabilities, AgentImageResult, AgentImageSize, AgentReferenceImage } from './agent-image-providers.js';

export type AgentDrawRequest = {
	tag: string;
	size: AgentImageSize;
};

type FetchImageParams = {
	user: MiUser;
	instance: MiMeta;
	imageModel: MiAgentImageModel;
	token?: MiAgentImageToken;
	tag: string;
	size: AgentImageSize;
	imageSettings?: Record<string, unknown> | null;
	referenceImages?: AgentReferenceImage[];
	deadlineMs: number;
	downloadTimeoutMs: number;
	signal?: AbortSignal;
};

const AGENT_DRAW_RE = /\[\[agent_draw(?:\s+size=(portrait|landscape|square))?\s+tag=([\s\S]*?)\]\]/g;

// 宽松匹配 [[agent_draw ...]]（含缺参/畸形变体），用于生图关闭时的输出过滤
const AGENT_DRAW_ANY_RE = /\[\[agent_draw\b[\s\S]*?\]\]/iu;
const AGENT_DRAW_ANY_RE_G = /\[\[agent_draw\b[\s\S]*?\]\]/giu;

export const agentImageErrors = {
	disabled: {
		message: 'Agent image generation is disabled.',
		code: 'AGENT_IMAGE_DISABLED',
		id: '0e7c38a8-7b74-41a1-97a6-4f25155c8bd2',
	},
	modelUnavailable: {
		message: 'The image model selected for this session is no longer available. Please choose another model.',
		code: 'AGENT_IMAGE_MODEL_UNAVAILABLE',
		id: 'b5a3f4ae-61c2-4f9d-8a30-4f0c4bfa5638',
		kind: 'client' as const,
		httpStatusCode: 400,
	},
	notConfigured: {
		message: 'Agent image generation is not configured.',
		code: 'AGENT_IMAGE_NOT_CONFIGURED',
		id: '54c41eaa-0994-45b7-a5b9-4df5c6c944aa',
	},
	insufficientCredit: {
		message: 'Insufficient agent credit for image generation.',
		code: 'AGENT_IMAGE_INSUFFICIENT_CREDIT',
		id: 'b21eec6d-77f7-4461-b26c-a8b37f735f3c',
		httpStatusCode: 402,
	},
	upstreamFailed: {
		message: 'Upstream image generation failed.',
		code: 'AGENT_IMAGE_UPSTREAM_FAILED',
		id: 'fd9f54ea-fd79-4f56-9db2-ff97f8920a62',
	},
	timeout: {
		message: 'Image generation timed out.',
		code: 'AGENT_IMAGE_TIMEOUT',
		id: 'e34b7419-28b4-46be-8e2f-89a397c5220a',
		httpStatusCode: 504,
	},
	rateLimited: {
		message: 'Image generation service is rate limited. Please retry later.',
		code: 'AGENT_IMAGE_RATE_LIMITED',
		id: 'c42d9e77-4f86-49a4-a340-4ef3b56bc60b',
		httpStatusCode: 429,
	},
	contentBlocked: {
		message: 'Image generation prompt or output was blocked by upstream safety filters.',
		code: 'AGENT_IMAGE_CONTENT_BLOCKED',
		id: '91b4a6ce-32d9-4f63-91f0-a2f2e7799c03',
		kind: 'client' as const,
		httpStatusCode: 400,
	},
	cancelled: {
		message: 'Image generation was cancelled.',
		code: 'AGENT_IMAGE_CANCELLED',
		id: '16a7fd55-73e0-446d-a490-0db0f485e6a1',
		kind: 'client' as const,
		httpStatusCode: 400,
	},
	noFreeDriveSpace: {
		message: 'Cannot save generated image because your Drive has no free space.',
		code: 'AGENT_IMAGE_NO_FREE_DRIVE_SPACE',
		id: '58b7fb72-2228-41e5-9f7d-b59bcd4a1e2f',
	},
	maxFileSizeExceeded: {
		message: 'Cannot save generated image because it exceeds the maximum file size.',
		code: 'AGENT_IMAGE_MAX_FILE_SIZE_EXCEEDED',
		id: 'a113e6b4-4742-4505-9f84-006b5e4800c2',
		httpStatusCode: 413,
	},
	unallowedFileType: {
		message: 'Cannot save generated image because its file type is not allowed.',
		code: 'AGENT_IMAGE_UNALLOWED_FILE_TYPE',
		id: '3562e0fb-dcf7-42bc-bb2d-c641bca6a6b9',
	},
} as const;

const NON_RETRIABLE_GENERATION_ERROR_CODES = new Set<string>([
	agentImageErrors.noFreeDriveSpace.code,
	agentImageErrors.maxFileSizeExceeded.code,
	agentImageErrors.unallowedFileType.code,
	agentImageErrors.contentBlocked.code,
	agentImageErrors.cancelled.code,
]);

const RETRIABLE_UPSTREAM_ERROR_CODES = new Set<string>([
	agentImageErrors.upstreamFailed.code,
	agentImageErrors.timeout.code,
	agentImageErrors.rateLimited.code,
]);

const AGENT_IMAGE_DIAGNOSTIC_MAX_LENGTH = 600;
/** 默认全局生图请求总超时（秒） */
export const DEFAULT_AGENT_IMAGE_REQUEST_TIMEOUT_SECONDS = 180;
/** 默认全局结果图片下载超时（秒） */
export const DEFAULT_AGENT_IMAGE_DOWNLOAD_TIMEOUT_SECONDS = 60;
/** 僵尸 generating 记录回收缓冲时间（毫秒） */
const STALE_GENERATION_BUFFER_MS = 30_000;
/** 角色参考图下载超时（毫秒） */
const REFERENCE_IMAGE_TIMEOUT_MS = 30_000;
/** 角色参考图缓存参数 */
const REFERENCE_IMAGE_CACHE_TTL_MS = 5 * 60_000;
const REFERENCE_IMAGE_CACHE_MAX_ENTRIES = 64;
const REFERENCE_IMAGE_CACHE_MAX_BYTES = 64 * 1024 * 1024;
/** Aurora 余额查询超时与响应体上限（用户生图请求路径会同步等待余额刷新） */
const TOKEN_BALANCE_TIMEOUT_MS = 15_000;
const TOKEN_BALANCE_BODY_LIMIT_BYTES = 1024 * 1024;
/** 生成图片二进制读取上限（storeGeneratedImage 亦按 20MiB 拒绝） */
const GENERATED_IMAGE_BODY_LIMIT_BYTES = 20 * 1024 * 1024;
/** OpenAI 兼容生图 JSON 响应上限（内含 base64 时约为图片体积的 1.33 倍） */
const OPENAI_IMAGE_JSON_BODY_LIMIT_BYTES = 40 * 1024 * 1024;

export type AgentImageTimeouts = {
	requestTimeoutSeconds: number;
	downloadTimeoutSeconds: number;
	requestTimeoutMs: number;
	downloadTimeoutMs: number;
	staleGenerationMs: number;
};

/** 从全局 Meta 解析生图超时参数，非法或缺失值回退到安全默认值并按区间钳制。 */
export function resolveAgentImageTimeouts(
	meta?: Partial<Pick<MiMeta, 'agentImageRequestTimeoutSeconds' | 'agentImageDownloadTimeoutSeconds'>> | null,
): AgentImageTimeouts {
	const rawRequest = Number(meta?.agentImageRequestTimeoutSeconds);
	const requestTimeoutSeconds = Number.isFinite(rawRequest) && rawRequest > 0
		? Math.max(10, Math.min(600, Math.trunc(rawRequest)))
		: DEFAULT_AGENT_IMAGE_REQUEST_TIMEOUT_SECONDS;
	const rawDownload = Number(meta?.agentImageDownloadTimeoutSeconds);
	const downloadTimeoutSeconds = Number.isFinite(rawDownload) && rawDownload > 0
		? Math.max(5, Math.min(300, Math.trunc(rawDownload)))
		: DEFAULT_AGENT_IMAGE_DOWNLOAD_TIMEOUT_SECONDS;
	const requestTimeoutMs = requestTimeoutSeconds * 1000;
	const downloadTimeoutMs = downloadTimeoutSeconds * 1000;
	return {
		requestTimeoutSeconds,
		downloadTimeoutSeconds,
		requestTimeoutMs,
		downloadTimeoutMs,
		staleGenerationMs: requestTimeoutMs + downloadTimeoutMs + STALE_GENERATION_BUFFER_MS,
	};
}

/** 结合当前用量与阈值判定生图前/落盘时的清理策略，避免常规生图被批量清理拖慢。 */
export function resolveDriveCleanupAction(params: {
	capacityBytes: number;
	usageBytes: number;
	thresholdBytes: number;
	requiredBytes: number;
	mode: 'preflight' | 'store';
}): 'ok' | 'defer' | 'sync' | 'insufficient' {
	const { capacityBytes, usageBytes, thresholdBytes, requiredBytes, mode } = params;
	if (capacityBytes <= 0) return 'insufficient';
	const freeBytes = capacityBytes - usageBytes;
	if (freeBytes >= thresholdBytes && usageBytes + requiredBytes <= capacityBytes) return 'ok';
	if (mode === 'store') {
		return usageBytes + requiredBytes > capacityBytes ? 'sync' : 'defer';
	}
	// preflight：当剩余空间仍足以容纳一张最大上限图片时，改为异步预清理，不阻塞当前上游生图
	const hardFloorBytes = Math.min(thresholdBytes, GENERATED_IMAGE_BODY_LIMIT_BYTES);
	if (usageBytes + requiredBytes <= capacityBytes && freeBytes >= hardFloorBytes) return 'defer';
	return 'sync';
}

type ReferenceImageCacheEntry = {
	value: AgentReferenceImage;
	expiresAt: number;
	size: number;
};

/** 角色参考图有界 TTL LRU 缓存，避免同一角色连续生图重复下载参考图。 */
export class AgentReferenceImageCache {
	private entries = new Map<string, ReferenceImageCacheEntry>();
	private totalBytes = 0;

	constructor(
		private readonly ttlMs = REFERENCE_IMAGE_CACHE_TTL_MS,
		private readonly maxEntries = REFERENCE_IMAGE_CACHE_MAX_ENTRIES,
		private readonly maxBytes = REFERENCE_IMAGE_CACHE_MAX_BYTES,
	) {}

	public get(key: string, now = Date.now()): AgentReferenceImage | null {
		const entry = this.entries.get(key);
		if (!entry) return null;
		if (entry.expiresAt <= now) {
			this.delete(key);
			return null;
		}
		// 刷新 LRU 顺序
		this.entries.delete(key);
		this.entries.set(key, entry);
		return entry.value;
	}

	public set(key: string, value: AgentReferenceImage, now = Date.now()): void {
		const size = value.data.byteLength;
		if (size <= 0 || size > this.maxBytes) return;
		this.delete(key);
		while ((this.entries.size >= this.maxEntries || this.totalBytes + size > this.maxBytes) && this.entries.size > 0) {
			const oldestKey = this.entries.keys().next().value;
			if (oldestKey === undefined) break;
			this.delete(oldestKey);
		}
		this.entries.set(key, { value, expiresAt: now + this.ttlMs, size });
		this.totalBytes += size;
	}

	public delete(key: string): void {
		const entry = this.entries.get(key);
		if (!entry) return;
		this.entries.delete(key);
		this.totalBytes = Math.max(0, this.totalBytes - entry.size);
	}

	public get size(): number {
		return this.entries.size;
	}
}

const CONTENT_BLOCKED_RE = /\b(?:content[_ -]?policy|safety(?:[_ -]?filter|[_ -]?system)?|moderation|policy[_ -]?violation|prohibited[_ -]?content|blocked[_ -]?by|nsfw|inappropriate|copyright|harassment)\b/i;

/** 将上游 HTTP 错误归类为具体的业务错误码，便于前端展示差异化提示与操作按钮。 */
export function classifyAgentImageUpstreamHttpError(status: number, diagnostic: string): ApiError {
	const clean = sanitizeAgentImageDiagnostic(diagnostic);
	if (status === 429) {
		return new ApiError(agentImageErrors.rateLimited, { diagnostic: clean });
	}
	if ((status === 400 || status === 403 || status === 422) && CONTENT_BLOCKED_RE.test(diagnostic)) {
		return new ApiError(agentImageErrors.contentBlocked, { diagnostic: clean });
	}
	return new ApiError(agentImageErrors.upstreamFailed, { diagnostic: clean });
}

function createLinkedAbortController(parentSignal?: AbortSignal): {
	controller: AbortController;
	cleanup: () => void;
} {
	const controller = new AbortController();
	if (!parentSignal) return { controller, cleanup: () => {} };
	if (parentSignal.aborted) {
		controller.abort(parentSignal.reason);
		return { controller, cleanup: () => {} };
	}
	const onAbort = () => controller.abort(parentSignal.reason);
	parentSignal.addEventListener('abort', onAbort, { once: true });
	return {
		controller,
		cleanup: () => parentSignal.removeEventListener('abort', onAbort),
	};
}

function sanitizeAgentImageDiagnostic(raw: string): string {
	const sanitized = raw
		.replace(/(["']?(?:x-api-key|api[_-]?key|authorization)["']?\s*[:=]\s*)(?:Bearer\s+)?["']?[^\s,;"'}]+/gi, '$1[redacted]')
		.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
		.replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
		.replace(/([?&](?:x-api-key|api[_-]?key|authorization)=)[^&#\s]+/gi, '$1[redacted]')
		.replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted URL]')
		.replace(/\s+/g, ' ')
		.trim();
	return sanitized.slice(0, AGENT_IMAGE_DIAGNOSTIC_MAX_LENGTH);
}

function upstreamImageError(diagnostic: string): ApiError {
	return new ApiError(agentImageErrors.upstreamFailed, { diagnostic: sanitizeAgentImageDiagnostic(diagnostic) });
}

export function getAgentImageErrorDiagnostic(err: unknown): string | null {
	if (!(err instanceof ApiError) || typeof err.info?.diagnostic !== 'string') return null;
	const diagnostic = sanitizeAgentImageDiagnostic(err.info.diagnostic);
	return diagnostic === '' ? null : diagnostic;
}

async function describeImageUpstreamHttpError(res: Response): Promise<string> {
	let raw = '';
	try {
		raw = (await readBodyWithLimit(res, 64 * 1024)).toString('utf8');
	} catch {
		raw = '';
	}
	let detail = '';
	if (raw.trim() !== '') {
		try {
			const body = JSON.parse(raw) as { error?: { message?: unknown; code?: unknown }; message?: unknown; detail?: unknown };
			const message = body.error?.message ?? body.message ?? body.detail;
			const providerCode = body.error?.code;
			if (typeof message === 'string') detail = message;
			if (typeof providerCode === 'string' && providerCode.trim() !== '') {
				detail = detail === '' ? providerCode : `${providerCode}: ${detail}`;
			}
		} catch {
			detail = raw;
		}
	}
	return detail.trim() === '' ? `Upstream returned HTTP ${res.status}.` : `Upstream returned HTTP ${res.status}: ${detail}`;
}

/** 上游已成功响应后才发生的失败：不切换 Key，避免同一张图被重复生成计费。 */
const noKeyFailoverErrors = new WeakSet<ApiError>();

/** 标记某个上游失败不再换 Key 重试（供测试与调用方复用同一判定）。 */
export function markAgentImageErrorNoKeyFailover(err: ApiError): ApiError {
	noKeyFailoverErrors.add(err);
	return err;
}

/** 生图模型实际使用的 Key 列表：多 Key 关闭时只取第一项，与对话模型同一口径。 */
export function resolveAgentImageModelApiKeys(imageModel: Pick<MiAgentImageModel, 'apiKey' | 'apiKeys' | 'multiKeyEnabled'>): string[] {
	const keys = normalizeAgentLlmApiKeys(imageModel.apiKeys, imageModel.apiKey) ?? [];
	return imageModel.multiKeyEnabled === true ? keys : keys.slice(0, 1);
}

/**
 * 依次用每个 Key 请求，直到成功。只有可重试上游失败（upstreamFailed/timeout/rateLimited）才切换下一个 Key；
 * 若提供了总截止时间（deadlineMs）或取消信号（signal），耗尽预算或被取消时立即终止，避免多 Key 叠乘超时。
 */
export async function invokeAgentImageApiKeys<T>(
	apiKeys: readonly string[],
	invoke: (apiKey: string, index: number) => Promise<T>,
	options?: { deadlineMs?: number; signal?: AbortSignal; now?: () => number },
): Promise<T> {
	const diagnostics: string[] = [];
	let lastError: ApiError | null = null;
	const now = options?.now ?? Date.now;
	for (const [index, apiKey] of apiKeys.entries()) {
		if (options?.signal?.aborted) {
			throw new ApiError(agentImageErrors.cancelled);
		}
		if (options?.deadlineMs != null && index > 0 && now() >= options.deadlineMs) {
			const timeoutErr = new ApiError(agentImageErrors.timeout, {
				diagnostic: sanitizeAgentImageDiagnostic(`Image generation time budget exhausted after ${diagnostics.length} key attempt(s). ${diagnostics.join(' ')}`),
			});
			throw timeoutErr;
		}
		try {
			return await invoke(apiKey, index);
		} catch (err) {
			if (
				!(err instanceof ApiError)
				|| !RETRIABLE_UPSTREAM_ERROR_CODES.has(err.code)
				|| noKeyFailoverErrors.has(err)
			) throw err;
			lastError = err;
			const diagnostic = typeof err.info?.diagnostic === 'string' ? err.info.diagnostic : 'Unknown upstream error.';
			diagnostics.push(`[Key ${index + 1}] ${diagnostic}`);
		}
	}
	if (lastError == null) throw new ApiError(agentImageErrors.notConfigured);
	if (diagnostics.length === 1) throw lastError;
	if (lastError.code === agentImageErrors.rateLimited.code) {
		throw new ApiError(agentImageErrors.rateLimited, {
			diagnostic: sanitizeAgentImageDiagnostic(`All ${diagnostics.length} API keys failed. ${diagnostics.join(' ')}`),
		});
	}
	if (lastError.code === agentImageErrors.timeout.code) {
		throw new ApiError(agentImageErrors.timeout, {
			diagnostic: sanitizeAgentImageDiagnostic(`All ${diagnostics.length} API keys failed. ${diagnostics.join(' ')}`),
		});
	}
	throw upstreamImageError(`All ${diagnostics.length} API keys failed. ${diagnostics.join(' ')}`);
}

function makeImageRequestFailureError(
	err: unknown,
	opts: { timedOut: boolean; cancelled: boolean; timeoutSeconds: number; phase: 'generation' | 'download' },
): ApiError {
	if (opts.cancelled) {
		return new ApiError(agentImageErrors.cancelled);
	}
	if (opts.timedOut) {
		const label = opts.phase === 'download' ? 'Image download' : 'Upstream request';
		return new ApiError(agentImageErrors.timeout, {
			diagnostic: sanitizeAgentImageDiagnostic(`${label} timed out after ${opts.timeoutSeconds} seconds.`),
		});
	}
	const message = err instanceof Error ? err.message : 'Unknown network error.';
	const label = opts.phase === 'download' ? 'Image download' : 'Upstream request';
	return upstreamImageError(`${label} failed: ${message}`);
}

export function isValidBase64ImageData(value: string): boolean {
	if (value.length === 0 || value.length % 4 !== 0) return false;
	let padding = 0;
	if (value.endsWith('==')) padding = 2;
	else if (value.endsWith('=')) padding = 1;
	const contentLength = value.length - padding;
	for (let i = 0; i < contentLength; i++) {
		const code = value.charCodeAt(i);
		const valid = (code >= 48 && code <= 57)
			|| (code >= 65 && code <= 90)
			|| (code >= 97 && code <= 122)
			|| code === 43
			|| code === 47;
		if (!valid) return false;
	}
	for (let i = contentLength; i < value.length; i++) {
		if (value.charCodeAt(i) !== 61) return false;
	}
	return true;
}

function normalizeSize(size: string | null | undefined): AgentImageSize {
	return size === 'landscape' || size === 'square' || size === 'portrait' ? size : 'portrait';
}

function safeNumber(v: unknown, fallback: number, min: number, max: number): number {
	const n = Number(v);
	if (!Number.isFinite(n)) return fallback;
	return Math.max(min, Math.min(max, n));
}

function contentTypeExt(contentType: string | null): string {
	const mime = (contentType ?? '').split(';')[0]?.trim().toLowerCase();
	if (mime === 'image/jpeg') return 'jpg';
	if (mime === 'image/webp') return 'webp';
	if (mime === 'image/gif') return 'gif';
	return 'png';
}

function maskToken(token: string): string {
	if (token.length <= 12) return '********';
	return `${token.slice(0, 8)}****${token.slice(-4)}`;
}

function normalizeImageSettings(raw: unknown): MiAgentImageDefaultParams & { artistPresetId?: string | null } {
	return raw != null && typeof raw === 'object' ? raw as MiAgentImageDefaultParams & { artistPresetId?: string | null } : {};
}

@Injectable()
export class AgentImageService {
	private readonly activeGenerations = new Map<string, AbortController>();
	private readonly pendingPreCleanups = new Set<string>();
	private readonly referenceImageCache = new AgentReferenceImageCache();

	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.driveFoldersRepository)
		private driveFoldersRepository: DriveFoldersRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		@Inject(DI.agentImageGenerationsRepository)
		private agentImageGenerationsRepository: AgentImageGenerationsRepository,

		@Inject(DI.agentCharactersRepository)
		private agentCharactersRepository: AgentCharactersRepository,

		private idService: IdService,
		private driveService: DriveService,
		private driveFileEntityService: DriveFileEntityService,
		private metaService: MetaService,
		private roleService: RoleService,
		private agentModelUsageService: AgentModelUsageService,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,
	) {}

	@bindThis
	public async fetchMetaForImageGeneration(): Promise<MiMeta> {
		return await this.metaService.fetch(true);
	}

	@bindThis
	public listAvailableImageModels(instance: MiMeta, includeDisabled = false): MiAgentImageModel[] {
		return getEffectiveImageModels(instance, includeDisabled);
	}

	@bindThis
	public resolveImageModel(instance: MiMeta, modelId: string | null | undefined): MiAgentImageModel | null {
		if (modelId == null || modelId.trim() === '') return null;
		return this.listAvailableImageModels(instance).find(m => m.id === modelId.trim()) ?? null;
	}

	@bindThis
	public parseDrawPlaceholders(text: string): AgentDrawRequest[] {
		const out: AgentDrawRequest[] = [];
		for (const m of text.matchAll(AGENT_DRAW_RE)) {
			const tag = (m[2] ?? '').trim().replace(/\s+/g, ' ');
			if (tag.length === 0) continue;
			out.push({ size: normalizeSize(m[1]), tag: tag.slice(0, 4000) });
		}
		return out;
	}

	/**
	 * 生图关闭（会话生图模型为「无」）时，从最新回复中整体移除 [[agent_draw ...]] 占位符。
	 * 历史上下文中残留的占位符会诱导模型在协议未注入时仍输出生图标记；
	 * 仅用于落库前过滤本次输出，历史消息不受影响。
	 */
	@bindThis
	public stripDrawPlaceholders(text: string): string {
		if (!text) return text;
		if (!AGENT_DRAW_ANY_RE.test(text)) return text;
		return text
			// 独占一行的占位符连同整行（含换行）移除，避免留下空行
			.replace(/^[ \t]*\[\[agent_draw\b[\s\S]*?\]\][ \t]*\r?\n?/gimu, '')
			.replace(AGENT_DRAW_ANY_RE_G, '')
			.replace(/\n{3,}/gu, '\n\n')
			.trim();
	}

	@bindThis
	public async refreshTokenBalances(instance?: MiMeta): Promise<MiAgentImageToken[]> {
		const meta = instance ?? await this.metaService.fetch(true);
		const tokens = this.normalizeTokens(meta.agentImageTokens);
		// 并行刷新：单个 token 的端点挂起时 15s 超时兜底，串行会把最坏等待叠乘
		const next = await Promise.all(tokens.map(token => token.enabled ? this.refreshOneToken(meta, token) : Promise.resolve(token)));
		await this.metaService.update({ agentImageTokens: next });
		return next;
	}

	@bindThis
	public async testToken(rawToken: string): Promise<MiAgentImageToken> {
		const meta = await this.metaService.fetch(true);
		return await this.refreshOneToken(meta, {
			id: this.idService.gen(),
			token: rawToken.trim(),
			enabled: true,
			sortOrder: 0,
		});
	}

	private async refreshOneToken(meta: MiMeta, token: MiAgentImageToken): Promise<MiAgentImageToken> {
		const url = new URL('/api/points', this.safeBaseUrl(meta.agentImageBaseUrl));
		const ac = new AbortController();
		const timeout = setTimeout(() => ac.abort(), TOKEN_BALANCE_TIMEOUT_MS);
		try {
			const res = await fetch(url, {
				method: 'GET',
				redirect: 'error',
				headers: { Authorization: `Bearer ${token.token}` },
				signal: ac.signal,
			});
			if (!res.ok) {
				return {
					...token,
					points: null,
					lastCheckedAt: new Date().toISOString(),
					lastError: `HTTP ${res.status}`,
				};
			}
			const json = JSON.parse((await readBodyWithLimit(res, TOKEN_BALANCE_BODY_LIMIT_BYTES)).toString('utf8')) as { points?: unknown; last_used_at?: unknown };
			return {
				...token,
				points: typeof json.points === 'number' ? json.points : null,
				lastUsedAt: typeof json.last_used_at === 'string' ? json.last_used_at : token.lastUsedAt ?? null,
				lastCheckedAt: new Date().toISOString(),
				lastError: null,
			};
		} catch (err) {
			return {
				...token,
				points: null,
				lastCheckedAt: new Date().toISOString(),
				lastError: err instanceof Error ? err.message.slice(0, 200) : 'request failed',
			};
		} finally {
			clearTimeout(timeout);
		}
	}

	private normalizeTokens(tokens: MiAgentImageToken[] | null | undefined): MiAgentImageToken[] {
		return Array.isArray(tokens)
			? tokens
				.filter(t => typeof t?.token === 'string' && t.token.trim().length > 0)
				.map((t, i) => ({
					id: typeof t.id === 'string' && t.id ? t.id : this.idService.gen(),
					token: t.token.trim(),
					name: typeof t.name === 'string' ? t.name : null,
					enabled: t.enabled !== false,
					sortOrder: Number.isFinite(Number(t.sortOrder)) ? Number(t.sortOrder) : i,
					points: typeof t.points === 'number' ? t.points : null,
					lastUsedAt: typeof t.lastUsedAt === 'string' ? t.lastUsedAt : null,
					lastCheckedAt: typeof t.lastCheckedAt === 'string' ? t.lastCheckedAt : null,
					lastError: typeof t.lastError === 'string' ? t.lastError : null,
				}))
				.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
			: [];
	}

	@bindThis
	public publicTokenMeta(tokens: MiAgentImageToken[]): Array<Omit<MiAgentImageToken, 'token'> & { tokenMasked: string }> {
		return this.normalizeTokens(tokens).map(t => {
			const { token, ...rest } = t;
			return { ...rest, tokenMasked: maskToken(token) };
		});
	}

	private async pickTokenCandidates(instance: MiMeta): Promise<MiAgentImageToken[]> {
		let tokens = this.normalizeTokens(instance.agentImageTokens);
		if (tokens.length === 0) return [];
		const minPoints = Math.max(0, Number(instance.agentImageTokenMinPoints) || 0);
		const ttlMs = Math.max(0, Number(instance.agentImageTokenBalanceTtlSeconds) || 300) * 1000;
		const now = Date.now();
		const usable = tokens.filter(t => {
			if (!t.enabled) return false;
			if (typeof t.points === 'number' && t.points < minPoints) return false;
			if (!t.lastCheckedAt) return true;
			return now - new Date(t.lastCheckedAt).getTime() <= ttlMs;
		});
		if (usable.length > 0) return usable;

		tokens = await this.refreshTokenBalances(instance);
		return tokens.filter(t => t.enabled !== false && (typeof t.points !== 'number' || t.points >= minPoints));
	}

	@bindThis
	public cancelGeneration(generationId: string): boolean {
		const controller = this.activeGenerations.get(generationId);
		if (!controller) return false;
		controller.abort(new Error('cancelled'));
		this.activeGenerations.delete(generationId);
		return true;
	}

	@bindThis
	public async generateToDrive(params: {
		user: MiUser;
		generationId?: string | null;
		sessionId?: string | null;
		characterId?: string | null;
		dialogueStyleId?: string | null;
		referenceImageFileIds?: readonly string[] | null;
		usePublishedSnapshot?: boolean;
		tag: string;
		size: AgentImageSize;
		imageModelId?: string | null;
		imageSettings?: Record<string, unknown> | null;
		insertMessage?: boolean;
		signal?: AbortSignal;
	}): Promise<{ url: string; fileId: string; cost: number }> {
		const instance = await this.metaService.fetch(true);
		const timeouts = resolveAgentImageTimeouts(instance);
		const imageModel = this.resolveImageModel(instance, params.imageModelId);
		if (!imageModel) {
			// 区分「会话保存的模型已下架」与「生图功能关闭」：前者需要用户重新选择模型
			throw new ApiError(params.imageModelId ? agentImageErrors.modelUnavailable : agentImageErrors.disabled);
		}
		const cost = Math.max(0, Number(imageModel.costPerCall ?? instance.agentImageCostPerCall) || 0);
		if (cost > 0 && !await this.agentModelUsageService.hasFreeQuotaRemaining(params.user.id, imageModel.id, instance)) {
			const profile = await this.userProfilesRepository.findOneBy({ userId: params.user.id });
			if ((profile?.agentCreditBalance ?? 0) < cost) throw new ApiError(agentImageErrors.insufficientCredit);
		}
		await this.ensureAgentImageDriveSpace(params.user, 0, 'preflight');

		const { controller: genController, cleanup: cleanupLink } = createLinkedAbortController(params.signal);
		const trackedGenerationId = params.generationId?.trim() || null;
		if (trackedGenerationId) {
			this.activeGenerations.set(trackedGenerationId, genController);
		}

		const usageLog = await this.agentModelUsageService.startLog({
			userId: params.user.id,
			sessionId: params.sessionId ?? null,
			characterId: params.characterId ?? null,
			dialogueStyleId: params.dialogueStyleId ?? null,
			modelId: imageModel.id,
			modelApiName: imageModel.apiModelName ?? instance.agentImageDefaultModel,
			usageKind: 'image_generation',
		});
		const referenceImages = imageModel.supportsReferenceImage === true
			? await this.resolveCharacterReferenceImages(params.characterId, {
				referenceImageFileIds: params.referenceImageFileIds,
				usePublishedSnapshot: params.usePublishedSnapshot,
			})
			: [];

		const deadlineMs = Date.now() + timeouts.requestTimeoutMs;
		try {
			if (genController.signal.aborted) throw new ApiError(agentImageErrors.cancelled);
			let file: Awaited<ReturnType<AgentImageService['fetchAndStoreImage']>> | null = null;
			if (imageModel.provider === 'aurora') {
				const tokens = await this.pickTokenCandidates(instance);
				if (tokens.length === 0) throw new ApiError(agentImageErrors.notConfigured);
				let lastError: unknown = null;
				for (const [index, token] of tokens.entries()) {
					if (genController.signal.aborted) throw new ApiError(agentImageErrors.cancelled);
					if (index > 0 && Date.now() >= deadlineMs) {
						throw new ApiError(agentImageErrors.timeout, {
							diagnostic: sanitizeAgentImageDiagnostic(`Image generation time budget of ${timeouts.requestTimeoutSeconds} seconds exhausted across ${index} token attempt(s).`),
						});
					}
					try {
						file = await this.fetchAndStoreImage({
							...params,
							instance,
							imageModel,
							token,
							deadlineMs,
							downloadTimeoutMs: timeouts.downloadTimeoutMs,
							signal: genController.signal,
						});
						break;
					} catch (err) {
						if (err instanceof ApiError && NON_RETRIABLE_GENERATION_ERROR_CODES.has(err.code)) throw err;
						lastError = err;
					}
				}
				if (!file) {
					if (lastError instanceof ApiError) throw lastError;
					throw new ApiError(agentImageErrors.upstreamFailed);
				}
			} else {
				file = await this.fetchAndStoreImage({
					...params,
					instance,
					imageModel,
					referenceImages,
					deadlineMs,
					downloadTimeoutMs: timeouts.downloadTimeoutMs,
					signal: genController.signal,
				});
			}
			await this.agentModelUsageService.finishLog(usageLog, instance, { status: 'success', costOverride: cost });
			const url = file.webpublicUrl ?? file.url;
			return { url, fileId: file.id, cost };
		} catch (err) {
			await this.agentModelUsageService.finishLog(usageLog, instance, {
				status: 'failed',
				errorCode: err instanceof ApiError ? err.code : 'AGENT_IMAGE_FAILED',
			});
			if (err instanceof ApiError) throw err;
			throw new ApiError(agentImageErrors.upstreamFailed);
		} finally {
			cleanupLink();
			if (trackedGenerationId && this.activeGenerations.get(trackedGenerationId) === genController) {
				this.activeGenerations.delete(trackedGenerationId);
			}
		}
	}

	private schedulePreCleanup(user: MiUser, targetFreeBytes: number, capacityBytes: number): void {
		if (this.pendingPreCleanups.has(user.id)) return;
		this.pendingPreCleanups.add(user.id);
		void this.cleanupOldAgentImages(user, targetFreeBytes, capacityBytes)
			.catch(() => { /* 异步预清理失败不阻塞已完成生图，下次生图会重试 */ })
			.finally(() => {
				this.pendingPreCleanups.delete(user.id);
			});
	}

	private async ensureAgentImageDriveSpace(user: MiUser, requiredBytes = 0, mode: 'preflight' | 'store' = 'store'): Promise<void> {
		if (await this.roleService.isModerator(user)) return;

		const policies = await this.roleService.getUserPolicies(user.id);
		const capacity = Math.max(0, 1024 * 1024 * policies.agentImageDriveCapacityMb);
		const threshold = Math.max(0, 1024 * 1024 * policies.agentImageDriveCleanupThresholdMb);
		const target = Math.max(threshold, 1024 * 1024 * policies.agentImageDriveCleanupTargetMb);
		let usage = await this.driveFileEntityService.calcAgentImageDriveUsageOf(user);

		const action = resolveDriveCleanupAction({
			capacityBytes: capacity,
			usageBytes: usage,
			thresholdBytes: threshold,
			requiredBytes,
			mode,
		});
		if (action === 'insufficient') {
			throw new ApiError(agentImageErrors.noFreeDriveSpace);
		}
		if (action === 'ok') return;
		if (action === 'defer') {
			this.schedulePreCleanup(user, Math.max(target, requiredBytes + threshold), capacity);
			return;
		}

		usage = await this.cleanupOldAgentImages(user, Math.max(target, requiredBytes + threshold), capacity);

		if (usage + requiredBytes > capacity) {
			throw new ApiError(agentImageErrors.noFreeDriveSpace);
		}
		if ((capacity - usage) < threshold && mode === 'preflight' && (capacity - usage) < Math.min(threshold, GENERATED_IMAGE_BODY_LIMIT_BYTES)) {
			throw new ApiError(agentImageErrors.noFreeDriveSpace);
		}
	}

	/** 每批清理的文件/记录数上限，避免单次生图请求清理过久。 */
	private static readonly CLEANUP_BATCH_SIZE = 200;
	/** 单次清理请求最多处理的文件/记录总数，作为防爆护栏；未达标时会抛空间不足，下次生图继续收敛。 */
	private static readonly CLEANUP_MAX_FILES_PER_PASS = 1000;

	private async cleanupOldAgentImages(user: MiUser, targetFreeBytes: number, capacityBytes: number): Promise<number> {
		let usage = await this.driveFileEntityService.calcAgentImageDriveUsageOf(user);
		if ((capacityBytes - usage) >= targetFreeBytes) return usage;

		// 第一段：优先回收孤儿文件——位于 AI 生图文件夹、isAgentGenerated=TRUE，但没有任何"未清理"的生成记录引用它。
		// 这类文件来自已删除的会话/消息（记录随外键级联删除）、以及生图落盘后记录未保存为 succeeded 的崩溃窗口
		//（addFile 成功后进程中断或记录保存失败，行停留在 failed/generating 且 fileId 为空）。
		// 它们的聊天上下文已不存在，不会触发任何"图片已被自动清理"卡片，因此优先回收，避免吃掉用户仍可见的历史图片。
		// 注：deleteFile 成功但记录 save 失败的窗口不在此列——那种情况下文件已删、仅剩陈旧记录，由第二段的
		// missing_agent_image_file 分支兜底。
		usage = await this.sweepOrphanedAgentImageFiles(user, targetFreeBytes, capacityBytes, usage);
		if ((capacityBytes - usage) >= targetFreeBytes) {
			return await this.driveFileEntityService.calcAgentImageDriveUsageOf(user);
		}

		// 第二段：按生成记录清理最旧的 succeeded/blocked 记录对应文件，并把记录回填为 auto_cleaned，
		// 使聊天端能展示"图片已被自动清理"卡片（placeholder-status.ts / agent-session.message.vue）。
		usage = await this.cleanupAgentImagesByGenerationRows(user, targetFreeBytes, capacityBytes, usage);
		return await this.driveFileEntityService.calcAgentImageDriveUsageOf(user);
	}

	/**
	 * 清扫 AI 生图文件夹中没有任何"未清理"生成记录引用的孤儿文件，按文件 id 最旧优先删除。
	 * DriveFile 没有 createdAt 列，时间序由 id（时序生成）承载，故按 file.id ASC 取最旧（与 DriveService.expireOldFile 一致）。
	 */
	private async sweepOrphanedAgentImageFiles(user: MiUser, targetFreeBytes: number, capacityBytes: number, usageIn: number): Promise<number> {
		let usage = usageIn;
		let swept = 0;
		while ((capacityBytes - usage) < targetFreeBytes && swept < AgentImageService.CLEANUP_MAX_FILES_PER_PASS) {
			const files = await this.driveFilesRepository
				.createQueryBuilder('file')
				.innerJoin('drive_folder', 'folder', 'folder.id = file.folderId')
				.where('file.userId = :userId', { userId: user.id })
				.andWhere('file.isLink = FALSE')
				.andWhere('file.isAgentGenerated = TRUE')
				.andWhere('folder.systemType = :systemType', { systemType: 'agentGeneratedImages' })
				.andWhere((qb) => {
					const sub = qb.subQuery()
						.select('1')
						.from('agent_image_generation', 'g')
						.where('g.fileId = file.id')
						.andWhere('g.autoCleanedAt IS NULL')
						.getQuery();
					return `NOT EXISTS ${sub}`;
				})
				.orderBy('file.id', 'ASC')
				.take(AgentImageService.CLEANUP_BATCH_SIZE)
				.getMany();

			if (files.length === 0) break;

			for (const file of files) {
				if ((capacityBytes - usage) >= targetFreeBytes) break;
				if (swept >= AgentImageService.CLEANUP_MAX_FILES_PER_PASS) break;
				const size = file.size;
				await this.driveService.deleteFileSync(file);
				usage = Math.max(0, usage - size);
				swept++;
			}

			if (files.length < AgentImageService.CLEANUP_BATCH_SIZE) break;
		}
		return usage;
	}

	/**
	 * 按生成记录最旧优先清理 succeeded/blocked 记录对应的文件，并回填记录为 auto_cleaned。
	 * 仅在此路径删除的文件会保留聊天端的"图片已被自动清理"卡片语义。
	 */
	private async cleanupAgentImagesByGenerationRows(user: MiUser, targetFreeBytes: number, capacityBytes: number, usageIn: number): Promise<number> {
		let usage = usageIn;
		let processed = 0;
		while ((capacityBytes - usage) < targetFreeBytes && processed < AgentImageService.CLEANUP_MAX_FILES_PER_PASS) {
			const rows = await this.agentImageGenerationsRepository.createQueryBuilder('g')
				.where('g.userId = :userId', { userId: user.id })
				.andWhere('g.fileId IS NOT NULL')
				.andWhere('g.autoCleanedAt IS NULL')
				.andWhere('g.status IN (:...statuses)', { statuses: ['succeeded', 'blocked'] })
				.orderBy('g.createdAt', 'ASC')
				.take(AgentImageService.CLEANUP_BATCH_SIZE)
				.getMany();

			if (rows.length === 0) break;

			for (const row of rows) {
				if ((capacityBytes - usage) >= targetFreeBytes) break;
				if (processed >= AgentImageService.CLEANUP_MAX_FILES_PER_PASS) break;
				processed++;
				if (row.fileId == null) continue;
				const file = await this.driveFilesRepository.findOneBy({ id: row.fileId, userId: user.id });
				if (!file || !file.isAgentGenerated) {
					row.status = 'auto_cleaned';
					row.url = null;
					row.autoCleanedAt = new Date();
					row.autoCleanedReason = 'missing_agent_image_file';
					row.updatedAt = new Date();
					await this.agentImageGenerationsRepository.save(row);
					continue;
				}

				const size = file.size;
				await this.driveService.deleteFileSync(file);
				row.status = 'auto_cleaned';
				row.url = null;
				row.errorCode = null;
				row.autoCleanedAt = new Date();
				row.autoCleanedReason = 'agent_image_drive_quota_cleanup';
				row.updatedAt = new Date();
				await this.agentImageGenerationsRepository.save(row);
				usage = Math.max(0, usage - size);
			}

			if (rows.length < AgentImageService.CLEANUP_BATCH_SIZE) break;
		}
		return usage;
	}

	private async fetchAndStoreImage(params: FetchImageParams) {
		if (params.imageModel.provider === 'aurora') {
			return await this.fetchAuroraAndStoreImage(params);
		}
		return await this.fetchEndpointProviderAndStoreImage(params);
	}

	private async ensureAgentImageFolder(userId: MiUser['id']): Promise<MiDriveFolder> {
		const existing = await this.driveFoldersRepository.findOneBy({
			userId,
			systemType: 'agentGeneratedImages',
		});
		if (existing) return existing;

		const folder = new MiDriveFolder();
		folder.id = this.idService.gen();
		folder.name = 'AI 智能体生成图片';
		folder.userId = userId;
		folder.parentId = null;
		folder.systemType = 'agentGeneratedImages';
		try {
			return await this.driveFoldersRepository.insertOne(folder);
		} catch {
			return await this.driveFoldersRepository.findOneByOrFail({
				userId,
				systemType: 'agentGeneratedImages',
			});
		}
	}

	private async fetchAuroraAndStoreImage(params: FetchImageParams) {
		if (!params.token) throw new ApiError(agentImageErrors.notConfigured);
		const providerDefaults = normalizeImageParams(params.imageModel.defaultParams ?? params.instance.agentImageDefaultParams);
		const sessionSettings = normalizeImageSettings(params.imageSettings);
		const p = { ...providerDefaults, ...sessionSettings };
		const preset = getAgentImagePreset(
			sessionSettings.artistPresetId ?? params.imageModel.defaultArtistPresetId ?? params.instance.agentImageDefaultArtistPresetId,
			params.instance.agentImageArtistPresets,
		);
		const promptPrefix = preset?.promptPrefix ?? p.promptPrefix ?? '';
		const promptSuffix = preset?.promptSuffix ?? p.promptSuffix ?? 'masterpiece,best quality,very aesthetic,highres';
		const negative = resolveAgentImageNegativePrompt(params.instance.agentImageDefaultNegativePrompt, preset?.negativePrompt ?? '');
		const url = new URL('/api/aurora/regex-image', this.safeBaseUrl(params.instance.agentImageBaseUrl));
		url.searchParams.set('tag', params.tag.slice(0, 4000));
		url.searchParams.set('token', params.token.token);
		url.searchParams.set('prompt_prefix', promptPrefix);
		url.searchParams.set('prompt_suffix', promptSuffix);
		url.searchParams.set('negative', negative);
		url.searchParams.set('size', params.size);
		url.searchParams.set('model', (params.imageModel.apiModelName ?? params.instance.agentImageDefaultModel) || 'nai-diffusion-4-5-full');
		url.searchParams.set('steps', String(Math.trunc(safeNumber(p.steps, 28, 1, 80))));
		url.searchParams.set('scale', String(safeNumber(p.scale, 5, 0, 30)));
		url.searchParams.set('cfg_rescale', String(safeNumber(p.cfgRescale, 0, 0, 1)));
		url.searchParams.set('sampler', String(p.sampler ?? 'k_euler_ancestral'));
		url.searchParams.set('noise_schedule', String(p.noiseSchedule ?? 'karras'));
		url.searchParams.set('nocache', String(Date.now()));

		const remainingMs = Math.max(1, params.deadlineMs - Date.now());
		const timeoutSeconds = Math.max(1, Math.round(remainingMs / 1000));
		const { controller: ac, cleanup: cleanupLink } = createLinkedAbortController(params.signal);
		let timedOut = false;
		const timeout = setTimeout(() => {
			timedOut = true;
			ac.abort();
		}, remainingMs);
		try {
			const res = await fetch(url, { signal: ac.signal, redirect: 'error' });
			if (!res.ok) throw classifyAgentImageUpstreamHttpError(res.status, await describeImageUpstreamHttpError(res));
			const contentType = res.headers.get('content-type');
			if (!contentType?.toLowerCase().startsWith('image/')) {
				throw upstreamImageError(`Upstream returned an unsupported content type: ${contentType ?? 'missing Content-Type'}.`);
			}
			const buf = await readBodyWithLimit(res, GENERATED_IMAGE_BODY_LIMIT_BYTES);
			clearTimeout(timeout);
			return await this.storeGeneratedImage(params, buf, contentType);
		} catch (err) {
			if (err instanceof ApiError) throw err;
			if (err instanceof UpstreamBodyTooLargeError) {
				throw upstreamImageError(`Upstream returned an image larger than the ${GENERATED_IMAGE_BODY_LIMIT_BYTES} byte read limit.`);
			}
			throw makeImageRequestFailureError(err, {
				timedOut,
				cancelled: Boolean(params.signal?.aborted),
				timeoutSeconds,
				phase: 'generation',
			});
		} finally {
			clearTimeout(timeout);
			cleanupLink();
		}
	}

	/** 本次请求按顺序尝试的 Key：多 Key 启用时按 Redis 计数轮询起点，否则只用第一项。 */
	private async resolveImageApiKeyOrder(imageModel: MiAgentImageModel): Promise<string[]> {
		const configured = resolveAgentImageModelApiKeys(imageModel);
		if (configured.length <= 1) return configured;
		const counter = await this.redisClient.incr(`agent:image:key-round-robin:${imageModel.id}`);
		return rotateAgentLlmApiKeys(configured, counter);
	}

	private async fetchEndpointProviderAndStoreImage(params: FetchImageParams) {
		const provider = getAgentImageProviderDefinition(params.imageModel.provider);
		const apiUrl = params.imageModel.apiUrl?.trim();
		const apiModelName = params.imageModel.apiModelName?.trim();
		const apiKeys = await this.resolveImageApiKeyOrder(params.imageModel);
		if (!provider.requiresEndpointCredentials || !provider.buildRequest || !provider.parseResult || !provider.parseExpectation
			|| !apiUrl || apiKeys.length === 0 || !apiModelName) {
			throw new ApiError(agentImageErrors.notConfigured);
		}

		let endpoint: URL;
		try {
			endpoint = await assertSafeLlmHttpsUrl(apiUrl);
		} catch (err) {
			const diagnostic = err instanceof UnsafeLlmUrlError
				? describeUnsafeLlmUrlReason(err.reason)
				: 'The configured image endpoint URL is invalid.';
			throw new ApiError(agentImageErrors.notConfigured, { diagnostic });
		}

		const isChatCompletions = endpoint.pathname.replace(/\/+$/, '').endsWith('/chat/completions');
		// Qwen-Image 的 parameters.negative_prompt 上限 500 字符，过长会被上游截断
		const negativePrompt = params.imageModel.provider === 'qwen'
			? resolveAgentImageNegativePrompt(params.instance.agentImageDefaultNegativePrompt).slice(0, 500)
			: null;
		return await invokeAgentImageApiKeys(apiKeys, apiKey => this.requestEndpointImageWithKey(params, endpoint, {
			apiUrl: endpoint.toString(),
			apiKey,
			model: apiModelName,
			prompt: params.tag,
			size: params.size,
			referenceImages: params.referenceImages,
			negativePrompt,
			isChatCompletions,
		}), {
			deadlineMs: params.deadlineMs,
			signal: params.signal,
		});
	}

	private async requestEndpointImageWithKey(
		params: FetchImageParams,
		endpoint: URL,
		requestContext: Parameters<NonNullable<ReturnType<typeof getAgentImageProviderDefinition>['buildRequest']>>[0],
	) {
		const provider = getAgentImageProviderDefinition(params.imageModel.provider);
		if (!provider.buildRequest || !provider.parseResult || !provider.parseExpectation) {
			throw new ApiError(agentImageErrors.notConfigured);
		}
		const remainingMs = Math.max(1, params.deadlineMs - Date.now());
		const timeoutSeconds = Math.max(1, Math.round(remainingMs / 1000));
		const { controller: ac, cleanup: cleanupLink } = createLinkedAbortController(params.signal);
		let timedOut = false;
		const timeout = setTimeout(() => {
			timedOut = true;
			ac.abort();
		}, remainingMs);
		let parsedResult: AgentImageResult;
		try {
			const request = provider.buildRequest(requestContext);
			const { url: requestUrl, ...requestInit } = request;
			let requestEndpoint = endpoint;
			if (requestUrl != null) {
				try {
					requestEndpoint = await assertSafeLlmHttpsUrl(requestUrl);
				} catch (err) {
					const diagnostic = err instanceof UnsafeLlmUrlError
						? describeUnsafeLlmUrlReason(err.reason)
						: 'The image provider generated an invalid endpoint URL.';
					throw new ApiError(agentImageErrors.notConfigured, { diagnostic });
				}
			}
			const res = await fetch(requestEndpoint, {
				...requestInit,
				redirect: 'error',
				signal: ac.signal,
			});
			if (!res.ok) throw classifyAgentImageUpstreamHttpError(res.status, await describeImageUpstreamHttpError(res));

			// 上游已成功响应（通常已计费）：之后的解析、下载、入库失败换 Key 也无济于事，只会重复生成
			try {
				const body = JSON.parse((await readBodyWithLimit(res, OPENAI_IMAGE_JSON_BODY_LIMIT_BYTES)).toString('utf8')) as unknown;
				parsedResult = provider.parseResult(body, requestContext);
			} catch (err) {
				let apiError: ApiError;
				if (err instanceof UpstreamBodyTooLargeError) {
					apiError = upstreamImageError(`Upstream response exceeded the ${OPENAI_IMAGE_JSON_BODY_LIMIT_BYTES} byte read limit.`);
				} else if (err instanceof ApiError) {
					apiError = err;
				} else if (ac.signal.aborted) {
					apiError = makeImageRequestFailureError(err, {
						timedOut,
						cancelled: Boolean(params.signal?.aborted),
						timeoutSeconds,
						phase: 'generation',
					});
				} else {
					const detail = err instanceof Error ? err.message : 'Unknown response parsing error.';
					apiError = upstreamImageError(`Upstream response could not be parsed. Expected ${provider.parseExpectation(requestContext)}. ${detail}`);
				}
				noKeyFailoverErrors.add(apiError);
				throw apiError;
			}
		} catch (err) {
			if (err instanceof ApiError) throw err;
			throw makeImageRequestFailureError(err, {
				timedOut,
				cancelled: Boolean(params.signal?.aborted),
				timeoutSeconds,
				phase: 'generation',
			});
		} finally {
			clearTimeout(timeout);
			cleanupLink();
		}

		// 独立下载超时阶段：不与上游生图共用同一个计时器，避免上游耗时较长时结果图来不及下载
		try {
			return await this.storeGeneratedImageResult(params, parsedResult);
		} catch (err) {
			const apiError = err instanceof ApiError
				? err
				: makeImageRequestFailureError(err, {
					timedOut: false,
					cancelled: Boolean(params.signal?.aborted),
					timeoutSeconds: Math.max(1, Math.round(params.downloadTimeoutMs / 1000)),
					phase: 'download',
				});
			noKeyFailoverErrors.add(apiError);
			throw apiError;
		}
	}

	private async storeGeneratedImageResult(params: FetchImageParams, result: AgentImageResult) {
		if (result.type === 'base64') {
			const normalized = result.value.replace(/\s+/g, '');
			if (!isValidBase64ImageData(normalized)) {
				throw upstreamImageError('Upstream response contains invalid Base64 image data.');
			}
			const buf = Buffer.from(normalized, 'base64');
			return await this.storeGeneratedImage(params, buf, 'image/png');
		}

		let imageUrl: URL;
		try {
			imageUrl = await assertSafeLlmHttpsUrl(result.value);
		} catch (err) {
			const detail = err instanceof UnsafeLlmUrlError
				? describeUnsafeLlmUrlReason(err.reason)
				: 'The image URL returned by the upstream service is invalid.';
			throw upstreamImageError(detail);
		}

		const downloadTimeoutSeconds = Math.max(1, Math.round(params.downloadTimeoutMs / 1000));
		const { controller: downloadAc, cleanup: cleanupLink } = createLinkedAbortController(params.signal);
		let timedOut = false;
		const downloadTimer = setTimeout(() => {
			timedOut = true;
			downloadAc.abort();
		}, params.downloadTimeoutMs);
		try {
			const imageRes = await fetch(imageUrl, { signal: downloadAc.signal, redirect: 'error' });
			if (!imageRes.ok) throw classifyAgentImageUpstreamHttpError(imageRes.status, await describeImageUpstreamHttpError(imageRes));
			const contentType = imageRes.headers.get('content-type');
			if (!contentType?.toLowerCase().startsWith('image/')) {
				throw upstreamImageError(`Upstream image URL returned an unsupported content type: ${contentType ?? 'missing Content-Type'}.`);
			}
			let buf: Buffer;
			try {
				buf = await readBodyWithLimit(imageRes, GENERATED_IMAGE_BODY_LIMIT_BYTES);
			} catch (err) {
				if (err instanceof UpstreamBodyTooLargeError) {
					throw upstreamImageError(`Upstream returned an image larger than the ${GENERATED_IMAGE_BODY_LIMIT_BYTES} byte read limit.`);
				}
				throw err;
			}
			clearTimeout(downloadTimer);
			return await this.storeGeneratedImage(params, buf, contentType);
		} catch (err) {
			if (err instanceof ApiError) throw err;
			throw makeImageRequestFailureError(err, {
				timedOut,
				cancelled: Boolean(params.signal?.aborted),
				timeoutSeconds: downloadTimeoutSeconds,
				phase: 'download',
			});
		} finally {
			clearTimeout(downloadTimer);
			cleanupLink();
		}
	}

	private async resolveCharacterReferenceImages(
		characterId: string | null | undefined,
		opts?: { referenceImageFileIds?: readonly string[] | null; usePublishedSnapshot?: boolean },
	): Promise<AgentReferenceImage[]> {
		if (!characterId) return [];
		const character = await this.agentCharactersRepository.findOneBy({ id: characterId });
		if (!character || character.moderationBanned === true) return [];
		let rawIds: unknown;
		if (opts?.referenceImageFileIds !== undefined && opts.referenceImageFileIds !== null) {
			rawIds = opts.referenceImageFileIds;
		} else if (opts?.usePublishedSnapshot) {
			const snap = character.publishedSnapshot as Record<string, unknown> | null | undefined;
			if (!snap || typeof snap !== 'object') {
				rawIds = [];
			} else if (Array.isArray(snap.referenceImageFileIds)) {
				rawIds = snap.referenceImageFileIds;
			} else {
				// 兼容旧版未将参考图写入 publishedSnapshot 的历史快照
				rawIds = Array.isArray(character.referenceImageFileIds)
					? character.referenceImageFileIds
					: character.referenceImageFileId ? [character.referenceImageFileId] : [];
			}
		} else {
			rawIds = Array.isArray(character.referenceImageFileIds)
				? character.referenceImageFileIds
				: character.referenceImageFileId ? [character.referenceImageFileId] : [];
		}
		const ids = [...new Set((Array.isArray(rawIds) ? rawIds : [])
			.filter((id): id is string => typeof id === 'string' && id !== ''))].slice(0, 5);
		return (await Promise.all(ids.map(async (id): Promise<AgentReferenceImage | null> => {
			const cached = this.referenceImageCache.get(id);
			if (cached) return cached;
			const file = await this.driveFilesRepository.findOneBy({ id });
			if (!file || !file.type.startsWith('image/') || file.size <= 0 || file.size > 5 * 1024 * 1024) return null;
			const ac = new AbortController();
			const timeout = setTimeout(() => ac.abort(), REFERENCE_IMAGE_TIMEOUT_MS);
			try {
				const res = await fetch(this.driveFileEntityService.getPublicUrl(file), { signal: ac.signal, redirect: 'error' });
				if (!res.ok) return null;
				const data = await readBodyWithLimit(res, 5 * 1024 * 1024);
				if (data.length === 0 || data.length > 5 * 1024 * 1024) return null;
				const image = { contentType: file.type, data };
				this.referenceImageCache.set(id, image);
				return image;
			} catch {
				return null;
			} finally {
				clearTimeout(timeout);
			}
		}))).filter((image): image is AgentReferenceImage => image != null);
	}

	private async storeGeneratedImage(params: FetchImageParams, buf: Buffer, contentType: string | null) {
		if (buf.length <= 0) throw upstreamImageError('Upstream returned an empty image file.');
		if (buf.length > 20 * 1024 * 1024) throw upstreamImageError('Upstream returned an image larger than the 20 MiB limit.');
		const detected = await fileTypeFromBuffer(buf);
		if (!detected?.mime.startsWith('image/')) throw upstreamImageError('Upstream returned an invalid image file.');
		try {
			await sharp(buf, { failOn: 'warning' }).resize(1, 1).png().toBuffer();
		} catch {
			throw upstreamImageError('Upstream returned an undecodable image file.');
		}
		contentType = detected.mime;
		await this.ensureAgentImageDriveSpace(params.user, buf.length);

		const dir = await mkdtemp(join(tmpdir(), 'misskey-agent-image-'));
		const ext = contentTypeExt(contentType);
		const path = join(dir, `agent-image.${ext}`);
		try {
			await writeFile(path, buf);
			try {
				const folder = await this.ensureAgentImageFolder(params.user.id);
				return await this.driveService.addFile({
					user: params.user,
					path,
					name: `agent-image-${Date.now()}.${ext}`,
					comment: '由智能体生成的图片',
					folderId: folder.id,
					agentGenerated: true,
					force: true,
					sensitive: false,
				});
			} catch (err) {
				if (err instanceof IdentifiableError) {
					if (err.id === 'c6244ed2-a39a-4e1c-bf93-f0fbd7764fa6') throw new ApiError(agentImageErrors.noFreeDriveSpace);
					if (err.id === 'f9e4e5f3-4df4-40b5-b400-f236945f7073') throw new ApiError(agentImageErrors.maxFileSizeExceeded);
					if (err.id === 'bd71c601-f9b0-4808-9137-a330647ced9b') throw new ApiError(agentImageErrors.unallowedFileType);
				}
				throw err;
			}
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	}

	private safeBaseUrl(raw: string | null | undefined): string {
		const s = (raw ?? 'https://love.auroralove.cc').trim().replace(/\/$/, '');
		try {
			const u = new URL(s);
			if (u.protocol !== 'https:') throw new ApiError(agentImageErrors.notConfigured);
			return u.toString();
		} catch {
			throw new ApiError(agentImageErrors.notConfigured);
		}
	}
}
