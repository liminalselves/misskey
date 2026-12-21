# 智能体外审模型

在管理端「智能体设置 → 外审」添加模型，填写 API Key 后保存。模型按优先级调用，沿用现有超时、失败切换、自动禁用和失败放行策略。

| 模型类型 | 请求端点 | 请求格式 |
| --- | --- | --- |
| OpenAI 兼容 | Base URL 自动追加 `/chat/completions`；已以 completions 结尾则原样使用 | `messages` |
| 阿里云百炼决策模型 | 完整端点，路径以 `/compatible-mode/v1/systemone` 结尾 | `state` 为审核文本字符串 |
| JEV 决策模型 | 完整端点，路径以 `/v1/systemone` 结尾 | `state` 为 `{ "用户侧": 用户内容, "模型侧": 模型回复 }` |

选择 JEV 时，空端点默认填入 `https://pool.futureppo.top/v1/systemone`，空上游模型名默认填入 `jev-1.13.0`。已有字段不会被覆盖，端点和模型名均可修改；密钥由管理员填写，不内置。

两个决策类型均使用 `questions.content_safety`，以启用的违规条目 ID 生成 `criteria`；`allow` 表示放行，`other_high_risk` 表示其他高风险。返回读取 `answers.content_safety.choice` 和 `confidence`，普通违规条目使用配置的固定原因。JEV 示例中的问题名和选项名是自定义键，不要求使用示例的中文名称。

请求禁止重定向；完整响应体读取包含在单模型超时内，上限 2 MiB。失败仍按现有顺序切换模型或放行；`sessions/show` 的回复占位自愈阈值为 5 分钟基础预算加当前有效外审模型的串行超时总额，不能仅凭上一轮 assistant 消息解除本轮占位。

模型类型白名单与端点规则分别维护在 `packages/backend/src/models/AgentExternalAuditProvider.ts` 和 `packages/backend/src/core/agent-external-audit-providers.ts`。新增类型须同步管理端选项、请求格式与解析；配置保存和健康统计使用后端白名单。不涉及新增数据库列，无需迁移。

## 广场角色与文风 AI 初审

AI 初审复用外审模型配置，但不改变会话外审的请求与判定。OpenAI 兼容初审请求使用 2048 token 的输出预算；上游明确报告 `finish_reason: length` 时，按 8192 token 对同一模型重试一次，两次请求（含响应体读取）共用单模型超时。再次截断、没有最终正文、上游过滤或拒答时，按配置顺序尝试后续模型；不把推理文本或截断内容当成审核建议。所有模型均失败时保存最后一次失败原因，条目维持待审状态。

手动或自动初审在尝试模型前，将本稿次的执行状态保存为 `pending`。待处理列表和独立审查页在读取到该状态时轮询，刷新不会丢失进度。运行中按当前稿次和已保存状态做条件更新；重复触发不会再请求模型，后端中断时执行期限到期后可重试，旧任务不能覆盖新结果。

## 人工复审

- 复审以「用户 + 会话」为唯一口径：同一用户在不同会话的拦截各成一组（无会话的记录自成一组），只有自身达到触发阈值的会话组才进入复审；同一用户的多个会话不合并计数。明细上限 50 条也按组计算。组头提供「查看会话」；`blockCount`/`reviewUntilId` 为组内值，`userReviewUntilId` 为该用户全部会话的上界。「处理」默认只勾选本组会话（可补选其他会话），同时封禁用户时用 `userReviewUntilId` 清该用户全部证据；「忽略」传 `sessionId`（含 null）只忽略本组。
- 仅统计 `status = block` 且 `reviewIgnoredAt IS NULL` 的记录。每条启用规则独立判断：未审阅记录在任一历史时间窗口内达到阈值，即进入复审；不是累计总数达标，也不是查询时只看最近 N 分钟。任意一条规则达标即可，缺省 `enabled` 与设置页一致视为启用。规则没有统计范围选项。
- 待复审记录与证据不会随时间流逝自动消失。列表保留该组全部未审阅拦截记录；封禁用户或会话本身不等于完成复审，仍展示封禁状态供管理员判断。完成状态统一由 `reviewIgnoredAt` 表示，沿用现有字段，无需迁移。
- 每组只返回最近 50 条明细（含文本），`blockCount` 仍是该组全部未审阅记录数；页面超出时提示“仅显示最近 N 条”。列表同时返回 `reviewUntilId`（该组被计入证据的最大记录 ID）作为操作上界。
- 「忽略」按 `userId + sessionId + untilId` 标记该组截至上界的全部未审阅拦截，不受明细条数限制；接口仍兼容按 `ids` 标记。「快捷处理」只封禁会话时，仅标记所选会话的记录；同时处置用户时标记该用户的记录。两者都受上界约束，操作期间新到的记录保持待复审。已审阅记录不再参与下次触发。
- 徽标「复审 N」与概览「待复审会话」统计待复审的会话组数，与列表共用同一资格查询（`pendingReviewGroupsQuery`）。资格子查询用 `EXISTS` + `IS NOT DISTINCT FROM` 匹配，保证无会话（sessionId 为 NULL）的组也能命中。
- 进入复审 tab 时重新拉取；刷新失败保留原列表，首次失败展示错误与重试，不显示“暂无复审”。分页位置按原始返回条数推进，不能用去重后的条数代替。
- 离线回归：`packages/backend/test/unit/AgentExternalAuditReview.ts`、`packages/frontend/test/agents-review-list.test.ts`；真实数据库与生产案例的验收需另行执行，离线 SQL 构造测试不代表线上数据已核对。
