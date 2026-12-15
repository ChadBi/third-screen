# 第三块屏 · v2.1.1 交付说明

> 版本：`2.1.1` · 日期：2026-12-15 · 基线：`develop@b8f5cde`（发布标签 `v2.1.1`）
> 读者：拿到这一版准备开始用、或准备继续投入的人
> 写法约定：只写代码、Release 附件与实际检查能核对的事实；**没验证过的写「未验证」，没实现的写「未做」**，不把计划当结果。

---

## 1. 当前版本的整体状态

### 1.1 已交付什么

| 能力 | 状态 | 说明与位置 |
|---|---|---|
| 平台底座 | 已交付 | 组件注册表（props schema / 尺寸 / 数据源 / 性能预算）、受约束布局引擎（分区 + 12 列网格 + 三档密度，无自由坐标）、`ScreenDoc v2`、主题令牌、组件 chunk 懒加载失败重试。`src/core/`、`src/renderer/` |
| 组件 | 已交付 14 个主力组件 | `clock` `album` `board` `todo` `calendar` `notebook`（M1）+ `agenda` `weather` `timer` `daily-quote` `chat-wall` `drawing` `voice-note` `photo-wall`（M2）。注册表里另有 8 个 v1 遗留组件仍可渲染（`countdown` `presence` `metric` `vote` `image` `list` `note` `qr`），不计入 14 个口径。`src/widgets/` |
| 可视化编辑器 | 已交付 | 换组件、改配置与尺寸、换主题与密度、排序、撤销 / 重做。`src/stores/editorStore.ts`、`src/pages/EditorPanel.tsx` |
| AI 造屏 DSL v2 | 已交付（真实模型未回归） | 在线链路已改为输出 DSL v2 草稿，与 mock 共用 `compileDsl` + 校验路径；不合格输出走一次修正重试。真实供应商的质量、拒绝率与时延**没有基线数据**。`src/ai/prompt.ts`、`src/core/dsl/` |
| 场景模板 | 已交付 10 个 | 按「时间与日程 / 家人与留言 / 待办与专注 / 照片与创作」四组；一键套用后仍可编辑，不预置照片、聊天、待办、笔迹与正文。`src/core/dsl/scenes.ts` |
| 跨端同步 | 已交付（双机真机未测） | 单机 / 局域网 P2P / 云端三种传输同一接口；`todo` / `calendar` 字段级 LWW、断线重连合并与重放去重；断网保留最后一帧。`src/transport/`、`src/core/sync/` |
| App 加入空间 | 已交付（真机未测） | App 首次打开二选一：单机模式，或输入控制端 6 位配对码加入空间；令牌存本机，重启自动重连；屏端设置可切换 / 退出空间。`src/pages/DisplayJoin.tsx`、D082 |
| 照片 P2P 上屏 | 已交付（真机与弱网未测） | 控制端选图后点「发送照片到屏幕」，经同一空间的 P2P DataChannel 直传；最长边 1600px、JPEG 0.8、单张 ≤ 2 MB、64 KB 分块、SHA-256 校验与缺块补发；屏端落本机 IndexedDB，**不进云端、不进房间快照**。`src/core/photoTransfer.ts`、`src/pages/PhotoSendPanel.tsx`、D084 |
| 夜间守护 | 已交付（真机未测） | 显示端按本机时段自动压暗，触摸唤醒，可选极简时钟与防烧屏位移；设置只存本机，不进 `ScreenDoc`、不同步。`src/renderer/use-night-mode.ts`、D083 |
| 自定义服务器地址 | 已交付（真机未验证自建域名与证书） | 控制端「云端空间」、屏端「加入空间」与屏端设置可填自建 Worker 地址；只收 HTTPS、保存前探测 `/health`、切换后核验空间令牌、可恢复默认（`VITE_API_BASE`）。地址只存本机，不进 `ScreenDoc`、不同步、不导出。`src/core/api-base.ts`、`src/pages/ServerAddressPanel.tsx`、D086 |
| 鸿蒙 Web 壳 | 代码已入库，**未编译、未上机** | `harmony/` 为 Stage 工程，用 ArkWeb 加载打进 `rawfile/web/` 的 `dist`；未在 DevEco Studio 编译，全屏 / 常亮 / IndexedDB / 同步 / WebRTC 均未验证。`docs/specs/M3-harmony-shell.md` |
| Android 显示端壳 | 已交付（debug 签名） | Capacitor 8.7.1，`minSdk 26` / `targetSdk 36`，包名 `com.chadbi.thirdscreen`；常亮、沉浸全屏、屏幕固定、开机自启在屏端设置里。`android/`、`docs/specs/M3-packaging.md` |

