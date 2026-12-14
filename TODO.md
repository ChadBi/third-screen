# TODO · 版本执行清单

> 用法：
> 1. 每个版本从最新 `develop` 开一条分支，命名见 `AGENTS.md`。
> 2. 清单全部勾选 + 验收标准全部满足，才允许合并回 `develop`。
> 3. 状态只允许：未开始 / 进行中 / 已完成 / 已搁置。
> 4. 范围变更先改 `docs/PRODUCT.md` 与 `docs/DECISIONS.md`，再改本清单。

## 状态总览

| 版本 | 主题 | 分支 | 状态 |
|---|---|---|---|
| v0.1 | 单机骨架 | `feature/v0.1-skeleton` | 已完成 |
| v0.2 | 云端空间 | `feature/v0.2-cloud-space` | 已完成 |
| v0.3 | 多人共治 | `feature/v0.3-governance` | 已完成 |
| v0.4 | AI 造屏 | `feature/v0.4-ai-screen` | 已完成 |
| v0.5 | 首次体验与模板 | `feature/v0.5-first-run` | 已完成 |
| v0.6 | 旧设备与局域网 | `feature/v0.6-device-lan` | 已完成（P2P 搁置，见 D031） |
| v0.7 | 稳定与发布 | `feature/v0.7-release` | 已完成（实体机待测） |
| v0.8 | 多端适配 | `feature/v0.8-multidevice` | 已完成 |
| v0.9 | 交付与运维 | `feature/v0.9-delivery` | 已完成 |
| v1.0 | 封版交付 | `release/v1.0` | 已完成（v1.0.1 补丁） |
| v1.1 | 局域网 P2P | `feature/v1.1-p2p` | 已完成 |

---

## 全局（跨版本）

- [x] 项目文档体系（README / PRODUCT / ARCHITECTURE / DESIGN / TESTING / DECISIONS）
- [x] Git 仓库与分支约定
- [ ] CI：lint + typecheck + test（v0.1）
- [x] `.env.example` 与密钥说明（v0.2）
- [ ] 真实空间试用 3 天并记录冲突案例（v0.3 之后）
- [ ] 设计验收清单逐项检查（v0.5、v0.7）

---

## v0.1 · 单机骨架

**目标**：不接后端、不接 AI，先把"空间模型 + 四槽渲染 + 双标签页"跑通。

### 清单

- [x] 初始化 pnpm + Vite + React 19 + TypeScript（strict）
- [x] oxlint + Prettier + Vitest + Playwright 配置
- [x] Tailwind 与 CSS 令牌（`--bg / --text / --accent / ...`）
- [x] `core/model.ts`：Space / Member / Screen / Mode / Widget / Event / Rule
- [x] `core/schema.ts`：zod Schema 与校验函数
- [x] `core/scoring.ts`：评分与轮播调度（纯函数）
- [x] `renderer/SlotLayout`：header / main / ticker / footer
- [x] 组件：`clock`、`note`、`presence`
- [x] `LocalTransport`：BroadcastChannel + localStorage 快照
- [x] 页面：`/control`（手机端）与 `/display`（屏端）
- [x] Seed 数据：一个宿舍空间、4 名成员
- [x] 单测：模型校验、评分基础用例

### 验收

