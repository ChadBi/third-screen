#!/usr/bin/env node
/**
 * 构建鸿蒙显示端 HAP：内核 → 同步进 rawfile → hvigor 打包 → 体积统计。
 *
 * 用法：
 *   pnpm build:harmony --sync   # 只把 dist 同步进 rawfile（随后用 DevEco Studio 打开并打包）
 *   pnpm build:harmony          # 构建内核 + 同步 + 调 hvigorw assembleHap（需本机有 DevEco / hvigor）
 *
 * 签名材料只在本机 DevEco 或环境变量里配置，绝不入库、不进日志。
 * Linux 上能否命令行构建未确认（M3 规格 3.5），因此找不到 hvigorw 时只给步骤、不假装成功。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HAP_LIMIT_BYTES, RAW_ROOT, checkPackaging, toVersionCode } from './check-harmony-packaging.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const appJsonPath = join(root, 'harmony/AppScope/app.json5')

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

/**
 * 版本号唯一真源是 package.json：写进 AppScope/app.json5，禁止手改出两处不一致。
 * 与 Android 侧「从 package.json 换算」是同一口径。
 */
function writeVersion() {
  const versionCode = toVersionCode(pkg.version)
  const current = readFileSync(appJsonPath, 'utf8')
  const next = current
    .replace(/"versionCode":\s*\d+/, `"versionCode": ${versionCode}`)
    .replace(/"versionName":\s*"[^"]*"/, `"versionName": "${pkg.version}"`)
  if (next !== current) writeFileSync(appJsonPath, next)
}

/** dist → rawfile/web。Service Worker 不随包：离线靠 rawfile，SW 只会把旧内核缓存住。 */
function syncKernel() {
  const source = join(root, 'dist')
  if (!existsSync(join(source, 'index.html'))) {
    throw new Error('dist 里没有 index.html：先跑 pnpm build')
  }

  const target = join(root, RAW_ROOT)
  rmSync(target, { recursive: true, force: true })
  mkdirSync(target, { recursive: true })
  cpSync(source, target, {
    recursive: true,
    filter: (path) => basename(path) !== 'sw.js',
  })

  let files = 0
  let bytes = 0
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry)
      if (statSync(path).isDirectory()) walk(path)
      else {
        files += 1
        bytes += statSync(path).size
      }
    }
  }
  walk(target)
  return { files, bytes }
}

function findHvigor() {
  const candidates = [process.env.HARMONY_HVIGOR, join(root, 'harmony/hvigorw')].filter(Boolean)
  return candidates.find((path) => existsSync(path)) ?? null
}

function collectHaps() {
  const outputDir = join(root, 'harmony/entry/build/default/outputs/default')
  if (!existsSync(outputDir)) return []
  return readdirSync(outputDir)
    .filter((name) => name.endsWith('.hap'))
    .map((name) => join(outputDir, name))
    .sort()
}

const syncOnly = process.argv.includes('--sync')

console.log('第三块屏 · 鸿蒙壳构建')
console.log(`  versionName: ${pkg.version}`)
console.log(`  versionCode: ${toVersionCode(pkg.version)}`)
console.log(`  git sha:     ${gitSha()}`)
console.log(`  构建时间:    ${new Date().toISOString()}`)

writeVersion()

// 内核与预算检查对两种模式都跑：壳里的 rawfile 必须就是门禁通过的那份产物
run('pnpm', ['build'])
run('node', ['scripts/check-budget.mjs'])

const { files, bytes } = syncKernel()
console.log(`\n内核同步完成：${files} 个文件 → ${RAW_ROOT}（${formatMb(bytes)}）`)
console.log('  跳过 sw.js：离线一律用 rawfile，避免 Service Worker 缓存住旧内核')

const { failures } = checkPackaging(root)
if (failures.length > 0) {
  console.error('\n打包契约校验失败：')
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

if (syncOnly) {
  console.log('\n下一步：用 DevEco Studio 打开 harmony/ 目录，签名后 Build > Build Hap(s)。')
  process.exit(0)
}

const hvigor = findHvigor()
if (!hvigor) {
  console.error('\n未找到 hvigorw：沙箱 / CI 不装 DevEco，无法产出 HAP。')
  console.error('  1. 用 DevEco Studio 打开 harmony/，等 Sync 自动补齐 hvigor wrapper')
  console.error('  2. File > Project Structure > Signing Configs 配好签名（证书不入库）')
  console.error('  3. Build > Build Hap(s) / App(s) > Build Hap(s)')
  console.error('  或设置 HARMONY_HVIGOR 指向本机 hvigorw 后重跑 pnpm build:harmony')
  process.exit(1)
}

run(
  hvigor,
  [
    'assembleHap',
    '--mode',
    'module',
    '-p',
    'module=entry@default',
    '-p',
    'product=default',
    '-p',
    'buildMode=release',
    '--no-daemon',
  ],
  { cwd: join(root, 'harmony') },
)

const haps = collectHaps()
if (haps.length === 0) {
  console.error('\n没有找到 .hap 产物：确认 hvigor 构建成功，或改用 DevEco Studio 打包。')
  process.exit(1)
}

let failed = false
console.log(`\n产物（门禁 ≤ 15 MB）`)
for (const path of haps) {
  const size = statSync(path).size
  const over = size > HAP_LIMIT_BYTES
  if (over) failed = true
  console.log(
    `  ${basename(path)}  ${formatMb(size)}${over ? '  ← 超过 15 MB 门禁' : ''}  sha256 ${sha256(path)}`,
  )
}
console.log(`\n内核包体：${formatMb(bytes)}（${files} 个文件，已剔除 sw.js）`)

if (failed) process.exit(1)
