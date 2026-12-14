# v1.x P2P 传输 Spec

> Status: ALIGNED（待用户评审，评审通过后进入 dev-plan）
> Author: 项目组
> Last updated: 2026-12-14

## Background

PRODUCT.md 早已把「局域网」列为既定三种传输之一（同一 WiFi 且已配对 → 断网仍同步、延迟最低），ARCHITECTURE.md 第 3/5 节也预留了 `P2PTransport` 与 DataChannel 拓扑。但 v0.6 时 D031 将完整 P2P 搁置，只交付了能力探测与心跳降级，`src/transport/` 下至今没有 `p2p.ts`，协商实际是 `Local → Cloud`，缺中间一段。

本次解除 D031，补齐 `P2PTransport`：同 WiFi 下已配对的端经现有 Room WebSocket 交换一次信令，建立 WebRTC DataChannel 后关闭 Cloud 连接，事件直连；断网后已配对端继续同步，联网恢复自动对齐。不引入新基础设施、不引入公共信令服务。

## In scope

- 新增 `P2PTransport`，实现与 `CloudTransport` / `LocalTransport` 同一 `Transport` 接口（架构红线 3）。
- 信令复用现有 `Room` Durable Object 的 WebSocket：协议扩展 `signal` / `peers` / `peer-join` / `peer-leave` 帧；Worker 只按目标 peer 定向转发，不解析 SDP 内容、不持久化、不过 AI 白名单。
- 数据面采用 **Mesh 全连接，上限 4 端**：每端与空间内其他在线端各建一条 `RTCDataChannel`，发送事件时广播给所有对端，接收侧复用 `core/room.ts` 的 `reduceRoom`（按 `event.id` 去重）合并。
- 传输协商改为 `Local → P2P → Cloud`：有云端会话时先尝试 P2P；P2P 协商成功且至少一条 DataChannel 打通后，关闭 Cloud WebSocket，事件只走 P2P；协商失败或全断自动回退 Cloud，功能不中断。业务层仍只感知一个 active transport，不判断具体实现。
- 端能力探测扩展：`RTCPeerConnection` 不可用的设备（沿用 v0.6 的 `deviceStore`）跳过 P2P，直接用 Cloud。
- 断网行为：已配对端在 Cloud 断开后靠 DataChannel 继续同步；最后一帧由现有 localStorage 快照保留；断网期间无法新加入端、无法云端持久化、无法新 AI 生成（AI 回退 D028 的 `buildTodaySpec` 或上一版，不白屏）。
- 联网恢复：检测到 Cloud 可达后重新连接拉取最新 `snapshot` 对齐状态，再重建 mesh（若有对端在线）或保持 Cloud；断线期间 P2P outbox 的事件按 id 去重补发，不丢不重。
- 隐私：`private` 事件在 P2P 发送前复用 `isShareableEvent` 过滤，永不下发显示端，与 Cloud 路径策略一致。
- 控制端可见：页脚当前传输方式在 P2P 激活时显示「局域网」（v0.9 已有版本+传输方式显示，扩展取值）。
- 测试：单测覆盖 `P2PTransport` 状态机（connecting / online / degraded / offline）、协商与降级；E2E 覆盖双端 P2P 同步、断网、恢复、协商失败回退 Cloud。
- 决策同步：`docs/DECISIONS.md` 新增 D036，D031 标记已解除；待决事项 Q005 关闭。

## Out of scope

- 完全离线信令（二维码 / 手动粘贴 SDP）：断网后不支持新端配对，仅已配对端继续同步。
- TURN 中继服务器：不配 TURN，仅用公共 STUN（`stun:stun.l.google.com:19302`）。同 WiFi 下 host 候选直连即可；跨网场景不承诺 P2P，走 Cloud。
- 超过 4 端的 mesh：第 5 个端起只连 Cloud，不参与 P2P。
- 多屏联动（Q002）、断线全量 ICE 重协商优化、数据通道加密的额外密钥管理（WebRTC 默认 DTLS 已加密）。
- 实体 Android 8 双机 P2P 长稳实测（仍受无实体设备限制，并入设备矩阵已知问题）。
- 导入功能、CI 流水线、真实空间试用（与 P2P 无关，沿用 RELEASE 已知问题）。

## Assumptions

