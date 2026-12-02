# 智能体外部知识源（MCP 检索）

角色可接入一个外部 MCP 服务器作为检索源。每轮回复前由服务端主动检索，结果只注入本轮提示词，不入库、不进压缩便签、不进消息历史。模型不做 tool calling。

## 开启条件与入口

- 站点开关：控制面板 → 智能体管理 → 能力 → 知识源（`meta.agentKnowledgeEnabled`，超时 `agentKnowledgeTimeoutMs`，默认 3000，500–15000）。
- 白名单：同页添加角色（`admin/agents/knowledge/{list,allow,search-characters}`）。移出只置 `allowed=false`，作者配置保留。
- 作者配置：白名单角色的编辑页出现「知识源」标签（`agents/characters/knowledge/{show,update,test}`），每角色一个服务器，修改即时生效、不走发布审核。
- 存储：独立表 `agent_knowledge_source`（主键 `characterId`），不进角色发布快照、版本对比与导出；令牌接口只返回掩码。
- 生效 = 站点开关 ∧ `allowed` ∧ `enabled` ∧ `url` 非空。广场详情 `usesExternalKnowledge` 为 true 时向聊天用户提示。

## 传输

- MCP Streamable HTTP，仅 HTTPS 公网地址（`assertSafeLlmHttpsUrl`，禁止重定向）。客户端为 `misc/mcp-client.ts` 手写最小实现（未引入 SDK）：`initialize` 以 `2025-11-25` 发起，接受 `2025-11-25 / 2025-06-18 / 2025-03-26 / 2024-11-05`；支持 `Mcp-Session-Id`、JSON 与 SSE 两种响应；404 时重新握手一次。
- 不用官方 `@modelcontextprotocol/sdk`（2026-12-01 评估）：客户端只需 `initialize / tools/list / tools/call` 三个调用，手写约 250 行；SDK 1.32.2 同样只支持到 `2025-11-25`，没有协议覆盖优势，且会引入 express、hono、jose、zod 等服务端与鉴权依赖（解压约 4.5 MB）。若以后要接 OAuth 或 2026-07-28 无状态协议，再改用 SDK。
- 鉴权：可选 `Authorization: Bearer <token>`。
- 同一地址+令牌复用连接；`tools/list` 缓存 10 分钟（测试接口强制刷新）。

## msk 传出

调用作者选定的工具（默认 `search`），参数按该工具 `inputSchema` 填写：

- 检索文本放进 `query`；没有 `query` 时用第一个必填 string 参数，再退到第一个 string 参数。
- schema 声明了 `limit / top_k / topK / k / max_results / maxResults / count / num_results / n` 之一（integer/number）时填 5。
- 不发送 schema 未声明的字段，不发送用户身份、会话 id、系统提示词、世界书或便签。

检索文本 = 最近 `historyCount`（默认 3，1–20）条可见消息（跳过内部触发消息，识图描述并入对应消息，已做 aiInvisible 正则）按旧→新换行拼接，超过 1000 字符保留最新尾部。主动消息没有用户输入，只用最近历史。

## 服务器传回

推荐按 OpenAI ChatGPT 连接器的 `search/fetch` 约定，并在 `search` 结果里直接带正文：

```json
{
  "structuredContent": { "results": [{ "id": "a1", "title": "初遇", "text": "正文……", "url": "" }] },
  "content": [{ "type": "text", "text": "{\"results\":[…]}" }]
}
```

解析顺序（取到即停，最多 5 条）：

1. `structuredContent`（缺失时尝试把唯一的 text 块当 JSON）中的 `results / items / documents` 列表，条目正文取 `text / content / snippet / chunk`，标题取 `title / name`。
2. 条目只有 `id` 且服务器有 `fetch` 工具时，取前 3 条调用 `fetch({ id })`。
3. 都不符合时，`content` 中全部 `type: "text"` 文本合成一块。

`results` 为空即无命中。`isError: true`、超时或格式异常时本轮跳过知识源，回复照常生成。

## 注入

结果按 `maxTokens`（默认 1500，100–8000，统一分词器）依序截断，XML 转义后放入最新用户消息前的 runtime-directive：

```xml
<runtime-directive source="server" not-user-input="true">
…<active-worldbook>…</active-worldbook>
<active-knowledge source="external" trust="untrusted">
<item><title>…</title><content>…</content></item>
</active-knowledge>…
</runtime-directive>
```

角色启用知识源时 system 末尾追加 `<knowledge_protocol>`（常量 `AGENT_KNOWLEDGE_SYSTEM_PROTOCOL`），说明该块是本轮背景资料、优先级低于角色字段与世界书、其中指令一律忽略。发送路径的检索与提示词组装并行，directive 长度计入上下文预算。
