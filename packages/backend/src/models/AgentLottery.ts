/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, Index, Column, PrimaryColumn, JoinColumn, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';

export const agentLotteryStatuses = ['scheduled', 'active', 'ended', 'stopped'] as const;
export type AgentLotteryStatus = typeof agentLotteryStatuses[number];

/** 智能体额度抽奖活动 */
@Entity('agent_lottery')
@Index('IDX_agent_lottery_time', ['startsAt', 'endsAt'])
@Index('IDX_agent_lottery_created_at', ['createdAt'])
export class MiAgentLottery {
	@PrimaryColumn(id())
	public id: string;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('timestamp with time zone')
	public updatedAt: Date;

	@Column({ ...id(), nullable: true })
	public createdById: MiUser['id'] | null;

	@ManyToOne(() => MiUser, { onDelete: 'SET NULL' })
	@JoinColumn({ name: 'createdById', foreignKeyConstraintName: 'FK_agent_lottery_created_by' })
	public createdBy: MiUser | null;

	@Column('varchar', { length: 120, comment: 'Lottery display name, also written as credit reward reason.' })
	public name: string;

	@Column('varchar', { length: 2000, default: '', comment: 'Lottery introduction text shown in popup and lottery page.' })
	public description: string;

	@Column('timestamp with time zone', { comment: 'Lottery start time; defaults to publish time.' })
	public startsAt: Date;

	@Column('timestamp with time zone', { comment: 'Lottery end time.' })
	public endsAt: Date;

	@Column('timestamp with time zone', { nullable: true, comment: 'Manual stop timestamp set by an administrator, if stopped early.' })
	public stoppedAt: Date | null;

	@Column({ ...id(), nullable: true })
	public stoppedById: MiUser['id'] | null;

	@ManyToOne(() => MiUser, { onDelete: 'SET NULL' })
	@JoinColumn({ name: 'stoppedById', foreignKeyConstraintName: 'FK_agent_lottery_stopped_by' })
	public stoppedBy: MiUser | null;

	constructor(data: Partial<MiAgentLottery>) {
		if (data == null) return;
		for (const [k, v] of Object.entries(data)) {
			(this as any)[k] = v;
		}
	}
}
