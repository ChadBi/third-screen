import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  DAYTIME,
  buildDoc,
  idbWrite,
  seedAlbumPhoto,
  todoRows,
} from '../e2e/m1-fixtures'

/**
 * M4 内存回归：连续切换组件 50 次，强制 GC 后比较 JS 堆增长。
 * 只做趋势门禁，不用绝对堆值判断健康（headless 与真机差异大）。
 */

const SPACE_ID = 'dorm-301'
const MAX_GROWTH_MB = 12
const MAX_HEAP_MB = 150
const SWITCHES = 50

const DOC_ALBUM = buildDoc([
  { id: 'b-album', widget: 'album', size: 'hero', props: { mode: 'carousel', intervalSec: 5 } },
  { id: 'b-clock', widget: 'clock', size: 'md' },
])

const DOC_LIST = buildDoc([
  { id: 'b-todo', widget: 'todo', size: 'hero', props: { maxVisible: 10, allowCheck: false } },
  { id: 'b-cal', widget: 'calendar', size: 'md' },
])

async function pushDoc(
  page: Page,
  relay: Page,
  doc: Record<string, unknown>,
): Promise<void> {
  await idbWrite(page, 'docs', [{ id: SPACE_ID, doc, updatedAt: Date.now() }])
  // BroadcastChannel 不给自己发消息：用同源空白页代发，触发屏端的 docs 订阅。
  await relay.evaluate(() => {
    const channel = new BroadcastChannel('third-screen:data')
    channel.postMessage('docs')
    channel.close()
  })
}

function heapReader(page: Page) {
  const session = page.context().newCDPSession(page)
  return {
    async read(): Promise<number> {
      const cdp = await session
      await cdp.send('HeapProfiler.enable')
      await cdp.send('HeapProfiler.collectGarbage')
      // Runtime.getHeapUsage 比 performance.memory 稳定，headless 也可用。
      const usage = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }
      return Number((usage.usedSize / 1024 / 1024).toFixed(2))
    },
  }
}

test('连续切换组件 50 次，JS 堆增长受控（≤ 12MB）', async ({ page }) => {
  await page.clock.install({ time: DAYTIME })
  await page.goto('/display?noOnboarding=1')
  await expect(page.locator('.display-root')).toBeVisible()

  await seedAlbumPhoto(page, 'default', 2)
  await idbWrite(page, 'todos', todoRows('default', 200))

  const relay = await page.context().newPage()
  await relay.goto('/robots.txt')

  await pushDoc(page, relay, DOC_ALBUM)
  await expect(page.locator('.lr-block[data-widget="album"]')).toBeVisible()

  const heap = heapReader(page)
  const start = await heap.read()
  expect(start).toBeGreaterThan(0)

  for (let index = 0; index < SWITCHES; index += 1) {
    const doc = index % 2 === 0 ? DOC_LIST : DOC_ALBUM
    await pushDoc(page, relay, doc)
    await expect(
      page.locator(`.lr-block[data-widget="${index % 2 === 0 ? 'todo' : 'album'}"]`),
    ).toBeVisible()
  }

  const end = await heap.read()
  const growth = Number((end - start).toFixed(2))
  await relay.close()
  console.log('[perf] 内存回归', JSON.stringify({ switches: SWITCHES, startMb: start, endMb: end, growthMb: growth }))

  expect(end).toBeLessThanOrEqual(MAX_HEAP_MB)
  expect(growth).toBeLessThanOrEqual(MAX_GROWTH_MB)
})

test('连续重载 50 次不白屏，堆不越预算', async ({ page }) => {
  const heap = heapReader(page)
  let worst = 0

  for (let index = 0; index < SWITCHES; index += 1) {
    await page.goto('/display?noOnboarding=1')
    await expect(page.locator('.display-root')).toBeVisible()
    if (index % 10 === 0) {
      const used = await heap.read()
      worst = Math.max(worst, used)
    }
  }

  const errorText = page.getByText('这块屏暂时没能显示')
  await expect(errorText).toHaveCount(0)
  console.log('[perf] 重载稳定性', JSON.stringify({ reloads: SWITCHES, worstHeapMb: worst }))
  expect(worst).toBeGreaterThan(0)
  expect(worst).toBeLessThanOrEqual(MAX_HEAP_MB)
})