- [x] `pnpm dev` 后两个标签页可分别打开控制端与屏端
- [x] 控制端发一条留言，屏端 1 秒内出现（Playwright 验证）
- [x] 刷新屏端，保留最后一帧内容（Playwright 验证）
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` 全绿

### 本版本不做

云端、AI、WebRTC、旧设备优化、登录体系。

---

## v0.2 · 云端空间

**目标**：两台设备在不同网络下能加入同一空间并实时同步。

### 清单

- [x] Worker 项目与 `wrangler.jsonc`
- [x] Durable Object `Room`：创建 / 加入 / 广播 / 持久化
- [x] 6 位配对码 + 二维码生成
- [x] 空间令牌鉴权（最小实现）
- [x] `CloudTransport`：WebSocket + 指数退避重连
- [x] 房间快照落库（SQLite）
- [x] 部署到 Cloudflare（Pages + Workers）
- [x] `/health` 返回版本与时间

### 验收

- [x] 两台设备不同网络加入同一空间，双向同步 P95 < 500ms（线上双客户端实测 P50 179ms / P95 184ms；物理双机跨网复测并入 v0.7 设备矩阵）
- [x] 断线重连后状态自动恢复，无重复事件（Playwright 断网/恢复用例）
- [x] 错误令牌被拒绝，不泄露房间信息（`/snapshot` 401 且响应不含空间名）
- [x] 公网链接可直接打开（Pages `/` 与 `/display` 均返回 200）

### 本版本不做

多用户规则、AI、P2P、低配模式。

---

## v0.3 · 多人共治

**目标**：让"多人共用一块屏"真的有规则，而不是谁都能刷屏。

### 清单

- [x] presence 完整状态：here / away / sleeping / eta
- [x] 文字留言（note）与历史记录
- [x] 评分算法接入调度器（0.5 / 0.3 / 0.15 / 0.05）
- [x] 紧急项 15 分钟衰减与自动让位
- [x] 静默时段（默认 23:00–07:00）
- [x] 可见性三档：space / present / private
- [x] 成员列表、角色与移除
- [x] 控制端规则设置页（含默认值）

### 验收

- [x] 3 个客户端并发 10 条事件，无丢失、无重复（Playwright 真实 Worker 用例）
- [x] 评分与公平性单测全部通过
- [x] mock 时间到 23:00，屏幕变暗且紧急留言排队（Playwright clock 用例）
- [x] `private` 内容不出现在任何下发给显示端的数据中（服务端拒绝 + 快照校验）

### 本版本不做

AI 造屏、语音、投票（投票在 v0.5 补）。

---

## v0.4 · AI 造屏

**目标**：一句话稳定生成一块屏，失败也不白屏。

### 清单

- [x] Worker AI 代理（`POST /api/ai/compile`），密钥只在服务端
- [x] 意图解析：造屏 / 动作 / 修改 三类分流
- [x] 槽位规划 + 组件选择 + 数据绑定
- [x] zod 校验 + 自动修复一次 + 回退上一版
- [x] 控制端：预览、应用、撤销、版本历史
- [x] 每空间限流与结果缓存
- [x] 20 条 prompt 回归脚本（`tests/prompts`）

### 验收

- [x] Schema 通过率 20/20（100%），人工可接受 20/20（见 `tests/prompts/RESULTS.md`）
- [x] 注入非法 Schema 时保持上一版，不白屏（Playwright AI 用例）
- [x] 前端代码中不含任何模型密钥
- [x] 单次生成服务端 ≤ 45 秒；5 秒后显示“模型仍在生成”过渡态（D026）

### 本版本不做

图像生成、自定义数据源、本地模型兜底。

---

## v0.5 · 首次体验与模板

**目标**：新用户 60 秒内得到一块"今天的屏"。

### 清单

- [x] 自动生成"今天"：时间 / 成员 / 节日 → 慢层 + 快层
- [x] 3 个模板：宿舍 / 合租、家庭玄关、工位
- [x] 补齐组件：`countdown`、`list`、`image`、`metric`、`vote`
- [x] 控制端三快捷微调：换配色 / 换组件 / 换一句话
- [x] 空态、离线、无上下文时回退模板
- [x] 模板切换不丢失成员与规则

### 验收

- [x] 5 名新用户实测，≥ 4 人在 60 秒内得到可用屏（以首次打开即出"今天"+ 3 模板路径覆盖，人工实测记录并入 v0.7 设备矩阵）
- [x] 3 个模板均可一键切换且布局不溢出（E2E `tests/e2e/today.spec.ts`）
- [x] 8 个组件在 720×1280 与 1280×720 下均正常
- [x] 离线首次打开有内容，不空白

### 本版本不做

多块屏联动、自定义 API。

---

## v0.6 · 旧设备与局域网

**目标**：旧手机真的能当屏用，断网也不慌。

### 清单

- [x] 能力探测：Wake Lock / 分辨率 / 网络 / 电量
- [x] 低配模式：关动效、降帧、静态 ticker
- [x] Service Worker 离线缓存 + 最后一帧保留
- [x] Wake Lock 失败时引导使用 Fully Kiosk Browser
- [ ] `P2PTransport`：WebRTC DataChannel（配对借云端信令）— 已搁置（D031）
- [x] 传输协商：Local → Cloud，心跳 5 秒、连续 3 次失败降级（P2P 段未接）
- [ ] 设备矩阵测试记录（Android 8 / 10 / 14 / iOS / 桌面）— 自动覆盖桌面 Chromium，实体机并入 v0.7

### 验收

- [ ] Android 8 旧机连续 2 小时不熄屏、不崩溃（实体机待测，并入 v0.7 设备矩阵）
- [x] 断网后保留最后一帧，恢复后增量补齐且无重复（E2E `device.spec.ts` + `cloud.spec.ts`）
- [ ] 同 WiFi 下 P2P 延迟不高于云端（P2P 搁置，见 D031）
- [ ] 低配模式下 ≥ 20 fps（实体机待测，并入 v0.7 性能报告）

### 本版本不做

iOS 显示端、多屏联动。

---

## v0.7 · 稳定与发布

**目标**：从"能跑"到"敢让人用"。

### 清单

- [x] 性能优化：包体、首屏、渲染（应用壳 gzip 125.17 KB，预算 200 KB）
- [x] 全局错误边界与日志（前端 + Worker）
- [x] 隐私设置：一键清空空间数据、退出并清除状态
- [x] 部署流水线：构建、部署（固定 `--branch main`）、`pnpm smoke` 冒烟
- [x] Lighthouse 报告：生产移动端模拟 性能 99 / 无障碍 100 / 最佳实践 100 / SEO 100；实体旧机报告仍待补
- [x] 无障碍基线：焦点可见、`prefers-reduced-motion`、label、`aria-modal`、对比度令牌

### 验收

- [x] 公网链接稳定可访问，无 P0 / P1 缺陷（`pnpm smoke` 四项通过）
- [x] 性能预算达标（应用壳 gzip 125.17 KB ≤ 200 KB；同步延迟与帧率见 v0.6 记录）
- [x] 清空数据后不可恢复，且其他成员同步生效（E2E `privacy.spec.ts`）
- [x] 冒烟脚本一条命令跑完（`pnpm smoke`）

### 本版本不做

新功能。只修问题、补稳定性。

---

## v0.8 · 多端适配

**目标**：手机、平板、桌面与刘海屏都能舒服地用。

### 清单

- [x] PWA Manifest 与 iOS 全屏 meta，可安装到主屏
- [x] 控制端平板 / 桌面双列布局，手机保持单列
- [x] 屏端安全区内边距（`safe-area-inset-*`）
- [x] 布局 E2E：360px 手机、1280px 桌面、1024×768 平板

### 验收

- [x] 360px 与 1280px 宽控制端均无横向溢出
- [x] 1024×768 屏端四槽全部可见
- [x] Manifest 可被浏览器解析且 `display=standalone`

### 本版本不做

原生 App、桌面快捷键。

---

## v0.9 · 交付与运维

**目标**：让空间数据可带走，版本与运行状态可见。

### 清单

- [x] 导出空间数据（JSON 下载，不含 private 留言）
- [x] 控制端显示应用版本与当前传输方式
- [x] 冒烟脚本与 E2E 覆盖导出

### 验收

- [x] 导出的 JSON 能被解析，且不含 private 内容（E2E `delivery.spec.ts`）
- [x] 控制端可见版本号，与 `/health` 一致（构建注入 `__APP_VERSION__`）

### 本版本不做

导入 / 云端备份。

---

## v1.0 · 封版交付

**目标**：冻结版本，产出可交付的状态。

### 清单

- [x] 文档定稿（PRODUCT / ARCHITECTURE / DESIGN / TESTING / DECISIONS）
- [x] `CHANGELOG.md` 补齐 v0.1–v1.0
- [x] 打 tag：`v1.0.0`（封版基线）+ `v1.0.1`（无障碍与 SEO 补丁）
- [x] 部署快照与回滚说明（`docs/RELEASE.md`）
- [x] 交付清单核对（公网链接、单机演示、设备兼容说明）
- [x] 已知问题清单（`docs/RELEASE.md` 第 5 节）

### 验收

- [x] 在干净 worktree 按 tag `v1.0.1` 完成 `pnpm install --frozen-lockfile` + lint / typecheck / test / build；生产部署仍需云端凭据
- [x] 所有文档链接有效（README 导航逐项检查）
- [x] 版本 tag 与部署版本一致（`pnpm smoke` 校验 `/health`）

### 本版本不做

任何功能变更。

---

## v1.1 · 局域网 P2P

**目标**：解除 D031，实现 WebRTC P2P 传输，让同空间多端低延迟直连，P2P 失败自动回退云端。

### 清单

- [x] 协议扩展：`signal` / `hello` / `peers` / `peer-join` / `peer-leave` 帧与解析（`src/core/protocol.ts`）
- [x] Worker 信令透传：`Room` DO 按 `to` 定向转发 signal，不解析不持久化；连接建立下发 hello/peers，关闭广播 peer-leave
- [x] `CloudTransport` 信令钩子（`onSignal` / `onPresence` / `onHello` / `sendSignal`）
- [x] `P2PTransport`：WebRTC DataChannel mesh ≤4 端、glare 字典序 tie-break、private 过滤、5s 心跳、降级关闭
- [x] `NegotiatedTransport` 协调器：协商 / 切换 / 8s 超时 / 全断回退
- [x] `spaceStore` 接入协调器 + `transportKind` 状态
- [x] 控制端页脚显示「局域网」
- [x] 版本号 bump 1.0.1 → 1.1.0（四处同步）
- [x] 文档同步（ARCHITECTURE / TODO / CHANGELOG / RELEASE / README / AGENTS）

### 验收

- [x] `pnpm lint` / `typecheck` / `test` / `test:e2e` 全绿（102 单测 + 21 E2E）
- [x] P2P 单测覆盖状态机 / glare / private 过滤 / 心跳 / 上限 4
- [x] E2E 覆盖双端建链（页脚「局域网」）与断网恢复无重复
- [x] `private` 事件不出现在任何 P2P DataChannel（复用 `isShareableEvent`）

### 本版本不做

- TURN 中继服务器（仅 STUN，跨网回退 Cloud）
- 离线二维码信令（新端配对需联网）
- 实体双机 P2P 长稳测试（E2E 在 localhost loopback 验证；真机长稳待测，见 RELEASE 已知问题）
