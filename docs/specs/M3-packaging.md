# 第三块屏 · M3 打包与旧设备运行规格

> 状态：已拍板（Accepted）· 2026-12-15 —— 第 10 节十项开放问题全部按推荐拍板，对应正式决策 D056–D065。
> 范围：M3 的 Android App（Capacitor）、鸿蒙 ArkTS `Web` 壳、安装与更新、旧机运行限制与性能验收。
> 依据：[PRODUCT.md](../PRODUCT.md) · [ROADMAP.md](../ROADMAP.md) 第 3、6 节 · [ARCHITECTURE-V2.md](../ARCHITECTURE-V2.md) 第 9、10 节 · [DESIGN.md](../DESIGN.md) · [DECISIONS.md](../DECISIONS.md) · [TESTING.md](../TESTING.md) · [M1-components.md](M1-components.md)
> 本文只定义契约、边界与验收，不含实现与代码改动。十项开放问题的拍板结果见第 10 节，与现有文档的差异处理见第 11 节。

---

## 0. 怎么用这份文档

### 0.1 读者与用途

| 读者 | 用哪几节 |
|---|---|
| 客户端 / 壳开发 | 第 1、2、3、4 节 |
| Web 内核（`src/platform`）开发 | 1.4、2.5、5.5 节 |
| 测试 | 第 6、8 节 + ROADMAP 6.2 / 6.3 |
| 版本发布 / 运维 | 第 4、7 节 |
| 设计 | 5.4 节（烧屏与静默亮度） |
| 产品 / 验收 | 1.1、6、9、10 节 |

### 0.2 与现有文档的关系

- **范围与门禁值以 `ROADMAP.md` 3.2 / 第 6 节为准**，本文只把 M3 的能力取舍、降级路径与验收口径写到可执行粒度。
- 技术路线以 `ARCHITECTURE-V2.md` 第 9 节为准；本文补充工程结构、构建产物、签名前提与 CI 边界。
- Web 内核契约（manifest、Transport、隐私）见 `ARCHITECTURE-V2.md` 第 4、5、8 节与 [M1-components.md](M1-components.md) 第 1 节，本文不重复。
- 冲突处理：**范围以 PRODUCT / ROADMAP 为准，技术契约以 ARCHITECTURE-V2 为准**，出入登记在第 11 节。

### 0.3 术语

| 术语 | 含义 |
|---|---|
| 内核 | 现有 Web PWA 产物（`dist/`），App 与浏览器共用同一份代码 |
| 壳 | 承载内核的原生工程（Capacitor Android / ArkTS HarmonyOS），不含业务逻辑 |
| 显示端 App | 本里程碑唯一的 App 形态，安装后默认进入屏端（`/display`），不承担造屏编辑 |
| 冷启动 | 进程不存在，从点图标到首屏可交互 |
| 二次启动 | 进程存活或页面被系统回收后恢复，到首屏可交互 |
| 降级路径 | 系统能力不可用时的替代行为，**不改变信息层级**，只改变实现手段 |
| 能力缺口 | 平台客观不提供的能力（如鸿蒙 NEXT 开机自启），需明确告知而非伪装 |
| 覆盖安装 | 同包名、同签名、`versionCode` 递增的升级；不卸载、不清数据 |
| 离线壳 | 打进安装包的 `dist` 资源；首屏不依赖网络 |
| 内容包 | 仅含 JSON 与图片等非可执行资源的远端包（本里程碑不做，见 4.4） |

### 0.4 变更规则

1. 新增原生能力必须先登记到 2.5 的能力契约表，再实现；不得在 Web 层直接判断平台。
2. 修改性能门禁值必须同步 `ROADMAP.md` 3.2 与本文，不允许只改一处。
3. 降低已承诺能力（如把"开机自启"改为"尽力而为"）必须走第 10 节的拍板流程，不允许私下写入已知问题。
4. 未在真机实测的项一律标"待测"，**不得标"通过"**（沿用 ROADMAP 3.3）。

---

## 1. 全局约定与事实基线

### 1.1 沿用边界（本里程碑不重新讨论）

| ID | 边界 | 来源 |
|---|---|---|
| B-01 | **不做 iOS**：显示端与控制端都不承诺，不保留安装引导与相关文档 | D038 |
| B-02 | 显示端 Android 8+ 与鸿蒙优先；控制端继续用手机浏览器 PWA，不打包 | D039 / ARCH 9.2 |
| B-03 | `private` 内容永不进屏端渲染、不进 Transport、不进 AI 上下文、不进导出；本地存储的私人内容不随包外传 | D022 / D035 / D043 |
| B-04 | 性能以旧手机为基准，门禁在 Android 8 / 2GB / 720×1280 上测量，桌面数据只作参考 | D042 |
| B-05 | Web PWA 是唯一内核；壳只做原生能力，不做业务逻辑 | ARCH 9.2 |
| B-06 | 不做原生重写（不用 ArkUI 重写屏幕、不做双端业务分叉） | ARCH 9.4 |
| B-07 | 内核只通过 `src/platform` 触碰浏览器/原生 API，业务层不出现平台分支 | ARCH 架构红线 3 / C-04 |
| B-08 | 错误日志只存本地、不上传；本机可查看与清除 | D034 |

### 1.2 平台矩阵

| 设备 / 系统 | 角色 | 承载形态 | 本里程碑承诺 |
|---|---|---|---|
| Android 8–9 旧机 | 显示端 | Capacitor APK | 全屏、常亮、开机自启、屏幕固定、离线首屏 |
| Android 10–14 | 显示端 | Capacitor APK | 同上；锁任务与自启按 2.6 的平台差异降级 |
| Android 8+ 手机 | 控制端 | 浏览器 PWA | 不变，不打包 |
| HarmonyOS 4 及以下 | 显示端 | Android APK 兼容层 | 与 Android 同包，能力按实测记录，**不承诺等同** |
| HarmonyOS NEXT | 显示端 | ArkTS `Web` 壳 | 全屏、常亮、离线 rawfile、应用内更新提示；自启/锁任务为能力缺口 |
| 桌面 Chromium | 双端 | 浏览器 | 开发与对照，不作门禁 |

### 1.3 命名与编号

