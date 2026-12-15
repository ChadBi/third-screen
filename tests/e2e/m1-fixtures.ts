import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/**
 * M1 组件 E2E 的共用夹具。
 * 只做“把屏端恢复到已知状态”的准备：写 ScreenDoc、写本机 IndexedDB、等首帧。
 * 不引入 src/ 下的运行时模块，避免测试进程碰到 import.meta.glob 与 __APP_VERSION__。
 */

export const DEFAULT_SPACE = 'dorm-301'
export const DOC_KEY = `third-screen:doc:v1:${DEFAULT_SPACE}`
export const PERF_TIER_KEY = 'third-screen:perf-tier:v1'
export const DATA_CHANNEL_DB = 'third-screen-data'

/** 本地时间 2027-01-12 12:00，刻意避开静默时段（23:00–07:00）并跨年。 */
export const DAYTIME = new Date(2027, 0, 12, 12, 0, 0)

export type SeedBlock = {
  id: string
  widget: string
  props?: Record<string, string | number | boolean>
  size?: 'sm' | 'md' | 'lg' | 'hero'
  visibility?: 'space' | 'present' | 'private'
}

/** 一份合法的 v2 文档：单一 main 区 + 纵向堆叠，避免自由坐标。 */
export function buildDoc(blocks: SeedBlock[], title = 'M1 组件验收'): Record<string, unknown> {
  return {
    version: '2.0',
    id: 'scr_m1_test',
    title,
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
          children: blocks.map((block) => ({
            type: 'block',
            ref: block.id,
            ...(block.size ? { size: block.size } : {}),
          })),
        },
      ],
    },
    blocks: blocks.map((block) => ({
      id: block.id,
      widget: block.widget,
      widgetVersion: 1,
      props: block.props ?? {},
      visibility: block.visibility ?? 'space',
      ...(block.size ? { size: block.size } : {}),
    })),
    meta: { source: 'manual', createdAt: Date.UTC(2027, 0, 12), updatedAt: Date.UTC(2027, 0, 12) },
  }
}

/** 写文档后必须重新加载页面：屏端只在 init 时读一次 ScreenDoc（见 BUG-01）。 */
export async function seedDoc(page: Page, doc: Record<string, unknown> | SeedBlock[]): Promise<void> {
  const payload = Array.isArray(doc) ? buildDoc(doc) : doc
  await page.goto('/')
  await page.evaluate(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: DOC_KEY, value: payload },
  )
}

export async function openDisplay(page: Page, time: Date = DAYTIME): Promise<void> {
  await page.clock.install({ time })
  await showDisplay(page)
}

/** 已安装时钟的页面再次进入屏端（重复 seed 文档后使用，避免重复 install）。 */
export async function showDisplay(page: Page): Promise<void> {
  await page.goto('/display?noOnboarding=1')
  await expect(page.locator('.display-root')).toBeVisible()
}

export async function openControl(page: Page, time: Date = DAYTIME): Promise<void> {
  await page.clock.install({ time })
  await page.goto(`/s/${DEFAULT_SPACE}`)
  // 「编辑这块屏」是空间详情的主操作，作为控制端可交互的标志。
  await expect(page.getByRole('button', { name: '编辑这块屏' })).toBeVisible()
}

/** 画布页：组件行与「添加组件」都在这里。 */
export async function openCanvas(page: Page, spaceId = DEFAULT_SPACE): Promise<void> {
  await page.goto(`/s/${spaceId}/screen`)
  await expect(page.getByRole('button', { name: '添加组件' })).toBeVisible()
}

/** 留言页：发送入口与历史都在这里（P10）。 */
export async function openMessages(page: Page, spaceId = DEFAULT_SPACE): Promise<void> {
  await page.goto(`/s/${spaceId}/messages`)
  await expect(page.getByLabel('发到屏上')).toBeVisible()
}

/**
 * 发送留言。优先级/可见性收在「更多」里，需要时先展开。
 */
