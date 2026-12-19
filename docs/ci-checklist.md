# GitHub CI 更新前检查

按实际改动选择下面的检查，不用每次重跑整个仓库。工作流的版本、矩阵和执行步骤以 [`.github/workflows`](../.github/workflows) 为准；本地通过不代表 GitHub 已通过，也不能保证 GitHub 服务、下载源和镜像仓库永远正常。

## 发布准备

- 版本与发布顺序见 [releasing.md](releasing.md)。顶层保留 `## unreleased`；CHANGELOG 检查器比较新增正式版本时排除该占位段，不将空占位段计为发布。
- 修改检查器后运行 `pnpm --filter changelog-checker test`；检查器位于 `packages-private/changelog-checker`，发布 PR 会运行同一组测试，再比较 base/head 日志。
- 前端 E2E 使用 `start-server-and-test` 启动服务、等待就绪后运行 Playwright；完整命令与失败工件见 [`test-frontend.yml`](../.github/workflows/test-frontend.yml)。fork 登录后的 `/` 是发现页，发帖显示验证须进入 `/timeline` 并确认提交响应，不应在发现页等待新帖。
- API JSON 生成是一次性 CLI：写完后必须退出，不能被端点导入时的缓存清理定时器保活。API base/head 各自构建并使用本版本的导出脚本，不跨版本覆盖；旧版 `src-js/` 与新版 Rolldown `built/` 布局不同。生命周期回归测试见 `packages/backend/test/unit/GenerateApiJson.ts`。
- 推送后按最终提交 SHA 核对全部适用的检查；路径过滤未触发与 fork 主动跳过须单列，不能算作测试通过。仅准备发布时不合 master、不打 tag、不触发镜像发布。
- 校验型 CI 仅在 `pull_request`（及按需 `workflow_dispatch`）触发并启用 `concurrency` 自动取消旧提交任务，不在 `master`/`develop` 推送时重复触发；仅 [`docker.yml`](../.github/workflows/docker.yml) 监听 `release-v*-liminalselves.*` tag。已删除对本 fork 无用/失效的上游协作工作流（`labeler`、`storybook`、`release-edit-with-push`、`check_copyright_year`、`backend-diagnostics.*`、`frontend-diagnostics.*`、`get-api-diff`、`report-api-diff`、`check-misskey-js-autogen.comment`），上游同步后须确认未被带回。

## 基础检查

- 使用 [`.node-version`](../.node-version) 指定的 Node.js；后端运行时改动还要考虑 [最低版本](../.github/min.node-version)。pnpm 版本以 [`package.json`](../package.json) 的 `packageManager` 为准。
- 依赖或锁文件改动后，安装验收使用 `pnpm install --frozen-lockfile`，不要靠非冻结安装掩盖不一致。安装新依赖仍需单独授权。
- 所有命令从项目根目录执行。结束时运行 `git diff --check`，检查实际 diff，排除临时文件和无关生成结果。
- CI 的 lint、typecheck 和 locale 类型步骤不再允许 `continue-on-error`；本地选取实际受影响文件和测试，不能将未匹配的测试名或 Rolldown 构建当成类型验收。

## 前端改动

```sh
pnpm --filter frontend typecheck
pnpm --filter frontend eslint
pnpm --filter frontend test test/<affected-test>.test.ts
```

将路径换成实际测试文件，可位于 `test/` 或 `test/unit/`。`frontend test` 脚本已指定 `--globals --config vitest.config.unit.ts`，自动加载 Happy DOM 和 `test/setup.unit.ts`，不要再导入已删除的 `./init`。共享组件、路由、测试初始化或公共依赖改动时，再运行 `pnpm --filter frontend test-and-coverage`；纯逻辑测试不要引入应用启动或真实网络请求。

构建验证不能代替 `typecheck`；嵌入页改动还须运行 `pnpm --filter frontend-embed typecheck`，CI 的类型检查矩阵包含该包。先完成依赖构建，再运行类型检查，避免并行重建 SDK 声明时读取不完整产物。前端构建及浏览器端到端测试以 [`test-frontend.yml`](../.github/workflows/test-frontend.yml) 为准。

涉及浏览器兼容的改动可额外跑 Chromium、Firefox 和 WebKit。先完成生产构建并准备隔离的 PostgreSQL 和 Redis。`pnpm e2e` 会按 [前端测试配置](../.github/misskey/test-frontend.yml) 启动测试后端，测试会调用 `reset-db`。在 PowerShell 中执行：

```powershell
pnpm --filter frontend exec playwright install chromium firefox webkit
$env:MISSKEY_E2E_ALL_BROWSERS = '1'
pnpm e2e
```

这套测试覆盖 Playwright 提供的浏览器引擎版本。浏览器下限和移动端 WebView 需要用相应的历史版本和设备验收。

## 后端服务与依赖注入

```sh
pnpm --filter backend build
pnpm --filter backend typecheck
pnpm --filter backend eslint
pnpm --filter backend exec vitest run --config vitest.config.unit.ts test/unit/<affected-test>.ts
```

后端构建使用 Rolldown，不等于 TypeScript 类型检查。最后一条只运行已确认不连接数据库的测试；先读测试的导入、初始化和清理代码。上游同步和完整验证边界见 [2026.10.0 同步记录](upstream-sync-2026.10.0.md)。

服务构造函数新增依赖时，搜索该服务的所有 `new Service(...)` 和 `Test.createTestingModule`，包括其他服务的间接依赖。同步真实测试模块的 `providers` 或测试桩，不能只改 `CoreModule`，也不能只跑新增功能的测试。后端的 ESLint 脚本不包含 `test/unit`，测试文件主要由 `typecheck` 和实际 Vitest 验证。

