# 变更记录

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与语义化版本。

## [2.2.1] - 2026-12-16

> 补丁版：只收控制端 IA v2 走查修复（D097）——1 个 P0（本机空间会被静默重建）与 9 个 P1（模板分组溢出、预览无边界、假拖柄、置灰无原因、原生 select、键盘遮挡、桌面配置整页、应用按钮过小、AI 生成无进度）；不新增组件、不改协议。发布说明见 `docs/releases/v2.2.1.md`。版本口径：`2.2.1`，Android / 鸿蒙 `versionCode 20201` / `versionName 2.2.1`，服务端 `/health` 同步为 `2.2.1`。

### Fixed

- **P0 数据丢失**：`/new` 第 3 步与 `/join` 的「重置本机空间」都会调用 `createLocalSpace()` 重建 `DEFAULT_SPACE_ID` 并清空文档，此前没有任何确认。现在创建前先读本机快照与屏文档探测已有空间，命中则走同一个确认弹层（写明空间名、组件数与留言数），取消不改变任何数据；两个入口共用一份逻辑。空间注册表落地前，入口文案统一为「重置本机空间」。
- `/s/:id/templates` 的四个分组在 390 宽会挤掉第 4 组：标签缩短为「时间日程 / 家人留言 / 待办专注 / 照片创作」并等分，四项一屏可见。
- `/s/:id/screen` 的 9:16 预览在深色底上没有边界：预览框加 1px 边框与「9:16 预览」标签，桌面预览铺满所在列宽（原来固定 240px）。
- 组件行的拖柄图标不可拖：改成常显的上移/下移按钮（各 44px 热区），删除仍留在「更多」里。
- 块配置里置灰的分区/尺寸没有原因：只渲染组件支持的选项，并给 12px 说明（例如「只支持 主区、侧栏」「整屏只在主区可用」）。
- 块配置的主要选择项不再用原生 `select`：2–5 项改分段控件，更多项改「一行当前值 + 底部 sheet」；输入统一 16px，避免移动端聚焦放大。
- `/new` 第一步软键盘会盖住底部「下一步」：viewport 增加 `interactive-widget=resizes-content`。
- 桌面 `/s/:id/screen/:blockId` 原本是整页表单、画布消失：≥1024 改为右侧 480px 抽屉，画布与预览保持可见；移动端仍是整页。
- 画布顶栏「应用」只有 40px 高、14px 字：改为 44px 以上、16px 字。
- `/s/:id/ai` 生成中只有按钮变灰：新增进度行（已等秒数 + 取消）、慢于 5 秒给原因说明、生成期间改动输入给出「本次结果对应哪一句」的明确状态；取消会中止请求并保留上一版屏。

### Changed

- 新增 `scripts/capture-control-ui.mjs`：一条命令重跑控制端 7 个页面 × 2 个视口的 14 张截图到 `docs/reports/control-ui-v2/`。
- 新增 `tests/unit/local-space.test.ts`（4 条）与 `tests/e2e/control-ui-walkthrough.spec.ts`（13 条），覆盖上述 P0/P1 的全部断言。

### Docs

- 新增 `docs/releases/v2.2.1.md`；README、`docs/RELEASE.md`、`AGENTS.md`、上手引导与交付说明的版本号、APK 名与 `/health` 口径同步到 `2.2.1` / `20201`。

### Notes

- 测试（封版前本机复跑，2026-12-16）：`pnpm lint` 0 error（25 条既有 warning）、`pnpm typecheck` 通过、前端单测 49 个文件 522 条通过、E2E 20 个文件 88 条通过。
- 包体（gzip）：首屏 JS 69.34 KB、首次加载 77.56 KB、共享 chunk 133.46 KB、CSS 7.56 KB（预算 170 / 280 / 140 / 24）；共享 chunk 比 v2.2.0 的 131.60 KB 增 1.86 KB，仍在门禁内。
- 已知限制与 v2.2.0 一致，另记两条 v2 既有遗留：组件行无真实拖拽排序、块配置移到不支持的分区仍报「配置不合法」。
- 数据库结构无变更，`third-screen-data` 卷与已建空间不受影响。

## [2.2.0] - 2026-12-16

> 两块主干：后端换成国内服务器单机全栈（D095），控制端按 IA v2 重写（D090–D094）；同时把全量 E2E 收进 PR 门禁（D096）。发布说明见 `docs/releases/v2.2.0.md`。版本口径：`2.2.0`，Android / 鸿蒙 `versionCode 20200` / `versionName 2.2.0`，服务端 `/health` 同步为 `2.2.0`。

### Added

- 新增 `server/`：Node 22 + TypeScript，HTTP + WebSocket（`ws`）+ SQLite（`node:sqlite`，WAL），单进程可承载多空间。
  - 接口对齐现有前端：`/health`、`POST /api/spaces`、`POST /api/spaces/join`、`POST /api/ai/compile`（同义别名 `/api/ai/complete`）、`GET /api/v2/weather`、`GET /api/rooms/:id/snapshot`、`POST /api/rooms/:id/code`、`WS /api/rooms/:id/ws`。
  - WS 帧与前端逐字段一致：`hello` / `peers` / `peer-join` / `peer-leave` / `snapshot` / `event` / `ops` / `signal` / `ping` / `pong` / `error`；事件按 id 去重、doc op 过 `validateDoc`、`private` 事件拒绝下发。
  - 令牌只存 SHA-256；6 位配对码 10 分钟过期，每次加入签发独立令牌；请求体上限、按 IP 限流、按空间 AI 配额、CORS 白名单、JSON 日志脱敏。
  - 同源托管 `dist`：静态资源 + SPA 回退；`/assets/*` 长缓存，`index.html` no-cache。
