#!/usr/bin/env node
/**
 * 构建 Android 显示端 APK：内核 → 同步进壳 → ABI 分包 → 体积统计。
 * 签名材料只从环境变量或 android/keystore.properties 读取，绝不入库、不进日志。
 *
 * 用法：
 *   pnpm build:android            # release（无签名材料时产出未签名包）
 *   pnpm build:android --debug    # debug，用于真机冒烟与 CI
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toVersionCode } from './check-android-packaging.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function run(command, args, options = {}) {
  execFileSync(command, args, {
    stdio: 'inherit',
    cwd: options.cwd ?? root,
    shell: process.platform === 'win32',
  })
}

function gitSha() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim()
  } catch {
    return 'unknown'
  }
}

function formatMb(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

const debug = process.argv.includes('--debug')
const buildType = debug ? 'debug' : 'release'
const gradleTask = debug ? 'assembleDebug' : 'assembleRelease'
/** `pnpm build:android -- --refresh-dependencies` 这类额外 Gradle 参数原样透传（丢掉 pnpm 的 `--`）。 */
const extraGradleArgs = process.argv.slice(2).filter((arg) => arg !== '--debug' && arg !== '--')

console.log('第三块屏 · Android 构建')
console.log(`  versionName: ${pkg.version}`)
console.log(`  versionCode: ${toVersionCode(pkg.version)}`)
console.log(`  git sha:     ${gitSha()}`)
console.log(`  build type:  ${buildType}`)

run('pnpm', ['build'])
run('node', ['scripts/check-budget.mjs'])
// 用 sync 而不是 copy：原生工程里的 plugins 模块是生成物、不入库，必须由 sync 重建
run('pnpm', ['exec', 'cap', 'sync', 'android'])

run(
  process.platform === 'win32' ? 'gradlew.bat' : './gradlew',
  // Gradle 的选项必须放在任务名之前，否则会被当成任务参数
  ['--no-daemon', ...extraGradleArgs, gradleTask],
  { cwd: join(root, 'android') },
)

const outputDir = join(root, 'android', 'app', 'build', 'outputs', 'apk', buildType)
const limit = 12 * 1024 * 1024
let failed = false
let apkCount = 0

console.log(`\n产物（${buildType}，按单 ABI 统计，门禁 ≤ 12 MB）`)
for (const name of readdirSync(outputDir).filter((file) => file.endsWith('.apk')).sort()) {
  const path = join(outputDir, name)
  const bytes = statSync(path).size
  const over = bytes > limit
  apkCount += 1
  if (over && !debug) failed = true

  console.log(`  ${name}`)
  console.log(`    体积: ${formatMb(bytes)}${over ? (debug ? '（debug 不作门禁）' : ' 超过 12 MB 门禁') : ''}`)
  console.log(`    sha256: ${sha256(path)}`)
}

if (apkCount === 0) {
  console.error(`没有找到 ${buildType} APK，请检查 Gradle 输出`)
  process.exit(1)
}

process.exit(failed ? 1 : 0)
