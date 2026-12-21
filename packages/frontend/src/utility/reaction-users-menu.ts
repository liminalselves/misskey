/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'misskey-js';
import { userPage } from '@@/js/user.js';
import MkReactionUsersDialog from '@/components/MkReactionUsersDialog.vue';
import type { MenuItem } from '@/types/menu.js';
import { mainRouter } from '@/router.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';

/** Reactors shown inline in a menu / tooltip; the rest is behind "view all". */
export const REACTION_USERS_PREVIEW = 10;

/** A note's reactors are paged from the server; a chat message already carries all of them. */
export type ReactionUsersSource = { noteId: string; reaction: string } | { users: Misskey.entities.UserLite[]; reaction: string };

export function openReactionUsersDialog(source: ReactionUsersSource, count: number) {
	const { dispose } = os.popup(MkReactionUsersDialog, {
		...source,
		count,
	}, {
		closed: () => dispose(),
	});
}

/**
 * Menu rows listing who reacted: the touch substitute of the "who reacted" hover tooltip.
 * Rows open the user's page; when more people reacted than are shown, a row opens the full paged list.
 */
export function reactionUsersMenuItems(
	label: string,
	users: Misskey.entities.UserLite[],
	total: number,
	source: ReactionUsersSource,
): MenuItem[] {
	const items: MenuItem[] = [{ type: 'label', text: label }];
	for (const user of users.slice(0, REACTION_USERS_PREVIEW)) {
		items.push({
			type: 'user',
			user: user as Misskey.entities.User,
			action: () => {
				mainRouter.pushByPath(userPage(user));
			},
		});
	}
	const hidden = Math.max(total, users.length) - Math.min(users.length, REACTION_USERS_PREVIEW);
	if (hidden > 0) {
		items.push({
			type: 'button',
			icon: 'ti ti-users',
			text: `${i18n.ts.showMore} (+${hidden})`,
			action: () => openReactionUsersDialog(source, Math.max(total, users.length)),
		});
	}
	return items;
}