- 新增 `server/Dockerfile`、`docker-compose.yml`（app + Caddy 自动 HTTPS + `third-screen-data` 持久卷）、`server/Caddyfile`、`.env.example`、`.dockerignore`。
- 新增 `docs/guides/server-deploy.md`：域名解析、备案与端口、证书、备份（在线 backup API）、升级回滚、健康检查与排障。
- 新增 `pnpm dev:server`、`pnpm build:server`、`pnpm start`、`pnpm test:server`；`tests/server/` 覆盖真实 HTTP/WS、两客户端同步、断线补发、令牌失效、AI 代理与缓存、限流、静态托管、CORS。
- 服务端 `POST /api/ai/compile` 同步 develop 的 AI modify 前后对比（`runModify` / `checkModifyProgress`）：目标字段没变不算成功，修复后仍无变化返回可读失败并保留上一版。
- CI 新增 `server` job（Node 22）：`test:server` + 服务端打包 + Docker 镜像构建 + 容器 `/health` 冒烟，不依赖 Cloudflare 凭据。
- CI 的 `E2E` 进 PR 与 `develop` / `main` push 必过（D096）：75 条 Playwright 拆 2 shard 并行，缓存 `~/.cache/ms-playwright`，失败按 shard 上传 `playwright-report` 与 trace；`playwright.config.ts` 增加 HTML 报告与 `trace: 'retain-on-failure'`；E2E 的 `perfTier` 固定为 high（runner 4 核会被判低端，秒级时钟/轮播/待办窗口化会降级）。

### Changed

- 控制端按已拍板的 IA v2（D090–D094）重写页面与导航：一级固定「空间 / 模板 / 造屏 / 设置」四项，移动端底部导航带安全区、桌面端 240px 侧栏 + 960px 内容限宽，不再把手机布局拉宽。
- 补齐 19 条控制端路由与 2 条预留多屏路由（`/s/:id/screens` 回落到唯一那块屏）；所有二级页有返回，画布与组件配置拆成 `/screen`、`/screen/:blockId`、`/screen/:blockId/data` 三层。
- v1「今天」面板与投票面板下线（D093），模板能力由模板库承接；原页脚的状态与版本移到控制端设置「版本与诊断」。
- 新增空间路由守卫：未加入空间、空间 id 不匹配、云端令牌失效都给可返回的错误页；云端空间初始化时探测一次令牌，失效不再显示空屏。
- 本机空间支持新建与退出（D090）：退出后空间列表回到首次空态，可用「只用这台手机」重新建回；新建空间可选 6 个用途模板并支持新名称。
- 视觉统一到 8pt 间距、12/14/16/20/24/32 字号阶梯、中性色 + 单一强调色、圆角 8/12/16，触控目标 ≥44px，去掉 <12px 文字与 emoji 图标；组件数据编辑器同步换肤。

### Fixed

- AI modify 现在做前后对比：从用户原话推断目标字段（标题 / 主题 / 强调色 / 密度 / 字号 / 12 小时制），目标字段没变化不算成功，会触发一次修复轮；修复后仍无变化返回可读失败并保留上一版（D089）。
- patch prompt 列出主题 id、各主题 accent 候选色与取值范围；被校验拦下时修复轮按错误字段附候选值提示，避免模型给出自定义蓝（#38）。
- prompt 回归 #9 改为 `anyOf: board | chat-wall`：`chat-wall` 的 `ai.when` 与「显示最近留言」一致，修正过窄的用例口径而不是硬改模型。
- 新增 `tests/unit/ai-modify.test.ts`，覆盖同值 patch 失败、修复轮触发、候选色提示与修复后成功；mock 40 条回归 40/40。

### Changed

- 前端默认 API 地址改为**同源**；删除 App 端 `workers.dev` 兜底，「高级：服务器地址」与 `VITE_API_BASE` 仅作为可选覆盖。
- `pnpm dev:api` / `pnpm deploy:api` / `pnpm deploy:web` 移除；开发态 Node 服务端口统一为 `8788`，Vite 通过 `/api`、`/health` 代理。
- Playwright 的第二个 `webServer` 从 `wrangler dev` 改为 `tsx server/index.ts`；`pnpm test` 仍只跑前端单测。

### Removed

- `wrangler`、`@cloudflare/workers-types` 依赖与 `tsconfig.worker.json`；`worker/`、`wrangler.jsonc`、`.dev.vars.example` 移到 `legacy/cloudflare/`（仅参考，不参与构建）。

### Docs

- 文档同步到 v2.2 实际部署与控制端 IA v2：README、quick-start、handover、server-deploy 对齐 `/opt/third-screen`、`docker-compose.phase1.yml`、只发布 8787、Caddy 未启用、`AI_*`、`CORS_ORIGINS`、`TRUST_PROXY`、阿里云安全组 8787 与 `fitness-class` / `moment` 隔离；ARCHITECTURE 第 14 节与 DESIGN 第 8 节补 21 条路由分层、v1「今天」「投票」删除清单；新增 `docs/releases/v2.2.0.md` 草稿（未打标签）。
- README、`docs/guides/quick-start.md`、`docs/guides/handover.md`、`docs/RELEASE.md`、`docs/ARCHITECTURE.md`、`docs/TESTING.md`、`AGENTS.md` 同步为国内服务器部署；`docs/DECISIONS.md` 新增 D095。

### Notes

- 测试（封版前本机复跑，2026-12-16）：`pnpm lint` 0 error（25 条既有 warning）、`pnpm typecheck` 通过、前端单测 48 个文件 518 条通过、服务端 4 个文件 39 条通过、Playwright `--list` 19 个文件 75 条。
- E2E 进 CI 后全量在 PR 上必过；此前 `m1-data-sync.spec.ts`、`m1-privacy.spec.ts` 的两条相册用例失败源于 `input[type=file]` 同时命中相册上传与「照片上屏」两个输入，已收敛选择器修复并关闭 #36。
- 本机浏览器端到端（Node 托管构建产物，Chromium）：建空间 424 ms、6 位码加入到首帧 886 ms、编辑器「应用」到屏端多出组件 75 ms。
- 本机性能（20 个空间、40 条在线连接，单进程）：创建空间 p95 33.1 ms；快照读取 p95 1.1 ms；AI mock 编译 p95 21.1 ms；WS 广播 p95 3.7 ms；投递失败 0。目标为 API P95 < 100 ms、广播 < 50 ms。
- Docker：本机无 Docker，改由 CI `docker build` 实测；镜像 **244 MB**（`node:22-alpine` + 前端 `dist` 约 856 KB + 服务端单文件约 1.1 MB），容器 `/health` 冒烟通过。

## [2.1.1] - 2026-12-15

