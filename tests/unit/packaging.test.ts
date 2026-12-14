/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ensureMicPermission, parseMicPermission } from '../../src/platform/native'

const root = fileURLToPath(new URL('../..', import.meta.url))

function text(path: string): string {
  return readFileSync(resolve(root, path), 'utf8')
}

interface PackageJson {
  version: string
}

const pkg = JSON.parse(text('package.json')) as PackageJson
const config = text('capacitor.config.ts')
const gradle = text('android/app/build.gradle')
const manifest = text('android/app/src/main/AndroidManifest.xml')

const APP_ID = 'com.chadbi.thirdscreen'
const APP_NAME = '第三块屏'

/** 与 build.gradle 一致的换算：major * 10000 + minor * 100 + patch。 */
function versionCode(version: string): number {
  const [major, minor, patch] = version.split('.').map((part) => Number.parseInt(part, 10))
  return major * 10000 + minor * 100 + patch
}

describe('Android 打包契约', () => {
  it('Capacitor 配置指向显示端内核', () => {
    expect(config).toContain(`appId: '${APP_ID}'`)
    expect(config).toContain(`appName: '${APP_NAME}'`)
    expect(config).toContain("webDir: 'dist'")
  })

  it('applicationId 与 Capacitor appId 一致，且 minSdk 为 26', () => {
    expect(gradle).toContain(`applicationId "${APP_ID}"`)
    expect(text('android/variables.gradle')).toContain('minSdkVersion = 26')
  })

  it('版本号由 package.json 换算，不在壳里手写', () => {
    expect(gradle).toContain("rootProject.file('../package.json')")
    expect(gradle).toContain('* 10000')
    expect(versionCode(pkg.version)).toBeGreaterThan(0)
    // 1.1.0 -> 10100
    expect(versionCode('1.1.0')).toBe(10100)
    // 2.0.0 -> 20000（v2.0.0 发布口径）
    expect(versionCode('2.0.0')).toBe(20000)
  })

  it('arm64-v8a 主包与 armeabi-v7a 兜底包都参与分包', () => {
    expect(gradle).toContain("'arm64-v8a'")
    expect(gradle).toContain("'armeabi-v7a'")
    expect(gradle).toContain('universalApk false')
  })

  it('签名材料只从环境变量或未入库文件读取', () => {
    expect(gradle).toContain('ANDROID_KEYSTORE_PATH')
    expect(gradle).toContain('keystore.properties')
    expect(gradle).not.toMatch(/storePassword\s+["'][^"']+["']/)
    expect(existsSync(resolve(root, 'android/keystore.properties'))).toBe(false)
  })

  it('权限清单只含同步、自启与录音，且关闭系统备份', () => {
    expect(manifest).toContain('android:allowBackup="false"')
    expect(manifest).toContain('android.permission.RECEIVE_BOOT_COMPLETED')
    // 语音便签录制：RECORD_AUDIO 运行时申请；MODIFY_AUDIO_SETTINGS 是 WebView 音频校验要的普通权限
    expect(manifest).toContain('android.permission.RECORD_AUDIO')
    expect(manifest).toContain('android.permission.MODIFY_AUDIO_SETTINGS')
    for (const forbidden of ['CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'QUERY_ALL_PACKAGES']) {
      expect(manifest).not.toContain(forbidden)
    }
  })

  it('图标与启动图是自有「屏」标识，不是 Capacitor 模板', () => {
    expect(text('android/app/src/main/res/values/ic_launcher_background.xml')).toContain('#0B0E13')
    expect(text('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml')).toContain(
      '@mipmap/ic_launcher_foreground',
    )
    for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
      for (const file of ['ic_launcher.png', 'ic_launcher_foreground.png']) {
        expect(existsSync(resolve(root, `android/app/src/main/res/mipmap-${density}/${file}`))).toBe(
          true,
        )
      }
      expect(
        existsSync(resolve(root, `android/app/src/main/res/drawable-port-${density}/splash.png`)),
      ).toBe(true)
    }
    // 模板自带的网格底与机器人前景已移除
    expect(existsSync(resolve(root, 'android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml'))).toBe(
      false,
    )
  })

  it('常驻能力落在壳里：常亮、沉浸全屏、锁任务、返回键', () => {
    const activity = text(
      'android/app/src/main/java/com/chadbi/thirdscreen/MainActivity.java',
    )
    const controller = text(
      'android/app/src/main/java/com/chadbi/thirdscreen/ShellController.java',
    )

    expect(controller).toContain('FLAG_KEEP_SCREEN_ON')
    expect(controller).toContain('WindowInsetsCompat.Type.systemBars()')
    expect(controller).toContain('startLockTask')
    expect(controller).toContain('stopLockTask')
    expect(activity).toContain('OnBackPressedCallback')
    expect(activity).toContain('registerPlugin(ScreenShellPlugin.class)')
  })

  it('Web 层只通过 src/platform 触碰原生能力', () => {
    const bridge = text('src/platform/native.ts')
    expect(bridge).toContain("const PLUGIN = 'ScreenShell'")
    expect(text('src/platform/route.ts')).toContain('isNativeShell')
  })

  it('录音权限走 Capacitor 运行时申请，浏览器行为不变', async () => {
    const plugin = text('android/app/src/main/java/com/chadbi/thirdscreen/ScreenShellPlugin.java')

    expect(plugin).toContain('Manifest.permission.RECORD_AUDIO')
    expect(plugin).toContain('requestPermissionForAlias("microphone"')

    expect(parseMicPermission({ state: 'granted' })).toBe('granted')
    expect(parseMicPermission({ state: 'blocked' })).toBe('blocked')
    expect(parseMicPermission({ state: 'denied' })).toBe('denied')
    expect(parseMicPermission(null)).toBe('denied')
    // 非 App 环境直接放行，交回 getUserMedia 自己弹授权
    await expect(ensureMicPermission()).resolves.toBe('granted')
  })

  it('渲染进程被回收后重建 WebView 并记录一次本机事件', () => {
    const activity = text('android/app/src/main/java/com/chadbi/thirdscreen/MainActivity.java')
    const settings = text('android/app/src/main/java/com/chadbi/thirdscreen/ShellSettings.java')
    const plugin = text('android/app/src/main/java/com/chadbi/thirdscreen/ScreenShellPlugin.java')

    expect(activity).toContain('onRenderProcessGone')
    expect(activity).toContain('webView.destroy()')
    expect(activity).toContain('recreate')
    expect(settings).toContain('recordRenderRecovery')
    // 恢复计数回传 Web，屏端「最近记录」才能解释刚才的黑屏
    expect(plugin).toContain('renderRecoveries')
  })
})
