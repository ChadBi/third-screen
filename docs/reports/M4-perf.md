# M4 性能与稳定性报告

> 日期：2026-12-15 · 分支：`feat/m4-hardening`（base `develop@a47a13d`）
> 口径：生产构建 + `vite preview`，Chromium（Playwright 包），720×1280，CPU 4× 降速；首屏额外叠加 4G（RTT 100ms / 下行 10Mbps / 上行 3Mbps）。
> 本机为 5 核容器，`hardwareConcurrency = 5`，自动判定落在 **mid** 档；因此性能与窗口化数据均按中端行为记录，不能替代 Android 8 真机。
> 原则：只写实测；未测项明确标注"待测"。

---

## 1. 结论摘要

| 项 | 改造前 | 改造后 | 门槛 | 结论 |
|---|---|---|---|---|
| 首屏可交互（CPU 4× + 4G） | 765 ms | 826 ms | ≤ 1000 ms | 通过 |
| 首屏最长任务 | 217 ms | 93 ms | ≤ 150 ms | 通过（余量 57 ms） |
| 首屏长任务数量 | 2 | 3 | — | 单次均 ≤150 ms |
| 首屏 DOM 节点 | 48 | 55 | — | 参考值 |
| JS 堆（首屏后） | 5.6 MB | 5.7 MB | ≤ 150 MB | 通过 |
| 静止帧率 | 62.4 fps | 62.5 fps | ≥ 30 fps | 通过 |
| 轮播帧率 | 62.5 fps | 62.5 fps | ≥ 24 fps | 通过 |
| 200 条待办滚动帧率 | 62.5 fps | 62.5 fps | ≥ 30 fps | 通过 |
| 待办挂载行数 | 22（high） | 21（mid） | ≤ 24 | 通过 |
| 连续切换组件 50 次堆增长 | — | +1.28 MB（4.29 → 5.57） | ≤ 12 MB | 通过 |
| 连续重载 50 次最坏堆 | — | 4.12 MB | ≤ 150 MB | 通过，无白屏 |
| 入口 JS gzip | 146.37 KB（单块） | 69.08 KB | ≤ 170 KB | 通过 |
| 共享按需 chunk 合计 gzip | — | 107.54 KB | ≤ 140 KB | 通过 |
| 单组件 renderer chunk | ≤ 30 KB | ≤ 3.00 KB | ≤ 30 KB | 通过 |
| CSS gzip | 6.24 KB | 6.42 KB | ≤ 24 KB | 通过 |
| 首次加载合计（入口 + CSS + HTML） | 153.13 KB | 76.02 KB | ≤ 280 KB | 通过 |

**核心结论**：最长任务从 217 ms 降到 93 ms，主要来自路由级拆包（屏端不再加载控制端的 AI / 编辑器 / 场景模板）与延迟 v1 迁移计算；首屏可交互仍稳定在 1 s 内。

> 说明：拆包后屏端实际还要按需加载 `DisplayShell`（65.39 KB）+ `DisplayPage`（6.22 KB），屏端首载 JS 合计约 148 KB，与改造前单块 146 KB 基本持平；换来的收益是脚本解析/执行被拆成多个 <150 ms 的任务。控制端不再为屏端渲染运行时付费。

---

## 2. 改动与测量方法

### 2.1 首屏优化

1. **路由级拆包**：`src/app/App.tsx` 用 `React.lazy` 分别加载 `DisplayPage` / `ControlPage`；屏端首屏不再解析控制端的 AI、编辑器、场景模板与 DSL。
2. **延后非关键计算**：`DisplayPage` 已有可编辑 `ScreenDoc` 时不再每分鐘推导 v1 ticker、也不再跑 `migrateScreenSpec`。
3. **引导延后**：首次使用引导在首帧后 900 ms 才渲染，避免把弹层算进首屏长任务。
4. **首屏门禁收紧**：`tests/perf/m1-perf.spec.ts` 的 `ttiMs` 3000 → 1000、`longTaskMs` 200 → 150（D072）。

### 2.2 三档性能

自动判定见 `src/core/device.ts`（D070）：

| 命中条件 | 档位 |
|---|---|
| 内存 ≤2GB / CPU ≤4 核 / 省流量 / 2G / 电量 ≤20% 且未充电 | `low` |
| 内存 ≤4GB / CPU ≤6 核 / 3G | `mid` |
| 其余或信息缺失 | `high` |

手动覆盖：屏端设置 → 性能档位（自动 / 高端 / 中端 / 强制低配），偏好存 `third-screen:perf-tier:v1`，兼容旧 `low-power:v1` 的 `on/off`。

