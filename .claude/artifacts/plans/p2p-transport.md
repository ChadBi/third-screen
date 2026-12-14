# v1.1 P2P 传输 Implementation Plan

> Status: APPROVED（待用户评审 plan；评审通过后切 feature/v1.1-p2p 实现）
> Source: `.claude/artifacts/designs/p2p-transport.md`
> Mode: --deliberate（高风险：架构红线 / 协议扩展 / Worker / 网络 / 隐私）
> Iterations: 1 / 3
> Author: 项目组
> Last updated: 2026-12-14

## Requirements summary

解除 D031，补齐 PRODUCT 早已承诺的「局域网」传输：同 WiFi 下已配对端经现有 Room WebSocket 交换信令，建立 WebRTC DataChannel mesh（≤4 端）后，事件数据面走 P2P、断网后已配对端继续同步；失败自动回退 Cloud，功能不中断。不引入新基础设施、不引新依赖。

## Acceptance criteria（从 spec 继承，AC-2 已 refinement，见 Architect synthesis）

- AC-1：同 WiFi（E2E 用 localhost loopback 模拟）下，控制端发事件，屏端经 P2P 收到，P95 < 150ms 且不高于同条件云端。
- AC-2（refined）：P2P 激活后，该端发出的事件**不再经 Cloud Worker 转发**（数据不上云），数据面走 P2P；Cloud WebSocket 保持为信令/peer 通知控制面。
- AC-3：断网后已配对两端继续双向同步，不丢不重。
- AC-4：联网恢复后事件对齐 Cloud 快照，无重复无丢失。
- AC-5：WebRTC 不可用 / 协商 8s 失败 / ICE 全失败 → 自动回退 Cloud，功能不中断。
- AC-6：≤4 端 mesh 互连，任一端关闭其余端继续同步；第 5 端只走 Cloud。
- AC-7：private 事件不出现在 P2P 通道与显示端。
- AC-8：lint / typecheck / test / test:e2e 全绿，含新增 P2P 单测与 E2E。
- AC-9：部署后 smoke 通过，版本号 1.1.0 四处一致。

---

## RALPLAN-DR

### Principles

1. **最小代码**：复用现有 Room WS、`protocol.ts` 帧、`reduceRoom` 去重、`isShareableEvent` 过滤、`capabilities.webRTC`（已就绪）；不引 PeerJS 等新依赖。
2. **外科手术**：只新增 `p2p.ts` + `negotiator.ts`，改 `protocol.ts` / `room.ts` / `spaceStore.ts` / `ControlPage.tsx` 各一处，不动 Cloud/Local 既有行为。
3. **架构红线**：3 种 Transport 同接口；业务层（spaceStore）只持一个 active transport，不判断实现。
4. **隐私优先**：P2P 激活后发送端不向 Cloud 发 event（数据不上云，呼应 D012/D022）；private 永不下发。
5. **降级不丢功能**：任何 P2P 失败路径都回退 Cloud，只丢低延迟优势。

### Decision drivers（top 3）

1. **改动最小 vs 健壮性**：优先复用现有 WS 与合并逻辑，但必须保证断网恢复、新 peer 发现不被破坏。
2. **数据不上云（隐私）vs 不漏事件（健壮性）**：P2P 期间事件不经 Cloud，但接收端需兜底防漏。
3. **测试可行性**：E2E 在 localhost（secure context + WebRTC loopback）必须能真实建 DataChannel，验证 P2P 而非 mock。

### Viable options

