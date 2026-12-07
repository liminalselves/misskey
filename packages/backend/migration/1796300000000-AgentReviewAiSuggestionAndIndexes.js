/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 1. meta 增加 agentReviewAutoAiEnabled
 * 2. agent_character / agent_dialogue_style 增加 reviewAiSuggestion 与 (reviewStatus, updatedAt, id) 复合索引
 * 3. agent_session.dialogueStyleId 外键改为 ON DELETE SET NULL
 */
export class AgentReviewAiSuggestionAndIndexes1796300000000 {
	name = 'AgentReviewAiSuggestionAndIndexes1796300000000';

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentReviewAutoAiEnabled" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`COMMENT ON COLUMN "meta"."agentReviewAutoAiEnabled" IS '智能体待审核项提交时是否自动触发 AI 初审建议'`);

		await queryRunner.query(`ALTER TABLE "agent_character" ADD "reviewAiSuggestion" jsonb DEFAULT NULL`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_character"."reviewAiSuggestion" IS '待审条目 AI 初审建议'`);

		await queryRunner.query(`ALTER TABLE "agent_dialogue_style" ADD "reviewAiSuggestion" jsonb DEFAULT NULL`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_dialogue_style"."reviewAiSuggestion" IS '待审条目 AI 初审建议'`);

		await queryRunner.query(`CREATE INDEX "IDX_agent_character_reviewStatus_updatedAt_id" ON "agent_character" ("reviewStatus", "updatedAt", "id")`);
		await queryRunner.query(`CREATE INDEX "IDX_agent_dialogue_style_reviewStatus_updatedAt_id" ON "agent_dialogue_style" ("reviewStatus", "updatedAt", "id")`);

		await queryRunner.query(`
			DO $$
			DECLARE
				fk_name text;
			BEGIN
				FOR fk_name IN
					SELECT c.conname
					FROM pg_constraint c
					JOIN pg_class t ON c.conrelid = t.oid
					JOIN pg_namespace n ON n.oid = t.relnamespace
					JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(c.conkey)
					WHERE n.nspname = current_schema()
						AND t.relname = 'agent_session'
						AND c.contype = 'f'
						AND a.attname = 'dialogueStyleId'
				LOOP
					EXECUTE format('ALTER TABLE "agent_session" DROP CONSTRAINT %I', fk_name);
				END LOOP;
			END $$;
		`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD CONSTRAINT "FK_3ce6f23f223c6a307daab77c1c3" FOREIGN KEY ("dialogueStyleId") REFERENCES "agent_dialogue_style"("id") ON DELETE SET NULL ON UPDATE NO ACTION NOT VALID`);
	}

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`
			DO $$
			DECLARE
				fk_name text;
			BEGIN
				FOR fk_name IN
					SELECT c.conname
					FROM pg_constraint c
					JOIN pg_class t ON c.conrelid = t.oid
					JOIN pg_namespace n ON n.oid = t.relnamespace
					JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(c.conkey)
					WHERE n.nspname = current_schema()
						AND t.relname = 'agent_session'
						AND c.contype = 'f'
						AND a.attname = 'dialogueStyleId'
				LOOP
					EXECUTE format('ALTER TABLE "agent_session" DROP CONSTRAINT %I', fk_name);
				END LOOP;
			END $$;
		`);
		await queryRunner.query(`ALTER TABLE "agent_session" ADD CONSTRAINT "FK_3ce6f23f223c6a307daab77c1c3" FOREIGN KEY ("dialogueStyleId") REFERENCES "agent_dialogue_style"("id") ON DELETE CASCADE ON UPDATE NO ACTION NOT VALID`);

		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_agent_dialogue_style_reviewStatus_updatedAt_id"`);
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_agent_character_reviewStatus_updatedAt_id"`);

		await queryRunner.query(`ALTER TABLE "agent_dialogue_style" DROP COLUMN "reviewAiSuggestion"`);
		await queryRunner.query(`ALTER TABLE "agent_character" DROP COLUMN "reviewAiSuggestion"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "agentReviewAutoAiEnabled"`);
	}
}
