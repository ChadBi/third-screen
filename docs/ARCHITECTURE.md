# 第三块屏 · 技术架构

> 状态：v1.1 实现稿 · 2026-12-07（2026-12-15 加注；同日补 v2.2 后端与控制端 IA v2）
> 本文描述当前实现的架构。v2 目标架构（组件注册表、布局引擎、`ScreenSpec v2` / DSL、本地数据层、App 打包）按 `docs/ROADMAP.md` 在 M1–M3 落地，落地时同步本文。
> 与 `docs/PRODUCT.md` 配套；实现偏离本文档时，先更新文档或补一条 `docs/DECISIONS.md`。
> **V2 平台化技术审计与详细方案（Proposed）见 [ARCHITECTURE-V2.md](ARCHITECTURE-V2.md)。** 未确认前仍以现状代码为准。
> **控制端信息架构 v2 见 [design/control-ia-v2.md](design/control-ia-v2.md)，开发交接单见 [design/control-ia-v2-handoff.md](design/control-ia-v2-handoff.md)。**

---

## 1. 技术选型

| 层 | 选型 | 理由 |
|---|---|---|
| 前端框架 | React 19 + TypeScript | 组件化渲染 Schema；生态成熟 |
| 构建 | Vite | 快；产物适合静态托管 |
| 样式 | Tailwind CSS + CSS 变量令牌 | 令牌制样式，禁止任意 CSS |
| 状态 | Zustand | 轻量，适合房间状态与本地 UI 状态分离 |
| 校验 | zod | 同一套 Schema 前后端复用 |
| 后端（v2.2 起） | Node 22 + `ws` + `node:sqlite`（WAL），单进程可跑多空间 | 同源托管前端、API 与 WebSocket；国内网络可控；SQLite 足够 20 个空间 |
| 实时 | WebSocket（`ws`，房间内存广播 + 快照落库） | 低延迟、断线重连按快照补齐、事件按 id 去重 |
| AI | 服务端代理调用大模型 | 不暴露密钥；按空间限流与缓存 |
| 旧后端（仅参考） | Cloudflare Workers + Durable Objects | 已移到 `legacy/cloudflare/`，不参与构建（D095） |
| 测试 | Vitest + Testing Library + Playwright | 单测 + 双标签页 E2E |
| 包管理 | pnpm（Node 20+） | 快、锁文件稳定 |

> 备选：Supabase Realtime。已排除，原因是免费项目 7 天不活跃会暂停，公网体验链接存在白屏风险。

---

## 2. 目录结构（规划）

```
.
├── docs/
├── src/
│   ├── app/                 # 入口、路由、全局 Provider
│   ├── core/                # 领域模型与纯逻辑
│   │   ├── model.ts         # Space / Member / Mode / Widget / Event / Rule
│   │   ├── schema.ts        # zod Schema 与校验
│   │   ├── scoring.ts       # 冲突评分与轮播调度
│   │   ├── templates.ts     # 3 个首发模板
│   │   ├── today.ts         # 首次打开的"今天"生成器
│   │   ├── votes.ts         # 投票聚合
│   │   └── merge.ts         # LWW + Lamport 状态合并
│   ├── renderer/            # Schema -> UI
│   │   ├── SlotLayout.tsx   # header / main / ticker / footer
│   │   └── WidgetHost.tsx   # 白名单组件分发
│   ├── widgets/             # 14 个主力组件 + 8 个 v1 遗留组件
│   ├── transport/           # 传输抽象与三种实现
│   │   ├── types.ts
│   │   ├── local.ts
│   │   ├── p2p.ts
│   │   └── cloud.ts
│   ├── ai/                  # 意图解析、prompt 组织、修复与回退
│   ├── data/                # seed 与本地快照
│   ├── stores/              # Zustand
│   ├── pages/               # 显示端 + 控制端（control/，IA v2）
│   └── styles/              # 令牌与全局样式
├── server/
│   ├── index.ts             # 入口与优雅退出
│   ├── app.ts               # HTTP 路由、静态托管、WebSocket 升级
│   ├── room-hub.ts          # 房间连接、事件与广播
│   ├── store.ts             # SQLite（WAL）：快照、令牌哈希、配对码、AI 配额
│   ├── ai.ts / weather.ts   # 模型与天气代理
│   └── Dockerfile / Caddyfile
├── legacy/cloudflare/       # 旧 Worker + wrangler 配置（仅参考，不参与构建）
├── tests/
│   ├── unit/
│   ├── e2e/
│   └── prompts/             # 20 条回归 prompt
├── TODO.md
├── AGENTS.md
└── README.md
```

