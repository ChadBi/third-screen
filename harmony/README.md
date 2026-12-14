# 第三块屏 · HarmonyOS NEXT 显示端壳

> **未在 DevEco 编译验证**：本工程的代码与配置按 HarmonyOS NEXT Stage 模型与 ArkWeb 官方 API 编写，
> 但开发沙箱里没有 DevEco Studio / HarmonyOS SDK，也没有真机，**没有编译过、没有上过机**。
> 首次在 DevEco 里打开时可能需要按本机 SDK 版本微调 `compatibleSdkVersion` 与 `hvigor` 版本。
> 验证清单见 [docs/specs/M3-harmony-shell.md](../../docs/specs/M3-harmony-shell.md)。

壳只做窗口与资源加载：全屏、常亮、横竖屏、返回键、离线内核与单机入口。
布局、Schema 校验、可见性、同步全在 `dist` 里的 Web 内核（`src/`），本目录**不含任何业务逻辑**，也没有改动 web / Android 工程（M3 规格 1.4 / B-05）。

## 1. 它怎么跑起来

```
EntryAbility（窗口：沉浸全屏 + 常亮 + auto_rotation）
  └── pages/Index.ets
        ├── Web({ src: 'https://appassets.local/display' })
        ├── onInterceptRequest → native/Assets.ets 把虚拟源请求映射到 rawfile/web/
        ├── 左上角 ··· 菜单 → 单机控制端 / 重新加载 / 能力说明
        └── onBackPress → 不退出应用
```

- **离线内核**：`dist` 由 `pnpm build:harmony --sync` 同步进 `entry/src/main/resources/rawfile/web/`，首屏零网络请求。
- **固定虚拟源**：`https://appassets.local`。`IndexedDB`、ES module 都按源隔离，源一变本机数据就等于清空，所以不用 `file://`，也不用随机路径。
- **SPA 路由**：`/display` 与 `/` 这种没有扩展名的路径一律回 `index.html`，刷新不会 404；有扩展名的按静态资源取，取不到回 404（不整屏白屏）。
- **单机入口**：左上角 `···` → 「打开单机控制端」加载同一个虚拟源的 `/`，复用内核自带的控制端（D065）。控制端主路径仍是手机浏览器，这里只是没第二块屏时的兜底。
- **Service Worker 不随包**：`sw.js` 在同步时剔除。离线靠 rawfile，SW 只会把旧内核缓存住，升级 HAP 后看不到新版本。

## 2. 前置条件

| 项 | 要求 |
|---|---|
| DevEco Studio | 5.0 及以上（HarmonyOS NEXT 主线版本） |
| HarmonyOS SDK | API 12（`compatibleSdkVersion: "5.0.0(12)"`，以本机 SDK 为准） |
| 华为开发者账号 | 实名；自动签名需要登录，真机调试需登记设备 UDID |
| Node / pnpm | 与仓库其余部分一致（Node 20+，`pnpm install` 已装好） |
| 真机 | HarmonyOS NEXT 手机 / 平板一台（模拟器不能替代 ArkWeb 行为验证） |

## 3. 打开与运行

```bash
# 1. 构建内核并同步进 rawfile（不产出 HAP，不需要 DevEco）
pnpm install
pnpm build:harmony --sync

# 2. 契约自检（bundleName / 版本换算 / 权限 / 虚拟源 / 常亮全屏 / 签名材料）
pnpm check:harmony
```

1. DevEco Studio → **Open** → 选仓库里的 `harmony/` 目录（不是仓库根目录）。
2. 等 **Sync** 完成。首次打开会补齐 `hvigorw` / `.hvigor` / `oh_modules`（都在 `.gitignore` 里，不入库）。
3. 签名：**File > Project Structure > Signing Configs** → 勾选 *Automatically generate signature*（登录华为账号）→ 选设备后 Run。
4. 装到真机后默认直接进屏端，没有地址栏，状态栏与导航栏隐藏。

改了 web 侧代码后必须重新 `pnpm build:harmony --sync`，DevEco 只认 `rawfile/web/` 里的那份内核。

## 4. 签名与打包 HAP（证书不入库）

**自动签名（推荐给个人调试）**：DevEco 登录华为账号后自动生成 `.p12` / `.cer` / `.p7b`，写入本机默认目录（`~/.ohos/config`），`harmony/build-profile.json5` 里会出现 `signingConfigs` 条目 —— 这一条**不要提交**。

**手动签名（团队 / 发布）**：

1. AGC 创建应用，`bundleName` 填 `com.chadbi.thirdscreen`（与 Android `applicationId` 同名，**一经发布不可改**，改了等于换应用，本机 IndexedDB 与配对身份全丢）。
2. 生成密钥与 CSR → 申请发布证书 `.cer` → 申请 Profile `.p7b`（调试 Profile 需登记设备 UDID）。
3. 把 `.p12` / `.cer` / `.p7b` 放在仓库外的目录（例如 `~/harmony-signing/`），在 DevEco 的 Signing Configs 里按绝对路径引用。
4. 仓库已忽略 `*.p12` / `*.cer` / `*.p7b` / `*.csr`，`pnpm check:harmony` 也会在发现这类文件时直接失败。

