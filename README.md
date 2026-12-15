# 第三块屏

> 把一句话，编译成一块属于这个空间的屏。

闲置的旧手机 / 旧平板，说一句话就能变成此刻需要的屏：相册、时钟、信息板、待办、日历、记事本、聊天墙、语音便签、画板……用途不预设，场景不限定。核心是 **一句话造屏** 与 **可组合的组件平台**，而不是某一类固定看板。

**当前状态**：v2.1.1 为最近发布版；v2.2 开发中，后端从 Cloudflare Workers 切换为**单机全栈**（Node 22 + SQLite + Caddy，同源托管前端、API 与 WebSocket，一条 `docker compose up -d` 即可部署），协议保持兼容，Cloudflare 版已移入 `legacy/cloudflare/` 仅作参考。平台化技术方案见 [docs/ARCHITECTURE-V2.md](docs/ARCHITECTURE-V2.md)，里程碑与验收标准见 [docs/ROADMAP.md](docs/ROADMAP.md)，部署步骤见 [docs/guides/server-deploy.md](docs/guides/server-deploy.md)，发布说明见 [docs/releases/v2.1.1.md](docs/releases/v2.1.1.md)。

---

## 文档导航

| 文档 | 内容 |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | 产品定位、场景、能力目录与体验原则 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 里程碑 M1–M4、验收标准与性能预算 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | v1.1 技术选型、目录结构、传输抽象、部署 |
| [docs/guides/server-deploy.md](docs/guides/server-deploy.md) | 国内服务器部署：域名、证书、备份、升级、健康检查与排障 |
| [docs/ARCHITECTURE-V2.md](docs/ARCHITECTURE-V2.md) | 平台化 V2 技术审计、组件注册表、布局引擎、DSL、打包与性能方案（Proposed） |
| [docs/DESIGN.md](docs/DESIGN.md) | 视觉系统、四槽布局、组件与无障碍规范 |
| [docs/TESTING.md](docs/TESTING.md) | 测试分层、设备矩阵、26 条 AI mock DSL v2 prompt 回归集 |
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

pnpm dev:server   # 终端 1：Node 服务（API + WebSocket，http://127.0.0.1:8788）
pnpm dev          # 终端 2：控制端 http://localhost:5173/
                  #        屏端   http://localhost:5173/display（另开标签页）

pnpm test         # 前端单元测试
pnpm test:server  # 服务端单测 + 真实 HTTP/WS 集成测试
pnpm test:e2e     # Playwright；会自动启动 Vite 与 Node 服务
pnpm test:prompts # AI mock DSL v2 prompt 回归；需先启动 pnpm dev:server
pnpm smoke        # 部署后冒烟：/health、控制端、屏端、Service Worker
pnpm lint
pnpm typecheck
pnpm build
pnpm build:server # 服务端打包成 server/dist/index.js
```

当前可运行版本为 v2.1.1：14 个组件（时钟、相册、信息板、待办、日历、记事本、日程、天气、计时、聊天墙、画板、语音便签、照片墙、每日一句）、受约束布局引擎、一句话造屏 DSL v2、10 个场景模板、可视化编辑器、跨端同步（单机 / 局域网 / 云端）、App 加入空间与照片上屏、夜间守护、自定义服务器地址、PWA、Android 显示端壳与鸿蒙 Web 壳。AI 需要 Node 服务与云端空间，不启动服务时仍可完整体验单机双标签页模式。发布说明与安装步骤见 [docs/releases/v2.1.1.md](docs/releases/v2.1.1.md)，交付与回滚见 [docs/RELEASE.md](docs/RELEASE.md)。

### AI 配置

```bash
# 本地：复制模板并填 Key（.env 已被 .gitignore 忽略）
cp .env.example .env

# 启动 Node 服务前导出环境变量（示例）
set -a && . ./.env && set +a
pnpm dev:server
```

`AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` 只通过环境变量注入，绝不写进仓库或前端。未配置时 AI 接口返回 `ai_unconfigured`，其余功能不受影响。

### 部署（一个域名 + 一条命令）

```bash
cp .env.example .env     # 填 DOMAIN 与 AI 配置
docker compose up -d --build
curl -s https://你的域名/health
```

`app` 同源托管前端与 API，`caddy` 自动申请/续期 HTTPS 证书，SQLite 存在 `third-screen-data` 持久卷。完整步骤（域名解析、备案、端口、证书、备份、升级、排障）见 [docs/guides/server-deploy.md](docs/guides/server-deploy.md)。

> 旧 Cloudflare 部署方式（Workers + Durable Objects + Pages）已不再维护，代码保留在 `legacy/cloudflare/` 仅作参考，不参与构建。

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
- 云端同步 / P2P 需要能访问你的服务器：装好后在「高级：服务器地址」填 `https://你的域名`，或构建时注入 `VITE_API_BASE=https://你的域名 pnpm build:android`；都不配时 App 以单机模式运行（本地快照 + 本地数据），渲染不受影响。服务端需在 `CORS_ORIGINS` 中放行 `https://localhost`（见部署指南第 7 节）。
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
├── docs/               # 产品、架构、设计、测试、决策、部署指南
├── src/                # 前端源码
├── server/             # Node 单机服务端：HTTP + WebSocket + SQLite + 静态托管
├── tests/              # 单测（tests/unit）、服务端集成测试（tests/server）、E2E
├── android/            # Capacitor Android 显示端壳
├── harmony/            # 鸿蒙 ArkTS Web 壳（未编译验证）
├── legacy/cloudflare/  # 旧 Cloudflare Worker 与 wrangler 配置（仅参考，不参与构建）
├── docker-compose.yml  # app + Caddy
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
