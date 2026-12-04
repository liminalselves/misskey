# 上游 2026.11.1 同步记录

记录同步时的取舍、冲突处理和仍然有效的部署差异。验证命令以 [CI 检查清单](ci-checklist.md) 为准，不在此重复。

## 基线

- 正式上游基线：`f14aeee1bd`「Release: 2026.11.1」（上游 master `082ebc2673`），跨越 2026.11.0 与 2026.11.1 两个正式版本。
- 取舍顺序：保留 fork 功能；选择更合用的实现；同等条件选择较新实现。
- `CHANGELOG.md` 保持 fork 内容不变，不并入上游日文版本段；待发布整理时按规范补「合并上游至 2026.11.1」。
- 版本号保持 `2026.10.1-liminalselves.1`，同步分支不 bump。

## 关键取舍

### 运行环境（破坏性变更）

- **Node.js 22 停止支持**：`packages/backend/package.json` `engines.node` 为 `^24.22.3 || ^26.13.1`，`.node-version` 为 `26.13.1`，[Dockerfile](../Dockerfile) 基础镜像为 `26.13.1-trixie`。`engineStrict: true` 使 Node 22 下 `pnpm` 的 filter/run 命令直接报 `ERR_PNPM_UNSUPPORTED_ENGINE`。
- **启动脚本**：上游新增 `scripts/start.mjs`，Dockerfile `CMD` 改为 `node scripts/start.mjs --migrate`；`pnpm start` / `pnpm migrateandstart` 也走该脚本。`NODE_OPTIONS` 中的 `--require` / `--import` 相对路径改为以仓库根目录为基准解析。
- **撤销 compile-config**：上游回退 `compile-config`（#17411），配置在运行时直接读 YAML（`NODE_ENV=test` 读 `.config/test.yml`，`MISSKEY_CONFIG_YML` 可覆盖）。已同步修正 `postgres.ts` 测试库护栏报错文案与 [CI 检查清单](ci-checklist.md) 护栏说明。

### 工具链与 CI

- 采用上游 `pnpm@12.20.0` 及依赖更新；`pnpm-lock.yaml` 以上游锁文件为底、按合并后的 `package.json` 重新生成。
- 保留 fork 专属依赖（`@alicloud/pop-core`、`@aws-sdk/s3-request-presigner`（随上游 AWS SDK 升至 `3.1168.0`）、`@google/genai`、`js-tiktoken`、`cron-parser`）、`@misskey-dev/eslint-plugin@2.2.0` 与 `pnpm-workspace.yaml` 的 `sharp: 0.35.5`。
- GitHub Actions 保留 fork 的 commit SHA 固定写法，上游新版本解析为 SHA：`pnpm/action-setup` v6.1.1 = `73e46992e0`，`actions/setup-node` v7.1.0 = `949feb2413`。
- `backend-diagnostics.inspect.yml` 采用上游「base 取 merge commit 第一父提交」写法；`labeler.yml` 同时保留 fork 的 `permissions` 与上游 `concurrency`；`test-federation.yml` 采用上游删除 `touch ._config_.json` 步骤（compile-config 回退后挂载点不再存在）。
- 上游改动的 `on-release-created.yml`、`request-release-review.yml`、`Procfile`、`renovate.json5` 维持 fork 删除状态。
- `scripts/dev.mjs` 采用上游 `resolvePnpmCommandLine()`（按 `npm_execpath` 解析 pnpm，上游已修复 Windows 启动问题），替换 fork 自写的 `buildWindowsPnpmCommand`；保留 fork 的 Vite 端口探测。
- `.github/copilot-instructions.md` 保留 fork 版本；`CONTRIBUTING.md` 采用上游指南索引（`docs/contributing/`），去掉 fork 已删除的 ROADMAP 链接。

### 业务与界面

