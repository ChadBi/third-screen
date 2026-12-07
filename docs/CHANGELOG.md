# 变更记录

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与语义化版本。

## [Unreleased]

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
