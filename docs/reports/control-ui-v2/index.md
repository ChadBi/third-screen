# 控制端 IA v2 实施报告

- 分支：`feat/control-ui-v2`（base `develop` / `88cee98`）；走查修复在 `fix/control-ui-v2-walkthrough`（base `develop` / `e782dca`，2026-12-16）
- 依据：`docs/design/control-ia-v2.md`、`docs/design/control-ia-v2-handoff.md`（D090–D094）、走查修复口径见 D097
- 截图：本目录 `*.png`（移动 390×844 / 桌面 1440×900，2026-12-16 由 `scripts/capture-control-ui.mjs` 重跑）

## 1. 路由完成表

| # | 路由 | 页面 | 返回目标 | 状态 |
|---|---|---|---|---|
| 1 | `/` | 空间列表 | — | 完成 |
| 2 | `/settings` | 控制端设置 | — | 完成 |
| 3 | `/new` | 新建空间（名称/用途/连接 三步） | `/` | 完成 |
| 4 | `/join` | 输入配对码加入 | `/` | 完成 |
| 5 | `/settings/server` | 服务器地址（唯一修改入口） | `/settings` | 完成 |
| 6 | `/settings/about` | 关于与诊断 | `/settings` | 完成 |
| 7 | `/s/:spaceId` | 空间详情 | `/` | 完成 |
| 8 | `/s/:spaceId/screen` | 屏幕画布（预览 + 组件列表 + 外观） | `/s/:id` | 完成 |
| 9 | `/s/:spaceId/screen/add` | 添加组件（按用途分组 + 成本预算） | `/screen` | 完成 |
| 10 | `/s/:spaceId/screen/:blockId` | 块字段配置 | `/screen` | 完成 |
| 11 | `/s/:spaceId/screen/:blockId/data` | 块数据管理 | 块配置 | 完成 |
| 12 | `/s/:spaceId/templates` | 模板库（4 组 + 预览 sheet） | `/s/:id` | 完成 |
| 13 | `/s/:spaceId/ai` | 一句话造屏 | `/s/:id` | 完成 |
| 14 | `/s/:spaceId/messages` | 留言（筛选 / 更多 / 分页） | `/s/:id` | 完成 |
| 15 | `/s/:spaceId/photos` | 照片（本机相册 + 局域网发送） | `/s/:id` | 完成 |
| 16 | `/s/:spaceId/members` | 成员与在场 | `/s/:id` | 完成 |
| 17 | `/s/:spaceId/settings` | 空间设置 | `/s/:id` | 完成 |
| 18 | `/s/:spaceId/settings/connection` | 连接与配对（配对码/二维码/服务器只读） | `/settings` | 完成 |
| 19 | `/s/:spaceId/settings/rules` | 空间规则 | `/settings` | 完成 |
| 20 | `/s/:spaceId/screens` | 预留多屏 | 回落到唯一那块屏（D092） | 完成 |
| 21 | `/display` | 屏端（与控制端分包） | — | 保持不变 |

一级导航固定 4 项：空间 / 模板 / 造屏 / 设置。移动端底部导航（含 `env(safe-area-inset-bottom)`），桌面端 240px 侧栏 + 960px 内容限宽；表单页 640px 单栏。只有在空间详情与画布使用桌面双栏。

## 2. 删除项

- `src/pages/ControlPage.tsx`（单页堆叠的 v1 控制端）
- `src/pages/TodayPanel.tsx`、`src/pages/VotePanel.tsx`（v1「今天」面板与投票入口，D093）
- `src/pages/EditorPanel.tsx`、`src/pages/AiPanel.tsx`、`src/pages/CloudPanel.tsx`（能力拆进独立路由）
- store 中随之无用的 v1 动作：`applyTemplate`、`cycleTheme`、`cycleMainWidget`、`cycleSentence`、`sendVote`、`undoMode`、`commitMode`、`mainWidgetFor`、`todayNotice`
- 屏端设置里的服务器地址编辑表单改为只读（唯一修改入口放到控制端设置 → 服务器地址）

保留并复用：`spaceStore`/`docStore`/`editorStore`、组件配置字段与数据编辑器、模板、AI、照片上屏、跨端同步、`DisplayShell` 渲染器。