> 补丁版：空间页与屏端设置支持自定义 Worker 地址，配 HTTPS 校验、`/health` 探测与切换后令牌校验；发布说明见 `docs/releases/v2.1.1.md`。

### Added

- 控制端「云端空间」、屏端「加入空间」与屏端设置新增「高级：服务器地址」（D086）：可填自建 Worker 的 HTTPS 地址，保存前探测 `/health` 并显示版本与可达性；非法或不可达不保存，留空恢复默认（打包时的 `VITE_API_BASE`，App 未注入时回落线上 Worker）。地址只存本机，不进 `ScreenDoc`、不同步、不导出；切换后立即重连并核对当前空间令牌，失效时提示重新加入。
- 地址校验为纯函数（`src/core/api-base.ts`）：只接受 HTTPS（本机回环允许 HTTP），拒绝路径、查询参数、`#`、用户名密码与超长输入；本机存的坏值读取时自愈清掉。
- `/health` 探测区分可达、不健康、HTTP 错误、非本屏 Worker、超时与不可达六种结论，界面直接给可读文案与实测版本（6 秒超时）。
- 切换地址后按 `ok` / `invalid` / `missing` / `offline` / `server` 五种结果提示：只有令牌失效与空间不存在要求重新加入，连通时自动刷新配对码；旧配对码在切换时清掉。

### Docs

- 新增 `docs/releases/v2.1.1.md` 发布说明（自定义服务器地址、校验与探测规则、令牌校验、包体与已知限制）。
- `docs/guides/handover.md` 与 `docs/guides/quick-start.md` 同步到 v2.1.1，补自建服务器地址的排查步骤与升级说明。

### Notes

- 版本口径：`2.1.1`，Android / 鸿蒙 `versionCode 20101` / `versionName 2.1.1`，Worker `/health` 同步为 `2.1.1`。
- 包体（本机 `pnpm check:budget`）：首屏 JS gzip **69.29 KB**、首次加载合计 **76.48 KB**、CSS 6.67 KB，与 v2.1.0 基本持平。
- 已知限制：自建域名与证书未在真机验证、APK 仍为 debug 签名、鸿蒙未编译，详见发布说明第 8 节。

## [2.1.0] - 2026-12-15

> 显示端接入空间与照片上屏，加夜间守护、10 个场景模板与鸿蒙 Web 壳；发布说明见 `docs/releases/v2.1.0.md`。

### Added

- 场景模板从 6 个扩到 10 个（D085）：新增照片墙（`photo-wall` + 小钟）、聊天墙（`chat-wall` + 每日一句）、画板（`drawing` 整屏 + 一行提示）、专注计时（番茄 `timer` + 今日 `todo`）；控制端模板库按「时间与日程 / 家人与留言 / 待办与专注 / 照片与创作」四组展示，一键套用后仍可编辑。
- 4 个新模板均走既有 `compileDsl` + `validateDoc`，不预置照片、聊天内容、待办、笔迹或正文；相框墙模板 id 由 `photo-wall` 调整为 `album-wall`，把 `photo-wall` 让给照片墙组件。
- 显示端「夜间守护」（D083）：屏端设置新增开关、生效时段（默认 22:00–07:00，支持跨零点）、暗度（0–90%，默认 60%）与模式（仅压暗 / 压暗并显示极简时钟）。到点自动压暗，触摸或点击唤醒到正常亮度，30 秒无操作重新压暗；过渡在低端档关闭。
- 夜间守护的防烧屏位移：默认关闭，开启后仅在压暗期间按 5 分钟一换的整数像素令牌轻微偏移，低端档不启用（符合 D064）。
- 夜间守护设置只存本机 `localStorage`，不进 `ScreenDoc`、不同步；压暗层 `pointer-events: none`，不改变组件数据与布局，也不挡正常交互（Web 与 App 同一份实现）。
- 核心场景「照片上屏」（D084）：控制端在相册 / 照片墙配置里选一张照片，再点「发送照片到屏幕」，经 P2P DataChannel 直送同一空间的显示端。控制端按最长边 1600px、JPEG 0.8 压缩且单张 ≤2 MB，按 64 KB 分块并带 id / 序号 / 总大小 / SHA-256；屏端重组校验后存本机 IndexedDB（来源标记「空间共享」），按内容哈希去重，缺块按序号补发（≤3 轮）；发送过程有进度与取消，无直连时给可读提示与重试。照片不经云端、不进房间快照，屏端设置新增「空间共享照片」清理入口。
- 显示端 Android App 加入空间（D082）：首次打开可选「单机模式」或「加入空间」，输入控制端 6 位配对码后调用现有 `/api/spaces/join` 换取空间令牌；令牌存本机，重启自动重连，控制端改屏 / 增删组件 / 改配置经现有 `doc` op 实时到达。
- 屏端设置新增「空间连接」：查看模式、空间、连接状态，支持加入 / 切换空间、退出空间（退出后回到单机模式）。
- Web 屏端新增 `/display?code=123456` 配对码入口；原 `/display?space&token` 与二维码链接保持可用。
- 启动时用一次房间快照请求核对令牌：区分「令牌失效 / 空间不存在」与「网络断开」，分别给「重新加入」与「重试」，失败时保留最后一帧。
- `CloudTransport.retry()`：离线横幅上的「重试」立即重连，不等指数退避。

### Fixed

- App 未注入 `VITE_API_BASE` 时不再以 `https://localhost/api` 请求云端；打包后的 App 默认回落线上 Worker，自建部署仍以注入值为准。
- 文档同步：上手引导与 v2.0.0 发布说明移除「APK 不能配对 / 无法远程改屏」的旧表述。

### Docs

- 新增 `docs/releases/v2.1.0.md` 发布说明（加入空间、照片上屏、夜间守护、10 模板、鸿蒙壳、CI 稳定性、性能数据、已知限制、升级与安装）。
- 新增 `docs/specs/M3-harmony-shell.md` 鸿蒙壳规格与验证清单，`harmony/README.md` 标注未在 DevEco 编译验证；`docs/specs/M3-packaging.md` 3.2 结构与脚本按实际实现更新。
- 新增 `docs/guides/quick-start.md`（v2.0 上手引导）与 `docs/guides/ideas-v2.1.md`（v2.1 创意清单）。

### Notes

