# M1 六组件自动化验证报告

> 日期：2026-12-15 · 分支：`test/m1-widgets-e2e` · 基线：`develop@b15dafe`（M1 六组件、M1 同步与 PWA、M2 两批组件与编辑器均已合入）
> 范围：clock / album / board / todo / calendar / notebook 的 E2E、性能冒烟与全量回归。
> 结论口径：只写实测，不写"应该"。未实测的项明确标注待测。

---

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| 新增组件 E2E | 30 条（`m1-widgets` 17 / `m1-data-sync` 6 / `m1-privacy` 3 / `m1-low-tier` 4） |
| E2E 总量 | 51 条通过（原含 4 条 `test.fail` 已知缺陷，已在 `feat/bugfix-m1` 摘除） |
| 单测 | 376 条通过（38 个文件，未改动）；修复分支 385 条 |
| lint / typecheck | 0 error（28 条既有 warning）/ 通过 |
| 性能冒烟 | 4 项全部落在 M1 预算内（首屏最长任务余量 2 ms） |
| 确定性缺陷 | 4 个（P1 ×2、P2 ×2），已修复并摘除 `test.fail`，见第 9 节 |
| 偶发竞态 | 1 个（P2P 重连后消息短暂消失，全量 6 次触发 2 次），已改为快照幂等合并 |
| 顺带修复 | M1 合并后失效的 11 条旧 E2E（断言仍指向已删除的四槽 `[data-slot]`） |

**是否可以认为 M1 组件"验收通过"**：行为层面基本可用，但 BUG-01（控制端编辑不推屏）会让"改一句话就上屏"的核心闭环看起来没反应，建议 M1 封版前修掉；BUG-02 会让长清单丢尾巴，同属数据完整性问题。

---

## 2. 环境与方法

- 运行环境：Linux 容器、Node 22、pnpm 10、Chromium（Playwright 全量包，headless）。
- 显示端视口统一 720×1280；时钟使用假时间 `2027-01-12 12:00`（避开静默时段 23:00–07:00）。
- 屏端首帧状态由测试夹具直接写 `localStorage`（ScreenDoc）与 IndexedDB（todos / calendarEvents / privateStore / assets+albums），避免依赖旧的四槽 v1 结构。
- 数据层用例走真实 UI：控制端输入 → IndexedDB → BroadcastChannel → 屏端重渲染。
- 性能冒烟走 `pnpm test:perf`：生产构建 + `vite preview`，CDP `Emulation.setCPUThrottlingRate=4`，首屏额外叠加 4G（100 ms 延迟 / 10 Mbps 下行）。

命令：

```bash
pnpm lint && pnpm typecheck && pnpm test     # 静态检查与单测
pnpm test:e2e                                # 51 条 E2E（自动拉起 vite + wrangler dev）
pnpm test:perf                               # 4 项性能冒烟，数据写入 tests/perf/results/
pnpm check:budget                            # 构建产物 gzip 预算
```

---

## 3. 新增用例清单

### 3.1 `tests/e2e/m1-widgets.spec.ts`（17 条）

| 组件 | 用例 | 断言要点 |
|---|---|---|
| clock | 时间/日期/星期 + 分钟边界刷新 | `12:00` / `1月12日` / `星期二`；`clock.runFor(60s)` 后 `12:01` |
| clock | `HH:mm:ss` 秒位推进 | `runFor(3s)` 后 `12:00:03` |
| album | 空态 | 自定义 `emptyText` + 「在控制端选择照片」 |
| album | 本机照片渲染 | `<img alt="窗外">` 可见、`naturalWidth > 0`、与空态互斥 |
| album | 轮播切图 | 6 秒后 `alt` 从「窗外」→「门口」 |
| album | 点击/滑动切图 | **BUG-03**（未实现，`test.fail`） |
| board | static 空态与一句话 | 空态文案 → 换成 `text` + `title` 后同步更新 |
| board | feed + 轮播 | 两条留言按轮播间隔切换 |
| todo | 空态 / 计数 / 屏端勾选 | `0/3 完成` → 勾选后 `1/3 完成`、`aria-pressed` 切换 |
| todo | 200 条窗口化 | 挂载 ≤ 20 行、首屏不含第 200 条、滚动后首条离开窗口 |
| todo | 200 条滚到底 | **BUG-02**（末尾不可达，`test.fail`） |
| calendar | 6×7 网格 / 今天 / 事件点 | 42 格、`[data-today="true"]` 唯一、`aria-label="1 个事件"`、补位日期存在 |
| calendar | `allowPaging` 控权 | `false` 时按钮 disabled；`true` 时按钮切月 `2027-02 ↔ 2027-01` |
| calendar | 左滑切月 | 派发 touch 序列后 `1 月 → 2 月` |
| notebook | 空态 / 分页 / 翻页 | 「还没有内容」→ `第 1 / 3 页`，按钮翻到第 2 页再回第 1 页 |
| notebook | flip 左右滑动 | **BUG-04**（未实现，`test.fail`） |
| 组合 | 六组件同屏 720×1280 | 6 个 block 均可见、无横向溢出、无 block 越界 |