---

## 3. 运行时拓扑

```
┌──────────────┐   WebSocket / HTTPS（同源）  ┌────────────────────────┐
│  控制端/手机   │ ◄──────────────────────────► │ Node 服务（app 容器）    │
│  (PWA)        │                              │  ├─ 静态托管 dist       │
└──────────────┘                              │  ├─ /api + /health      │
        ▲                                      │  └─ RoomHub + SQLite    │
        │ WebRTC DataChannel（同 WiFi，配对后）  └────────────────────────┘
        ▼                                                  ▲
┌──────────────┐          HTTPS / 静态资源                  │ Caddy 反代
│  显示端/旧机   │ ◄───────────────────────────────────────┘
│  (PWA)        │
└──────────────┘
```

- 单机模式：两端都是同一浏览器的两个标签页，走 `BroadcastChannel`。
- 局域网模式：配对时经云端交换一次信令，之后数据走 DataChannel；断网仍可同步。
- 云端模式：所有端连同一个 `RoomHub` 进程，事件先落 SQLite 再广播。

---

## 4. 领域模型

```ts
// 与 docs/PRODUCT.md 第 6 节一一对应
type SpaceType = 'dorm' | 'home' | 'desk' | 'shop' | 'class';

interface Space {
  id: string;
  name: string;
  type: SpaceType;
  members: Member[];
  screens: Screen[];
  rules: RuleSet;
  theme: ThemeTokens;
  createdAt: number;
}

interface Member {
  id: string;
  name: string;
  avatar?: string;
  role: 'owner' | 'member' | 'guest';
  presence: 'here' | 'away' | 'sleeping';
  eta?: number;              // 预计回来时间（时间戳）
  sharePresence: boolean;
  fairnessCredit: number;    // 用于轮播公平性
}

interface Mode {
  id: string;
  title: string;
  prompt?: string;
  spec: ScreenSpec;          // 受约束的 Schema
  source: 'preset' | 'ai' | 'manual';
  lifecycle: 'permanent' | 'scheduled' | 'ttl';
  version: number;
  history: ScreenSpec[];     // 最多保留 10 版
}
```

---

## 5. 传输抽象

```ts
export interface Transport {
  connect(spaceId: string): Promise<void>;
  subscribe(handler: (event: SpaceEvent) => void): () => void;
  send(event: SpaceEvent): void;
  status(): 'connecting' | 'online' | 'degraded' | 'offline';
  close(): void;
}
```

| 实现 | 依据 | 要点 |
|---|---|---|
| `LocalTransport` | 同一浏览器多标签页 | `BroadcastChannel` + `localStorage` 快照 |
| `P2PTransport` | 同 WiFi 已配对 | WebRTC DataChannel；信令借云端一次 |
| `CloudTransport` | 有网 | DO WebSocket；断线指数退避重连 |
| `Room` DO | 一 Space 一实例 | SQLite 持久化；WebSocket Hibernation |
| `Registry` DO | 全局单实例 | 6 位配对码索引，10 分钟过期 |

**协商顺序**：无云端会话时 `LocalTransport`（同浏览器多标签页）；有云端会话时由 `NegotiatedTransport` 在 Cloud 与 P2P 之间协商——P2P 就绪后发送端切到 P2P（数据不上云），Cloud WebSocket 全程保持做信令与 peer 通知控制面；WebRTC 不可用 / 8s 协商超时 / P2P 全断自动回退 Cloud。心跳 5 秒，连续失败降级；屏端任何情况下保留最后一帧。

> v1.1 起完整 P2P 落地（D031 解除，见 D036）：mesh ≤4 端，信令复用 Room WebSocket 透传，不配 TURN；第 5 端起只走 Cloud。

---

## 6. 状态合并

- 每个字段带 `updatedAt` + `lamport`，按字段做 LWW。
- 事件日志仅追加，不原地修改；快照由事件归并得出。
- 事件类型：`message` / `presence` / `member`（移除）/ `rules`（改规则）/ `mode`（换屏）/ `vote`（投票）。
- 快层展示由 `core/scheduler.ts` 从事件实时推导：评分排序、可见性过滤、ticker 轮播、静默状态；Schema 只保存慢层。
- 时钟以服务端为准，客户端只负责展示；避免旧设备时间不准导致状态错乱。静默时段按设备本地时间判断。
- 冲突不丢数据：被覆盖的留言进入空间"历史"，可回看。