- **ChatService 私信历史**：保留 fork 的 UNION ALL 覆盖索引查询；上游仅为旧循环查询补 `limit(1)`，对 fork 实现不适用。
- **DriveService 上传**：采用上游「哈希去重前先校验文件夹存在，不存在抛 `NO_SUCH_FOLDER`」，并在同处保留 fork 的智能体生图专用文件夹保护（`ProtectedFolderError`）。`drive/files/create` 同时保留 `protectedFolder` 与 `noSuchFolder` 两个错误；前端 `utility/drive.ts` 两种提示均保留。
- **HttpRequestService 代理**：保留 fork 的按 URL 选择代理（环境变量、Windows 系统代理、绕过列表）与代理 Agent 缓存，在 Agent 工厂里接入上游 `proxyForHpagent`（修复 IPv6 代理地址）。
- **ApiServerService**：采用上游 `fastify.route` 写法，保留 fork 的按端点 `bodyLimit`。
- **ClientServerService**：采用上游按需 `import('@fastify/http-proxy')`、公开剪辑校验与 Clear-Site-Data 收紧；保留 fork 的 Vite 上游地址、keepAlive 与公网 HMR WebSocket 代理配置。
- **PushNotificationService**：保留 fork 的 await 删除与日志，吸收上游「404 同样视为订阅失效」。
- **chat/room.vue**：保留 fork 的非成员加入面板、初始化错误重试与上下文定位实现；上游新增的 `fetchError` 结果页未并入（fork 已有等价错误态）。
- **MkUserSelectDialog**：保留 fork 的防抖搜索与 `users/show` 取详情；emit 类型维持 `UserDetailed`（上游已改 `UserLite`，fork 调用方依赖详情字段）。
- **signout**：合并为 `signout(redirectTo = '/', showWaiting = true)`，`settings/security.vue` 的上游调用改为 `signout('/', false)`。
- **MkSignupDialog.form**：采用上游以 AbortController 丢弃迟到响应与邮箱输入即清状态的修复，保留 fork 的用户名 `preserved` / `prohibited` 原因。
- **其他**：`use-tooltip.ts` 采用上游元素替换重绑，保留 fork 的 `touchcancel` / `pointercancel` 监听；`MkDrive.vue` 删除文件夹时同时清理上传目标设置并保留 fork 的路由导航；`custom-emojis-manager.local.list.vue`、`MkTime.vue`、`MkUrlPreview.vue`、`MkLightbox.item.vue`、`locale.ts`、`collect-modifications.ts` 直接采用上游。

## 同步带入的迁移

保持上游原文件及时间戳，不重排、不修改历史迁移：

1. `1794385801836-FixMetaMigratedConfigColumnDefaults.js`（只改 `meta` 三列 DEFAULT，不动已有值；`down()` 依赖新增的 `migration/js/migration-config.js` 读取配置）
2. `1794917481157-following-request-id.js`

## 本地验证

- 本机 Node 22.23.1 低于新下限，`pnpm --filter` 被 engine 检查拦截；以下检查在各包目录直接调用工具执行，结论仅供参考，正式结果以 Node 24/26 的 CI 为准。
- 通过：backend `tsc`（src / test / test-federation）、frontend `vue-tsc`、sw 与 frontend-shared `tsc`、改动文件 ESLint、SPDX 检查、backend 纯 mock 单测（UserFollowingService / ResolveProxy / hpagent-proxy，24 项）。
- frontend vitest：546 通过、1 失败（`theme.test.ts`，存量偶发失败）。
- 未执行：导入 `GlobalModule` 的后端测试、迁移、浏览器实测、Docker 镜像构建。

## 部署与配置注意

- 生产与构建环境须升级到 Node 24.22.3+ 或 26.13.1+；本地开发同样须升级，否则 `pnpm` 命令无法运行。
- 生产部署须执行上述两条新迁移。
- 自定义 systemd / 启动脚本若设置了 `NODE_OPTIONS`，按「启动脚本」一节核对路径基准。
