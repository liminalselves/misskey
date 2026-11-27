# 上游 2026.10.1 同步记录

记录同步时的取舍、冲突处理和仍然有效的部署差异。验证命令以 [CI 检查清单](ci-checklist.md) 为准，不在此重复。

## 基线

- 正式上游基线：`4840fa6d57`「Release: 2026.10.1」。
- 取舍顺序：保留 fork 功能；选择更合用的实现；同等条件选择较新实现。
- 已有迁移与 `CHANGELOG.md` 已发布段落逐字保持不变，避免破坏 `changelog-checker` 基线比对；待发布版本整理时再按规范补充「合并上游至 2026.10.1」。
- 本次未推进至 `2026.11.0`，因 `2026.11.0` 已停止支持 Node.js 22（要求 Node `^24.22.3 || ^26.13.1`），而当前本地与既有生产基线仍为 Node 22。

## 关键取舍

### 工具链与依赖

- 采用上游 `pnpm@12.14.0`（`package.json` `packageManager` 与 `pnpm-lock.yaml`）、`fastify@5.12.7`、`got@16.1.0`、`mfm-js@0.28.0`、`sanitize-html@2.18.1`、`@sentry/node@11.8.0` / `@sentry/vue@11.8.0`、`vite@8.3.4`、`vitest@5.0.5` 等安全与依赖更新。
- 修复 Windows 下 `scripts/dev.mjs` 硬编码 `node_modules/pnpm/bin/pnpm.mjs` 导致 `pnpm dev` 失败的问题（由于 `pnpm@12.14.0` 迁至 `packageManager` 且由 Corepack 以 `pnpm-native.exe` 运行，改为按 `node_modules/pnpm/bin/pnpm.mjs` → `npm_execpath` → `pnpm` 顺序解析）。
- 保留 fork 专属依赖（`@alicloud/pop-core`、`@aws-sdk/s3-request-presigner`、`@google/genai`、`cron-parser`、`js-tiktoken`）与 `@misskey-dev/eslint-plugin@2.2.0`、`pnpm-workspace.yaml` 中的 `'@google/genai': false` 与 `sharp: 0.35.5`。
- `.github/min.node-version` 随上游升为 `22.23.4`；`.node-version` 与 [Dockerfile](../Dockerfile) 保持 `22.23.4` / `22.23.4-bookworm`（采用 `# syntax = docker/dockerfile:1.27`），与 `packages/backend/package.json` 的 `engines.node`（`^22.23.4 || ^24.22.1 || ^26.12.1`）对齐。本地若使用未修补的 Node 22.23.1 且受 `engineStrict: true` 约束，正式环境与 CI 须使用 `>= 22.23.4`。
- `package.json` 与 `packages/misskey-js/package.json` 版本号保持 `2026.10.0-liminalselves.5`，不在同步分支中 bump 版本。

### 业务与界面

- **ChatService 群组邀请与拉黑检查**：保留 fork 事务内的房间存在性与归档校验（`room.isArchived`），以及事务前双向拉黑抛 `blocked` 的行为，对齐 `chat/rooms/invitations/create` 错误映射。
- **QueueProcessor 注册**：同时保留 fork 的 `CheckExpiredUserSuspensionsProcessorService` 与上游新增的 `ArchiveAnnouncementProcessorService`（公告自动归档任务）。
- **StreamingApiServerService**：吸收上游 `WebSocketServer` 的 `maxPayload: 1MiB` 与 `perMessageDeflate: false` 限制；保留 fork 的 `/streaming` 路径校验、`isUserEffectivelySuspended` 封禁拦截、`UserWebSocketStatusService` 在线状态维护与 30 秒心跳节流契约（见 [后端维护契约](backend-maintenance.md)）。
- **话题用户列表（`hashtags/users`）**：采用上游 `normalizeTag`，保留 fork 有效期封禁过滤 `sqlUserNotEffectivelySuspended`。
- **前端共享路径与账号更新 API 迁移**：上游将 `user` / `note` filter 与 `useLowresTime` 迁至 `packages/frontend-shared/js/`（`@@/js/*`），并将 `updateCurrentAccountPartial` 重命名为 `updateCurrentAccount`；同步修正冲突文件及 fork 新增文件/单测引用。
- **前端行为保留**：保留 `main-boot.ts` 的私信/智能体当前会话可见性与未读声音控制、`home.home.vue` 由 `MkChatHistories` 统一刷新未读的策略、`MkDrive.file.vue` 的触屏 `:draggable="!isCoarsePointer"` 与 `isDisabled` 样式、`MkDrive.vue` 的 `onItemDragend` 与 `excludeSensitive` 限制，以及 `admin/announcements.vue` 的 `announcementsSerial` 竞态保护叠加 `autoArchiveAt` 编辑映射。
- **测试补全**：`packages/backend/test/unit/UserFollowingService.ts` 合并保留 fork 与上游两组用例；`html-to-plain-text.ts` 补齐 fork 的 `frontendBrowserCheckJs` stub；`GenerateApiJson.ts` 适配上游新增的 `reflect-metadata` 动态导入。

## 同步带入的迁移

保持上游原文件及时间戳，不重排、不修改历史迁移：

1. `1783913268595-AutoArchiveAnnouncements.js`
2. `1790477603333-UserProfilePasswordComment.js`
3. `1791109435844-FollowApprovalByAccountAge.js`

## 部署与配置注意

- **Sentry v11 配置变更**：若生产或测试环境配置了 `sentryForBackend.options.sendDefaultPii`、`sentryForFrontend.options.sendDefaultPii` 或 `profilesSampleRate`，须按上游 `2026.10.1` 迁移至 `dataCollection` 与 `enableNodeProfiling`（未启用 Sentry 时无需改动）。
- **Node.js 最低版本**：生产与构建环境需升级至 `22.23.4+`（或 `24.22.1+` / `26.12.1+`）。
- **CI 护栏确认**：`on-release-created.yml` 仍保持删除状态，各 PR 工作流未带入阻止 `develop -> master` PR 检查的分支过滤。
