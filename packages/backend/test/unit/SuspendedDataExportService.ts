/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import 'reflect-metadata';
import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import { BlobReader, TextWriter, ZipReader } from '@zip.js/zip.js';
import { SuspendedDataExportService } from '@/core/SuspendedDataExportService.js';

const USER = 'u1';

type Row = Record<string, unknown>;

function createHarness(opts: {
	files?: Row[];
	objects?: Record<string, string | Error>;
	internal?: Record<string, string>;
	notes?: Row[];
} = {}) {
	const store = new Map<string, string>();
	const redis = {
		set: vi.fn(async (key: string, value: string) => { store.set(key, value); return 'OK'; }),
		get: vi.fn(async (key: string) => store.get(key) ?? null),
	};
	const session = {
		id: 's1', name: 'chat', characterId: 'c1', sessionKind: 'community', createdAt: new Date('2026-01-01T00:00:00Z'),
		agentImageSettings: {}, ruleOverrides: {},
	};
	const message = { id: 'm1', createdAt: new Date('2026-01-01T00:00:01Z'), role: 'user', content: 'hello', timeTrusted: true };
	const pageOf = (rows: Row[]) => vi.fn(async (q: { where: { id?: unknown } }) => (q.where.id == null ? rows : []));
	const service = new SuspendedDataExportService(
		redis as never,
		{ objectStorageBucket: 'bucket' } as never,
		{ find: vi.fn(async () => [session]) } as never,
		{ find: vi.fn(async () => [message]) } as never,
		{ find: vi.fn(async () => []) } as never,
		{ find: vi.fn(async () => []) } as never,
		{ find: pageOf(opts.notes ?? []) } as never,
		{ find: pageOf(opts.files ?? []) } as never,
		{ find: vi.fn(async () => []) } as never,
		{ parse: () => ({ date: new Date('2026-01-02T00:00:00Z') }) } as never,
		{ read: (key: string) => Readable.from([Buffer.from(opts.internal?.[key] ?? '')]) } as never,
		{
			getObject: vi.fn(async (_meta: unknown, input: { Key: string }) => {
				const obj = opts.objects?.[input.Key];
				if (obj == null || obj instanceof Error) throw obj ?? Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' });
				return { Body: Readable.from([Buffer.from(obj)]) };
			}),
		} as never,
	);
	return { service, redis };
}

async function zipEntries(buffer: Buffer): Promise<Map<string, string>> {
	const reader = new ZipReader(new BlobReader(new Blob([new Uint8Array(buffer)])));
	const out = new Map<string, string>();
	for (const entry of await reader.getEntries()) {
		if (entry.directory) continue;
		out.set(entry.filename, await entry.getData(new TextWriter()));
	}
	await reader.close();
	return out;
}

async function exportToBuffer(service: SuspendedDataExportService, scope: Parameters<SuspendedDataExportService['writeZip']>[1]): Promise<Buffer> {
	const chunks: Buffer[] = [];
	await service.writeZip(USER, scope, new WritableStream({ write(chunk) { chunks.push(Buffer.from(chunk)); } }));
	return Buffer.concat(chunks);
}

describe('SuspendedDataExportService token', () => {
	test('issued token resolves to its user and malformed input is rejected', async () => {
		const { service } = createHarness();
		const token = await service.issueToken(USER);
		expect(token).toMatch(/^[0-9A-Za-z]{48}$/);
		expect(await service.resolveToken(token)).toBe(USER);
		expect(await service.resolveToken('x'.repeat(48))).toBeNull();
		expect(await service.resolveToken(undefined)).toBeNull();
		expect(await service.resolveToken({ $ne: null })).toBeNull();
	});
});

describe('SuspendedDataExportService.writeZip', () => {
	test('exports only the selected sections', async () => {
		const { service } = createHarness();
		const entries = await zipEntries(await exportToBuffer(service, { sessions: true }));
		expect([...entries.keys()].sort()).toEqual(['agent-sessions/s1-chat.json', 'manifest.json']);
		const session = JSON.parse(entries.get('agent-sessions/s1-chat.json')!);
		expect(session.format).toBe('misskey-agent-session-export-v7');
		expect(session.messages).toHaveLength(1);
	});

	test('drive export reads object storage and local files, and skips missing objects without aborting', async () => {
		const files = [
			{ id: 'f1', name: 'a.txt', type: 'text/plain', size: 3, md5: 'x', folderId: null, comment: null, isSensitive: false, accessKey: 'oss-key', storedInternal: false, isLink: false },
			{ id: 'f2', name: 'b.txt', type: 'text/plain', size: 5, md5: 'y', folderId: null, comment: null, isSensitive: false, accessKey: 'local-key', storedInternal: true, isLink: false },
			{ id: 'f3', name: 'gone.txt', type: 'text/plain', size: 1, md5: 'z', folderId: null, comment: null, isSensitive: false, accessKey: 'missing', storedInternal: false, isLink: false },
			{ id: 'f4', name: '../../evil\\name.txt', type: 'text/plain', size: 1, md5: 'w', folderId: null, comment: null, isSensitive: false, accessKey: 'oss-key', storedInternal: false, isLink: false },
		];
		const { service } = createHarness({ files, objects: { 'oss-key': 'oss' }, internal: { 'local-key': 'local' } });
		const entries = await zipEntries(await exportToBuffer(service, { drive: true }));

		expect(entries.get('drive/f1-a.txt')).toBe('oss');
		expect(entries.get('drive/f2-b.txt')).toBe('local');
		expect([...entries.keys()].some(k => k.includes('gone'))).toBe(false);
		const skipped = JSON.parse(entries.get('skipped-files.json')!) as Array<{ id: string }>;
		expect(skipped.map(s => s.id)).toEqual(['f3']);
		// 用户可控的文件名不能产生路径穿越或反斜杠条目
		for (const name of entries.keys()) {
			expect(name.split('/')).not.toContain('..');
			expect(name).not.toContain('\\');
		}
		expect(JSON.parse(entries.get('drive-index.json')!)).toHaveLength(4);
	});

	test('notes are written as JSON Lines', async () => {
		const notes = [
			{ id: 'n1', text: 'one', cw: null, visibility: 'public', localOnly: false, replyId: null, renoteId: null, fileIds: [], tags: [], uri: null, url: null },
			{ id: 'n2', text: 'two', cw: null, visibility: 'home', localOnly: false, replyId: null, renoteId: null, fileIds: [], tags: [], uri: null, url: null },
		];
		const { service } = createHarness({ notes });
		const entries = await zipEntries(await exportToBuffer(service, { notes: true }));
		const lines = entries.get('notes.jsonl')!.trim().split('\n').map(l => JSON.parse(l) as { text: string });
		expect(lines.map(l => l.text)).toEqual(['one', 'two']);
	});
});

