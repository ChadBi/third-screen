# 第三块屏 · M3 鸿蒙壳规格（HarmonyOS NEXT ArkTS `Web`）

> 状态：实现已入库，**未在 DevEco 编译验证、未上真机**（沙箱无 DevEco / SDK / 设备）。
> 范围：`harmony/` 工程结构、离线虚拟源与路由、能力矩阵、构建签名与验证清单。
> 依据：[M3-packaging.md](M3-packaging.md) 第 3 节（鸿蒙 ArkTS `Web` 壳）· [ARCHITECTURE-V2.md](../ARCHITECTURE-V2.md) 第 9 节 · [PRODUCT.md](../PRODUCT.md) · [DECISIONS.md](../DECISIONS.md) D057 / D062 / D063 / D065 · [ROADMAP.md](../ROADMAP.md) 3.2 / 6.2。

---

## 0. 怎么用这份文档

| 读者 | 用哪几节 |
|---|---|
| 鸿蒙壳开发 | 2、3、4 节 |
| 测试 / 验收 | 7 节 |
| 发布 | 6 节 + `harmony/README.md` |

本文只记录**已落地的事实**与**未验证项**；能力取舍的拍板依据在 `M3-packaging.md` 第 3 节与 D057，本文不重复讨论。

---

## 1. 范围与边界

### 1.1 做

- HarmonyOS NEXT 显示端壳：沉浸全屏、常亮、横竖屏自适应、离线内核、返回键不退出、单机控制端入口。
- 复用现有 Web 内核（`dist/`）与配对流程，**不改 `src/`**：壳只加载 `/display`，控制端仍由手机浏览器打开。

### 1.2 不做

| 项 | 原因 |
|---|---|
| ArkUI 重写屏幕 / 鸿蒙专用存储或同步协议 | M3 规格 3.6，B-06 |
| 开机自启、锁任务（kiosk） | HarmonyOS NEXT 无第三方公开能力，不伪造（M3 规格 3.4） |
| 后台保活 / 长时任务 | 需申请受限权限并过审，与"如实降级"冲突 |
| 内核热更新（替换 JS） | M3 规格 4.4 禁止；内核随 HAP 发版 |
| 应用市场上架 | D063：M3 只侧载 |

---

## 2. 目录结构（实际入库内容）

```
harmony/
  AppScope/
    app.json5                          # bundleName / versionName / versionCode（由脚本从 package.json 写入）
    resources/base/{element/string.json, media/app_icon.png}
  build-profile.json5                  # product: default（compatibleSdkVersion 5.0.0(12)）、signingConfigs 留空
  hvigorfile.ts                        # 根构建脚本（appTasks）
  hvigor/hvigor-config.json5
  oh-package.json5
  entry/
    build-profile.json5                # apiType: stageMode
    hvigorfile.ts                      # hapTasks
    oh-package.json5
    obfuscation-rules.txt
    src/main/
      module.json5                     # entry / phone+tablet / auto_rotation / 三个权限
      ets/
        entryability/EntryAbility.ets   # 窗口：全屏、常亮、方向、前台复原
        pages/Index.ets                 # Web 组件、拦截、返回键、单机入口、错误兜底
        native/Assets.ets               # 虚拟源 → rawfile 映射（MIME / SPA 回退 / 404）
        native/Bridge.ets               # 能力契约（2.5 形状）+ 能力说明文案
      resources/
        base/element/{string.json, color.json}
        base/media/{icon.png, startIcon.png}
        base/profile/main_pages.json
        rawfile/web/                    # 由 pnpm build:harmony --sync 从 dist 生成，不入库
  README.md                             # 打开、签名、打包 HAP、降级与限制
```

仓库根新增：