- 信令必须在已鉴权（有效空间令牌）的 WebSocket 连接间转发；Worker 不接受未鉴权连接的 `signal` 帧。
- Mesh 模式无权威中心，状态合并完全依赖现有 LWW + 事件 id 去重；不引入新的合并算法。
- P2P 激活期间不经过 Worker，因此 Worker 的 `seen` 去重与 AI 白名单校验对 P2P 通道不生效——客户端发送前必须自行做 `isShareableEvent` 过滤与 zod 校验（复用现有纯函数，不新写校验逻辑）。
- 协商期间 Cloud WebSocket 保持连接（用于信令 + 初始 snapshot）；mesh 打通后关闭。协商超时阈值定为 8 秒无 DataChannel open → 判定失败回退 Cloud。
- STUN 服务器在国内网络可能不可达，但同 WiFi 下 host 候选不依赖 STUN；E2E 在 localhost 走 loopback，必通。生产若 host 候选失败（极端 AP 隔离），回退 Cloud，不影响功能。
- 不修改 `Transport` 接口签名；协商切换逻辑封装在传输层内部（新增协调器），`spaceStore` 仍只持有一个 active transport。
- 控制端与显示端都可能成为 mesh 节点；显示端（旧设备）若不支持 WebRTC，只连 Cloud，不阻塞其他端的 P2P。

## Solution

**协议扩展**（`src/core/protocol.ts`）：

```ts
type ClientFrame =
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'ping'; at: number }
  | { kind: 'signal'; to?: string; data: unknown }   // to 缺省=广播给所有其他端

type ServerFrame =
  | { kind: 'snapshot'; state: RoomSnapshot }
  | { kind: 'event'; event: SpaceEvent }
  | { kind: 'pong'; at: number }
  | { kind: 'error'; message: string }
  | { kind: 'signal'; from: string; data: unknown }  // Worker 透传，不解析 data
  | { kind: 'peers'; peers: string[] }                // 连接建立时下发在线端（不含自己）
  | { kind: 'peer-join'; peer: string }
  | { kind: 'peer-leave'; peer: string }
```

`signal.data` 对 Worker 是不透明 blob（SDP / ICE candidate），Worker 只负责按 `to` 找到目标连接转发，并补上 `from`。

**Worker 改动**（`worker/room.ts`）：
- `handleWebSocket` 建立连接时用 `ctx.acceptWebSocket(server, { tags: [peerId] })` 给连接打 peerId 标签；先下发 `peers`（当前在线列表），再向其他连接广播 `peer-join`。
- `webSocketMessage` 收到 `kind: 'signal'` 时：不做 zod / `isShareableEvent` / 落库 / 去重，直接遍历 `ctx.getWebSockets()`，按 `to` 标签定向发送（`to` 缺省则发给除自己外所有连接），帧补 `from`。
- `webSocketClose` 时向其他连接广播 `peer-leave`。
- 信令帧不进 `state` / `seen` 表，仅内存透传；DO 休眠不影响（消息到达唤醒，Hibernation 已开启）。

**前端**：
- 新增 `src/transport/p2p.ts`：`P2PTransport` 持有一个信令通道（协商期间复用 Cloud 的 WS 连接，或自开一条轻量 WS 仅做信令），维护 `Map<peerId, RTCPeerConnection>` 与各端的 `RTCDataChannel`；`send` 广播给所有 open 状态的 channel，并先过 `isShareableEvent` 过滤。
- 新增传输层协调器（`src/transport/negotiator.ts` 或等价）：实现 `Local → P2P → Cloud` 切换，对 `spaceStore` 仍暴露单个 `Transport`。有 session 时启动 P2P 协商；mesh ≥1 条 channel open → 切换 active 为 P2P 并关闭 Cloud；P2P 全断 → 切回 Cloud。
- `spaceStore` 协商点（现 `session ? Cloud : Local`）改为 `session ? 协调器 : Local`，其余 `transport.send` 调用不变。
- `deviceStore` 增加 `webRTC` 能力探测；不可用时协调器跳过 P2P。
- 页脚传输方式取值增加 `p2p`，文案「局域网」。

**状态与降级**：复用现有 `TransportStatus`。P2P 全部 channel 关闭但 Cloud 也断 → `offline`（保留最后一帧）；部分 channel 断但仍有 ≥1 条 → `online`（mesh 自愈，尝试与新 peer 重协商）。心跳沿用应用层 ping/pong（DataChannel 上），连续失败标 `degraded`。