**打包**：DevEco → **Build > Build Hap(s) / App(s) > Build Hap(s)**，产物在
`harmony/entry/build/default/outputs/default/entry-default-signed.hap`，门禁 **≤ 15 MB**（M3 规格 6.1 P-14）。

**命令行**（本机有 DevEco / hvigor 时）：

```bash
HARMONY_HVIGOR=/path/to/hvigorw pnpm build:harmony   # 构建内核 + 同步 + assembleHap + 体积统计
```

没有 `hvigorw` 时脚本只会同步内核并打印 DevEco 步骤后退出非 0：**不假装构建成功**。Linux 上能否命令行构建 HAP 未确认（M3 规格 3.5）。

## 5. 能力矩阵

| 能力 | 本壳 | 实现 | 降级 / 限制 |
|---|---|---|---|
| 沉浸全屏 | 支持 | `setWindowLayoutFullScreen(true)` + `setWindowSystemBarEnable([])` | 边缘上滑会临时唤出系统栏；不做"防误触"自绘遮挡 |
| 常亮 | 支持 | `setWindowKeepScreenOn(true)`，前台常开 | 系统省电策略极端情况下仍可能压暗，回前台由 `EntryAbility.onForeground` 补一次 |
| 横竖屏自适应 | 支持 | `module.json5` 的 `orientation: auto_rotation` + `setPreferredOrientation(AUTO_ROTATION)` | 不做方向锁定；布局由内核按视口自适应 |
| 离线首屏 | 支持 | `dist` 打进 `rawfile`，固定虚拟源拦截 | 无需网络；Worker 不可达时按内核既有逻辑进单机模式 |
| 单机入口 | 支持 | 左上角 `···` → 加载 `/` | 只是兜底；控制端主路径仍是手机浏览器 |
| 语音便签录音 | 支持（待真机验证） | `onPermissionRequest` 只放行 `MICROPHONE`，运行时申请 | 用户拒绝后不再追问；不后台录音 |
| 屏幕固定 / 锁任务（kiosk） | **不支持** | — | HarmonyOS NEXT 未对第三方应用开放等价能力；不伪造状态，壳里如实写"不支持" |
| 开机自启 | **不支持** | — | 无公开等价能力；断电重启需人工点开应用，长期挂机建议不关机 + 常亮 |
| 后台保活 / 长时任务 | **不支持** | — | 不申请 `KEEP_BACKGROUND_RUNNING`；切后台保留最后一帧，回前台补齐，不承诺后台实时同步 |
| 窗口级调亮度（静默时段） | 未接 | — | 静默时段仍走内核 CSS 遮罩降亮 |
| 渲染进程被回收后恢复 | 未做 | — | ArkWeb 自身会重建渲染进程；未做壳侧计数与诊断，M3 记为待补 |

## 6. 已知未验证项（首次上机请逐项确认）

1. `onInterceptRequest` 对**主框架** `https://appassets.local/display` 的拦截是否在真机上生效（若失效会看到第 1 屏错误页而不是白屏，点「重试」或回到 DevEco 日志）。
2. `setResponseData(ArrayBuffer)` 对 HTML / JS / CSS / 图片各类资源的编码是否正确（尤其中文与 emoji）。
3. `setWindowSystemBarEnable([])` 与 `setWindowLayoutFullScreen(true)` 在 NEXT 各版本上的实际表现（是否残留状态栏）。
4. `IndexedDB` / `localStorage` 在固定虚拟源下是否可用、覆盖安装后是否保留。
5. ArkWeb 是否支持 `WebRTC`（不支持则内核回退云端，P2P 关闭）；`BroadcastChannel` 同源双入口是否可用。
6. `getUserMedia` 与麦克风运行时授权链路。
7. HAP 体积（P-14）与首屏耗时（P-01 / P-16）在旧鸿蒙设备上的实测值。
8. DevEco 打开后 `compatibleSdkVersion` / `hvigor` 版本是否需要按本机 SDK 调整。

## 7. 调试

- 壳里已开 `WebviewController.setWebDebuggingAccess(true)`，DevEco 的 **DevTools** 可以连 ArkWeb 看控制台与网络；壳不上报任何数据。
- 内核日志仍走本机环形日志（屏端设置里的「最近记录」），不联网。
- 原生日志 TAG `ThirdScreenShell`，看 `hilog` 可确认窗口能力是否设置成功。

## 8. 明确不做

- 不用 ArkUI 重写屏幕、不为鸿蒙另做一套存储或同步协议（M3 规格 3.6）。
- 不申请摄像头、定位、通讯录、短信、后台保活等与产品无关的权限。
- 不做 iOS，不做应用市场上架（M3 只侧载，D063）。