## 3. 测试

| 项 | 结果 |
|---|---|
| `pnpm lint` | 0 error（25 warning，均为既有规则提示） |
| `pnpm typecheck` | 通过 |
| `pnpm test` | 522 passed（新增 `tests/unit/local-space.test.ts` 4 条） |
| `pnpm build` | 通过 |
| `pnpm check:budget` | 通过：首屏 JS 69.34 KB / 共享 chunk 133.46 KB / 首次加载 77.56 KB（预算 170/140/280） |
| `pnpm test:e2e` | 88 passed（新增 `tests/e2e/control-ui-walkthrough.spec.ts` 13 条） |

新增 E2E 覆盖：19 条路由直达与二级页返回、预留多屏回落、4 项一级导航与二级页隐藏、逐层返回、画布/配置/数据拆层、v1 入口删除、未加入空间空态、空间 id 不匹配守卫、令牌失效守卫、列表内空态、表单限宽、桌面双栏边界、触控 ≥44、字号 ≥12、未应用修改拦截、危险操作二次确认；走查修复另加 13 条（本机空间确认、模板分组一屏、预览边界、上移下移、块配置收敛选项、分段与 sheet、viewport、桌面抽屉、应用按钮、AI 进度与取消）。

## 4. 截图

| 页面 | 移动 | 桌面 |
|---|---|---|
| 空间列表 | `space-list-mobile-390x844.png` | `space-list-desktop-1440x900.png` |
| 空间详情 | `space-detail-mobile-390x844.png` | `space-detail-desktop-1440x900.png` |
| 画布 | `canvas-mobile-390x844.png` | `canvas-desktop-1440x900.png` |
| 块配置 | `block-config-mobile-390x844.png` | `block-config-desktop-1440x900.png` |
| 模板库 | `templates-mobile-390x844.png` | `templates-desktop-1440x900.png` |
| 造屏 | `ai-mobile-390x844.png` | `ai-desktop-1440x900.png` |
| 设置 | `settings-mobile-390x844.png` | `settings-desktop-1440x900.png` |

旧版对照图在 `docs/reports/control-ia/`。2026-12-16 走查修复后，14 张图由 `scripts/capture-control-ui.mjs` 重新生成（种子空间 `dorm-301` + 固定屏文档：时钟整屏 / 待办大 / 天气中），重跑方式：

```bash
pnpm dev --port 5173
node scripts/capture-control-ui.mjs
```

## 5. 与旧版相比的改进

1. **入口从 9 个堆叠面板收敛为 4 个一级入口**：旧版把留言、模板、配色、成员、云端、照片等全部堆在一页滚动；新版按「空间/模板/造屏/设置」分层，二级页只做一件事。
2. **画布与配置分离**：旧版在画布下方内联展开所有组件字段；新版画布只看预览与组件行，字段在 `/screen/:blockId`，数据在 `/screen/:blockId/data`，单个组件改字段不再淹没整屏。
3. **桌面不再拉宽手机布局**：旧版 1440 宽直接把单列拉到整屏；新版侧栏 + 960 限宽，表单 640，桌面双栏只服务空间详情与画布。
4. **v1 遗留入口清零**：「今天」面板、投票按钮、换配色/换一句话等隐式操作删除，模板库与 AI 成为唯一造屏入口。
5. **危险操作与守卫补齐**：清空/退出/删除组件都二次确认；未加入空间、空间 id 不匹配、令牌失效都有可返回的错误页，不再出现空白屏。
6. **视觉达标**：8pt 间距、12/14/16/20/24/32 字号阶梯、中性色 + 单一强调色、圆角 8/12/16、全部触控目标 ≥44px，无渐变/玻璃/emoji 图标；组件数据编辑器同步换肤。
7. **预览保真**：新增 `PreviewFrame` 按预览框自身宽度换算 `--fsu`，桌面缩略图不再因整页视口变宽而裁切。

## 6. 走查修复（2026-12-16，分支 `fix/control-ui-v2-walkthrough`）

按控制端 IA v2 设计走查结果修一轮：P0 全部修复，P1 九项全部修复。口径见 D097。