| 项 | 取值 | 说明 |
|---|---|---|
| Android `applicationId` | `com.chadbi.thirdscreen` | **一经发布不可修改**；改动等于换应用，`IndexedDB` 与已配对身份全部丢失（原拟 `app.thirdscreen.screen`，2026-12-15 用户拍板统一到 `com.chadbi` 命名空间） |
| 鸿蒙 `bundleName` | `com.chadbi.thirdscreen` | 同上，需与 AGC 应用一致 |
| 应用名 | 第三块屏 | 与 `manifest.webmanifest` 的 `name` 一致 |
| App 版本 | 与 `package.json` / Worker `/health` 同一 semver | ROADMAP 第 9 节要求三处一致 |
| `versionName` | `1.2.0` | 展示与诊断用 |
| `versionCode` | `major*10000 + minor*100 + patch` | 例：`1.2.0` → `10200`；单调递增，禁止回退 |
| 内核构建标识 | 构建时注入 `git sha` + 构建时间 | 排查"同一个 App 不同内核"的唯一手段 |
| WebView 虚拟源 | Android：`https://localhost`（Capacitor 默认）；鸿蒙：固定虚拟域名 | **源不同则本地数据不同**，见 3.2 |

### 1.4 一致性红线

1. 原生层不得实现业务规则（评分、可见性、静默、Schema 校验一律留在内核）。
2. 原生能力统一从 `src/platform` 暴露；组件与渲染层不得出现 `Capacitor` / `@ohos.*` 判断。
3. 壳不得改写内核的本地数据（IndexedDB、快照）；壳只负责窗口、亮度、生命周期与资源加载。
4. 壳不得引入独立的网络请求或埋点；诊断数据只写本机。
5. 任何"为通过验收而在壳里兜一层"的实现（例如壳内自绘一个时钟保活）都视为破坏 B-05，评审直接拒绝。

---

## 2. Android：Capacitor 为默认方案

### 2.1 结论

**显示端 App 采用 Capacitor**，作为 M3 唯一 Android 打包方案，只维护这一套壳（D040 三选一 → 选 Capacitor）。

理由：

1. 复用现有 Web 内核与构建产物，`dist/` 直接作为 `webDir`，不产生第二套 UI 代码。
2. 常亮、全屏、屏幕固定、方向锁定、窗口级亮度、开机自启都能落在原生侧，这些恰是浏览器内最不可控的部分。
3. Web 资源随包内置，**弱网或断网首装即可用**，不依赖 Chrome、不依赖首屏下载。
4. 插件机制允许只写少量自研插件（锁任务、自启、亮度、渲染进程恢复），比自写 Activity 壳的可维护性高。
5. 官方提供 Android 构建与 Electron/iOS 之外的通用生命周期，后续做平板与鸿蒙之外的分发成本低。

### 2.2 工程结构

```
android/                              # Gradle 工程（由 cap add android 生成后纳入仓库）
  app/
    build.gradle                      # applicationId / 版本号换算 / ABI 分包 / release 签名
    src/main/
      AndroidManifest.xml             # 权限见 4.6
      java/com/chadbi/thirdscreen/
        MainActivity.java             # 窗口、沉浸式全屏、启动时锁任务、返回键
        ScreenShellPlugin.java        # 能力契约（2.5），插件名 ScreenShell
        ShellController.java          # 常亮 / 全屏 / 锁任务 / device owner 判定
        ShellSettings.java            # 开关持久化（本机 SharedPreferences）
        BootReceiver.java             # 开机自启
      res/xml/                        # 网络与备份策略
      assets/public/                  # 由 cap copy 从 dist 同步，禁止手工改
capacitor.config.ts                   # appId / appName / webDir / androidScheme
scripts/build-android.mjs             # 构建 + 体积统计 + 产物命名（不提交产物）
scripts/check-android-packaging.mjs   # appId / 版本换算 / ABI / 权限 / 备份校验
```

约束：

- `assets/public/` 是构建同步产物，**不入库**；入库的只有工程与脚本（沿用"不提交构建产物"）。
- `android/` 内的版本号由脚本从 `package.json` 写入，禁止手改 `build.gradle` 版本字段造成两处不一致。
- 只做一个 App、不加 flavor 分叉；角色由路由区分（显示端 `/display`，单机兜底入口见 D065），避免两套包同时维护。

### 2.3 构建产物

| 产物 | 用途 | 体积门禁 |
|---|---|---|
| `app-debug.apk` | 真机冒烟、内部验证 | 不作门禁 |
| `app-release.apk`（arm64-v8a） | 主力分发包 | **≤ 12 MB**（ROADMAP 3.2，签名后统计） |
| `app-release.apk`（armeabi-v7a） | 32 位旧机兜底 | ≤ 12 MB |
| 映射文件（`mapping.txt`）与符号表 | 崩溃定位 | 只留构建机与发布记录，不入库 |

构建命令（已脚本化）：

```bash
pnpm build:android            # = build + check:budget + cap copy + assembleRelease + 体积统计
pnpm build:android --debug    # debug 包，真机冒烟与 CI 用
pnpm check:android            # appId / 版本换算 / ABI / 权限 / 备份的契约校验
```

- 签名信息走环境变量（`ANDROID_KEYSTORE_PATH`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`）或未入库的 `android/keystore.properties`；**keystore 与口令不入仓库、不进日志**。没有签名材料时 `assembleRelease` 仍可产出未签名包。
- 构建脚本末尾必须打印：APK 体积与 SHA-256、`versionName` / `versionCode`、`git sha`；内核 gzip 体积由 `pnpm check:budget` 一并给出。

### 2.4 最低 Android 8 适配

| 项 | 要求 | 理由 |
|---|---|---|
| `minSdkVersion` | 26 | Android 8.0；`onRenderProcessGone`、`startLockTask` 均可用 |
| `targetSdkVersion` | 跟随当年渠道要求（M3 开工时确认） | 过低会被商店拒绝；过高需重新适配后台与通知限制 |
| WebView | 依赖系统 WebView；记录真机 UA 中的内核版本 | Android 8 上 WebView 可独立更新，但无 GMS 的国产 ROM 常停在旧内核 |
| 构建目标 | Vite `build.target = 'es2017'` | 与 ARCH 10.2 一致；禁用 `Array.prototype.at`、`structuredClone`、`Object.groupBy` |
| CSS | 保留 `@supports` 回退（`100dvh` → `100vh`、`min()/max()` → `calc`） | Android 8 的 WebView 版本跨度大 |
| JS API | 新 API 必须带探测与回退，探测逻辑放 `src/platform` | 禁止在白屏后才暴露不兼容 |
| 首屏资源 | 全部本地，零外链字体/CDN | 断网首装必须可用 |
| 兼容冒烟 | 每个发布候选必须在一台真实 Android 8 设备上跑：首屏、主题、图片、长列表、WebSocket | ARCH 10.2 的硬性冒烟项 |

### 2.5 原生能力契约

内核只通过一个桥取原生能力；桥不可用时全部走 Web 降级。建议契约（M3 实现，本文只定义）：

```ts
// src/platform/native.ts —— 仅此处可触碰原生对象
export type NativePlatform = 'none' | 'capacitor' | 'harmony'

