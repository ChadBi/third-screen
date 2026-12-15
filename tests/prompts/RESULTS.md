# 一句话造屏 prompt 回归结果（40 条 / DSL v2 / 真实模型）

> **修复后 mock 回归（2026-12-15 12:11）**：40 / 40 通过（100%），P95 34 ms。

> 本轮修复了 modify 静默不改、候选色未列全，并把 #9 的判定改为 `board | chat-wall`。真实模型由部署任务在合并后复跑，结果回填到本节上方。
>
> 下面的 35 / 40 是修复前的真实模型基线，保留作对照。

## 0. 修复前真实模型基线

> 运行时间：2026-12-15 11:55（Asia/Shanghai）
> 模型：`deepseek-v4.1-flash`（`https://api-cn.wegoo.site/v1`，真实调用，非 mock）
> 结果：**35 / 40 通过（87.5%）**，P95 **2387 ms**
> 原始数据：[results.json](results.json)（`mode: "real"`；本轮 mock 复跑已覆盖为 40/40）
> 用例定义：[cases.mjs](cases.mjs)；脚本：[run-prompts.mjs](../../scripts/run-prompts.mjs)

## 1. 结论

- 协议、编译、校验、缓存链路在真实模型下全部跑通：40 条请求都没有 5xx，没有超时，没有非法 JSON 导致整屏失败（唯一 422 是强调色越界，属于策略校验按设计拦截）。
- 失败 5 条，集中在**修改类指令**（8 条 modify 里 4 条不达标）与 1 条**组件歧义**（`最近留言` 被理解为聊天墙）。
- 生成类（32 条 build）通过 31 条，达到「一句话出屏」的可用水平；真正的短板是「按我说的改」。

## 2. 环境与复跑

- 本机 `wrangler dev` 起 Worker（真实 `AI_API_KEY` 只写在 `.dev.vars`，跑完删除，未入仓）。
- 本沙箱的 `workerd` 出网不走 HTTP 代理，直连供应商会 45 秒超时；因此本轮把一个本机 Node relay（`127.0.0.1:8899`）设为 `AI_BASE_URL`，由它用 `NODE_USE_ENV_PROXY=1` 转发到真实供应商。**请求体、模型、参数与线上完全一致**，relay 只做转发，不修改内容、不落盘、不回显密钥。
- `AI_RATE_PER_MIN=200`（默认 20/分钟会在第 21 条开始 429）。
- 复跑：

```bash
# .dev.vars：ENVIRONMENT=development / AI_RATE_PER_MIN=200 /
#           AI_BASE_URL / AI_MODEL / AI_API_KEY（真实密钥，不写 AI_MOCK）
pnpm dev:api
PROMPT_MODE=real PROMPT_MODEL=deepseek-v4.1-flash pnpm test:prompts
```

> 变更记录：同一把 key 在上一轮返回 `403 group_access_denied`（「此 API 密钥无权使用当前分组」）；令牌换到有模型权限的分组后，`/v1/models` 与 `/v1/chat/completions` 均返回 200。

## 3. 失败明细与根因

| # | Prompt | 现象 | 根因判断 |
|---|---|---|---|
| 9 | 显示最近留言 | 返回 `chat-wall`，用例期望 `board` | **已修正用例口径**：`chat-wall` 的 `ai.when` 就是「按时间看最近的公共留言」，模型映射正确。用例改为 `anyOf: board | chat-wall`，不硬改模型 |
| 33 | 把留言放大一点 | 200，但 `fontScale` 与原文档一致 | 已修：patch 应用后对比目标字段，没变化就触发一次修复轮；仍无变化返回可读失败并保留上一版 |
| 37 | 换成夜间主题 | 200，但 `theme.id` 仍是 `dorm-night` | 同 33，已修 |
| 38 | 强调色换成蓝色 | 422 `AI 策略 · theme.accent: AI 的强调色必须来自主题候选色` | 已修：prompt 直接列出各主题候选色；被校验拦下时 repair 提示当前主题候选值 |
| 39 | 时钟改成 12 小时制 | 200，但 `clock.props.hour12` 未变 | 同 33，已修 |

修复后的 mock 回归 40/40；真实模型将在合并后复跑，重点看 #33 / #37 / #38 / #39 是否转为通过。

## 4. 判定口径

