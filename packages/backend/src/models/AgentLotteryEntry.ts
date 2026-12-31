/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, Index, Column, PrimaryColumn, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiAgentLottery } from './AgentLottery.js';
import { MiAgentLotteryPrize } from './AgentLotteryPrize.js';

/** 用户在单场抽奖活动中的弹窗状态、参与记录与中奖结果 */
@Entity('agent_lottery_entry')
@Index('IDX_agent_lottery_entry_lottery_user', ['lotteryId', 'userId'], { unique: true })
@Index('IDX_agent_lottery_entry_lottery_drawn', ['lotteryId', 'drawnAt'])
@Index('IDX_agent_lottery_entry_user_drawn', ['userId', 'drawnAt'])
export class MiAgentLotteryEntry {
	@PrimaryColumn(id())
	public id: string;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('timestamp with time zone')
	public updatedAt: Date;

	@Column({ ...id() })
	public lotteryId: MiAgentLottery['id'];

	@ManyToOne(() => MiAgentLottery, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'lotteryId', foreignKeyConstraintName: 'FK_agent_lottery_entry_lottery' })
	public lottery: MiAgentLottery | null;

	@Column({ ...id() })
	public userId: MiUser['id'];

	@ManyToOne(() => MiUser, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId', foreignKeyConstraintName: 'FK_agent_lottery_entry_user' })
	public user: MiUser | null;

	@Column('timestamp with time zone', { nullable: true, comment: 'When the user clicked participate and entered the lottery page.' })
	public enteredAt: Date | null;

	@Column('timestamp with time zone', { nullable: true, comment: 'When the user checked do-not-show-again and closed the popup.' })
	public dismissedAt: Date | null;

	@Column('timestamp with time zone', { nullable: true, comment: 'When the user executed their draw.' })
	public drawnAt: Date | null;

	@Column({ ...id(), nullable: true })
	public prizeId: MiAgentLotteryPrize['id'] | null;

	@ManyToOne(() => MiAgentLotteryPrize, { onDelete: 'SET NULL' })
	@JoinColumn({ name: 'prizeId', foreignKeyConstraintName: 'FK_agent_lottery_entry_prize' })
	public prize: MiAgentLotteryPrize | null;

	@Column('integer', { nullable: true, comment: 'Snapshot of won prize tier order.' })
	public tierOrderSnapshot: number | null;

	@Column('varchar', { length: 64, nullable: true, comment: 'Snapshot of won prize tier name.' })
	public tierNameSnapshot: string | null;

	@Column('varchar', { length: 120, nullable: true, comment: 'Snapshot of won prize custom label.' })
	public prizeLabelSnapshot: string | null;

	@Column('double precision', { nullable: true, comment: 'Awarded credit amount.' })
	public creditAmount: number | null;

	@Column({ ...id(), nullable: true, comment: 'Associated agent_model_usage_log id for the reward.' })
	public usageLogId: string | null;

	constructor(data: Partial<MiAgentLotteryEntry>) {
		if (data == null) return;
		for (const [k, v] of Object.entries(data)) {
			(this as any)[k] = v;
		}
	}
}
