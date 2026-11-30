/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/** `agents/sessions/sticker-list` 与审查镜像 `session-review/sticker-list` 共用的响应结构 */
export const stickerListRes = {
	type: 'object',
	optional: false, nullable: false,
	properties: {
		siteEnabled: { type: 'boolean' },
		emojis: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					name: { type: 'string' },
					description: { type: 'string' },
					enabled: { type: 'boolean' },
				},
				required: ['name', 'description', 'enabled'],
			},
		},
		characterStickers: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					key: { type: 'string' },
					description: { type: 'string' },
					file: { type: 'object', ref: 'DriveFile', nullable: true },
					enabled: { type: 'boolean' },
				},
				required: ['key', 'description', 'file', 'enabled'],
			},
		},
	},
	required: ['siteEnabled', 'emojis', 'characterStickers'],
} as const;