export interface NativeBridge {
  platform: NativePlatform
  appVersion: string          // versionName
  appBuild: number            // versionCode
  coreBuild: string           // 内核 git sha + 构建时间
  keepAwake(on: boolean): Promise<'ok' | 'unsupported' | 'denied'>
  setImmersiveFullscreen(on: boolean): Promise<'ok' | 'unsupported'>
  setWindowBrightness(level: number): Promise<'ok' | 'unsupported'>  // 0–1，窗口级，不改系统设置
  enterKiosk(): Promise<'ok' | 'needs-owner' | 'unsupported'>
  exitKiosk(): Promise<'ok' | 'unsupported'>
  ensureAudioPermission(): Promise<'granted' | 'denied' | 'blocked'>  // 只在用户点录音时调用（D070）
  openAppSettings(): Promise<void>                                    // 权限被永久拒绝后的设置入口
  renderRecoveries: number    // 壳侧累计的渲染进程恢复次数，启动后用于补一条本机事件（D071）
}
```

- `platform === 'none'`（浏览器 PWA）时全部返回 `unsupported`，内核走 2.6 的 Web 降级列。
- 能力返回值必须能表达"降级原因"，UI 用一句人话告知（例：`needs-owner` → "锁任务需要专用设备模式"）。
- 现有 `src/platform/wake-lock.ts` 的 `useWakeLock` 保留为 PWA 路径；App 内优先走原生常亮，Web Wake Lock 作为二次兜底。

### 2.6 四项关键能力的取舍与降级

| 能力 | 首选实现 | 平台差异 | 降级路径（按顺序） | 失败判定 |
|---|---|---|---|---|
| **常亮** | 窗口 `FLAG_KEEP_SCREEN_ON` / Keep Awake 插件 | Android 8+ 均可用；可靠 | ① Web Wake Lock（已有 `useWakeLock`）② 引导用户改用 PWA + Fully Kiosk ③ 提示"系统不允许常亮"并记录 | 前台 5 分钟内出现熄屏即失败 |
| **全屏** | 沉浸式全屏（隐藏状态栏与导航栏）+ 方向锁定 | Android 8–9 用 legacy flags，10+ 用 `WindowInsetsController`；旧 ROM 手势区可能吞掉首次滑动 | ① 只隐藏状态栏、保留导航栏 ② 浏览器 + Fully Kiosk 全屏 | 出现地址栏 / 状态栏常驻即失败 |
| **开机自启** | `BOOT_COMPLETED` 广播启动界面 | **Android 8–9 稳定；10+ 受后台启动限制，普通应用常被拦**；国产 ROM 多需在系统"自启动管理"里手动放行；device owner 模式可豁免 | ① device owner 设备（专用机）② 引导用户把 App 加入自启动白名单 ③ 不关机 + 常亮（屏幕变暗而非熄屏） | 冷启动 60 秒后仍未进入屏端即失败；**仅对 8/9 与 device-owner 场景作硬门禁**（D059） |
| **锁任务（kiosk）** | `startLockTask()`（屏幕固定） | 无 device owner 时是"屏幕固定"：可被长按返回 + 多任务退出，重启后不保留；白名单化与持久化需 `adb shell dpm set-device-owner` 或设备初始化配置 | ① device owner 专用机（推荐给长期挂机场景）② 屏幕固定 + 隐藏退出入口 + 退出需长按 ③ Fully Kiosk | 普通返回手势能直接退出即未达标；**不强制 device owner**，硬门禁只要求返回手势不能直接退出（D058） |

补充约定：

- **亮度**：静默时段用窗口级亮度降到目标值（OLED 上比 CSS 遮罩更省电），不改系统亮度、不申请 `WRITE_SETTINGS`；不支持时回退现有 CSS 遮罩降亮。
- **渲染进程恢复**：`onRenderProcessGone` 时重建 WebView 并回到最后一次可用快照；恢复过程不得出现白屏超过 3 秒。**已实现（D071）**：壳侧销毁失效 WebView 并重建 Activity，恢复次数写本机；真机内存压力场景待测。
- **返回键**：屏端按返回键不退出 App；只在"退出 kiosk"确认后允许退出。
- **禁止**：为保活申请 `SYSTEM_ALERT_WINDOW` 悬浮窗、常驻通知轰炸、自建守护进程互相拉起。

### 2.7 TWA 作为备选与不选理由

| 维度 | TWA | Capacitor |
|---|---|---|
| 本质 | Chrome 自定义标签 + 全屏 | WebView + 原生插件 |
| 首装可用 | 需网络与 Chrome | 内置资源，离线可用 |
| 常亮 / 全屏 | 受 Chrome 与系统限制 | 原生保证 |
| 开机自启 | 不支持 | 支持 |
| 锁任务 | 不支持 | 支持（含 device owner 路径） |
| 旧机 Chrome 版本 | 不可控，直接决定能否运行 | 依赖系统 WebView，可通过包内置资源规避网络依赖 |
| 更新 | 即时（其实等同于 PWA） | 需发版 |

**不选 TWA 的理由**：它解决不了 M3 的核心诉求（常亮、自启、锁任务、离线首装），本质仍是"带外壳的浏览器"，等于把 PWA 的短板原样带进 App。TWA 只保留一个用途：控制端"像 App 一样安装"，而控制端在 M3 明确不打包（B-02），因此 M3 不投入 TWA。

**也不选自定义 WebView 壳**：省下的几 MB 不足以抵消长期维护 Activity 生命周期、权限、WebView 兼容与安全更新的成本（ARCH 9.2 第 4 条）。

---

## 3. 鸿蒙：ArkTS `Web` 壳

### 3.1 结论

- **HarmonyOS NEXT：ArkTS `Web` 壳**，复用全部 Web 内核，原生侧只做全屏、常亮、生命周期、离线资源与返回键。
- **HarmonyOS 4 及以下：沿用 Android APK 兼容层**，只做实测记录，不做专项开发。
- **不做原生重写**（B-06）：不写 ArkUI 版屏幕、不做双端业务分叉。

### 3.2 工程结构

```
harmony/                              # DevEco Studio 工程（Stage 模型）
  entry/src/main/ets/
    entryability/EntryAbility.ets     # 全屏 + 常亮 + 横竖屏 + 前台复原
    pages/Index.ets                   # Web 组件 + 返回键 + 单机入口 + 加载失败兜底
    native/Assets.ets                 # 虚拟源 → rawfile 映射（MIME / SPA 回退 / 404）
    native/Bridge.ets                  # 能力契约（与 2.5 同一形状）与能力说明文案
  entry/src/main/resources/rawfile/   # 由脚本从 dist 同步，禁止手工改
  build-profile.json5                 # bundleName / versionName / versionCode
