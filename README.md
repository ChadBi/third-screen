# 第三块屏

> 把一句话，编译成一块属于这个空间的屏。

闲置的旧手机 / 旧平板，说一句话就能变成此刻需要的屏：相册、时钟、信息板、待办、日历、记事本、聊天墙、语音便签、画板……用途不预设，场景不限定。核心是 **一句话造屏** 与 **可组合的组件平台**，而不是某一类固定看板。

**当前状态**：v2.2.1 已发布（2026-12-16），是 v2.2.0 的补丁版：只修控制端 IA v2 的走查问题（1 个 P0「本机空间重置前必须确认」+ 9 个 P1 交互与可访问性修复），不新增组件、不改协议；架构与部署沿用 v2.2.0 的**国内服务器单机全栈**（Node 22 + HTTP + WebSocket + SQLite，同源托管前端与 API，Docker 只发布 `8787`）与控制端 **IA v2**（一级固定「空间 / 模板 / 造屏 / 设置」四个入口，21 条路由分层）；全量 E2E 在 PR 门禁内。平台化技术方案见 [docs/ARCHITECTURE-V2.md](docs/ARCHITECTURE-V2.md)，控制端 IA 见 [docs/design/control-ia-v2.md](docs/design/control-ia-v2.md)，里程碑与验收标准见 [docs/ROADMAP.md](docs/ROADMAP.md)，部署步骤见 [docs/guides/server-deploy.md](docs/guides/server-deploy.md)，本版发布说明见 [docs/releases/v2.2.1.md](docs/releases/v2.2.1.md)。

---

## 文档导航

| 文档 | 内容 |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | 产品定位、场景、能力目录与体验原则 |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 里程碑 M1–M4、验收标准与性能预算 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 技术选型、目录结构、传输抽象、控制端 IA v2 与部署 |
| [docs/guides/server-deploy.md](docs/guides/server-deploy.md) | 国内服务器部署：`/opt/third-screen`、8787、备份、回滚、隔离与排障 |
| [docs/ARCHITECTURE-V2.md](docs/ARCHITECTURE-V2.md) | 平台化 V2 技术审计、组件注册表、布局引擎、DSL、打包与性能方案（Proposed） |
| [docs/DESIGN.md](docs/DESIGN.md) | 视觉系统、四槽布局、组件与无障碍规范、控制端 IA v2 摘要 |
| [docs/design/control-ia-v2.md](docs/design/control-ia-v2.md) | 控制端信息架构 v2：路由、页面清单、视觉令牌与删除清单 |
| [docs/design/control-ia-v2-handoff.md](docs/design/control-ia-v2-handoff.md) | 控制端 IA v2 开发交接单（路由表 + 迁移映射 + 验收） |
| [docs/TESTING.md](docs/TESTING.md) | 测试分层、设备矩阵、40 条 AI mock DSL v2 prompt 回归集 |
| [docs/DECISIONS.md](docs/DECISIONS.md) | 关键决策与理由 |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 版本变更记录 |
| [docs/releases/v2.2.1.md](docs/releases/v2.2.1.md) | v2.2.1 发布说明（控制端 IA v2 走查修复：P0 + 9 个 P1） |
| [docs/releases/v2.2.0.md](docs/releases/v2.2.0.md) | v2.2.0 发布说明（国内后端 + 控制端 IA v2 + E2E 进 CI） |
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

当前可运行版本为 v2.2.1：14 个组件（时钟、相册、信息板、待办、日历、记事本、日程、天气、计时、聊天墙、画板、语音便签、照片墙、每日一句）、受约束布局引擎、一句话造屏 DSL v2、10 个场景模板、可视化编辑器、跨端同步（单机 / 局域网 / 云端）、App 加入空间与照片上屏、夜间守护、自定义服务器地址、PWA、Android 显示端壳与鸿蒙 Web 壳。AI 需要 Node 服务与云端空间，不启动服务时仍可完整体验单机双标签页模式。发布说明与安装步骤见 [docs/releases/v2.2.1.md](docs/releases/v2.2.1.md)，交付与回滚见 [docs/RELEASE.md](docs/RELEASE.md)。

### AI 配置

