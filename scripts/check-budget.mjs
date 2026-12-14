#!/usr/bin/env node
/**
 * 构建产物预算检查（Phase 0 护栏）。
 * 读取 dist/index.html 引用的入口 JS/CSS 与全部懒加载 chunk，按 gzip 体积比较。
 * 用法：node scripts/check-budget.mjs [--dist dist]
 *
 * 口径：首屏 = index.html 直接引用的 JS + CSS + HTML；组件 renderer 是
 * 按需加载的独立 chunk，不计入首屏，但每个受单组件 30 KB 硬上限约束。
 * 路由拆包后，两端共用的运行时（DisplayShell / store / 校验）会形成一个
 * 共享 chunk：它不是某个组件，单独按 96 KB 上限约束，并限制共享总量。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join, resolve } from 'node:path'

export const BUDGETS = {
  /** 入口 JS chunk 的 gzip 上限。 */
  maxJsChunk: 160 * 1024,
  /** 单个组件 renderer chunk 的 gzip 硬上限。 */
  maxLazyChunk: 30 * 1024,
  /** 非组件的共享按需 chunk（路由共用的运行时）。 */
  maxSharedChunk: 96 * 1024,
  /** 共享按需 chunk 合计，防止把入口拆成无数块绕开单块上限。 */
  maxSharedTotal: 140 * 1024,
  /** 首屏 JS（index.html 直接引用）的 gzip 上限。 */
  initialJs: 170 * 1024,
  /** 全部 CSS 的 gzip 上限。 */
  totalCss: 24 * 1024,
  /** 首次加载总传输（首屏 JS + CSS + HTML）。 */
  totalTransfer: 280 * 1024,
}

function argValue(name, fallback) {
  const index = process.argv.indexOf(name)
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback
}

function walk(dir) {
  const entries = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    const stat = statSync(path)
    if (stat.isDirectory()) entries.push(...walk(path))
    else entries.push({ path, size: stat.size })
  }
  return entries
}

function gzipSize(path) {
  return gzipSync(readFileSync(path)).length
}

function kb(bytes) {
  return `${(bytes / 1024).toFixed(2)} KB`
}

/** 只把 index.html 里直接引用的资源算作首屏，懒加载 chunk 不计入。 */
function initialAssets(distDir) {
  const entry = new Set()
  try {
    const html = readFileSync(join(distDir, 'index.html'), 'utf8')
    for (const match of html.matchAll(/(?:src|href)="([^"]+\.js)"/g)) {
      const path = match[1].replace(/^\//, '')
      if (path.endsWith('.js')) entry.add(path)
    }
  } catch {
    // 没有 index.html 时按空入口处理，交给调用方报错
  }
  return entry
}

export function checkBundles(distDir, budgets = BUDGETS) {
  const files = walk(distDir)
  const js = files.filter((file) => file.path.endsWith('.js'))
  const css = files.filter((file) => file.path.endsWith('.css'))
  const html = files.filter((file) => file.path.endsWith('.html'))
  const entry = initialAssets(distDir)

  const rows = []
  const failures = []
  let initialJs = 0
  let sharedTotal = 0
  let totalCss = 0
  let totalTransfer = 0

  for (const file of js) {
    const gz = gzipSize(file.path)
    const name = file.path.replace(`${distDir}/`, '')

    // Service Worker 不是页面 chunk，由 smoke 单独检查可达性。
    if (name === 'sw.js') {
      rows.push({ name, raw: file.size, gzip: gz, kind: 'sw' })
      continue
    }

    const isEntry = entry.has(name)
    const isRenderer = /(^|\/)renderer-[^/]*\.js$/.test(name)
    const kind = isEntry ? 'entry' : isRenderer ? 'widget' : 'shared'
    rows.push({ name, raw: file.size, gzip: gz, kind })

    if (isEntry) {
      initialJs += gz
      if (gz > budgets.maxJsChunk) {
        failures.push(`${name} gzip ${kb(gz)} 超过入口 chunk 预算 ${kb(budgets.maxJsChunk)}`)
      }
    } else if (isRenderer) {
      if (gz > budgets.maxLazyChunk) {
        failures.push(`${name} gzip ${kb(gz)} 超过组件 chunk 预算 ${kb(budgets.maxLazyChunk)}`)
      }
    } else {
      sharedTotal += gz
      if (gz > budgets.maxSharedChunk) {
        failures.push(`${name} gzip ${kb(gz)} 超过共享 chunk 预算 ${kb(budgets.maxSharedChunk)}`)
      }
    }
  }

  for (const file of css) {
    const gz = gzipSize(file.path)
    totalCss += gz
    rows.push({ name: file.path.replace(`${distDir}/`, ''), raw: file.size, gzip: gz, lazy: false })
  }

  for (const file of html) {
    totalTransfer += gzipSize(file.path)
  }
  totalTransfer += initialJs + totalCss

  if (initialJs > budgets.initialJs) {
    failures.push(`首屏 JS gzip ${kb(initialJs)} 超过预算 ${kb(budgets.initialJs)}`)
  }
  if (sharedTotal > budgets.maxSharedTotal) {
    failures.push(`共享 chunk 合计 gzip ${kb(sharedTotal)} 超过预算 ${kb(budgets.maxSharedTotal)}`)
  }
  if (totalCss > budgets.totalCss) {
    failures.push(`CSS 合计 gzip ${kb(totalCss)} 超过预算 ${kb(budgets.totalCss)}`)
  }
  if (totalTransfer > budgets.totalTransfer) {
    failures.push(`首次加载合计 gzip ${kb(totalTransfer)} 超过预算 ${kb(budgets.totalTransfer)}`)
  }

  return { rows, initialJs, sharedTotal, totalCss, totalTransfer, failures }
}

function main() {
  const dist = resolve(argValue('--dist', 'dist'))

  try {
    statSync(dist)
  } catch {
    console.error(`找不到构建产物目录：${dist}，请先运行 pnpm build`)
    process.exit(2)
  }

  const result = checkBundles(dist)

  console.log('构建产物预算（gzip）')
  for (const row of result.rows) {
    const tag =
      row.kind === 'widget'
        ? '（组件）'
        : row.kind === 'shared'
          ? '（共享）'
          : row.kind === 'sw'
            ? '（SW）'
            : ''
    console.log(
      `  ${`${row.name}${tag}`.padEnd(36)} ${kb(row.raw).padStart(10)} -> ${kb(row.gzip).padStart(10)}`,
    )
  }
  console.log(`  ${'首屏 JS 合计'.padEnd(36)} ${''.padStart(10)}    ${kb(result.initialJs).padStart(10)}`)
  console.log(`  ${'共享 chunk 合计'.padEnd(36)} ${''.padStart(10)}    ${kb(result.sharedTotal).padStart(10)}`)
  console.log(`  ${'CSS 合计'.padEnd(36)} ${''.padStart(10)}    ${kb(result.totalCss).padStart(10)}`)
  console.log(`  ${'首次加载合计'.padEnd(36)} ${''.padStart(10)}    ${kb(result.totalTransfer).padStart(10)}`)

  if (result.failures.length > 0) {
    console.error('\n预算超限：')
    for (const failure of result.failures) console.error(`  - ${failure}`)
    process.exit(1)
  }

  console.log('\n预算检查通过')
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main()
}