scripts/build-harmony.mjs              # 构建 + 体积统计（不提交产物）
scripts/check-harmony-packaging.mjs    # bundleName / 版本换算 / 权限 / 虚拟源校验
```

细节见 [M3-harmony-shell.md](M3-harmony-shell.md)。

关键实现约定：

- **离线资源**：`dist/` 打进 `rawfile`，通过 `onInterceptRequest` 映射到一个**固定的虚拟 https 源**（例如 `https://appassets.local/`），而不是让页面跑在 `file://` 或随机路径下。
  - 原因：`IndexedDB`、ES module、Service Worker 都要求稳定源；源变化等于数据清空（见 1.3）。
  - 该虚拟源方案需真机验证 ArkWeb 的拦截行为，未验证前按"能力待测"记录。
- **不依赖 Service Worker 做离线**：离线一律靠 `rawfile` 内置资源；SW 若可用只作为二次加速（ARCH 9.4）。
- **Web 组件开关**：脚本执行、DOM Storage、文件访问、混合内容按最小必要开启；不开启任意外部域名导航。
- **返回键**：`onBackPress` 拦截，屏端不退出；退出仅在确认后允许。
- **窗口**：`@ohos.window` 设置布局全屏与常亮；静默亮度使用窗口亮度接口，不支持时回退 CSS 遮罩。

### 3.3 与 Android 的差异

| 维度 | Android（Capacitor） | 鸿蒙（ArkTS `Web` 壳） |
|---|---|---|
| 构建工具 | Gradle + Android SDK | DevEco Studio / hvigor + HarmonyOS SDK |
| 语言 | Java/Kotlin 薄壳 | ArkTS（声明式 UI + 少量原生调用） |
| 产物 | `.apk` | `.hap`（分发为 `.app` 包） |
| 签名 | keystore（`.jks`）+ 自签 | `.p12` 密钥库 + `.cer` 证书 + `.p7b` Profile（绑定包名与设备） |
| 内核 | 系统 WebView（Chromium） | ArkWeb（Chromium 派生，版本与行为有差异） |
| 离线 | 内置 `assets/public` + WebView 缓存 | 内置 `rawfile` + 拦截映射 |
| 常亮 | 窗口 flag | `setWindowKeepScreenOn` |
| 开机自启 | `BOOT_COMPLETED`（10+ 受限） | **无等价公开能力**（普通三方应用） |
| 锁任务 | `startLockTask` / device owner | **无公开等价能力** |
| 后台存活 | 前台服务 + 电池白名单引导 | 长时任务受限，需申请特定类型并通过审核 |
| 分发 | 侧载 / 商店 | AppGallery（需开发者资质） |
| CI | Linux runner 可构建 | 需 DevEco 环境，Linux 命令行构建支持**待确认** |

### 3.4 能力缺口与处理

| 缺口 | 影响 | 处理 |
|---|---|---|
| 开机自启不可用 | 旧设备断电重启后需人工打开 | 文档明示；引导"不关机 + 常亮"；不伪造"已自启"状态 |
| 锁任务不可用 | 无法阻止用户退出 | 降到"全屏 + 常亮"，退出后重进即可；不承诺 kiosk |
| 后台/长时任务受限 | 后台同步与心跳可能被挂起 | 前台可见时同步；切后台保留最后一帧，回前台补齐；不承诺后台实时 |
| ArkWeb 与 Chromium 差异 | `WebRTC` / `BroadcastChannel` / `IndexedDB` / SW 行为不一致 | 逐项真机验证；`WebRTC` 不可用则 P2P 关闭、回退 Cloud；`BroadcastChannel` 不可用则单机双标签页不承诺 |
| 无 GMS 生态 | 无法使用 Google 服务 | 本文本就不依赖 GMS；AI 走自家 Worker |

### 3.5 打包与签名前提

| 前提 | 说明 | 归属 |
|---|---|---|
| 华为开发者账号（实名） | 创建 AGC 应用、申请证书与 Profile | 产品 / 发布 |
| 发布证书与 Profile | `.cer` / `.p7b` 绑定 `bundleName`；调试 Profile 需登记设备 UDID | 发布 |
| HarmonyOS SDK 与 DevEco Studio | 指定 API 版本（以 M3 开工时 NEXT 主线为准） | 开发 |
| 构建机 | DevEco 主要支持 Windows / macOS；**Linux CI 能否命令行构建待确认** | 发布 |
| 上架材料 | 隐私政策、软著等按 AGC 最新要求（上架为可选项，见 D063） | 产品 |

约束：

- 调试证书与发布证书分离；发布证书与 Profile 不入库，走密钥托管。
- `bundleName` 一经发布不可改（同 1.3）。
- 鸿蒙包体积门禁 ≤ 15 MB（ROADMAP 3.2），统计口径为构建产物 `.hap`。

### 3.6 不做原生重写

不做的判断标准：**只要能力缺口能用"降级 + 明示"表达，就不引入原生实现**。以下三条都不做：

1. 用 ArkUI 重写组件渲染（会立刻产生两套 UI 与两套校验）。
2. 为鸿蒙单独做一套同步协议或存储格式。
3. 为补齐自启/锁任务去申请系统级或企业级特殊权限。

---

## 4. 安装、分发与更新

### 4.1 分发方式

| 渠道 | 用途 | 要求 | 是否验收前提 |
|---|---|---|---|
| 侧载（发布页 / GitHub Releases） | **主渠道** | APK + SHA-256 + 安装步骤 + 支持机型 | 是 |
| 内测直发（群 / 二维码） | 试用与回归 | 同主渠道，附版本号 | 是 |
| 应用市场（AppGallery 等） | 可选项 | 资质、软著、隐私政策、审核周期 | 否（D063：M3 只侧载） |
| Google Play | 不做 | 目标设备与政策成本不匹配 | 否 |

侧载安装说明必须包含：允许安装未知来源、安装后首次打开需授予哪些权限（默认零敏感权限）、如何开启自启动与常亮、如何退出 kiosk、数据只存本机且卸载即清空。

### 4.2 版本号策略

| 规则 | 内容 |
|---|---|
| 单一真源 | `package.json` 的 `version` 是唯一真源；App 与 Worker `/health` 跟随 |
| Android | `versionName` = semver；`versionCode` = `major*10000 + minor*100 + patch` |
| 鸿蒙 | `versionName` = semver；`versionCode` 同公式 |
| 单调递增 | 已发布版本不得复用或回退 `versionCode`；修复包必须 `patch + 1` |
| 内核标识 | 每次构建注入 `git sha` + 构建时间，用于区分"同版本号不同产物" |
| 兼容 | 内核与壳的兼容以"内核只依赖 2.5 契约"为界；壳升级不要求内核同步升级 |

