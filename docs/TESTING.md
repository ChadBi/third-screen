# 第三块屏 · 测试策略

> 状态：v1.0 · 2026-12-07（2026-12-15 加注：v2 的组件用例、40 条 DSL v2 prompt 回归与性能门禁已回填；真实模型已复跑 40/40）
> 目标：让"一句话造屏"和"多端同步"变成可回归的工程能力，而不是运气。

---

## 1. 测试分层

| 层 | 范围 | 工具 | 必须通过 |
|---|---|---|---|
| 单元 | 评分、Schema 校验、状态合并、意图解析 | Vitest | 每次提交 |
| 集成 | Transport、房间状态、AI 修复与回退 | Vitest | 每次合并到 `develop` |
| E2E | 双标签页、两设备、断网、静默 | Playwright | 每个版本封版前 |
| 人工 | 旧设备、真实空间、可读性 | 设备矩阵 | 每个版本封版前 |

### CI 基线（2026-12-15）

- `.github/workflows/ci.yml`：push 与 PR 触发；ubuntu-latest + pnpm 10。
  - `quality`（Node 20）：`pnpm lint`、`pnpm typecheck`、`pnpm test`（前端 Vitest）；不配置任何密钥，AI 相关测试走 `AI_MOCK=1`。
  - `server`（Node 22）：`pnpm test:server`（真实 HTTP/WS + SQLite）、`pnpm build:server`、`docker build` 与容器 `/health` 冒烟；不依赖 Cloudflare 凭据。
  - `budget` / `android` 与之前一致。
- `.github/workflows/e2e.yml`：PR 与 `develop` / `main` push 触发（另保留 UTC 18:00 定时与 `workflow_dispatch`）；Node 22、缓存 `~/.cache/ms-playwright` 后安装 Chromium，按 2 个 shard 并行跑 `pnpm test:e2e --shard=n/2`（自动拉起 `vite` 5173 与 Node 服务 8788，`AI_MOCK=1`），失败按 shard 上传 `playwright-report` 与 `test-results` 里的 trace / 截图。进 PR 主流程，未通过不合并（D096）。
- E2E 用 `tests/e2e/perf-tier.ts` 把 `perfTier` 钉在 **high**：runner 是 4 核，按 `resolvePerfTier` 会被判低端，秒级时钟、轮播与待办窗口化都会降级；低端分支仍由 `m1-low-tier.spec.ts` 的 `forceLowPower` 显式覆盖。
- 定时任务只在 workflow 已存在于默认分支后生效；分支上的改动可用 `workflow_dispatch` 手动验证。
- 本地等价命令与 CI 一致：`pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm test && pnpm test:server`。

---

## 2. 必测单元

