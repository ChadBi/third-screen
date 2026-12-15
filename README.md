# 第三块屏

> 把一句话，编译成一块属于这个空间的屏。

闲置的旧手机 / 旧平板，说一句话就能变成此刻需要的屏：相册、时钟、信息板、待办、日历、记事本、聊天墙、语音便签、画板……用途不预设，场景不限定。核心是 **一句话造屏** 与 **可组合的组件平台**，而不是某一类固定看板。

**当前状态**：v2.1.1 已发布（2026-12-15），在 v2.1.0 之上补齐「自定义服务器地址」：控制端空间页与屏端设置可填自建 Worker 地址，带 HTTPS 校验、`/health` 探测、切换后令牌校验与恢复默认。平台化技术方案见 [docs/ARCHITECTURE-V2.md](docs/ARCHITECTURE-V2.md)，里程碑与验收标准见 [docs/ROADMAP.md](docs/ROADMAP.md)，发布说明见 [docs/releases/v2.1.1.md](docs/releases/v2.1.1.md)。

---

## 文档导航

| 文档 | 内容 |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | 产品定位、场景、能力目录与体验原则 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 里程碑 M1–M4、验收标准与性能预算 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | v1.1 技术选型、目录结构、传输抽象、部署 |
| [docs/ARCHITECTURE-V2.md](docs/ARCHITECTURE-V2.md) | 平台化 V2 技术审计、组件注册表、布局引擎、DSL、打包与性能方案（Proposed） |
| [docs/DESIGN.md](docs/DESIGN.md) | 视觉系统、四槽布局、组件与无障碍规范 |
| [docs/TESTING.md](docs/TESTING.md) | 测试分层、设备矩阵、40 条 AI mock DSL v2 prompt 回归集 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 关键决策与理由 |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 版本变更记录 |
| [docs/RELEASE.md](docs/RELEASE.md) | v1.1 交付快照、部署、回滚与已知问题（v2.0.0 见 docs/releases） |
| [TODO.md](TODO.md) | 里程碑执行清单与验收标准 |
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
pnpm test:prompts # AI mock DSL v2 prompt 回归；需先启动 pnpm dev:api
pnpm smoke        # 部署后冒烟：/health 版本、控制端、屏端、Service Worker
pnpm lint
pnpm typecheck
pnpm build
```

当前可运行版本为 v2.1.1：14 个组件（时钟、相册、信息板、待办、日历、记事本、日程、天气、计时、聊天墙、画板、语音便签、照片墙、每日一句）、受约束布局引擎、一句话造屏 DSL v2、10 个场景模板、可视化编辑器、跨端同步（单机 / 局域网 / 云端）、App 加入空间与照片上屏、夜间守护、自定义服务器地址、PWA、Android 显示端壳与鸿蒙 Web 壳。AI 需要 Worker 与云端空间，不启动 Worker 时仍可完整体验单机双标签页模式。发布说明与安装步骤见 [docs/releases/v2.1.1.md](docs/releases/v2.1.1.md)，交付与回滚见 [docs/RELEASE.md](docs/RELEASE.md)。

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

### Android 显示端（可选）

显示端可以打包成 APK 装到旧手机/旧平板上长期挂墙；控制端仍走浏览器 PWA，不打包。

```bash
# 前置：Node 22（Capacitor CLI）、JDK 21、Android SDK（compileSdk 36）
pnpm install
pnpm check:android          # appId / 版本换算 / ABI / 权限 / 备份校验
pnpm build:android:debug    # debug APK → android/app/build/outputs/apk/debug/
pnpm build:android          # release APK → arm64-v8a 主包 + armeabi-v7a 兜底包
```

- 启动直接进显示端，没有地址栏；常亮、沉浸全屏、屏幕固定、开机自启在屏端设置（右下角 `···`）里开关，默认按"长期挂墙"全部打开。
- 屏幕固定在没有 device owner 时走系统"屏幕固定"，被系统拦下会在设置里如实提示；开机自启在 Android 8/9 可保证，10+ 受后台启动限制，可从设置跳到系统应用页加自启动白名单。
- 返回键不会退出 App，退出屏幕固定只能从设置里显式关闭。
- 断网可用：`dist` 已打进安装包，首屏不依赖网络；云端同步与 P2P 失败只影响同步，不阻塞本地渲染。
- 云端同步 / P2P 需要构建时注入 Worker 地址：`VITE_API_BASE=https://third-screen.<subdomain>.workers.dev pnpm build:android`；不注入时 App 以单机模式运行（本地快照 + 本地数据），渲染不受影响。
- 签名材料只放环境变量（`ANDROID_KEYSTORE_PATH` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD`）或本地 `android/keystore.properties`，**一律不入库**。没有签名材料时产出未签名包。
- APK 门禁 ≤ 12 MB（单 ABI、签名后）；CI 的 `android` job 构建 debug APK 并上传 artifact。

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

- 不做 iOS：显示端与控制端都不承诺；Android 8+ 与鸿蒙优先。
- 不采集摄像头画面，不做人脸识别，不做常驻语音监听。
- 照片、记事本、语音等私人内容默认只存本地；数据最小化上云，可一键清空。
- 屏幕端以旧手机为性能基准；M3 起提供 Android APK（Capacitor 壳，见上文「Android 显示端」）与鸿蒙适配。
