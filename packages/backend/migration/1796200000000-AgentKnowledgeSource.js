/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * 角色外部知识源（MCP 检索服务器）配置表，以及全站开关与超时。
 */
export class AgentKnowledgeSource1796200000000 {
	name = 'AgentKnowledgeSource1796200000000';

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "agent_knowledge_source" ("characterId" character varying(32) NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "allowed" boolean NOT NULL DEFAULT false, "enabled" boolean NOT NULL DEFAULT false, "url" character varying(1024), "authToken" character varying(2048), "toolName" character varying(128) NOT NULL DEFAULT 'search', "historyCount" integer NOT NULL DEFAULT 3, "maxTokens" integer NOT NULL DEFAULT 1500, CONSTRAINT "PK_agent_knowledge_source" PRIMARY KEY ("characterId"))`);
		await queryRunner.query(`ALTER TABLE "agent_knowledge_source" ADD CONSTRAINT "FK_agent_knowledge_source_character" FOREIGN KEY ("characterId") REFERENCES "agent_character"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentKnowledgeEnabled" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "meta" ADD "agentKnowledgeTimeoutMs" integer NOT NULL DEFAULT 3000`);
	}

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "agentKnowledgeTimeoutMs"`);
		await queryRunner.query(`ALTER TABLE "meta" DROP COLUMN "agentKnowledgeEnabled"`);
		await queryRunner.query(`ALTER TABLE "agent_knowledge_source" DROP CONSTRAINT "FK_agent_knowledge_source_character"`);
		await queryRunner.query(`DROP TABLE "agent_knowledge_source"`);
	}
}
