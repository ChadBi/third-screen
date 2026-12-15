# 一句话造屏 prompt 回归结果（40 条 / DSL v2）

> 运行时间：2026-12-15 10:37（Asia/Shanghai）
> 环境：本地 `wrangler dev` + `AI_MOCK=1`（**未调用真实模型**，原因见第 2 节）
> 结果：**40 / 40 通过（100%）**，P95 **35 ms**
> 原始数据：[results.json](results.json)（`mode: "mock"`）
> 用例定义：[cases.mjs](cases.mjs)；脚本：[run-prompts.mjs](../../scripts/run-prompts.mjs)

## 1. 本轮做了什么

- 用例由 26 条扩到 **40 条**：32 条 build（覆盖 14 个主力组件，含 2 条组合指令）+ 8 条 modify。
- 判定不再只判「HTTP 200 有 doc」，而是**逐条校验语义**：
  - build：返回的 `doc.blocks` 必须包含期望组件（组合指令要求多个组件同时命中）。
  - modify：目标字段必须真的变化（`title` / `theme` / `accent` / `density` / `fontScale` / `clock.hour12`），且块数量不变。
- mock 补齐 `agenda` / `daily-quote` / `chat-wall` / `drawing` / `voice-note` / `photo-wall` 六个组件与一组新 patch 操作，保证同一套 40 条既能在 mock 单测里跑，也能在真实模型下跑。
- `#6 做个家庭照片墙` 的期望由 `album` 改为 `photo-wall`：聊天墙/照片墙在 v2.1/v2.2 已是独立组件，旧映射会把两张照片的拼贴做成轮播相册。

## 2. 真实模型：本轮**没有**跑通（阻塞项）

用提供的 key 直连供应商接口，无论 `/v1/chat/completions` 还是 `/v1/models`、无论换哪个模型名，都返回：

```json
{"error":{"code":"group_access_denied","message":"此 API 密钥无权使用当前分组，请在控制台选择有权限的分组","type":"invalid_request_error"}}
```

`http: 403`。即：**key 本身有效（不是 401 无效密钥），但该令牌所属分组没有模型调用权限**，需要在供应商控制台给这个令牌换到有权限的分组（或换一个有额度的 key）。

第二个阻塞项：本机 `workerd` 出网只能走代理，`wrangler dev` 的 `fetch` 不走该代理，所以本地 Worker 请求外部 API 一律等到 45 秒超时（`/api/v2/weather` 同样 504，可复现）。这条只在本地沙箱成立，部署到 Cloudflare 后不存在。

结论：**真实模型的通过率与 P95 目前没有数据，不能用 mock 的 100% / 35 ms 代替**。

## 3. 判定口径

- 技术通过：HTTP 200，`doc` 通过六层校验，且命中第 1 节的语义断言。
- `AI_RATE_PER_MIN` 需放到 ≥ 40 才能一次跑完 40 条（默认 20/分钟会在第 21 条开始返回 429 `rate_limited`）。这是回归专用配置，生产仍用默认值。
- 复跑命令：

```bash
# mock（无需密钥）
printf 'ENVIRONMENT=development\nAI_MOCK=1\nAI_RATE_PER_MIN=200\n' > .dev.vars
pnpm dev:api
PROMPT_MODE=mock pnpm test:prompts

# 真实模型（需要可用密钥，且限制在有模型权限的分组）
# .dev.vars 里写 AI_API_KEY / AI_BASE_URL / AI_MODEL，不写 AI_MOCK
PROMPT_MODE=real pnpm test:prompts
```

## 4. 逐条记录

