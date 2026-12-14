#!/usr/bin/env node
/**
 * 构建产物预算检查（Phase 0 护栏）。
 * 读取 dist/assets 下的 JS/CSS，按 gzip 体积与预算比较。
 * 用法：node scripts/check-budget.mjs [--dist dist]
 *
 * 说明：路由拆分（display / home / editor）尚未落地，单包仍是 v1 形态，
 * 因此这里先用“控制端单包”预算做防回退；拆分后再收紧到显示端 110 KB。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join, resolve } from 'node:path'

export const BUDGETS = {
  /** 单个 JS chunk 的 gzip 上限。 */
  maxJsChunk: 160 * 1024,
  /** 全部 JS 的 gzip 上限。 */
  totalJs: 170 * 1024,
  /** 全部 CSS 的 gzip 上限。 */
  totalCss: 24 * 1024,
  /** 首次加载总传输（JS + CSS + HTML）。 */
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

export function checkBundles(distDir, budgets = BUDGETS) {
  const files = walk(distDir)
  const js = files.filter((file) => file.path.endsWith('.js'))
  const css = files.filter((file) => file.path.endsWith('.css'))
  const html = files.filter((file) => file.path.endsWith('.html'))

  const rows = []
  const failures = []
  let totalJs = 0
  let totalCss = 0
  let totalTransfer = 0

  for (const file of js) {
    const gz = gzipSize(file.path)
    totalJs += gz
    rows.push({ name: file.path.replace(`${distDir}/`, ''), raw: file.size, gzip: gz })
    if (gz > budgets.maxJsChunk) {
      failures.push(`${file.path} gzip ${kb(gz)} 超过单 chunk 预算 ${kb(budgets.maxJsChunk)}`)
    }
  }

  for (const file of css) {
    const gz = gzipSize(file.path)
    totalCss += gz
    rows.push({ name: file.path.replace(`${distDir}/`, ''), raw: file.size, gzip: gz })
  }

  for (const file of html) {
    totalTransfer += gzipSize(file.path)
  }
  totalTransfer += totalJs + totalCss

  if (totalJs > budgets.totalJs) {
    failures.push(`JS 合计 gzip ${kb(totalJs)} 超过预算 ${kb(budgets.totalJs)}`)
  }
  if (totalCss > budgets.totalCss) {
    failures.push(`CSS 合计 gzip ${kb(totalCss)} 超过预算 ${kb(budgets.totalCss)}`)
  }
  if (totalTransfer > budgets.totalTransfer) {
    failures.push(`首次加载合计 gzip ${kb(totalTransfer)} 超过预算 ${kb(budgets.totalTransfer)}`)
  }

  return { rows, totalJs, totalCss, totalTransfer, failures }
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
    console.log(`  ${row.name.padEnd(36)} ${kb(row.raw).padStart(10)} -> ${kb(row.gzip).padStart(10)}`)
  }
  console.log(`  ${'JS 合计'.padEnd(36)} ${''.padStart(10)}    ${kb(result.totalJs).padStart(10)}`)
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
