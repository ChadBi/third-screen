# 第三块屏 · 技术架构

> 状态：v1.1 实现稿 · 2026-12-07（2026-12-15 加注）
> 本文描述 v1.1 已实现的架构。v2 目标架构（组件注册表、布局引擎、`ScreenSpec v2` / DSL、本地数据层、App 打包）按 `docs/ROADMAP.md` 在 M1–M3 落地，落地时同步本文。
> 与 `docs/PRODUCT.md` 配套；实现偏离本文档时，先更新文档或补一条 `docs/DECISIONS.md`。
> **V2 平台化技术审计与详细方案（Proposed）见 [ARCHITECTURE-V2.md](ARCHITECTURE-V2.md)。** 未确认前仍以现状代码为准。

---

## 1. 技术选型

| 层 | 选型 | 理由 |
|---|---|---|
| 前端框架 | React 19 + TypeScript | 组件化渲染 Schema；生态成熟 |
| 构建 | Vite | 快；产物适合静态托管 |
| 样式 | Tailwind CSS + CSS 变量令牌 | 令牌制样式，禁止任意 CSS |
| 状态 | Zustand | 轻量，适合房间状态与本地 UI 状态分离 |
| 校验 | zod | 同一套 Schema 前后端复用 |
| 后端 | Cloudflare Workers + Durable Objects（SQLite） | 一 Space = 一 DO，天然匹配领域模型；免费版可用 |
| 实时 | WebSocket（DO WebSocket Hibernation） | 低延迟、断线可恢复、空闲不计费 |
| AI | Worker 内代理调用大模型 | 不暴露密钥；可统一限流与缓存 |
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
│   ├── widgets/             # 8 个组件的实现
│   ├── transport/           # 传输抽象与三种实现
│   │   ├── types.ts
│   │   ├── local.ts
│   │   ├── p2p.ts
│   │   └── cloud.ts
│   ├── ai/                  # 意图解析、prompt 组织、修复与回退
│   ├── data/                # seed 与本地快照
│   ├── stores/              # Zustand
│   ├── pages/               # 控制端 / 显示端
│   └── styles/              # 令牌与全局样式
├── worker/
│   ├── index.ts             # API 路由、静态资源
│   ├── room.ts              # Durable Object：房间状态与广播
│   └── ai.ts                # 模型代理、限流、缓存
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
┌──────────────┐         WebSocket          ┌──────────────────────┐
│  控制端/手机   │ ◄────────────────────────► │ Cloudflare Worker     │
│  (PWA)        │                            │  └─ Durable Object    │
└──────────────┘                            │      Space 房间状态    │
        ▲                                    └──────────────────────┘
        │ WebRTC DataChannel（同 WiFi，配对后）          ▲
        ▼                                              │
┌──────────────┐          HTTPS / 静态资源              │
│  显示端/旧机   │ ◄───────────────────────────────────┘
│  (PWA)        │
└──────────────┘
```

- 单机模式：两端都是同一浏览器的两个标签页，走 `BroadcastChannel`。
- 局域网模式：配对时经云端交换一次信令，之后数据走 DataChannel；断网仍可同步。
- 云端模式：所有端连同一个 DO，DO 负责广播与持久化。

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
- 前端错误只写本地环形日志（最近 20 条），不上传；Worker 异常打结构化 `console.error`。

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
| POST | `/api/ai/compile` | 校验令牌与配额后编译一句话，返回 ScreenSpec |

令牌放在 `Authorization: Bearer` 或 `token` 查询参数；WebSocket 只能用查询参数。错误令牌统一返回 401，不区分房间是否存在。

### 8.2 Durable Object

- `Room`：一 Space 一 DO。SQLite 表：
  - `meta(token)`：空间级令牌；
  - `state(data)`：单行 JSON 快照 `{ space, spec, mode, events }`；
  - `seen(id, created_at)`：事件去重，保留 7 天；
  - `ai_usage(id, used_at)`：AI 调用计数，支撑 20 次/分钟、500 次/天；
  - `ai_cache(key, payload, expires_at)`：同空间同 prompt 的 10 分钟结果缓存。
- 收到事件：解析帧 → zod 校验 → 拒绝 `private` → `seen` 去重 → 归并快照 → 落库 → 广播给所有连接（含发送端）。
- 连接建立：先下发 `{ kind: 'snapshot', state }`，之后只推增量事件。
- WebSocket Hibernation：`ctx.acceptWebSocket` + `webSocketMessage`；空闲休眠，有消息唤醒。
- `Registry`：全局单实例，SQLite 表 `codes(code, space_id, token, expires_at)`。换码时删除该空间旧码；过期码在读写时清理。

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

- 路由：`POST /api/ai/compile`；Worker 编排模型调用，`Room` DO 只做毫秒级配额与缓存。
- 鉴权：空间令牌；`/ai/prepare` 在 SQLite 事务内检查 20 次/分钟、500 次/天，超限 429 且不调用模型。
- 服务端持有模型密钥：`AI_API_KEY` 只进 secret / `.dev.vars`，`AI_BASE_URL` / `AI_MODEL` 走普通 vars。
- 意图分流：`build` / `action` / `modify`；动作类直接返回提示，不调用模型。
- 输出边界：AI 白名单为 8 个组件（`clock` / `countdown` / `presence` / `note` / `list` / `image` / `metric` / `vote`），逐组件校验 props；zod + 对比度 4.5:1；失败修复一次，仍失败返回 422 并保留上一版。
- 缓存键：`spaceId + 白名单版本 + prompt 哈希`；modify 额外带当前 spec 哈希；TTL 10 分钟，命中不计模型调用。
- Mode：以 `mode` 事件落库并广播，保留最近 10 版；旧快照缺少 `mode` 时补 preset 版本。
- 超时：服务端 45 秒（供应商实测），客户端 5 秒后显示“模型仍在生成”过渡态（D026）。

### 8.5 免费额度

- Workers Free：10 万请求/天。
- DO Free：仅 SQLite 后端可用。
- 不依赖任何"会因不活跃而暂停"的免费服务。

---

## 9. 部署

| 部分 | 平台 | 说明 |
|---|---|---|
| 前端 | Cloudflare Pages | 静态资源 + 自定义域名可选 |
| API / WS | Cloudflare Workers + DO | 同一 Worker 提供 API 与 WebSocket |
| 环境变量 | Wrangler secrets | 模型密钥、签名密钥 |

要求：公网 HTTPS 可访问；`/health` 返回版本与时间；部署后手动检查 `/health` 与双端连线。

```bash
pnpm exec wrangler login
pnpm deploy:api
VITE_API_BASE=https://third-screen.<subdomain>.workers.dev pnpm deploy:web
pnpm smoke
```

`public/_redirects` 已配置 SPA 回退，保证 `/display` 这类路径在 Pages 上直接打开。前端通过 `VITE_API_BASE` 指向 Worker；API 已开启 CORS。

`deploy:web` 固定 `--branch main`，确保从功能分支执行时仍更新生产站点而不是生成预览别名。`pnpm smoke` 默认检查生产 Worker 与 Pages，也可用 `SMOKE_WORKER` / `SMOKE_WEB` 指向其它环境。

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