### 4.3 内置离线壳

- `dist/` 全量打进安装包，**首屏零网络请求**；离线首启与在线首启走同一条渲染路径（沿用 D028 的本地"今天"兜底）。
- 应用壳（初始 JS+CSS gzip）门禁 ≤ 300 KB（ROADMAP 3.2 M3 列）；组件 renderer 继续懒加载，懒加载失败必须落到本块占位（C-05），不得整屏空白。
- 本地数据（`IndexedDB`、快照、私人内容）随应用数据目录保留，**覆盖安装不清空**；卸载即清空，文档必须写明。

### 4.4 热更新边界

| 类别 | 允许远程更新 | 说明 |
|---|---|---|
| 空间 / 屏文档 / 事件 / 主题令牌等数据 | 是 | 走既有 Transport 与 AI 链路，属于产品正常行为 |
| 组件 props 配置、模板、内容文案 | 是 | 属于数据，不改变可执行代码 |
| AI 生成的 Schema | 是 | 先过 zod 校验再渲染（架构红线 1） |
| 可执行代码（JS / WASM / HTML 模板替换） | **否** | 禁止静默替换内核代码：绕过商店审核、签名与安全边界，且旧机出问题无法回滚 |
| 原生壳能力变更 | 否 | 必须发版 |
| 图片等静态资源"内容包"（非可执行） | 否 | M3 不做，只做最低支持版本提示（D061）；M4 再评估 |

因此"更新"分三层：**数据即时**（无需安装）／**内核随发版**（内置资源）／**壳随发版**（原生能力）。App 启动时只做一件事：比对远端声明的**最低支持版本**，过低则提示"需要更新才能继续使用云端同步"，并给出下载入口，**不自动下载安装包**（Android 侧可由用户点击安装，鸿蒙需经应用市场或用户手动安装）。

### 4.5 升级不丢数据与回滚

| 场景 | 结果要求 | 保障手段 |
|---|---|---|
| 覆盖安装（同签名、versionCode 递增） | 空间、成员、屏文档、本地内容、主题全部保留 | 固定 `applicationId` / `bundleName` / 签名；内核文档带 `schemaVersion` 并做前向迁移 |
| 升级后首次启动 | 不白屏；迁移失败回退到上一可用文档 | 迁移前写快照；迁移异常进入只读兜底 |
| 签名不一致 | 系统拒绝覆盖安装 | 文档强调 keystore 长期唯一；禁止换签名重签同名包 |
| 回退到旧版本 | Android 默认不允许降级安装 | 保留上一版 APK，但**降级需卸载（丢本机数据）**；正式回滚做法是发一个 `versionCode` 更高的回滚包 |
| 卸载重装 | 本机数据全部丢失（含私人内容） | 文档明示；云端公共数据可通过重新配对恢复 |

### 4.6 权限清单

| 级别 | 权限 | 用途 | 备注 |
|---|---|---|---|
| 必需 | `INTERNET`、`ACCESS_NETWORK_STATE` | 云端同步与网络状态 | 无网也需保留（判定离线） |
| 必需 | `WAKE_LOCK` | 常亮与前台服务 | 仅显示端使用 |
| 可选 | `RECEIVE_BOOT_COMPLETED` | 开机自启 | 用户可不开；不申请即无自启 |
| 可选 | `FOREGROUND_SERVICE`（及通知） | 长时挂机与恢复 | Android 13+ 需通知权限，用户可拒 |
| 按组件 | `RECORD_AUDIO` | 语音便签录制 | 仅在使用语音组件时于运行时申请；不后台录音（D044 / D070） |
| 按组件 | `MODIFY_AUDIO_SETTINGS` | WebView `getUserMedia` 的音频校验 | 普通权限，无弹窗、不涉及隐私数据；不声明会让录音请求整组被拒（D070） |
| 禁止 | `CAMERA`、通讯录、定位、短信、通话、`QUERY_ALL_PACKAGES` | — | 与产品能力无关，一律不申请 |

约束：

- `android:allowBackup` 设为 `false`：本机可能存有私人内容，不参与系统云备份（D043）。覆盖安装不受影响。
- 语音未录制的用户，App 内不应出现任何麦克风使用痕迹（M2-01 / D044）。

### 4.7 不做 iOS

按 D038：不产出 iOS 工程、不写 TestFlight / App Store 流程、不在安装文档出现 iOS 入口。控制端在 iOS 上仅"能用浏览器打开"这一自然结果，不承诺、不测试。

---

## 5. 旧机运行限制与监测

### 5.1 低内存（2GB 基准机）

| 限制 | 影响 | 应对 |
|---|---|---|
| JS 堆上限 | WebView 渲染进程被系统回收 → 白屏 | 堆 ≤ 160 MB（ROADMAP 3.2）；`onTrimMemory` / 页面隐藏时释放非当前组件资源与图片 `objectURL` |
| 大图解码 | 相册 20 张原图直接解码会 OOM | 只存缩略图引用 + 单图最大边限制；原图不进入 `ScreenDoc`（D043 / M2-03） |
| DOM 规模 | 节点过多导致滚动与重排变慢 | 单屏 ≤ 1,200 节点；长列表窗口化 |
| 多定时器 | 唤醒过多导致掉帧与耗电 | 单一 `clockSource`；组件不自建全局定时器（C-04 / ARCH 10.2） |
| 动画 | 旧 GPU 掉帧 | 同屏动画 ≤ 2；`perfTier=low` 全关（C-09） |

### 5.2 低存储

| 限制 | 影响 | 应对 |
|---|---|---|
| `IndexedDB` 配额 | 写入失败 → 内容丢失 | 写前用 `navigator.storage.estimate()` 预检；剩余低于安全阈值时进入"只读 + 提示清理" |
| 相册与语音 | 大量本地媒体撑爆存储 | 容量上限与时长上限，导入时就地降采样/截断（M2-03） |
| 清理顺序 | 乱删会丢用户内容 | 按 `asset → cache → old ops` 顺序清理（ARCH 8.4），先缩略图缓存，后历史操作 |
| 安装包 | 低存储设备装不下 | APK ≤ 12 MB、HAP ≤ 15 MB；安装前提示剩余空间 |

### 5.3 弱网

| 场景 | 要求 | 手段 |
|---|---|---|
| 完全断网 | 保留最后一帧，不空白、不报错弹窗 | 内置资源 + 本地快照；离线标识由 `DisplayShell` 统一呈现 |
| 弱网（4G 模拟：10/3 Mbps、RTT 100 ms） | 首屏仍 ≤ 2.5 s（本地资源为主） | 首屏零外链；同步在首屏后异步进行 |
| 心跳失败 | 5 秒内进入降级态 | 沿用连续 3 次心跳失败降级（TESTING 第 6 节） |
| 恢复 | 自动补齐、不重复、不复活已删内容 | 既有 op 重放与字段级 LWW（D046 / D055） |
| P2P | 同 WiFi 已配对端可直连；鸿蒙不支持则回退 Cloud | D036 与 3.4 的缺口表 |