---

## 7. 渲染管线

```
ScreenSpec (JSON)
   │ zod 校验（白名单 / 槽位 / 预算 / 字号 / 对比度）
   ▼
SlotLayout（header / main / ticker / footer）
   │ 按 type 分发
   ▼
WidgetHost → 8 个组件之一
   │ 数据源订阅
   ▼
DOM + CSS 令牌
```

- 渲染层不直接发请求：所有数据来自 store，数据源由 `DataSourceRegistry` 统一管理。
- 未知组件类型 → 渲染占位卡片并上报错误，不整体崩溃。
- 每个槽位由 `ErrorBoundary` 单独包住，单槽失败不影响其他槽；整屏再包一层全局边界。
- 前端错误只写本地环形日志（最近 20 条），不上传；服务端异常打结构化 JSON 日志，`token` / `Authorization` 等字段脱敏。

---

## 8. 后端设计（v0.2）

### 8.1 路由

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 返回 `version` 与 ISO 时间 |
| POST | `/api/spaces` | 创建空间，返回 `spaceId`、`token`、6 位配对码 |
| POST | `/api/spaces/join` | 用配对码换取 `spaceId` + `token` |
| POST | `/api/rooms/:id/code` | 校验令牌后换发新的配对码 |
| GET | `/api/rooms/:id/snapshot` | 校验令牌后返回房间快照 |
| GET | `/api/rooms/:id/ws` | 校验令牌后升级 WebSocket |
| POST | `/api/ai/compile` | 校验令牌与配额后编译一句话，返回 ScreenDoc |

令牌放在 `Authorization: Bearer` 或 `token` 查询参数；WebSocket 只能用查询参数。错误令牌统一返回 401，不区分房间是否存在。

### 8.2 服务端房间与存储（v2.2）

- `RoomHub`（`server/room-hub.ts`）：一个进程内按 `spaceId` 维护在线连接集合；事件先落库再广播。
- SQLite 表（`server/store.ts`）：
  - `rooms(space_id, name, snapshot, created_at, updated_at)`：单行 JSON 快照 `{ space, spec, mode, events, sync }`；
  - `tokens(space_id, token_hash, created_at)`：**只存 SHA-256**，一次加入签发一个令牌；
  - `codes(code, space_id, expires_at)`：6 位配对码，10 分钟过期，换码作废旧码；
  - `seen(space_id, event_id, created_at)`：事件去重，保留 7 天；
  - `ai_usage(space_id, used_at)` / `ai_cache(space_id, key, payload, expires_at)`：按空间的配额与 10 分钟结果缓存。
- 收到事件：解析帧 → zod 校验 → 拒绝 `private` → `seen` 去重 → 归并快照 → 落库 → 广播给所有连接（含发送端）。
- 连接建立：依次下发 `hello`、`peers`、`snapshot`，之后只推增量；断线重连靠快照补齐。
- 保活：服务端每 30 秒 `ping` 一次；客户端每 5 秒应用层 `ping`，连续丢失先降级再重连。
- 历史实现（Cloudflare `Room` / `Registry` DO）已移到 `legacy/cloudflare/`，语义与上表一致，仅作对照。

### 8.3 客户端协议

```ts
type ClientFrame =
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'ops'; ops: SyncOp[] }          // M1+：todo / calendar / drawing / doc 字段级同步（D046 / D055 / D066）
type ServerFrame =
  | { kind: 'snapshot'; state: RoomSnapshot }
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'ops'; ops: SyncOp[]; from?: string }
  | { kind: 'error'; message: string }
```

`CloudTransport` 在断线时把事件放进最多 50 条的有界队列，重连成功后按序补发；客户端与服务端都用事件 `id` 去重。`SyncOp` 只带变化字段与 `{ l, t, a }` 戳，服务端逐字段校验后合并进 `RoomSnapshot.sync` 并广播；删除用 `deleted` 墓碑字段表达，字段级 LWW 与 op id 去重保证先删后改不复活、重放不重复。

