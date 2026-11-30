/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 去掉「默认识图模型」概念：未选择时用第一个可用识图模型（管理页拖拽顺序即优先级），
 * 与对话模型的「第一个模型」兜底同口径。
 */
export class DropAgentVisionDefaultModelId1796000000000 {
	name = 'DropAgentVisionDefaultModelId1796000000000';

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentVisionDefaultModelId"`);
	}

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentVisionDefaultModelId" character varying(128)`);
	}
}
