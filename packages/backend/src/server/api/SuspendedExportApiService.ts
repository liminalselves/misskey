/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type { UsersRepository } from '@/models/_.js';
import { bindThis } from '@/decorators.js';
import { getIpHash } from '@/misc/get-ip-hash.js';
import { isUserEffectivelySuspended } from '@/misc/user-effective-suspension.js';
import { SuspendedDataExportService } from '@/core/SuspendedDataExportService.js';
import type { SuspendedExportScope } from '@/core/SuspendedDataExportService.js';
import { RateLimiterService } from './RateLimiterService.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

type ExportBody = {
	token?: unknown;
	/** summary=只返回可导出内容概览；download=流式返回 ZIP */
	action?: unknown;
	sessions?: unknown;
	notes?: unknown;
	drive?: unknown;
};

/**
 * 被冻结账号的数据导出。冻结用户没有登录态，凭据是登录时签发的短期导出令牌
 * （仅在密码 / 2FA / Passkey 全部通过后签发），令牌只能访问本路由，不能调用其他 API。
 */
@Injectable()
export class SuspendedExportApiService {
	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		private rateLimiterService: RateLimiterService,
		private suspendedDataExportService: SuspendedDataExportService,
	) {}

	/**
	 * 注册路由与表单解析器。浏览器下载用 `<form method=post>` 提交：`token=<导出令牌>`，
	 * 其余参数在 `options=<JSON 字符串>`，合并后与 JSON 请求同一结构。令牌只在请求体里不进 URL，
	 * 且字段名为 token，访问日志按键名遮蔽（若整体放进 json 字段则会明文入日志）。
	 */
	@bindThis
	public register(scope: FastifyInstance): void {
		scope.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => {
			try {
				const form = new URLSearchParams(typeof body === 'string' ? body : body.toString('utf8'));
				const options = form.get('options');
				done(null, { ...(options == null ? {} : JSON.parse(options) as Record<string, unknown>), token: form.get('token') });
			} catch (err) {
				done(err as Error, undefined);
			}
		});
		scope.post<{ Body: ExportBody }>('/suspended-export', (request, reply) => this.handle(request, reply));
	}

	@bindThis
	public async handle(request: FastifyRequest<{ Body: ExportBody }>, reply: FastifyReply) {
		reply.header('Access-Control-Allow-Origin', this.config.url);

		const fail = (status: number, code: string) => {
			reply.code(status);
			return { error: { code } };
		};

		if (this.config.enableIpRateLimit) {
			const limited = await this.rateLimiterService.limit({ key: 'suspended-export', duration: 60 * 60 * 1000, max: 30, minInterval: 500 }, getIpHash(request.ip));
			if (limited != null) return fail(429, 'RATE_LIMIT_EXCEEDED');
		}

		const body = request.body ?? {};
		const userId = await this.suspendedDataExportService.resolveToken(body.token);
		if (userId == null) return fail(401, 'EXPORT_TOKEN_INVALID');

		// 令牌签发后账号可能已被解封：此时应走正常登录，不再提供这条免登录通道
		const user = await this.usersRepository.findOneBy({ id: userId });
		if (user == null || !isUserEffectivelySuspended(user)) return fail(403, 'NOT_SUSPENDED');

		if (body.action === 'summary') {
			reply.code(200);
			return await this.suspendedDataExportService.summarize(userId);
		}
		if (body.action !== 'download') return fail(400, 'INVALID_ACTION');

		const scope: SuspendedExportScope = {
			sessions: body.sessions === true || body.sessions === 'all'
				? true
				: Array.isArray(body.sessions) && body.sessions.every(id => typeof id === 'string') ? body.sessions as string[] : undefined,
			notes: body.notes === true,
			drive: body.drive === true,
		};
		if (scope.sessions == null && !scope.notes && !scope.drive) return fail(400, 'NOTHING_SELECTED');

		const passthrough = new TransformStream<Uint8Array, Uint8Array>();
		const filename = `account-export-${new Date().toISOString().slice(0, 10)}.zip`;
		reply.header('Content-Type', 'application/zip');
		reply.header('Content-Disposition', `attachment; filename="${filename}"`);
		reply.header('Cache-Control', 'no-store');

		// 写入端在后台推进，背压由 TransformStream 传导；写入失败直接销毁响应流，客户端会看到下载中断而非残缺 ZIP
		const out = Readable.fromWeb(passthrough.readable as import('node:stream/web').ReadableStream<Uint8Array>);
		this.suspendedDataExportService.writeZip(userId, scope, passthrough.writable).catch(err => {
			out.destroy(err instanceof Error ? err : new Error(String(err)));
		});
		request.raw.on('close', () => {
			if (!request.raw.complete || reply.raw.writableEnded === false) out.destroy();
		});
		return reply.send(out);
	}
}
