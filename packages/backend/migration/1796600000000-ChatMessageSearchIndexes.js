/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * Adds partial indexes matching ChatService.searchMessages split branches
 * so global DM/room message search scans active text messages in id DESC order.
 */

const isConcurrentIndexMigrationEnabled = process.env.MISSKEY_MIGRATION_CREATE_INDEX_CONCURRENTLY === '1';

const indexes = [
	{
		name: 'IDX_chat_message_from_active_id',
		sql: (concurrently) => `CREATE INDEX ${concurrently}"IDX_chat_message_from_active_id" ON "chat_message" ("fromUserId", "id" DESC) WHERE "recalledAt" IS NULL AND "systemType" IS NULL AND "text" IS NOT NULL`,
	},
	{
		name: 'IDX_chat_message_to_active_id',
		sql: (concurrently) => `CREATE INDEX ${concurrently}"IDX_chat_message_to_active_id" ON "chat_message" ("toUserId", "id" DESC) WHERE "toRoomId" IS NULL AND "recalledAt" IS NULL AND "systemType" IS NULL AND "text" IS NOT NULL`,
	},
];

function concurrentlyIfAllowed(queryRunner) {
	return isConcurrentIndexMigrationEnabled && !queryRunner.isTransactionActive ? 'CONCURRENTLY ' : '';
}

export class ChatMessageSearchIndexes1796600000000 {
	name = 'ChatMessageSearchIndexes1796600000000';
	transaction = isConcurrentIndexMigrationEnabled ? false : undefined;

	async up(queryRunner) {
		const concurrently = concurrentlyIfAllowed(queryRunner);
		for (const index of indexes) {
			if (concurrently) {
				const rows = await queryRunner.query(`
					SELECT i.indisvalid AS "isValid"
					FROM pg_index i
					INNER JOIN pg_class c ON i.indexrelid = c.oid
					WHERE c.relname = $1 AND c.relkind = 'i' AND pg_table_is_visible(c.oid)
				`, [index.name]);
				if (rows[0]?.isValid === true) continue;
				if (rows.length > 0) {
					await queryRunner.query(`DROP INDEX ${concurrently}IF EXISTS "${index.name}"`);
				}
				await queryRunner.query(index.sql(concurrently));
			} else {
				await queryRunner.query(index.sql('').replace('CREATE INDEX "', 'CREATE INDEX IF NOT EXISTS "'));
			}
		}

		await queryRunner.query(`ANALYZE "chat_message"`);
	}

	async down(queryRunner) {
		const concurrently = concurrentlyIfAllowed(queryRunner);
		for (const index of [...indexes].reverse()) {
			await queryRunner.query(`DROP INDEX ${concurrently}IF EXISTS "${index.name}"`);
		}
	}
}