屏幕文档（`ScreenDoc`）复用同一通道：`doc` 域只有 `json` 一个字段（≤ 24 KB，整份 LWW），编辑器点「应用」后按空间 id 推送，控制端与屏端各自投影到 IndexedDB `docs` 再校验渲染；内容未变不重发，收到的远端文档不再回推（D066）。房间快照到达时与本地事件按 id 幂等合并（并集 + 时间倒序），避免重连快照回退 P2P 直达的消息。

### 8.4 AI 代理

- 路由：`POST /api/ai/compile`；服务端编排模型调用，SQLite 只做毫秒级配额与缓存。
- 鉴权：空间令牌；`/ai/prepare` 在 SQLite 事务内检查 20 次/分钟、500 次/天，超限 429 且不调用模型。
- 服务端持有模型密钥：`AI_API_KEY` 只进服务器 `.env` / 环境变量，`AI_BASE_URL` / `AI_MODEL` 同样只从环境变量读取，绝不入库。
- 意图分流：`build` / `action` / `modify`；动作类直接返回提示，不调用模型。
- 输出边界：AI 白名单为注册表里的 14 个主力组件（`clock` / `album` / `board` / `todo` / `calendar` / `notebook` / `agenda` / `weather` / `timer` / `daily-quote` / `chat-wall` / `drawing` / `voice-note` / `photo-wall`），逐组件校验 props；zod + 对比度 4.5:1；失败修复一次，仍失败返回 422 并保留上一版。
- 缓存键：`spaceId + 白名单版本 + prompt 哈希`；modify 额外带当前 spec 哈希；TTL 10 分钟，命中不计模型调用。
- Mode：以 `mode` 事件落库并广播，保留最近 10 版；旧快照缺少 `mode` 时补 preset 版本。
- 超时：服务端 45 秒（供应商实测），客户端 5 秒后显示“模型仍在生成”过渡态（D026）。

### 8.5 免费额度

- 单机 SQLite（WAL）：写入同步串行，20 个空间无需额外数据库。
- 不依赖任何"会因不活跃而暂停"的免费服务，也不依赖 Cloudflare 网络。
- Workers Free 的 10 万请求/天只属于已废弃的 Cloudflare 形态，不再作为容量依据。

---

## 9. 部署（v2.2 单机全栈）

| 部分 | 平台 | 说明 |
|---|---|---|
| 前端 | Node 服务同源托管 `dist` | 静态资源 + SPA 回退；`/assets/*` 长缓存，`index.html` no-cache |
| API / WS | 同一 Node 进程 | `/api/*` 与 `/api/rooms/:id/ws` 同域，浏览器无需跨域 |
| 数据库 | SQLite（`node:sqlite`，WAL） | 落在 `third-screen-data` 持久卷 |
| 当前入口 | 宿主机 `8787` | 线上 `/opt/third-screen` + `docker-compose.phase1.yml`；**只发布 8787，Caddy 未启用**，当前为 HTTP |
| 后续 HTTPS | Caddy 容器（仓库 `docker-compose.yml`） | 启用后自动申请 / 续期证书，HTTP→HTTPS 跳转；启用前需域名与备案 |
| 密钥 | 服务器 `.env` / 环境变量 | `AI_API_KEY` 绝不入库、不下发前端 |

当前线上要求：`curl http://127.0.0.1:8787/health` 返回版本与时间；`docker compose -f docker-compose.phase1.yml ps` 中 `app` 为 `healthy`；阿里云安全组放行 `8787/tcp`。

```bash
cd /opt/third-screen
cp .env.example .env      # phase1 不需要 DOMAIN；AI_* 可选
docker compose -f docker-compose.phase1.yml up -d --build
curl -fsS http://127.0.0.1:8787/health
```

前端默认与页面同源，不需要 `VITE_API_BASE`；把 `dist` 单独托管到其它地方时才需要注入该变量或在应用内填「服务器地址」。完整步骤（安全组、隔离、备份、回滚、后续 HTTPS）见 [docs/guides/server-deploy.md](./guides/server-deploy.md)。

> Cloudflare 版（Worker + DO + Pages）的部署流程已废弃，代码与配置保留在 `legacy/cloudflare/`，仅作历史参考。

---

## 10. 兼容与降级

> 下表为 v1.1 的兼容承诺。v2 起按 D038 不做 iOS，Android 8+ 与鸿蒙优先，详见 `docs/PRODUCT.md` 与 `docs/ROADMAP.md` M3。

