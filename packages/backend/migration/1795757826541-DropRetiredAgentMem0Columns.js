/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * Drop retired Aliyun DashScope / Mem0 configuration columns from `meta` and `agent_session`.
 */
export class DropRetiredAgentMem0Columns1795757826541 {
	name = 'DropRetiredAgentMem0Columns1795757826541';

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN IF EXISTS "agentLongMemoryAddEveryNRounds"`);
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN IF EXISTS "agentLongMemoryAddMaxRounds"`);
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN IF EXISTS "agentLongMemoryInjectMaxChars"`);
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN IF EXISTS "agentLongMemoryMinScore"`);
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN IF EXISTS "agentLongMemoryTopK"`);
		await queryRunner.query(`ALTER TABLE "agent_session" DROP COLUMN IF EXISTS "agentLongMemoryEnabled"`);

		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0AddMemoryEveryNRounds"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0AddMemoryMaxRounds"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0InjectMaxChars"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0TopK"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0ProjectId"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0OrgId"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0ApiBaseUrl"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0ApiKey"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN IF EXISTS "agentMem0Enabled"`);
	}

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0Enabled" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0ApiKey" text`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0ApiBaseUrl" character varying(512)`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0OrgId" character varying(128)`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0ProjectId" character varying(128)`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0TopK" integer NOT NULL DEFAULT 8`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0InjectMaxChars" integer NOT NULL DEFAULT 4000`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0AddMemoryMaxRounds" integer NOT NULL DEFAULT 3`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentMem0AddMemoryEveryNRounds" integer NOT NULL DEFAULT 1`);

		await queryRunner.query(`ALTER TABLE "agent_session" ADD "agentLongMemoryEnabled" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD "agentLongMemoryTopK" integer NOT NULL DEFAULT 8`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD "agentLongMemoryMinScore" double precision`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD "agentLongMemoryInjectMaxChars" integer NOT NULL DEFAULT 4000`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD "agentLongMemoryAddMaxRounds" integer`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD "agentLongMemoryAddEveryNRounds" integer`);
	}
}