**Option A：NegotiatedTransport 协调器 + 数据面切换（favored）**
- 实现思路：新增 `NegotiatedTransport implements Transport`，内部持有 `CloudTransport`（控制面：信令/peer 通知/snapshot + event 兜底接收）与 `P2PTransport`（数据面：event 收发）。协商期事件走 Cloud；P2P mesh ≥1 条 channel open 后，**发送端** active 切到 P2P（send 只走 P2P，数据不上云），**接收端**同时订阅 Cloud 与 P2P 的 event，靠 `reduceRoom` 的 `event.id` 去重天然防重（发送端单发，故实际不会重复）。P2P 全断 → 发送端切回 Cloud。
- 改动文件：`src/transport/p2p.ts`(新)、`src/transport/negotiator.ts`(新)、`src/core/protocol.ts`、`worker/room.ts`、`src/stores/spaceStore.ts`、`src/pages/ControlPage.tsx`
- Pros：数据不上云（隐私）、不漏事件（去重兜底）、cloud WS 全程保持使断网恢复/新 peer 发现简单、不破坏现有 Cloud 行为。
- Cons：一条 WS 同时做控制面与 event 兜底，帧分发需在 CloudTransport 加原始帧透传钩子；状态机（协商/切换/降级）需单测覆盖。

**Option B：P2P 激活后完全关闭 Cloud WS（spec 字面）**
- 实现思路：mesh ready 后 `cloud.close()`，事件与信令全走 P2P；断网恢复或新 peer 加入时协调器重新 `cloud.connect()`。
- Pros：严格兑现 spec「关 Cloud」字面；P2P 期间无任何 Cloud 连接。
- Cons：新 peer 加入、断网恢复重协商都要重建 WS，状态机复杂且有窗口期；DO Hibernation 下频繁重连增加唤醒开销。被砍（见 Critic）。

---

## Planner draft

### Implementation steps（基于 Option A）

