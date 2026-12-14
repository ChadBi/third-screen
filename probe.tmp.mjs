import { chromium } from '@playwright/test'

const BASE = 'http://localhost:5173'
const DOC_KEY = 'third-screen:doc:v1:dorm-301'
const DAY = new Date(2027, 0, 12, 12, 0, 0)

const doc = {
  version: '2.0',
  id: 'scr_probe',
  title: 'probe',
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
        children: [{ type: 'block', ref: 'b-todo', size: 'lg' }],
      },
    ],
  },
  blocks: [
    { id: 'b-todo', widget: 'todo', widgetVersion: 1, props: {}, visibility: 'space', size: 'lg' },
  ],
  meta: { source: 'manual', createdAt: 1, updatedAt: 1 },
}

const browser = await chromium.launch({ channel: 'chromium' })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctx.newPage()
await page.clock.install({ time: DAY })
await page.goto(`${BASE}/`)
await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
  key: DOC_KEY,
  value: doc,
})
await page.reload()
await page.getByRole('button', { name: '添加组件' }).waitFor({ timeout: 10_000 })

const header = page.locator('button[aria-expanded]').filter({ hasText: '待办' }).first()
console.log('header count:', await page.locator('button[aria-expanded]').count(), 'expanded before:', await header.getAttribute('aria-expanded'))
await header.click()
await page.waitForTimeout(600)
console.log('expanded after:', await page.locator('button[aria-expanded]').first().getAttribute('aria-expanded'))
console.log('todo placeholder count:', await page.getByPlaceholder('添加一条待办').count())
console.log('body has 添加一条待办:', (await page.locator('body').innerText()).includes('添加一条待办'))
const li = page.locator('li').filter({ has: page.getByPlaceholder('添加一条待办') })
console.log('li-with-editor count:', await li.count())
if (await li.count()) console.log('li text:', (await li.first().innerText()).slice(0, 120))

await browser.close()
