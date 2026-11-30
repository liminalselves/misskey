/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import * as Redis from 'ioredis';
import { ZipWriter } from '@zip.js/zip.js';
import { In, MoreThan } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type {
	AgentMessagesRepository,
	AgentProactiveSchedulesRepository,
	AgentSessionCompressionStickyRepository,
	AgentSessionsRepository,
	DriveFilesRepository,
	DriveFoldersRepository,
	MiMeta,
	NotesRepository,
} from '@/models/_.js';
import type { MiDriveFile } from '@/models/DriveFile.js';
import type { MiUser } from '@/models/User.js';
import { bindThis } from '@/decorators.js';
import { secureRndstr } from '@/misc/secure-rndstr.js';
import { IdService } from '@/core/IdService.js';
import { InternalStorageService } from '@/core/InternalStorageService.js';
import { S3Service } from '@/core/S3Service.js';
import { buildAgentSessionExportPayload } from '@/server/api/endpoints/agents/sessions/_export-payload.js';

/** 导出令牌有效期：只够完成一次选择与下载，过期后需重新验证密码 */
export const SUSPENDED_EXPORT_TOKEN_TTL_SECONDS = 30 * 60;

const MAX_SESSIONS = 500;
const MAX_MESSAGES_PER_SESSION = 100_000;
const NOTES_PAGE_SIZE = 500;

export type SuspendedExportScope = {
	/** true=全部会话；数组=指定会话；缺省=不导出 */
	sessions?: true | string[];
	notes?: boolean;
	drive?: boolean;
};

export type SuspendedExportSummary = {
	sessions: Array<{ id: string; name: string; lastMessageAt: string | null; messageCount: number }>;
	noteCount: number;
	driveFileCount: number;
	driveTotalBytes: number;
};

type SkippedFile = { id: string; name: string; reason: string };

function safeName(name: string, fallback: string): string {
	// ZIP 条目名里的路径分隔符、控制字符与首尾点号都不可信；用户可控的文件名一律净化
	// eslint-disable-next-line no-control-regex
	const cleaned = name.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, '_').replace(/^\.+/, '_').trim();
	return (cleaned === '' ? fallback : cleaned).slice(0, 120);
}

@Injectable()
export class SuspendedDataExportService {
	constructor(
		@Inject(DI.redis)
		private redisClient: Redis.Redis,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.agentSessionsRepository)
		private agentSessionsRepository: AgentSessionsRepository,

		@Inject(DI.agentMessagesRepository)
		private agentMessagesRepository: AgentMessagesRepository,

		@Inject(DI.agentProactiveSchedulesRepository)
		private agentProactiveSchedulesRepository: AgentProactiveSchedulesRepository,

		@Inject(DI.agentSessionCompressionStickyRepository)
		private agentSessionCompressionStickyRepository: AgentSessionCompressionStickyRepository,

		@Inject(DI.notesRepository)
		private notesRepository: NotesRepository,

		@Inject(DI.driveFilesRepository)
		private driveFilesRepository: DriveFilesRepository,

		@Inject(DI.driveFoldersRepository)
		private driveFoldersRepository: DriveFoldersRepository,