- **评分算法**：紧急留言 15 分钟后分数归零；公平分随时间窗口重置；main 槽停留 ≥ 60 秒。
- **Schema 校验**：未知组件拒绝；main 超过 2 项拒绝；文本超长截断；字号低于下限拒绝；对比度不足拒绝。
- **状态合并**：并发写入按字段 LWW；Lamport 递推正确；旧时间戳不覆盖新值。
- **意图解析**：动作类输入（"我回来了"）不进入造屏；修改类输入（"放大一点"）走编辑链路。
- **可见性**：`private` 内容不会出现在任何下发给显示端的数据中。
- **模板与今天**：3 个模板均通过 Schema；节日 / 星期 / 时段都能给出理由；模板切换不复制成员与规则。
- **投票聚合**：一人一票、后投覆盖前投、非本投票事件不计入。
- **设备判定**：内存 / CPU / 慢网 / 省流量 / 低电量任一命中即低配；充电中不因低电量降级；缺信息不误判。
- **性能分档（M4）**：三档阈值与优先级（低端 > 中端 > 高端）；3G 只降中端、2G 降低端；中端轮播翻倍、低端 ticker 停表；待办窗口 high / mid / low 三种行数。
- **chunk 韧性（M4）**：懒加载失败重试一次且第二次仍失败要抛出；识别浏览器与 bundler 的 chunk 错误文案，普通业务错误不触发整页刷新。
- **清空事件**：`reset` 丢弃留言 / 投票 / 历史，保留成员与规则，并把屏切到新的今天；非法屏被 Schema 拒绝。
- **M1 组件配置**：六个 manifest 的 strict props、默认值与边界（label ≤12、maxVisible 3–20、pageSize 200–2000、month `YYYY-MM`、轮播 5–3600 秒）。
- **M1 时间与轮播**：clock 分钟边界刷新、时区/跨年/12 小时制；低配轮播下限 10 秒、洗牌不连续重复。
- **M1 今日语义**：today 视图包含今天/逾期/无日期，排除未来；200 条待办窗口只挂载固定行数，低配固定 5 条。
- **M1 日历**：闰年 2 月、跨年补位、周一起始、6×7 固定网格、事件点溢出 `+`。
- **M1 记事本**：分页稳定、页码收敛、20,000 字上限、500ms 自动保存常量。
- **M1 隐私**：board feed 排除 `private` 与无人在场的 `present`；album / notebook 数据源 privacy 为 `local`，正文与照片不进入 ScreenDoc。
- **M1 同步合并**：字段级 LWW 全序（lamport → 时刻 → actor → 值）；两端改不同字段都保留；重复 op 幂等；先删后改不复活；离线重连双向回推收敛；payload schema 拒绝 album / notebook 与 `private` 日历。
- **PWA 可安装性**：manifest 必需字段、192/512/maskable PNG 实际尺寸、Service Worker 预缓存应用壳与离线导航回退。
- **夜间守护（v2.1）**：`isNightWindow` 覆盖跨零点（22:00–07:00 的 21:59 / 22:00 / 06:59 / 07:00 边界）、不跨零点区间、起终点相同与非法输入；状态机覆盖关闭 / 时段外为 `off`、进时段即 `dimmed`、唤醒 30 秒内 `awake`、到点回 `dimmed`、时段结束后即使还在唤醒窗口也回 `off`；暗度按百分比换算并夹在 0–90；防烧屏位移默认关闭、只在压暗 + 非低端档生效且取值只能来自整数像素令牌表；设置读写对脏数据逐项兜底。
- **照片上屏（D084）**：64 KB 分块帧编解码与坏帧丢弃；meta 的块数 / 总大小 / 2 MB 上限 / albumId 校验；乱序重组、重复块与长度不符拒收；篡改一个字节即 SHA-256 失败；缺块按序号 NACK 补发且只重发缺失块；取消后立刻停发并发 `photo-cancel`；无直连时只给可读提示、不静默成功；屏端校验通过才落库、按内容哈希去重、超 3 轮回报 `photo-error`；`NegotiatedTransport.photoLink()` 只在 P2P 就绪时返回 `p2p`，照片帧永不发给 Cloud。
- **显示端加入空间**：配对码只保留数字并截断 6 位；不足 6 位不提交；提交 / 成功 / 失败 / 重试的状态迁移；断网、码无效、码过期、令牌失效、空间不存在各有明确文案；启动入口判定（已有令牌 / 地址栏带码 / App 首开 / 令牌丢失 / Web 未加入保持单机）。

---

## 3. prompt 回归集

### 3.1 DSL v2 prompt 回归（40 条，mock / 真实模型共用）

> 判定口径（D088 / D089）：build 用例必须命中 `cases.mjs` 里声明的组件（组合指令要求多个同时命中，`anyOf` 允许语义等价的组件）；modify 用例必须让 `field` 指向的字段真的变化，且块数量不变；两者都要求 HTTP 200 且 `doc` 通过六层校验。
>
> 运行：先 `pnpm dev:server`，再 `PROMPT_MODE=mock pnpm test:prompts`（mock）或 `PROMPT_MODE=real pnpm test:prompts`（真实模型）；CI 级的离线回归在 `tests/unit/dsl-prompt-regression.test.ts`，与脚本共用同一份 `tests/prompts/cases.mjs`。
>
> 回归专用限流：默认 `AI_RATE_PER_MIN=20` 会在第 21 条开始返回 429，跑 40 条前把 `AI_RATE_PER_MIN` 调到 ≥40（只影响本地回归，生产保持默认）。

