/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class AgentLotteries1796700000000 {
	name = 'AgentLotteries1796700000000';

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE IF NOT EXISTS "agent_lottery" (
			"id" varchar(32) NOT NULL,
			"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"createdById" varchar(32),
			"name" varchar(120) NOT NULL,
			"description" varchar(2000) NOT NULL DEFAULT '',
			"startsAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"endsAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"stoppedAt" TIMESTAMP WITH TIME ZONE,
			"stoppedById" varchar(32),
			CONSTRAINT "PK_agent_lottery" PRIMARY KEY ("id")
		)`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery"."name" IS 'Lottery display name, also written as credit reward reason.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery"."description" IS 'Lottery introduction text shown in popup and lottery page.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery"."startsAt" IS 'Lottery start time; defaults to publish time.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery"."endsAt" IS 'Lottery end time.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery"."stoppedAt" IS 'Manual stop timestamp set by an administrator, if stopped early.'`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_agent_lottery_time" ON "agent_lottery" ("startsAt", "endsAt")`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_agent_lottery_created_at" ON "agent_lottery" ("createdAt")`);
		await queryRunner.query(`ALTER TABLE "agent_lottery" ADD CONSTRAINT "FK_agent_lottery_created_by" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "agent_lottery" ADD CONSTRAINT "FK_agent_lottery_stopped_by" FOREIGN KEY ("stoppedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

		await queryRunner.query(`CREATE TABLE IF NOT EXISTS "agent_lottery_prize" (
			"id" varchar(32) NOT NULL,
			"lotteryId" varchar(32) NOT NULL,
			"tierOrder" integer NOT NULL,
			"tierName" varchar(64) NOT NULL,
			"prizeLabel" varchar(120),
			"creditAmount" double precision NOT NULL,
			"totalQuantity" integer NOT NULL,
			"remainingQuantity" integer NOT NULL,
			CONSTRAINT "PK_agent_lottery_prize" PRIMARY KEY ("id")
		)`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_prize"."tierOrder" IS '1-based tier display and visual priority order.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_prize"."tierName" IS 'Prize tier label such as first prize or second prize.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_prize"."prizeLabel" IS 'Optional prize title; falls back to credit amount when null.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_prize"."creditAmount" IS 'Credit amount awarded for this prize.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_prize"."totalQuantity" IS 'Configured total number of copies for this prize.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_prize"."remainingQuantity" IS 'Remaining unclaimed copies for this prize.'`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_agent_lottery_prize_lottery_order" ON "agent_lottery_prize" ("lotteryId", "tierOrder")`);
		await queryRunner.query(`ALTER TABLE "agent_lottery_prize" ADD CONSTRAINT "FK_agent_lottery_prize_lottery" FOREIGN KEY ("lotteryId") REFERENCES "agent_lottery"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

		await queryRunner.query(`CREATE TABLE IF NOT EXISTS "agent_lottery_entry" (
			"id" varchar(32) NOT NULL,
			"createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
			"lotteryId" varchar(32) NOT NULL,
			"userId" varchar(32) NOT NULL,
			"enteredAt" TIMESTAMP WITH TIME ZONE,
			"dismissedAt" TIMESTAMP WITH TIME ZONE,
			"drawnAt" TIMESTAMP WITH TIME ZONE,
			"prizeId" varchar(32),
			"tierOrderSnapshot" integer,
			"tierNameSnapshot" varchar(64),
			"prizeLabelSnapshot" varchar(120),
			"creditAmount" double precision,
			"usageLogId" varchar(32),
			CONSTRAINT "PK_agent_lottery_entry" PRIMARY KEY ("id")
		)`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."enteredAt" IS 'When the user clicked participate and entered the lottery page.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."dismissedAt" IS 'When the user checked do-not-show-again and closed the popup.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."drawnAt" IS 'When the user executed their draw.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."tierOrderSnapshot" IS 'Snapshot of won prize tier order.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."tierNameSnapshot" IS 'Snapshot of won prize tier name.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."prizeLabelSnapshot" IS 'Snapshot of won prize custom label.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."creditAmount" IS 'Awarded credit amount.'`);
		await queryRunner.query(`COMMENT ON COLUMN "agent_lottery_entry"."usageLogId" IS 'Associated agent_model_usage_log id for the reward.'`);
		await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_agent_lottery_entry_lottery_user" ON "agent_lottery_entry" ("lotteryId", "userId")`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_agent_lottery_entry_lottery_drawn" ON "agent_lottery_entry" ("lotteryId", "drawnAt")`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_agent_lottery_entry_user_drawn" ON "agent_lottery_entry" ("userId", "drawnAt")`);
		await queryRunner.query(`ALTER TABLE "agent_lottery_entry" ADD CONSTRAINT "FK_agent_lottery_entry_lottery" FOREIGN KEY ("lotteryId") REFERENCES "agent_lottery"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "agent_lottery_entry" ADD CONSTRAINT "FK_agent_lottery_entry_user" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "agent_lottery_entry" ADD CONSTRAINT "FK_agent_lottery_entry_prize" FOREIGN KEY ("prizeId") REFERENCES "agent_lottery_prize"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
	}

	/**
	 * @param {import('typeorm').QueryRunner} queryRunner
	 */
	async down(queryRunner) {
		await queryRunner.query(`DROP TABLE IF EXISTS "agent_lottery_entry"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "agent_lottery_prize"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "agent_lottery"`);
	}
}
