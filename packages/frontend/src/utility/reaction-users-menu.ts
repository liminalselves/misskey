/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as Misskey from 'misskey-js';
import { userPage } from '@@/js/user.js';
import type { MenuItem } from '@/types/menu.js';
import { mainRouter } from '@/router.js';

/**
 * Menu rows listing who reacted: the touch substitute of the "who reacted" hover tooltip.
 * Rows open the user's page.
 */
export function reactionUsersMenuItems(label: string, users: Misskey.entities.UserLite[], total: number): MenuItem[] {
	const items: MenuItem[] = [{ type: 'label', text: label }];
	for (const user of users) {
		items.push({
			type: 'user',
			user: user as Misskey.entities.User,
			action: () => {
				mainRouter.pushByPath(userPage(user));
			},
		});
	}
	if (total > users.length) {
		items.push({ type: 'label', text: `+${total - users.length}` });
	}
	return items;
}