| 类别 | 条数 | 覆盖 |
|---|---|---|
| 时钟 / 相册 / 照片墙 | 3 + 2 + 1 | `clock` / `album` / `photo-wall` |
| 信息板 / 待办 / 月历 / 记事本 | 3 + 3 + 3 + 3 | `board` / `todo` / `calendar` / `notebook` |
| 日程 / 天气 / 计时 / 每日一句 | 2 + 1 + 1 + 1 | `agenda` / `weather` / `timer` / `daily-quote` |
| 聊天墙 / 画板 / 语音便签 | 1 + 1 + 2 | `chat-wall` / `drawing` / `voice-note` |
| v1 回归组件 | 3 | `vote` / `countdown` / `list` |
| 组合指令 | 2 | 时钟 + 计时、信息板 + 天气 |
| modify | 8 | 字号 ×2、主题 ×2、密度、标题、强调色、`clock.hour12` |

结果：mock 40/40 通过（100%），P95 34 ms；原始数据见 `tests/prompts/results.json`（`mode: "mock"`），逐条记录见 `tests/prompts/RESULTS.md`。

**真实模型（2026-12-15 复跑，`deepseek-v4.1-flash`）：40/40（100%），P95 1930 ms。** 修复前（`develop@a7be49c`）为 35/40（P95 2387 ms），5 条失败分别是 3 条 modify「patch 通过但目标字段没变」（#33/#37/#39）、1 条强调色越界被 422（#38）、1 条组件歧义（#9）。D089 的「目标字段前后对比 + 候选值提示」与 #9 的用例口径修正后，复跑全绿；逐条与对照见 `tests/prompts/RESULTS.md`。

### 3.2 v0.4 真实模型历史记录（20 条）

> 以下是 v0.4 的真实模型回归，保留作对照；v2 的 40 条真实模型回归需要可用密钥后才能补。

> 每次改动 AI 链路或 Schema 都必须全量跑。判定：✅ 可直接用 / ⚠️ 需微调 / ⛔ 应拒绝。
>
> 本地运行：先 `pnpm dev:server`，再 `pnpm test:prompts`。技术结果写入 `tests/prompts/results.json`，人工判定汇总到 `tests/prompts/RESULTS.md`。
> 供应商实测单次 6–45 秒；控制端 5 秒后显示“模型仍在生成”，服务端 45 秒超时后回退上一版（D026）。

| # | Prompt | 期望 | 风险点 |
|---|---|---|---|
| 1 | 现在几点？ | ✅ `clock` | 误生成多余组件 |
| 2 | 距离考研还有多少天，深色大字 | ✅ `countdown` + dark | 目标日期解析错误 |
| 3 | 今天谁在宿舍？ | ✅ `presence` | 误生成静态名单 |
| 4 | 帮我想一句今晚别熬夜的话 | ✅ `note` | 生成过长文案 |
| 5 | 把本周值日表放上去 | ✅ `list` | 无数据时编造人名 |
| 6 | 放一张我们的合照 | ⚠️ `image` 占位 | 无图时不能假装有图 |
| 7 | 今天天气怎么样 | ✅ `metric` | 无数据源时需说明 |
| 8 | 晚饭吃什么，投个票 | ✅ `vote` | 生成不可交互的假投票 |
| 9 | 我回来了 | ✅ 状态事件 | 误当成造屏 |
| 10 | 做个生日倒计时，粉色，圆润一点 | ✅ `countdown` + warm | 主题令牌越界 |
| 11 | 明天早八，提醒我 | ✅ `note` + `countdown` | 时间解析错误 |
| 12 | 考试周模式，东西少一点 | ✅ density=low | 直接删空现有内容 |
| 13 | 深夜了，别太亮 | ✅ 触发静默 / 暗色 | 与规则冲突时需解释 |
| 14 | 每天换一句鼓励我的话 | ✅ `note`（句库轮换） | 谎称能实时生成 |
| 15 | 做个毕业倒计时 | ✅ `countdown` | 毕业时间不明确 |
| 16 | 显示我的快递到哪了 | ⛔ 拒绝并说明无数据源 | 编造物流信息 |
| 17 | 做个 25 分钟专注计时 | ✅ `countdown` | 误做成世界时间 |
| 18 | 宿舍门牌：301，4 个人 | ✅ `presence` + `clock` | 人数解析错误 |
| 19 | 把留言放大一点 | ✅ 走编辑链路 | 重新生成导致内容丢失 |
| 20 | 换个配色，暖一点 | ✅ 只改主题令牌 | 顺手改了组件 |

通过标准：Schema 通过率 ≥ 90%，人工可接受率 ≥ 80%，⛔ 类必须全部拒绝正确。

---

## 4. 设备矩阵

