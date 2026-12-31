/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, Index, Column, PrimaryColumn, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiAgentLottery } from './AgentLottery.js';

/** 智能体抽奖奖品档位配置 */
@Entity('agent_lottery_prize')
@Index('IDX_agent_lottery_prize_lottery_order', ['lotteryId', 'tierOrder'])
export class MiAgentLotteryPrize {
	@PrimaryColumn(id())
	public id: string;

	@Column({ ...id() })
	public lotteryId: MiAgentLottery['id'];

	@ManyToOne(() => MiAgentLottery, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'lotteryId', foreignKeyConstraintName: 'FK_agent_lottery_prize_lottery' })
	public lottery: MiAgentLottery | null;

	@Column('integer', { comment: '1-based tier display and visual priority order.' })
	public tierOrder: number;

	@Column('varchar', { length: 64, comment: 'Prize tier label such as first prize or second prize.' })
	public tierName: string;

	@Column('varchar', { length: 120, nullable: true, comment: 'Optional prize title; falls back to credit amount when null.' })
	public prizeLabel: string | null;

	@Column('double precision', { comment: 'Credit amount awarded for this prize.' })
	public creditAmount: number;

	@Column('integer', { comment: 'Configured total number of copies for this prize.' })
	public totalQuantity: number;

	@Column('integer', { comment: 'Remaining unclaimed copies for this prize.' })
	public remainingQuantity: number;

	constructor(data: Partial<MiAgentLotteryPrize>) {
		if (data == null) return;
		for (const [k, v] of Object.entries(data)) {
			(this as any)[k] = v;
		}
	}
}
