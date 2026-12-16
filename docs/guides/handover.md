# 第三块屏 · 交付说明（v2.2.1 基线）

> 版本：`2.2.1` · 日期：2026-12-16 · 基线：`develop` 上 `release/2.2.1` 的合并提交（发布标签 `v2.2.1`）
> 读者：拿到这一版准备开始用、或准备继续投入的人
> 写法约定：只写代码、Release 附件与实际检查能核对的事实；**没验证过的写「未验证」，没实现的写「未做」**，不把计划当结果。

> **v2.2.1 已发布（2026-12-16，tag `v2.2.1`）**：v2.2.0 的补丁版，只收控制端 IA v2 走查修复（1 个 P0「本机空间重置前必须确认」+ 9 个 P1 交互与可访问性修复），不新增组件、不改协议，部署形态与数据卷不变。详见 [docs/releases/v2.2.1.md](../releases/v2.2.1.md)。
>
> 下列部署与控制端两条沿用 v2.2.0 交付口径；包体为本版封版前实测，比 v2.2.0 只有共享 chunk 增加：
>
> 1. **部署**：后端已从 Cloudflare Workers + Durable Objects 改为**国内服务器单机全栈**：Node 22 同时托管前端 `dist`、API 与 WebSocket，SQLite（WAL）持久化，协议保持兼容。线上代码在 `/opt/third-screen`，用 `docker-compose.phase1.yml` 启动，**只发布 8787，Caddy 未启用**（当前是 HTTP，无域名/证书）。`worker/` 与 `wrangler.jsonc` 已移到 `legacy/cloudflare/`，仅作历史参考、不参与构建。完整步骤见 [国内服务器部署指南](./server-deploy.md)。
> 2. **控制端**：按 IA v2（D090–D094）重写，一级固定「空间 / 模板 / 造屏 / 设置」，19 个控制端页面 + 404 + `/display` 共 21 条路由；v1「今天」与「投票」已删除。见 [控制端 IA v2](../design/control-ia-v2.md) 与 [交接单](../design/control-ia-v2-handoff.md)。
> 3. **包体**：首屏 JS 69.34 KB、首次加载 77.56 KB、共享 chunk 133.46 KB、CSS 7.56 KB（gzip，`pnpm check:budget` 封版前实测）。
>
> `package.json` 与服务端 `/health` 均为 `2.2.1`，Android / 鸿蒙 `versionCode 20201`；发布说明见 [docs/releases/v2.2.1.md](../releases/v2.2.1.md)，v2.2.0 的主干变更见 [docs/releases/v2.2.0.md](../releases/v2.2.0.md)。
> 本文第 7 节保留 v2.1.1 的 Cloudflare 部署与真实模型验证记录，属于历史快照，**不再代表当前部署方式**。

---

## 1. 当前版本的整体状态

### 1.1 已交付什么