- 版本口径：`2.1.0`，Android / 鸿蒙 `versionCode 20100` / `versionName 2.1.0`，Worker `/health` 同步为 `2.1.0`。
- 包体与性能（本机 `pnpm check:budget`）：首屏 JS gzip **69.28 KB**、首次加载合计 **76.45 KB**、CSS 6.66 KB；debug APK 单 ABI **4.09 MB**。
- 口径与局限：真机长稳、真实模型回归、鸿蒙编译与上机仍待测，见 `docs/releases/v2.1.0.md` 第 9 节。

## [2.0.0] - 2026-12-15

> 平台化重构首个大版本：M1 平台底座 + M2 组件与编辑器 + M3 Android 壳 + M4 性能收尾。发布说明见 `docs/releases/v2.0.0.md`。

### Added

**M1 平台底座与六组件（PR #4 `a9674c0` / #6 `dcb04b0` / #8 `425f442`）**

- 平台底座：组件注册表（`type` / props schema / 尺寸 / 网格 / 数据源 / 能力 / 性能预算）、受约束布局引擎（分区 + 12 列网格 + 三档密度 + 安全区，拒绝自由坐标）、`ScreenDoc v2` 与 v1 兼容读取、DSL 编译与 patch、8 套主题令牌。
- 首批 6 个组件：`clock` / `album` / `board` / `todo` / `calendar` / `notebook`；均提供 manifest（props schema、默认值、数据源、性能成本、懒加载 renderer），并接入 `LayoutRenderer`。
- 组件运行时 `WidgetRuntime`：分钟时钟、性能档、公共留言 feed、静默与紧急计数由 `DisplayShell` 注入，组件不直接读 store（D048）。
- 本机数据层：IndexedDB 保存相册照片/缩略图、待办、日历事件与记事本正文；同浏览器标签页通过 BroadcastChannel 刷新（D049）。
- 控制端最小配置入口：添加组件、改 props / 尺寸、导入照片、增删待办与日历事件、记事本自动保存（D050）。
- `todo` 200 条窗口化（低配固定 5 条）、`clock` 分钟边界刷新、轮播 5–3600 秒且低配下限 10 秒（D047）。
- `todo` / `calendar` 跨端同步：新增 `ops` 协议帧与字段级 LWW（lamport / 时刻 / actor 全序），删除走 `deleted` 墓碑；房间快照携带 `sync` 状态，重连按字段合并并回推本地胜出项；op id 去重保证断线重放不重复（D046 / D055）。
- PWA 安装物料：192 / 512 PNG 与 maskable 512 图标（`scripts/generate-icons.mjs` 生成），manifest 补 `id` / `categories` / `display_override`；Service Worker 预缓存图标并保留离线导航回退。

**M2 八组件与编辑器（PR #9 `0357872` / #12 `b15dafe`）**

- M2 第一批 4 个组件：`agenda` / `weather` / `timer` / `daily-quote`；均提供 manifest（props schema、默认值、数据源、性能成本、懒加载 renderer）、空/加载/错误/离线/低配状态与单元测试，并接入 `LayoutRenderer` 与控制端最小配置入口。
- `agenda` 与 `calendar` 共用日历事件：新增 `CalendarEventV2` 的 `startMin` / `endMin` 与标题 20 字上限，旧数据保持“全天”（D051 / M2 spec 1.3.2）。
- `weather` 走 Worker `/api/v2/weather` 代理 Open-Meteo，只传内置城市 id；30 分钟缓存、6 小时 stale 上限，失败只降级本块（D051）。
- `timer` 本机状态机：单调时钟计时、刷新恢复、番茄阶段与长休息、低配关闭进度条；只在屏端点击开始/暂停/重置（D052）。
- `daily-quote` 内置本地句库，按 `日期 + 库 id` 确定性轮换，支持固定句与自定义句，不联网、不调用模型。
- M2 第二批 4 个组件：`chat-wall` / `drawing` / `voice-note` / `photo-wall`；均提供 manifest、空/加载/错误/静默/低配状态与单元测试，renderer 懒加载并接入 `LayoutRenderer`。
- `chat-wall` 与 `board` 共用 `feed`（D054）：按时间正序、只保留最近 N 条，支持只看今天、按日分组、自动滚底；private 留言在进入 feed 前已被过滤。
- `drawing` 画板（D053）：0–1 归一化笔迹 JSON，单幅 ≤ 500 笔 / 8,000 点 / 24 KB，整幅字段 LWW；控制端与屏端均可画，低配只回放最近 200 笔并按帧合批绘制。
- `voice-note` 语音便签（D043 / D044）：MediaRecorder 录制、只在用户点击时申请麦克风；音频 blob 只存本机 IndexedDB，跨设备显示空态，不同步、不导出。
- `photo-wall` 照片墙：多图网格、相框、说明文字与每日轮换；照片选择只存本机，跨设备显示空态，与 `album` 的轮播形态区分。
- 数据源新增 `weather` / `timer` / `quote` / `feed` / `calendar` / `notebook` / `drawing` / `voice`；`requires` 枚举扩展 `microphone`；`asset` 隐私改为 `local`（D043）。
- 数据层新增 `drawings` / `voiceNotes` / `photoWallSelections` 三个 IndexedDB store（DB v3）；同步域扩展 `drawing`，只同步 `strokes` 字段。
- 可视化编辑器：草稿预览 + 应用，添加/删除组件、上移/下移、移到分区、四档尺寸（sm/md/lg/hero）、主题/密度/字号、组件库成本置灰；复用 `manifestById`、`validateDoc` 与 `LayoutRenderer`。
- 编辑器撤销/重做 20 步：结构 / 字段补丁（增删块记录布局节点与块定义，不存整份文档），连续输入 800ms 合并；撤销时跳过已被远程修改的字段并提示。

**M3 Android 显示端打包（PR #13）**

