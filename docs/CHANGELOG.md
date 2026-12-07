# 变更记录

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与语义化版本。

## [Unreleased]

## [0.4.0] - 2026-12-07

### Added
- Worker AI 代理 `POST /api/ai/compile`，模型密钥只存在于 Worker secret / `.dev.vars`。
- 意图分流（造屏 / 动作 / 修改）、AI 白名单（`clock` / `note` / `presence`）、JSON 解析、修复一次与失败回退。
- Mode 持久化：来源、版本号、最近 10 版历史；旧房间快照缺少 `mode` 时自动补 preset。
- 控制端 AI 面板：一句话输入、9:16 预览、应用、撤销与版本信息。
- 每空间 20 次/分钟、500 次/天限流与 10 分钟结果缓存；超限 429 不调用模型。
- 20 条 prompt 回归 runner、结果文件与人工判定记录。
- 单测新增 23 条；E2E 新增 AI 预览 / 应用 / 撤销 / 非法输出回退。

### Changed
- 强调色对比度阈值从 3:1 提升到 4.5:1，与 `PRODUCT.md` 对齐。
- `clock` / `presence` 增加 props 粗校验。
- AI 服务端超时调整为 45 秒；5 秒后控制端显示过渡态（D026）。

## [0.3.0] - 2026-12-07

### Added
- 评分调度器：ticker 按评分轮播，新留言优先，紧急项 15 分钟衰减后自动让位。
- 静默时段：默认 23:00–07:00，屏端切换为"安静时段"视图，紧急留言计数排队，勾选叫醒可突破。
- 三档可见性：space / present / private；private 不进入房间事件流，显示端拿不到。
- presence 支持预计回来时间（eta）。
- 留言优先级、可见性选择与完整历史（含仅自己可见的私密留言）。
- 成员列表、角色展示与移除；空间规则设置（安静时段、轮播间隔）并实时同步。
- 新增 10 条单测与 3 条治理 E2E（并发 30 事件、private 拒绝、静默与叫醒）。

### Changed
- 快层不再写入 Schema：留言展示改为渲染层从事件推导，慢层保持稳定。

## [0.2.0] - 2026-12-07

### Added
- Cloudflare Worker + `Room` / `Registry` Durable Objects，SQLite 持久化。
- 创建空间、6 位配对码加入、10 分钟过期与换码。
- 空间令牌鉴权；错误令牌统一 401，不泄露房间信息。
- `CloudTransport`：WebSocket、快照下发、指数退避重连、有界补发队列。
- 控制端云端面板：创建/加入、配对码、屏端链接二维码、连接状态。
- 屏端断线提示，保留最后一帧。
- `/health` 返回版本与时间；Pages SPA 回退。
- 单测新增 13 条（房间归并、事件 Schema、重连工具）；E2E 新增云端双端同步、断线补发、错误令牌用例。

### Notes
- 云端部署需要 `wrangler login`；未设置 `VITE_API_BASE` 时默认同源。
- 自动传输协商、设备级令牌、多用户规则留到 v0.3 / v0.6。

## [0.1.0] - 2026-12-07

### Added
- Vite + React 19 + TypeScript（strict）+ Tailwind 4 工程骨架。
- 领域模型、zod Schema 校验（组件白名单 / 槽位上限 / 文本长度 / 对比度）。
- 冲突评分纯函数（0.5 / 0.3 / 0.15 / 0.05）。
- 四槽渲染器与 `clock` / `presence` / `note` 三个组件。
- `LocalTransport`：BroadcastChannel + localStorage 快照，支持刷新恢复。
- 控制端 `/control` 与屏端 `/display`。
- 单元测试 9 条、Playwright E2E 3 条（含跨标签页实时同步与刷新恢复）。

### Notes
- 其余 5 个组件在 v0.5 补齐，当前渲染占位。
- 尚未接入云端、AI、WebRTC。