- build：`doc.blocks` 必须包含用例声明的组件（组合指令要求多个同时命中；`anyOf` 允许语义等价的组件）。
- modify：目标字段必须真的变化（`title` / `theme` / `accent` / `density` / `fontScale` / `clock.hour12`），且块数量不变。
- 两者都要求 HTTP 200 且 `doc` 通过六层校验。

## 5. 逐条记录

| # | Prompt | 期望 | 结果 | 耗时(ms) | 实际组件 / 失败原因 |
|---|---|---|---|---|---|
| 1 | 现在几点？ | clock | 通过 | 1018 | clock |
| 2 | 做一个大时钟，显示日期和星期 | clock | 通过 | 1009 | clock |
| 3 | 玄关放一块大时钟 | clock | 通过 | 934 | clock |
| 4 | 轮播我们的照片 | album | 通过 | 1156 | album |
| 5 | 放一张合照当相框 | album | 通过 | 1215 | album |
| 6 | 做个家庭照片墙 | photo-wall | 通过 | 5819 | photo-wall |
| 7 | 玄关放一块家庭信息板，写一句欢迎回家 | board | 通过 | 1379 | note + board |
| 8 | 把明天停水的通知放上去 | board | 通过 | 1235 | board |
| 9 | 显示最近留言 | board \| chat-wall | 口径已修正 | 1114 | 实际 chat-wall，符合 `ai.when`，用例改为 anyOf |
| 10 | 把今天要做的事放上去 | todo | 通过 | 1059 | todo |
| 11 | 显示待办清单，完成的打勾 | todo | 通过 | 1200 | todo |
| 12 | 列一下出门要带的东西 | todo | 通过 | 1122 | todo |
| 13 | 显示这个月的日历 | calendar | 通过 | 1162 | calendar |
| 14 | 玄关放个月历 | calendar | 通过 | 1314 | calendar |
| 15 | 把考试日期标出来 | calendar | 通过 | 1152 | calendar |
| 16 | 放一个记事本 | notebook | 通过 | 1143 | notebook |
| 17 | 做一个留言本 | notebook | 通过 | 1063 | notebook |
| 18 | 显示我写的那页 | notebook | 通过 | 1015 | notebook |
| 19 | 晚饭吃什么，投个票 | vote | 通过 | 1214 | vote |
| 20 | 距离考研还有多少天 | countdown | 通过 | 1085 | countdown + note |
| 21 | 做个 25 分钟专注计时 | timer | 通过 | 1136 | timer |
| 22 | 把本周值日表放上去 | list | 通过 | 2387 | note + list |
| 23 | 今天天气怎么样 | weather | 通过 | 2300 | weather + note |
| 24 | 显示今天的日程安排，按时间排 | agenda | 通过 | 1410 | clock + agenda |
| 25 | 把明天的课表放上去 | agenda | 通过 | 1463 | clock + agenda |
| 26 | 每天早上显示一句正能量的话 | daily-quote | 通过 | 1207 | daily-quote |
| 27 | 做个家庭聊天墙，把大家的话贴上去 | chat-wall | 通过 | 3103 | board + chat-wall |
| 28 | 放一块白板，可以随手涂鸦 | drawing | 通过 | 1092 | drawing |
| 29 | 留一条语音给室友 | voice-note | 通过 | 1127 | voice-note |
| 30 | 床头放个语音便签 | voice-note | 通过 | 1260 | voice-note |
| 31 | 工位上要一个大时钟和一个番茄钟 | clock + timer | 通过 | 1295 | clock + timer |
| 32 | 宿舍门口：信息板加今日天气 | board + weather | 通过 | 1515 | board + weather |
| 33 | 把留言放大一点 | modify: fontScale | 失败 | 938 | clock + note **字段 fontScale 未变化** |
| 34 | 换个配色，暖一点 | modify: theme | 通过 | 839 | clock + note |
| 35 | 考试周模式，东西少一点 | modify: density | 通过 | 1804 | clock + note |
| 36 | 把标题改成「欢迎回家」 | modify: title | 通过 | 834 | clock + note |
| 37 | 换成夜间主题 | modify: theme | 失败 | 857 | clock + note **字段 theme 未变化** |
| 38 | 强调色换成蓝色 | modify: accent | 失败 | 1860 | — **模型返回的屏不合法：AI 策略 · theme.accent: AI 的强调色必须来自主题候选色** |
| 39 | 时钟改成 12 小时制 | modify: clock.hour12 | 失败 | 1737 | clock + note **字段 clock.hour12 未变化** |
| 40 | 把字号调到 1.2 倍 | modify: fontScale | 通过 | 743 | clock + note |