| 设备 | 承诺 |
|---|---|
| Android 8–9 | Chrome 138 及以下仍完整支持 Service Worker / BroadcastChannel / Wake Lock |
| Android 10+ | 最新 Chrome |
| iOS 16.4+ | 可作为控制端；显示端不承诺 |
| 桌面 | Chrome / Edge / Safari 最新版 |

PWA：`public/manifest.webmanifest` 提供安装信息（`display=standalone`），屏端可装到主屏独立运行；页面通过 `viewport-fit=cover` 与 `safe-area-inset-*` 适配刘海屏。

降级策略：

1. 能力探测：`navigator.wakeLock`、`ResizeObserver`、`Battery API`、网络类型，结果进入 `deviceStore`。
2. 无 Wake Lock → 提示用 Fully Kiosk Browser（全屏 + 常亮 + 开机自启）。
3. 低配模式：内存 ≤ 2GB、CPU ≤ 4 核、慢网（2g/3g）、省流量、低电量（≤ 20% 且未充电）任一命中即开启；关闭动效、停 ticker 轮播、时钟降频到 60 秒。屏端可手动覆盖为强制 / 关闭。
4. 离线：Service Worker（`public/sw.js`，仅生产注册）缓存应用壳；最后一帧由 localStorage 快照保留。
5. 低电量：降低亮度、关闭过渡、暂停非必要轮询。
6. 心跳：WebSocket 每 5 秒发应用层 `ping`，连续 3 次无 `pong` 标记 `degraded`，连续 6 次主动断开重连。

---

## 11. 性能预算

> v2 起预算、测量方法与分里程碑门禁以 `docs/ROADMAP.md` 第 3 节为唯一来源；下表为 v1.1 的历史预算，仅作参考。

| 指标 | 目标 |
|---|---|
| 首屏应用壳（gzip） | ≤ 200 KB |
| 旧机首次可交互 | ≤ 5 s（4G） |
| 帧率 | ≥ 30 fps（低配模式 ≥ 20 fps） |
| 同步延迟 P95 | ≤ 500 ms（同区域） |
| 内存占用 | ≤ 200 MB |
| 单次 AI 生成 | 服务端 ≤ 45 s；5 s 后显示过渡态 |

---

## 12. 安全与隐私

- 不采集摄像头、麦克风常驻监听、人脸与声纹。
- 展示数据最小化：只同步渲染所需的字段。
- 空间令牌可随时重置；成员可退出并清除自己的状态。
- 可见性 `private` 的内容永不下发到显示端。
- 数据可带走：控制端导出 JSON 只含空间、屏、Mode 与公共事件，不含 private 留言。
- AI 请求脱敏：不上传成员真实姓名以外的身份信息，不传设备标识。

---

## 13. 待定

1. ~~P2P 信令是否完全依赖云端；是否需要离线二维码签名方案。~~ 已决策（D036）：信令复用云端 Room WebSocket 透传，不做离线二维码；断网后已配对端继续同步，新端配对需联网。
2. 多块屏是否共享同一 `Mode`，还是每屏独立。
3. 自定义数据源的安全模型（域名白名单 / 只读代理）。
4. 是否需要本地小模型作为离线造屏兜底。

---

## 14. 控制端 IA v2

> 2026-12-15 起，控制端不再是 `/` 一个路由上的 10 个平铺区块，而是按 IA v2 重写的四层信息架构（D090–D094，PR #37）。完整方案与线框见 [design/control-ia-v2.md](design/control-ia-v2.md)，开发交接见 [design/control-ia-v2-handoff.md](design/control-ia-v2-handoff.md)。

### 14.1 结构原则

1. **一个页面只做一件事**：每页一个主操作，其余是次操作或「更多」。
2. **层级最多 4 级**：一级导航 → 空间详情 → 屏幕画布 → 组件/数据；超过 4 级说明对象建模有问题。
3. **先内容后配置**：进入空间先看到「这块屏现在是什么样」，配置在内容之后。
4. **设置按对象归属**：控制端设置 / 空间设置 / 屏端设置物理分开，不共享入口。
5. **高频入口 ≤ 4 个**：底部导航固定「空间 / 模板 / 造屏 / 设置」，不再增长；新能力进二级页。
6. **移动优先、桌面增强**：移动单列 + 底部导航；桌面 240px 侧栏 + 960px 内容限宽，仅「列表 + 详情」用双栏。

### 14.2 21 条路由分层