### 5.4 长时间常亮（烧屏、温升、电池）

| 风险 | 表现 | 应对 |
|---|---|---|
| OLED 烧屏 | 固定时钟/边框留下残影 | 以降低亮度为主；静默时段亮度降到目标值；**像素位移不默认开启**（D064），如需开启必须走设计确认，且只能用令牌级偏移，不得引入自由定位 |
| 温升 | 边充边亮导致电池鼓包、降频 | 记录电池温度（`BatteryManager` 温度字段）；超过阈值提示移出充电或降亮度；不承诺主动散热 |
| 电池长期充放电 | 长期满电加速老化 | 电量 ≥ 95% 且常亮时给出一次性提示（可关闭），不改系统充电策略 |
| 长期运行内存回升 | 缓慢上涨后崩溃 | 24 h 内存增长 ≤ 12%；72 h ≤ 15%（M3 预演，见 6.1） |
| 屏幕寿命与遮挡 | 状态栏闪烁 | 沉浸式全屏常驻，避免系统栏反复出现 |

### 5.5 监测项与探针

原则：**只在本机采集与展示，不上传**（B-08 / D034）。M3 需要把这些指标纳入本机诊断面板，可手动导出纯文本（不含留言内容、不含成员姓名、不含私人媒体）。

| 指标 | 采集点 | 采样频率 | 用途 |
|---|---|---|---|
| 首屏可交互耗时 | `performance.mark('screen-interactive')` | 每次启动 | 冷启 / 二次启动门禁 |
| 长任务 | `PerformanceObserver('longtask')` | 持续 | 首屏后 0 个 > 200 ms |
| 帧率 | `requestAnimationFrame` 采样 | 10 分钟一段 | 静止 ≥ 30 fps / 轮播 ≥ 24 fps |
| JS 堆 | `performance.memory`（不可用时用壳侧内存） | 每 5 分钟 | 堆上限与增长率 |
| DOM 节点 | 渲染完成后计数 | 每屏切换 | 单屏 ≤ 1,200 |
| 存储用量 | `navigator.storage.estimate()` | 每小时 + 写入前 | 触发清理与只读 |
| 网络状态 | 既有 `watchNetwork` | 事件驱动 | 降级与恢复判定 |
| 心跳与传输状态 | `Transport.status()` | 既有心跳 | 降级态时长统计 |
| 电池与温度 | `getBattery()`（Web）/ `BatteryManager`（壳） | 每 10 分钟 | 耗电与温升 |
| 渲染进程恢复次数 | 壳侧计数 | 事件驱动 | 白屏与 OOM 诊断 |
| 错误计数 | 既有本地环形日志 | 事件驱动 | 排查，不记录内容 |

### 5.6 降级总表

| 触发条件 | 降级行为 | 不得改变 |
|---|---|---|
| `perfTier=low`（任一命中：内存 ≤ 2GB / CPU ≤ 4 核 / 省流量 / 3G 及以下 / 电量 ≤ 20%） | 关闭动效与轮播，静态呈现首个可见内容 | 信息层级、字号下限、对比度 |
| 原生常亮不可用 | Wake Lock → 提示改用 Fully Kiosk | 常亮与否的可感知状态（必须告知） |
| 锁任务不可用 | 屏幕固定 → 全屏 | 退出需确认 |
| 无网 | 最后一帧 + 本地数据 | 不空白、不弹窗 |
| 存储不足 | 只读 + 清理入口 | 不丢已有内容 |
| 渲染进程被回收 | 恢复快照 | 恢复 ≤ 3 s，不白屏 |

---

## 6. M3 性能验收表

### 6.1 门禁表

测量环境：Android 8 / 4 核 / 2GB / 720×1280 / 系统 WebView；网络 4G 模拟（下行 10 Mbps / 上行 3 Mbps / RTT 100 ms）；亮度 50%；设备插电常亮。桌面数据只作参考，不作判定。

| ID | 指标 | M3 门槛 | 测量方法 | 判定 |
|---|---|---|---|---|
| P-01 | App 冷启动（点图标 → 首屏可交互，离线） | ≤ 2.5 s | `performance.mark('screen-interactive')` + 壳侧启动打点，5 次取中位数 | 门禁 |
| P-02 | 二次启动（进程存活 / 页面恢复） | ≤ 1.2 s | 同上，杀进程后二次打开 | 门禁 |
| P-03 | 应用壳体积（初始 JS+CSS，gzip） | ≤ 300 KB | `pnpm build` + `check:budget`，按 initial chunk 统计（`gzip -9`） | 门禁 |
| P-04 | 单组件 chunk（gzip） | ≤ 30 KB | 懒加载 chunk 单独统计 | 门禁 |
| P-05 | 静止帧率 | ≥ 30 fps（10 分钟均值） | `requestAnimationFrame` 采样 | 门禁 |
| P-06 | 轮播 / 换屏帧率 | ≥ 24 fps | 轮播与切换过程连续采样 | 门禁 |
| P-07 | 首屏长任务 | 0 个 > 200 ms | `PerformanceObserver('longtask')` | 门禁 |
| P-08 | 显示端 JS 堆 | ≤ 160 MB | 每 5 分钟采样，取 24 h 峰值 | 门禁 |
| P-09 | **24 h 内存增长** | ≤ 12% | 长稳前后堆快照对比 | 门禁 |
| P-10 | **72 h 内存增长** | ≤ 15%（超过 20% 视为阻塞） | 同上，72 h 连续运行 | **M3 预演**：正式门禁在 M4，口径见 `ROADMAP.md` 3.2 的 72 h 注 |
| P-11 | 2 h 常亮耗电 | ≤ 30%（4000 mAh） | 系统电量统计，50% 亮度 + WiFi 常亮 | 门禁 |
| P-12 | 24 h 常亮稳定性 | 无崩溃、无白屏、无自动重载 | 自动心跳 + 定时截图 + 壳侧恢复计数 | 门禁 |
| P-13 | APK 体积 | ≤ 12 MB（单架构，签名后） | 构建脚本统计 | 门禁 |
| P-14 | 鸿蒙包体积（`.hap`） | ≤ 15 MB | 构建产物统计 | 门禁 |
| P-15 | 单屏 DOM 节点 | ≤ 1,200 | DevTools / 壳侧计数 | 门禁 |
| P-16 | 离线首启 | 与 P-01 同值（不因断网劣化） | 飞行模式冷启动 | 门禁 |
| P-17 | 覆盖安装后数据完整性 | 空间 / 成员 / 屏文档 / 本地内容 / 主题 100% 保留 | 人工核对清单 | 门禁 |
| P-18 | 渲染进程恢复耗时 | 白屏 ≤ 3 s 后回到可用画面 | 壳侧计数 + 录屏 | 门禁 |
| P-19 | 24 h 常亮电池温度 | ≤ 42 °C（记录，超阈值需定位） | 系统电池温度 | 观测 |