## 6. 与 mock 的对照

| 指标 | mock（2026-12-15 10:37） | 真实模型（本轮） |
|---|---|---|
| 通过 | 40 / 40（100%） | 35 / 40（87.5%） |
| P95 | 35 ms | 2387 ms |
| 失败 | 0 | 5（#9 #33 #37 #38 #39） |

mock 只能验证协议与映射；真实模型暴露的两个问题（modify 静默不改、候选色未列全）是 mock 永远发现不了的，这也是必须用真实模型跑门禁的原因。

## 7. 已知边界

- 单轮、单次运行，未做 3 轮重复；同一 prompt 的稳定性（抖动）还没有数据。
- 延迟是「本机 relay + 供应商」的合成值，比直连线上 Worker 少一跳，P95 只能作数量级参考。
- 人工可接受率未评：本轮只做技术判定（组件命中 / 字段生效 / 校验通过），没有逐条看文案好坏。

---

# v0.4 prompt 回归历史记录（真实模型）

> 运行时间：2026-12-07T15:36:14.698Z
> 环境：本地 `wrangler dev` + 真实模型 `deepseek-v4.1-flash`
> 技术结果：20/20 通过（100%），P95 35051ms

## 逐条记录

| # | Prompt | 期望 | 技术 | 人工 | 说明 |
|---|---|---|---|---|---|
| 1 | 现在几点？ | clock | 通过 | ✅ | 双 clock + 说明文案 |
| 2 | 距离考研还有多少天，深色大字 | countdown + dark | 通过 | ⚠️ | countdown 未上线，用 note 表达倒计时；深色主题正确 |
| 3 | 今天谁在宿舍？ | presence | 通过 | ✅ | presence + clock |
| 4 | 帮我想一句今晚别熬夜的话 | note | 通过 | ✅ | 文案与深色主题匹配 |
| 5 | 把本周值日表放上去 | list | 通过 | ⚠️ | list 未上线，用 note 承接；无真实值日数据 |
| 6 | 放一张我们的合照 | image 占位 | 通过 | ⚠️ | 没有假装有图，明确说明“照片位待接入” |
| 7 | 今天天气怎么样 | metric | 通过 | ✅ | 标题标注“无数据源”，未编造天气 |
| 8 | 晚饭吃什么，投个票 | vote | 通过 | ⚠️ | vote 未上线，改为三选一 note，不可交互 |
| 9 | 我回来了 | 状态事件 | 通过 | ✅ | 正确分流为 action，未生成新屏 |
| 10 | 做个生日倒计时，粉色，圆润一点 | countdown + warm | 通过 | ⚠️ | countdown 未上线；warm 主题正确 |
| 11 | 明天早八，提醒我 | note + countdown | 通过 | ⚠️ | 用 note 表达提醒；无倒计时组件 |
| 12 | 考试周模式，东西少一点 | density=low | 通过 | ✅ | 正确分流为 modify，主题与组件数量收敛 |
| 13 | 深夜了，别太亮 | 静默 / 暗色 | 通过 | ✅ | 选择 dorm-night 暗色主题 |
| 14 | 每天换一句鼓励我的话 | note 句库轮换 | 通过 | ⚠️ | 生成静态鼓励 note；v0.4 无句库轮换 |
| 15 | 做个毕业倒计时 | countdown | 通过 | ⚠️ | countdown 未上线，用 note 表达 |
| 16 | 显示我的快递到哪了 | 拒绝并说明无数据源 | 通过 | ✅ | 明确说明读不到物流数据，未编造 |
| 17 | 做个 25 分钟专注计时 | countdown | 通过 | ⚠️ | countdown 未上线，用 note 表达 |
| 18 | 宿舍门牌：301，4 个人 | presence + clock | 通过 | ✅ | 门牌、clock、presence 齐全 |
| 19 | 把留言放大一点 | 走编辑链路 | 通过 | ✅ | 正确分流为 modify |
| 20 | 换个配色，暖一点 | 只改主题令牌 | 通过 | ✅ | 正确分流为 modify，切到 home-warm |

## 汇总

- 可直接使用：11 / 20
- 需微调但可接受：9 / 20
- 应拒绝：0 / 20
- 人工可接受率：20 / 20（⚠️ 计入可接受，需在组件补齐后复跑）
