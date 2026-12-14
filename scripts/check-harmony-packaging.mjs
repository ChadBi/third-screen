#!/usr/bin/env node
/**
 * 鸿蒙壳打包契约校验（可在 CI 与单测里复用）：
 * 1. 版本号唯一真源是 package.json，AppScope/app.json5 只做换算
 * 2. bundleName / 应用名与 M3 规格一致，永久不可改
 * 3. 权限只含联网、网络状态与录音；禁止摄像头、定位、后台保活等无关权限
 * 4. 离线内核走 rawfile + 固定虚拟源，不允许 file:// 或远程地址
 * 5. 常亮、沉浸全屏、横竖屏自适应落在 EntryAbility，返回键与单机入口落在 Index
 * 6. 签名材料（.p12 / .cer / .p7b）不入库
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BUNDLE_NAME = 'com.chadbi.thirdscreen'
export const APP_NAME = '第三块屏'
export const VIRTUAL_ORIGIN = 'https://appassets.local'
export const RAW_ROOT = 'harmony/entry/src/main/resources/rawfile/web'
/** 鸿蒙包体积门禁（ROADMAP 3.2 / M3 规格 6.1 P-14）。 */
export const HAP_LIMIT_BYTES = 15 * 1024 * 1024

const ALLOWED_PERMISSIONS = [
  'ohos.permission.INTERNET',
  'ohos.permission.GET_NETWORK_INFO',
  'ohos.permission.MICROPHONE',
]

const FORBIDDEN_PERMISSIONS = [
  'ohos.permission.CAMERA',
  'ohos.permission.LOCATION',
  'ohos.permission.APPROXIMATELY_LOCATION',
  'ohos.permission.READ_CONTACTS',
  'ohos.permission.READ_MESSAGES',
  'ohos.permission.READ_MEDIA',
  'ohos.permission.KEEP_BACKGROUND_RUNNING',
  'ohos.permission.DISTRIBUTED_DATASYNC',
]

/** 签名材料一律不入库；扩展名与 Android 侧分开列出，避免把 keystore 规则当成鸿蒙的。 */
const SIGNING_SUFFIXES = ['.p12', '.cer', '.p7b', '.csr', '.jks', '.keystore']

/** versionCode = major * 10000 + minor * 100 + patch，与 Android 同一公式。 */
export function toVersionCode(version) {
  const [major, minor, patch] = version.split('.').map((part) => Number.parseInt(part, 10))
  return major * 10000 + minor * 100 + patch
}

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) walk(path, files)
    else files.push(path)
  }
  return files
}

export function checkPackaging(root) {
  const read = (path) => readFileSync(join(root, path), 'utf8')
  const failures = []

  const pkg = JSON.parse(read('package.json'))
  const versionCode = toVersionCode(pkg.version)

  const app = read('harmony/AppScope/app.json5')
  if (!app.includes(`"bundleName": "${BUNDLE_NAME}"`)) {
    failures.push(`AppScope/app.json5 的 bundleName 必须是 ${BUNDLE_NAME}`)
  }
  if (!app.includes(`"versionName": "${pkg.version}"`)) {
    failures.push(`AppScope/app.json5 的 versionName 必须等于 package.json 的 ${pkg.version}`)
  }
  if (!app.includes(`"versionCode": ${versionCode}`)) {
    failures.push(`AppScope/app.json5 的 versionCode 必须是 ${versionCode}（由 package.json 换算）`)
  }

  const appStrings = read('harmony/AppScope/resources/base/element/string.json')
  if (!appStrings.includes(`"value": "${APP_NAME}"`)) {
    failures.push(`应用名必须是「${APP_NAME}」，与 manifest.webmanifest 保持一致`)
  }

  const module = read('harmony/entry/src/main/module.json5')
  for (const device of ['phone', 'tablet']) {
    if (!module.includes(`"${device}"`)) failures.push(`module.json5 的 deviceTypes 缺少 ${device}`)
  }
  if (!module.includes('"orientation": "auto_rotation"')) {
    failures.push('module.json5 的 orientation 必须是 auto_rotation（横竖屏自适应）')
  }
  for (const permission of ALLOWED_PERMISSIONS) {
    if (!module.includes(permission)) failures.push(`module.json5 缺少 ${permission}`)
  }
  for (const permission of FORBIDDEN_PERMISSIONS) {
    if (module.includes(permission)) failures.push(`module.json5 不允许申请 ${permission}`)
  }

  const assets = read('harmony/entry/src/main/ets/native/Assets.ets')
  if (!assets.includes(`VIRTUAL_ORIGIN: string = '${VIRTUAL_ORIGIN}'`)) {
    failures.push(`虚拟源必须是 ${VIRTUAL_ORIGIN}（固定源才不丢本机数据）`)
  }
  if (!assets.includes(`ASSET_ROOT: string = '${RAW_ROOT.split('/').pop()}'`)) {
    failures.push('Assets.ets 的 ASSET_ROOT 必须与 rawfile 同步目录一致（web）')
  }
  if (!assets.includes('index.html')) {
    failures.push('Assets.ets 必须给无扩展名路径回 index.html（SPA 路由与刷新不能 404）')
  }
  if (assets.includes("'file://")) {
    failures.push('不允许用 file:// 加载内核（IndexedDB 与 ES module 需要稳定源）')
  }

  const index = read('harmony/entry/src/main/ets/pages/Index.ets')
  if (!index.includes('onBackPress')) failures.push('Index.ets 必须拦截返回键，屏端不退出')
  if (!index.includes('CONTROL_URL')) failures.push('Index.ets 必须保留单机控制端入口（D065）')

  const ability = read('harmony/entry/src/main/ets/entryability/EntryAbility.ets')
  for (const call of [
    'setWindowKeepScreenOn(true)',
    'setWindowLayoutFullScreen(true)',
    'setWindowSystemBarEnable([])',
    'setPreferredOrientation(window.Orientation.AUTO_ROTATION)',
  ]) {
    if (!ability.includes(call)) failures.push(`EntryAbility.ets 缺少 ${call}`)
  }

  if (!read('harmony/README.md').includes('未在 DevEco 编译验证')) {
    failures.push('harmony/README.md 必须标注「未在 DevEco 编译验证」')
  }

  const buildProfile = read('harmony/build-profile.json5')
  if (!buildProfile.includes('"signingConfigs": []')) {
    failures.push('build-profile.json5 不应提交签名配置（证书与 Profile 只在本机）')
  }

  const leaked = walk(join(root, 'harmony')).filter((path) =>
    SIGNING_SUFFIXES.some((suffix) => path.endsWith(suffix)),
  )
  if (leaked.length > 0) {
    failures.push(`仓库里出现了签名材料：${leaked.map((path) => path.replace(`${root}/`, '')).join('、')}`)
  }

  // 内核 rawfile 是构建同步产物，不入库；这里只确认同步目录没被误提交成空壳
  const rawRoot = join(root, RAW_ROOT)
  if (existsSync(rawRoot) && readdirSync(rawRoot).length === 0) {
    failures.push(`${RAW_ROOT} 是空的：先跑 pnpm build:harmony --sync`)
  }

  return { version: pkg.version, versionCode, failures }
}

function main() {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
  const { version, versionCode, failures } = checkPackaging(root)

  console.log('鸿蒙壳打包契约')
  console.log(`  版本: ${version}（versionCode ${versionCode}）`)
  console.log(`  bundleName: ${BUNDLE_NAME}`)
  console.log(`  虚拟源: ${VIRTUAL_ORIGIN}`)
  console.log(`  内核 rawfile: ${RAW_ROOT}`)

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
