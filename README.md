# 第三块屏

> 把一句话，编译成一块属于这个空间的屏。

用闲置的旧手机/旧平板，做成一块多人共用的空间屏：今天当门牌，明天当倒计时，后天当照片墙。核心不是"看板"，而是 **一句话造屏** 与 **多成员共治**。

**当前状态**：v1.1.0（局域网 P2P 已上线，D031 解除）。v0.1–v0.9：骨架、云端、共治、AI、模板、旧设备、稳定发布、多端适配、交付运维；v1.0 封版交付。

---

## 文档导航

| 文档 | 内容 |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | 产品形态、范围、核心流程与评分规则 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 技术选型、目录结构、传输抽象、部署 |
| [docs/DESIGN.md](docs/DESIGN.md) | 视觉系统、四槽布局、组件与无障碍规范 |
| [docs/TESTING.md](docs/TESTING.md) | 测试分层、设备矩阵、20 条 prompt 回归集 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 关键决策与理由 |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 版本变更记录 |
| [docs/RELEASE.md](docs/RELEASE.md) | v1.0 交付快照、部署、回滚与已知问题 |
| [TODO.md](TODO.md) | 按版本拆分的执行清单与验收标准 |
| [AGENTS.md](AGENTS.md) | Git 工作流、代码红线、协作约束 |
| [第三块屏-项目简报.md](第三块屏-项目简报.md) | 调研过程与背景资料（历史文档） |

---

## 快速开始

```bash
pnpm install

pnpm dev:api      # 终端 1：Worker + Durable Object（http://127.0.0.1:8787）
pnpm dev          # 终端 2：控制端 http://localhost:5173/
                  #        屏端   http://localhost:5173/display（另开标签页）

pnpm test         # 单元测试
pnpm test:e2e     # Playwright；会自动启动 Vite 与 wrangler dev
pnpm test:prompts # 20 条 prompt 回归；需先启动 pnpm dev:api
pnpm smoke        # 部署后冒烟：/health 版本、控制端、屏端、Service Worker
pnpm lint
pnpm typecheck
pnpm build
```

当前版本 v1.1.0：在 v1.0 封版基础上新增局域网 P2P——同空间多端经 WebRTC 直连同步，数据不上云，P2P 不可用时自动回退云端。控制端可导出空间数据、查看版本与传输方式（单机 / 云端 / 局域网）；屏端可安装为 PWA、低配运行、断网保留最后一帧。生产 Lighthouse 移动端：性能 99 / 无障碍 100 / 最佳实践 100 / SEO 100。AI 需要 Worker 与云端空间，不启动 Worker 时仍可完整体验单机双标签页模式。交付与回滚见 [docs/RELEASE.md](docs/RELEASE.md)。

### AI 配置

```bash
# 本地：复制模板并填入真实 Key（.dev.vars 已被 .gitignore 忽略）
cp .dev.vars.example .dev.vars

# 生产：Key 只进 Worker secret，不要写进仓库
pnpm exec wrangler secret put AI_API_KEY
```

`AI_BASE_URL` / `AI_MODEL` / `ENVIRONMENT` 在 `wrangler.jsonc` 的 vars 中维护。

线上地址：

- 前端：https://third-screen.pages.dev
- Worker：https://third-screen.chadbi1978.workers.dev （`/health` 返回版本与时间）

### 部署

```bash
# 1. 登录（只需一次）
pnpm exec wrangler login

# 2. 部署 Worker，得到 https://third-screen.<subdomain>.workers.dev
pnpm deploy:api

# 3. 带上 Worker 地址构建并部署前端到 Pages
VITE_API_BASE=https://third-screen.<subdomain>.workers.dev pnpm deploy:web
```

PowerShell 写法：

```powershell
$env:VITE_API_BASE = "https://third-screen.<subdomain>.workers.dev"
pnpm deploy:web
```

部署后检查 `https://third-screen.<subdomain>.workers.dev/health` 返回版本与时间。

---

## 分支与提交

- `main`：可发布状态，只接受来自 `develop` 的合并。
- `develop`：集成分支。
- `feature/*`、`fix/*`、`docs/*`、`chore/*`：每个任务一条分支，禁止直接改 `main` / `develop`。

提交信息使用 Conventional Commits，例如：

```
feat(renderer): 支持四槽位布局
fix(transport): 修复断网后重复重连
```

完整约束见 [AGENTS.md](AGENTS.md)。

---

## 目录结构（规划）

```
.
├── docs/               # 产品、架构、设计、测试、决策文档
├── src/                # 前端源码（v0.1 建立）
├── worker/             # Cloudflare Worker + Durable Object（v0.2 建立）
├── tests/              # 单测与 E2E
├── TODO.md
├── AGENTS.md
└── README.md
```

---

## 边界

- 不采集摄像头画面，不做人脸识别。
- 数据最小化上云，可一键清空。
- 屏幕端只承诺 Android 8 及以上 + Chrome；iOS 仅作控制端。
