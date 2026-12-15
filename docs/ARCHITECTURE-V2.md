# 第三块屏 · 平台化架构 V2（技术审计与方案）

> 状态：方案稿（Proposed）· 2026-12-15
> 范围：只做技术审计与架构设计，**本轮不改业务代码**。落地顺序见第 11 节。
> 基线：v1.1.0 / `05057e7`（与 `origin/develop` `4efc324` 同树）
> 目标定位：旧手机万金油平台，一句话造屏覆盖任意场景；Android 8+ 与鸿蒙优先，不做 iOS；性能面向低端旧手机。
> 关联文档：[PRODUCT.md](PRODUCT.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [DESIGN.md](DESIGN.md) · [TESTING.md](TESTING.md) · [DECISIONS.md](DECISIONS.md)
>
> **后端落地更新（2026-12-15）**：v2.2 已用 Node 22 单机全栈（HTTP + WebSocket + SQLite + Caddy）替代 Cloudflare Workers / DO（D089）。本文中 `worker/`、DO、`wrangler` 等表述属于当时的 v1.1 基线，前端平台化方案与目录规划仍然有效；旧实现见 `legacy/cloudflare/`。

---

## 0. 摘要

现有代码是一套**为「宿舍门牌」打磨得很完整的单场景应用**：四槽布局、8 个组件、3 个模板、评分治理、三种传输、AI 造屏都已经跑通，v1.1.0 的基线是健康的（102 条单测通过，应用壳 127.5 KB gzip）。但它还不是平台：**「四槽 + 8 组件 + 3 主题」被写死在模型、校验、AI prompt、渲染分发和样式五个位置**，每增加一个场景都要改代码。这与「一句话造屏覆盖任意场景」直接冲突。

V2 的核心不是加更多组件，而是把「场景」变成**数据**：

1. **组件注册表**：每个组件由 manifest（元数据 + zod props + 数据声明 + AI 提示）和 renderer（懒加载 React 组件）组成，模型/校验/提示/渲染都从注册表推导，新增组件不再改五处。
2. **受约束布局引擎**：用 `stack / grid / region / block / spacer` 的声明式布局替代自由坐标；支持容器断点与低端降级，但不开放任意 CSS。
3. **一句话造屏 DSL**：AI 只输出 DSL JSON，经过「结构校验 → manifest props 校验 → 布局约束 → 数据绑定 → 主题对比度 → AI 策略」六层校验，再由确定性编译器补齐默认值、裁剪文本、分配 id。失败一次修复，仍失败回退上一版或本地预设。
4. **数据与状态分层**：`Workspace / ScreenDoc / DataSource / Runtime / UI` 五层；拆掉 832 行的 `spaceStore`；用 IndexedDB 替代「每个事件同步写满量 localStorage」；文档操作走 op log + LWW，消息/在场作为独立 feed。
5. **打包路线**：Web PWA 是唯一内核；显示端优先 Capacitor 壳（常亮、全屏、开机自启、锁任务），TWA 只作为轻安装备选；鸿蒙走 ArkTS `Web` 壳，不重写原生；旧机过渡期继续用 Fully Kiosk。
6. **性能预算**：显示端首屏 JS ≤ 110 KB gzip（不高于当前 127.5 KB），低端机稳态 ≥ 30 fps、低配 ≥ 24 fps，显示端 JS 堆 ≤ 80 MB，首屏后无 > 50 ms 长任务。

推荐路线：**先做内核与注册表，再做布局与 DSL，最后才做打包与多场景组件包**；P2P 在 V2.0 冻结为可选能力，不阻塞主线。

---

## 1. 目标、约束与非目标

### 1.1 产品约束

- 一句话造屏，覆盖任意场景：相册、时钟、信息板、待办、日程、日历、记事本、聊天、语音、画板、门牌、菜单、值日表等。
- 控制端手机浏览器，显示端旧手机/旧平板；不做 iOS；Android 8+ 与鸿蒙优先。
- 低端旧手机是性能基准：内存小、WebView 旧、GPU 弱、长期常亮。
- 允许大幅重构，允许丢弃用不上的旧代码；但**不能丢掉 v1 已验证的能力**：多人共治、私有内容不下发、断网保留最后一帧、AI 失败不白屏、低配模式。
- 视觉要简洁干净、低 AI 味、简约但不简单；延续 `DESIGN.md` 的扁平、远读、编辑感。

### 1.2 架构红线（延续并加强）

1. Schema 必须先经 zod 校验才能渲染；校验失败不得进入渲染层。
2. 未知组件只渲染占位，不允许整屏崩溃。
3. 三种 Transport 实现同一个接口，业务层不判断具体实现。
4. 禁止自由坐标、绝对定位布局、任意 CSS。
5. AI 只生成慢层/配置；实时数据由数据源与规则渲染，AI 不编造事实。
6. `private` 内容永不下发到显示端。
7. 只用 Zustand + 局部 state，不引入第二套状态管理。
8. 新运行时依赖先确认体积与必要性，禁止为一个小功能引入大库。

### 1.3 V2 新增原则

- **Manifest-first**：组件的元数据、props 契约、数据需求、AI 提示、性能成本都在 manifest 中声明，其他层只消费。
- **布局是数据，不是代码**：场景差异通过 DSL + 预设表达，不通过新增页面/分支表达。
- **AI 输出必须可编译**：模型只给高层配置，确定性编译器负责补齐、归一化和裁剪。
- **核心纯函数**：`src/core` 不依赖 React、DOM、网络；worker 与前端共享同一套契约。
- **数据声明式**：组件不直接 fetch，不直接读全局 store；通过 `binding` 拿数据。
- **旧机优先**：任何新增能力都要回答「Android 8 WebView 能不能跑、内存涨多少、首屏多几 KB」。

### 1.4 非目标（V2.0 明确不做）

- 自由画布、拖拽任意坐标、用户自定义 CSS/JS。
- 第三方运行时插件市场（只做内置组件注册表 + 官方场景包）。
- 多块屏联动、跨空间投屏。
- iOS 显示端。
- 语音常驻监听、摄像头采集、人脸识别。
- TURN 中继与完全离线信令（P2P 保持 D036 的边界）。

---

## 2. 现状审计

### 2.1 审计方法与基线

本轮做了只读审计 + 基线验证，未改业务代码：

```bash
pnpm install --frozen-lockfile
pnpm lint        # 0 warnings / 0 errors
pnpm typecheck   # 通过
pnpm test        # 14 个文件 / 102 条通过
pnpm build       # 158 modules
```

构建基线（v1.1.0）：

| 产物 | 原始 | gzip |
|---|---:|---:|
| `dist/assets/index-*.js` | 422.40 KB | **127.50 KB** |
| `dist/assets/index-*.css` | 17.20 KB | 4.59 KB |
| `dist/index.html` | 0.91 KB | 0.51 KB |
| 合计 | 440.51 KB | **132.60 KB** |

代码体量（按目录，含空行与注释）：

| 目录 | 行数 | 备注 |
|---|---:|---|
| `src/core` | 1,444 | 领域模型、Schema、评分、调度、房间归并 |
| `src/transport` | 1,221 | local / cloud / p2p / negotiator / api |
| `src/pages` | 1,315 | 控制端 469 行单文件 + 屏端 + 4 个面板 |
| `src/stores` | 960 | `spaceStore` 832 行 + `deviceStore` 128 行 |
| `src/widgets` | 472 | 8 个组件 |
| `src/renderer` | 111 | 四槽布局 + 白名单分发 |
| `src/ai` | 396 | 意图、prompt、解析、校验、mock、限额 |
| `src/platform` | 279 | 能力探测、常亮、日志 |
| `worker` | 1,037 | 路由、Room DO、Registry DO、AI 代理 |
| `tests/unit` | 1,608 | 14 个测试文件 |
| `tests/e2e` | 700 | 10 个 Playwright spec |

> E2E 本轮未跑（需要 Playwright 浏览器与本地服务）；下文涉及 E2E 的结论来自代码阅读，落地时必须补跑。

### 2.2 可复用清单

判定标准：逻辑正确、边界清楚、与「四槽/8 组件」耦合弱，迁移成本低于重写成本。

| 模块 | 行数 | 复用什么 | 去向 |
|---|---:|---|---|
| `src/core/contrast.ts` | 29 | WCAG 相对亮度与对比度，纯函数、无依赖 | 原样保留，升级为 `theme/contrast.ts` |
| `src/core/protocol.ts` | 80 | 帧结构解析与容错；P2P 信令帧已考虑 | 保留并扩展 `op` / `ack` / `resume` 帧 |
| `src/core/votes.ts` | 55 | 一人一票、后投覆盖前投的聚合逻辑 | 移到 `src/modules/poll/`，作为场景包能力 |
| `src/core/scoring.ts` | 70 | 可解释的评分公式与测试 | 移到 `src/modules/feed/`，不再占 core |
| `src/core/scheduler.ts` | 137 | 可见性过滤、静默判断、ticker 推导 | 移到 `src/modules/feed/`，保留单测 |
| `src/core/today.ts` | 183 | 「首屏必须有理由」的生成思路与节日/时段逻辑 | 移到 `src/presets/today/`，做 locale 化 |
| `src/platform/capabilities.ts` | 141 | 能力探测、电量/网络/视口订阅 | 保留，补 FPS/长任务/内存采样 |
| `src/platform/wake-lock.ts` | 76 | Wake Lock 生命周期与可见性恢复 | 保留，原生壳用插件兜底 |
| `src/platform/logger.ts` | 62 | 本地环形日志、不上传 | 保留，接入性能事件 |
| `src/app/ErrorBoundary.tsx` | 49 | 全局与槽位级错误边界 | 保留，下沉到 block 级 |
| `src/transport/types.ts` | 23 | `Transport` 接口形状正确 | 保留并扩展能力描述、ack、resume |
| `src/transport/local.ts` | 110 | BroadcastChannel + storage 兜底 | 保留，补快照与配额处理 |
| `src/transport/cloud.ts` | 325 | 指数退避、心跳降级、有界 outbox | 保留，补 seq/ack 与消息确认 |
| `src/transport/p2p.ts` | 362 | mesh ≤4、glare 字典序、private 过滤、心跳 | 保留为可选模块，V2.0 冻结扩展 |
| `src/transport/negotiator.ts` | 205 | Cloud/P2P 切换与回退 | 保留，改成显式交接与重放 |
| `worker/http.ts` / `crypto.ts` / `env.ts` | 73 | JSON 响应、随机码、常量时间比较、环境类型 | 原样保留 |
| `worker/registry.ts` | 112 | 6 位配对码索引、10 分钟过期、换码作废 | 保留，补设备身份后扩展 |
| `worker/ai.ts` | 92 | OpenAI 兼容代理、45s 超时、错误枚举 | 保留，补结构化输出/流式/供应商抽象 |
| `src/ai/parse.ts` / `limits.ts` / `mock.ts` | 128 | JSON 围栏剥离、配额纯函数、E2E mock | 保留，mock 扩展多场景样本 |
| `src/renderer/SlotLayout.tsx` | 66 | 槽位边界、安全区、错误边界包裹方式 | 作为 `LayoutRenderer` 的 region 预设参考 |
| `src/widgets/*` | 472 | 8 个组件的视觉与空态处理 | 作为迁移样板，不直接复用 props 读取方式 |
| `src/data/seed.ts` | 125 | 演示空间与事件 | 保留为 dev/demo seed，不进入生产模型 |
| `tests/unit/*` | 1,608 | 评分、Schema、房间、协议、P2P、设备等回归 | 保留并迁移断言；UI 文案断言改写 |
| `tests/prompts/*` | 490 | 20 条回归集与结果记录方式 | 扩展到 60 条多场景；判定标准保留 |
| `scripts/smoke.mjs` | 86 | 部署后冒烟 | 保留，补新路由与 PWA 图标检查 |

### 2.3 需改造清单

| 模块 | 现状问题 | 改造方向 |
|---|---|---|
| `src/core/model.ts` | `SLOTS` / `WIDGET_TYPES` / `ThemeMode` 都是字面量联合；`Space` 只有一个 `spec`；`Mode.lifecycle`、`meta.tone`、`meta.refresh` 等字段没有真正消费方，`Space.theme` 与文档主题重复 | 拆成 `Workspace / ScreenDoc / Block / LayoutNode / ThemeRef / DataBinding / Asset`；字面量联合改为注册表 id + 运行时校验 |
| `src/core/schema.ts` | 362 行单文件；逐组件 `if/switch` 校验 props；通用校验与 AI 白名单耦合；`version` 锁死 `'1.0'` | 拆成 `spec/doc` 结构 schema、`layout` 约束、`manifest` props 校验、`theme` 校验；区分 `validateDoc(origin)` |
| `src/core/tokens.ts` | 只有 3 个背景色的硬编码映射 | 改为主题注册表导出，构建期校验对比度 |
| `src/core/templates.ts` | 3 个模板写死；`TemplateId` 与 `SpaceType` 绑定 | 改为 `presets` 注册表；模板是 DSL 文档，不是函数 |
| `src/core/room.ts` | `RoomSnapshot` 固定 `{space, spec, mode, events}`；`MAX_EVENTS = 50`；无 Lamport/LWW，文档却声称有 | 改为 `Workspace + ScreenDoc[] + OpLog`；实现每路径 LWW + 分数索引；快照压缩 |
| `src/core/device.ts` | 「CPU ≤ 4 核」会把很多桌面误判为低配；无实测帧率/长任务；`density` 字段从未生效 | 改为 `perfTier: high / mid / low`，能力启发式 + 运行时采样；密度真正进入布局 |
| `src/transport/api.ts` | 会话、配对、AI 请求混在一起；API 无版本前缀 | 拆成 `session.ts` / `apiClient.ts`；新增 `/api/v2/*`，保留 v1 读取 |
| `src/stores/spaceStore.ts` | 832 行，混合同步、持久化、AI、云端会话、编辑、UI 提示；每个事件同步 `JSON.stringify` 写 localStorage | 拆成 7 个 store；IndexedDB + 防抖写；编辑与运行时分离 |
| `src/pages/ControlPage.tsx` | 469 行单文件；无路由；面板之间靠条件渲染 | 拆成路由 + 页面模块；编辑器/预览/设置分离 |
| `src/pages/DisplayPage.tsx` | 直接组合评分、静默、ticker、设置；每秒/每 15 秒轮询 | 改为 `DisplayShell` + 布局引擎 + 中央时钟；按可见性暂停 |
| `src/renderer/WidgetHost.tsx` | 8 路 `switch`；新增组件必须改这里 | 改为 renderer registry + `lazy()`；未知组件占位 |
| `src/renderer/SlotLayout.tsx` | 固定四槽 `12fr 56fr 14fr 18fr`；只支持单列 | 改为布局引擎的 `region` 预设之一；支持 5 种布局模板 |
| `src/widgets/*.tsx` | 直接读 `props: Record<string, ...>`；`VoteWidget` 直接读 `useSpaceStore` 与 `ME_ID`；Clock/Countdown 各自持有定时器 | manifest + 类型化 props + `useData(binding)`；中央时钟；纯展示组件 |
| `src/ai/prompt.ts` | 手写 8 组件清单与约束，新增组件必须改 prompt；上下文塞完整 `currentSpec` | 从 manifest 生成 catalog；按 prompt 检索 8–12 个候选组件；modify 用 patch |
| `src/ai/validate.ts` | 既做 AI 草稿归一化，又做通用 Schema 校验；`AI_WIDGET_TYPES` 与 `WIDGET_TYPES` 同源 | 拆成 `normalizeDraft` / `validateDoc` / `applyAiPolicy` 三层 |
| `src/ai/intent.ts` | 只有 3 类意图；正则覆盖有限；无法处理「问天气」「打开相册」等 | 扩展为 `create / modify / action / answer / open`；保留本地规则快路径 |
| `worker/index.ts` | 路由硬编码；无 API 版本；AI 编排与 HTTP 混在一起 | 拆 `router` / `handlers`；新增 `/api/v2/compile`、`/api/v2/screens` |
| `worker/room.ts` | 单行 JSON 快照；所有 mode/reset 走 `safeParseAiSpec`，把 AI 白名单当成通用校验；无 op log | 改为 doc/op 表 + 快照压缩；通用校验与 AI 策略分离；服务端只追加合法 op |
| `worker/ai.ts` | 只支持一次性 completion；无结构化输出；超时 45s 但无流式 | 增加 provider 适配、JSON schema/JSON mode、流式进度、重试策略 |
| `public/sw.js` | 预缓存 `/` 与 `/display`，但代码分割后的 hash chunk 未纳入版本管理；缓存名固定 v1 | 改为构建产物 manifest 驱动；按版本清理；离线路由回退 |
| `public/manifest.webmanifest` | 只有 SVG 图标；`orientation: any`；无截图 | 补 192/512 PNG、maskable、screenshots；显示端可锁定方向 |
| `tests/e2e/*` | 断言大量中文文案、seed ID、localStorage key；平台化后易碎 | 改为角色/`data-testid` 断言；增加 DSL fixture 与视觉回归 |
| `docs/ARCHITECTURE.md` | 第 6 节声称字段级 LWW + Lamport、第 7 节声称 `DataSourceRegistry`，代码中没有 | V2 文档修正；实现前不再把未落地能力写成既成事实 |

### 2.4 建议丢弃清单

> 原则：**本轮不删**。先在新架构中提供替代，迁移完成、回归通过后再删除；删除动作集中在第 11 节 Phase 7。

| 对象 | 位置 | 为什么丢弃 | 替代 |
|---|---|---|---|
| 四槽作为全局契约 | `src/core/model.ts` 的 `SLOTS`、`SlotLayout`、`schema.ts` 槽位上限 | 「任意场景」不可能都塞进 header/main/ticker/footer；四槽只能是布局预设 | `LayoutNode` + `region` 预设；四槽模板保留为 `classic` |
| 8 组件字面量联合 | `WIDGET_TYPES`、`AI_WIDGET_TYPES` | 新增组件要改类型、校验、prompt、渲染四处 | manifest 注册表；类型用 `WidgetTypeId = string` + 运行时校验 |
| `WidgetHost` 的 8 路 switch | `src/renderer/WidgetHost.tsx` | 与注册表重复，且无法懒加载 | `rendererRegistry[type]` + `lazy()` |
| `schema.ts` 的逐组件 `if` 校验 | `src/core/schema.ts:144-207` | 组件越多越难维护，且与 AI 白名单耦合 | manifest `props: z.ZodType` |
| 手写 AI 组件目录 | `src/ai/prompt.ts` | 与注册表必然漂移；无法按场景检索 | `buildCatalog(manifests)` + 检索 |
| 三模板 + 快捷循环 | `src/core/templates.ts`、`spaceStore` 的 `cycleTheme/cycleMainWidget/cycleSentence/MAIN_VARIANTS/SENTENCE_BANK` | 是「宿舍演示」的产品捷径，不是平台能力；新场景无法复用 | `presets` 注册表 + 通用 inspector（主题/密度/块增删） |
| 未真正消费的字段 | `Mode.lifecycle`、`meta.tone`、`meta.refresh`、`Space.theme`（仅 seed 复制）、`ScreenRef.orientation`（仅 seed）、`Member.sharePresence`（仅 seed） | 模型承诺了不存在的行为，误导 AI 与后续开发 | 要么实现（如 `refresh` 进入数据刷新策略），要么删除 |
| `LocalTransport.subscribeSnapshot` 空实现 | `src/transport/local.ts:58-63` | 接口存在但从不触发，调用方会误以为有快照 | 本地模式直接读 IndexedDB 快照，或真正实现 |
| 固定 3 主题 CSS 块 | `src/styles/tokens.css` | 主题应可扩展，且语义令牌与组件令牌混在一起 | 主题注册表 + 三层令牌 |
| 旧版 UI 文案断言 | `tests/e2e/*` 中的中文精确匹配 | 平台化后文案会变，测试会无意义地红 | 角色/测试 id/fixture 断言 |

### 2.5 关键发现（按严重度）

**P0：直接阻塞「任意场景」**

1. **场景被写死在五处**：`model.ts` 的 8 类型、`schema.ts` 的逐组件校验、`prompt.ts` 的 8 组件说明、`WidgetHost.tsx` 的 switch、`SlotLayout.tsx` 的四槽。新增一个「待办」或「相册」不是加文件，而是改五处并回归全部旧场景。
2. **通用校验被 AI 白名单绑架**：`worker/room.ts:146-156` 对所有 `mode` / `reset` 事件调用 `safeParseAiSpec`，而该函数强制 `visibility === 'space'` 且只允许 8 类型。结果是**手动造屏也被限制成 AI 白名单**，平台无法引入新组件或私有块。
3. **没有真正的数据源层**：`docs/ARCHITECTURE.md` 第 7 节写了 `DataSourceRegistry`，但 `src/` 中没有任何实现；`VoteWidget` 直接 `useSpaceStore` + `ME_ID`，天气/待办/日历只能靠改组件。AI 也无法声明「我需要哪个数据源」。
4. **单文档模型**：`Space` 只有一个 `spec`，`screens` 只是显示设备列表；无法表达「同一空间多块屏/多个应用」，也无法做应用库。
5. **`spaceStore` 是 832 行的上帝对象**：同步、持久化、AI、云端会话、编辑、提示全在一起；12 处 `persist()` 每次同步 `JSON.stringify` 写 localStorage。旧手机上这是主线程卡顿与 5 MB 配额的直接来源。

**P1：平台化后会立刻暴露**

6. **没有 LWW/Lamport**：`core/room.ts` 只是按到达顺序 `reduceRoom`，文档却声称字段级 LWW。多人同时改同一块屏时，结果取决于广播顺序，不是可解释的合并。
7. **事件上限 50 + 单行 JSON 快照**：待办、日历、聊天、相册这类内容会迅速超过上限；无法做分页、压缩、按文档恢复。
8. **AI 目录与契约靠手写**：`AI_WHITELIST_VERSION = 'ai-v2'` 手动递增；新增组件忘改 prompt 就会出现「模型不知道这个组件」或「校验不认」。
9. **AI 必须云端**：`spaceStore.compilePrompt` 在 `!cloud` 时直接报错；离线只能回退本地模板，与「旧手机万金油」的离线预期有差距。
10. **低配判定粗糙**：`core/device.ts` 以「CPU ≤ 4 核」判定低配，很多桌面/新手机被误判；没有实测 FPS、长任务、内存；`theme.density` 从未被渲染使用。
11. **PWA 安装物料不足**：`manifest.webmanifest` 只有 SVG 图标，没有 192/512 PNG；TWA/应用商店/桌面安装会缺图；`orientation: any` 不适合显示端。
12. **定时器分散**：Clock 15s、Countdown 30s、DisplayPage 15s、ticker 20s 各自 `setInterval`；低端机上多个唤醒源会叠加耗电与重绘。
13. **旧 WebView 兼容未系统化**：使用 `100dvh`、`min()`/`max()`、`ResizeObserver` 等较新特性；Android 8 的 WebView 版本差异大，缺 `@supports` 回退与构建 target 约束。
14. **没有 CI 护栏**：`TODO.md` 中 CI 仍未勾选；性能预算只写在文档里，没有构建期检查，平台化后包体很容易回退。

**P2：模型/文档卫生**

15. **未使用字段误导实现**：`meta.refresh`、`meta.tone`、`Mode.lifecycle`、`Space.theme`、`ScreenRef.orientation`、`sharePresence` 只有赋值或 seed 复制，没有真正消费方。
16. **`subscribeSnapshot` 空实现**：本地模式永远不触发快照，接口语义不诚实。
17. **API 无版本**：客户端与 Worker 强耦合，V2 破坏性变更会直接打断旧客户端。
18. **AI 上下文过大**：modify 时把完整 `currentSpec` 塞进请求；文档越大 token 越贵，且模型容易丢内容。
19. **测试脆弱**：E2E 依赖精确中文文案、`dorm-301`、localStorage key；平台化后需要 fixture 化。

---

## 3. 目标架构总览

### 3.1 分层

```
┌──────────────────────────────┐        ┌──────────────────────────────────┐
│ 控制端 / 编辑器（PWA）         │        │ 显示端（PWA / Capacitor / ArkTS） │
│ 应用库 · 一句话造屏 · Inspector │        │ DisplayShell · LayoutRenderer     │
└───────────────┬──────────────┘        └────────────────┬─────────────────┘
                │                                          │
        ┌───────▼──────────────────────────────────────────▼───────┐
        │ Kernel（纯 TS，前端与 Worker 共享）                        │
        │ spec/doc · widget manifest · layout · compiler · theme   │
        │ data contracts · op log · validation                     │
        └───────┬───────────────────────────────┬──────────────────┘
                │                               │
      ┌─────────▼─────────┐           ┌─────────▼──────────┐
      │ DataSourceRegistry │           │ Transport          │
      │ clock/static/...   │           │ local/cloud/P2P    │
      └─────────┬─────────┘           └─────────┬──────────┘
                │                               │
                └───────────────┬───────────────┘
                                │
                 ┌──────────────▼──────────────┐
                 │ Worker + Durable Object      │
                 │ 房间/文档/op log/配对/AI 代理 │
                 └─────────────────────────────┘
```

### 3.2 核心概念

| 概念 | 说明 | 与 v1 的对应 |
|---|---|---|
| `Workspace` | 空间：成员、角色、规则、设备、设置 | `Space` |
| `ScreenDoc` | 一块屏的完整文档：DSL、主题、版本、历史 | `Mode` + `ScreenSpec` |
| `LayoutNode` | 受约束布局树：stack/grid/region/block/spacer | 四槽布局 |
| `BlockInstance` | 组件实例：`widget` + `props` + `binding` + `visibility` | `Widget` |
| `WidgetManifest` | 组件契约：元数据、props zod、数据需求、AI 提示、成本 | 无 |
| `ThemeManifest` | 主题：语义令牌、明暗、对比度校验 | `ThemeMode` + tokens.css |
| `DataSource` | 数据源：schema、读取、订阅、缓存、隐私 | 无（文档声称有） |
| `Op` | 文档操作：set/patch/addBlock/removeBlock/reorder/setTheme | `SpaceEvent` 的一部分 |
| `Preset` | 场景预设：一份合法 DSL + 推荐数据源 + 引导文案 | 3 个模板 + today |
| `Asset` | 图片/文件元数据；二进制放 IndexedDB/Cache Storage | `image.src` URL |

### 3.3 目录结构（目标）

```
src/
├── core/                     # 纯函数，无 React / DOM / fetch
│   ├── spec/
│   │   ├── types.ts          # Workspace / ScreenDoc / Block / LayoutNode
│   │   ├── doc.ts            # zod 结构与约束
│   │   ├── migrate.ts        # v1 ScreenSpec -> v2 ScreenDoc
│   │   └── ops.ts            # op 定义、apply、LWW、压缩
│   ├── widgets/
│   │   ├── manifest.ts       # defineWidget / 类型
│   │   └── manifests.ts      # 内置组件 manifest 聚合（无 React）
│   ├── layout/
│   │   ├── schema.ts         # 布局节点 zod
│   │   ├── validate.ts       # 深度/节点数/region/尺寸约束
│   │   └── presets.ts        # classic / board / split / focus / feed
│   ├── theme/
│   │   ├── themes.ts         # 主题注册表
│   │   └── contrast.ts       # 对比度（迁移自 core/contrast.ts）
│   ├── data/
│   │   └── binding.ts        # 绑定声明与校验
│   ├── compiler/
│   │   ├── normalize.ts      # 补齐默认值、裁剪文本、分配 id
│   │   └── policy.ts         # AI 策略（main 必须存在、禁止 private 等）
│   └── protocol.ts
├── widgets/
│   ├── clock/
│   │   ├── manifest.ts       # 纯 TS，可被 Worker 引用
│   │   └── renderer.tsx      # React，懒加载
│   ├── note/
│   ├── ...
│   └── registry.ts           # id -> lazy(renderer)
├── data/
│   ├── sources/              # clock / static / members / todo / calendar / ...
│   ├── registry.ts           # DataSourceRegistry
│   └── persist/
│       ├── idb.ts            # IndexedDB 封装
│       └── migrate.ts
├── renderer/
│   ├── DisplayShell.tsx
│   ├── LayoutRenderer.tsx
│   ├── BlockHost.tsx
│   ├── BlockFrame.tsx
│   └── layout.css
├── stores/
│   ├── workspaceStore.ts
│   ├── docStore.ts
│   ├── syncStore.ts
│   ├── dataStore.ts
│   ├── runtimeStore.ts
│   ├── editorStore.ts
│   ├── privateStore.ts
│   └── deviceStore.ts
├── ai/
│   ├── catalog.ts            # manifest -> 提示目录 + 检索
│   ├── dsl.ts                # 模型草稿 schema
│   ├── compiler.ts           # 调 core/compiler
│   ├── patch.ts              # modify 的受限 patch
│   ├── policy.ts             # AI 专属策略
│   └── prompt.ts
├── pages/
│   ├── home/                 # 应用库
│   ├── editor/               # 造屏/微调/预览
│   ├── display/
│   └── settings/
├── app/
│   ├── router.tsx
│   └── ErrorBoundary.tsx
├── platform/
└── styles/
    ├── primitives.css        # 颜色/间距/字阶/圆角/动效
    ├── semantic.css          # --bg / --text / --accent ...
    └── display.css           # 显示端布局与低配
worker/
├── index.ts
├── router.ts
├── room.ts                   # Workspace / ScreenDoc / OpLog
├── registry.ts
├── ai/
│   ├── provider.ts
│   └── compile.ts
└── http.ts
```

**为什么这样分**：`src/core/widgets/manifests.ts` 与各 `manifest.ts` 不引用 React，Worker 可以安全 import；`src/widgets/*/renderer.tsx` 只在浏览器加载。这样 AI 校验与前端渲染共享同一份契约，又不会把 React 打进 Worker。

---

## 4. 组件注册表

### 4.1 Manifest 契约

```ts
// src/core/widgets/manifest.ts
import type { z } from 'zod'
import type { LayoutRole, SizeClass, WidgetTypeId, JsonValue } from '../spec/types'

export interface WidgetManifest<P extends z.ZodType = z.ZodType> {
  /** 全局唯一，稳定不变；用于 DSL、AI、缓存键 */
  id: WidgetTypeId
  /** 契约版本；props 破坏性变更时 +1 */
  version: number
  title: string
  category: 'time' | 'text' | 'media' | 'data' | 'people' | 'action' | 'layout'
  /** 允许出现在哪些 region；空数组表示只能在 block 内自由使用 */
  roles: LayoutRole[]
  /** 支持的尺寸档；布局引擎据此校验 min size */
  sizes: SizeClass[]
  /** props 的 zod schema（strict，禁止未知字段） */
  props: P
  defaults: z.infer<P>
  /** 需要的数据源 id；渲染层只通过 binding 取值 */
  data: string[]
  /** 可触发的动作；V2.0 只允许本地动作 */
  actions: string[]
  /** AI 检索与提示 */
  ai: {
    when: string
    examples: string[]
    avoid?: string[]
    /** 让模型知道哪些 props 是内容，哪些是样式 */
    contentProps?: string[]
  }
  /** 性能成本：1 轻 / 2 中 / 3 重（图片、地图、富文本） */
  perf: { cost: 1 | 2 | 3; timers?: 'none' | 'minute' | 'second' | 'custom'; images?: boolean }
  /** 空态文案；渲染层必须使用 */
  empty: string
  /** 生命周期；deprecated 仍可渲染但 AI 不再推荐 */
  status: 'stable' | 'beta' | 'deprecated'
  since: string
}

export function defineWidget<P extends z.ZodType>(manifest: WidgetManifest<P>): WidgetManifest<P> {
  return manifest
}
```

约束：

- `props` 必须 `.strict()`；未知字段直接拒绝，避免模型夹带 `class` / `style` / `html`。
- `data` 只能引用已注册的数据源；未知数据源在编译期拒绝。
- `actions` 只能引用已注册的本地动作；V2.0 不允许任意 URL / JS。
- `perf.cost` 参与「单屏预算」：一个显示端文档最多 1 个 cost=3、最多 3 个 cost=2；超出由编译器降级或拒绝。
- `perf.timers = 'custom'` 时，间隔必须在组件 props 中声明，取值 5–3600 秒；`perfTier=low` 下限 10 秒（D047）。
- `status: deprecated` 的组件继续渲染，但 AI catalog 不包含；迁移期用。

### 4.2 双注册表

```ts
// src/core/widgets/manifests.ts —— Worker 与前端共享，无 React
import { clockManifest } from '../../widgets/clock/manifest'
// ...
export const WIDGET_MANIFESTS = [clockManifest, countdownManifest, ...] as const
export const manifestById = new Map(WIDGET_MANIFESTS.map((m) => [m.id, m]))

// src/widgets/registry.ts —— 仅浏览器
import { lazy } from 'react'
export const WIDGET_RENDERERS: Record<WidgetTypeId, LazyExoticComponent<ComponentType<BlockProps>>> = {
  clock: lazy(() => import('./clock/renderer')),
  note: lazy(() => import('./note/renderer')),
  // ...
}
```

- **manifest 注册表**：校验、AI、Worker、布局预算使用；必须同步加载，体积要小（目标 ≤ 25 KB gzip 全部 manifest）。
- **renderer 注册表**：显示端按需加载；每个 renderer 独立 chunk（目标 ≤ 8 KB gzip）。
- 未知组件：`BlockHost` 渲染占位（标题 + 「暂不支持」+ 空态），上报本地日志，不抛到整屏。
- 组件版本：DSL 存 `widgetVersion`；manifest `version` 更高时执行 `migrateProps`（如果提供），否则按默认值补齐并标记 `degraded`。

### 4.3 组件范围与首批交付

V2 内核按 **12 个核心组件**设计，避免「万金油」变成「什么都做不好」。M1 按 `docs/ROADMAP.md` 先交付 6 个首批组件，并保留 5 个 v1 回归组件；`qr` 作为平台化补充。最终命名与数量以 ROADMAP 为准，Q011 跟踪是否继续扩到 progress / chat / voice / whiteboard。

| 组件 | 用途 | 数据 | 交付批次 |
|---|---|---|---|
| `clock` | 时间/日期 | `clock` | M1 首批 |
| `album` | 本地照片单张/轮播/相框 | `asset[]` | M1 首批 |
| `board` | 公告/留言/一句话 | 静态 + `feed` | M1 首批 |
| `todo` | 清单/勾选/分组/今日视图 | `todo` | M1 首批 |
| `calendar` | 月视图/今日高亮/事件点 | `calendar` | M1 首批 |
| `notebook` | 多页文本/自动保存/翻页 | 本地文档 | M1 首批 |
| `countdown` | 倒计时/纪念日 | `clock` | v1 回归 |
| `presence` | 谁在/值日 | `members` | v1 回归 |
| `metric` | 单值指标 | `metric` | v1 回归 |
| `vote` | 轻量投票 | `poll` | v1 回归 |
| `image` | 单图/海报 | `asset` | v1 回归 |
| `qr` | 二维码/链接 | 静态 | 平台补充 |

场景包（M2+，不在 M1 承诺）：`chat`、`voice`、`whiteboard`、`weather`、`recipe`、`workout`、`transit`。每个场景包是「预设 DSL + 数据源适配 + 1–2 个专用组件」，不是新框架。

### 4.4 示例 manifest

```ts
// src/widgets/clock/manifest.ts
import { z } from 'zod'
import { defineWidget } from '../../core/widgets/manifest'

export const clockManifest = defineWidget({
  id: 'clock',
  version: 2,
  title: '时钟',
  category: 'time',
  roles: ['header', 'main', 'footer', 'block'],
  sizes: ['sm', 'md', 'lg', 'hero'],
  props: z
    .object({
      format: z.enum(['auto', 'HH:mm', 'HH:mm:ss']).default('auto'),
      showDate: z.boolean().default(false),
      timeZone: z.string().max(40).optional(),
    })
    .strict(),
  defaults: { format: 'auto', showDate: false },
  data: ['clock'],
  actions: [],
  ai: {
    when: '用户需要看当前时间、日期或钟面',
    examples: ['现在几点', '做一个大时钟', '显示日期和时间'],
    contentProps: ['format', 'showDate'],
  },
  perf: { cost: 1, timers: 'minute' },
  empty: '--:--',
  status: 'stable',
  since: '2.0',
})
```

---

## 5. 布局引擎

### 5.1 节点模型

```ts
export type LayoutRole = 'header' | 'main' | 'aside' | 'ticker' | 'footer' | 'block'

export type LayoutNode =
  | {
      type: 'stack'
      direction: 'row' | 'column'
      gap?: SpacingToken          // 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl'
      padding?: SpacingToken
      align?: 'start' | 'center' | 'end' | 'stretch'
      justify?: 'start' | 'center' | 'end' | 'between'
      children: LayoutNode[]
      responsive?: ResponsiveOverrides
    }
  | {
      type: 'grid'
      columns: number             // 1–12（12 列栅格）
      rows?: number               // 1–12
      gap?: SpacingToken
      areas?: string[][]          // 可选；必须与 children 数量匹配
      children: LayoutNode[]
      responsive?: ResponsiveOverrides
    }
  | {
      type: 'region'
      role: LayoutRole
      children: LayoutNode[]
      responsive?: ResponsiveOverrides
    }
  | {
      type: 'block'
      ref: string                 // BlockInstance.id
      size?: SizeClass            // 'sm' | 'md' | 'lg' | 'hero'
      minHeight?: 'auto' | 'sm' | 'md' | 'lg'
    }
  | { type: 'spacer'; size: SpacingToken }

export interface ResponsiveOverrides {
  base?: Partial<Pick<LayoutNode, 'gap' | 'padding' | 'align' | 'justify'>>
  sm?: { columns?: number; gap?: SpacingToken; hide?: string[]; size?: SizeClass }
  md?: { columns?: number; gap?: SpacingToken; hide?: string[]; size?: SizeClass }
  lg?: { columns?: number; gap?: SpacingToken; hide?: string[]; size?: SizeClass }
  landscape?: { columns?: number; gap?: SpacingToken; hide?: string[] }
  lowTier?: { columns?: number; hide?: string[]; static?: boolean }
}
```

### 5.2 硬约束

| 约束 | 值 | 理由 |
|---|---:|---|
| 最大深度 | 6 | 防止嵌套过深导致布局与调试困难 |
| 最大节点数 | 40 | 单屏复杂度上限 |
| 最大 block 数 | 24 | 与 AI 预算、渲染成本一致 |
| `main` region 数量 | 恰好 1 | 保证「主角」存在；AI 策略依赖 |
| `region` 嵌套 | 禁止 | 防止角色语义混乱 |
| `grid.columns` | 1–12 | 与 D041 的 12 列栅格一致；旧机竖屏常用 1–2 列 |
| 响应式覆盖字段 | 白名单 | 防止用响应式绕过布局约束 |
| 绝对定位 / 负 margin / 任意 px | 禁止 | 延续 AGENTS 红线 |
| 文本长度 | 由 manifest 声明 | `note` main 60 字、其他 24 字等 |
| 单屏成本 | cost3 ≤ 1，cost2 ≤ 3 | 保护旧机 |

校验函数 `validateLayout(doc)` 返回结构化错误（路径 + message），供 AI 修复轮与编辑器提示共用。

### 5.3 断点与容器查询

- 断点按**容器宽度**，不是视口：`sm ≥ 420`、`md ≥ 720`、`lg ≥ 1024`，另有 `landscape`。
- 优先用 CSS Container Queries；旧 WebView 不支持时由 `ResizeObserver` 在根容器写 `data-w="sm|md|lg"`，布局引擎只读这一个属性。
- 所有尺寸走令牌：`--space-1..8`、`--fsu`、`--radius-*`；不允许 `style={{ width: '317px' }}` 这类任意值。
- 显示端根节点计算：
  ```css
  .display-root {
    --fsu: clamp(6px, min(1vw, 0.9vh), 22px);
  }
  @supports not (height: 100dvh) {
    .display-root { height: 100vh; }
  }
  ```

### 5.4 五种布局预设

| 预设 | 结构 | 适用 |
|---|---|---|
| `classic` | header / main / ticker / footer 四段 | 门牌、信息板（兼容 v1） |
| `board` | 2×2 或 3×2 网格 | 待办、日程、仪表 |
| `split` | 左主区 + 右侧栏 | 日历 + 今日重点 |
| `focus` | 单一大块 + 极简页脚 | 番茄钟、倒计时、画板 |
| `feed` | 主区 + 底部滚动条 | 聊天、留言、公告 |

四槽模板作为 `classic` 的默认参数保留，不再作为全局模型。

### 5.5 示例：番茄钟 DSL

```json
{
  "version": "2.0",
  "id": "scr_focus_1",
  "title": "25 分钟专注",
  "theme": { "id": "midnight", "accent": "#7DD3FC" },
  "density": "comfortable",
  "layout": {
    "type": "region",
    "role": "main",
    "children": [
      {
        "type": "stack",
        "direction": "column",
        "gap": "lg",
        "align": "center",
        "justify": "center",
        "children": [
          { "type": "block", "ref": "b_timer", "size": "hero" },
          { "type": "block", "ref": "b_hint", "size": "md" }
        ]
      }
    ]
  },
  "blocks": [
    {
      "id": "b_timer",
      "widget": "countdown",
      "widgetVersion": 2,
      "props": { "label": "专注", "target": "2026-12-15T21:25:00+08:00", "style": "big" },
      "visibility": "space"
    },
    {
      "id": "b_hint",
      "widget": "note",
      "widgetVersion": 2,
      "props": { "text": "先做最重要的一件事" },
      "visibility": "space"
    }
  ],
  "meta": { "source": "ai", "createdAt": 1797265800000, "updatedAt": 1797265800000 }
}
```

### 5.6 低端模式（perf tier）

| 维度 | high | mid | low |
|---|---|---|---|
| 动画 | 完整 | 仅透明度 | 全部关闭 |
| ticker | 轮播 | 轮播（降频） | 静态，仅首条 |
| 时钟刷新 | 秒级（如需） | 分钟级 | 分钟级 |
| 图片 | 原图/多图 | 压缩图/1 张 | 占位或极低分辨率 |
| 阴影/模糊 | 允许令牌内 | 关闭阴影 | 全部关闭 |
| 布局列数 | 完整 | 减 1 列 | 单列 |
| 数据刷新 | 实时 | 30s | 60s 或手动 |

`perfTier` 来源：`deviceMemory`、`hardwareConcurrency`、`saveData`、`effectiveType`、电量、`prefers-reduced-motion`，再加运行时采样（FPS、长任务）。用户可在屏端设置强制覆盖。

---

## 6. 一句话造屏 DSL

### 6.1 管线

```
用户一句话 + 空间上下文 + 设备上下文
        │
   意图分流（本地规则优先）
        │ create / modify / action / answer / open
        ▼
   catalog 检索（manifest 标签 -> 8–12 个候选组件）
        │
   模型输出 DSL JSON（或 patch）
        │
   ┌────▼─────────────────────────────────────────────┐
   │ 1. JSON 解析（剥离围栏/容忍解释）                  │
   │ 2. 结构校验（docSchema / layoutSchema）            │
   │ 3. manifest props 校验（zod strict）               │
   │ 4. 布局约束（深度/节点/region/成本）               │
   │ 5. 数据绑定（存在性/隐私/能力）                     │
   │ 6. 主题对比度 + AI 策略（main/可见性/禁用项）       │
   └────┬─────────────────────────────────────────────┘
        │
   确定性编译器：补默认值、裁剪文本、分配 id、归一化主题
        │
   预览（控制端） → 应用（op） → 显示端渲染
        │
   失败：修复一次 → 仍失败 → 回退上一版或本地预设
```

### 6.2 DSL 与 v1 Schema 的差异

| 维度 | v1 `ScreenSpec` | v2 `ScreenDoc` |
|---|---|---|
| 布局 | 固定四槽数组 | 受约束布局树 |
| 组件 | 8 类型枚举 | 注册表 id + 版本 |
| 主题 | 3 个 mode 字面量 | 主题注册表 id + 可选 accent |
| 密度 | `low/normal` 字段但未生效 | `compact/comfortable/spacious`，进入布局 |
| 数据 | 组件 props 里塞文本 | `binding` 引用数据源 |
| 多屏 | 无 | `ScreenDoc[]` |
| 版本 | 锁 `1.0` | `2.0`，带迁移函数 |
| AI 策略 | 混在通用校验 | 独立 `applyAiPolicy` |

### 6.3 校验分层

| 层 | 负责 | 失败处理 |
|---|---|---|
| L1 JSON | `parseCompiledSpec` | 修复轮 |
| L2 结构 | `docSchema`（zod） | 修复轮 |
| L3 组件 props | `manifest.props`（strict） | 修复轮，错误带组件 id 与字段路径 |
| L4 布局 | `validateLayout` | 修复轮；仍失败则丢弃该文档 |
| L5 数据 | `validateBindings` | 修复轮；未知数据源直接拒绝 |
| L6 主题/策略 | `validateTheme` + `applyAiPolicy` | 主题改用主题默认；策略失败拒绝 |
| L7 编译 | `normalizeDoc` | 不应失败；失败即回退 |

### 6.4 Catalog 生成与检索

不再手写 prompt 清单。`buildCatalog(manifests)` 输出压缩后的目录：

```ts
interface CatalogEntry {
  id: string
  title: string
  roles: LayoutRole[]
  sizes: SizeClass[]
  props: string          // 由 zod 生成的紧凑描述，例如 "format:'auto'|'HH:mm'|'HH:mm:ss'; showDate:boolean"
  data: string[]
  when: string
  examples: string[]
  cost: 1 | 2 | 3
}
```

检索策略（本地、确定性、可测试）：

1. 按场景包标签（`scene:dorm` / `scene:focus` / `scene:album`）过滤。
2. 按 prompt 关键词与 manifest `ai.when/examples` 做 BM25 或简单词频打分。
3. 始终包含 6 个基础组件（clock/note/list/image/metric/poll）。
4. 取前 8–12 个，总 token 控制在 4k 以内。
5. `catalogHash` 进入缓存键；manifest 变更自动失效。

### 6.5 意图与修改

| 意图 | 触发 | 输出 | 失败回退 |
|---|---|---|---|
| `create` | 默认 | 完整 `DocDraft` | 预设 |
| `modify` | 「放大」「换配色」「加一列」 | 受限 patch：`/theme`、`/density`、`/layout/*`、`/blocks/{id}/props/*` | 保留原文档 |
| `action` | 「我回来了」「开始专注」 | 本地动作调用，不生成屏 | 提示不支持 |
| `answer` | 「你能做什么」「今天天气」无数据源 | 文本回答/说明，不改屏 | 文本 |
| `open` | 「打开相册」「去设置」 | 路由或应用库跳转 | 提示 |

`modify` 不再重发完整文档，避免「改个颜色丢内容」；patch 应用后仍走完整校验。

### 6.6 失败、缓存与配额

- 模型返回非法：把「层 + 路径 + message」回传修复一次；修复仍失败返回 422，客户端保留上一版。
- 模型超时：服务端 30s 软超时 + 45s 硬超时；客户端 1.5s 显示阶段提示（「正在理解」「正在排版」），不假装已生成。
- 缓存：`workspaceId + catalogHash + promptHash + contextHash`，TTL 10 分钟；命中不计模型调用。
- 配额：延续 20 次/分钟、500 次/天；在 Room DO 事务内计数。
- 离线：本地预设库 + `today` 生成器；**不宣称离线 AI**。
- 词汇表：`themeId` 只能来自注册表；`accent` 默认只能从主题提供的 5 个候选色中选，手动模式才允许任意 hex（仍校验 4.5:1）。

### 6.7 质量指标

| 指标 | 目标 |
|---|---|
| DSL 结构通过率 | ≥ 98% |
| 人工可接受率 | ≥ 85% |
| 修复轮触发率 | ≤ 15% |
| 修改类内容丢失率 | 0（patch + 校验） |
| 未知组件/数据源进入渲染 | 0 |
| `private` 进入 AI/传输 | 0 |
| 生成 P50 / P95 | ≤ 8s / ≤ 20s（不含排队） |
| 缓存命中响应 | ≤ 200ms |

回归集从 20 条扩展到 **60 条**，覆盖：时钟、倒计时、相册、待办、日历、值日、留言、投票、天气（无数据源应拒绝）、快递（拒绝）、菜单、门牌、专注、健身、食谱、白板、聊天、语音入口、多屏切换、修改类 10 条、动作类 5 条、攻击/越权 5 条。

---

## 7. 主题与密度

### 7.1 三层令牌

```
primitives.css     --c-ink-900 / --space-4 / --radius-md / --font-display
      │
semantic.css       --bg / --surface / --surface-2 / --text / --muted /
                   --border / --accent / --accent-contrast / --danger ...
      │
display.css        --fsu / --pad / --gap / --block-gap / --density-scale
```

- 组件只消费语义令牌与布局令牌，禁止写颜色/阴影/圆角字面量。
- 主题切换只改根节点 `data-theme`，不触发 React 重渲染。
- 对比度在构建期与运行期都校验：文字 4.5:1，大字号 3:1，强调色与背景 4.5:1。

### 7.2 主题注册表

```ts
export interface ThemeManifest {
  id: string
  title: string
  appearance: 'light' | 'dark'
  tokens: {
    bg: string; surface: string; surface2: string
    text: string; muted: string; border: string
    accent: string; accentContrast: string
    danger: string; warn: string; success: string
  }
  /** AI 可选的强调色候选；手动模式不受此限 */
  accents: string[]
  tags: string[]
}
```

V2.0 提供 8 个主题：`midnight`（默认深色）、`paper`（浅色纸张）、`warm-home`、`cool-desk`、`mono`、`forest`、`high-contrast`、`sepia`。每个主题必须有单测校验所有文字/强调色组合。

### 7.3 密度

| 密度 | 间距倍率 | 基础字号 | 适用 |
|---|---:|---:|---|
| `compact` | 0.85 | 0.92 | 信息板、待办、日历 |
| `comfortable` | 1.00 | 1.00 | 默认 |
| `spacious` | 1.18 | 1.06 | 门牌、海报、专注 |

- 密度只影响间距与基础字号，不改变信息层级。
- `fontScale` 用户可调 0.85–1.5；AI 只能在 0.9–1.25 内选择。
- 正文最小字号 28px 的规则改为「按显示端物理尺寸与观看距离计算的最小 `--fsu`」，在 720×1280 与 1280×720 下分别校验。

### 7.4 动效

- 令牌：`--motion-fast 160ms` / `--motion-base 280ms` / `--motion-slow 600ms`。
- 只动 `opacity` 与 `transform`；布局切换用淡出/淡入，不做位移大动画。
- `perfTier=low` 或 `prefers-reduced-motion` 时全部关闭。
- 同屏同时动画 ≤ 2 个，由运行时调度器保证。

---

## 8. 数据与状态分层

### 8.1 Store 拆分

| Store | 职责 | 持久化 | 是否同步 |
|---|---|---|---|
| `workspaceStore` | 空间、成员、角色、规则、设备列表 | IndexedDB | 是 |
| `docStore` | 当前 `ScreenDoc`、历史、dirty、op 应用 | IndexedDB | 是（op） |
| `syncStore` | Transport 实例、连接状态、peer、待确认 op | 内存 + 小缓存 | 控制面 |
| `dataStore` | 数据源缓存、新鲜度、错误 | IndexedDB / 内存 | 否 |
| `runtimeStore` | now、quiet、ticker、perfTier、visibility | 内存 | 否 |
| `editorStore` | 选中块、面板、预览草稿、撤销栈 | 内存 | 否 |
| `privateStore` | 仅本机可见的留言/笔记 | IndexedDB（本地） | **永不** |
| `deviceStore` | 能力、电量、网络、FPS、长任务 | localStorage（偏好） | 否 |

拆分原则：**能推导的不存，能局部的不全局，私有的单独放**。`spaceStore` 在 Phase 3 迁移完成后删除。

### 8.2 DataSourceRegistry

```ts
export interface DataEnvelope<T> {
  status: 'ok' | 'stale' | 'unavailable'
  value: T | null
  updatedAt: number
  error?: string
}

export interface DataSource<T> {
  id: string
  title: string
  schema: z.ZodType<T>
  /** 纯读取；禁止在组件内直接调用 */
  read(params: Record<string, JsonValue>, ctx: DataContext): Promise<DataEnvelope<T>>
  /** 可选订阅；时钟/成员等 */
  subscribe?(
    params: Record<string, JsonValue>,
    ctx: DataContext,
    onChange: (value: DataEnvelope<T>) => void,
  ): () => void
  cache?: { ttlMs: number; staleWhileRevalidate: boolean }
  requires?: Array<'network' | 'camera' | 'location' | 'storage'>
  privacy: 'public' | 'local'
}
```

内置数据源（V2.0）：

| id | 来源 | 隐私 | 说明 |
|---|---|---|---|
| `clock` | 设备时间 + 时区 | public | 中央时钟，分钟边界推送 |
| `static` | 文档 props | public | 无外部依赖 |
| `members` | workspace | public | 在场/值日 |
| `metric` | 文档或本地计数 | public | 专注分钟、步数等（手动录入） |
| `todo` | 本地文档 | public | checklist 的持久化 |
| `poll` | 现有 `votes.ts` | public | 一人一票 |
| `asset` | IndexedDB / URL | public | 图片元数据与本地 blob |
| `weather` | 可选 HTTP | public | V2.1；需用户配置，失败显示空态 |
| `calendar` | 本地文档 / ICS | local/public | V2.1；先做本地 |

约束：
- 组件 manifest 的 `data` 必须命中注册表。
- `privacy: 'local'` 的数据源永不进入 Transport。
- 任何外部网络数据源必须走 Worker 代理或显式 allowlist；组件内禁止 `fetch`。
- 数据不可用时组件渲染空态，不编造值（AI 也不能）。

### 8.3 文档与同步

```ts
type Op =
  | { kind: 'setTheme'; themeId: string; accent?: string }
  | { kind: 'setDensity'; density: Density }
  | { kind: 'replaceLayout'; layout: LayoutNode }
  | { kind: 'addBlock'; block: BlockInstance; parent: string; order: string }
  | { kind: 'removeBlock'; blockId: string }
  | { kind: 'patchBlock'; blockId: string; patch: Record<string, JsonValue> }
  | { kind: 'moveBlock'; blockId: string; parent: string; order: string }
  | { kind: 'reset'; doc: ScreenDoc }
```

- 每个 op 带 `{ id, screenId, actorId, seq, lamport, at }`。
- 合并：同一路径按 `(lamport, actorId)` 做 LWW；数组顺序用分数索引（字符串，插入不需要重排）。
- 服务端只追加合法 op，定期把 op 压缩成快照（例如每 200 条或每天）。
- 客户端重连：`resume(sinceSeq)` 拉增量；若服务端已压缩，返回完整快照。
- 消息/在场保留为独立 `feed` 事件，最多 200 条、7 天；不属于文档 op。
- `private` 内容不进 op、不进 feed、不进 Transport。

**M1 已落地（组件数据 op，D046 / D055）**：文档 op 仍属 M2 编辑器范围；M1 只为 `todo` / `calendar` 增加了组件数据 op，复用同一批 Transport 与 Room：

```ts
type SyncOp = {
  id: string
  domain: 'todo' | 'calendar'
  entityId: string
  // 只带本次变化的字段；每个字段自带 LWW 戳
  fields: Record<string, { v: string | number | boolean; l: number; t: number; a: string }>
}

type ClientFrame = { kind: 'ops'; ops: SyncOp[] }   // ≤100 条/帧
type ServerFrame = { kind: 'ops'; ops: SyncOp[]; from?: string }
```

- 删除用 `deleted: true` 墓碑字段表达，与其它字段共用 LWW；先删后改不会复活。
- `RoomSnapshot.sync` 保存按域归并后的实体与最近 op id；新端直接拿全量，重连按字段合并并回推本地胜出字段。
- 服务端逐字段校验白名单：`todo` 只允许 listId / text / done / group / due / order / createdAt / deleted；`calendar` 只允许 date / title / allDay / visibility（仅 `space`）/ createdAt / deleted；`album` / `notebook` 不在域内。

### 8.4 持久化

| 数据 | 位置 | 策略 |
|---|---|---|
| 会话令牌 | localStorage（小） | 保持现状 |
| 设备偏好 | localStorage（小） | 保持现状 |
| Workspace / ScreenDoc / OpLog | IndexedDB | 防抖 300ms 写；事务批量 |
| 图片/音频 | IndexedDB blob 或 Cache Storage | LRU，最多 20 MB；先淘汰图片 |
| 日志 | localStorage（20 条） | 保持现状，增加 perf 事件 |
| AI 结果缓存 | 服务端 DO + 内存 | 10 分钟 |

IndexedDB 封装：优先用原生 API（避免新增依赖），提供 `get/put/delete/iterate/estimate`；旧 WebView 用回调式 API 封装 Promise。配额不足时按 `asset → cache → old ops` 顺序清理，并提示用户。

### 8.5 Transport V2

```ts
export interface Transport {
  connect(scope: { workspaceId: string; screenId?: string; cursor?: number }): Promise<void>
  send(frame: ClientFrame): void
  subscribe(handler: (frame: ServerFrame) => void): Unsubscribe
  status(): TransportStatus
  capabilities(): {
    ordered: boolean
    reliable: boolean
    maxPayload: number
    peers: number
  }
  close(): void
}
```

- 新增帧：`op` / `op-ack` / `resume` / `snapshot-v2` / `presence`。
- `CloudTransport` 的 outbox 从「最多 50 条静默丢弃」改为「按 op 确认 + 断线重放」；超过上限时保留未确认 op，丢弃已确认缓存。
- `LocalTransport` 真正实现快照：同浏览器多标签页共享 IndexedDB，BroadcastChannel 只传 op。
- `P2PTransport` 保留，但 V2.0 只作为 Cloud 的加速层，不新增 mesh 逻辑；失败回退 Cloud。

### 8.6 隐私

- 三档可见性保留：`space` / `present` / `private`。
- `private` 只存 `privateStore`，不进 op/feed/Transport/AI 上下文。
- AI 请求只带：空间类型、成员数量、设备视口、主题偏好、可用数据源 id；不带成员姓名、留言原文、设备标识。
- 导出只含公共文档与公共事件；不提供导入（延续 D035），V2 后续再评估。

---

## 9. Android 与鸿蒙打包

### 9.1 目标矩阵

| 设备/系统 | 角色 | 推荐形态 | 关键能力 |
|---|---|---|---|
| Android 8–9 旧机 | 显示端 | Capacitor 壳 + WebView | 常亮、全屏、开机自启、锁任务、离线壳 |
| Android 10–14 | 显示端 | Capacitor 壳 或 PWA + Fully Kiosk | 同上；PWA 作为降级 |
| Android 8+ 手机 | 控制端 | 浏览器 PWA | 扫码、造屏、编辑 |
| HarmonyOS 4 及以下 | 显示端 | Android APK（Capacitor） | 兼容层可运行；需实测 WebView |
| HarmonyOS NEXT | 显示端 | ArkTS `Web` 壳 | 全屏、常亮、离线 rawfile、AppGallery 分发 |
| 桌面 | 双端 | 浏览器 | 开发/演示 |

### 9.2 三种 Android 方案对比

| 维度 | TWA | Capacitor | 自定义 WebView 壳 |
|---|---|---|---|
| 本质 | Chrome 自定义标签 + 全屏 | WebView + 原生插件 | 自己写 Activity + WebView |
| 安装包 | 很小（无内置资源） | 中（含 Web 资源与插件） | 小 |
| 首次可用 | 需网络/Chrome | 可内置离线资源 | 可内置离线资源 |
| 常亮/全屏 | 受 Chrome 限制 | 原生插件可保证 | 可保证 |
| 开机自启 | 不支持 | 支持 | 支持 |
| 锁任务/Kiosk | 不支持 | 支持 | 支持 |
| 系统要求 | 必须有 Chrome | Android 8+ WebView | Android 8+ WebView |
| 更新 | 即时（Web） | 需发版（可远端更新 Web 资源） | 需发版 |
| 维护成本 | 低 | 中 | 高 |
| 适合 | 控制端轻安装、演示 | 显示端专用机 | 仅当 Capacitor 不满足时 |

**推荐**：

1. **显示端主路线：Capacitor**。它能把「常亮、全屏沉浸、开机自启、锁任务、方向锁定、亮度」做成原生插件，解决 Web 在旧机上最不稳定的部分；Web 资源随包内置，首屏不依赖网络。
2. **控制端：浏览器 PWA**，不打包；需要「像 App」时可选 TWA。
3. **TWA 不作为显示端主方案**：没有 kiosk / 开机自启，旧机 Chrome 版本不可控，离线首装体验差。
4. **自定义 WebView 壳不推荐**：省下的几 MB 不值得长期维护 Activity 生命周期、权限、WebView 兼容与安全更新。
5. **过渡期**：不打包，继续用 PWA + Fully Kiosk Browser；这条路径已在 v1 验证，必须先保证它仍然可用。

### 9.3 Capacitor 原生能力清单

| 能力 | 用途 | 实现 |
|---|---|---|
| Keep Awake | 屏幕常亮 | `@capacitor-community/keep-awake` 或自写插件 |
| StatusBar / NavigationBar | 全屏沉浸 | 官方插件 |
| Screen Orientation | 锁定横/竖屏 | 官方插件 |
| App | 开机自启、返回键、后台 | 自写 BroadcastReceiver |
| Kiosk / Lock Task | 防退出 | 自写 DeviceAdmin/锁任务 |
| Filesystem | 本地图片/导出 | 官方插件 |
| Network | 网络状态 | 官方插件 |
| Preferences | 设备设置 | 官方插件 |
| Brightness | 静默/夜间亮度 | 自写插件 |

构建约束：
- `minSdkVersion 26`（Android 8.0），`targetSdkVersion` 跟随当年 Play 要求。
- WebView 兼容：Vite `build.target = 'es2017'`；避免 `Array.prototype.at`、`structuredClone`、`Object.groupBy`；`crypto.randomUUID` 已有 fallback。
- 资源更新：Web 资源内置 + 启动时比对远端声明的最低支持版本，只提示更新、不下载可执行代码（D061）。
- 体积：**APK ≤ 12 MB**（按单 ABI 分包统计，D056 / D060）；Web 资源 gzip 后 ≤ 1 MB。

M3 落地实现（2026-12-15）：
- 壳工程在 `android/`，`applicationId` = Capacitor `appId` = `com.chadbi.thirdscreen`；`webDir` 指向 `dist`，`cap copy` 把内核同步到 `android/app/src/main/assets/public`（不入库）。
- 原生能力收敛到一个插件 `ScreenShell`（`ScreenShellPlugin.java` + `ShellController.java` + `ShellSettings.java`）：常亮（`FLAG_KEEP_SCREEN_ON`）、沉浸式全屏（`WindowInsetsControllerCompat`）、屏幕固定（`startLockTask`，非 device owner 如实返回未生效）、开机自启（`BootReceiver`）、返回键拦截（`OnBackPressedCallback`）。Web 侧只经 `src/platform/native.ts` 调用，桥缺失时全部走 Web 降级。
- 显示端入口不跳 `/display`：App 内 `src/platform/route.ts` 直接把壳标记判定为显示端，避免 WebView 离线重载请求不存在的静态路径；`IS_DISPLAY` 与路由共用同一判定，保证 `private` 内容不进屏端。
- 构建：`pnpm build:android`（release，签名材料走环境变量或未入库的 `android/keystore.properties`）、`pnpm build:android:debug`、`pnpm check:android`（appId / 版本换算 / ABI / 权限 / 备份契约）。CI 的 android job 在 `ubuntu-latest` 上构建 debug APK 并上传 artifact；因 Capacitor 8 的 Android 库以 Java 21 源级编译、CLI 要求 Node ≥ 22，该 job 用 JDK 21 + Node 22，web 三个 job 仍为 Node 20。
- 锁 Capacitor 8（compileSdk 36）而不是 9：9 的 androidx 依赖要求 compileSdk 37，而 SDK 仓库里最高只有 36（CI 实测装不上），壳需要的插件 API 在 8 上完全够用。

### 9.4 鸿蒙路径

| 方案 | 适用 | 取舍 |
|---|---|---|
| **ArkTS `Web` 壳（推荐）** | HarmonyOS NEXT | 复用全部 Web 内核；原生侧只做全屏、常亮、启动、离线资源、返回键；维护成本低 |
| Android APK 兼容层 | HarmonyOS 4 及以下 | 直接复用 Capacitor 包；NEXT 不适用，不能作为长期方案 |
| ArkUI 原生重写 | 极少数高性能场景 | 成本高、双端逻辑分叉；V2 不做 |
| uni-app/Taro 跨端 | 不采用 | 多一层抽象，包体与调试成本增加，收益不明确 |

ArkTS 壳的关键点：
- `Web({ src: $rawfile('index.html'), controller })` 或本地 HTTP 服务；离线资源放 `rawfile`。
- 原生能力：`@ohos.window` 全屏/常亮、`@ohos.app.ability` 启动、`@ohos.net.connection` 网络状态。
- 兼容性：ArkWeb 与 Chromium 有差异，必须实测 IndexedDB、BroadcastChannel、Service Worker、WebRTC；不支持的能力降级为「云端 + 本地缓存」。
- 分发：AppGallery；需要软著/隐私政策；企业内测可先走内部签名。
- 不建议在鸿蒙上依赖 Service Worker 做离线，优先把 Web 资源打进 rawfile。

### 9.5 PWA 物料补齐

- 图标：192×192、512×512 PNG，maskable；保留 SVG 作为矢量。**M1 已落地**：`public/icons/icon-192.png`、`icon-512.png`、`icon-maskable-512.png`，由 `scripts/generate-icons.mjs` 生成。
- `manifest`：`display: standalone`、`orientation: any`（控制端）/ `portrait` 或 `landscape`（显示端按构建变体）、`screenshots`、`categories`。M1 已补 `id` / `categories` / `display_override`，`screenshots` 与分变体留到 M3。
- Service Worker：构建时生成 precache manifest（Vite 插件或手写脚本），缓存所有 hash chunk；`CACHE` 名带版本；导航请求 network-first，静态资源 cache-first。M1 先手写 `public/sw.js` 预缓存应用壳与图标，hash chunk 仍走运行时缓存。
- 安装引导：仅保留 Android Chrome 的 `beforeinstallprompt`；按 D038 不做 iOS，不写 iOS 安装引导。
- 安全：HTTPS、CSP（禁止 `unsafe-eval`；AI 不返回 HTML）、`frame-ancestors`、`Referrer-Policy`。

---

## 10. 性能预算与落地手段

### 10.1 预算

| 指标 | 预算 | 当前基线 | 说明 |
|---|---:|---:|---|
| 显示端首屏 JS（gzip） | ≤ 110 KB | 127.5 KB（全站） | 路由拆分后显示端应更小 |
| 控制端首屏 JS（gzip） | ≤ 160 KB | 127.5 KB | 编辑器/预览按需加载 |
| 共享 vendor（React+Zustand） | ≤ 55 KB | 未拆 | 单独 chunk |
| `core` manifest 全集 | ≤ 25 KB | 无 | 12 个组件 |
| 单 widget renderer | ≤ 8 KB | 无 | 独立 chunk |
| AI 编辑器 chunk | ≤ 35 KB | 无 | 仅控制端懒加载 |
| CSS（显示端） | ≤ 12 KB | 4.59 KB | 令牌 + 布局 |
| 首次加载总传输 | ≤ 250 KB | 132.6 KB | 含 HTML/CSS/JS/图标 |
| 低端机 FCP | ≤ 1.8s | 生产 Lighthouse 1.1s | 4G + 4× CPU 节流 |
| 低端机 TTI | ≤ 4.0s | 未测 | Moto G4 级别 |
| 二次打开 | ≤ 1.5s | 未测 | SW + IndexedDB |
| 稳态帧率 | ≥ 30 fps | 未测 | 低配 ≥ 24 fps |
| 长任务 | 首屏后 0 个 > 50ms | 未测 | PerformanceObserver |
| 显示端 JS 堆 | ≤ 80 MB | 未测 | 30 分钟稳定 |
| DOM 节点 | ≤ 1,200 | 未测 | 单屏 |
| 2 小时内存增长 | ≤ 10 MB | 未测 | 常亮场景 |
| 同步延迟 P95 | ≤ 500ms | 184ms（云端实测） | 同区域 |
| AI P50 / P95 | ≤ 8s / ≤ 20s | 供应商 6–45s | 不含排队 |
| AI 缓存命中 | ≤ 200ms | 未测 | 10 分钟 TTL |

### 10.2 落地手段

**加载**

- 路由级 code splitting：`display` / `home` / `editor` / `settings` 各自 chunk；显示端不加载编辑器与 AI。
- 组件 renderer 懒加载；首屏只预加载当前文档用到的组件，空闲时 `requestIdleCallback` 预取高频组件。
- manifest 与 renderer 分离；显示端只加载当前文档所需的 manifest（按需），AI/编辑器才加载全量 catalog。
- 禁止 barrel file；`import { x } from '../widgets'` 改为直接路径。
- 预连接 Worker 域名；`modulepreload` 关键 chunk；HTML 内联主题色避免闪白。

**渲染**

- 中央时钟：单一 `clockSource`，在分钟边界通知；所有时间组件订阅同一个值，禁止各自 `setInterval`。
- 主题切换只改根 `data-theme`，不触发 React 树重渲染。
- `BlockFrame` 用 `React.memo`，props 为稳定引用；表格/list 使用稳定 id 与分数索引。
- 布局用 CSS grid/flex；不使用 JS 计算每个块的位置。
- 长列表（> 30 项）窗口化；固定行高，手写轻量虚拟列表，避免引入大库。
- `content-visibility: auto` 用于屏幕外的次要区域（需 `@supports`）。
- 图片：`loading="lazy"`、`decoding="async"`、`fetchpriority`、`srcset`、最大边限制；单屏最多 1 张 hero 图。
- 动画只动 `opacity/transform`；低配关闭。

**数据与持久化**

- 文档写 IndexedDB 防抖 300ms，批量事务；禁止每个事件同步 `JSON.stringify` 全量 localStorage。
- 快照压缩：op log 超过阈值后生成新快照，删除旧 op。
- 数据源缓存分级：内存 LRU（最近 20 条）+ IndexedDB（TTL）；页面隐藏时暂停轮询。
- 网络请求 abort：路由切换/组件卸载时取消。
- 图片 blob 用 `URL.createObjectURL`，卸载时 `revokeObjectURL`。

**旧机兼容**

- Vite `build.target = 'es2017'`；`@vitejs/plugin-legacy` 只在必要时启用（会增加体积，先不用）。
- `100dvh` 用 `@supports` 回退 `100vh`；`min()/max()` 提供 `calc` 回退；容器查询用 `ResizeObserver` 回退。
- 避免 `backdrop-filter`、`filter: blur`、大阴影、`will-change` 滥用。
- Wake Lock 不可用时提示 Fully Kiosk；Capacitor 壳用原生常亮。
- 构建产物做一次 Android 8 WebView 冒烟：首屏、主题、图片、长列表、WebSocket。

### 10.3 测量与 CI 护栏

| 工具 | 用途 | 门禁 |
|---|---|---|
| `scripts/check-budget.mjs` | 读取 `dist`，按 gzip 检查 chunk | PR 超过预算失败 |
| Lighthouse CI | 移动端 FCP/LCP/TBT/CLS | 性能 ≥ 90，TBT ≤ 200ms |
| Playwright + CDP | `Performance.getMetrics`、长任务、FPS 采样 | 显示端 30s 稳态 ≥ 30fps |
| 自写 FPS 采样器 | `requestAnimationFrame` 统计 | 低配 ≥ 24fps |
| `PerformanceObserver('longtask')` | 首屏后长任务 | 0 个 > 50ms |
| Android 真机 | 2 小时常亮、内存、温度 | 无崩溃，内存增长 ≤ 10MB |
| 包体 diff | PR 对比 base | 单 PR JS 增长 > 10KB 需说明 |

CI 目前不存在（`TODO.md` 未勾选）。Phase 0 先建最小流水线：install → lint → typecheck → test → build → budget；E2E 可以夜间跑，避免 PR 过长。

---

## 11. 分阶段实施计划

> 原则：每个阶段都能独立合并、独立回滚；先契约后 UI，先显示端后编辑器，先 Web 后原生。**本轮只出文档，以下为后续执行计划。**

### Phase 0 · 基线与护栏

| 项 | 内容 |
|---|---|
| 目标 | 冻结基线，建立性能与兼容护栏，防止重构期间回退 |
| 新增 | `scripts/check-budget.mjs`、`.github/workflows/ci.yml`、`tests/perf/display.spec.ts`、`playwright.perf.config.ts` |
| 修改 | `package.json` 增加 `test:perf`、`check:budget`；`docs/TESTING.md` 补性能门禁 |
| 风险 | CI 环境噪声导致 FPS 不稳定；预算过严阻塞开发 |
| 测试 | 预算脚本对超限 fixture 必须失败；Lighthouse 基线记录；显示端 30s FPS 基线 |
| 退出 | 主干每次 PR 自动跑 lint/typecheck/test/build/budget；性能基线入库 |

### Phase 1 · 契约与注册表（不动 UI）

| 项 | 内容 |
|---|---|
| 目标 | 建立 V2 文档模型、布局模型、manifest 注册表、主题注册表；v1 仍可运行 |
| 新增 | `src/core/spec/{types,doc,migrate,ops}.ts`、`src/core/layout/{schema,validate,presets}.ts`、`src/core/widgets/{manifest,manifests}.ts`、`src/core/theme/{themes,contrast}.ts`、`src/widgets/*/manifest.ts`（先迁 M1 首批与保留回归组件，其余按 Q011 补齐） |
| 修改 | `src/core/model.ts`（标记 deprecated）、`src/core/schema.ts`（委托 V2）、`src/core/tokens.ts`、`src/core/templates.ts`（转 preset） |
| 风险 | 模型设计过度；v1/v2 双模型漂移 |
| 测试 | manifest 自身校验；v1→v2 迁移 golden；布局约束（深度/节点/region/成本）；主题对比度全组合；AI 白名单与通用校验分离 |
| 退出 | 任意合法 v1 `ScreenSpec` 可迁移为 v2 `ScreenDoc`；`validateDoc` 单测覆盖 6 层错误 |

### Phase 2 · 布局引擎与组件迁移

| 项 | 内容 |
|---|---|
| 目标 | 用注册表 + 布局引擎替换四槽硬编码；8 个旧组件迁移，新增 4 个核心组件 |
| 新增 | `src/renderer/{DisplayShell,LayoutRenderer,BlockHost,BlockFrame}.tsx`、`src/renderer/layout.css`、`src/widgets/registry.ts`、各组件 `renderer.tsx` |
| 修改 | `src/renderer/SlotLayout.tsx`（保留为 `classic` 预设或删除）、`WidgetHost.tsx`（迁移后删除）、`src/index.css`、`src/styles/tokens.css` |
| 风险 | 视觉回归；旧 WebView CSS 不兼容；组件 chunk 过多导致请求数上升 |
| 测试 | 720×1280 / 1280×720 / 1024×768 / 360×800 / 1920×1080 五视口；20 份 DSL fixture；未知组件占位；低配静态；单 block 错误不拖垮整屏 |
| 退出 | 显示端不再 import `SlotLayout` / `WidgetHost`；新增组件只需加 manifest + renderer |

### Phase 3 · 状态、数据与持久化

| 项 | 内容 |
|---|---|
| 目标 | 拆 store；引入 DataSourceRegistry、IndexedDB、op log；修复 LWW 与事件上限 |
| 新增 | `src/stores/{workspace,doc,sync,data,runtime,editor,private}Store.ts`、`src/data/sources/*`、`src/data/registry.ts`、`src/data/persist/{idb,migrate}.ts`、`src/core/spec/ops.ts` 的合并逻辑 |
| 修改 | `src/stores/spaceStore.ts`（迁移后删除）、`src/stores/deviceStore.ts`、`src/transport/{types,local,cloud,negotiator}.ts`、`src/core/room.ts` |
| 风险 | 迁移丢数据；IndexedDB 旧 WebView 兼容；私有内容泄漏 |
| 测试 | v1 localStorage 快照迁移；并发 op 合并（lamport/actorId）；重连 resume；`private` 不进 Transport；IndexedDB 配额清理；2 小时写放大 |
| 退出 | 所有写路径不再同步全量 localStorage；op log 可压缩；`spaceStore` 删除 |

### Phase 4 · 控制端与编辑器

| 项 | 内容 |
|---|---|
| 目标 | 应用库 + 造屏 + 预览 + 微调 + 设置；替换 469 行单页 |
| 新增 | `src/app/router.tsx`、`src/pages/home/*`、`src/pages/editor/*`、`src/pages/display/*`、`src/pages/settings/*`、`src/pages/gallery/*` |
| 修改 | `src/app/App.tsx`、`src/pages/ControlPage.tsx`（拆分后删除）、`AiPanel.tsx`、`TodayPanel.tsx`、`CloudPanel.tsx`、`VotePanel.tsx` |
| 风险 | 范围膨胀成低代码编辑器；移动端信息密度失控 |
| 测试 | 360px 单列不溢出；创建→预览→应用→撤销；模板/预设切换保留成员与规则；多屏切换；离线打开应用库 |
| 退出 | 首屏只有「说一句话 / 选预设 / 打开最近」；主要操作单手可达 |

### Phase 5 · DSL 与 AI 编译

| 项 | 内容 |
|---|---|
| 目标 | catalog 驱动的 prompt、DSL 校验、确定性编译器、patch 修改、版本化 API |
| 新增 | `src/ai/{catalog,dsl,compiler,patch,policy}.ts`、`worker/ai/{provider,compile}.ts`、`worker/router.ts`、`/api/v2/compile` |
| 修改 | `src/ai/{prompt,validate,intent,types}.ts`、`worker/index.ts`、`worker/room.ts`、`worker/ai.ts`、`src/transport/api.ts` |
| 风险 | 模型延迟与成本；结构化输出供应商差异；prompt 变长导致质量下降 |
| 测试 | 60 条回归（结构/人工/拒绝类）；非法 JSON/未知组件/未知数据源/对比度/private；patch 不丢内容；缓存与配额；P95 延迟 |
| 退出 | 新增组件无需改 prompt；AI 结果 100% 经 DSL 校验；失败不白屏 |

> 状态（2026-12-15）：在线 AI 链路已切到 DSL v2：build 输出 `ScreenDoc` 草稿，modify 输出受限 patch，Worker 与房间只接收通过六层校验的文档；控制端为「生成预览 → 确认应用」，失败展示字段级原因与 6 个 M1 场景模板。回归见 `tests/prompts/RESULTS.md`。

### Phase 6 · Android 与鸿蒙

| 项 | 内容 |
|---|---|
| 目标 | 显示端专用壳；PWA 物料补齐；鸿蒙 ArkTS 壳 |
| 新增 | `android/`（Capacitor 工程）、`harmony/`（ArkTS 工程）、`scripts/build-android.sh`、`scripts/build-harmony.sh`、`public/icons/*.png` |
| 修改 | `public/manifest.webmanifest`、`public/sw.js`、`index.html`、`vite.config.ts`、`.gitignore` |
| 风险 | WebView 碎片化；签名/商店审核；仓库体积；插件安全 |
| 测试 | Android 8/10/14 真机；HarmonyOS 4 APK / NEXT ArkTS；开机自启；锁任务；断网首开；2 小时常亮；FPS/内存 |
| 退出 | 旧机可安装并常亮运行；PWA 仍可作为降级；不上传构建产物 |

### Phase 7 · 清理与收口

| 项 | 内容 |
|---|---|
| 目标 | 删除 v1 死代码与未使用字段；文档与实现对齐 |
| 修改 | 删除 `SlotLayout` / `WidgetHost` / `spaceStore` / v1 `templates` / `WIDGET_TYPES`；清理 `Mode.lifecycle`、`meta.refresh` 等；更新 `ARCHITECTURE.md`、`DECISIONS.md`、`TODO.md`、`CHANGELOG.md` |
| 风险 | 误删仍被引用的代码；旧快照无法打开 |
| 测试 | 全量单测/E2E/prompt/perf；旧快照迁移；`rg` 确认无引用 |
| 退出 | 代码中不存在「新增场景要改五处」的路径；文档不再声称未实现的能力 |

### 11.1 文件级改动范围（汇总）

| 阶段 | 新增（主要） | 修改（主要） | 删除（阶段 7） |
|---|---|---|---|
| 0 | `scripts/check-budget.mjs`、`.github/workflows/ci.yml`、`tests/perf/*` | `package.json`、`docs/TESTING.md` | 无 |
| 1 | `src/core/spec/*`、`src/core/layout/*`、`src/core/widgets/*`、`src/core/theme/*`、`src/widgets/*/manifest.ts` | `src/core/model.ts`、`schema.ts`、`tokens.ts`、`templates.ts` | 无 |
| 2 | `src/renderer/{DisplayShell,LayoutRenderer,BlockHost,BlockFrame}.tsx`、`src/widgets/registry.ts`、`src/widgets/*/renderer.tsx` | `src/index.css`、`src/styles/*` | `SlotLayout.tsx`、`WidgetHost.tsx` |
| 3 | `src/stores/*Store.ts`（7 个）、`src/data/*`、`src/core/spec/ops.ts` | `transport/*`、`core/room.ts`、`deviceStore.ts` | `spaceStore.ts` |
| 4 | `src/app/router.tsx`、`src/pages/{home,editor,display,settings,gallery}/*` | `App.tsx`、`AiPanel.tsx`、`TodayPanel.tsx`、`CloudPanel.tsx` | `ControlPage.tsx` |
| 5 | `src/ai/{catalog,dsl,compiler,patch,policy}.ts`、`worker/ai/*`、`worker/router.ts` | `src/ai/{prompt,validate,intent,types}.ts`、`worker/{index,room,ai}.ts`、`transport/api.ts` | `src/ai/mock.ts`（保留测试副本） |
| 6 | `android/*`、`harmony/*`、`public/icons/*` | `manifest.webmanifest`、`sw.js`、`index.html`、`vite.config.ts` | 无 |
| 7 | 无 | 文档 | v1 死代码与未使用字段 |

### 11.2 迁移与兼容策略

1. **双读单写**：Phase 1–3 同时支持 v1 `ScreenSpec` 与 v2 `ScreenDoc`；读取旧快照时迁移，写入只写 v2。
2. **版本化 API**：`/api/v2/*` 与旧 `/api/*` 并行；旧客户端至少保持一个发布周期可用。
3. **快照迁移**：启动时检测 `version`，执行 `migrateV1`；迁移前导出备份到 IndexedDB；失败回退到「今天」，不白屏。
4. **组件版本**：旧 `widgetVersion` 由 manifest 迁移函数处理；无迁移函数时按默认值补齐并标记 `degraded`。
5. **回滚**：Phase 1–5 用构建期开关 `V2_ENGINE=0/1` 控制；线上出问题切回 v1 渲染器，不丢数据。
6. **删除门槛**：v2 连续两个发布周期无 P0/P1，且 v1 快照迁移覆盖率 100%，才进入 Phase 7 删除。

### 11.3 风险登记

| 风险 | 影响 | 概率 | 对策 |
|---|---|---|---|
| 平台化变成低代码编辑器，范围失控 | 高 | 中 | 锁死 12 组件 + 5 布局预设；不做自由画布/插件市场 |
| DSL 过于自由，AI 生成质量下降 | 高 | 中 | 布局白名单 + 成本预算 + 确定性编译器 + 60 条回归 |
| 旧 WebView 不支持新 CSS/JS | 高 | 高 | `es2017`、`@supports` 回退、真机冒烟、Capacitor 兜底 |
| 重构期间数据丢失 | 高 | 中 | 双读单写、迁移前备份、golden 快照、回滚开关 |
| 包体因注册表/zod 膨胀 | 中 | 高 | 路由拆分、manifest 按需、预算 CI、单测体积检查 |
| 多端同步冲突 | 中 | 中 | op log + LWW + 分数索引；先做单写者，再开放并发编辑 |
| P2P 复杂度拖慢主线 | 中 | 中 | V2.0 冻结 P2P 扩展；Cloud/Local 为主；P2P 只做加速层 |
| 原生壳维护成本 | 中 | 中 | 只做显示端；薄壳；插件最小集；不承诺 iOS |
| 鸿蒙 NEXT 能力差异 | 中 | 中 | ArkTS Web 壳；离线资源内置；逐项实测；不依赖 SW |
| 文档再次领先于实现 | 中 | 高 | 每阶段更新 `DECISIONS.md` 状态；未实现的能力标注「拟议」 |

### 11.4 测试点（按层）

| 层 | 必测 |
|---|---|
| 契约 | manifest 合法性、props strict、主题对比度、布局约束、v1→v2 迁移 |
| 渲染 | 5 视口不溢出、未知组件、单块错误、低配静态、主题切换、长列表 |
| 数据 | 数据源空态/过期/错误、私有数据不出本机、IndexedDB 配额 |
| 同步 | 并发 op 合并、重连 resume、断网最后一帧、重复 op 去重 |
| AI | 60 条回归、非法输出修复、patch 不丢内容、缓存/配额/超时 |
| 性能 | 首屏、TTI、FPS、长任务、内存、2 小时常亮 |
| 设备 | Android 8/10/14、HarmonyOS 4/NEXT、桌面、720×1280、1280×720、1024×768 |
| 安全 | `private` 全链路、AI 上下文脱敏、CSP、导出不含私有内容 |

---

## 12. 拟议决策（待确认）

> `D037–D044` 已在 `DECISIONS.md` 记录为正式决策。
> **编号规则**：`DECISIONS.md` 的 `D0xx` 是正式决策唯一编号；本节的细化建议改用 `A01–A09`，避免与已落库的 `D045–D065` 撞车（原 D045–D053 已重编号）。确认后再按顺序转为正式决策。
> 其中打包路线已在 2026-12-15 拍板：见 `DECISIONS.md` **D056（Capacitor）/ D057（ArkTS `Web` 壳）**，正文第 9 节即其落地细化。

| ID | 拟议 | 理由 | 被放弃的方案 |
|---|---|---|---|
| A01 | 组件采用 manifest + renderer 双注册表（细化 D041） | 校验/AI/Worker 与 React 解耦；新增组件只加文件 | 继续用 8 类型联合 + switch |
| A02 | 布局采用受约束 DSL（stack/grid/region/block/spacer + 12 列栅格，细化 D041） | 覆盖多场景且不开放自由坐标；可校验、可降级 | 自由画布 / 继续四槽 |
| A03 | AI 只输出 DSL，确定性编译器补齐 | 降低模型方差；新增组件不改 prompt | 模型直接输出完整 schema |
| A04 | 通用校验与 AI 策略分离 | 修复「手动屏也被 AI 白名单限制」 | 继续共用 `safeParseAiSpec` |
| A05 | 状态拆 7 个 store + IndexedDB + op log | 解决 832 行上帝对象与 localStorage 写放大 | 继续单 store + localStorage |
| A06 | ~~显示端打包路线~~ → **已转为正式决策 D056 / D057** | 旧机需要常亮/全屏/自启/锁任务；鸿蒙 NEXT 不能跑 APK | TWA 主方案 / 原生重写 |
| A07 | V2.0 冻结 P2P 扩展，Cloud/Local 为主 | 降低主线风险；P2P 已可用，不需要重写 | 继续扩展 mesh/TURN |
| A08 | 建立构建期性能预算与 CI 门禁（细化 D042） | 平台化最容易回退的是包体与帧率 | 只写文档不设门禁 |
| A09 | v1 快照双读单写，两个发布周期后删除 v1 | 避免迁移期数据丢失 | 一次性硬切 |

---

## 13. 待确认问题

1. **V2.0 组件范围**：M1 首批 6 个 + 5 个 v1 回归 + `qr` 是否足够？M2 是否优先 `progress` / `chat` / `voice` / `whiteboard`？
2. **多屏**：V2.0 是否支持一个空间多块屏，还是先保持单屏、只做应用库？
3. **外部数据源**：天气/日历/物流是否进入 V2.1？如果进入，是否接受「用户自行配置 API」？
4. **P2P**：V2.0 是否保留 P2P 作为默认加速层，还是默认关闭、仅实验开关？
5. **鸿蒙优先级**：已定（D057 / D062）——ArkTS `Web` 壳，与 Android 同期验证、Android 先封版。
6. **AI 供应商**：是否支持结构化输出/流式？当前供应商是否可用 JSON schema 模式？
7. **分发**：已定（D063）——M3 只侧载，应用市场上架为可选项；签名与账号仍在筹备。
8. **设计令牌**：密度三档与 8 个主题是否符合预期？是否需要品牌色/自定义主题？
9. **删除范围**：`scoring/scheduler/today` 是保留为宿舍场景包，还是彻底删除？

---

## 14. 附录

### 14.1 审计证据（关键位置）

| 结论 | 证据 |
|---|---|
| 四槽写死 | `src/core/model.ts:19-20`、`src/renderer/SlotLayout.tsx:25`、`src/core/schema.ts:209-214` |
| 8 组件写死 | `src/core/model.ts:22-32`、`src/ai/types.ts:5`、`src/renderer/WidgetHost.tsx:18-34`、`src/ai/prompt.ts:23-31` |
| 通用校验被 AI 白名单绑架 | `worker/room.ts:146-156` 调用 `safeParseAiSpec` |
| 无 DataSourceRegistry | `rg "DataSource"` 在 `src/` 无命中 |
| 上帝 store | `src/stores/spaceStore.ts` 832 行；12 处 `persist()` 调用 |
| 同步写 localStorage | `src/stores/spaceStore.ts:143-146`、调用点 238/316/357/375/418/441/468/494/576/617/719/754 |
| 无 LWW/Lamport | `src/core/room.ts:136-145` 仅按到达顺序归并；`rg "lamport"` 无命中 |
| 事件上限 50 | `src/core/room.ts:4` |
| 未真正消费字段 | `meta.refresh` / `meta.tone` / `Mode.lifecycle` / `Space.theme` / `ScreenRef.orientation` / `sharePresence` 仅有赋值或 seed 复制，无真实消费方 |
| Clock 独立定时器 | `src/widgets/ClockWidget.tsx:20-25` |
| Countdown 独立定时器 | `src/widgets/CountdownWidget.tsx:29-34` |
| 定时器分散 | `src/pages/DisplayPage.tsx:39-51` |
| PWA 图标缺失 | `public/manifest.webmanifest:12-25` 只有 SVG |
| 无 CI | `TODO.md:31` 未勾选 |

### 14.2 复现基线

```bash
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
pnpm build
# 记录 dist/assets/*.js、*.css 的 gzip 体积
```

### 14.3 术语

| 术语 | 含义 |
|---|---|
| DSL | 受约束的屏幕描述 JSON，不是 HTML/CSS |
| Manifest | 组件契约，纯 TS，可被 Worker 引用 |
| Renderer | 组件的 React 实现，浏览器懒加载 |
| Preset | 一份可直接使用的 DSL + 推荐数据源 + 引导 |
| perfTier | `high / mid / low` 性能档，决定动画/刷新/列数 |
| Op | 文档操作，带 lamport 与 actorId，可合并、可重放 |
| Catalog | 从 manifest 生成的 AI 组件目录，按 prompt 检索 |

---

## 15. 结论

1. **不要先加组件**。先把「四槽 + 8 类型 + 手写 prompt + switch」这四处硬编码换成注册表与 DSL，否则组件越多，维护成本越高。
2. **不要先做原生 App**。Web 内核、布局、DSL、数据层稳定后，Capacitor/ArkTS 只是薄壳；反过来会锁死 Web 架构。
3. **不要继续扩 `spaceStore`**。832 行 + 每事件全量 localStorage 是旧机卡顿的根因，先拆 store 与换 IndexedDB。
4. **不要声称未实现的能力**。当前文档里的 `DataSourceRegistry` 与 LWW 都不存在；V2 文档与实现必须同步。
5. **推荐落地顺序**：Phase 0 护栏 → Phase 1 契约 → Phase 2 渲染 → Phase 3 状态/数据 → Phase 4 编辑器 → Phase 5 AI → Phase 6 打包 → Phase 7 清理。每个阶段都可独立回滚，P2P 冻结为可选加速层。