### 1.2 代码与测试规模

以下为 `develop@b8f5cde` 的静态统计（本机重跑过 `pnpm lint` / `typecheck` / `test`，结果见下）：

| 项 | 数量 |
|---|---|
| 前端源码 `src/` | 197 个文件，26,232 行（`.ts` / `.tsx` / `.css`） |
| Worker `worker/` | 8 个文件，1,245 行 |
| 测试代码 `tests/` | 72 个文件，10,346 行 |
| 单元 / 集成测试 | 46 个 Vitest 文件，495 条用例（全部通过） |
| E2E | 18 个 Playwright spec，60 条用例 |
| 性能脚本 | 2 个（`m1-perf`、`m4-memory`） |
| AI prompt 回归集 | 26 条（全部在 `AI_MOCK=1` 下跑 mock），距 40 条门禁还差 14 条 |

### 1.3 CI 与发布流水线

| 流水线 | 触发 | 内容 |
|---|---|---|
| `.github/workflows/ci.yml` | push 到 `develop` / `main` / `feature/**` 等，以及所有 PR | `quality`（lint / typecheck / test，`AI_MOCK=1`，不配任何密钥）、`budget`（build + `check:budget` 包体门禁）、`android`（Gradle 缓存 + 失败退避重试 + 双 ABI debug APK，上传 artifact） |
| `.github/workflows/e2e.yml` | 定时（UTC 18:00，北京时间次日 02:00）与手动 | 安装 Chromium 后跑 `pnpm test:e2e`，自动拉起 Vite 与 `wrangler dev --var AI_MOCK=1`；**不进 PR 主流程** |
| `.github/workflows/release.yml` | 推送 `v*` 标签或手动重跑 | 校验标签与 `package.json` 版本一致 → 构建 web 并检查预算、打 `web-dist.zip` → 构建双 ABI debug APK 并核对 `versionCode` / `versionName` → 生成 `SHA256SUMS.txt` → 创建 / 更新 GitHub Release |

最近一次记录（GitHub Actions，UTC）：`v2.1.1` 的 CI `success`（`develop` `254d85a` 2026-12-14T22:01Z、`main` `3613dd7` 2026-12-14T22:02Z），`v2.1.1` 的 Release `success`（2026-12-14T22:02Z，run `49403562009`）；`v2.1.0` 的 Release `success`（2026-12-14T21:29Z）。

包体实测（生产构建 + `pnpm check:budget`，gzip）：首屏 JS **69.29 KB**（门禁 ≤ 170 KB）、首次加载合计 **76.48 KB**（≤ 280 KB）、CSS 6.67 KB；debug APK 单 ABI **4,291,317 字节（约 4.09 MB）**（≤ 12 MB）。

---

## 2. 怎么开始用

### 2.1 装哪个 APK

