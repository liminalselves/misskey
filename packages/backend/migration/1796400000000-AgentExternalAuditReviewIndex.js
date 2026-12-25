/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class AgentExternalAuditReviewIndex1796400000000 {
	name = 'AgentExternalAuditReviewIndex1796400000000';

	/** @param {import('typeorm').QueryRunner} queryRunner */
	async up(queryRunner) {
		await queryRunner.query(`CREATE INDEX "IDX_agent_external_audit_log_pending_review" ON "agent_external_audit_log" ("userId", "sessionId", "createdAt") WHERE "status" = 'block' AND "reviewIgnoredAt" IS NULL`);
	}

	/** @param {import('typeorm').QueryRunner} queryRunner */
	async down(queryRunner) {
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_agent_external_audit_log_pending_review"`);
	}
}