| 能力 | 状态 | 说明与位置 |
|---|---|---|
| 平台底座 | 已交付 | 组件注册表（props schema / 尺寸 / 数据源 / 性能预算）、受约束布局引擎（分区 + 12 列网格 + 三档密度，无自由坐标）、`ScreenDoc v2`、主题令牌、组件 chunk 懒加载失败重试。`src/core/`、`src/renderer/` |
| 组件 | 已交付 14 个主力组件 | `clock` `album` `board` `todo` `calendar` `notebook`（M1）+ `agenda` `weather` `timer` `daily-quote` `chat-wall` `drawing` `voice-note` `photo-wall`（M2）。注册表里另有 8 个 v1 遗留组件仍可渲染（`countdown` `presence` `metric` `vote` `image` `list` `note` `qr`），不计入 14 个口径。`src/widgets/` |
| 可视化编辑器 | 已交付 | 换组件、改配置与尺寸、换主题与密度、排序、撤销 / 重做。`src/stores/editorStore.ts`、`src/pages/control/screen.tsx`（IA v2 拆成画布 / 组件配置 / 数据三层） |
| AI 造屏 DSL v2 | 已交付（真实模型未回归） | 在线链路已改为输出 DSL v2 草稿，与 mock 共用 `compileDsl` + 校验路径；不合格输出走一次修正重试。真实供应商的质量、拒绝率与时延**没有基线数据**。`src/ai/prompt.ts`、`src/core/dsl/` |
| 场景模板 | 已交付 10 个 | 按「时间与日程 / 家人与留言 / 待办与专注 / 照片与创作」四组；一键套用后仍可编辑，不预置照片、聊天、待办、笔迹与正文。`src/core/dsl/scenes.ts` |
| 跨端同步 | 已交付（双机真机未测） | 单机 / 局域网 P2P / 云端三种传输同一接口；`todo` / `calendar` 字段级 LWW、断线重连合并与重放去重；断网保留最后一帧。`src/transport/`、`src/core/sync/` |
| App 加入空间 | 已交付（真机未测） | App 首次打开二选一：单机模式，或输入控制端 6 位配对码加入空间；令牌存本机，重启自动重连；屏端设置可切换 / 退出空间。`src/pages/DisplayJoin.tsx`、D082 |
| 照片 P2P 上屏 | 已交付（真机与弱网未测） | 控制端选图后点「发送照片到屏幕」，经同一空间的 P2P DataChannel 直传；最长边 1600px、JPEG 0.8、单张 ≤ 2 MB、64 KB 分块、SHA-256 校验与缺块补发；屏端落本机 IndexedDB，**不进云端、不进房间快照**。`src/core/photoTransfer.ts`、`src/pages/PhotoSendPanel.tsx`、D084 |
| 夜间守护 | 已交付（真机未测） | 显示端按本机时段自动压暗，触摸唤醒，可选极简时钟与防烧屏位移；设置只存本机，不进 `ScreenDoc`、不同步。`src/renderer/use-night-mode.ts`、D083 |
| 自定义服务器地址 | 已交付（真机未验证自建域名与证书） | 控制端设置、屏端「加入空间」与屏端设置可填自建服务器地址；默认与页面同源，只收 HTTPS、保存前探测 `/health`、切换后核验空间令牌、可恢复默认。地址只存本机，不进 `ScreenDoc`、不同步、不导出。`src/core/api-base.ts`、`src/pages/ServerAddressPanel.tsx`、`src/pages/control/settings.tsx`、D086 / D095 |
| 鸿蒙 Web 壳 | 代码已入库，**未编译、未上机** | `harmony/` 为 Stage 工程，用 ArkWeb 加载打进 `rawfile/web/` 的 `dist`；未在 DevEco Studio 编译，全屏 / 常亮 / IndexedDB / 同步 / WebRTC 均未验证。`docs/specs/M3-harmony-shell.md` |
| Android 显示端壳 | 已交付（debug 签名） | Capacitor 8.7.1，`minSdk 26` / `targetSdk 36`，包名 `com.chadbi.thirdscreen`；常亮、沉浸全屏、屏幕固定、开机自启在屏端设置里。`android/`、`docs/specs/M3-packaging.md` |

### 1.2 代码与测试规模

以下为 v2.2.1 封版前 `release/2.2.1` 的静态统计（本机重跑过 `pnpm lint` / `typecheck` / `test`，结果见下）：

| 项 | 数量 |
|---|---|
| 前端源码 `src/` | 206 个文件，29,825 行（`.ts` / `.tsx` / `.css`） |
| 服务端 `server/`（v2.2） | Node 单机全栈：HTTP + WebSocket + SQLite + 静态托管；`legacy/cloudflare/worker/` 保留旧 Worker 8 个文件作参考 |
| 测试代码 `tests/` | 83 个文件，13,100 行 |
| 单元 / 集成测试 | 49 个 Vitest 文件，522 条用例（全部通过） |
| E2E | 20 个 Playwright spec，88 条用例（PR 上两 shard 全量必过） |
| 性能脚本 | 2 个（`m1-perf`、`m4-memory`） |
| AI prompt 回归集 | 26 条（全部在 `AI_MOCK=1` 下跑 mock），距 40 条门禁还差 14 条 |

