/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DI } from '@/di-symbols.js';
import { bindThis } from '@/decorators.js';

/**
 * 下架模型的引用探测：下架是为了让历史记录里的模型 id 仍可解析；
 * 从未被任何数据引用过的下架模型没有保留价值，保存站点设置时可直接删除。
 */
@Injectable()
export class AgentModelPruneService {
	constructor(
		@Inject(DI.db)
		private db: DataSource,
	) {}

	/**
	 * 返回 `ids` 中仍被数据库任一处引用的 id：会话选择（对话/压缩/生图/识图）、
	 * 用量日志、生图记录、便签压缩记录、用户模型上报。
	 * 模型更新公告只存名称快照、不依赖配置，不算引用。
	 * 任何一处查询失败都向上抛出，调用方须视为「无法确认未引用」而不删除。
	 */
	@bindThis
	public async findReferencedIds(ids: readonly string[]): Promise<Set<string>> {
		const unique = [...new Set(ids.filter(id => id !== ''))];
		if (unique.length === 0) return new Set();
		const rows: Array<{ id: string }> = await this.db.query(
			`SELECT DISTINCT "id" FROM (
				SELECT "agentModelId" AS "id" FROM "agent_session" WHERE "agentModelId" = ANY($1::text[])
				UNION ALL SELECT "agentCompressionModelId" FROM "agent_session" WHERE "agentCompressionModelId" = ANY($1::text[])
				UNION ALL SELECT "agentImageModelId" FROM "agent_session" WHERE "agentImageModelId" = ANY($1::text[])
				UNION ALL SELECT "agentVisionModelId" FROM "agent_session" WHERE "agentVisionModelId" = ANY($1::text[])
				UNION ALL SELECT "modelId" FROM "agent_model_usage_log" WHERE "modelId" = ANY($1::text[])
				UNION ALL SELECT "imageModelId" FROM "agent_image_generation" WHERE "imageModelId" = ANY($1::text[])
				UNION ALL SELECT "lastModelId" FROM "agent_session_compression_sticky" WHERE "lastModelId" = ANY($1::text[])
				UNION ALL SELECT "modelId" FROM "agent_model_report" WHERE "modelId" = ANY($1::text[])
			) AS "refs"`,
			[unique],
		);
		return new Set(rows.map(row => row.id));
	}

	/**
	 * 从 `models` 中剔除「已下架且从未被引用」的项。
	 * `isUnlisted` 判定下架；`alwaysKeep` 为当前仍被站点设置引用的 id（如各类默认模型）。
	 */
	@bindThis
	public async pruneUnreferenced<T extends { id: string }>(
		models: readonly T[],
		isUnlisted: (model: T) => boolean,
		alwaysKeep: ReadonlySet<string> = new Set(),
	): Promise<{ kept: T[]; pruned: T[] }> {
		const candidates = models.filter(model => isUnlisted(model) && !alwaysKeep.has(model.id));
		if (candidates.length === 0) return { kept: [...models], pruned: [] };
		const referenced = await this.findReferencedIds(candidates.map(model => model.id));
		const prunedSet = new Set(candidates.filter(model => !referenced.has(model.id)).map(model => model.id));
		return {
			kept: models.filter(model => !prunedSet.has(model.id)),
			pruned: models.filter(model => prunedSet.has(model.id)),
		};
	}
}
