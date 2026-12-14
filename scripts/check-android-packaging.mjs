#!/usr/bin/env node
/**
 * Android 打包契约校验（可在 CI 与单测里复用）：
 * 1. 版本号唯一真源是 package.json，壳里只做换算
 * 2. appId / appName / webDir 与 M3 规格一致
 * 3. 权限清单只含同步、自启与录音所需的项；禁止摄像头、定位等无关权限
 * 4. 备份关闭（本机可能存有私人内容）
 * 5. 图标与启动图换成了自有的「屏」标识，不是 Capacitor 模板
 */
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const APP_ID = 'com.chadbi.thirdscreen'
export const APP_NAME = '第三块屏'
export const MIN_SDK = 26

/** 与 design token 一致的深色底，用来确认 adaptive icon 不是模板白底。 */
export const ICON_BACKGROUND = '#0B0E13'
export const ICON_DENSITIES = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']

/** versionCode = major * 10000 + minor * 100 + patch，与 build.gradle 保持一致。 */
export function toVersionCode(version) {
  const [major, minor, patch] = version
    .split('.')
    .map((part) => Number.parseInt(part, 10))
  return major * 10000 + minor * 100 + patch
}

/** 语音便签录制必需；MODIFY_AUDIO_SETTINGS 是 WebView 音频校验要的普通权限。 */
const REQUIRED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
]

const FORBIDDEN_PERMISSIONS = [
  'android.permission.CAMERA',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.READ_CONTACTS',
  'android.permission.READ_SMS',
  'android.permission.QUERY_ALL_PACKAGES',
]

export function checkPackaging(root) {
  const read = (path) => readFileSync(join(root, path), 'utf8')
  const failures = []

  const pkg = JSON.parse(read('package.json'))
  const versionCode = toVersionCode(pkg.version)

  const config = read('capacitor.config.ts')
  if (!config.includes(`appId: '${APP_ID}'`)) {
    failures.push(`capacitor.config.ts 的 appId 必须是 ${APP_ID}`)
  }
  if (!config.includes(`appName: '${APP_NAME}'`)) {
    failures.push(`capacitor.config.ts 的 appName 必须是 ${APP_NAME}`)
  }
  if (!config.includes("webDir: 'dist'")) {
    failures.push("capacitor.config.ts 的 webDir 必须指向 'dist'")
  }

  const gradle = read('android/app/build.gradle')
  if (!gradle.includes(`applicationId "${APP_ID}"`)) {
    failures.push(`android/app/build.gradle 的 applicationId 必须是 ${APP_ID}`)
  }
  if (!gradle.includes("rootProject.file('../package.json')")) {
    failures.push('android/app/build.gradle 的版本号必须从 package.json 换算，禁止手写')
  }
  for (const abi of ['arm64-v8a', 'armeabi-v7a']) {
    if (!gradle.includes(`'${abi}'`)) failures.push(`android/app/build.gradle 缺少 ABI 分包：${abi}`)
  }

  const variables = read('android/variables.gradle')
  if (!variables.includes(`minSdkVersion = ${MIN_SDK}`)) {
    failures.push(`android/variables.gradle 的 minSdkVersion 必须是 ${MIN_SDK}`)
  }

  const manifest = read('android/app/src/main/AndroidManifest.xml')
  if (!manifest.includes('android:allowBackup="false"')) {
    failures.push('AndroidManifest.xml 必须关闭 allowBackup（本机私人内容不参与系统备份）')
  }
  for (const permission of REQUIRED_PERMISSIONS) {
    if (!manifest.includes(permission)) {
      failures.push(`AndroidManifest.xml 缺少 ${permission}`)
    }
  }
  for (const permission of FORBIDDEN_PERMISSIONS) {
    if (manifest.includes(permission)) failures.push(`AndroidManifest.xml 不允许申请 ${permission}`)
  }

  const iconBackground = read('android/app/src/main/res/values/ic_launcher_background.xml')
  if (!iconBackground.includes(ICON_BACKGROUND)) {
    failures.push(`adaptive icon 背景必须是 ${ICON_BACKGROUND}（用自有「屏」标识，不用模板白底）`)
  }
  const adaptiveIcon = read('android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml')
  if (!adaptiveIcon.includes('@mipmap/ic_launcher_foreground')) {
    failures.push('adaptive icon 的 foreground 必须指向 @mipmap/ic_launcher_foreground')
  }
  for (const density of ICON_DENSITIES) {
    for (const file of ['ic_launcher.png', 'ic_launcher_foreground.png']) {
      if (!existsSync(join(root, `android/app/src/main/res/mipmap-${density}`, file))) {
        failures.push(`缺少 mipmap-${density}/${file}`)
      }
    }
    if (!existsSync(join(root, `android/app/src/main/res/drawable-port-${density}`, 'splash.png'))) {
      failures.push(`缺少 drawable-port-${density}/splash.png`)
    }
  }

  return { version: pkg.version, versionCode, failures }
}

function main() {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
  const { version, versionCode, failures } = checkPackaging(root)

  console.log('Android 打包契约')
  console.log(`  版本: ${version}（versionCode ${versionCode}）`)
  console.log(`  appId: ${APP_ID}`)
  console.log(`  ABI: arm64-v8a / armeabi-v7a`)

  if (failures.length > 0) {
    console.error('\n校验失败：')
    for (const failure of failures) console.error(`  - ${failure}`)
    process.exit(1)
  }

  console.log('\n校验通过')
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main()
}