### 1.3 CI 与发布流水线

| 流水线 | 触发 | 内容 |
|---|---|---|
| `.github/workflows/ci.yml` | push 到 `develop` / `main` / `feature/**` 等，以及所有 PR | `quality`（lint / typecheck / test，`AI_MOCK=1`，不配任何密钥）、`server`（`test:server` + Docker 镜像构建与 `/health` 冒烟，不依赖 Cloudflare）、`budget`（build + `check:budget` 包体门禁）、`android`（Gradle 缓存 + 失败退避重试 + 双 ABI debug APK，上传 artifact） |
| `.github/workflows/e2e.yml` | 所有 PR、push 到 `develop` / `main`、定时（UTC 18:00，北京时间次日 02:00）与手动 | 全量 `pnpm test:e2e` 拆 2 shard 并行（D096），自动拉起 Vite 与 Node 服务（`AI_MOCK=1`）；浏览器二进制与系统库分开安装，apt 源抖动按退避重试 |
| `.github/workflows/release.yml` | 推送 `v*` 标签或手动重跑 | 校验标签与 `package.json` 版本一致 → 构建 web 并检查预算、打 `web-dist.zip` → 构建双 ABI debug APK 并核对 `versionCode` / `versionName` → 生成 `SHA256SUMS.txt` → 创建 / 更新 GitHub Release |

最近一次记录（GitHub Actions，UTC）：`v2.2.1` 的 Release `success`（2026-12-16T03:54Z，run `49713872993`，tag `v2.2.1`，合并提交 `40c3daa`；首次 run `49710783181` 在 Android 打包阶段连续三次被 Maven Central 429 限流而失败，重推同一 tag 后成功），`develop` 的 CI `success`（run `49710751983`）与 E2E `success`（run `49710751748`），`main` 的 CI `success`（run `49714105272`）与 E2E `success`（run `49714105283`）；`v2.2.0` 的 Release `success`（2026-12-15T16:32Z，run `49590075920`，合并提交 `8b70a00`）。

包体实测（生产构建 + `pnpm check:budget`，gzip）：首屏 JS **69.34 KB**（门禁 ≤ 170 KB）、首次加载合计 **77.56 KB**（≤ 280 KB）、共享 chunk 133.46 KB（≤ 140 KB）、CSS 7.56 KB（≤ 24 KB）；debug APK 单 ABI **4,306,181 字节（约 4.11 MB）**（≤ 12 MB）。

---

## 2. 怎么开始用

### 2.1 装哪个 APK

