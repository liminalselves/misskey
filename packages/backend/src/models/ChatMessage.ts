/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PrimaryColumn, Entity, Index, JoinColumn, Column, ManyToOne } from 'typeorm';
import { id } from './util/id.js';
import { MiUser } from './User.js';
import { MiDriveFile } from './DriveFile.js';
import { MiChatRoom } from './ChatRoom.js';

@Entity('chat_message')
// 以下インデックスはマイグレーションで DEFINITION（部分条件・DESC）を持つため synchronize: false。
// 実体は migration/1770400000001・1784200000000・1796600000000 に従う。
@Index('IDX_chat_message_1on1_timeline', { synchronize: false })
@Index('IDX_chat_message_1on1_from', { synchronize: false })
@Index('IDX_chat_message_1on1_to', { synchronize: false })
@Index('IDX_chat_message_room_timeline', { synchronize: false })
@Index('IDX_chat_message_from_active_id', { synchronize: false })
@Index('IDX_chat_message_to_active_id', { synchronize: false })
export class MiChatMessage {
	@PrimaryColumn(id())
	public id: string;

	@Index()
	@Column({
		...id(),
	})
	public fromUserId: MiUser['id'];

	@ManyToOne(() => MiUser, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public fromUser: MiUser | null;

	@Index()
	@Column({
		...id(), nullable: true,
	})
	public toUserId: MiUser['id'] | null;

	@ManyToOne(() => MiUser, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public toUser: MiUser | null;

	@Index()
	@Column({
		...id(), nullable: true,
	})
	public toRoomId: MiChatRoom['id'] | null;

	@ManyToOne(() => MiChatRoom, {
		onDelete: 'CASCADE',
	})
	@JoinColumn()
	public toRoom: MiChatRoom | null;

	@Column('varchar', {
		length: 4096, nullable: true,
	})
	public text: string | null;

	@Column('varchar', {
		length: 512, nullable: true,
	})
	public uri: string | null;

	@Column({
		...id(),
		array: true, default: '{}',
	})
	public reads: MiUser['id'][];

	// fileId の FK チェックで drive_file 削除時の全表走査を避けるためのインデックス（migration/1784200000000）
	@Index('IDX_chat_message_fileId')
	@Column({
		...id(),
		nullable: true,
	})
	public fileId: MiDriveFile['id'] | null;

	@ManyToOne(() => MiDriveFile, {
		onDelete: 'SET NULL',
	})
	@JoinColumn()
	public file: MiDriveFile | null;

	@Column('varchar', {
		length: 1024, array: true, default: '{}',
	})
	public reactions: string[];

	// 引用消息
	@Index('IDX_f747e8c550656a9389dd5e2f92')
	@Column({
		...id(),
		nullable: true,
	})
	public replyId: MiChatMessage['id'] | null;

	@ManyToOne(() => MiChatMessage, {
		onDelete: 'SET NULL',
	})
	@JoinColumn()
	public reply: MiChatMessage | null;

	@Column('timestamp with time zone', {
		nullable: true,
		comment: 'The date and time when the message was recalled.',
	})
	public recalledAt: Date | null;

	@Column({
		...id(),
		nullable: true,
		comment: 'The ID of the user who recalled the message.',
	})
	public recalledById: MiUser['id'] | null;

	@ManyToOne(() => MiUser, {
		onDelete: 'SET NULL',
	})
	@JoinColumn({ name: 'recalledById', foreignKeyConstraintName: 'FK_chat_message_recalledById' })
	public recalledBy: MiUser | null;

	@Column('varchar', {
		length: 32,
		nullable: true,
		comment: 'System notice type (memberJoined / memberInvitedJoined / memberLeft); NULL for normal messages.',
	})
	public systemType: 'memberJoined' | 'memberInvitedJoined' | 'memberLeft' | null;
}