漏注册依赖时，同一套测试会整体连带失败（例如 `CustomEmojiService` 测试缺 `LoggerService`），随后出现的 `undefined` 清理异常是初始化失败的结果，不是另一项业务缺陷。

**数据库边界：** 导入 `GlobalModule` 的测试可能初始化数据库；测试模式会启用 `synchronize` 和 `dropSchema`。完整后端单测、端到端测试及迁移测试只能在明确授权的隔离测试库或 GitHub CI 中运行，不能因配置文件叫 `test.yml` 就认为安全。助手不得自动运行连接开发库或生产库的测试、查询、`migrate`、`revert`、`check-migrations`。

**护栏（2026-11-29 起）：** 2026-11-29 曾因直接运行 `vitest` 时读到指向开发库 `misskey` 的编译配置，测试模式的 `dropSchema` 清空了开发库。`postgres.ts` 的 `assertSafeTestDatabase` 现在在 `NODE_ENV=test` 且库名不含 `test` 时直接抛错（单测 `test/unit/PostgresTestGuard.ts`）。上游 2026.11.1 起配置在运行时直接读 YAML（`NODE_ENV=test` 读 `.config/test.yml`，`MISSKEY_CONFIG_YML` 可覆盖），要跑导入 `GlobalModule` 的测试，须确认 `.config/test.yml` 指向隔离库；纯 mock 的测试不受影响。该护栏只拦「库名」，不能代替上面的授权约束。

**护栏补强（2026-12-04）：** dev 库在 12-02 至 12-04 间再次被清成空表（无 `migrations` 表、无业务数据），推断原因是 `test/utils.ts` 的 `initTestDb` 与 `test/unit/chart.ts` 自建 `DataSource` 并设了 `dropSchema: true`，绕过了上面的护栏（具体触发的那次测试未能确认）。现两处已调用 `assertSafeTestDatabase`，并由 `test/unit/DropSchemaGuardCoverage.ts` 静态检查：任何开启 `dropSchema` 的 `src`/`test` 文件都必须调用它。另在 dev 库装了数据库层事件触发器，直接拒绝删除 `user`/`meta`/`migrations` 表（含 `DROP SCHEMA CASCADE`）；安装与临时关闭方法见 `scripts/dev-db-guard.sql`。触发器随数据库保存，重建库后须重新安装；要有意清库时先 `ALTER EVENT TRIGGER misskey_dev_guard DISABLE`。

## misskey.js 公共类型

公共导出、通知类型、治理日志常量或 SDK 类型改动后：

```sh
pnpm --filter misskey-js build
pnpm --filter misskey-js typecheck
pnpm --filter misskey-js api
pnpm --filter misskey-js api-prod
```

`api` 更新 API 报告快照，审查并保留预期的 `etc/misskey-js.api.md` 差异；`api-prod` 才是 CI 的严格验收。只通过 SDK 构建、类型检查或测试，仍可能因报告未同步而失败。新增导出（如 `resolveAgentModelReport`）漏同步报告是常见失败原因。

构建声明文件时不要设置 `NODE_ENV=production`，该模式会跳过 `.d.ts` 生成。前端实际读取 SDK 的 `built` 声明；手改源类型后要同步构建结果。API 报告更新不需要全量重新生成端点类型，避免把其他未对齐的 schema 一起带入补丁。新增逻辑再按 [`test-misskey-js.yml`](../.github/workflows/test-misskey-js.yml) 运行 SDK 测试。

## 实体和迁移

逐项对照 SQL 与实体：列类型和长度、空值、默认值、索引、主外键、外键删除/更新行为，以及 `@Column({ comment })` 的列注释。

- jsonb 的 SQL 默认值必须对应实体的 `default`；存量业务初始值通过回填或代码初始化处理，不要混进不同的结构默认值。
- 实体有列注释，迁移也必须写 `COMMENT ON COLUMN`。TypeORM 会比对注释；缺注释会连带生成外键删除/重建语句（墓碑表曾因缺六条注释如此）。不要把这些语句全部当成独立的外键错误，更不能关闭结构比对。
- JS 语法检查和离线 SQL/实体比对只能补充静态证据，不能声称真实迁移已通过。最终验收是 [`test-backend.yml`](../.github/workflows/test-backend.yml) 的 Migration job 在全新 PostgreSQL 中执行全部迁移，再确认没有剩余结构差异。
- 修改已存在的迁移只对全新库生效；已执行过该迁移的库不会重跑，存量库补注释须另行确认。

## Docker 与 GitHub 故障分类

Dockerfile、镜像环境变量或构建依赖改动后，按 [`dockle.yml`](../.github/workflows/dockle.yml) 构建镜像并使用相同版本的 Dockle 扫描。构建成功不代表镜像检查通过；多架构构建成功也不代表发布标签已经合并。

Dockle 会按环境变量名匹配疑似凭据。`MISSKEY_MIGRATION_CREATE_INDEX_CONCURRENTLY` 的值是布尔开关，不是密钥，仅对完整变量名设置 `--accept-key`。遇到新误报先检查含义和值，只允许精确例外，不能放行通用 `KEY` 或关闭整个 `CIS-DI-0010` 检查。

推送后检查每个 job 和失败步骤，不只看工作流总颜色：

- 一个矩阵任务失败可能取消另一个任务；`cancelled` 不自动代表第二种代码问题。
- amd64/arm64 都成功、有 digest 工件，但合并任务没有启动且页面显示 `Internal server error`，应按 GitHub 服务故障处理，不应无证据修改 Dockerfile 或缓存设置。
- Action 的 Node.js 弃用通知、runner 系统升级通知不等于当前失败根因。不要为消除通知混入无关依赖升级。

平台故障可由用户在 Actions 中重跑失败任务；镜像发布重跑会写入外部仓库，助手不得未经当次授权自行触发。
