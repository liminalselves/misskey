/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 生图全局超时配置：上游生成总超时秒数与结果图片下载超时秒数。
 */
export class AgentImageTimeoutSettings1796500000000 {
	name = 'AgentImageTimeoutSettings1796500000000';

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentImageRequestTimeoutSeconds" integer NOT NULL DEFAULT 180`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentImageDownloadTimeoutSeconds" integer NOT NULL DEFAULT 60`);
	}

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "agentImageDownloadTimeoutSeconds"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "agentImageRequestTimeoutSeconds"`);
	}
}
