/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 会话级表情包设置：功能开关（默认开启）与被禁用的表情包 id 列表。
 */
export class AgentSessionStickerSettings1796100000000 {
	name = 'AgentSessionStickerSettings1796100000000';

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "agent_session" ADD "stickerEnabled" boolean NOT NULL DEFAULT true`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD "stickerDisabled" jsonb NOT NULL DEFAULT '[]'`);
	}

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN "stickerDisabled"`);
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN "stickerEnabled"`);
	}
}
