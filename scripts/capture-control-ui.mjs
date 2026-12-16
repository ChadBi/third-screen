#!/usr/bin/env node
/*
 * 控制端 IA v2 截图（走查基线）：7 个页面 × 2 个视口 = 14 张。
 * 用法：
 *   pnpm dev --port 5173        # 另开一个终端
 *   node scripts/capture-control-ui.mjs
 *   BASE_URL=http://localhost:5173 node scripts/capture-control-ui.mjs
 *
 * 输出：docs/reports/control-ui-v2/<页面>-<视口>.png
 * 固定种子空间与文档，保证同一份数据下的前后对比。
 */
import { chromium } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const base = (process.env.BASE_URL ?? 'http://localhost:5173').replace(/\/+$/, '')
const space = 'dorm-301'
const outDir = fileURLToPath(new URL('../docs/reports/control-ui-v2/', import.meta.url))

const viewports = [
  { suffix: 'mobile-390x844', width: 390, height: 844 },
  { suffix: 'desktop-1440x900', width: 1440, height: 900 },
]

const pages = [
  { name: 'space-list', path: '/' },
  { name: 'space-detail', path: `/s/${space}` },
  { name: 'canvas', path: `/s/${space}/screen` },
  { name: 'block-config', path: `/s/${space}/screen/b1_clock` },
  { name: 'templates', path: `/s/${space}/templates` },
  { name: 'ai', path: `/s/${space}/ai` },
  { name: 'settings', path: '/settings' },
]

/** 与 tests/e2e/m1-fixtures 的 buildDoc 同形：单一 main 区 + 纵向堆叠。 */
const seedDoc = {
  version: '2.0',
  id: 'scr_control_ui',
  title: '走查基线',
  theme: { id: 'dorm-night' },
  density: 'comfortable',
  fontScale: 1,
  layout: {
    type: 'region',
    role: 'main',
    children: [
      {
        type: 'stack',
        direction: 'column',
        gap: 'md',
        padding: 'lg',
        children: [
          { type: 'block', ref: 'b1_clock', size: 'hero' },
          { type: 'block', ref: 'b2_todo', size: 'lg' },
          { type: 'block', ref: 'b3_weather', size: 'md' },
        ],
      },
    ],
  },
  blocks: [
    { id: 'b1_clock', widget: 'clock', widgetVersion: 1, props: {}, visibility: 'space', size: 'hero' },
    { id: 'b2_todo', widget: 'todo', widgetVersion: 1, props: {}, visibility: 'space', size: 'lg' },
    {
      id: 'b3_weather',
      widget: 'weather',
      widgetVersion: 1,
      props: { cityId: 'shanghai' },
      visibility: 'space',
      size: 'md',
    },
  ],
  meta: { source: 'manual', createdAt: Date.UTC(2027, 0, 12), updatedAt: Date.UTC(2027, 0, 12) },
}

const browser = await chromium.launch({ channel: 'chromium' })
let failed = 0

for (const viewport of viewports) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
  })

  await context.addInitScript(
    ({ docKey, perfKey, doc }) => {
      localStorage.setItem(docKey, JSON.stringify(doc))
      localStorage.setItem(perfKey, 'high')
    },
    {
      docKey: `third-screen:doc:v1:${space}`,
      perfKey: 'third-screen:perf-tier:v1',
      doc: seedDoc,
    },
  )

  const page = await context.newPage()

  for (const target of pages) {
    const file = `${outDir}${target.name}-${viewport.suffix}.png`
    try {
      await page.goto(`${base}${target.path}`, { waitUntil: 'networkidle' })
      await page.locator('main').waitFor({ state: 'visible' })
      // 留一帧给预览框的 ResizeObserver 换算 --fsu，避免截到未定尺的缩略图。
      await page.waitForTimeout(700)
      await page.screenshot({ path: file, fullPage: false })
      console.log(`PASS  ${target.name}-${viewport.suffix}.png`)
    } catch (error) {
      failed += 1
      console.error(`FAIL  ${target.name}-${viewport.suffix}`, error instanceof Error ? error.message : error)
    }
  }

  await context.close()
}

await browser.close()

if (failed > 0) {
  console.error(`\n${failed} 张截图失败`)
  process.exit(1)
}

console.log('\n14 张截图已更新')
