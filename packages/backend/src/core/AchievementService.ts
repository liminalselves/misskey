/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import type { UserProfilesRepository } from '@/models/_.js';
import type { MiUser } from '@/models/User.js';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';
import { NotificationService } from '@/core/NotificationService.js';
import { ACHIEVEMENT_TYPES } from '@/models/UserProfile.js';

@Injectable()
export class AchievementService {
	constructor(
		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		private notificationService: NotificationService,
	) {
	}

	@bindThis
	public async create(
		userId: MiUser['id'],
		type: typeof ACHIEVEMENT_TYPES[number],
	): Promise<void> {
		if (!ACHIEVEMENT_TYPES.includes(type)) return;

		const date = Date.now();

		// fork: append in a single conditional UPDATE. Server-side triggers can grant several
		// achievements at once; a read-modify-write of the whole array would let them overwrite each other.
		const result = await this.userProfilesRepository.createQueryBuilder()
			.update()
			.set({
				achievements: () => '"achievements" || jsonb_build_array(jsonb_build_object(\'name\', CAST(:name AS text), \'unlockedAt\', CAST(:unlockedAt AS bigint)))',
			})
			.where('"userId" = :userId', { userId })
			.andWhere('NOT ("achievements" @> jsonb_build_array(jsonb_build_object(\'name\', CAST(:name AS text))))')
			.setParameters({ name: type, unlockedAt: date })
			.execute();

		if ((result.affected ?? 0) === 0) return;

		this.notificationService.createNotification(userId, 'achievementEarned', {
			achievement: type,
		});
	}
}