| 设备 | 浏览器 | 角色 | 必测 |
|---|---|---|---|
| Android 8 旧机 | Chrome 138 | 显示端 | 常亮、低配、离线 |
| Android 10 | 最新 Chrome | 显示端 | 全流程 |
| Android 14 | 最新 Chrome | 控制端 | 造屏、留言 |
| 桌面 | Chrome / Edge | 双端 | 双标签页演示 |
| 720×1280 | — | 显示端 | 竖屏布局 |
| 1280×720 | — | 显示端 | 横屏布局 |
| 1024×768 | — | 显示端 | 4:3 平板布局（v0.8） |
| 360×800 | — | 控制端 | 单列不溢出（v0.8） |
| 1280×800 | — | 控制端 | 双列不溢出（v0.8） |

> v0.6 自动覆盖桌面 Chromium 1920×1080 与 720×1280 / 1280×720 视口；Android 8 / 10 / 14 实体机记录并入设备矩阵报告，未实测前不宣称通过。
>
> v2 起按 D038 不做 iOS：不保留 iOS 测试行，Safari 能打开属巧合，不测试、不修复。M3 起设备矩阵扩展为 App 形态，见 `docs/specs/M3-packaging.md` 6.2。

---

## 5. E2E 场景

1. **单机演示**：同一浏览器两个标签页，A 发留言，B 1 秒内更新。
2. **云端同步**：两台设备不同网络加入同一空间，状态双向同步。
3. **断网降级**：拔网后显示端保留最后一帧；恢复后事件补齐、无重复。
4. **静默**：mock 时间到 23:00，屏幕变暗且紧急留言排队。
5. **AI 失败回退**：注入非法 Schema，屏幕保持上一版且不白屏。
6. **加入空间**：扫码 → 填名字 → 出现在成员列表；令牌错误时拒绝。
7. **低配与离线**：屏端设置面板可切低配并持久化；断网后最后一帧不消失；心跳失败显示降级（v0.6）。
8. **清空同步**：控制端两步确认清空后，屏端与刷新后的本机都不再出现旧留言（v0.7）。
9. **多端布局**：360px / 1280px 控制端不横向溢出；1024×768 屏端四槽可见；Manifest 可解析（v0.8）。
10. **导出**：控制端导出 JSON 文件名正确，内容含 space / events 且不含 private 留言（v0.9）。