> 未达门槛不得声称"完成"；未实测标"待测"。预算调整必须写明理由并同步 `ROADMAP.md` 3.2。

### 6.2 设备矩阵与记录格式

| 档位 | 设备要求 | 承载 | 必测项 |
|---|---|---|---|
| D1 基准旧机 | Android 8，2GB，720×1280 | Capacitor APK | P-01～P-13、P-15～P-19 |
| D2 中端 | Android 10 | Capacitor APK | 全能力 + P-12 |
| D3 新机 | Android 14 | Capacitor APK | 权限、通知、自启限制实测 |
| D4 鸿蒙兼容层 | HarmonyOS 4 及以下 | Android APK | 首屏、常亮、WebView 内核版本、同步 |
| D5 鸿蒙 NEXT | HarmonyOS NEXT 真机 | ArkTS HAP | 首屏、常亮、离线、同步、P-14、缺口复测 |
| D6 桌面 | Chrome 最新 | 浏览器 | 对照与调试，不作门禁 |
| 视口 | 720×1280 / 1280×720 / 1024×768 | — | 布局不溢出 |

每台设备必须记录：型号、系统版本、WebView/ArkWeb 版本、App 版本与内核 `git sha`、安装方式、逐项结果（通过 / 失败 / 待测）、异常现象与截图。缺任一项即视为未完成该设备验收。

### 6.3 判定规则

1. 门禁项全部"通过"才算 M3 性能验收通过；任一"失败"需修复或走第 10 节拍板降低承诺。
2. "待测"只能在设备不可得的项上出现，且必须在 `docs/RELEASE.md` 的已知问题中列明。
3. 性能报告与设备记录不提交大文件到仓库，只提交结论表与可复现步骤。

---

## 7. 依赖与外部条件

| 依赖 | 具体内容 | 缺失后果 | 归属 | 状态 |
|---|---|---|---|---|
| Android 签名密钥 | `.jks` + 别名 + 口令，长期唯一、离线备份与口令托管；有效期需覆盖商店的长期要求（参考：至少到 2033 年之后，以渠道最新规则为准） | 丢失则无法覆盖升级，只能换包名（等于新应用、用户数据全丢） | 发布 | 待准备 |
| Android SDK / JDK / Gradle | 与 `targetSdkVersion` 对应版本；CI 与本地一致 | 构建不可复现 | 开发 | 待确认 |
| Capacitor 主版本 | M3 开工时锁定最新稳定版，升级需单独 PR | 版本漂移导致插件不兼容 | 开发 | 待锁定 |
| 鸿蒙开发者账号 | 实名、AGC 应用、发布证书与 Profile | 无法签名出可安装 HAP | 产品 / 发布 | 待准备 |
| 鸿蒙构建机 | Windows / macOS + DevEco Studio + SDK；Linux 命令行构建待确认 | CI 无法产出 HAP，只能人工构建 | 发布 | 待确认 |
| 真机设备池 | D1～D5 各至少一台 + 充电器与支架 | 门禁无法执行，只能标"待测" | 测试 | 待准备 |
| 内网/外网环境 | 可访问 Worker 域名与 AI 代理；一台可断网的路由 | 弱网与断网场景无法验证 | 测试 | 待准备 |
| 应用市场资质（可选） | 软著、隐私政策、实名（按渠道要求） | 只能侧载 | 产品 | 待定（D063：M3 不需要） |
| 分发承载 | 发布页或 Releases（APK + SHA-256） | 用户无法安全获取安装包 | 发布 | 待搭建 |

明确不在本文承诺的外部条件：**任何应用市场审核通过时间**、**鸿蒙系统级自启/锁任务授权**、**Google Play 上架**。

---

## 8. 测试分工：CI 可做 vs 必须真机

### 8.1 CI 可完成（脚本化、可重复）

| 项 | 手段 |
|---|---|
| 内核质量 | `pnpm lint` / `typecheck` / `test` / `build` / `check:budget` |
| 包体门禁 | 初始 chunk、懒加载 chunk、总传输量统计（P-03 / P-04） |
| PWA 物料 | manifest 解析、图标尺寸检查（已有单测） |
| Android 编译 | `assembleDebug`；`assembleRelease` 仅在 tag 构建且注入签名 secret |
| Android 静态检查 | Android Lint、权限清单比对（禁止权限出现即失败） |
| 版本一致性 | `package.json` / `build.gradle` / `build-profile.json5` 三处一致校验 |
| 单测覆盖 | 能力契约的纯函数部分（降级判定、版本号映射、迁移函数） |

### 8.2 必须真机执行（CI 无法替代）

| 项 | 原因 |
|---|---|
| 常亮、全屏、退出行为 | 依赖系统窗口与 ROM 手势 |
| 开机自启 | 依赖 ROM 自启动策略与后台启动限制，模拟器不可信 |
| 锁任务 / device owner | 需设备初始化与 ADB 激活 |
| 渲染进程回收与恢复 | 需真实内存压力触发 |
| 24 h / 72 h 长稳 | 时间与真实功耗 |
| 耗电与温度（P-11 / P-19） | 需真实电池 |
| 帧率（P-05 / P-06） | 模拟器性能不代表旧机 |
| 覆盖安装升级（P-17） | 需真实签名与安装器 |
| 弱网 / 断网 / 弱网恢复 | 需真实网络切换 |
| P2P 双机 | 需同 WiFi 真实设备（D036） |
| 鸿蒙全部能力与签名 | 需 DevEco + 华为账号 + UDID 登记 |
| 应用市场审核 | 人工与平台流程 |

### 8.3 缺陷分级

沿用 `TESTING.md` 第 7 节；M3 增补两条判定：**白屏 / 无法退出 kiosk / 升级丢数据**一律 P0；**常亮或自启在基准机上失效**按 P1，且必须同步第 10 节的能力口径。

---

## 9. 落地顺序与交付物

建议按 PR 拆分，每个 PR 可独立回滚：