- Android 显示端壳（Capacitor 8.7.1，compileSdk 36，D056）：`android/` 工程入库，appId `com.chadbi.thirdscreen`、应用名「第三块屏」、`webDir` 指向 `dist`；`dist` 打进安装包，断网首装即可启动，云端同步与 P2P 失败不阻塞本地渲染。只做显示端，控制端仍走浏览器 PWA。
- 原生能力桥 `ScreenShell`（`src/platform/native.ts` + `ScreenShellPlugin`）：常亮（`FLAG_KEEP_SCREEN_ON`）、沉浸式全屏、屏幕固定（`startLockTask`，非 device owner 时如实返回未生效）、开机自启（`BootReceiver`）、返回键不退出；屏端设置新增四个开关，默认按「旧手机长期挂墙」全部打开，Android 10+ 的自启限制在设置里说明并提供系统应用页入口。
- 打包脚本与契约校验：`pnpm build:android`、`pnpm build:android:debug`、`pnpm check:android`；版本号从 `package.json` 换算成 `versionCode`，release 按 ABI 拆 `arm64-v8a` 主包 + `armeabi-v7a` 兜底包并统计单包 ≤ 12 MB，签名材料只从环境变量或未入库的 `android/keystore.properties` 读取。
- CI 新增 `android` job（ubuntu + JDK 21 + Android SDK 36 + Node 22）：构建 debug APK 并上传 artifact；web 侧 lint / typecheck / test / build / budget 不变。

**Android 壳补齐（`feat/android-polish`）**

- 录音授权：Manifest 声明 `RECORD_AUDIO`（运行时申请）与 `MODIFY_AUDIO_SETTINGS`（WebView 音频校验所需的普通权限）；新增 `ScreenShell.ensureAudioPermission`，语音便签在**首次点击录音时**才弹系统对话框，拒绝后显示可读提示与「去设置」入口（打开系统应用页），永久拒绝与可再次申请分开提示；浏览器内不经过原生步骤，`getUserMedia` 行为与提示保持原样（D070）。
- 图标与启动图：`scripts/generate-icons.mjs` 改为单一来源，生成深色底 + 单一强调色的几何「屏」标识（圆角描边 + 两块内容 + 底座，纯扁平无渐变），覆盖 PWA 192 / 512 / maskable、favicon.svg、Android adaptive foreground 与 `mdpi`–`xxxhdpi` 的 `ic_launcher` / `round` / `foreground`、竖横屏全部 splash；Capacitor 模板的网格底与机器人前景已删除（D072）。
- 渲染进程恢复：`MainActivity` 监听 `onRenderProcessGone`，返回 `true` 阻止系统杀进程，摘除并销毁失效 WebView 后重建 Activity，内核按本机快照回到当前空间，不白屏、不闪退；重建前把次数 / 时间 / 是否崩溃写入 SharedPreferences，连续回收（60 秒内 ≥ 3 次）延迟 2 秒再重建，避免忙循环；Web 侧在启动后补一条本机「最近记录」，屏端设置显示累计恢复次数（D071）。
- 打包契约同步：`check:android` 与单测改为「必需权限白名单 + 禁止权限」双向校验，并检查图标背景色、adaptive foreground 引用与各密度资源是否齐全。

**M1 一句话造屏 DSL v2（`feat/ai-dsl-v2`）**

- 在线 AI 链路只输出 DSL v2：build 生成 `ScreenDoc` 草稿，modify 只接受受限 patch；Worker 用 `compileDsl` / `applyPatch` 完成六层校验，缓存与 `/ai/complete` 只接收合法 `ScreenDoc`（D067）。
- AI prompt / catalog / mock 改为 DSL v2：组件说明由 manifest 注册表生成，候选固定包含 M1 六类组件；patch 只允许改标题、主题、密度、字号与既有块的 props / 尺寸 / 可见性。
- 新增 6 个 M1 场景模板：时钟站、相框墙、家庭信息板、待办清单、月历、记事本；模板走同一校验与编译路径，不预置照片、待办、日历事件或记事本正文（D068）。
- 控制端 AI 交互改为「生成预览 → 确认应用」；失败展示字段级原因和 6 个可一键套用的模板，不阻塞手动编辑（D069）。
- 校验错误文案改为「层级 · 字段路径：原因」，控制端可直接定位；房间 `doc` op 与 `/ai/complete` 双重校验，非法文档不进入空间快照。
- prompt 回归扩到 26 条中文一句话（M1 六类组件 + 3 条 modify），AI mock 下 26/26 通过；新增 `tests/unit/dsl-prompt-regression.test.ts`，E2E 覆盖预览、确认、patch 与非法输出回退。

**M4 性能与稳定性收尾（`feat/m4-hardening`）**

- 首屏按路由拆包：屏端不再加载控制端 AI / 编辑器 / 场景模板；入口 JS gzip 146.37 → 69.26 KB，首屏最长任务 217 → 93 ms，可交互 858 ms（CPU 4× + 4G）；门禁收紧为最长任务 ≤150 ms、可交互 ≤1 s（D078）。
- 性能分三档 `high / mid / low`：按内存、CPU、省流量、网络与电量自动判定，屏端设置可手动覆盖；轮播（原速 / 翻倍 / 停播）、动画（完整 / 仅透明度 / 全关）、待办窗口（视口+1 / 视口 / 固定 5 条）行为写入测试（D076 / D077）。
- 内存与资源：相册按 id 走 IndexedDB 游标读取，只给当前照片建 object URL；新增 50 次组件切换内存回归（堆增长 1.25 MB）与 50 次重载不白屏检查（D081）。
- 韧性：组件 chunk 失败自动重试一次，入口 chunk 失败允许整页刷新一次并有 sessionStorage 守卫；断网保留最后一帧，恢复后继续接收新内容（D079）。
- 显示端首次打开展示三步引导（全屏、保持充电、添加到主屏 / 安装 App），可跳过且不再重复；自动化用 `?noOnboarding=1` 隔离（D080）。
- 新增 `docs/reports/M4-perf.md`，记录改造前后首屏、帧率、包体与内存原始数据；`pnpm check:budget` 区分入口 / 组件 / 共享 chunk 三类上限。

### Changed