## Edge cases & risks

| Category | Notes |
|---|---|
| Boundary conditions | 空间只有 1 端在线 → 无 peer 可连，保持 Cloud；第 4 端之后只连 Cloud；`to` 指向不存在的 peer → Worker 静默丢弃。 |
| Failure modes | 协商 8s 无 channel open → 回退 Cloud；DataChannel 异常关闭 → 标记该 peer 离线，不影响其他 channel；ICE 全失败（AP 客户端隔离）→ 回退 Cloud。 |
| Risks | Worker 不校验 P2P 事件 → 恶意端可在 P2P 通道发非法事件；缓解：接收端复用 `safeValidateSpaceEvent` + `reduceRoom` 去重，非法事件被忽略，不污染渲染。WebRTC 在无头 Playwright 需 localhost secure context（E2E 已用 localhost:5173，满足）。 |
| Mitigation | 协商失败 / 降级有明确状态可见（页脚 + status）；断网恢复有 snapshot 对齐保证最终一致；所有回退路径都不丢功能，只丢 P2P 低延迟优势。 |

## Acceptance criteria

- AC-1：同 WiFi 下，控制端发一条事件，屏端通过 P2P 收到，P95 延迟 < 150ms 且不高于同条件云端路径（E2E 双 context 测量）。
- AC-2：P2P 协商成功后，控制端页脚传输方式显示「局域网」，且 Cloud WebSocket 已关闭（可观测：Worker 侧该连接数归零）。
- AC-3：断网（`navigator.onLine=false`）后，已配对的两端继续双向同步事件，不丢、不重（事件 id 唯一）。
- AC-4：断网期间产生的事件，联网恢复后全部对齐到 Cloud 快照，无重复、无丢失。
- AC-5：`RTCPeerConnection` 不可用，或协商 8 秒失败，或 ICE 全失败时 → 自动回退 Cloud，控制端发事件屏端仍能收到，功能不中断。
- AC-6：≤4 端全部建立 mesh，任一端关闭后其余端仍能继续同步；第 5 端加入只走 Cloud，不破坏已有 mesh。
- AC-7：`private` 事件不出现在任何 P2P DataChannel 与显示端渲染中（复用 `isShareableEvent`）。
- AC-8：`pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm test:e2e` 全绿；新增 P2P 单测与 E2E 用例。
- AC-9：部署后 `pnpm smoke` 通过，`/health` 版本号与前端页脚版本一致。

## Open questions

无。用户已授权基于证据自行拍板；若评审时对任一决策（信令复用 / mesh 拓扑 / 替代策略 / 不配 TURN）有异议，推翻后修订本 spec 再进 dev-plan。

## Core entities (ontology)

| Entity | Type | Key fields | Relationship |
|---|---|---|---|
| `P2PTransport` | class（implements Transport） | peers: Map, channels: Map, status | 由协调器持有，替代 Cloud 成为 active transport |
| `signal` frame | protocol | to?, from, data(opaque) | Client→Worker→Client 透传，不持久化 |
| `peer-join` / `peer-leave` / `peers` frame | protocol | peer(s): string | Worker 广播在线状态，驱动 mesh 建连/拆连 |
| Negotiator | 协调器 | active: Transport, cloud/p2p 实例 | 封装 Local→P2P→Cloud 切换，对 spaceStore 透明 |

## Interview metadata

- Mode: default → 自行拍板（用户 Wave 3 授权「你自己决定后面的设计」）
- Waves: 3（信令方案 / P2P 与 Cloud 关系 / 拓扑；拓扑及其余决策由主 agent 基于证据拍定）
- Final ambiguity: 约 14%（Goal 0.9 / Scope 0.85 / AC 0.8 / Context 0.9）
- Status: PASSED（用户授权下提前出口；所有决策有代码或文档证据支撑）

### Clarity breakdown

| Dimension | Score | Weight | Weighted |
|---|---|---|---|
| Goal | 0.90 | 0.40 | 0.360 |
| Scope | 0.85 | 0.25 | 0.213 |
| AC | 0.80 | 0.25 | 0.200 |
| Context | 0.90 | 0.10 | 0.090 |
| Ambiguity | | | 13.8% |