1. **协议扩展** — `src/core/protocol.ts`
   - `ClientFrame` 加 `{ kind: 'signal'; to?: string; data: unknown }`（现有 [L4-L6](file:///e:/Project/trae-stu-competion/src/core/protocol.ts#L4-L6)）。
   - `ServerFrame` 加 `{ kind:'signal'; from:string; data:unknown }` / `{ kind:'peers'; peers:string[] }` / `{ kind:'peer-join'; peer:string }` / `{ kind:'peer-leave'; peer:string }` / `{ kind:'hello'; peer:string }`（现有 [L8-L12](file:///e:/Project/trae-stu-competion/src/core/protocol.ts#L8-L12)）。`hello` 用于 Worker 告知本端 peerId。
   - 更新 `parseClientFrame`（[L15-L33](file:///e:/Project/trae-stu-competion/src/core/protocol.ts#L15-L33)）解析 `signal`；`parseServerFrame`（[L35-L49](file:///e:/Project/trae-stu-competion/src/core/protocol.ts#L35-L49)）解析新增 5 种帧。结构解析即可，`data` 不校验（Worker 不解析 SDP）。

2. **Worker 信令透传** — `worker/room.ts`
   - 新增私有方法 `private socketPeerId(socket): string | null`，用 `socket.deserializeAttachment()` 取（DO Hibernation 兼容）；无则生成 `crypto.randomUUID()` 并 `socket.serializeAttachment(id)`。
   - `handleWebSocket`（[L228-L244](file:///e:/Project/trae-stu-competion/worker/room.ts#L228-L244)）：`const peerId = this.socketPeerId(server)` → `this.ctx.acceptWebSocket(server, { tags: [peerId] })` → 先 `server.send({kind:'hello', peer: peerId})` 与 `{kind:'peers', peers: <其他在线 peerId>})` → 再向其他 socket 广播 `{kind:'peer-join', peer: peerId}`。
   - `webSocketMessage`（[L102-L172](file:///e:/Project/trae-stu-competion/worker/room.ts#L102-L172)）：在 `ping` 分支（[L112](file:///e:/Project/trae-stu-competion/worker/room.ts#L112)）后、`event` 校验前，加 `signal` 分支——取 `from = this.socketPeerId(socket)`，遍历 `this.ctx.getWebSockets()`，对 `frame.to` 指定的目标（缺省则除自己外全部）发送 `{kind:'signal', from, data: frame.data}`；**不** zod 校验、不 `isShareableEvent`、不落库、不 `seen` 去重。
   - `webSocketClose`（[L174-L180](file:///e:/Project/trae-stu-competion/worker/room.ts#L174-L180)）：取 `peerId`，向其他 socket 广播 `{kind:'peer-leave', peer: peerId}` 后再 close。
   - 新增私有 `broadcastToOthers(sender, frame)` 辅助（peer-join/peer-leave/signal 广播共用），遍历 `getWebSockets()` 跳过 sender。

3. **CloudTransport 暴露信令钩子** — `src/transport/cloud.ts`
   - 新增可选 `onSignal?: (frame: SignalServerFrame) => void` 与 `onPresence?: (frame: PeersFrame | PeerJoinFrame | PeerLeaveFrame) => void` 回调；在 `handleMessage`（[L200-L221](file:///e:/Project/trae-stu-competion/src/transport/cloud.ts#L200-L221)）中，对 `signal`/`peers`/`peer-join`/`peer-leave`/`hello` 帧不丢，转给对应回调（现有逻辑只处理 pong/snapshot/event）。
   - 新增 `sendSignal(to: string | undefined, data: unknown): void`，向 WS 发 `{kind:'signal', to, data}`。
   - 现有 event/snapshot/pong 行为不变。

4. **新增 P2PTransport** — `src/transport/p2p.ts`
   - 构造接收 `{ myPeerId: string; signaling: { sendSignal, onSignal, onPresence }; stunUrls?: string[] }`；`myPeerId` 从 cloud 的 `hello` 帧拿到（步骤 2 下发）。
   - 维护 `peers = Map<string, { pc: RTCPeerConnection; channel: RTCDataChannel; state: 'connecting'|'open'|'closed' }>`。
   - `connect`：注册 `onPresence` → 收到 `peers`/`peer-join` 对每个未知 peer 调 `createOffer(peer)`（设本端为 offerer）；收到 `peer-leave` 关闭对应 pc。注册 `onSignal(from, data)` → 找到对应 pc 做 `setRemoteDescription`/`addIceCandidate`，answerer 生成 answer 回发。
   - `createOffer`：`new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })`，`createDataChannel('events')`，`onicecandidate` 发 signal，`setLocalDescription` 后发 offer signal。
   - channel `onopen` → 标 open，若 open 数从 0→1 触发 `onReady` 回调（通知协调器切发送端）；`onmessage` → `JSON.parse` → `safeValidateSpaceEvent` → 交给 handlers（复用 spaceStore 已有的订阅回调，P2PTransport 实现 Transport.subscribe）。
   - `send(event)`：先 `isShareableEvent(event)` 过滤（从 `core/room` import），private 直接丢弃；再对所有 `open` channel `send(JSON.stringify(event))`。
   - 心跳：每 5s 对每条 open channel 发 `{kind:'ping', at}`，对端 `onmessage` 识别 ping 回 pong；连续 3 次无 pong 标该 peer `degraded`、6 次关闭。整体 status：≥1 open → `online`；全 connecting → `connecting`；全 closed → `offline`。
   - `close`：关所有 pc 与 channel，清 map。
   - 上限：`peers.size >= 4` 时不再对新 peer 发起 offer（第 5 端走 Cloud，不阻塞）。

5. **新增 NegotiatedTransport 协调器** — `src/transport/negotiator.ts`
   - `implements Transport`；构造 `{ token, baseUrl, webRTCSupported: boolean }`（`webRTCSupported` 由调用方传入，P2PTransport 内部再 `typeof RTCPeerConnection` 二次校验）。
   - 内部 `cloud = new CloudTransport(...)` + 可选 `p2p: P2PTransport | null`；`active: 'cloud' | 'p2p'`；`p2pReady = false`。
   - `connect`：`cloud.connect()`；若 `webRTCSupported`，在 cloud 的 `hello` 帧回调里拿到 myPeerId 后 `new P2PTransport(...)`，注入 cloud 的 sendSignal/onSignal/onPresence，`p2p.connect()`；P2P 的 `onReady`（≥1 channel open）→ 设 `active='p2p'` 并通过 `subscribeStatus` 向外报状态（带 kind）。
   - `send(event)`：`active==='p2p' && p2pReady` ? `p2p.send(event)` : `cloud.send(event)`。
   - `subscribe`（event 接收）：**同时订阅 cloud 与 p2p**（若存在），两者都转给外层 handler；`reduceRoom` 在 spaceStore 按 id 去重，不会重复（发送端单发）。
   - `subscribeSnapshot` / `subscribeStatus`：订阅 cloud 的（p2p 不产 snapshot）；status 取 active 通道的状态，额外暴露 `transportKind: 'cloud'|'p2p'|'local'` 回调。
   - 降级：监听 p2p 整体 status → 变 `offline` 时 `active='cloud'`，`p2pReady=false`，并触发 p2p 重新协商（等新 peer）。cloud status 变 online 时若 p2p 未 ready 不影响。
   - 协商超时：`p2p.connect` 后 8s 未 `onReady` → 放弃 p2p，`active` 保持 cloud，`p2p=null`（回退，AC-5）。

6. **spaceStore 接入协调器 + transportKind** — `src/stores/spaceStore.ts`
   - 状态接口加 `transportKind: 'local' | 'cloud' | 'p2p'`（现有 [L69-L72](file:///e:/Project/trae-stu-competion/src/stores/spaceStore.ts) 附近）。
   - 协商点（[L306-L310](file:///e:/Project/trae-stu-competion/src/stores/spaceStore.ts#L306-L310)）：`transport = session ? new NegotiatedTransport({ token: session.token, baseUrl: getApiBaseUrl(), webRTCSupported: typeof RTCPeerConnection !== 'undefined' }) : new LocalTransport()`。
   - 协调器的 `transportKind` 回调里 `set({ transportKind })`；`status` 回调照旧。
   - 其余 `transport.send` 调用（全文件 8 处）不变。

7. **页脚显示** — `src/pages/ControlPage.tsx`
   - [L461](file:///e:/Project/trae-stu-competion/src/pages/ControlPage.tsx#L461)：`v{__APP_VERSION__} · {label}`，`label` 从 `transportKind` 映射：`local→'单机'`、`cloud→'云端'`、`p2p→'局域网'`。从 store 取 `transportKind`（[L48-L53](file:///e:/Project/trae-stu-competion/src/pages/ControlPage.tsx) 附近新增 selector）。

8. **版本号 bump 1.0.1 → 1.1.0**，四处同步：`package.json`、`worker/index.ts` 的 `VERSION` 常量、`tests/e2e/cloud.spec.ts`、`tests/e2e/delivery.spec.ts`（v0.9 已确立的同步检查点）。

9. **文档同步**：`docs/ARCHITECTURE.md` 第 5 节（协商顺序写实为 Local→P2P→Cloud、P2PTransport 落地）；`TODO.md` 新增 v1.1 段落（清单+验收+不做）；`docs/CHANGELOG.md`；`docs/RELEASE.md` 已知问题加「实体双机 P2P 长稳待测」。

10. **测试**：见下方 Expanded test plan。

### Workspace setup

- 实施前运行 `git status --short` 和 `git branch --show-current`。
- 当前在 `docs/p2p-spec` 分支（仅含 spec + 决策文档）。实现前从最新 `develop` 新开 `feature/v1.1-p2p` 分支：`git checkout develop && git checkout -b feature/v1.1-p2p`。
- 工作区有无关 untracked `tests/e2e/zz-overflow.spec.ts`（v0.8 调试残留），实现前单独删除，避免混入本分支 E2E。
- 推荐 worktree：本改动跨 6+ 文件、含 Worker 与测试，建议 `git worktree add -b feature/v1.1-p2p ../trae-stu-p2p develop` 隔离实现（可选，用户决定）。

### Open questions

- AC-2 的"数据不上云"如何在 E2E 可观测地断言？初步方案：P2P 激活后将该 context 的 Cloud WS 用 `page.route` 中断（或 `context.setOffline` 但保留 P2P），事件仍同步即证明走 P2P。若 Playwright 无法只断 WS 不断 P2P，则退化为「断网后仍同步」间接证明（AC-3 已覆盖）。实现时在 e2e 里验证可行性，不行就调整 AC-2 的验证手段（不改变行为语义）。

---

## Architect challenge

### Steelman against favored Option A

**反方核心论点**：Option A 让一条 Cloud WS 同时承载「event 接收兜底」与「信令控制面」，而 P2P 激活后发送端单发 P2P——这意味着接收端的 cloud event 订阅在 P2P 期间是空转但仍占一条 WS 连接与 DO 唤醒配额。更干净的做法是 Option B（P2P 激活即关 cloud WS），既省连接又严格兑现 spec。

**如果反驳成立**：应改为 Option B，协调器在 `p2pReady` 时 `cloud.close()`，并在 p2p 全断 / 收到本地 `online` 事件时重连 cloud 重新协商。

**Planner 的反驳（为何仍选 A）**：Option B 在 DO Hibernation 下有真实缺陷——cloud WS 关闭后，Worker 侧该 DO 可能休眠，新 peer 加入时的 `peer-join` 无法推送到已关 WS 的端，断网恢复也要等 DO 冷启动重连，存在秒级空窗与漏事件风险。Option A 保持 cloud WS（仅控制面 + event 兜底接收），发送端不发 event 故数据仍不上云，连接开销可接受（一个空间 ≤5 端），且 `reduceRoom` 去重让接收端双订阅零成本。健壮性收益 > 连接节省。**采纳 A**。

### Tradeoff tensions（真实矛盾，≥1）

1. **数据不上云（隐私 D012/D022）vs 不漏事件（健壮性）**：P2P 激活后若完全不订阅 cloud event，p2p 全断的瞬间可能漏事件；若订阅 cloud event 又担心数据经云。**Synthesis（采用）**：发送端单一 active（p2p 时不发 cloud，故数据不上云）；接收端双订阅 + `reduceRoom` id 去重（发送端单发，实际无重复，去重只是兜底）。两头都满足。
2. **严格兑现 spec「关 Cloud WS」vs 新 peer 发现 / 断网恢复健壮性**：见上 steelman。**Synthesis（采用）**：refine AC-2 为「事件不经 Cloud 转发」而非「WS 关闭」；cloud WS 保持为控制面。此为对已批准 spec 的一处 refinement，已在 AC 段标注，需用户确认。

### Synthesis path

采用「发送端数据面替代 + 接收端双订阅去重 + cloud WS 保持控制面」的综合方案。这融合了 A 的健壮性与 B 的隐私意图（数据不上云），代价是 cloud WS 不关（AC-2 refined）。

### Principle violations（deliberate 检查）

- Principle 2（外科手术）：步骤 3 给 CloudTransport 加信令钩子，属于对现有类的扩展而非重写，未违反。
- Principle 3（业务层不判断实现）：`spaceStore` 只持 `NegotiatedTransport`（一个 Transport），不判断 p2p/cloud，未违反。
- 无违反项。

---

## Critic verdict

| 维度 | 状态 | 备注 |
|---|---|---|
| Principle consistency | ✓ | favored option 与 5 条原则一致 |
| Alternative exploration | ✓ | A/B 为真候选，B 给了明确 invalidation（Hibernation 漏事件） |
| Risk mitigation clarity | ✓ | 每条 risk 在 Risks 表有对应 mitigation |
| AC testability | ✓ | AC 均二值；AC-2 refined 后可观测（断网仍同步间接证明 + Worker 日志） |
| Verification concreteness | ✓ | 给了具体命令与测试名 |
| File/line coverage | ✓ | 10 个步骤均 cite 文件，80%+ 给行号 |
| Pre-mortem present | ✓ | 3 场景（见下） |
| Expanded test plan present | ✓ | unit/integration/e2e/observability 各一段 |

### Verdict: APPROVED with 1 reservation applied

**已应用的改进**：将 AC-2 从「Cloud WS 关闭」refine 为「事件不经 Cloud 转发」，并在 Open questions 标注 E2E 观测手段的可行性待验证。

### Reservations（≥1，必填）

1. **步骤 4 P2PTransport 的 offer/answer 竞态**：mesh 下两端可能同时向对方发起 offer（都收到 `peers`），造成 glare。Plan 未明确 tie-break 规则（如 peerId 字典序小的当 offerer）。若不处理，可能出现连接建立失败或重复 channel。**建议**：在 `createOffer` 前加规则——仅当 `myPeerId < peerId` 时本端主动 createOffer，否则等对方 offer；实现时补此逻辑并加单测覆盖「双向同时触发」场景。此 reservation 在实现阶段必须落实，否则 AC-6（多端 mesh）不稳。

---

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| Mesh offer glare（两端同时 offer）导致连不上 | peerId 字典序小的当 offerer（Critic reservation，实现必做）+ 单测覆盖 |
| Worker 不校验 P2P 事件，恶意端发非法事件污染渲染 | 接收端 `safeValidateSpaceEvent` + `reduceRoom` 去重，非法事件被忽略（spec Edge cases 已述） |
| DO Hibernation 下 `serializeAttachment` 取 peerId 失败 | 用标准 DO attachment API；`webSocketClose` 取不到 peerId 时降级为「向所有其他端广播 peer-leave 不带精确 id」，接收端按自身 channel 状态清理 |
| 国内 STUN 不可达导致无 server-reflexive 候选 | 同 WiFi 用 host 候选直连，不依赖 STUN；E2E localhost loopback 必通；生产 host 失败回退 Cloud（AC-5） |
| 旧设备（Android 8 Chrome 138）DataChannel 性能差 | 沿用 v0.6 低配模式降帧；P2P 心跳与 Cloud 一致（5s）；实体长稳并入已知问题 |
| 协商状态机复杂引入回归 | NegotiatedTransport 状态机全覆盖单测（connecting/p2p-ready/degraded/回退）；现有 72 单测 + 20 E2E 全绿作为回归基线 |

## Verification steps

- `pnpm lint` — oxlint 零 warning（v0.6 基线）。
- `pnpm typecheck` — TS strict 通过。
- `pnpm test` — 含新增 `tests/unit/p2p.test.ts`（状态机 + glare + private 过滤 + isShareable 复用）全绿。
- `pnpm test:e2e` — 含新增 `tests/e2e/p2p.spec.ts`（双 context 建链 + 断网同步 + 恢复对齐 + 协商失败回退）全绿；现有 cloud/device/privacy 用例不回归。
- 手动冒烟：两浏览器标签页同空间，确认页脚显示「局域网」、发事件屏端收到、断网后继续。
- 部署后 `pnpm smoke` — `/health` 返回 1.1.0，与前端页脚一致（AC-9）。

## Pre-mortem（deliberate）

1. **Scenario**：P2P mesh 建立后，一端锁屏导致 DataChannel 静默断开，另一端不知，`send` 发到已关闭 channel 抛异常。
   **Trigger**：移动端切后台 / 锁屏，WebRTC 连接被系统回收但未触发干净 close。
   **Mitigation**：`channel.send` 包 try/catch；心跳 5s 探测，连续 3 次无 pong 关闭该 peer 并重协商；`send` 时跳过非 open channel；事件进 outbox 等重连。
2. **Scenario**：Worker 部署升级导致所有 DO WS 断开，P2P mesh 仍在但信令通道断，新 peer 无法加入、断网恢复无法对齐。
   **Trigger**：`pnpm deploy:api` 发布或 Worker 自动升级。
   **Mitigation**：协调器监听 cloud `offline`，触发指数退避重连（复用 CloudTransport 现有退避）；重连成功后拉 snapshot 对齐 + 重新协商 mesh；期间 P2P 已配对端继续同步不中断。
3. **Scenario**：某端 WebRTC 可用但防火墙/AP 隔离使 ICE 全失败，协商 8s 超时回退 Cloud，但反复重试 P2P 造成抖动与状态闪烁。
   **Trigger**：企业 WiFi 客户端隔离 / 严格防火墙。
   **Mitigation**：协商失败后标记 `p2pDisabled=true`（会话级），不再重试，稳定走 Cloud；页脚显示「云端」不闪烁；下次整页刷新才重新探测。

## Expanded test plan（deliberate）

- **Unit**（`tests/unit/p2p.test.ts`，node 环境需 mock `RTCPeerConnection`/`RTCDataChannel`）：
  - P2PTransport 状态机：connecting → open → online；全 closed → offline；部分断仍 online。
  - offer glare：mock 两端同时收到 peers，断言仅 peerId 较小端 createOffer。
  - `send` 过滤 private：传 private 事件，断言无 channel.send 调用（复用 isShareableEvent）。
  - 心跳：mock pong 不回，断言 3 次→degraded、6 次→关闭 peer。
  - 上限 4：第 5 个 peer 不发起 offer。
- **Integration / Worker**（`tests/unit/worker-signal.test.ts` 或在 e2e cloud.spec 加）：
  - Worker 收到 signal 帧按 `to` 定向转发，不解析 data、不落库（断言 seen/state 表无变化）。
  - 连接建立下发 hello/peers，关闭广播 peer-leave。
- **E2E**（`tests/e2e/p2p.spec.ts`，Playwright 双 browser context，localhost secure context）：
  - 双端加入同一空间 → 页脚显示「局域网」→ 控制端发事件屏端 < 150ms 收到（AC-1/AC-2）。
  - `context.setOffline(true)`（断 Cloud 但 P2P DataChannel 存活）→ 继续双向同步（AC-3）；恢复 → 对齐无重复（AC-4）。
  - 模拟协商失败（mock RTCPeerConnection 抛错）→ 回退云端，功能正常（AC-5）。
  - private 事件：发 private 留言，断言屏端 DOM 不出现（AC-7，复用 privacy.spec 模式）。
- **Observability**：Worker `observability.enabled` 已开（wrangler.jsonc）；P2P 期间 event 不进 Worker 日志/state，可通过对比部署前后 Worker 请求量验证数据不上云（AC-2 辅助证据）。

## ADR

- **Decision**：采用 NegotiatedTransport 协调器，数据面在 P2P mesh ready 后切到 WebRTC DataChannel（发送端单发 P2P，数据不上云），接收端双订阅 Cloud+P2P 靠 reduceRoom id 去重兜底；Cloud WebSocket 保持为信令/peer 通知控制面；P2P 全断或协商失败回退 Cloud。
- **Drivers**：健壮性（断网恢复/新 peer 发现不破坏，决定性）> 连接节省；数据不上云（隐私，决定性）；测试可行（localhost loopback）。
- **Alternatives considered**：
  - Option A（NegotiatedTransport + 数据面切换）— **chosen**。
  - Option B（P2P 通即关 Cloud WS）— rejected：DO Hibernation 下新 peer 发现与断网恢复有空窗，漏事件风险高于连接节省收益。
  - 公共 PeerJS 信令 — rejected：国内可用性差（经验教训），且需新基础设施，违背最小改动。
- **Why chosen**：复用现有 WS/协议/合并逻辑，改动最小；发送端单发保证隐私；接收端去重兜底保证不漏；cloud WS 保持使协商/恢复简单。
- **Consequences**：
  - 正：兑现局域网低延迟与断网同步；数据不上云；不破坏现有 Cloud/Local 行为。
  - 负：cloud WS 在 P2P 期间保持（仅控制面），DO 有持续连接；协商状态机增加复杂度，需充分单测。
  - 约束：后续若要「完全断网新端加入」需另做离线信令（二维码），不在本版（spec out of scope）。
- **Follow-ups**：实体 Android 8 双机 P2P 长稳实测（受无设备限制，进 RELEASE 已知问题）；>4 端 mesh 或 TURN 中继（视真实需求再评估，需先改 PRODUCT/DECISIONS）。

## Review trail

- Planner draft v1：Option A favored，10 步实现，cite file/line。
- Architect challenge v1：steelman 挑战 A（应选 B 关 WS）；识别 2 条 tension（隐私vs不漏、关WSvs健壮）；synthesis 定「发送端单发 + 接收端双订阅去重 + cloud WS 保持控制面」，refine AC-2。
- Critic verdict v1：APPROVED with 1 reservation — offer glare 缺 tie-break，已要求实现时补 peerId 字典序规则 + 单测；其余 7 维度通过。
- Final iterations: 1 / 3