- 构建预算按“首屏 vs 懒加载”分开统计：首屏 JS（index.html 直接引用）≤ 170 KB，组件 renderer 与编辑器单 chunk ≤ 30 KB；M2 第二批后首屏 gzip 145.68 KB、首次加载 152.44 KB，编辑器懒加载 12.39 KB（#12）。
- 编辑器改为独立懒加载面板；控制端首屏不再包含属性表单与数据编辑器，首屏体积较首批下降（#12）。
- manifest `perf.timers` 增加 `custom`；数据源新增 `feed` / `calendar` / `notebook`，`asset` 隐私改为 `local`（D043，`#6` / `#12`）。
- 显示端优先渲染本地 `ScreenDoc`，缺省继续回退 v1 `ScreenSpec` 迁移结果（#4）。
- 布局块改为同层均分高度，避免图片或长列表把整屏撑破（#6）。
- `Transport` 接口新增 `subscribeOps` / `sendOps`，三种实现（local / cloud / p2p）与协调器保持同一契约；`CloudTransport` 离线队列可缓存 ops 帧（#8）。
- `Room` DO 对 ops 逐字段 zod 校验后写入快照并广播给所有端（含发送端）；快照新增可选 `sync` 字段，旧快照按空状态兼容（#8）。
- 显示端判定统一走 `src/platform/route.ts`：App 内不再依赖 `/display` 路径（WebView 里没有该静态文件，离线重载会 404），`spaceStore` 的 `IS_DISPLAY` 复用同一判定，`private` 内容仍不进屏端（#13）。
- 新增开发依赖 `@capacitor/core` / `@capacitor/cli` / `@capacitor/android`（8.7.1），只用于壳与打包；Web 包不引入 Capacitor，客户端通过壳注入的 `window.Capacitor` 调原生方法（#13）。

### Fixed

**四条缺陷与一条偶发竞态（PR #14 `d2fe52b`）**

- 编辑推屏：控制端编辑 ScreenDoc 点「应用」后实时推送到已打开的屏端：新增 `doc` 同步域（整份 JSON、LWW，≤ 24 KB），复用 local BroadcastChannel / cloud / P2P 同一条 ops 通道；屏端经 IndexedDB `docs` 投影更新，内容未变不重发，避免回环（BUG-01 / D066）。
- 待办尾部：`todo` 200 条在 hero 高度下最后 8 条不可达：窗口行数改由容器实测高度与固定行高换算（视口行数 + 1 缓冲），滚动起点夹到末尾，最终一条可见可勾选（BUG-02）。
- 相册触摸：只读屏端支持点按 / 左右滑动切图，低配同样可用；滑动后的补发 click 400 ms 内忽略，避免连跳两张（BUG-03）。
- 记事本触摸：`flip` 模式支持左右滑动翻页，复用 48 px 手势阈值（BUG-04）。
- P2P 重连合并：P2P 重连后消息短暂消失，房间快照与本地增量事件改为按 id 幂等合并（并集 + 时间倒序 + 上限），慢层取版本更高的一侧，两种到达顺序结果一致（FLAKE-01）。

### 测试数据

- 单测 **419 条**通过（42 个文件，`pnpm test`，2026-12-15 发布前复跑）；E2E **51 条**（`pnpm test:e2e`，发布环境无 Playwright 浏览器，未在本机复跑）；lint 0 error（30 条既有 warning）、typecheck 通过。
- 性能 **4 项**（`pnpm test:perf`，生产构建 + `vite preview`，CPU 4× 降速，720×1280）：首屏可交互 **858 ms**（门槛 ≤ 1000 ms）、首屏最长任务 **93 ms**（门槛 ≤ 150 ms）、静止帧率 **62.5 fps**（门槛 ≥ 30 fps）、JS 堆 **5.7 MB**（门槛 ≤ 150 MB）（M4 收尾实测，见 `docs/reports/M4-perf.md`）。
- 包体：入口 JS **69.26 KB** gzip（≤ 170 KB）、首次加载 **76.19 KB**（≤ 280 KB）、共享按需 chunk 合计 107.74 KB（≤ 140 KB）、CSS 6.42 KB（≤ 24 KB）。
- Android：debug APK 单 ABI **4.24 MB**（arm64-v8a / armeabi-v7a 各一，目前无 native lib），`versionCode 20000` / `versionName 2.0.0`、minSdk 26 / targetSdk 36，权限为 `INTERNET` + `RECEIVE_BOOT_COMPLETED` + `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS`，无摄像头与定位（#13 / `feat/android-polish` 本地实测；release 签名包待测）。
- 口径与局限：性能为 headless Chromium + 桌面 CPU 4×，只作回归趋势，不等同 Android 8 实体机；真机长稳、双机同步、Lighthouse 安装性、真实模型回归仍未测，见 `docs/reports/M4-perf.md` 与 `docs/releases/v2.0.0.md` 第 5 节。

### Docs

- 产品定位重构为「旧手机万金油平台」：一句话造屏，覆盖宿舍、居家办公、玄关、工位等任意场景；作废 3 模板 / 8 组件 / 4 规则 MVP 边界（D037）。
- 明确不做 iOS，Android 8+ 与鸿蒙优先（D038）；允许重构与丢弃旧代码，PWA 主线 + M3 App 打包（D039/D040）。
- 确立组件注册表 + 布局引擎 + DSL v2 方向（D041），性能以旧手机为基准并按里程碑设门禁（D042）。
- 重写 `docs/PRODUCT.md`：定位、目标用户与场景、能力目录（首版与后续）、体验原则、非目标。
- 新增 `docs/ROADMAP.md`：M1–M4 目标、交付范围、功能验收、性能预算与测量口径；2026-12-15 同步 M1 / M2 完成状态与 PR 记录。
- 重写 `TODO.md` 为里程碑执行清单；旧 v0.1–v1.1 版本线归档为历史。
- `docs/DECISIONS.md` 增补 D037–D044，作废或替代 D002 / D007 / D010 / D013 / D023 / D027，新增待决 Q006–Q010；补充 Q011–Q013。
- 新增 `docs/ARCHITECTURE-V2.md`：平台化 V2 技术审计、组件注册表、布局引擎、一句话造屏 DSL、Android/鸿蒙打包与性能预算；`ARCHITECTURE.md` 增加 V2 方案入口，`README.md` 文档导航同步。
- 新增组件与打包规格：`docs/specs/M1-components.md`（#5）、`docs/specs/M2-components.md`（#7）、`docs/specs/M3-packaging.md`（#10）。
- 新增 `docs/reports/M1-widgets-test-report.md`（#11）：M1 六组件 E2E、隐私与低配用例、性能实测、缺陷与修复记录。
- 新增 `docs/releases/v2.0.0.md` 发布说明（定位、14 组件、编辑器、DSL v2、同步、PWA、Android 壳、性能数据、已知限制、升级与安装）。
- 新增 `.github/workflows/release.yml`：推送 `v*` 标签时构建 web 与双 ABI debug APK，附带 `web-dist.zip` 与 `SHA256SUMS.txt` 自动创建 GitHub Release。

