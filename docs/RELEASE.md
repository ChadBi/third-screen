# 第三块屏 · v1.1 交付与回滚

> 状态：v1.1.0 · 2026-12-09（历史快照）
> v2.1.1（2026-12-15）、v2.1.0（2026-12-15）与 v2.0.0（2026-12-15）的交付内容、安装步骤与已知限制分别见 `docs/releases/v2.1.1.md`、`docs/releases/v2.1.0.md` 与 `docs/releases/v2.0.0.md`；本文的部署与回滚流程仍然适用。
> 本文是封版快照与应急手册；产品范围以 `docs/PRODUCT.md` 为准。

---

## 1. 版本快照

| 项 | 值 |
|---|---|
| 版本 | `1.1.0` |
| 前端 | https://third-screen.pages.dev |
| Worker | https://third-screen.chadbi1978.workers.dev |
| 健康检查 | `GET /health` → `{ status: "ok", version: "1.1.0" }` |
| 分支 / 标签 | `main` / `v1.1.0`（v1.0.0 为封版基线，v1.0.1 为无障碍补丁） |
| 应用壳 | gzip ~127 KB（预算 ≤ 200 KB） |
| 自动化 | 102 条单测、21 条 E2E、`pnpm smoke` 6 项 |
| Lighthouse | 性能 99 / 无障碍 100 / 最佳实践 100 / SEO 100（移动端模拟） |
| 兼容 | 显示端 Android 8+ Chrome；控制端 Android / iOS 16.4+ / 桌面 |

---

## 2. 部署步骤

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e
pnpm build

pnpm deploy:api
VITE_API_BASE=https://third-screen.chadbi1978.workers.dev pnpm deploy:web
pnpm smoke
```

要求：

1. `pnpm deploy:web` 固定 `--branch main`，不要从功能分支生成预览别名当生产。
2. `pnpm smoke` 必须全部 PASS，且 `/health` 版本等于 `package.json`。
3. 部署后再打开一次控制端与屏端，各发一条留言确认双向同步。

---

## 3. 回滚

| 对象 | 做法 | 说明 |
|---|---|---|
| Worker | `pnpm exec wrangler rollback --name third-screen` | 回退到上一个 Worker 版本；也可在 Cloudflare 控制台选版本 |
| Pages | Cloudflare 控制台 → Pages → `third-screen` → Deployments → 选上一个生产部署 → Rollback | 或切到上一 tag 重新 `deploy:web` |
| 版本核对 | `pnpm smoke` | 回滚后确认 `/health` 与前端版本一致 |
| 数据 | 不自动备份 | 空间数据在 Durable Object SQLite；清空不可恢复，升级前先在控制端导出 JSON |

注意：v1.0 不提供导入。回滚代码不会回滚已清空的数据。

---

## 4. 交付清单

- [x] 公网控制端与屏端可直接打开（含 `/display` 直链）。
- [x] 单机双标签页演示：留言、在场、模板、投票、清空、导出。
- [x] 云端空间：6 位配对码 + 二维码，跨网络同步，断线保留最后一帧。
- [x] AI 造屏：一句话生成、预览、应用、撤销；失败回退上一版。
- [x] PWA：可安装到主屏，生产环境 Service Worker 缓存应用壳。
- [x] 低配模式、Wake Lock、屏端设置与诊断日志。
- [x] 隐私：private 不上屏、不上云、不导出；一键清空跨端生效。
- [x] 文档：README / PRODUCT / ARCHITECTURE / DESIGN / TESTING / DECISIONS / TODO / CHANGELOG / RELEASE。
- [x] Lighthouse 生产报告（移动端模拟：性能 99 / 无障碍 100 / 最佳实践 100 / SEO 100）。
- [ ] 实体 Android 8 旧机 2 小时长稳（环境限制，未实测）。

## 4.1 Lighthouse 实测

| 项 | 结果 |
|---|---|
| 地址 | https://third-screen.pages.dev/ |
| 模式 | Lighthouse 13 默认移动端模拟 |
| 性能 / 无障碍 / 最佳实践 / SEO | 99 / 100 / 100 / 100 |
| FCP / LCP / TBT / CLS | 1.1s / 1.1s / 90ms / 0 |

---

## 5. 已知问题

| 级别 | 问题 | 影响 | 处理 |
|---|---|---|---|
| P2 | ~~WebRTC P2P 未实现（D031）~~ | 已解决 | v1.1.0 实现 WebRTC mesh P2P，解除 D031 |
| P2 | 实体旧机未实测 | 帧率与 2 小时长稳只有预算与桌面数据；Lighthouse 已在生产移动端模拟达标 | 交付时说明，后续补测 |
| P2 | 实体双机 P2P 长稳待测 | E2E 在 localhost loopback 验证建链与降级；真实同 WiFi 双机的长稳 / 弱网行为未做连续测试 | 后续补测，发现问题走 fix 分支 |
| P3 | iOS 仅控制端 | 旧 iPhone 当屏不在承诺内 | 文档已注明 |
| P3 | AI 依赖外部供应商 | 供应商故障时造屏失败，但屏幕保持上一版 | 重试或换供应商配置 |
| P3 | 未提供导入 | 导出只能备份，不能恢复 | v1.x 评估 |
| P3 | 多块屏联动未做 | 一个空间只驱动一块屏 | 后续版本 |

---

## 6. 复现验证

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build
pnpm smoke
```

若需指向其它环境：

```bash
SMOKE_WORKER=https://your-worker.workers.dev SMOKE_WEB=https://your-pages.pages.dev pnpm smoke
```

干净环境复现（v1.1.0 实测）：在全新 `git worktree` 检出 tag `v1.1.0`，执行 `pnpm install --frozen-lockfile` 后 `lint / typecheck / test / test:e2e / build` 全部通过（102 条单测、21 条 E2E）。生产部署还需要 Cloudflare 登录与 Worker secret，不能在无凭据环境复现。
