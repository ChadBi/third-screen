import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'

const BASE = 'http://127.0.0.1:4173'
const SHOT_DIR = '/workspace/third-screen-cy7sqv42/docs/reports/e2e-local-real'
const PROMPT = '做一个大时钟，显示日期和星期'

const log = (...args) => console.log('[e2e]', ...args)

async function main() {
  await mkdir(SHOT_DIR, { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const timing = {}
  const notes = []

  const controlCtx = await browser.newContext({ viewport: { width: 430, height: 932 } })
  const control = await controlCtx.newPage()
  control.on('console', (msg) => {
    if (msg.type() === 'error') notes.push(`control console error: ${msg.text()}`)
  })

  await control.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await control.waitForSelector('text=创建云端空间', { timeout: 20_000 })
  log('控制端已打开')

  const createStart = Date.now()
  await control.getByRole('button', { name: '创建云端空间' }).click()
  await control.waitForFunction(
    () => /\b\d{6}\b/.test(document.body.innerText) && !document.body.innerText.includes('------'),
    { timeout: 20_000 },
  )
  timing.createSpaceMs = Date.now() - createStart

  const controlText = await control.locator('body').innerText()
  const code = controlText.match(/(?:^|\D)(\d{6})(?=\D|$)/)?.[1]
  if (!code) throw new Error(`没读到 6 位配对码：${controlText.slice(0, 400)}`)
  log(`空间已创建，配对码 ${code}，耗时 ${timing.createSpaceMs}ms`)
  await control.screenshot({ path: `${SHOT_DIR}/01-control-space-created.png`, fullPage: true })

  const displayCtx = await browser.newContext({
    viewport: { width: 393, height: 851 },
    isMobile: true,
    hasTouch: true,
  })
  const display = await displayCtx.newPage()
  display.on('console', (msg) => {
    if (msg.type() === 'error') notes.push(`display console error: ${msg.text()}`)
  })

  const joinStart = Date.now()
  await display.goto(`${BASE}/display?code=${code}`, { waitUntil: 'domcontentloaded' })
  await display.waitForSelector('[data-widget]', { timeout: 30_000 })
  timing.joinMs = Date.now() - joinStart
  const beforeWidgets = await display.locator('[data-widget]').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-widget')),
  )
  log(`显示端已加入空间，耗时 ${timing.joinMs}ms，当前组件 ${beforeWidgets.join(',')}`)
  await display.screenshot({ path: `${SHOT_DIR}/02-display-joined.png` })

  const promptBox = control.getByPlaceholder('例：做一个大时钟，显示日期和星期')
  await promptBox.fill(PROMPT)
  const genStart = Date.now()
  await control.getByRole('button', { name: '生成预览' }).click()
  await control.waitForSelector('text=应用这块屏', { timeout: 90_000 })
  timing.aiCompileMs = Date.now() - genStart
  log(`真实模型生成预览完成，耗时 ${timing.aiCompileMs}ms`)
  await control.screenshot({ path: `${SHOT_DIR}/03-ai-preview.png`, fullPage: true })

  const applyStart = Date.now()
  await control.getByRole('button', { name: '应用这块屏' }).click()
  await display.waitForFunction(
    (previous) => {
      const now = Array.from(document.querySelectorAll('[data-widget]')).map((node) =>
        node.getAttribute('data-widget'),
      )
      return now.length > 0 && now.join(',') !== previous
    },
    beforeWidgets.join(','),
    { timeout: 30_000 },
  )
  timing.syncMs = Date.now() - applyStart
  const afterWidgets = await display.locator('[data-widget]').evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-widget')),
  )
  log(`屏端已收到新屏，耗时 ${timing.syncMs}ms，组件 ${afterWidgets.join(',')}`)
  await display.screenshot({ path: `${SHOT_DIR}/04-display-applied.png` })
  await control.screenshot({ path: `${SHOT_DIR}/05-control-applied.png`, fullPage: true })

  const displayText = await display.locator('body').innerText()
  const report = {
    ranAt: new Date().toISOString(),
    base: BASE,
    prompt: PROMPT,
    pairingCodeLength: code.length,
    timingMs: timing,
    displayWidgetsBefore: beforeWidgets,
    displayWidgetsAfter: afterWidgets,
    displayText: displayText.slice(0, 400),
    consoleErrors: notes,
    screenshots: [
      '01-control-space-created.png',
      '02-display-joined.png',
      '03-ai-preview.png',
      '04-display-applied.png',
      '05-control-applied.png',
    ],
  }
  await writeFile('/tmp/e2e-real-report.json', `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify(report, null, 2))
  await browser.close()
}

main().catch((error) => {
  console.error('[e2e] FAILED:', error)
  process.exitCode = 1
})
