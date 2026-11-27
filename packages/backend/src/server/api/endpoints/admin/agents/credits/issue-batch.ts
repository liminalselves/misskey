/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash } from 'node:crypto';
import ms from 'ms';
import { Inject, Injectable, Logger } from '@nestjs/common';
import * as Redis from 'ioredis';
import { DataSource } from 'typeorm';
import type { UsersRepository } from '@/models/_.js';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { DI } from '@/di-symbols.js';
import { ApiError } from '@/server/api/error.js';
import { AgentService } from '@/core/AgentService.js';
import { IdService } from '@/core/IdService.js';
import { MetaService } from '@/core/MetaService.js';
import { NotificationService } from '@/core/NotificationService.js';
import { issueAgentCreditGrant, type CreditGrantItem } from './_issue-grant.js';

const IDEMPOTENCY_KEY_PREFIX = 'agentCreditBatch:idem:';
const IDEMPOTENCY_PENDING_TTL_SECONDS = 300;
const IDEMPOTENCY_DONE_TTL_SECONDS = 24 * 60 * 60;

export const meta = {
	tags: ['admin', 'agents'],
	requireCredential: true,
	secure: true,
	requireModerator: true,
	kind: 'write:admin',
	limit: { duration: ms('1hour'), max: 20 },
	errors: {
		idempotencyConflict: {
			message: 'Idempotency key does not match the request payload.',
			code: 'IDEMPOTENCY_KEY_CONFLICT',
			id: 'c3d2a7b4-8d19-4c7e-9f2a-3f56e8c12a90',
			httpStatusCode: 409,
		},
		idempotencyInProgress: {
			message: 'A request with this idempotency key is already in progress.',
			code: 'IDEMPOTENCY_IN_PROGRESS',
			id: '4c8e1d93-2a65-4e92-b10e-7b9d6c21a4f1',
			httpStatusCode: 409,
		},
	},
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			results: {
				type: 'array',
				items: {
					type: 'object',
					properties: {
						index: { type: 'integer' },
						kind: { type: 'string', enum: ['reward', 'compensation'] },
						userRef: { type: 'string' },
						amount: { type: 'number' },
						ok: { type: 'boolean' },
						userId: { type: 'string', optional: true },
						newBalance: { type: 'number', optional: true },
						error: {
							type: 'object', optional: true,
							properties: {
								code: { type: 'string' },
								message: { type: 'string' },
							},
						},
					},
				},
			},
			successCount: { type: 'integer' },
			failCount: { type: 'integer' },
		},
	},
} as const;

export const paramDef = {
	type: 'object',
	properties: {
		idempotencyKey: { type: 'string', minLength: 8, maxLength: 128, pattern: '^[A-Za-z0-9_.:-]+$', nullable: true },
		items: {
			type: 'array', minItems: 1, maxItems: 200,
			items: {
				type: 'object',
				properties: {
					kind: { type: 'string', enum: ['reward', 'compensation'] },
					userRef: { type: 'string', minLength: 1, maxLength: 128 },
					amount: { type: 'number', minimum: 0.01, maximum: 100000 },
					reason: { type: 'string', maxLength: 200, nullable: true },
				},
				required: ['kind', 'userRef', 'amount'],
			},
		},
	},
	required: ['items'],
} as const;

type GrantResult = {
	index: number;
	kind: 'reward' | 'compensation';
	userRef: string;
	amount: number;
	ok: boolean;
	userId?: string;
	newBalance?: number;
	error?: { code: string; message: string };
};

type BatchResponse = {
	results: GrantResult[];
	successCount: number;
	failCount: number;
};

type StoredIdempotencyRecord = {
	state: 'pending' | 'done';
	hash: string;
	response?: BatchResponse;
};

function hashBatchItems(items: readonly CreditGrantItem[]): string {
	const normalized = items.map(item => ({
		kind: item.kind,
		userRef: item.userRef.trim(),
		amount: item.amount,
		reason: item.reason?.trim() || null,
	}));
	return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.db)
		private db: DataSource,

		private agentService: AgentService,
		private idService: IdService,
		private metaService: MetaService,
		private notificationService: NotificationService,

		@Inject(DI.redis)
		private redisClient: Redis.Redis,
	) {
		super(meta, paramDef, async (ps, me) => {
			this.agentService.assertAgentsEnabled();
			const instance = await this.metaService.fetch(true);
			const logger = new Logger('AgentCreditGrantBatch');

			const idempotencyKey = ps.idempotencyKey?.trim() || null;
			const redisKey = idempotencyKey ? `${IDEMPOTENCY_KEY_PREFIX}${me.id}:${idempotencyKey}` : null;
			const requestHash = redisKey ? hashBatchItems(ps.items) : null;

			if (redisKey && requestHash) {
				const pendingPayload = JSON.stringify({ state: 'pending', hash: requestHash } satisfies StoredIdempotencyRecord);
				let claimed = await this.redisClient.set(redisKey, pendingPayload, 'EX', IDEMPOTENCY_PENDING_TTL_SECONDS, 'NX');
				if (claimed !== 'OK') {
					const raw = await this.redisClient.get(redisKey);
					if (!raw) {
						claimed = await this.redisClient.set(redisKey, pendingPayload, 'EX', IDEMPOTENCY_PENDING_TTL_SECONDS, 'NX');
						if (claimed !== 'OK') {
							throw new ApiError(meta.errors.idempotencyInProgress);
						}
					} else {
						const stored = JSON.parse(raw) as StoredIdempotencyRecord;
						if (stored.hash !== requestHash) {
							throw new ApiError(meta.errors.idempotencyConflict);
						}
						if (stored.state === 'done' && stored.response) {
							return stored.response;
						}
						throw new ApiError(meta.errors.idempotencyInProgress);
					}
				}
			}

			const deps = {
				usersRepository: this.usersRepository,
				db: this.db,
				idService: this.idService,
				notificationService: this.notificationService,
				notificationIcon: instance.iconUrl ?? instance.logoImageUrl ?? null,
			};
			const resolvedUserIds = new Map<string, string | null>();
			const results: GrantResult[] = [];
			for (const [index, item] of ps.items.entries()) {
				const base = { index, kind: item.kind, userRef: item.userRef, amount: item.amount };
				try {
					const result = await issueAgentCreditGrant(deps, item, resolvedUserIds);
					results.push({ ...base, ...result, ok: true });
				} catch (error) {
					if (!(error instanceof ApiError)) logger.error(`Credit grant row ${index} failed`, error);
					results.push({
						...base,
						ok: false,
						error: error instanceof ApiError
							? { code: error.code, message: error.message }
							: { code: 'INTERNAL_ERROR', message: 'Credit grant failed.' },
					});
				}
			}
			const successCount = results.filter(result => result.ok).length;
			const response: BatchResponse = { results, successCount, failCount: results.length - successCount };

			if (redisKey && requestHash) {
				const donePayload = JSON.stringify({ state: 'done', hash: requestHash, response } satisfies StoredIdempotencyRecord);
				await this.redisClient.set(redisKey, donePayload, 'EX', IDEMPOTENCY_DONE_TTL_SECONDS).catch(error => {
					logger.warn('Failed to persist credit grant batch idempotency response', error);
				});
			}

			return response;
		});
	}
}