### 3.2 `tests/e2e/m1-data-sync.spec.ts`（6 条）

- todo：控制端新增 → 屏端出现 `0/1 完成`；屏端勾选 → 控制端列表划线、屏端 `1/1 完成`。
- notebook：控制端输入 → 自动保存（500 ms 防抖）→ 屏端出现文本。
- calendar：控制端加事件 → 屏端今天出现 1 个事件点。
- album：控制端 `input[type=file]` 选图 → 屏端出现图片与说明。
- ScreenDoc props 改动 → 屏端同步：**BUG-01**（未实现，`test.fail`）。
- 单机同步延迟：5 条留言平均/P95 见运行备注，断言 P95 ≤ 300 ms（实测单机远低于预算）。

### 3.3 `tests/e2e/m1-privacy.spec.ts`（3 条）

- notebook 正文：导出 JSON、空间快照都不含正文；另一台设备（独立 context）只见「还没有内容」。
- album 照片：导出/快照不含 base64、`data:image`、`asset_`；另一台设备空态、无 `<img>`。
- board private：屏端 0 处出现、导出与快照不含原文，刷新后仍不出现。

### 3.4 `tests/e2e/m1-low-tier.spec.ts`（4 条）

- todo：只渲染 5 条 + 「还有 7 项」，容器 `overflow-hidden`（不滚动）。
- clock：`HH:mm:ss` 降为 `HH:mm`，不出现秒。
- board：feed 停在同一条，推进 30 秒仍不变。
- album：只显示第一张、`transition-duration` 为 0、推进 30 秒不换图。

---

## 4. 性能实测（CPU 4× 降速）

运行：`pnpm test:perf`（生产构建 + preview，单 worker，720×1280）。原始数据：`tests/perf/results/m1-perf.json`。

| 指标 | 实测 | M1 门槛（ROADMAP 3.2） | 结论 |
|---|---|---|---|
| 首屏可交互（CPU 4× + 4G 模拟） | 767 ms | ≤ 3000 ms | 通过 |
| 首屏长任务数量 / 最长 | 2 个 / 198 ms | 0 个 > 200 ms | 通过（余量 2 ms） |
| 首屏 DOM 节点 | 48 | — | 参考值（首帧为主内容，组件按需加载） |
| JS 堆（首屏后） | 5.6 MB | ≤ 150 MB | 通过 |
| 静止帧率 | 62.3 fps（avg 16.06 ms，p95 17 ms，最差 43 ms） | ≥ 30 fps | 通过 |
| 轮播帧率（album 5s 间隔，12s 采样） | 62.5 fps（avg 16.00 ms，p95 17 ms，最差 20 ms） | ≥ 24 fps | 通过 |
| 200 条待办滚动帧率 | 62.5 fps（avg 15.99 ms，p95 17 ms，最差 19 ms），挂载 22 行，长任务 0 | ≥ 30 fps，挂载 ≤ 24 行 | 通过 |
| 首屏 JS（gzip） | 145.68 KB | ≤ 170 KB | 通过 |
| 首次加载合计（gzip） | 152.44 KB（CSS 6.24） | ≤ 280 KB | 通过 |

（包体由 `pnpm check:budget` 输出；性能在 `develop@b15dafe` 上测得，含 M1 同步与 M2 两批组件。合入 M2 前测得 732 ms / 194 ms，量级一致。修复 BUG-02 后在 `feat/bugfix-m1` 复测：752 ms / 194 ms / 静止 62.3 fps / 轮播 62.5 fps / 待办滚动 62.5 fps、挂载 22 行，`DOM ≤ 20 行` 门槛随之调整为「视口行数 + 1 缓冲」。）

**结论**：M1 性能预算全部达标；相对风险的只有两项——