1. **P1 契约**：`src/platform` 能力契约 + 降级判定纯函数 + 单测（本文 2.5、5.6）。
2. **P2 Android 壳**：工程入库、构建脚本、版本号注入、权限清单校验。
3. **P3 四项能力**：常亮、全屏、自启、屏幕固定；每项含失败态文案。
4. **P4 稳定性**：渲染进程恢复、崩溃后恢复、诊断面板（监测项）。
5. **P5 鸿蒙壳**：工程入库、虚拟源离线加载、常亮与全屏、缺口文案。
6. **P6 分发与文档**：签名与发布流程、安装说明、`RELEASE.md` 更新、设备矩阵记录表。

M3 交付物清单（对应 ROADMAP 6.2 / 6.3）：

- [ ] 显示端 APK 可在 Android 8 安装并全屏进入屏端，无地址栏。
- [ ] 常亮、开机自启、屏幕固定在基准机与 device-owner 两种配置下如实生效或不生效（不得伪装）。
- [ ] 断网首装可用，最后一帧保留，恢复后补齐。
- [ ] 覆盖安装不丢空间、成员、内容与主题。
- [ ] 权限清单不含摄像头与常驻麦克风；语音仅在用户主动触发时申请与录制。
- [ ] 鸿蒙 NEXT 真机可运行，核心组件、模板、同步、离线可用；能力缺口如实记录。
- [ ] P-01～P-18 全部门禁项有实测记录，未测项标"待测"。
- [ ] 打包方案与能力口径的决策已写入 `DECISIONS.md`（D056–D065，Q006 / Q007 已关闭）。
- [ ] 安装、升级、签名、回滚步骤文档化，他人可按文档复现。

---

## 10. 开放问题与拍板结果

十项已于 2026-12-15 全部 **按推荐拍板**，且已转为正式决策写入 `DECISIONS.md`。本节保留问题原文与结论，便于回溯"为什么这么定"。

| 原问题 | 结论 | 正式决策 |
|---|---|---|
| Q006 Android 打包方案三选一 | **Capacitor**（本文第 2 节）；TWA 仅控制端轻装备选，M3 不投入 | D056 |
| Q007 鸿蒙适配路径 | **ArkTS `Web` 壳**；HarmonyOS 4 用 APK 兼容层；不做原生重写 | D057 |
| Q014 锁任务是否要求 device owner | **不强制**：默认屏幕固定，device owner 为推荐配置；硬门禁只要求"普通返回手势不能直接退出" | D058 |
| Q015 开机自启在 Android 10+ 的门禁口径 | **只在 Android 8/9 与 device-owner 场景作硬门禁**；10+ 记"尽力而为 + 白名单引导" | D059 |
| Q016 APK ABI 策略 | **arm64-v8a 主包 + armeabi-v7a 兜底包**，体积门禁按单架构分别统计 12 MB | D060 |
| Q017 是否允许非可执行"内容包"热更新 | **M3 不做**，只做最低支持版本提示；M4 再评估 | D061 |
| Q018 鸿蒙 NEXT 是否与 Android 同期封版 | **同期验证、Android 先封版**；鸿蒙不阻塞 Android 发布 | D062 |
| Q019 是否上架应用市场 | **M3 只侧载**，上架为可选项、不进验收 | D063 |
| Q020 防烧屏是否引入像素位移 | **不默认开启**；仅降亮度与低频主题轮换，位移需设计确认且不破坏布局令牌 | D064 |
| Q021 App 内是否保留单机入口 | **保留一个设置入口打开控制端**，仅用于单机兜底；控制端主路径仍是浏览器 PWA | D065 |

后续若要推翻任一条，按 `DECISIONS.md` 规则把旧决策标为「已废弃」并注明替代项，同时同步本文与 `ROADMAP.md`。

---

## 11. 与现有文档的差异登记

| 编号 | 位置 | 差异 | 处理 | 状态 |
|---|---|---|---|---|
| X-01 | `ARCHITECTURE-V2.md` 9.3 vs `ROADMAP.md` 3.2 | APK 体积一处 ≤ 8 MB、一处 ≤ 12 MB | 统一为 **≤ 12 MB**（8 MB 只作期望值）；ARCH 9.3 与 ROADMAP 3.2 均已改 | 已解决 |
| X-02 | `ARCHITECTURE-V2.md` 9.3 | 原文易被读成允许下载可执行代码 | ARCH 9.3 改为"只比对最低支持版本、不下载可执行内容"，与本文 4.4 一致 | 已解决 |
| X-03 | `ARCHITECTURE-V2.md` 9.5 / `TESTING.md` 第 4 节 | 残留 iOS 安装引导与测试行 | 两处 iOS 行已删除；TESTING 注明按 D038 不测不修 | 已解决 |
| X-04 | `DECISIONS.md` vs `ARCHITECTURE-V2.md` 文末 | 拟议决策 D045–D053 与正式决策 D045–D065 撞车 | ARCH 文末改为 `A01–A09`，并注明正式编号唯一在 `DECISIONS.md`；打包项指向 D056 / D057 | 已解决 |
| X-05 | `ROADMAP.md` 3.2 | 72 h 内存增长仅在 M4 列 | ROADMAP 3.2 增注：M3 以 24 h 为门禁、72 h ≤ 15% 为预演（超 20% 才阻塞）；本文 P-10 与之一致 | 已解决 |
| X-06 | `ROADMAP.md` 6.2 | "开机自启生效"未区分系统版本 | ROADMAP 6.2 按 D058 / D059 拆分自启与锁任务口径 | 已解决 |

---

## 12. 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-15 | 创建；确定 Capacitor 为 Android 默认方案、鸿蒙 ArkTS `Web` 壳、安装与更新边界、旧机监测项与 M3 性能验收表，登记 10 项开放问题与 6 处文档差异 |
| 2026-12-15 | 十项开放问题按推荐拍板，转为决策 D056–D065；APK 门禁统一 12 MB、72 h 内存归属写清、ARCH / TESTING 去掉 iOS 行、ARCH 拟议决策编号改为 A01–A09，6 处差异全部关闭 |
| 2026-12-15 | 落地 Android 壳：`applicationId` 改为用户确认的 `com.chadbi.thirdscreen`；2.2 工程结构与 2.3 构建命令按实际实现更新（`scripts/build-android.mjs`、`scripts/check-android-packaging.mjs`）；CI 增 android job（JDK 21 / Node 22，理由见该 job 注释）；Capacitor 锁 8.7.1（compileSdk 36），因为 9.x 的 androidx 依赖要求 compileSdk 37 而 SDK 仓库最高只有 36 |
| 2026-12-15 | 落地鸿蒙壳：`harmony/` Stage 工程（固定虚拟源 `https://appassets.local` + rawfile 离线内核、全屏 / 常亮 / auto_rotation、返回键与单机入口）；3.2 结构与脚本按实际实现更新；未在 DevEco 编译验证，详见 [M3-harmony-shell.md](M3-harmony-shell.md) |