		private idService: IdService,
		private internalStorageService: InternalStorageService,
		private s3Service: S3Service,
	) {}

	private tokenKey(token: string): string {
		return `suspendedExportToken:${token}`;
	}

	/** 登录凭证（密码 / 2FA / Passkey）通过后签发；令牌只绑定用户 id，不能调用任何其他接口。 */
	@bindThis
	public async issueToken(userId: MiUser['id']): Promise<string> {
		const token = secureRndstr(48);
		await this.redisClient.set(this.tokenKey(token), userId, 'EX', SUSPENDED_EXPORT_TOKEN_TTL_SECONDS);
		return token;
	}

	@bindThis
	public async resolveToken(token: unknown): Promise<MiUser['id'] | null> {
		if (typeof token !== 'string' || !/^[0-9A-Za-z]{48}$/.test(token)) return null;
		return await this.redisClient.get(this.tokenKey(token));
	}

	/** 可导出内容的概览，供封禁页展示选项 */
	@bindThis
	public async summarize(userId: MiUser['id']): Promise<SuspendedExportSummary> {
		const sessions = await this.agentSessionsRepository.find({
			where: { userId },
			select: { id: true, name: true, lastMessageAt: true },
			order: { lastMessageAt: { direction: 'DESC', nulls: 'LAST' }, id: 'DESC' },
			take: MAX_SESSIONS,
		});
		const counts = sessions.length === 0 ? [] : await this.agentMessagesRepository.createQueryBuilder('m')
			.select('m.sessionId', 'sessionId')
			.addSelect('COUNT(*)', 'count')
			.where('m.sessionId IN (:...ids)', { ids: sessions.map(s => s.id) })
			.groupBy('m.sessionId')
			.getRawMany<{ sessionId: string; count: string }>();
		const countMap = new Map(counts.map(c => [c.sessionId, Number(c.count)]));

		const [noteCount, drive] = await Promise.all([
			this.notesRepository.countBy({ userId }),
			this.driveFilesRepository.createQueryBuilder('f')
				.select('COUNT(*)', 'count')
				.addSelect('COALESCE(SUM(f.size), 0)', 'bytes')
				.where('f.userId = :userId', { userId })
				.getRawOne<{ count: string; bytes: string }>(),
		]);

		return {
			sessions: sessions.map(s => ({
				id: s.id,
				name: s.name,
				lastMessageAt: s.lastMessageAt?.toISOString() ?? null,
				messageCount: countMap.get(s.id) ?? 0,
			})),
			noteCount,
			driveFileCount: Number(drive?.count ?? 0),
			driveTotalBytes: Number(drive?.bytes ?? 0),
		};
	}

	/**
	 * 把所选范围以 ZIP 流式写入 sink。不落盘、不整体进内存：条目逐个生成，网盘文件边读边写。
	 * 单个对象读取失败（对象存储缺失、本地文件丢失等）不中断导出，记入 skipped-files.json。
	 */
	@bindThis
	public async writeZip(userId: MiUser['id'], scope: SuspendedExportScope, sink: WritableStream<Uint8Array>): Promise<void> {
		const zip = new ZipWriter(sink, { useWebWorkers: false, level: 0, bufferedWrite: false });
		const addJson = (name: string, value: unknown) => zip.add(name, new Blob([JSON.stringify(value, null, 2)]).stream());

		await addJson('manifest.json', {
			format: 'misskey-suspended-account-export-v1',
			exportedAt: new Date().toISOString(),
			userId,
			scope: {
				sessions: scope.sessions === true ? 'all' : Array.isArray(scope.sessions) ? scope.sessions : 'none',
				notes: scope.notes === true,
				drive: scope.drive === true,
			},
		});

		if (scope.sessions != null) await this.writeSessions(zip, userId, scope.sessions, addJson);
		if (scope.notes === true) await this.writeNotes(zip, userId);
		if (scope.drive === true) await this.writeDrive(zip, userId, addJson);

		await zip.close();
	}

	private async writeSessions(
		zip: ZipWriter<unknown>,
		userId: MiUser['id'],
		selection: true | string[],
		addJson: (name: string, value: unknown) => Promise<unknown>,
	): Promise<void> {
		const sessions = await this.agentSessionsRepository.find({
			where: selection === true ? { userId } : { userId, id: In(selection) },
			order: { createdAt: 'ASC', id: 'ASC' },
			take: MAX_SESSIONS,
		});
		for (const session of sessions) {
			const [messages, schedules, stickies] = await Promise.all([
				this.agentMessagesRepository.find({ where: { sessionId: session.id }, order: { createdAt: 'ASC', id: 'ASC' }, take: MAX_MESSAGES_PER_SESSION }),
				this.agentProactiveSchedulesRepository.find({ where: { sessionId: session.id }, order: { createdAt: 'ASC', id: 'ASC' } }),
				this.agentSessionCompressionStickyRepository.find({ where: { sessionId: session.id }, order: { sortIndex: 'ASC', id: 'ASC' } }),
			]);
			// id 前置保证条目名唯一，名称只用于人读
			await addJson(
				`agent-sessions/${session.id}-${safeName(session.name, 'session')}.json`,
				buildAgentSessionExportPayload(session, messages, schedules, stickies),
			);
		}
	}

	private async writeNotes(zip: ZipWriter<unknown>, userId: MiUser['id']): Promise<void> {
		// 帖子以 JSON Lines 逐页写入，大账号也不会一次载入全部帖子
		const cursor: { id: string | null } = { id: null };
		const encoder = new TextEncoder();
		const lines = new ReadableStream<Uint8Array>({
			pull: async controller => {
				const batch = await this.notesRepository.find({
					where: cursor.id == null ? { userId } : { userId, id: MoreThan(cursor.id) },
					order: { id: 'ASC' },
					take: NOTES_PAGE_SIZE,
				});
				if (batch.length === 0) {
					controller.close();
					return;
				}
				cursor.id = batch[batch.length - 1].id;
				controller.enqueue(encoder.encode(batch.map(note => JSON.stringify({
					id: note.id,
					createdAt: this.idService.parse(note.id).date.toISOString(),
					text: note.text,
					cw: note.cw,
					visibility: note.visibility,
					localOnly: note.localOnly,
					replyId: note.replyId,
					renoteId: note.renoteId,
					fileIds: note.fileIds,
					tags: note.tags,
					uri: note.uri,
					url: note.url,
				})).join('\n') + '\n'));
			},
		});
		await zip.add('notes.jsonl', lines);
	}

	private async writeDrive(
		zip: ZipWriter<unknown>,
		userId: MiUser['id'],
		addJson: (name: string, value: unknown) => Promise<unknown>,
	): Promise<void> {
		const folders = await this.driveFoldersRepository.find({ where: { userId } });
		const folderMap = new Map(folders.map(f => [f.id, f]));
		const folderPath = (folderId: string | null): string => {
			const parts: string[] = [];
			const seen = new Set<string>();
			let cur = folderId == null ? undefined : folderMap.get(folderId);
			while (cur != null && !seen.has(cur.id)) {
				seen.add(cur.id);
				parts.unshift(safeName(cur.name, 'folder'));
				cur = cur.parentId == null ? undefined : folderMap.get(cur.parentId);
			}
			return parts.join('/');
		};

		const skipped: SkippedFile[] = [];
		const index: unknown[] = [];
		let lastId: string | null = null;
		for (;;) {
			const files: MiDriveFile[] = await this.driveFilesRepository.find({
				where: lastId == null ? { userId } : { userId, id: MoreThan(lastId) },
				order: { id: 'ASC' },
				take: 200,
			});
			if (files.length === 0) break;
			lastId = files[files.length - 1].id;

			for (const file of files) {
				const dir = folderPath(file.folderId);
				const entryName = `drive/${dir === '' ? '' : dir + '/'}${file.id}-${safeName(file.name, 'file')}`;
				index.push({
					id: file.id, name: file.name, type: file.type, size: file.size, md5: file.md5,
					folder: dir, comment: file.comment, isSensitive: file.isSensitive,
					createdAt: this.idService.parse(file.id).date.toISOString(), entry: entryName,
				});
				try {
					const stream = await this.openFile(file);
					if (stream == null) {
						skipped.push({ id: file.id, name: file.name, reason: file.isLink ? 'remote-link' : 'no-storage-key' });
						continue;
					}
					await zip.add(entryName, Readable.toWeb(stream) as ReadableStream<Uint8Array>);
				} catch (err) {
					// 对象丢失/读取失败不中断整个导出：zip.js 会整体丢弃失败的条目（已实测，ZIP 仍有效，后续条目照常写入）
					skipped.push({ id: file.id, name: file.name, reason: err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 200) : 'read-failed' });
				}
			}
		}

		await addJson('drive-index.json', index);
		await addJson('skipped-files.json', skipped);
	}

	/** 打开原始文件的读取流：本地存储读磁盘，对象存储（OSS/S3）带凭证流式 GET。 */
	private async openFile(file: MiDriveFile): Promise<Readable | null> {
		if (file.accessKey == null || file.isLink) return null;
		if (file.storedInternal) return this.internalStorageService.read(file.accessKey);

		const res = await this.s3Service.getObject(this.meta, { Bucket: this.meta.objectStorageBucket ?? undefined, Key: file.accessKey });
		const body = res.Body;
		if (body == null || !(body instanceof Readable)) throw new Error('empty object body');
		return body;
	}
}