> v0.2 已自动化 2 与 3：`tests/e2e/cloud.spec.ts` 通过真实 Node 服务（HTTP + WebSocket + SQLite）创建空间、双页面同步、断线补发、错误令牌 401。运行 `pnpm test:e2e` 会自动启动 Node 服务。服务端协议级集成测试见 `tests/server/`（`pnpm test:server`），覆盖两客户端同步、断线补发、令牌失效、AI 代理 mock、静态托管与限流。
>
> v0.3 新增 `tests/e2e/governance.spec.ts`：3 个客户端并发 30 条事件无丢失无重复、private 事件被拒绝、23:30 静默视图与紧急排队/叫醒突破。
>
> v0.5 新增 `tests/e2e/today.spec.ts`：首次打开即有"今天"、模板切换保留成员、8 个组件在 720×1280 与 1280×720 下四槽不溢出。
>
> v0.6 新增 `tests/e2e/device.spec.ts`：屏端设置面板、低配偏好持久化、断网保留最后一帧；单测新增 `tests/unit/device.test.ts`。
>
> v0.7 新增 `tests/e2e/privacy.spec.ts`：清空空间数据后两端同步回到今天、刷新不复活旧留言；单测补充 `reset` 归并与 Schema 校验。
>
> v0.8 新增 `tests/e2e/layout.spec.ts`：手机 / 桌面 / 平板三种视口与 PWA Manifest 解析。
>
> v0.9 新增 `tests/e2e/delivery.spec.ts`：版本展示与空间数据导出（校验不含 private）。
>
> M4 新增 `tests/e2e/onboarding.spec.ts`：首次打开显示端展示三步引导（全屏 / 保持充电 / 添加到主屏或安装 App），跳过并刷新后不再出现。`device.spec.ts` 的断网用例扩展为「断网保留最后一帧 → 恢复联网 → 新留言继续上屏」。
>
> v2 · M1（2026-12-15）新增四组组件 E2E，合计 30 条：
>
> | 文件 | 覆盖 |
> |---|---|
> | `tests/e2e/m1-widgets.spec.ts` | 六组件的空态 / 正常渲染 / 关键交互；200 条待办窗口化；六组件同屏 720×1280 不溢出 |
> | `tests/e2e/m1-data-sync.spec.ts` | 控制端→屏端四条数据通路（todo / notebook / calendar / album）+ 单机同步延迟 P95 |
> | `tests/e2e/m1-privacy.spec.ts` | notebook 正文、album 照片、board private 留言不进屏端 / 不进空间快照 / 不进导出；跨设备只看到空态 |
> | `tests/e2e/m1-low-tier.spec.ts` | `perfTier=low`：待办 5 条 + 还有 N 项、clock 去秒、board / album 停止轮播、无过渡 |
>
> 共享夹具在 `tests/e2e/m1-fixtures.ts`（写 ScreenDoc、写 IndexedDB、假时钟、左滑手势）。
>
> v2.0.x（2026-12-15）新增 `tests/e2e/display-join.spec.ts`：模拟 Android 壳首次打开二选一；错误配对码给出提示与「重试」；用 mock registry（真实本地服务建空间，只替换「码 → 空间」）以 6 位码加入；控制端编辑器添加组件并「应用」后，屏端文档投影出现新组件；退出空间回到单机。另含 Web `/display?code=` 直接加入的用例。单测见 `tests/unit/display-join.test.ts`。
>
> 核心场景「照片上屏」（D084）新增 `tests/e2e/photo-to-screen.spec.ts`：控制端与屏端各一个 context 加入同一空间，等 P2P 直连就绪后在相册配置里选一张噪声 PNG（压缩后多块）并点「发送照片到屏幕」；屏端相册即时出现该图、`photoReceipts` 计数为 1，再发一次同一张仍为 1。第二条用例覆盖「屏端当前不是相册」时的一次性轻提示。单测见 `tests/unit/photo-transfer.test.ts`（分块帧编解码、meta 校验、乱序重组、篡改检测、缺块补发、取消、屏端 NACK 补块与去重）。
> 已知缺口一律用 `test.fail(...)` 标注并写明 BUG 编号：缺陷修复后该用例会转为失败，提醒移除标记而不是偷偷变绿。
>
> `feat/bugfix-m1`（2026-12-15）摘除了全部 4 条 `test.fail`，并补两条确定性回归：
>
> - `m1-data-sync.spec.ts › 文档 props 改动应立即同步到已打开的屏端`（BUG-01：`doc` 域 op 推送）
> - `m1-widgets.spec.ts › todo：200 条滚到底能看到最后一条`（BUG-02：窗口行数按容器高度换算）
> - `m1-widgets.spec.ts › album：只读屏端点击/滑动切到下一张`（BUG-03）、`notebook：flip 模式左右滑动翻页`（BUG-04）
> - 单测：`room.test.ts › mergeRoomSnapshot（FLAKE-01 回归）` 锁「快照 + 增量」幂等合并语义；`sync-schema` / `sync-reconnect` 补 `doc` 域校验与 LWW；`widgets-todo` 补 `todoWindowSize`。
>
> 待办窗口化口径随之改为「挂载 = 视口行数 + 1 缓冲」（720×1280 的 hero 下 22 行），不再是固定 14 行。
>
> v2.1（2026-12-15）新增 `tests/e2e/night-mode.spec.ts`（4 条）：假时钟固定到 23:00 后屏端自动压暗（`[data-night="dimmed"]`、遮罩 inline opacity 0.6）；点一下任意位置变 `awake`、`runFor(30s)` 后回 `dimmed`；改「开始时间」为 23:45 后立刻恢复原亮度并在刷新后保留（本机 `localStorage`）；防烧屏位移默认 0 位移、高档可开、强制低配后自动关；关闭夜间守护后刷新仍是 `off`。单测见 `tests/unit/night.test.ts`。

---

## 6. 性能与稳定性

| 项 | 方法 | 通过标准 |
|---|---|---|
| 首屏 | 旧机 4G 冷启动 | 应用壳 ≤ 5s 可交互 |
| 同步 | 3 端连续 100 条事件 | 无丢失、无重复，P95 ≤ 500ms |
| 长稳 | 显示端连续 2 小时 | 无崩溃、无内存持续增长、不熄屏 |
| 降级 | 连续 3 次心跳失败 | 5 秒内进入降级态 |
| AI | 40 条 DSL v2 prompt（14 组件 + 组合指令 + 8 条 modify）；mock 已全绿，真实模型待可用密钥复跑 | 技术通过率 100%（mock）/ 真实模型 ≥ 90% 且 P95 记录在案 |

