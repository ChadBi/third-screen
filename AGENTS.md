# AGENTS.md · 项目协作约束

> 适用于所有在本仓库工作的 AI Agent 与人类协作者。
> 本文件是**硬约束**：与个人习惯冲突时，以本文件为准。

---

## 0. 开工前必读

按顺序阅读：

1. `README.md` — 项目是什么
2. `docs/PRODUCT.md` — 定位、场景、能力目录与体验原则（冲突时以它为准）
3. `docs/ROADMAP.md` — 当前里程碑、验收标准与性能预算
4. `docs/ARCHITECTURE.md` — 技术架构与红线
5. `docs/DESIGN.md` — 视觉与交互规范
6. `docs/TESTING.md` — 测试与验收
7. `TODO.md` — 当前里程碑做什么
8. `docs/DECISIONS.md` — 已经拍板的事，不要重复讨论

---

## 1. 项目事实

- 一句话：把一句话，编译成一块属于这个空间的屏。
- 定位：旧手机万金油平台——任何场景（宿舍、居家办公、玄关、工位等）都能用，组件覆盖相册、时钟、信息板、待办、日程、日历、记事本、聊天、语音、画板等。
- 形态：Web PWA 为主线；控制端用手机，显示端用旧手机/旧平板；M3 增加 Android App 与鸿蒙适配。
- 技术栈：React 19 + TypeScript + Vite + Tailwind + Zustand + Zod；后端为 Node 22 单机全栈（`ws` + `node:sqlite` WAL + Caddy），Cloudflare 版仅保留在 `legacy/cloudflare/` 作参考。
- 当前阶段：v2.2.1 已发布（2026-12-16，v2.2.0 的补丁版：控制端 IA v2 走查修复 P0 + 9 个 P1）；此前已交付国内服务器单机后端（#35）、控制端 IA v2（#37）与全量 E2E 进 PR 门禁（#39 / D096）；真机长稳、鸿蒙编译与 HTTPS 仍未完成。
- 常用命令（v0.1 建立后必须可用）：

```bash
pnpm dev
pnpm dev:server
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm build:server
pnpm test:server
pnpm test:e2e
```

---

## 2. Git 工作流（硬性）

### 分支模型

| 分支 | 用途 | 规则 |
|---|---|---|
| `main` | 可发布状态 | 只接受 `develop` 的合并，禁止直接提交 |
| `develop` | 集成分支 | 只接受功能分支合并，禁止直接提交 |
| `feature/<version>-<slug>` | 新功能 | 从最新 `develop` 拉出 |
| `fix/<slug>` | 缺陷修复 | 从最新 `develop` 拉出 |
| `docs/<slug>` | 纯文档变更 | 从最新 `develop` 拉出 |
| `chore/<slug>` | 构建、依赖、配置 | 从最新 `develop` 拉出 |
| `release/<version>` | 封版准备 | 只接受 `develop` 内容，合入 `main` |

### 必须遵守

1. **每一次改动都先开分支**，不允许在 `main` / `develop` 上直接编辑或提交。
2. 开工前先 `git status` + `git diff`，确认没有把无关改动带进来。
3. 一个分支只做一件事；发现范围变大，拆分支。
4. 合并回 `develop` 使用 `--no-ff`，保留分支痕迹。
5. `main` 只从 `develop`（或 `release/*`）合并。
6. 禁止 `push --force` 到 `main` / `develop`。
7. 禁止 `--no-verify` 跳过钩子。
8. 禁止 `amend` 已经推送的提交；需要修正就新开提交。
9. 合并前必须自检：lint、typecheck、test、手动冒烟。
10. 不提交任何密钥、`.env`、`node_modules`、构建产物。

---

## 3. 提交信息

使用 Conventional Commits：

```
<type>(<scope>): <中文概述>

<为什么这样改>
```

- `type`：`feat` / `fix` / `docs` / `refactor` / `test` / `chore` / `perf` / `style`
- `scope`：`core` / `renderer` / `widgets` / `transport` / `ai` / `worker` / `docs` / `repo`
- 概述不超过 50 字，用中文；不要写"update"、"fix bug"这类无信息内容。
- 一个提交只做一件事，不混合重构与功能。

示例：

```
feat(renderer): 支持四槽位布局与空态

为让 AI 生成的 Schema 有稳定落点，先固定 header/main/ticker/footer 四个槽。
```

---

## 4. 代码规范

