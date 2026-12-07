#!/usr/bin/env node
/*
 * 部署后冒烟：一条命令检查线上 Worker 与 Pages。
 * 用法：
 *   node scripts/smoke.mjs
 *   SMOKE_WORKER=https://xxx.workers.dev SMOKE_WEB=https://xxx.pages.dev node scripts/smoke.mjs
 */
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const worker = (process.env.SMOKE_WORKER ?? 'https://third-screen.chadbi1978.workers.dev').replace(/\/+$/, '')
const web = (process.env.SMOKE_WEB ?? 'https://third-screen.pages.dev').replace(/\/+$/, '')

let failed = 0

function pass(label, detail = '') {
  console.log(`PASS  ${label}${detail ? `  ${detail}` : ''}`)
}

function fail(label, detail = '') {
  failed += 1
  console.error(`FAIL  ${label}${detail ? `  ${detail}` : ''}`)
}

async function check(name, fn) {
  try {
    await fn()
  } catch (error) {
    fail(name, error instanceof Error ? error.message : String(error))
  }
}

await check('Worker /health', async () => {
  const response = await fetch(`${worker}/health`)
  if (!response.ok) return fail('Worker /health', `HTTP ${response.status}`)

  const body = await response.json()
  if (body.status !== 'ok') return fail('Worker /health', `status=${body.status}`)
  if (body.version !== pkg.version) {
    return fail('Worker /health', `版本 ${body.version} ≠ package ${pkg.version}`)
  }
  pass('Worker /health', `v${body.version}`)
})

await check('前端控制端', async () => {
  const response = await fetch(`${web}/`)
  if (!response.ok) return fail('前端控制端', `HTTP ${response.status}`)
  const html = await response.text()
  if (!html.includes('第三块屏')) return fail('前端控制端', 'HTML 中缺少标题')
  pass('前端控制端')
})

await check('前端屏端', async () => {
  const response = await fetch(`${web}/display`)
  if (!response.ok) return fail('前端屏端', `HTTP ${response.status}`)
  pass('前端屏端')
})

await check('Service Worker', async () => {
  const response = await fetch(`${web}/sw.js`)
  if (!response.ok) return fail('Service Worker', `HTTP ${response.status}`)
  pass('Service Worker')
})

await check('PWA Manifest', async () => {
  const response = await fetch(`${web}/manifest.webmanifest`)
  if (!response.ok) return fail('PWA Manifest', `HTTP ${response.status}`)
  const manifest = await response.json()
  if (manifest.display !== 'standalone') return fail('PWA Manifest', 'display 不是 standalone')
  pass('PWA Manifest')
})

await check('robots.txt', async () => {
  const response = await fetch(`${web}/robots.txt`)
  if (!response.ok) return fail('robots.txt', `HTTP ${response.status}`)
  const text = await response.text()
  if (!text.includes('User-agent:')) return fail('robots.txt', '不是合法的 robots 文件')
  pass('robots.txt')
})

if (failed > 0) {
  console.error(`\n${failed} 项失败`)
  process.exit(1)
}

console.log('\n冒烟通过')