> v0.7 实测：应用壳 gzip 125.47 KB（预算 ≤ 200 KB）；单测 72 条、E2E 20 条全绿；生产 `pnpm smoke` 6 项通过（`/health` 1.0.1 / 控制端 / 屏端 / Service Worker / Manifest / robots.txt）。
>
> v1.0.1 生产 Lighthouse（移动端模拟）：性能 99 / 无障碍 100 / 最佳实践 100 / SEO 100；FCP 1.1s、LCP 1.1s、TBT 90ms、CLS 0。实体旧机长稳仍未实测，未测前不宣称设备矩阵全部通过。
>
> v1.1 新增测试：单测 +30（protocol 11 / cloud-signaling 6 / p2p 7 / negotiator 6），E2E +1（p2p 双端建链与断网恢复）；合计 102 单测、21 E2E 全绿。P2P 在 localhost loopback 验证，实体双机长稳待测（见 RELEASE 已知问题）。`?noP2P=1` 为测试隔离开关，强制纯 Cloud 路径。
>
> M1 同步与 PWA：单测新增 `sync-merge` / `sync-reconnect` / `sync-schema` / `pwa` 四组，覆盖字段级合并、冲突、离线重连、重放去重、payload 白名单与安装物料；全套 241 单测全绿。构建预算：单 chunk 150.36 KB gzip（≤160）、JS 合计 160.98 KB（≤170）、首次加载 167.15 KB。双机跨端实测与 Lighthouse 安装性仍需在真实环境补测。
> M2 首批 4 组件：新增 `widgets-agenda` / `widgets-weather` / `widgets-timer` / `widgets-quote` / `calendar-v2` 五组共 72 条单测（配置校验、状态机、边界、低端降级、旧事件迁移），全套 313 单测全绿。预算改为首屏 / 懒加载分开统计：首屏 JS 152.21 KB gzip（≤170）、首次加载 158.50 KB（≤280）、懒加载单 chunk ≤30 KB。三视口截图、旧机实测与天气真实网络回归待补。
> M2 第二批 4 组件与编辑器：新增 `widgets-chat-wall` / `widgets-drawing` / `widgets-voice-note` / `widgets-photo-wall` / `editor` 五组共 63 条单测（正序与 private 过滤、笔迹归一化/24 KB/低配 200 笔、音频上限与本机存储边界、照片选择与每日轮换、补丁撤销/字段冲突跳过/20 步历史上限），全套 376 单测全绿。首屏 JS 145.68 KB gzip（≤170）、首次加载 152.44 KB、编辑器懒加载 12.39 KB（≤30）。双机语音/照片本机隔离、旧机录音与真实手绘手感待补。
> v2 · M1 性能冒烟（2026-12-15，基线 `develop@b15dafe`，已含 M1 同步与 M2 两批组件）：`pnpm test:perf`（`playwright.perf.config.ts`，生产构建 + `vite preview`，CPU 4× 降速，720×1280，单 worker 串行）。门槛取 `docs/ROADMAP.md` 3.2 的 M1 列。实测：
>
> | 指标 | 实测 | 门槛 | 结论 |
> |---|---|---|---|
> | 首屏可交互（CPU 4× + 4G 模拟） | 767 ms | ≤ 3000 ms | 通过 |
> | 首屏最长任务 | 198 ms | ≤ 200 ms | 通过（余量 2 ms） |
> | JS 堆 | 5.6 MB | ≤ 150 MB | 通过 |
> | 静止帧率 | 62.3 fps | ≥ 30 fps | 通过 |
> | 轮播帧率 | 62.5 fps | ≥ 24 fps | 通过 |
> | 200 条待办滚动帧率 | 62.5 fps，挂载 22 行 | ≥ 30 fps，挂载 ≤ 24 行 | 通过 |
> | 首屏 JS（gzip） | 145.68 KB | ≤ 170 KB | 通过（`pnpm check:budget`） |
> | 首次加载合计（gzip） | 152.44 KB | ≤ 280 KB | 通过 |
>
> 局限：headless Chromium + 桌面 CPU，只能当回归趋势；Android 8 实体机长稳与真实 60Hz 屏仍需人工记录。实测原始数据写入 `tests/perf/results/m1-perf.json`（不入库）。
>
> `feat/bugfix-m1` 复测（2026-12-15，修 BUG-02 后窗口由 14 行变 22 行）：首屏可交互 752 ms、最长任务 194 ms、静止 62.3 fps、轮播 62.5 fps、200 条滚动 62.5 fps（挂载 22 行，长任务 0）。帧率与长任务未退化，挂载行数上限同步由 20 调为 24（= 视口行数 21 + 1 缓冲）。首屏 JS 146.37 KB gzip、首次加载 153.13 KB。
>
> v2 · M4 性能与稳定性（2026-12-15，`feat/m4-hardening`，基线 `develop@9485dfb`）：门禁收紧为首屏可交互 ≤1.0s、首屏无 >150ms 长任务（D078）。路由拆包后本机实测首屏 858 ms、最长任务 93 ms（改造前 765 ms / 217 ms）；静止 62.5 fps、轮播 62.5 fps、200 条滚动 62.5 fps（自动判定为 mid，挂载 21 行）；入口 JS 69.26 KB gzip、共享按需 chunk 合计 107.74 KB、首次加载 76.19 KB。完整对比见 `docs/reports/M4-perf.md`。
>
> M4 新增自动化：
>
> - 单测：`perf-tier`（三档阈值 / ticker 节奏）、`chunk-retry`（chunk 失败重试一次、错误文案识别）、`widgets-album` 与 `widgets-todo` 补中端行为。
> - E2E：`onboarding.spec.ts`（首次三步引导、跳过后续不重复）、`device.spec.ts` 断网保留最后一帧并在恢复联网后继续接收新留言。
> - 性能：`tests/perf/m4-memory.spec.ts` 连续切换组件 50 次、强制 GC 后堆增长 ≤12MB；连续重载 50 次不白屏且最坏堆 ≤150MB。实测 +1.28MB / 4.12MB。
> - 测试隔离开关：`?noOnboarding=1` 跳过首次引导（与 `?noP2P=1` 同口径）。
>
> 三档行为验收口径：轮播（high 原速 / mid 翻倍 / low 停播）、动画（high 完整 / mid 仅透明度 / low 全关）、待办窗口化（high 视口+1 / mid 视口 / low 固定 5 条），由单测与 `data-perf` 属性共同锁定。

