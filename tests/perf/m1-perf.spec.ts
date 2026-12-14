import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  buildDoc,
  idbWrite,
  openDisplay,
  seedAlbumPhoto,
  seedDoc,
  todoRows,
} from '../e2e/m1-fixtures'

/**
 * M1 性能冒烟（CPU 4× 降速模拟旧机）。
 * 门槛来自 docs/ROADMAP.md 3.2 的 M1 列：
 *   首屏可交互 ≤ 3.0s、静止帧率 ≥ 30fps、轮播帧率 ≥ 24fps、
 *   首屏无 > 200ms 长任务、JS 堆 ≤ 150MB。
 * 结果同时写入 tests/perf/results/m1-perf.json 供报告引用。
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const RESULTS = resolve(HERE, 'results')
const CPU_RATE = 4
const BUDGET = {
  ttiMs: 3000,
  fpsStatic: 30,
  fpsCarousel: 24,
  longTaskMs: 200,
  heapMb: 150,
}

interface PerfSample {
  name: string
  metrics: Record<string, number>
  budgets: Record<string, number>
}

const samples: PerfSample[] = []

async function throttle(page: Page, options: { network?: boolean } = {}): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })
  if (options.network) {
    await session.send('Network.enable')
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 100,
      downloadThroughput: (10 * 1024 * 1024) / 8,
      uploadThroughput: (3 * 1024 * 1024) / 8,
    })
  }
}

function stats(durations: number[]) {
  const sorted = [...durations].sort((left, right) => left - right)
  const total = durations.reduce((sum, item) => sum + item, 0)
  const mean = total / durations.length
  return {
    frames: durations.length,
    avgFrameMs: Number(mean.toFixed(2)),
    fps: Number((1000 / mean).toFixed(1)),
    p95FrameMs: Number(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)].toFixed(2)),
    worstFrameMs: Number(sorted[sorted.length - 1].toFixed(2)),
    longFrames: durations.filter((item) => item > 33.4).length,
  }
}

async function saveReport(): Promise<void> {
  await mkdir(RESULTS, { recursive: true })
  await writeFile(
    resolve(RESULTS, 'm1-perf.json'),
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        chromium: test.info().project.use.channel ?? 'chromium',
        cpuThrottleRate: CPU_RATE,
        viewport: '720×1280',
        budgets: BUDGET,
        samples,
      },
      null,
      2,
    )}\n`,
    'utf8',
  )
}

test.afterAll(async () => {
  await saveReport()
})

test('首屏可交互（CPU 4× + 4G 模拟）', async ({ page }) => {
  await throttle(page, { network: true })

  await page.addInitScript(() => {
    type PerfWindow = Window & {
      __tti?: number
      __longTasks?: Array<{ start: number; duration: number }>
      __heap?: number
    }
    const target = window as PerfWindow
    target.__longTasks = []
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        target.__longTasks?.push({ start: entry.startTime, duration: entry.duration })
      }
    }).observe({ type: 'longtask', buffered: true })

    const markInteractive = () => {
      const block = document.querySelector('.lr-block')
      if (!block) {
        requestAnimationFrame(markInteractive)
        return
      }
      requestAnimationFrame(() => {
        if (target.__tti === undefined) target.__tti = performance.now()
        const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
        if (memory) target.__heap = memory.usedJSHeapSize
      })
    }
    requestAnimationFrame(markInteractive)
  })

  await page.goto('/display', { waitUntil: 'load' })
  await page.waitForFunction(() => (window as Window & { __tti?: number }).__tti !== undefined, undefined, {
    timeout: 60_000,
  })

  const metrics = await page.evaluate(() => {
    const target = window as Window & {
      __tti?: number
      __longTasks?: Array<{ start: number; duration: number }>
      __heap?: number
    }
    const longTasks = target.__longTasks ?? []
    return {
      ttiMs: Math.round(target.__tti ?? 0),
      longTasks: longTasks.length,
      worstLongTaskMs: Math.round(longTasks.reduce((max, item) => Math.max(max, item.duration), 0)),
      domNodes: document.querySelectorAll('*').length,
      heapMb: target.__heap ? Number((target.__heap / 1024 / 1024).toFixed(1)) : 0,
    }
  })

  samples.push({
    name: 'tti',
    metrics,
    budgets: {
      ttiMs: BUDGET.ttiMs,
      worstLongTaskMs: BUDGET.longTaskMs,
      heapMb: BUDGET.heapMb,
    },
  })

  console.log('[perf] 首屏可交互', JSON.stringify(metrics))
  expect(metrics.ttiMs).toBeLessThanOrEqual(BUDGET.ttiMs)
  expect(metrics.worstLongTaskMs).toBeLessThanOrEqual(BUDGET.longTaskMs)
})

test('静止帧率（CPU 4×）', async ({ page }) => {
  await throttle(page)
  await seedDoc(page, buildDoc([
    { id: 'b-clock', widget: 'clock', size: 'md' },
    { id: 'b-board', widget: 'board', size: 'md', props: { text: '静止帧率采样' } },
    { id: 'b-cal', widget: 'calendar', size: 'md' },
  ]))
  await openDisplay(page)

  const deltas = await page.evaluate(
    (duration) =>
      new Promise<number[]>((resolve) => {
        const collected: number[] = []
        let last = performance.now()
        const start = last
        const frame = (now: number) => {
          collected.push(now - last)
          last = now
          if (now - start < duration) requestAnimationFrame(frame)
          else resolve(collected)
        }
        requestAnimationFrame(frame)
      }),
    6_000,
  )

  const result = stats(deltas.slice(1))
  samples.push({
    name: 'fps-static',
    metrics: result,
    budgets: { fps: BUDGET.fpsStatic },
  })
  console.log('[perf] 静止帧率', JSON.stringify(result))
  expect(result.fps).toBeGreaterThanOrEqual(BUDGET.fpsStatic)
})

test('轮播帧率（CPU 4×）', async ({ page }) => {
  await throttle(page)
  await seedDoc(page, [
    { id: 'b-album', widget: 'album', size: 'hero', props: { mode: 'carousel', intervalSec: 5 } },
  ])
  await openDisplay(page)
  await seedAlbumPhoto(page, 'default', 2)
  await page.reload()
  await expect(page.locator('.lr-block[data-widget="album"] img')).toBeVisible()

  const deltas = await page.evaluate(
    (duration) =>
      new Promise<number[]>((resolve) => {
        const collected: number[] = []
        let last = performance.now()
        const start = last
        const frame = (now: number) => {
          collected.push(now - last)
          last = now
          if (now - start < duration) requestAnimationFrame(frame)
          else resolve(collected)
        }
        requestAnimationFrame(frame)
      }),
    12_000,
  )

  const result = stats(deltas.slice(1))
  samples.push({
    name: 'fps-carousel',
    metrics: result,
    budgets: { fps: BUDGET.fpsCarousel },
  })
  console.log('[perf] 轮播帧率', JSON.stringify(result))
  expect(result.fps).toBeGreaterThanOrEqual(BUDGET.fpsCarousel)
})

test('待办 200 条滚动帧率（CPU 4×）', async ({ page }) => {
  await throttle(page)
  await seedDoc(page, [
    { id: 'b-todo', widget: 'todo', size: 'hero', props: { maxVisible: 10, allowCheck: false } },
  ])
  await openDisplay(page)
  await idbWrite(page, 'todos', todoRows('default', 200))
  await page.reload()
  await expect(page.locator('.lr-block[data-widget="todo"]')).toContainText('0/200 完成')

  const result = await page.evaluate(
    (duration) =>
      new Promise<{ deltas: number[]; longTasks: number; worstLongTaskMs: number }>((resolve) => {
        const scroller = document.querySelector<HTMLElement>(
          '.lr-block[data-widget="todo"] .overflow-y-auto',
        )
        const longTasks: number[] = []
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) longTasks.push(entry.duration)
        })
        observer.observe({ type: 'longtask', buffered: false })

        const collected: number[] = []
        let last = performance.now()
        const start = last
        const frame = (now: number) => {
          collected.push(now - last)
          last = now
          if (scroller) {
            scroller.scrollTop = Math.min(scroller.scrollHeight, scroller.scrollTop + 40)
          }
          if (now - start < duration) requestAnimationFrame(frame)
          else {
            observer.disconnect()
            resolve({
              deltas: collected,
              longTasks: longTasks.length,
              worstLongTaskMs: Math.round(longTasks.reduce((max, item) => Math.max(max, item), 0)),
            })
          }
        }
        requestAnimationFrame(frame)
      }),
    5_000,
  )

  const mounted = await page.locator('[data-todo-row]').count()
  const fps = stats(result.deltas.slice(1))
  samples.push({
    name: 'fps-todo-scroll',
    metrics: { ...fps, mountedRows: mounted, longTasks: result.longTasks, worstLongTaskMs: result.worstLongTaskMs },
    budgets: { fps: BUDGET.fpsStatic, mountedRows: 24, worstLongTaskMs: BUDGET.longTaskMs },
  })

  console.log('[perf] 待办滚动', JSON.stringify({ ...fps, mounted }))
  // 720×1280 的 hero 可容纳约 21 行，窗口 = 视口行数 + 1 缓冲；关键是「不随数据量增长」。
  expect(mounted).toBeLessThanOrEqual(24)
  expect(fps.fps).toBeGreaterThanOrEqual(BUDGET.fpsStatic)
})