1. 打开 [v2.2.1 Release](https://github.com/ChadBi/third-screen/releases/tag/v2.2.1)，下载 `third-screen-2.2.1-arm64-v8a-debug.apk`。2016 年后的设备基本都是 64 位，先装这个。
2. 装不上（提示「解析包错误 / 应用未安装」）再换 `third-screen-2.2.1-armeabi-v7a-debug.apk`。两个包字节完全相同（SHA-256 一致），最可能的原因是当前壳里没有 ABI 相关原生库；这一点没有在分 ABI 的真机上验证过，等引入原生库后需要复核。
3. 校验完整性（建议）：

```bash
sha256sum -c SHA256SUMS.txt
```

4. 需要 Android 8.0 及以上；不做 iOS，iPhone 不能当屏端。

### 2.2 首次加入空间

1. 屏端打开 App，选「加入空间」（想先离线试就选「单机模式」）。
2. 控制端打开空间面板，拿到 6 位配对码。
3. 屏端输入 6 位码，加入成功后控制端改屏、增删组件、改配置会实时到达；重启 App 会用本机令牌自动重连，不用重新输码。
4. 退出或切换空间在屏端设置（右下角 `···`）的「空间连接」里；退出后回到单机，本机内容与照片保留。
5. 不新增摄像头权限，**扫码加入未做**，只能手输 6 位数字。

> **加入失败先检查服务器部署，不要先怀疑屏端。**
>
> 1. **服务器地址**：Web 端默认同源，不用填；如果手动设置过，确认「设置 → 服务器地址」指向 `http://<服务器 IP>:8787`（App 需 HTTPS，见第 3 条）。
> 2. **健康检查**：`curl -s http://<服务器 IP>:8787/health` 应返回 `{"status":"ok","version":"2.2.1",...}`；`docker compose -f docker-compose.phase1.yml ps` 应显示 `healthy`。
> 3. **APK**：当前线上只有 HTTP 8787，App 的地址校验只接受 HTTPS（回环除外），所以 APK 暂时不能直连；等启用 HTTPS 后再填域名，服务端 `CORS_ORIGINS` 需放行 `https://localhost`。
> 4. **配对码**：确认没超过 10 分钟，控制端也没有换过空间。
>
> 最短自建部署（当前线上形态）：
>
> ```bash
> cd /opt/third-screen
> git pull
> docker compose -f docker-compose.phase1.yml up -d --build
> curl http://127.0.0.1:8787/health    # 应返回 version 2.2.1
> ```
>
> AI 造屏另需在 `.env` 配 `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY`；Web 同源不需要 `CORS_ORIGINS`，无反向代理时 `TRUST_PROXY=0`。完整说明见 [国内服务器部署指南](./server-deploy.md) 与 [上手指南 4.3 / 4.4](./quick-start.md)。

### 2.3 控制端怎么进

- 手机浏览器打开 `http://<服务器 IP>:8787/` 即控制端；Docker 部署会同时提供前端、API 与 WebSocket。
- 控制端一级入口固定四项：空间 / 模板 / 造屏 / 设置；服务器地址收敛到「设置 → 服务器地址」。
- 只想静态托管前端时：把 Release 附件 `web-dist.zip` 解压部署，并在「设置 → 服务器地址」填服务器地址（或在构建时注入 `VITE_API_BASE`）。
- 部署步骤见 [国内服务器部署指南](./server-deploy.md)。
- 屏端：同站点的 `/display`；浏览器屏端也支持直接带配对码进入：`/display?code=123456`。旧手机建议用 Chrome「添加到主屏幕」当 PWA 全屏常驻。
- 注意：APK 与浏览器是两套本地存储（来源不同），数据不互通。

### 2.4 怎么发第一张照片

前置：屏端已经加入同一个空间，且两台设备能建立 P2P 直连（通常要求同一 WiFi，且路由器没有开 AP 隔离）。

1. 控制端进入编辑器，打开 `album`（相册）或 `photo-wall`（照片墙）的配置。
2. 选一张本地照片 → 点「发送照片到屏幕」。
3. 控制端按最长边 1600px、JPEG 质量 0.8 压缩，单张上限 2 MB；超限在发送前就会被拒绝。
4. 屏端收齐分块后校验 SHA-256，通过才写入本机；按内容哈希去重，重复发送不会重复占空间。发送过程有进度，可取消。

失败时是什么表现：没有 P2P 直连（跨网络、企业网、部分移动网络）只会给可读提示与重试，**不会改走云端**。照片不进房间快照、不进服务器、不进导出，这是隐私取舍，不是缺陷。屏端设置里有「空间共享照片」清理入口。

### 2.5 夜间守护怎么调

1. 屏端设置（右下角 `···`）→ 找到「夜间守护」，默认**开启**。
2. 默认值：生效时段 22:00–07:00（设备本地时间，支持跨零点）、暗度 60%、仅压暗、触摸唤醒 30 秒、防烧屏位移关闭。
3. 可改：开关、时段、暗度（0–90%，不给 100%）、模式（仅压暗 / 压暗并显示时钟）、防烧屏位移。唤醒时长固定 30 秒，界面上不可调。
4. 设置只存本机 `localStorage`，不同步：同一空间的两块屏各按自己的房间时段压暗。低端性能档关闭过渡动画、不启用位移。

### 2.6 更完整的上手路径

安装、配对、加入空间、照片上屏、夜间守护、模板、一句话造屏、编辑器、离线与常见问题都在 [上手指南](./quick-start.md)。该文已同步到 v2.2.1，本文只做交付视角的摘要。

---

## 3. 交付物清单

Release 地址：https://github.com/ChadBi/third-screen/releases/tag/v2.2.1

| 文件 | 大小 | 用途 |
|---|---|---|
| `third-screen-2.2.1-arm64-v8a-debug.apk` | 4,306,181 字节（约 4.11 MB） | 主流 64 位 Android 显示端（首选） |
| `third-screen-2.2.1-armeabi-v7a-debug.apk` | 4,306,181 字节（约 4.11 MB） | 旧 32 位设备兜底 |
| `web-dist.zip` | 263,446 字节（约 257.3 KB） | 生产构建产物 `dist/`，可部署到任意静态托管 |
| `SHA256SUMS.txt` | 291 字节 | 以上文件的 SHA-256 |

封版时的校验和（取自 Release 附件 `SHA256SUMS.txt`）：

```
6267992b91791d22e89c6f71a79741c5850b92d38cc1dac92895859e5b6876a4  web-dist.zip
15ac52dabc43c9a1a550b026d0de05e0c5e576b956ed1df23c0c09469c57961f  third-screen-2.2.1-arm64-v8a-debug.apk
15ac52dabc43c9a1a550b026d0de05e0c5e576b956ed1df23c0c09469c57961f  third-screen-2.2.1-armeabi-v7a-debug.apk
```

两个 APK 的哈希仍相同（壳内没有 ABI 相关原生库），原因与说明见 2.1；不是上传错误。

---

## 4. 需要你提供或确认的四件事

| # | 需要什么 | 用来解决什么 | 具体要提供 / 确认 |
|---|---|---|---|
| 1 | **正式签名的 keystore** | 现在附件是 debug 签名，只适合侧载试用；换正式签名后无法覆盖安装，必须卸载重装，App 本机数据会丢 | `.jks` / `.keystore` 文件、alias、store password、key password；按 `ANDROID_KEYSTORE_PATH` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD` 注入（只进 secret，不入库）。另需确认包名继续用 `com.chadbi.thirdscreen`，还是换正式包名 |
| 2 | **真实旧手机与鸿蒙设备** | 目前只有构建、单测与 mock 端到端；帧率、内存、耗电、弱网、长稳都没有真机数据 | Android 8 / 10 / 14 各至少一台（能充电常亮 72 小时、可装 debug 包），以及一台能跑 DevEco 的鸿蒙设备；需要记录机型、系统版本、ABI、启动耗时、帧率、内存、耗电与崩溃 / 白屏 / 自动重载次数 |
| 3 | ~~可用的模型 API Key~~ **已解决（2026-12-15）** | 令牌换到有模型权限的分组后真实模型可用；40 条回归 35/40（87.5%），P95 2387 ms | 后续只需在换 key / 换模型后跑 `PROMPT_MODE=real pnpm test:prompts`，结果回填 `tests/prompts/RESULTS.md` |
| 4 | **服务器（已就绪）与后续 HTTPS 域名（可选）** | 国内服务器单机部署已上线，不再需要 Cloudflare 凭据；要解决 PWA、Wake Lock 与 APK 直连，需要域名 + HTTPS | 服务器已具备（1C1G 起，Docker 可用）；若决定上 HTTPS，再准备域名、确认备案与 80/443 放行；AI 供应商的 `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` 只放服务器 `.env` |

---

## 5. 已知限制

- **真机未测**：Android 8 / 10 / 14 与鸿蒙都没有跑过 8 小时 / 24 小时 / 72 小时常亮长稳；加入空间、切换空间、照片上屏在真机弱网下的表现只有单测与 mock 端到端。仓库里现有的帧率、内存与功耗数字不是旧手机实测值。
- **APK 为 debug 签名**：只适合侧载试用，不能作为正式分发；升级路径（debug → release）未做端到端验证。
- **鸿蒙未在 DevEco 编译**：`harmony/` 代码按官方 ArkWeb 与 Stage 模型编写，但没有编译、没有上机；首次打开工程可能需要按本机 SDK 调整 `compatibleSdkVersion` 与 `hvigor` 版本。全屏、常亮、IndexedDB、同步、WebRTC 全部待测。
- **无 iOS**：不支持 iOS，也不在路线图内。
- **云端照片不落库**：照片只走 P2P 直传、只存屏端本机；跨网络（无直连）发照片一定失败，控制端只给提示与重试，不做云端中转。
- **AI 真实模型未回归**：26 条回归集全部在 `AI_MOCK=1` 下跑 mock，真实模型的生成质量、拒绝率与时延没有数据；不能据此声称「一句话造屏已达标」。
- **单机服务端为 v2.2 新增**：Node 服务、SQLite 与 Docker 配置已入库并通过本地 HTTP/WS 集成测试；线上使用 `/opt/third-screen` 的 `docker-compose.phase1.yml`，只发布 8787。**8787 的公网可达性未在本轮从外部网络验证**，Caddy 未启用，也没有真实域名证书。
- **自建域名与证书未在真机验证**：v2.1.1 的「高级：服务器地址」只在单测与本地 mock 下验证过 HTTPS 校验、`/health` 探测与证书场景；Android 8 旧机 WebView 遇到自签名或中间证书缺失可能直接报网络错误。当前线上是 HTTP，App 无法直连；启用 HTTPS 前不要承诺 APK 云同步可用。
- **地址只支持整机 origin**：不支持路径前缀（如 `https://example.com/third-screen`），也不支持局域网 `http://192.168.x.x`（只有 `localhost` / `127.0.0.1` / `::1` 放行 HTTP）。
- **扫码加入未做**：只能手输 6 位配对码，摄像头权限未申请（Q022）。
- **夜间守护只按本机时间**：不读地理位置、不跟日出日落，跨时区需要手动改时段。
- **导出不完整**：控制端「导出空间数据（JSON）」不含 `ScreenDoc`、相册引用与记事本正文，不能当完整备份。

---

## 6. 建议的下一步（v2.2）

| 项 | 价值（一句话） | 前置条件 |
|---|---|---|
| 定时换屏 / 多屏 | 一块旧手机按 07:00 玄关、19:00 相框、23:00 时钟自动换用途，多块旧机也能统一管 | 多份 `ScreenDoc` 的存储与命名、时段选屏纯函数与单测、控制端时间表 UI；先补一条决策记录说明「一块屏多时段」与「多块屏联动」的边界 |
| 扫码加入 | 省掉手输 6 位码，长辈或挂墙设备更容易接入 | 摄像头权限评审（当前明确不申请）、扫码 UI、配对码有效期与失败文案 |
| 真实模型回归 | 把「能生成」变成「可验收」，有通过率与可接受率基线 | API Key + 已部署的服务器；回归集从 26 条补到 40 条并按门禁跑 3 轮 |
| 72 小时长稳 | 把「能跑」变成「敢挂墙」，能对外说清稳定性 | Android 8 / 10 / 14 与鸿蒙真机、充电常亮环境、内存 / 帧率 / 耗电 / 崩溃记录口径 |
| 正式签名与上架（可选） | 可覆盖升级、可分发给非技术用户 | keystore、隐私政策、应用商店资质与目标 SDK 合规；不做上架也可只做正式签名侧载 |

---

## 7. v2.1.1 的 Cloudflare 部署与真实模型验证记录（历史快照）

> 以下为 v2.1.1 发布时的记录。v2.2 起部署方式改为单机 Node 服务，本节只保留当时的证据，不再作为当前运维依据。

### 7.1 结论先说

| 目标 | 结果 | 证据 |
|---|---|---|
| Worker 部署（含 DO 迁移） | **完成** | `https://third-screen.chadbi1978.workers.dev`，Version ID `c03b8b39-7b3e-4e8d-bf13-32b60e58dae8`（100% 流量，11:59 CST） |
| `AI_API_KEY` secret 与 AI 变量 | **完成** | `wrangler secret list` 只有 `AI_API_KEY`（`secret_text`）；`AI_BASE_URL` / `AI_MODEL` / `ENVIRONMENT` 走 `wrangler.jsonc` 的 vars |
| Pages 部署 | **完成** | 项目 `third-screen`，部署 ID `249ba59d-8939-4385-886a-7365f3c258e6`，生产分支 `main`，域名 `https://third-screen.pages.dev` |
| 真实模型 40 条回归 | **完成，35/40（87.5%）** | P95 2387 ms；5 条失败集中在 modify 与 1 条组件歧义，明细见 [tests/prompts/RESULTS.md](../../tests/prompts/RESULTS.md) |
| 一句话造屏 → 预览 → 上屏 | **完成（真实模型）** | 生成预览 2371 ms，上屏同步 58 ms |
| 控制端建空间 → 屏端 6 位码加入 | **完成** | 498 ms / 909 ms，截图在 `docs/reports/e2e-local-real/` |
| 线上 `/health` 现场验证 | **未取得** | 沙箱到 `*.workers.dev` 的 TLS 被断开（`curl` 返回 `000`，`TLS ... unexpected eof while reading`）。这是执行环境的网络限制，**不等于线上故障**；上线成功以 `wrangler deployments list` 与 Pages 部署记录为准 |

### 7.2 实测数据

| 环节 | mock（上午） | 真实模型（本轮） |
|---|---|---|
| 控制端创建云端空间 | 509 ms | 498 ms |
| 屏端 6 位码加入并出首帧 | 872 ms | 909 ms |
| 一句话造屏（生成预览） | 97 ms | **2371 ms** |
| 点「应用这块屏」到屏端收到新屏 | 63 ms | 58 ms |
| 40 条 prompt 回归 | 40/40，P95 35 ms | **35/40，P95 2387 ms** |

截图：`docs/reports/e2e-local-real/`（建空间、屏端加入、预览、上屏后的屏端、应用后的控制端）。

### 7.3 真实模型暴露的问题（未修，另开分支）

1. **modify 静默不改**（#33 字号 / #37 夜间主题 / #39 12 小时制）：patch 通过校验但目标字段没变时，链路当成成功返回，不会触发修复轮。
2. **候选色没给模型**（#38）：patch 的 system prompt 只说「accent 必须是候选色」，没有列出候选色，模型给了自定义蓝被 422 拦截（拦截本身是对的）。
3. **用例口径存疑**（#9「显示最近留言」）：模型选 `chat-wall`，与 `chat-wall` 的 `ai.when` 描述一致，是期望值需要重新定义，不是模型错。

### 7.4 运维须知

- 现行部署（v2.2）：`cd /opt/third-screen && git pull && docker compose -f docker-compose.phase1.yml up -d --build`；数据在 `third-screen-data` 卷，升级不清空。只发布 8787，Caddy 未启用。
- 换模型 / 换密钥：改服务器 `.env` 的 `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` 后 `docker compose -f docker-compose.phase1.yml up -d`。
- 故障判断顺序：`docker compose -f docker-compose.phase1.yml ps` → `logs app` → `curl http://127.0.0.1:8787/health` → 查阿里云安全组 8787 → 按部署指南第 10 节排查。
- 历史（v2.1.1）：`pnpm deploy:api` 与 `VITE_API_BASE=... pnpm deploy:web`，需要 `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`；该路径已不再维护。

---

## 8. v2.2 阶段交付（#35 / #37）

> 本节记录 v2.2.0 交付的两条主干变更，已随 `v2.2.0` 标签封版；v2.2.1 只在其上修控制端走查问题，见 [docs/releases/v2.2.1.md](../releases/v2.2.1.md)。

### 8.1 国内服务器后端（#35）

| 项 | 结果 |
|---|---|
| 运行时 | Node 22 单进程：静态 `dist` + `/api/*` + WebSocket 同源 |
| 持久化 | `node:sqlite`（WAL）：房间快照、令牌哈希、6 位配对码、`seen` 去重、AI 配额与缓存 |
| 协议 | 与旧 Worker 逐字段兼容；前端默认同源，`VITE_API_BASE` 只作覆盖 |
| 安全 | 令牌只存 SHA-256；请求体上限、按 IP 限流、按空间 AI 配额、CORS 白名单、日志脱敏 |
| CI | `server` job：服务端集成测试 + 单文件打包 + Docker 镜像构建 + 容器 `/health` 冒烟；镜像实测 244 MB |
| 线上 | `/opt/third-screen` + `docker-compose.phase1.yml`，只发布 8787；Caddy 未启用 |

旧的 `worker/` 与 `wrangler.jsonc` 已迁到 `legacy/cloudflare/`，不参与构建；`pnpm dev:api` / `pnpm deploy:api` / `pnpm deploy:web` 已移除，本地开发用 `pnpm dev:server`（8788）。

### 8.2 控制端 IA v2（#37）

| 项 | 结果 |
|---|---|
| 一级导航 | 固定 4 项：空间 / 模板 / 造屏 / 设置；移动底部导航、桌面 240px 侧栏 |
| 路由 | 19 个控制端页面 + 404 + `/display` = 21 条；画布、组件配置、数据编辑拆成三层 |
| 删除 | v1「今天」面板（3 模板 + 换配色/换组件/换一句话）、v1 投票面板、10 模板全铺、重复的服务器地址入口 |
| 视觉 | 8pt 间距、12/14/16/20/24/32 字号、圆角 8/12/16、单一强调色、触控 ≥ 44px |
| 状态 | 空 / 加载 / 错误 / 离线 / 只读五态；未应用草稿返回时拦截一次 |

详见 [控制端 IA v2](../design/control-ia-v2.md) 与 [交接单](../design/control-ia-v2-handoff.md)。

### 8.3 包体实测（gzip）

| 指标 | 结果 | 门禁 |
|---|---|---|
| 首屏 JS | **69.34 KB** | ≤ 170 KB |
| 首次加载合计 | **77.39 KB** | ≤ 280 KB |
| 共享 chunk 合计 | **131.59 KB** | ≤ 140 KB |
| CSS 合计 | **7.52 KB** | ≤ 24 KB |

命令：`pnpm build && pnpm check:budget`（2026-12-15 本机复跑）。

### 8.4 v2.2 已知限制

- **8787 公网未验证**：只在本机验证 `/health` 与同源链路，未从外部网络访问公网 8787。
- **Caddy 未启用**：没有 HTTPS；Service Worker / PWA 安装、Wake Lock 与 APK 直连受限。
- **鸿蒙未编译**：`harmony/` 未在 DevEco Studio 编译、未上真机。
- **真机未测**：Android 8/10/14 的安装、配对、照片上屏、长稳均未跑。
- **APK 为 debug 签名**：只适合侧载试用，不能作为正式分发。