1. 首屏最长任务 198 ms 距离 200 ms 红线只剩 2 ms，任何新增首屏依赖都会越线；
2. headless + 桌面 CPU 的帧率常年贴着 60 fps 上限，**不能代表 Android 8 实体机**，只能当回归趋势。实体机（≥ 1 台 Android 8 + 1 台鸿蒙）的 8 小时长稳与真实帧率仍未测，`TODO.md` M1「旧机 8 小时长稳记录」保持未勾。

---

## 5. 缺陷清单

> 规则：只记录，不改业务代码；每条都在 E2E 里用 `test.fail(...)` 固定，修复后用例自动转红提醒摘除标记。
>
> **2026-12-15 更新**：BUG-01–04 与 FLAKE-01 已在 `feat/bugfix-m1` 修复，`test.fail` 已摘除，根因与修法见第 9 节。

### BUG-01（P1）控制端编辑 ScreenDoc 不会推送到已打开的屏端

- 复现：
  1. 同一浏览器打开控制端 `/` 与屏端 `/display`（默认空间 `dorm-301`）。
  2. 控制端展开「信息板」，把一句话从「改动前的一句话」改成「改动后的一句话」，点「应用」。
  3. 观察屏端：文案不变；刷新屏端后才变成新文案。
- 证据：`localStorage['third-screen:doc:v1:dorm-301']` 已是新文案，已打开的屏端仍显示旧文案；新开的标签页读到新文案。
- 代码位置：`src/stores/docStore.ts:245-247` 的 `applyDoc` 只走 `commit` → `persist` 写 `localStorage`；`src/pages/DisplayPage.tsx:39-41` 只在 `space/spec` 变化时 `initDoc`，没有 `storage` 事件或 BroadcastChannel 监听。M2 编辑器已把「点应用前屏端不变」写进 UI，但点应用之后同样不会推。
- 影响：编辑器的「应用」对已开着的屏无效，"改一句话就上屏"的闭环看起来没反应；用户会以为保存失败。
- 对应用例：`m1-data-sync.spec.ts › 文档 props 改动应立即同步到已打开的屏端`。

### BUG-02（P1）hero 高度下 200 条待办最后 8 条不可达

- 复现：
  1. 文档放一个 `todo`，`size=hero`，`maxVisible=10`。
  2. 写入 200 条待办，进入屏端。
  3. 滚到底部（`scrollTop == scrollHeight - clientHeight`）。
  4. 屏端只渲染「第 179 件事 … 第 192 件事」，第 193–200 件事始终不出现；底部留白约 7 行。
- 证据：滚到最大位置时 `scrollTop === maxScroll`，`[data-todo-row]` 仍只有 14 行，`innerText` 不含「第 200 件事」。
- 原因（读代码得出）：`src/widgets/TodoWidget.tsx:98` 窗口固定为 `visibleCount + 4 = 14` 行，而 hero 容器高约 1176 px、行高 56 px 可容纳约 21 行；`onScroll`（`TodoWidget.tsx:101-108`）用 `Math.floor(scrollTop/rowHeight) - 2` 推起点，滚到最大位置时起点只到 177，窗口覆盖不到末尾。
- 影响：长清单尾部条目既看不到也无法勾选，属数据不完整；`docs/specs/M1-components.md` TDO-01「200 条可流畅滚动与勾选」未完全满足。
- 对应用例：`m1-widgets.spec.ts › todo：200 条滚到底能看到最后一条`。

### BUG-03（P2）相册只读屏端没有点击/滑动切图

- 复现：album `mode=carousel`、`intervalSec=3600`、两张照片；屏端点击图片或左滑，图片不切换。
- 依据：`docs/specs/M1-components.md` 4.3「只读显示端：可点击/滑动切到下一张」；`src/widgets/AlbumWidget.tsx` 只有 `useCarousel` 定时轮播，没有 `onClick` / `onTouchStart`。
- 对应用例：`m1-widgets.spec.ts › album：只读屏端点击/滑动切到下一张`。

### BUG-04（P2）记事本 flip 模式没有左右滑动翻页

- 复现：notebook `mode=flip`、多页正文；屏端左滑，页码不变（只有按钮可用）。
- 依据：`docs/specs/M1-components.md` 8.3「`mode=flip` 时可左右滑动/点按两侧翻页」；`src/widgets/NotebookWidget.tsx` 只有按钮。
- 对应用例：`m1-widgets.spec.ts › notebook：flip 模式左右滑动翻页`。

### FLAKE-01（P2）P2P 重连后消息会在屏端短暂消失