export async function sendMessage(
  page: Page,
  text: string,
  options: { priority?: '普通' | '紧急' | '氛围'; visibility?: '空间' | '在场' | '仅自己'; wake?: boolean } = {},
): Promise<void> {
  await page.getByLabel('发到屏上').fill(text)

  if (options.priority || options.visibility || options.wake) {
    const more = page.getByRole('button', { name: /^更多/ })
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click()
    if (options.priority) {
      await page.getByRole('group', { name: '优先级' }).getByRole('button', { name: options.priority, exact: true }).click()
    }
    if (options.visibility) {
      await page
        .getByRole('group', { name: '可见性' })
        .getByRole('button', { name: options.visibility, exact: true })
        .click()
    }
    if (options.wake) await page.getByRole('checkbox', { name: '深夜也允许叫醒' }).check()
  }

  await page.getByRole('button', { name: '发到屏上' }).click()
}

/**
 * 画布优先用应用内导航：整页加载会重建 P2P 连接，
 * 照片上屏这类用例必须在同一次页面生命周期里完成。
 */
async function ensureCanvas(page: Page, spaceId: string): Promise<void> {
  const path = new URL(page.url()).pathname.replace(/\/+$/, '')
  if (path.endsWith(`/s/${spaceId}/screen`)) return

  if (!path.endsWith(`/s/${spaceId}`)) {
    await page.goto(`/s/${spaceId}`)
  }
  await page.getByRole('button', { name: '编辑这块屏' }).click()
  await expect(page.getByRole('button', { name: '添加组件' })).toBeVisible()
}

/**
 * 展开某个组件的数据编辑：画布组件行 → 组件配置 → 管理数据。
 * 返回数据页的 main，调用方可继续用 placeholder / 文件输入定位控件。
 */
export async function openBlockEditor(
  page: Page,
  title: string,
  spaceId = DEFAULT_SPACE,
): Promise<Locator> {
  await ensureCanvas(page, spaceId)
  const header = page.locator('button[aria-expanded]').filter({ hasText: title }).first()
  await expect(header).toBeVisible()
  await header.click()

  const dataRow = page.getByRole('button', { name: /^管理/ })
  await expect(dataRow).toBeVisible()
  await dataRow.click()
  await expect(page.getByLabel('返回')).toBeVisible()
  return page.locator('main')
}

/** 组件配置页（不进入数据编辑），用于改 props 后回画布应用。 */
export async function openBlockConfig(
  page: Page,
  title: string,
  spaceId = DEFAULT_SPACE,
): Promise<void> {
  await ensureCanvas(page, spaceId)
  const header = page.locator('button[aria-expanded]').filter({ hasText: title }).first()
  await expect(header).toBeVisible()
  await header.click()
  await expect(page.getByRole('button', { name: '完成' })).toBeVisible()
}

export function block(page: Page, widget: string) {
  return page.locator(`.lr-block[data-widget="${widget}"]`)
}

/** 低配偏好走设备存储，加载前写入即可稳定复现 perfTier=low。 */
export async function forceLowPower(page: Page): Promise<void> {
  await page.evaluate((key) => localStorage.setItem(key, 'low'), PERF_TIER_KEY)
}

type Row = Record<string, unknown> & { id: string }

/** 等应用自己建库完成：测试先开库会创建出没有 object store 的空库，把数据层带进内存模式。 */
async function waitForDatabase(page: Page): Promise<void> {
  await expect(async () => {
    const exists = await page.evaluate(
      async (dbName) => {
        if (typeof indexedDB.databases !== 'function') return false
        const list = await indexedDB.databases()
        return list.some((item) => item.name === dbName)
      },
      DATA_CHANNEL_DB,
    )
    if (!exists) throw new Error('数据层尚未建库')
  }).toPass({ timeout: 10_000 })
}

/** 直接写本机 IndexedDB；要求页面已加载过一次，应用已建库。 */
export async function idbWrite(page: Page, store: string, rows: Row[]): Promise<void> {
  await waitForDatabase(page)
  await writeRows(page, store, rows)
}

async function writeRows(page: Page, storeName: string, values: Row[]): Promise<void> {
  await page.evaluate(
    async ({ dbName, store, rows }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        if (!db.objectStoreNames.contains(store)) throw new Error(`store ${store} 尚未创建`)
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(store, 'readwrite')
          const objectStore = tx.objectStore(store)
          for (const value of rows) objectStore.put(value)
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
      } finally {
        db.close()
      }
    },
    { dbName: DATA_CHANNEL_DB, store: storeName, rows: values },
  )
}