| # | Prompt | 期望 | 技术 | 耗时(ms) | 实际组件 |
|---|---|---|---|---|---|
| 1 | 现在几点？ | clock | 通过 | 33 | clock |
| 2 | 做一个大时钟，显示日期和星期 | clock | 通过 | 22 | clock |
| 3 | 玄关放一块大时钟 | clock | 通过 | 23 | clock |
| 4 | 轮播我们的照片 | album | 通过 | 39 | album + clock |
| 5 | 放一张合照当相框 | album | 通过 | 22 | album + clock |
| 6 | 做个家庭照片墙 | photo-wall | 通过 | 23 | photo-wall + clock |
| 7 | 玄关放一块家庭信息板，写一句欢迎回家 | board | 通过 | 32 | board + clock |
| 8 | 把明天停水的通知放上去 | board | 通过 | 24 | board + clock |
| 9 | 显示最近留言 | board | 通过 | 29 | board + clock |
| 10 | 把今天要做的事放上去 | todo | 通过 | 21 | todo + clock |
| 11 | 显示待办清单，完成的打勾 | todo | 通过 | 21 | todo + clock |
| 12 | 列一下出门要带的东西 | todo | 通过 | 20 | todo + clock |
| 13 | 显示这个月的日历 | calendar | 通过 | 22 | calendar + clock |
| 14 | 玄关放个月历 | calendar | 通过 | 27 | calendar + clock |
| 15 | 把考试日期标出来 | calendar | 通过 | 23 | calendar + clock |
| 16 | 放一个记事本 | notebook | 通过 | 23 | notebook |
| 17 | 做一个留言本 | notebook | 通过 | 20 | notebook |
| 18 | 显示我写的那页 | notebook | 通过 | 21 | notebook |
| 19 | 晚饭吃什么，投个票 | vote | 通过 | 27 | vote + clock |
| 20 | 距离考研还有多少天 | countdown | 通过 | 35 | countdown + clock |
| 21 | 做个 25 分钟专注计时 | timer | 通过 | 27 | timer + clock |
| 22 | 把本周值日表放上去 | list | 通过 | 27 | list + clock |
| 23 | 今天天气怎么样 | weather | 通过 | 20 | weather + clock |
| 24 | 显示今天的日程安排，按时间排 | agenda | 通过 | 19 | agenda + clock |
| 25 | 把明天的课表放上去 | agenda | 通过 | 19 | agenda + clock |
| 26 | 每天早上显示一句正能量的话 | daily-quote | 通过 | 22 | daily-quote + clock |
| 27 | 做个家庭聊天墙，把大家的话贴上去 | chat-wall | 通过 | 20 | chat-wall + clock |
| 28 | 放一块白板，可以随手涂鸦 | drawing | 通过 | 21 | drawing + clock |
| 29 | 留一条语音给室友 | voice-note | 通过 | 24 | voice-note + clock |
| 30 | 床头放个语音便签 | voice-note | 通过 | 19 | voice-note + clock |
| 31 | 工位上要一个大时钟和一个番茄钟 | clock + timer | 通过 | 20 | timer + clock |
| 32 | 宿舍门口：信息板加今日天气 | board + weather | 通过 | 21 | board + clock + weather |
| 33 | 把留言放大一点 | modify: fontScale | 通过 | 37 | 只改 fontScale |
| 34 | 换个配色，暖一点 | modify: theme | 通过 | 21 | 只改 theme.id |
| 35 | 考试周模式，东西少一点 | modify: density | 通过 | 34 | 只改 density |
| 36 | 把标题改成「欢迎回家」 | modify: title | 通过 | 23 | 只改 title |
| 37 | 换成夜间主题 | modify: theme | 通过 | 34 | 只改 theme.id |
| 38 | 强调色换成蓝色 | modify: accent | 通过 | 28 | 只改 theme.accent |
| 39 | 时钟改成 12 小时制 | modify: clock.hour12 | 通过 | 22 | 只改 clock props |
| 40 | 把字号调到 1.2 倍 | modify: fontScale | 通过 | 22 | 只改 fontScale |

## 5. 汇总

| 指标 | 值 |
|---|---|
| 用例总数 | 40（build 32 / modify 8） |
| 技术通过 | 40 / 40（100%，mock） |
| P95 | 35 ms（mock） |
| 14 个主力组件覆盖 | 14 / 14 |
| modify 字段命中 | 8 / 8，且块数量全部不变 |
| 真实模型通过率 / P95 | **无数据**（403 分组无权限，见第 2 节） |

## 6. 已知边界

- 本轮验证的是协议、校验、编译、patch 与组件映射；mock 的输出由规则生成，**不能反映真实模型的拒答率、JSON 合法率与延迟**。
- 真实模型延迟与超时策略见 D026（单次 45 秒上限），实际供应商 P95 仍需在密钥可用后复跑。
- 12 条历史记录（v0.4 真实模型，20 条 100%、P95 35051 ms）与当前 v2 的 DSL v2 契约不同，只能作趋势参考，不能与上表合并统计。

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