1. 打开 [v2.1.1 Release](https://github.com/ChadBi/third-screen/releases/tag/v2.1.1)，下载 `third-screen-2.1.1-arm64-v8a-debug.apk`。2016 年后的设备基本都是 64 位，先装这个。
2. 装不上（提示「解析包错误 / 应用未安装」）再换 `third-screen-2.1.1-armeabi-v7a-debug.apk`。两个包字节完全相同（SHA-256 一致），最可能的原因是当前壳里没有 ABI 相关原生库；这一点没有在分 ABI 的真机上验证过，等引入原生库后需要复核。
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

> **加入失败先检查服务器地址与 Worker 部署，不要先怀疑屏端。**
> 本次检查 `https://third-screen.chadbi1978.workers.dev/health` 返回 **HTTP 000（不可达）**，所以线上 Worker 是否在线、是否已升到 `2.1.1` 都**没有确认**。
>
> 1. **服务器地址**：屏端「加入空间」页或 `···` →「空间连接」→「高级：服务器地址」，确认当前地址就是你要连的 Worker。保存前会探测 `/health` 并显示版本；填错、非 HTTPS 或不可达会被拒绝保存，留空即恢复默认（打包时的 `VITE_API_BASE`）。
> 2. **Worker 健康检查**：`curl -s https://<你的-worker>/health` 应返回 `{"status":"ok","version":"2.1.1",...}`；返回 000、超时、404 或 HTML 就是 Worker 没部署或域名不对。
> 3. **Web 构建注入**：没注入 `VITE_API_BASE` 时 `/api/...` 会打到站点自己的域名（Pages 上通常 404）；现在也可以在「高级：服务器地址」里直接指定自建 Worker，不必重新构建。
> 4. **APK 打包注入**：未注入时 App 回落线上 `https://third-screen.chadbi1978.workers.dev`；自建可以直接在 App 内填地址，注入了则作为默认值。
> 5. **配对码**：确认没超过 10 分钟，控制端也没有换过空间。
>
> 自定义地址只存本机，不进 `ScreenDoc`、不同步、不导出。切换地址后旧令牌对新服务器无效，会被提示重新加入；这是预期行为，用新的 6 位配对码再配一次即可。
>
> 最短自建步骤：
>
> ```bash
> pnpm install
> pnpm exec wrangler login
> pnpm deploy:api        # 得到 https://third-screen.<subdomain>.workers.dev
> curl https://third-screen.<subdomain>.workers.dev/health    # 应返回 version 2.1.1
>
> VITE_API_BASE=https://third-screen.<subdomain>.workers.dev pnpm deploy:web
> VITE_API_BASE=https://third-screen.<subdomain>.workers.dev pnpm build:android:debug   # 可选；也可以装好后在 App 内填地址
> ```
>
> AI 造屏另需 `pnpm exec wrangler secret put AI_API_KEY`。完整说明见 [上手指南 4.3 / 4.4](./quick-start.md) 与 [README](../../README.md)。

### 2.3 控制端怎么进

- 线上控制端：手机浏览器打开 https://third-screen.pages.dev （本次检查可访问，返回的是本项目的页面；但线上部署的版本号未核对）。
- 自建：把 Release 附件 `web-dist.zip` 解压后部署到任意静态托管；如果要用你自己的 Worker，可以在控制端「云端空间」→「高级：服务器地址」填地址，或按 [README](../../README.md) 用 `VITE_API_BASE` 重新构建后再部署。
- 屏端：同站点的 `/display`；浏览器屏端也支持直接带配对码进入：`/display?code=123456`。旧手机建议用 Chrome「添加到主屏幕」当 PWA 全屏常驻。
- 注意：APK 与浏览器是两套本地存储（来源不同），数据不互通。

### 2.4 怎么发第一张照片

前置：屏端已经加入同一个空间，且两台设备能建立 P2P 直连（通常要求同一 WiFi，且路由器没有开 AP 隔离）。

1. 控制端进入编辑器，打开 `album`（相册）或 `photo-wall`（照片墙）的配置。
2. 选一张本地照片 → 点「发送照片到屏幕」。
3. 控制端按最长边 1600px、JPEG 质量 0.8 压缩，单张上限 2 MB；超限在发送前就会被拒绝。
4. 屏端收齐分块后校验 SHA-256，通过才写入本机；按内容哈希去重，重复发送不会重复占空间。发送过程有进度，可取消。

失败时是什么表现：没有 P2P 直连（跨网络、企业网、部分移动网络）只会给可读提示与重试，**不会改走云端**。照片不进房间快照、不进 Worker、不进导出，这是隐私取舍，不是缺陷。屏端设置里有「空间共享照片」清理入口。

### 2.5 夜间守护怎么调

1. 屏端设置（右下角 `···`）→ 找到「夜间守护」，默认**开启**。
2. 默认值：生效时段 22:00–07:00（设备本地时间，支持跨零点）、暗度 60%、仅压暗、触摸唤醒 30 秒、防烧屏位移关闭。
3. 可改：开关、时段、暗度（0–90%，不给 100%）、模式（仅压暗 / 压暗并显示时钟）、防烧屏位移。唤醒时长固定 30 秒，界面上不可调。
4. 设置只存本机 `localStorage`，不同步：同一空间的两块屏各按自己的房间时段压暗。低端性能档关闭过渡动画、不启用位移。

### 2.6 更完整的上手路径

安装、配对、加入空间、照片上屏、夜间守护、模板、一句话造屏、编辑器、离线与常见问题都在 [上手指南](./quick-start.md)。该文已同步到 v2.1.1，本文只做交付视角的摘要。

---

## 3. 交付物清单

Release 地址：https://github.com/ChadBi/third-screen/releases/tag/v2.1.1

| 文件 | 大小 | 用途 |
|---|---|---|
| `third-screen-2.1.1-arm64-v8a-debug.apk` | 4,291,317 字节（约 4.09 MB） | 主流 64 位 Android 显示端（首选） |
| `third-screen-2.1.1-armeabi-v7a-debug.apk` | 4,291,317 字节（约 4.09 MB） | 旧 32 位设备兜底 |
| `web-dist.zip` | 252,660 字节（约 247 KB） | 生产构建产物 `dist/`，可部署到任意静态托管 |
| `SHA256SUMS.txt` | 291 字节 | 以上文件的 SHA-256 |

当前校验和（本机对下载产物复算，`sha256sum -c` 全部 OK）：

```
3c05aa8d89edc08b93bbaf250502a87305eef511622d757267b6a0f8a587fdfd  web-dist.zip
469090b926043d409cfc6aae24d9c0236aceee6b4eae4bc44b258b506a8c2ad8  third-screen-2.1.1-arm64-v8a-debug.apk
469090b926043d409cfc6aae24d9c0236aceee6b4eae4bc44b258b506a8c2ad8  third-screen-2.1.1-armeabi-v7a-debug.apk
```

两个 APK 哈希仍相同，原因与说明见 2.1；不是上传错误。

---

## 4. 需要你提供或确认的四件事

| # | 需要什么 | 用来解决什么 | 具体要提供 / 确认 |
|---|---|---|---|
| 1 | **正式签名的 keystore** | 现在附件是 debug 签名，只适合侧载试用；换正式签名后无法覆盖安装，必须卸载重装，App 本机数据会丢 | `.jks` / `.keystore` 文件、alias、store password、key password；按 `ANDROID_KEYSTORE_PATH` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_ALIAS` / `ANDROID_KEY_PASSWORD` 注入（只进 secret，不入库）。另需确认包名继续用 `com.chadbi.thirdscreen`，还是换正式包名 |
| 2 | **真实旧手机与鸿蒙设备** | 目前只有构建、单测与 mock 端到端；帧率、内存、耗电、弱网、长稳都没有真机数据 | Android 8 / 10 / 14 各至少一台（能充电常亮 72 小时、可装 debug 包），以及一台能跑 DevEco 的鸿蒙设备；需要记录机型、系统版本、ABI、启动耗时、帧率、内存、耗电与崩溃 / 白屏 / 自动重载次数 |
| 3 | ~~可用的模型 API Key~~ **已解决（2026-12-15）** | 令牌换到有模型权限的分组后真实模型可用；40 条回归 35/40（87.5%），P95 2387 ms | 后续只需在换 key / 换模型后跑 `PROMPT_MODE=real pnpm test:prompts`，结果回填 `tests/prompts/RESULTS.md` |
| 4 | ~~Cloudflare 部署授权~~ **已解决（2026-12-15）** | Worker 与 Pages 已上线：`https://third-screen.chadbi1978.workers.dev`、`https://third-screen.pages.dev` | 后续重新部署仍需 `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`（不入仓）；若要绑自有域名，另需域名与 DNS 权限 |

---

## 5. 已知限制

- **真机未测**：Android 8 / 10 / 14 与鸿蒙都没有跑过 8 小时 / 24 小时 / 72 小时常亮长稳；加入空间、切换空间、照片上屏在真机弱网下的表现只有单测与 mock 端到端。仓库里现有的帧率、内存与功耗数字不是旧手机实测值。
- **APK 为 debug 签名**：只适合侧载试用，不能作为正式分发；升级路径（debug → release）未做端到端验证。
- **鸿蒙未在 DevEco 编译**：`harmony/` 代码按官方 ArkWeb 与 Stage 模型编写，但没有编译、没有上机；首次打开工程可能需要按本机 SDK 调整 `compatibleSdkVersion` 与 `hvigor` 版本。全屏、常亮、IndexedDB、同步、WebRTC 全部待测。
- **无 iOS**：不支持 iOS，也不在路线图内。
- **云端照片不落库**：照片只走 P2P 直传、只存屏端本机；跨网络（无直连）发照片一定失败，控制端只给提示与重试，不做云端中转。
- **AI 真实模型未回归**：26 条回归集全部在 `AI_MOCK=1` 下跑 mock，真实模型的生成质量、拒绝率与时延没有数据；不能据此声称「一句话造屏已达标」。
- **线上 Worker 状态未确认**：本次检查 `workers.dev` 的 `/health` 返回 HTTP 000，线上 Worker 是否在跑、是否已升到 2.1.1 未确认；线上前端可访问但部署版本号未核对。加入空间失败时先按 2.2 的排查顺序查 Worker 与 `VITE_API_BASE`。
- **自建域名与证书未在真机验证**：v2.1.1 的「高级：服务器地址」只在单测与本地 mock 下验证过 HTTPS 校验、`/health` 探测与证书场景；Android 8 旧机 WebView 遇到自签名或中间证书缺失可能直接报网络错误，反向代理与证书续期也没有真机数据。自建后连不上，先看探测给出的结论文案，再查证书链是否完整。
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
| 真实模型回归 | 把「能生成」变成「可验收」，有通过率与可接受率基线 | API Key + 可用的 Worker；回归集从 26 条补到 40 条并按门禁跑 3 轮 |
| 72 小时长稳 | 把「能跑」变成「敢挂墙」，能对外说清稳定性 | Android 8 / 10 / 14 与鸿蒙真机、充电常亮环境、内存 / 帧率 / 耗电 / 崩溃记录口径 |
| 正式签名与上架（可选） | 可覆盖升级、可分发给非技术用户 | keystore、隐私政策、应用商店资质与目标 SDK 合规；不做上架也可只做正式签名侧载 |

---

## 7. 本轮部署与真实模型验证记录（2026-12-15）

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

- 重新部署：`pnpm deploy:api`；前端 `VITE_API_BASE=https://third-screen.chadbi1978.workers.dev pnpm deploy:web`。两条命令都要求 `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`，令牌不入仓。
- 换模型：改 `wrangler.jsonc` 的 `AI_MODEL` 后重新 `deploy`；换密钥用 `wrangler secret put AI_API_KEY`（从 stdin 输入，不回显）。
- 线上故障判断顺序：`wrangler deployments list` 看版本 → Cloudflare 控制台看 Worker 日志与 Pages 部署 → 再用普通网络设备访问 `/health`。不要用受限网络里的 `000` 判故障。