| 文件 | 作用 |
|---|---|
| `scripts/build-harmony.mjs` | 构建内核 + 预算检查 + 同步 rawfile +（本机有 hvigor 时）`assembleHap` 与体积统计 |
| `scripts/check-harmony-packaging.mjs` | 打包契约校验（bundleName / 版本换算 / 权限 / 虚拟源 / 窗口能力 / 签名材料） |
| `pnpm build:harmony` / `pnpm build:harmony --sync` / `pnpm check:harmony` | 对应命令 |
| `tests/unit/packaging.test.ts` 的「鸿蒙壳契约」用例 | 在既有 `pnpm test` 里守住上述契约，不改 CI 配置 |

与 `M3-packaging.md` 3.2 原规划的差异：脚本用 `.mjs` 而不是 `.sh`（复用版本换算与体积统计），`Bridge.ets` 之外拆出了 `Assets.ets` 专管资源映射。

---

## 3. 离线内核、虚拟源与路由

### 3.1 固定虚拟源

- 源：`https://appassets.local`（`native/Assets.ets` 的 `VIRTUAL_ORIGIN`）。
- 原因：`IndexedDB`、ES module 与 SW 按源隔离，源一变本机数据等于清空（M3 规格 1.3）；`file://` 与随机端口都不满足稳定源要求。
- 首屏地址：`https://appassets.local/display` → `file` 映射到 `rawfile/web/index.html`。

### 3.2 映射规则

| 请求 | 处理 |
|---|---|
| `GET /`、`GET /display` 等无扩展名路径 | 回 `web/index.html`（`text/html`，utf-8，`Cache-Control: no-cache`） |
| `/assets/*.js`、`/assets/*.css`、`/icons/*.png`、`/favicon.svg`、`/manifest.webmanifest` | 按原始路径取 `rawfile/web/...`，MIME 由扩展名决定 |
| 命中虚拟源但文件不存在 | 回 404 + 一句人话正文，不返回 HTML（避免误判成路由） |
| 非虚拟源（Worker 云同步、AI 代理、WebSocket） | `return null`，交给系统网络，壳不代理、不改写 |
| `/sw.js` | 同步时剔除，请求回 404 → 内核注册失败按既有逻辑静默跳过 |

### 3.3 为什么不做 Service Worker 离线

离线由 `rawfile` 保证（首屏零网络）。SW 在固定源上会把旧内核缓存住，HAP 升级后用户看到的还是旧版本，因此同步时剔除 `sw.js`（与 M3 规格 3.2「SW 只作二次加速」一致，M3 直接不做）。

### 3.4 显示端判定

内核 `src/platform/route.ts` 用 `location.pathname.endsWith('/display')` 判定显示端。壳只加载 `/display`，**不需要**让内核识别"我在鸿蒙壳里"，因此 `src/` 零改动；代价是屏端设置里"壳能力"面板仍按浏览器口径展示（见 8 节差异登记）。

---

## 4. 能力矩阵

| 能力 | 壳内实现 | 状态 |
|---|---|---|
| 沉浸全屏 | `setWindowLayoutFullScreen(true)` + `setWindowSystemBarEnable([])` | 已实现，**待真机验证** |
| 常亮 | `setWindowKeepScreenOn(true)`；`onForeground` 补一次 | 已实现，**待真机验证** |
| 横竖屏自适应 | `module.json5` `orientation: auto_rotation` + `setPreferredOrientation(AUTO_ROTATION)` | 已实现，**待真机验证** |
| 离线首屏 | `dist` → `rawfile/web`，`onInterceptRequest` 拦截 | 已实现，**待真机验证** |
| 返回键不退出 | `onBackPress()` 恒返回 `true`；控制端打开时先回屏端 | 已实现，**待真机验证** |
| 单机控制端入口 | 左上角 `···` → 加载 `/`，复用内核控制端（D065） | 已实现，**待真机验证** |
| 能力说明 | 菜单「能力说明」弹窗，如实列出自启 / 锁任务缺口 | 已实现 |
| 语音便签录音 | `onPermissionRequest` 只放行 `MICROPHONE`，运行时申请 | 已实现，**待真机验证** |
| 加载失败兜底 | 主框架错误时整屏提示 + 重试按钮，不白屏 | 已实现 |
| 开机自启 | **不支持**：NEXT 无第三方公开能力 | 能力缺口，README 与弹窗均明示 |
| 锁任务 / kiosk | **不支持**：无公开等价能力 | 能力缺口，README 与弹窗均明示 |
| 后台保活 | **不支持**：不申请 `KEEP_BACKGROUND_RUNNING` | 能力缺口 |
| 窗口级调亮度（静默） | 未接，静默仍走内核 CSS 遮罩 | 待办 |
| 渲染进程回收计数 / 恢复 | 未做（ArkWeb 自恢复），壳侧无计数 | 待办 |