| 层级 | 路由 | 页面 |
|---|---|---|
| L1（底部/侧栏入口） | `/` | 空间列表 |
| L1（底部/侧栏入口） | `/s/:spaceId/templates` | 模板库（层级上属 L3，因一级 tab 常驻而列此） |
| L1（底部/侧栏入口） | `/s/:spaceId/ai` | 一句话造屏（同上） |
| L1（底部/侧栏入口） | `/settings` | 控制端设置 |
| L1.5（流程） | `/new` | 新建空间（3 步） |
| L1.5（流程） | `/join` | 加入空间（6 位配对码） |
| L2 | `/settings/server` | 服务器地址（唯一入口） |
| L2 | `/settings/about` | 关于与诊断 |
| L2 | `/s/:spaceId` | 空间详情 |
| L2 | `/s/:spaceId/settings` | 空间设置（导航页） |
| L3 | `/s/:spaceId/screen` | 屏幕画布（应用/AI 预览） |
| L3 | `/s/:spaceId/messages` | 留言 |
| L3 | `/s/:spaceId/photos` | 照片（P2P 上屏） |
| L3 | `/s/:spaceId/members` | 成员与我状态 |
| L3 | `/s/:spaceId/settings/connection` | 连接与配对（配对码/二维码） |
| L3 | `/s/:spaceId/settings/rules` | 空间规则 |
| L4 | `/s/:spaceId/screen/add` | 组件库 |
| L4 | `/s/:spaceId/screen/:blockId` | 组件配置 |
| L4 | `/s/:spaceId/screen/:blockId/data` | 数据编辑（模态化层级） |
| 独立 | `/display` | 屏端（`isDisplayRoute()` 按 `endsWith('/display')` 判定） |
| 404 | `not-found` | 任意未匹配路径，给可返回的错误页 |

合计 21 条 = 19 个控制端页面 + 404 + 屏端 `/display`。`/s/:spaceId/screens` 与 `/s/:spaceId/screens/:screenId` 为 D092 预留的多屏路由，本版不暴露入口，访问时回落到唯一那块屏，不计入 21 条。

实现约束：

- 不引入路由依赖：`src/app/routes.ts` 用纯函数 `parseRoute` / `routePath` / `backTarget` / `primaryTab` / `tabPath` 定义路由；`src/app/router.tsx` 只用 `history.pushState` + `popstate`。
- `src/app/ControlApp.tsx` 提供壳：桌面侧栏、移动底部导航、统一返回、草稿离开拦截；页面在 `src/pages/control/` 下按 `spaces` / `space` / `screen` / `content` / `settings` 拆分。
- 深链进二级页时返回指向父级；父级不存在回 `/`。
- 画布与组件配置有未应用草稿时，返回/切 tab 先弹一次「放弃修改 / 继续编辑」。
- 一级 tab 各自保留栈：移动端底部 4 项，二级页隐藏；桌面端侧栏常驻。

### 14.3 已删除的 v1 面板

| 旧实现 | 处理 | 原因 |
|---|---|---|
| v1「今天」面板（3 固定模板 + 换配色/换组件/换一句话） | **删除**（D093） | 与模板库、编辑器三套改屏入口并存，语义冲突 |
| v1 投票面板 | **删除**（D093） | 依赖 v1 `spec.slots`，v2 组件注册表无对应组件，不保留只读入口 |
| `ControlPage.tsx` 10 区块平铺 + 页脚状态 | 拆成 `/`、`/s/:id`、底部导航与 `/settings` | 无层级、主次颠倒 |
| `CloudPanel` / `AiPanel` / `EditorPanel` 大面板 | 拆成连接与配对、造屏、画布/组件/数据独立路由 | 配置深度嵌套，四层内联展开 |
| 4 处重复的服务器地址入口 | 收敛为 `/settings/server` | 同一配置多处挂载 |
| AI 面板内 10 模板全铺 | 移入 `/templates`，造屏页只留 4 个画廊 | 单块占全页 32% |
| 卡片套卡片、10/11px 字号、文字符号图标 | 统一为 8pt / 12–32 字号 / 线性 SVG 图标 | 层级只靠字重字号，触控目标不达标 |

### 14.4 保留不动

- `/display` 渲染运行时、夜间守护、性能档位、原生壳能力：只重排屏端设置分组，不改行为。
- 组件注册表、布局引擎、DSL 校验、传输抽象：IA v2 不触碰。
- 配对码、令牌、P2P 照片链路：保持现有实现与安全约束。