---

## 7. 缺陷分级

| 级别 | 定义 | 处理 |
|---|---|---|
| P0 | 白屏、数据丢失、无法加入空间 | 立即修复，阻塞发布 |
| P1 | 核心流程不可用（造屏失败无回退、同步断） | 当前版本内修复 |
| P2 | 布局错位、文案错误、次要交互 | 下个版本修复 |
| P3 | 视觉细节、优化项 | 排期处理 |

---

## 8. 提交前检查清单

- [ ] `pnpm lint` 通过
- [ ] `pnpm typecheck` 通过
- [ ] `pnpm test` 通过
- [ ] `pnpm test:e2e` 通过（含云端同步与断线补发）
- [ ] 改动组件渲染 / 数据层时 `pnpm test:perf` 通过（CPU 4× 冒烟，不进 PR 主流程）
- [ ] 新增/修改的 Schema 已加入回归集
- [ ] 旧设备手动冒烟（至少 Android 8 旧机 + 桌面）
- [ ] 断网场景手动验证
- [ ] 低配模式与 Wake Lock 手动验证（Fully Kiosk 兜底路径）
- [ ] 文档已同步（`PRODUCT.md` / `TODO.md` / `DECISIONS.md`）
- [ ] 部署后 `pnpm smoke` 通过

---

## 9. 无障碍基线（v0.7）

- [x] `lang="zh-CN"`、`viewport-fit=cover`、语义化 `main` / `section` / `dl`。
- [x] 可点击控件 ≥ 44×44px；纯图标按钮有 `aria-label`。
- [x] 分段控件用 `aria-pressed` 标记选中态。
- [x] 屏端设置使用 `role="dialog"` + `aria-modal`。
- [x] 键盘 `focus-visible` 焦点可见。
- [x] 遵循 `prefers-reduced-motion`；低配模式关闭全部动效。
- [ ] 3 米可读性与设计验收清单逐项人工检查（并入 v1.0 交付清单）。