权限清单（`module.json5`）：`INTERNET`、`GET_NETWORK_INFO`、`MICROPHONE`（仅语音便签，用户点录音时申请）。
禁止：`CAMERA`、定位、通讯录、短信、媒体读取、后台保活、分布式数据同步。

---

## 5. 与 Android 壳的差异

| 维度 | Android（Capacitor） | 鸿蒙（ArkTS `Web`） |
|---|---|---|
| 产物 | `.apk`（≤ 12 MB） | `.hap` / `.app`（≤ 15 MB） |
| 签名 | `.jks` + 口令（环境变量或本地文件） | `.p12` + `.cer` + `.p7b`（DevEco 本机配置） |
| 内核加载 | `assets/public` + `https://localhost` | `rawfile` + `https://appassets.local` 拦截 |
| 显示端判定 | 壳标记（`window.Capacitor` 存在即为屏端） | URL 路径 `/display` |
| 常亮 / 全屏 | 窗口 flag / Insets | `setWindowKeepScreenOn` / `setWindowSystemBarEnable([])` |
| 开机自启 | `BOOT_COMPLETED`（8/9 稳定，10+ 受限） | 无公开能力 |
| 锁任务 | `startLockTask` / device owner | 无公开能力 |
| 渲染进程回收恢复 | `onRenderProcessGone` 重建 WebView（已实现） | 未做 |
| 返回键 | `OnBackPressedCallback` 吞掉 | `onBackPress()` 吞掉 |
| 单机入口 | 设置面板（Android 壳能力区） | 左上角 `···` 菜单 |

---

## 6. 构建、签名与门禁

### 6.1 命令

```bash
pnpm build:harmony --sync    # 构建内核 → dist → rawfile/web（不需要 DevEco）
pnpm check:harmony           # 打包契约自检
pnpm build:harmony           # 需要本机 hvigorw：assembleHap + 体积统计
```

- 版本号唯一真源是 `package.json`；`scripts/build-harmony.mjs` 把 `versionName` / `versionCode`（`major*10000 + minor*100 + patch`）写进 `AppScope/app.json5`，禁止手改。
- 传入 `HARMONY_HVIGOR=/path/to/hvigorw` 可指定构建器；找不到时脚本同步完内核后**以非 0 退出并打印 DevEco 步骤**，不假装成功。
- 签名材料（`.p12` / `.cer` / `.p7b` / `.csr`）在 `.gitignore` 与 `check:harmony` 双重拦截，不入库。

### 6.2 门禁

| 项 | 值 | 出处 |
|---|---|---|
| HAP 体积 | ≤ 15 MB | ROADMAP 3.2 / M3 规格 P-14 |
| 内核首屏资源 | 全部本地，零外链 | M3 规格 2.4 同理 |
| 应用壳 JS+CSS（gzip） | ≤ 300 KB（沿用 Web 预算） | M3 规格 4.3 / P-03 |

---

## 7. 验证清单

### 7.1 可脚本化（CI / 本地就能跑）