```bash
# 本地：复制模板并填 Key（.env 已被 .gitignore 忽略）
cp .env.example .env

# 启动 Node 服务前导出环境变量（示例）
set -a && . ./.env && set +a
pnpm dev:server
```

`AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` 只通过环境变量注入，绝不写进仓库或前端。未配置时 AI 接口返回 `ai_unconfigured`，其余功能不受影响。

### 控制端（IA v2）

控制端已按 [IA v2](docs/design/control-ia-v2.md) 重写完，一级导航固定四个入口，其余能力下沉到有标题、有返回、单一主操作的二级/三级页：

| 一级入口 | 路径 | 说明 |
|---|---|---|
| 空间 | `/` 或 `/s/:spaceId` | 空间列表、空间详情、屏幕画布与组件配置 |
| 模板 | `/s/:spaceId/templates` | 10 个场景模板，按用途分四组 |
| 造屏 | `/s/:spaceId/ai` | 一句话造屏，含 4 个模板快捷画廊 |
| 设置 | `/settings` | 控制端设置；服务器地址收敛到 `/settings/server` 唯一入口 |

共 21 条路由（19 个控制端页面 + 404 + 屏端 `/display`），移动端底部导航 4 项、桌面端 240px 侧栏。v1「今天」面板与「投票」面板已按 D093 删除，不保留迁移入口；完整路由分层见 [ARCHITECTURE.md 第 14 节](docs/ARCHITECTURE.md#14-控制端-ia-v2)。

### 部署（国内服务器，单机 Docker）

当前线上是**国内服务器单机部署**，不使用 Cloudflare：

- 代码目录 `/opt/third-screen`，Compose 文件为 `docker-compose.phase1.yml`（只启动 `app` 一个服务，**只发布宿主机 `8787`**）。
- Caddy 尚未启用：当前直接访问 `http://<服务器 IP>:8787`，没有 HTTPS、没有域名依赖。
- SQLite 落在容器 `/data`（`third-screen-data` 卷），同源托管前端、API 与 WebSocket。
- AI 通过 `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` 注入；Web 同源不需要 `CORS_ORIGINS`，APK/鸿蒙直连时加 `https://localhost,capacitor://localhost`；没有反向代理时 `TRUST_PROXY=0`（启用反代后再改 `1`）。
- 阿里云安全组需放行 `8787/tcp`；不需要放行 80/443。
- 与同机已有的 `fitness-class`、`moment` 服务隔离：独立 Compose 项目名、容器名与数据卷，不动它们的端口与数据，禁止在 `/opt` 根目录执行全局 `docker compose down -v`。

```bash
cd /opt/third-screen
git pull
docker compose -f docker-compose.phase1.yml up -d --build
curl -s http://127.0.0.1:8787/health
```

完整步骤（环境变量、安全组、隔离、备份、回滚、排障）见 [docs/guides/server-deploy.md](docs/guides/server-deploy.md)。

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
- 云端同步 / P2P 需要能访问你的服务器：装好后在「高级：服务器地址」填 `https://你的域名`，或构建时注入 `VITE_API_BASE=https://你的域名 pnpm build:android`；都不配时 App 以单机模式运行（本地快照 + 本地数据），渲染不受影响。**当前线上只有 `http://<IP>:8787`、Caddy 未启用，而 App 的地址校验只接受 HTTPS（回环除外），所以 APK 暂时不能直连线上 8787**；服务端需在 `CORS_ORIGINS` 中放行 `https://localhost`（见部署指南第 3.1 / 8 节）。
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
├── docs/               # 产品、架构、设计（含 control-ia-v2）、测试、决策、部署指南
├── src/                # 前端源码；控制端页面在 src/pages/control
├── server/             # Node 单机服务端：HTTP + WebSocket + SQLite + 静态托管
├── tests/              # 单测（tests/unit）、服务端集成测试（tests/server）、E2E
├── android/            # Capacitor Android 显示端壳
├── harmony/            # 鸿蒙 ArkTS Web 壳（未编译验证）
├── legacy/cloudflare/  # 旧 Cloudflare Worker 与 wrangler 配置（仅参考，不参与构建）
├── docker-compose.yml  # 标准形态：app + Caddy；线上实际使用服务器上的 docker-compose.phase1.yml（只发布 8787）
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