| # | 问题 | 修法 | 代码 | 验证 |
|---|---|---|---|---|
| P0 | `/new` 第 3 步与 `/join` 会静默重建 `DEFAULT_SPACE_ID` 并清空文档 | 创建前读本机快照/屏文档探测；命中则走同一个确认弹层（空间名 + 组件数 + 留言数）；两条路径共用 `useLocalSpaceReset`；入口文案改为「重置本机空间」 | `src/core/localSpace.ts`、`src/pages/control/spaces.tsx`、`src/stores/spaceStore.ts` | 单测 4 条 + E2E 3 条（取消不清空、确认才重建、无空间时不打扰） |
| P1-1 | 模板库 4 个分组在 390 宽看不到第 4 组 | 标签缩短为 4 字并等分，去掉横向滚动 | `src/pages/control/content.tsx` | E2E：四组都在视口内、页面无横向溢出 |
| P1-2 | 9:16 预览没有可见边界 | 预览框 1px 边框 + 可见「9:16 预览」标签；桌面铺满 320px 列宽（原固定 240） | `src/pages/control/preview.tsx`、`screen.tsx` | E2E：边框 1px、桌面宽度 >300 |
| P1-3 | 组件行拖柄不可拖 | 去掉假拖柄，改常显上移/下移按钮（各 44px 热区），删除保留在「更多」 | `src/pages/control/screen.tsx` | E2E：热区 ≥44、点击后顺序变化 |
| P1-4 | 分区/尺寸置灰无原因 | 只渲染组件支持的选项，另给 12px 说明（如「只支持 主区、侧栏」「整屏只在主区可用」） | `src/pages/control/screen.tsx` | E2E：分区 2/4 项、尺寸 3 项、无置灰按钮、说明可见 |
| P1-5 | 主要选择用原生 `<select>` | 2–5 项改分段控件；更多项改「选择行 + 底部 sheet」；输入统一 16px | `src/pages/control/widget-data.tsx` | E2E：无 `<select>`、分段可选、sheet 可选城市、字号 16px |
| P1-6 | `/new` 键盘盖住底部「下一步」 | viewport 增加 `interactive-widget=resizes-content` | `index.html` | E2E：meta 含该声明 |
| P1-7 | 桌面组件配置是整页表单、画布消失 | ≥1024 走右侧 480px 抽屉，画布/预览保持可见；移动端仍整页 | `src/app/ControlApp.tsx`、`src/pages/control/hooks.ts`、`screen.tsx` | E2E：抽屉 480px、画布可见、移动端无抽屉 |
| P1-8 | 画布「应用」只有 40px/14px | 恢复主按钮规格：≥44px、16px | `src/pages/control/screen.tsx` | E2E：高度 ≥44、字号 16px |
| P1-9 | AI 生成中只有按钮变灰 | 进度行（已等秒数 + 取消）、慢于 5 秒给原因、生成中改输入给明确状态；取消会中止请求 | `src/pages/control/content.tsx`、`src/stores/spaceStore.ts`、`src/transport/api.ts` | E2E：进度行/取消/「比平时慢」/「输入已改动」全断言 |

未做：组件行的真实拖拽排序（触屏实现与可测性成本高，按 D097 选按钮方案）；块配置里「移到不存在的分区」仍会因 `moveBlockToRegion` 找不到目标区域而给出「配置不合法」——这是 v2 既有行为，本轮未改，已记入遗留问题。

## 7. 遗留问题

- 真实 AI 模型 40 条 prompt 回归仍需 API Key，本次只跑了离线/模拟路径。
- 空间列表仍是「当前空间 + 切换回本机空间」的降级形态：store 只维护一个活动空间，多本机空间并存要等后续空间注册表；在此之前本机入口只能是「重置本机空间」。
- 块配置「分区」只渲染组件支持的选项，但 `moveBlockToRegion` 在目标分区不存在时是空操作，会被上层显示成「配置不合法」；需要的时候先把缺失分区补进布局再移动。
- 照片页的「选择 → 发送」走 `sendPhotoToSpace`，在单机/无 P2P 时只给失败提示；弱网重试与断点续传沿用原逻辑，未新增。
- 鸿蒙壳与 Android 真机长稳未测；本轮只做 Web 控制端。
- 深链依赖 SPA 回退（Vite dev / Pages 默认），若换纯静态托管需要补 `_redirects`。