export async function idbCount(page: Page, store: string): Promise<number> {
  return page.evaluate(
    async ({ dbName, storeName }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const total = await new Promise<number>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly')
        const request = tx.objectStore(storeName).count()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      db.close()
      return total
    },
    { dbName: DATA_CHANNEL_DB, storeName: store },
  )
}

export function todoRows(listId: string, count: number, base = Date.UTC(2027, 0, 12)) {
  return Array.from({ length: count }, (_, index) => ({
    id: `todo_${index}`,
    listId,
    text: `第 ${index + 1} 件事`,
    done: false,
    order: index,
    createdAt: base + index,
    updatedAt: base + index,
    actorId: 'm1',
  }))
}

export function calendarRows(dates: string[], base = Date.UTC(2027, 0, 12)) {
  return dates.map((date, index) => ({
    id: `cal_${index}`,
    date,
    title: `事件 ${index + 1}`,
    allDay: true,
    visibility: 'space',
    createdAt: base + index,
    updatedAt: base + index,
    actorId: 'm1',
  }))
}

export function notebookRow(text: string, title = '随手记') {
  return { id: 'default', title, text, updatedAt: Date.UTC(2027, 0, 12) }
}

/** 1×1 PNG，够验证 blob 解码与 object URL 生命周期。 */
export const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** 在页面内把 1×1 PNG 写成 IndexedDB 里的 asset + album 记录（可按张数生成）。 */
export async function seedAlbumPhoto(
  page: Page,
  albumId = 'default',
  count = 1,
): Promise<void> {
  await waitForDatabase(page)
  await writeAlbumPhoto(page, albumId, count)
}

async function writeAlbumPhoto(page: Page, albumId: string, count: number): Promise<void> {
  await page.evaluate(
    async ({ dbName, album, pngBase64, total }) => {
      const binary = atob(pngBase64)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)

      const blob = new Blob([bytes], { type: 'image/png' })
      const captions = ['窗外', '门口']
      const assets = Array.from({ length: total }, (_, index) => ({
        id: `asset_${index + 1}`,
        albumId: album,
        name: `${captions[index % captions.length]}.png`,
        caption: captions[index % captions.length],
        blob,
        thumb: blob,
        width: 1,
        height: 1,
        bytes: blob.size,
        createdAt: Date.UTC(2027, 0, 12) + index,
      }))
      const record = { id: album, assetIds: assets.map((item) => item.id), updatedAt: Date.UTC(2027, 0, 12) }

      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(dbName)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['assets', 'albums'], 'readwrite')
        for (const asset of assets) tx.objectStore('assets').put(asset)
        tx.objectStore('albums').put(record)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    },
    { dbName: DATA_CHANNEL_DB, album: albumId, pngBase64: PNG_BASE64, total: count },
  )
}

/** 在元素上派发一次左滑（touch 序列），用于验证屏端手势。 */
export async function swipeLeft(page: Page, selector: string): Promise<void> {
  await page.locator(selector).evaluate((element) => {
    const box = element.getBoundingClientRect()
    const startX = box.left + box.width * 0.75
    const endX = box.left + box.width * 0.25
    const y = box.top + box.height / 2
    // 事件要落在真正挂 onTouch* 的子节点上，父层只是布局容器。
    const target = document.elementFromPoint(startX, y) ?? element
    const touchAt = (x: number) => new Touch({ identifier: 1, target, clientX: x, clientY: y })
    target.dispatchEvent(
      new TouchEvent('touchstart', {
        bubbles: true,
        touches: [touchAt(startX)],
        changedTouches: [touchAt(startX)],
      }),
    )
    target.dispatchEvent(
      new TouchEvent('touchend', {
        bubbles: true,
        touches: [],
        changedTouches: [touchAt(endX)],
      }),
    )
  })
}

/** 断言当前 viewport 内没有横向或纵向溢出。 */
export async function expectNoViewportOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement
    return root.scrollWidth > window.innerWidth + 1 || root.scrollHeight > window.innerHeight + 1
  })
  expect(overflow).toBe(false)
}