### Notes

- 场景模板 6 个 / 10 个、编辑器换组件与换数据源、10 版版本历史、跨端同时编辑、真实模型回归、真机长稳仍未完成；状态见 `docs/ROADMAP.md` 4.5 / 5.5 与 `TODO.md`。
- 在线 AI 已切到 DSL v2（build 走 `compileDsl`、modify 走 `applyPatch`），但回归只在 `AI_MOCK=1` 下跑 mock 输出，真实模型质量与拒绝率待补测。

## [1.1.0] - 2026-12-09

### Added
- 局域网 P2P 传输（WebRTC DataChannel，mesh ≤4 端）：同空间多端自动建链，数据不走云端，降低延迟。
- 信令复用现有 Room WebSocket 透传（新增 `signal` / `hello` / `peers` / `peer-join` / `peer-leave` 帧），Worker 不解析 SDP/ICE、不落库。
- 协商器 `NegotiatedTransport`：协商期与降级期走 Cloud，P2P 就绪后发送端切到 P2P；Cloud WebSocket 全程保持做控制面；8s 协商超时或 P2P 全断自动回退 Cloud，功能不中断。
- 控制端页脚传输方式新增「局域网」。
- glare 消除：peerId 字典序小的一端当 offerer，避免 mesh 双方同时发起。
- 不配 TURN，仅用公共 STUN；同 WiFi 下 host 候选直连，跨网场景回退 Cloud。

### Changed
- 解除 D031（P2P 搁置），新增 D036（P2P 信令复用与 mesh 拓扑）。
- 版本号同步到 `1.1.0`（`package.json` / Worker `/health` / E2E 断言）。

### Verified
- 102 条单测、21 条 E2E 全绿（含 P2P 双端建链与断网恢复无重复）。
- `private` 事件在 P2P 发送前复用 `isShareableEvent` 过滤，永不下发对端。

## [1.0.1] - 2026-12-08

### Fixed
- 控制端根节点改为 `<main>`，补齐地标（Lighthouse 无障碍从 98 提升到 100）。
- 新增 `public/robots.txt`，避免 SPA 回退把 robots 请求返回成 HTML（SEO 91 → 100）。
- `pnpm smoke` 增加 `robots.txt` 检查。

### Verified
- 生产 Lighthouse（移动端模拟）：性能 99 / 无障碍 100 / 最佳实践 100 / SEO 100。
- FCP 1.1s、LCP 1.1s、TBT 90ms、CLS 0。
- 72 条单测、20 条 E2E、6 项冒烟全绿。

## [1.0.0] - 2026-12-07

### 封版
- 冻结 v0.1–v0.9 全部能力：单机 / 云端同步、多人共治、AI 造屏、模板与 8 组件、旧设备低配与离线、错误边界、隐私清空、多端适配、空间导出。
- 新增 `docs/RELEASE.md`：版本快照、部署步骤、回滚方案、交付清单与已知问题。
- 前端版本通过 `__APP_VERSION__` 注入，与 Worker `/health`、`package.json` 同源。

### 交付
- 公网：https://third-screen.pages.dev ；Worker：https://third-screen.chadbi1978.workers.dev 。
- 自动化：72 条单测、20 条 E2E、`pnpm smoke` 5 项。
- 已知限制：P2P 未实现（D031）、实体旧机与 Lighthouse 未测、iOS 仅控制端、不提供导入、多屏联动未做。

## [0.9.0] - 2026-12-07

### Added
- 导出空间数据：控制端下载 JSON（空间、屏、Mode 与公共事件），不含 private 留言。
- 控制端页脚显示应用版本与当前传输方式（单机 / 云端）。
- 屏端设置显示应用版本。
- 新增 `delivery.spec.ts`：版本展示、导出文件名与内容不含 private。
- 构建时通过 `__APP_VERSION__` 注入版本，前端与 `package.json` 同源。

### Changed
- 版本号与 Worker `/health` 同步到 `0.9.0`。

## [0.8.0] - 2026-12-07

### Added
- PWA Manifest 与 iOS 全屏 meta：可安装到主屏，屏端独立窗口运行。
- 控制端平板 / 桌面双列布局：`≥768px` 自动两列，手机仍单列。
- 屏端刘海安全区：四槽内边距取 `4×fsu` 与 `safe-area-inset-*` 的较大值。
- 新增布局 E2E：360px 手机、1280px 桌面、1024×768 平板与 Manifest 解析。

### Changed
- Service Worker 应用壳缓存加入 `manifest.webmanifest`。
- `pnpm smoke` 增加 PWA Manifest 检查。
- 版本号与 Worker `/health` 同步到 `0.8.0`。

## [0.7.0] - 2026-12-07

### Added
- 全局错误边界与四槽独立错误边界：单槽失败只显示占位，不整屏白屏。
- 本地错误日志：最近 20 条写 localStorage，屏端设置里可查看与清除，不上传。
- 隐私面板：`reset` 事件清空留言 / 投票 / 屏历史并同步所有端回到"今天"；成员与规则保留。
- 「退出并清除本机状态」：删除本机快照与私有留言后退出云端空间。
- Worker 结构化异常日志（level / scope / path / stack）。
- `scripts/smoke.mjs` 与 `pnpm smoke`：一条命令检查 `/health` 版本、控制端、屏端与 Service Worker。
- 键盘 `focus-visible` 焦点样式与 `prefers-reduced-motion` 支持。

### Changed
- `deploy:web` 固定 `--branch main`，避免从功能分支部署时生产站点不更新。

### Verified
- 生产 Worker `/health` = `0.7.0`；Pages 控制端 / 屏端 / `sw.js` 冒烟通过。
- 应用壳 gzip 125.17 KB（预算 ≤ 200 KB）。
- 72 条单测、14 条 E2E 全绿。

## [0.6.0] - 2026-12-07