- [x] `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm build` / `pnpm check:budget` 与改动前一致（鸿蒙工程不参与 web 工具链；`.oxlintrc.json` 忽略 `harmony/**`）。
- [x] `pnpm check:harmony` 通过：bundleName、版本换算、权限白名单、虚拟源、窗口能力、无签名材料。
- [x] `tests/unit/packaging.test.ts` 的鸿蒙用例纳入既有 `pnpm test`，不改 CI 配置。
- [x] `pnpm build:harmony --sync` 能把 `dist` 同步进 `rawfile/web` 并剔除 `sw.js`。

### 7.2 必须 DevEco / 真机（当前全部**待测**）

- [ ] DevEco 打开 `harmony/` 无报错、Sync 通过（可能需要按本机 SDK 调 `compatibleSdkVersion`）。
- [ ] 主框架 `https://appassets.local/display` 被 `onInterceptRequest` 命中，屏端正常渲染。
- [ ] 刷新 / 冷启动不 404；`/display` 与 `/` 都能加载。
- [ ] JS / CSS / 图片 / 字体 MIME 与中文编码正确。
- [ ] 沉浸全屏确实隐藏状态栏与导航栏；边缘滑动唤出后可再次隐藏。
- [ ] 常亮生效：前台 5 分钟不熄屏（对照 M3 规格 2.6 判定口径）。
- [ ] 横竖屏切换布局不溢出、不裁切。
- [ ] 返回手势不退出应用；完事后从系统多任务划走可退出。
- [ ] 左上角 `···` 能切到单机控制端并切回屏端。
- [ ] `IndexedDB` 可用；覆盖安装（versionCode 递增、同签名）后数据保留。
- [ ] 断网冷启动可用，最后一帧保留（P-16）。
- [ ] ArkWeb 的 `WebRTC` / `BroadcastChannel` 行为，决定 P2P 是否回退云端。
- [ ] 麦克风授权链路（语音便签录一段能播）。
- [ ] HAP ≤ 15 MB（P-14）；首屏耗时（P-01 / P-16）记录。
- [ ] 24 h 常亮稳定性（P-12）。

> 未实测项一律标"待测"，不得标"通过"（沿用 ROADMAP 3.3 / M3 规格 0.4）。

---

## 8. 与 `M3-packaging.md` 的差异登记

| 编号 | 位置 | 差异 | 处理 |
|---|---|---|---|
| H-01 | M3 规格 3.2 | 工程结构写的是 `scripts/build-harmony.sh`、只有 `native/Bridge.ets` | 实际为 `scripts/build-harmony.mjs` + `native/Assets.ets`；M3 规格 3.2 已同步 |
| H-02 | M3 规格 3.2 | "Web 组件开关按最小必要开启" | 落为：`domStorageAccess` / `javaScriptAccess` 开，`fileAccess` / `geolocationAccess` / `multiWindowAccess` / 混合内容关 |
| H-03 | M3 规格 2.5 | 能力桥需要 `platform: 'harmony'`，由内核消费 | 本壳不注入 JS 桥：内核用 URL 判定显示端，`src/` 零改动；`Bridge.ets` 先只承载能力矩阵与文案，内核接线留待后续（避免壳内假实现） |
| H-04 | M3 规格 3.2 | 未提麦克风 | 声明 `MICROPHONE` 并在 `onPermissionRequest` 里只为语音便签放行，其余拒绝 |
| H-05 | M3 规格 3.2 | 未提 Service Worker | 同步时剔除 `sw.js`，避免 SW 缓存住旧内核 |
| H-06 | M3 规格 9 P5 | 计划"工程入库、虚拟源离线加载、常亮与全屏、缺口文案" | 已入库并以脚本守住契约；**编译与真机验证未做** |

---

## 9. 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-15 | 创建：`harmony/` Stage 工程入库，固定虚拟源 + rawfile 离线内核、全屏 / 常亮 / 横竖屏、返回键与单机入口、能力缺口文案；补构建与契约脚本、单测；标注未在 DevEco 编译验证 |