| 行为 | high | mid | low |
|---|---|---|---|
| 轮播间隔 | 空间/组件原值 | 翻倍（上限 3600s） | 停播，只留首条 |
| v1 ticker | 原间隔 | 翻倍且至少 +5s | 停表 |
| 动画 | 完整 | 仅透明度；关阴影与模糊 | 全部关闭 |
| 待办窗口 | 视口行数 + 1 行缓冲 | 视口行数 | 不窗口化，固定 5 条 |
| 照片墙 | 原配置 | 原配置 | ≤2 张、2 列、无说明 |

### 2.3 内存与资源

- `loadAlbumAssets` / `pruneAlbum` 改用 IndexedDB 游标按 id 读取（`idbGetByKeys`），不再 `getAll` 把所有相册 Blob 读进内存。
- 相册显示只给当前照片建 object URL（`useAssetUrl`），切图/卸载即 revoke；批量 URL 仅保留给照片墙与控制端缩略图。
- 图片导入仍走 `createImageBitmap` + 长边 1280 降采样，并在 `finally` 中 `bitmap.close()`。
- 音频 object URL、轮播共享定时器、ResizeObserver、Wake Lock、电量/网络/视口监听均有成对释放；本轮未发现新增泄漏点。

### 2.4 韧性与引导

- 组件 renderer chunk 首次加载失败 300 ms 后自动重试一次（`importWithRetry`）；仍失败只渲染占位。
- 入口级 chunk 失败自动整页刷新一次，`sessionStorage` 守卫防循环（`installChunkRecovery`）。
- 断网保留最后一帧（localStorage 快照），恢复联网后继续接收新内容，无需刷新（E2E 覆盖）。
- 全局错误边界 + 分槽/分块错误边界保持；屏端不会因单块异常白屏。
- 显示端首次打开 900 ms 后三步引导：全屏、保持充电、添加到主屏/安装 App；可跳过，本地记录后不再重复；自动化用 `?noOnboarding=1` 隔离（D074）。

---

## 3. 复现命令

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm check:budget
pnpm test:e2e
pnpm test:perf
```

- `pnpm test:perf` 自动构建并起 `vite preview`（端口 4173），单 worker 串行；原始数据写入 `tests/perf/results/`（不入库）。
- 首屏用例通过 CDP `Emulation.setCPUThrottlingRate=4` 与 `Network.emulateNetworkConditions` 限速。
- 内存用例通过 CDP `HeapProfiler.collectGarbage` + `Runtime.getHeapUsage` 读取强制 GC 后的堆。

---

## 4. 原始数据（2026-12-15）

首屏：

```json
{"ttiMs":826,"longTasks":3,"worstLongTaskMs":93,"domNodes":55,"heapMb":5.7}
```

帧率：

```json
{"fps-static":62.2,"p95-static":17,"fps-carousel":62.5,"fps-todo-scroll":62.5,"mountedRows":21}
```

内存：

```json
{"switches":50,"startMb":4.29,"endMb":5.57,"growthMb":1.28}
{"reloads":50,"worstHeapMb":4.12}
```

改造前（同机、同配置）：

```json
{"ttiMs":765,"longTasks":2,"worstLongTaskMs":217,"domNodes":48,"heapMb":5.6}
{"fps-static":62.4,"fps-carousel":62.5,"fps-todo-scroll":62.5,"mountedRows":22}
```

---

## 5. 尚未覆盖 / 遗留项

| 项 | 状态 | 去向 |
|---|---|---|
| Android 8 / 10 / 14、鸿蒙真机帧率与温度 | 未测 | 设备矩阵（M4 验收项） |
| 72 小时常亮长稳 | 未测 | 真机长稳；本轮只做 50 次切换/重载回归 |
| 真实模型 40 条 prompt 回归 | 未测 | AI 回归专项（M4 顺延项） |
| 10 个场景模板、换组件/换数据源 | 未做 | 功能范围，非本次硬化 |
| 相册 20 张 × 10 分钟、记事本 1 万字、日历 12 月切换 | 未实测 | M4 性能补充测量 |
| 首屏 826 ms 与 765 ms 的差异 | 已知 | 拆包多一次 chunk 往返；仍在 1 s 预算内，若后续更贴边再考虑 modulepreload |

---

## 6. 结论

- 性能门禁从 200 ms 收紧到 150 ms 后仍有 57 ms 余量，首屏可交互 826 ms 在 1 s 内。
- 三档判定与行为有单测与 E2E 覆盖，手动覆盖可回退到任意档。
- 内存回归可重复运行，50 次切换堆增长 1.28 MB，未发现资源未释放。
- 韧性（chunk 重试、自动恢复、离线最后一帧）与首次引导已落地并有测试。
- 真机长稳、设备矩阵与真实模型回归仍是 M4 封版前必须补测的项，未测前不宣称 M4 完成。
