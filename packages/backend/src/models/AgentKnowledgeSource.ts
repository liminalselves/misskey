/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, Column, PrimaryColumn, JoinColumn, OneToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiAgentCharacter } from './AgentCharacter.js';

/**
 * 角色外部知识源（MCP 检索服务器）配置。
 * 独立成表而非挂在角色上：角色字段会进入发布快照/对比/导出，访问令牌不得随之外流。
 * allowed 为管理员白名单开关，移出白名单只置 false，作者配置保留。
 */
@Entity('agent_knowledge_source')
export class MiAgentKnowledgeSource {
	@PrimaryColumn(id())
	public characterId: MiAgentCharacter['id'];

	@OneToOne(() => MiAgentCharacter, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'characterId', foreignKeyConstraintName: 'FK_agent_knowledge_source_character' })
	public character: MiAgentCharacter | null;

	@Column('timestamp with time zone')
	public createdAt: Date;

	@Column('timestamp with time zone')
	public updatedAt: Date;

	@Column('boolean', { default: false })
	public allowed: boolean;

	@Column('boolean', { default: false })
	public enabled: boolean;

	@Column('varchar', { length: 1024, nullable: true })
	public url: string | null;

	@Column('varchar', { length: 2048, nullable: true })
	public authToken: string | null;

	@Column('varchar', { length: 128, default: 'search' })
	public toolName: string;

	@Column('integer', { default: 3 })
	public historyCount: number;

	@Column('integer', { default: 1500 })
	public maxTokens: number;
}