### Added
- 设备能力探测：Wake Lock、BroadcastChannel、Service Worker、WebRTC、内存、CPU、网络类型、电量与分辨率。
- 低配模式：内存 / CPU / 慢网 / 省流量 / 低电量自动判定，也可在屏端手动强制或关闭；关闭动效、停 ticker 轮播、时钟降频。
- 屏端设置面板：显示本机能力、低配三档、常亮状态；小圆点按钮进入，不干扰主画面。
- Wake Lock：可见时保持常亮，切回前台自动续；不支持或被拒绝时提示使用 Fully Kiosk Browser。
- Service Worker 离线缓存：生产环境缓存应用壳，断网仍可打开；最后一帧继续由本地快照保留。
- 云端心跳：WebSocket 每 5 秒 ping，连续 3 次无 pong 进入 `degraded`，连续 6 次主动重连。
- 新增 7 条设备单测与 2 条 E2E（屏端设置 / 断网保留最后一帧）。

### Changed
- 屏端断线提示区分「连接不稳定」与「已断开」。
- `package.json`、Worker `/health`、E2E 版本断言同步到 `0.6.0`。

### Deferred
- 完整 WebRTC P2P DataChannel 与「同 WiFi 零云端」链路延后（D031）；当前传输仍为有云端会话走 Cloud、否则走 Local。

## [0.5.0] - 2026-12-07

### Added
- 首次打开自动生成"今天"：由时间、星期与节日推导理由，离线也有内容。
- 3 个模板：宿舍 / 合租、家庭玄关、共享工位；切换模板只改慢层，不丢成员与规则。
- 补齐 5 个组件：`countdown`、`list`、`image`、`metric`、`vote`；8 个组件全部可渲染。
- 投票事件与聚合：一人一票、后投覆盖前投，控制端可投票，屏端实时显示结果。
- 控制端快速成形面板：换模板、换配色、换组件、换一句话。
- AI 白名单扩展到 8 个组件，逐组件 props 校验；缓存版本升级为 `ai-v2`。
- 屏端响应式单位 `--fsu`：720×1280 与 1280×720 下四槽不溢出。
- 新增 8 条单测与 2 条 E2E（模板切换、8 组件横竖屏）。

### Changed
- 家庭暖主题强调色由 `#E08A4B` 调整为 `#A34A08`，满足 4.5:1 对比度。
- 四槽行高改用 `fr`，避免百分比加间距导致底部溢出。
- 本地缓存 Schema 校验失败时回退到"今天"，不再出现空白首屏。

## [0.4.0] - 2026-12-07

### Added
- Worker AI 代理 `POST /api/ai/compile`，模型密钥只存在于 Worker secret / `.dev.vars`。
- 意图分流（造屏 / 动作 / 修改）、AI 白名单（`clock` / `note` / `presence`）、JSON 解析、修复一次与失败回退。
- Mode 持久化：来源、版本号、最近 10 版历史；旧房间快照缺少 `mode` 时自动补 preset。
- 控制端 AI 面板：一句话输入、9:16 预览、应用、撤销与版本信息。
- 每空间 20 次/分钟、500 次/天限流与 10 分钟结果缓存；超限 429 不调用模型。
- 20 条 prompt 回归 runner、结果文件与人工判定记录。
- 单测新增 23 条；E2E 新增 AI 预览 / 应用 / 撤销 / 非法输出回退。

### Changed
- 强调色对比度阈值从 3:1 提升到 4.5:1，与 `PRODUCT.md` 对齐。
- `clock` / `presence` 增加 props 粗校验。
- AI 服务端超时调整为 45 秒；5 秒后控制端显示过渡态（D026）。

## [0.3.0] - 2026-12-07

### Added
- 评分调度器：ticker 按评分轮播，新留言优先，紧急项 15 分钟衰减后自动让位。
- 静默时段：默认 23:00–07:00，屏端切换为"安静时段"视图，紧急留言计数排队，勾选叫醒可突破。
- 三档可见性：space / present / private；private 不进入房间事件流，显示端拿不到。
- presence 支持预计回来时间（eta）。
- 留言优先级、可见性选择与完整历史（含仅自己可见的私密留言）。
- 成员列表、角色展示与移除；空间规则设置（安静时段、轮播间隔）并实时同步。
- 新增 10 条单测与 3 条治理 E2E（并发 30 事件、private 拒绝、静默与叫醒）。

### Changed
- 快层不再写入 Schema：留言展示改为渲染层从事件推导，慢层保持稳定。

## [0.2.0] - 2026-12-07

### Added
- Cloudflare Worker + `Room` / `Registry` Durable Objects，SQLite 持久化。
- 创建空间、6 位配对码加入、10 分钟过期与换码。
- 空间令牌鉴权；错误令牌统一 401，不泄露房间信息。
- `CloudTransport`：WebSocket、快照下发、指数退避重连、有界补发队列。
- 控制端云端面板：创建/加入、配对码、屏端链接二维码、连接状态。
- 屏端断线提示，保留最后一帧。
- `/health` 返回版本与时间；Pages SPA 回退。
- 单测新增 13 条（房间归并、事件 Schema、重连工具）；E2E 新增云端双端同步、断线补发、错误令牌用例。

### Notes
- 云端部署需要 `wrangler login`；未设置 `VITE_API_BASE` 时默认同源。
- 自动传输协商、设备级令牌、多用户规则留到 v0.3 / v0.6。

## [0.1.0] - 2026-12-07

### Added
- Vite + React 19 + TypeScript（strict）+ Tailwind 4 工程骨架。
- 领域模型、zod Schema 校验（组件白名单 / 槽位上限 / 文本长度 / 对比度）。
- 冲突评分纯函数（0.5 / 0.3 / 0.15 / 0.05）。
- 四槽渲染器与 `clock` / `presence` / `note` 三个组件。
- `LocalTransport`：BroadcastChannel + localStorage 快照，支持刷新恢复。
- 控制端 `/control` 与屏端 `/display`。
- 单元测试 9 条、Playwright E2E 3 条（含跨标签页实时同步与刷新恢复）。

### Notes
- 其余 5 个组件在 v0.5 补齐，当前渲染占位。
- 尚未接入云端、AI、WebRTC。