- 现象：`tests/e2e/p2p.spec.ts` 第 44 行 `toBeVisible()` 已通过，紧接着第 45 行 `toHaveCount(1)` 变成 0，并持续 5 秒未恢复。
- 触发频率：全量 51 条并行跑 6 次，2 次失败；单独重复该用例 6 次（`--repeat-each=6`）0 次失败——与并行 CPU 竞争、重连时序相关。
- 初步判断：重连后 cloud 快照整表替换 `spaceStore.events`，若快照早于控制端补发落库，本地已 P2P 送达的消息会被覆盖掉；非确定性，未定位到唯一行，不作为确定性缺陷。
- 复现命令：`npx playwright test`（全量并行多次）。

---

## 6. 顺带修复：M1 合并后失效的 11 条旧 E2E

合并 M1 后渲染层由四槽替换为 `LayoutRenderer`，`[data-slot="main"]` / `main.display-root` 等断言全部落空，`pnpm test:e2e` 在 `develop` 上是 **10 通过 / 11 失败**。

本 PR 只改测试断言，对齐新契约：

| 旧断言 | 新断言 |
|---|---|
| `[data-slot="main"｜"ticker"｜"header"｜"footer"]` | `[data-role="…"]`（region 节点） |
| `main.display-root` | `.display-root`（根节点由 `<main>` 改为 `<div>`） |
| 静默时 `[data-slot="main"]` 数量为 0 | 主区仍存在但被静默覆盖层遮住：用 `elementFromPoint` 验证主区中心不可点击 |

同时为了跑本地浏览器，`playwright.config.ts` 增加 `channel: 'chromium'`（CI 的 `playwright install chromium` 同样提供该包），并把测试纳入独立 `tsconfig.test.json`（Node 类型只对测试可见，`src` 仍只允许浏览器环境）。

---

## 7. 变更清单

```
playwright.config.ts                  +channel: chromium
playwright.perf.config.ts             新增：性能冒烟配置（tests/perf + 生产构建）
tsconfig.json / tsconfig.app.json     拆分出 tsconfig.test.json
tsconfig.node.json                    移除 playwright.config.ts（改由 test 工程接管）
tsconfig.test.json                    新增
package.json                          +test:perf
.gitignore                            +tests/perf/results/
tests/e2e/m1-fixtures.ts              新增：ScreenDoc/IndexedDB 夹具、假时钟、左滑手势
tests/e2e/m1-widgets.spec.ts          新增 17 条
tests/e2e/m1-data-sync.spec.ts        新增 6 条
tests/e2e/m1-privacy.spec.ts          新增 3 条
tests/e2e/m1-low-tier.spec.ts         新增 4 条
tests/perf/m1-perf.spec.ts            新增 4 项性能冒烟
tests/e2e/{smoke,device,layout,today,privacy,cloud,p2p,ai,governance}.spec.ts  选择器对齐新渲染契约
docs/TESTING.md                       M1 用例清单、性能实测、清单项
docs/reports/M1-widgets-test-report.md  本报告
TODO.md                               M1「测试与文档」勾选同步
```

---

## 8. 后续建议（不改代码，供排期）

1. BUG-01 建议优先修：屏端订阅 `storage` 事件或让 `docStore` 走 BroadcastChannel，并补"控制端改动 ≤ 1s 上屏"的验收。
2. BUG-02 建议把虚拟窗口高度按容器实测行数取 `max(visibleCount + 4, 视口行数 + 2)`，或让窗口在接近底部时贴底（`start = min(start, total - size)`）。
3. BUG-03 / BUG-04 属"只读屏端手势"缺口，可与 `CalendarWidget` 已有的 `SWIPE_THRESHOLD = 48` 统一抽公共手势。
4. 首屏长任务 194 ms 需要盯：任何新增首屏依赖都可能越线，建议把 `pnpm test:perf` 挂到夜间任务，并把 194 ms 记成基线。
5. 实体机（Android 8 + 鸿蒙）帧率与 8 小时长稳必须补测，本报告的数据不能替代设备矩阵。

---

## 9. 缺陷修复记录（`feat/bugfix-m1`，2026-12-15）

> 基线 `develop@3d03154`。四条确定性缺陷 + 一条偶发竞态均已修复，对应 `test.fail` 摘除；分支内 lint / typecheck / 单测 / build / budget / E2E 全绿。

### BUG-01（P1）文档改动不推屏