- TypeScript `strict`，禁止 `any`；确需逃逸时用 `unknown` + 收窄，并写注释说明。
- 领域逻辑放 `src/core/`，必须是纯函数，不依赖 React 与浏览器 API。
- 组件只消费设计令牌，禁止写任意颜色/阴影/圆角。
- 组件内禁止直接 `fetch`；数据统一走 `DataSourceRegistry` 与 store。
- 时间统一用时间戳存储，展示层处理时区与格式。
- 命名：类型 `PascalCase`；变量/函数 `camelCase`；常量 `UPPER_SNAKE_CASE`；组件文件 `PascalCase.tsx`，其余 `kebab-case.ts`。
- 注释只写"为什么"，不写"是什么"。

---

## 5. 架构红线

1. **Schema 必须先经 zod 校验才能渲染**；校验失败不得进入渲染层。
2. 未知组件类型只渲染占位，不允许整屏崩溃。
3. 三种 Transport 必须实现同一个 `Transport` 接口，不允许在业务层判断具体实现。
4. 禁止自由坐标、绝对定位布局、任意 CSS。
5. AI 只生成慢层；快层必须由数据与规则渲染。
6. `private` 内容永不下发到显示端。
7. 不引入第二套状态管理（只用 Zustand + 局部 state）。
8. 新运行时依赖需先确认体积与必要性，禁止为一个小功能引入大库。

---

## 6. 产品红线

- 能力目录按 `docs/ROADMAP.md` 的里程碑扩张，不在里程碑外临时加组件或场景。
- 新增组件必须先进注册表（props schema、默认/最小尺寸、数据源、性能预算），并写决策记录与验收标准。
- 不做 iOS；Android 8+ 与鸿蒙优先。
- 照片、记事本、语音等私人内容默认只存本地；不做摄像头采集、人脸识别、常驻语音监听与唤醒词。
- 每个里程碑必须通过性能门禁（首屏、帧率、内存、包体、长稳），未达标不得声称"流畅"或"完成"。
- 修改评分公式必须同时提交单测，并说明对公平性的影响。
- 文案不承诺做不到的事（例如"离线也能 AI 生成""永不掉线"）。

---

## 7. 文档同步

| 改动类型 | 必须同步 |
|---|---|
| 产品行为 / 范围 | `docs/PRODUCT.md` + `docs/ROADMAP.md` + `TODO.md` + `docs/CHANGELOG.md` |
| 技术选型 / 架构 | `docs/ARCHITECTURE.md` + `docs/DECISIONS.md` |
| 视觉 / 交互 | `docs/DESIGN.md` |
| 测试策略 / 回归集 | `docs/TESTING.md` |
| 版本进度 | `docs/ROADMAP.md` + `TODO.md` |

文档与代码不一致时，**先修文档再合并**。

---

## 8. 验证要求

提交 / 合并前必须完成：

- [ ] `pnpm lint` 通过
- [ ] `pnpm typecheck` 通过
- [ ] `pnpm test` 通过
- [ ] 涉及 UI：双标签页手动冒烟
- [ ] 涉及同步：断网与恢复验证
- [ ] 涉及 AI：prompt 回归集全量跑（M1 起 40 条）
- [ ] 性能门禁：按 `docs/ROADMAP.md` 第 3 节跑首屏 / 帧率 / 内存 / 包体
- [ ] 涉及设备：至少一台 Android 8 旧机 + 桌面

未通过不得声称"完成"。

---

## 9. 明确禁止

- 在 `main` / `develop` 上直接开发或提交。
- 提交 `.env`、密钥、证书、`node_modules`、`dist`。
- 删除或跳过测试来让流水线变绿。
- 无测试地修改评分公式或 Schema 校验。
- 未经确认新增运行时依赖。
- 用 emoji 当图标或装饰。
- 引入渐变、玻璃拟态、3D 插画等违背 `DESIGN.md` 的视觉。
- 擅自扩大 MVP 范围或提前做后端/多屏等后续版本内容。

---

## 10. 不确定时怎么办

1. 文档之间冲突：以 `docs/PRODUCT.md` 为准。
2. 产品方向不确定：写入 `docs/DECISIONS.md` 的「待决事项」，并向用户确认，不自行拍板。
3. 技术方案有取舍：先补一条决策记录（含被放弃方案），再动手。
4. 发现现有文档有错：可以改，但必须在提交信息里说明原因。

---

## 11. 目录约定（规划）

```
src/app        入口与路由
src/core       领域模型、校验、评分、合并（纯函数）
src/renderer   Schema 渲染
src/widgets    14 个主力组件 + 8 个 v1 遗留组件
src/transport  传输抽象与实现
src/ai         意图解析与编译
src/stores     状态
src/styles     令牌
server/        Node 服务端：HTTP + WebSocket + SQLite + 静态托管
legacy/cloudflare/  旧 Worker 与 wrangler 配置（仅参考，不参与构建）
tests/         单测、E2E、prompt 回归集
docs/          产品、架构、设计、测试、决策
```