- 根因：`docStore.applyDoc` 只经 `commit` 写 `localStorage`，屏端 `initDoc` 只在 `space/spec` 变化时读一次；文档从未进入 `Transport`，所以 local 与 cloud 都没有通路。
- 修复：新增 `doc` 同步域（`SyncOp.domain = 'doc'`，单字段 `json`，≤ 24 KB，整份 LWW），`applyDoc` 成功后调 `commitDoc` 走既有 `sendOps`；屏端收到 op 后投影到 IndexedDB `docs`，`docStore` 订阅该 store 并用 `validateDoc` 校验落地。local 走 BroadcastChannel、cloud / P2P 走同一条 ops 帧，内容未变不发送、收到不再回推，因此无回环（D066）。
- 验证：`m1-data-sync.spec.ts › 文档 props 改动应立即同步到已打开的屏端`（摘 `test.fail`）+ `sync-schema` / `sync-reconnect` 新增 doc 域用例。

### BUG-02（P1）hero 下最后 8 条不可达

- 根因：`TodoWidget` 窗口行数写死 `visibleCount + 4 = 14`，而 hero 容器可容纳约 21 行；滚到 `maxScroll` 时起点只到 177，末尾条目永不挂载。
- 修复：窗口行数改为 `todoWindowSize(容器高度, 实测行高, baseCount) = max(baseCount + 2, 视口行数 + 1)`，用 `useLayoutEffect` 首帧测量并在 resize 时重算；滚动起点由 `todoWindow` 夹到 `总行数 - 窗口`，到底必贴末尾。
- 代价：hero 挂载行数由 14 升到 22（不再随数据增长），`docs/specs/M1-components.md` 6.5 / TDO-01 的 DOM 上限同步改为「视口行数 + 1 / ≤ 100 节点」。
- 验证：`todo：200 条滚到底能看到最后一条`（摘 `test.fail`）+ `todoWindowSize` 单测。

### BUG-03（P2）相册只读屏端不可切图

- 根因：`AlbumWidget` 只有 `useCarousel` 定时轮播，没有 click / touch 处理。
- 修复：新增手动偏移量 `manualStep`（与定时相位相加取模），屏端点按 / 左滑下一张、右滑上一张，阈值 48 px；低配 `paused` 时手动切换仍可用；滑动后的补发 click 在 400 ms 内忽略，避免连跳两张。
- 验证：`album：只读屏端点击/滑动切到下一张`（摘 `test.fail`）。

### BUG-04（P2）记事本 flip 不能滑动翻页

- 根因：`NotebookWidget` 只有翻页按钮，没有 touch 处理。
- 修复：root 节点补 `touchstart/touchend`，仅 `mode=flip` 且多页时生效，左滑下一页、右滑上一页，阈值与日历一致（48 px）。
- 验证：`notebook：flip 模式左右滑动翻页`（摘 `test.fail`）。

### FLAKE-01（P2）P2P 重连后消息短暂消失

- 根因：`spaceStore` 的 `subscribeSnapshot` 用快照 `events` **整表替换**本地事件。P2P 直达消息先上屏、云端尚未落库时重连，快照把这条消息抹掉，直到下次补发才恢复——与并行 CPU 竞争下重连时机相关，故 6 次触发 2 次。
- 修复：新增纯函数 `mergeRoomSnapshot`：事件按 id 取并集、按 `createdAt` 倒序（同刻用 id 稳定排序）、截断 `MAX_EVENTS`；慢层 `mode` 取版本更高的一侧（同版本以服务端为准），`spec` 跟随 `mode`。先快照后增量与先增量后快照因此等价，重复 id 幂等。
- 验证：`tests/unit/room.test.ts › mergeRoomSnapshot（FLAKE-01 回归）` 四条（P2P 消息不被抹掉 / 往返顺序一致 / 排序稳定 / 本地新 mode 不回退）+ `p2p.spec.ts` 全绿。
- 说明：该竞态本身依赖时序，用确定性单测锁住「合并语义」比重复跑 E2E 更可靠；`p2p.spec.ts` 保持原样作为端到端冒烟。

### 修复后回归

| 项 | 结果 |
|---|---|
| `pnpm lint` | 0 error（28 条既有 warning） |
| `pnpm typecheck` | 通过 |
| `pnpm test` | 38 文件 / 385 条通过（新增 9 条） |
| `pnpm build` + `pnpm check:budget` | 通过；首屏 JS 146.37 KB gzip（≤170）、首次加载 153.13 KB（≤280） |
| `pnpm test:e2e` | 51 条通过，0 条 `test.fail` 残留 |
| `pnpm test:perf` | 见 `docs/TESTING.md` 最新一行 |
