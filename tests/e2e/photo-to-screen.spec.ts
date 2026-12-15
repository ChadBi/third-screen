import { Buffer } from 'node:buffer'
import { deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { buildDoc, block, idbCount, openBlockEditor } from './m1-fixtures'
import { nextDaytime } from './time'

/**
 * 「照片上屏」端到端（D084）：控制端选一张照片 → 点「发送到屏幕」→ 显示端
 * 经 P2P DataChannel 收到、校验并落本机 IndexedDB。照片不经云端，也不重复存。
 */

interface SpacePayload {
  spaceId: string
  token: string
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([length, body, crc])
}

/** 生成不可压缩噪声 PNG：压缩后仍会分成多块，能真正覆盖分块与重组。 */
function noisyPng(width: number, height: number): Buffer {
  const stride = width * 3 + 1
  const raw = Buffer.alloc(stride * height)
  let state = 97
  for (let y = 0; y < height; y += 1) {
    const row = y * stride
    for (let x = 1; x < stride; x += 1) {
      state = (state * 1664525 + 1013904223) >>> 0
      raw[row + x] = state & 0xff
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

async function seedLocalDoc(page: Page, spaceId: string, doc: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    { key: `third-screen:doc:v1:${spaceId}`, value: doc },
  )
  await page.reload()
}

async function pickPhoto(page: Page, spaceId: string, buffer: Buffer): Promise<void> {
  const blockEditor = await openBlockEditor(page, '相册', spaceId)
  // 数据页是独立路由，整页加载后要等 P2P 重新协商完成再发。
  await expect(blockEditor.getByText(/局域网直连已就绪/)).toBeVisible({ timeout: 25_000 })
  await blockEditor.locator('[data-testid="photo-send-input"]').setInputFiles({
    name: '窗外.png',
    mimeType: 'image/png',
    buffer,
  })
  await expect(page.getByRole('button', { name: '发送照片到屏幕' })).toBeEnabled()
}

async function pickAndSend(page: Page, spaceId: string, buffer: Buffer): Promise<void> {
  await pickPhoto(page, spaceId, buffer)
  await page.getByRole('button', { name: '发送照片到屏幕' }).click()
}

test('控制端发送照片，屏端收到后落本机且同一张不重复存', async ({ browser, request }) => {
  const created = await request.post('/api/spaces', { data: { name: '照片上屏测试' } })
  expect(created.status()).toBe(201)
  const space = (await created.json()) as SpacePayload
  const query = `?space=${encodeURIComponent(space.spaceId)}&token=${encodeURIComponent(space.token)}&noOnboarding=1`
  const doc = buildDoc([{ id: 'b1_album', widget: 'album', props: { albumId: 'default' } }])

  const ctxDisplay = await browser.newContext()
  const ctxControl = await browser.newContext()
  try {
    const display = await ctxDisplay.newPage()
    await display.clock.install({ time: nextDaytime() })
    await display.goto(`/display${query}`)
    await seedLocalDoc(display, space.spaceId, doc)
    await expect(block(display, 'album')).toBeVisible()

    const control = await ctxControl.newPage()
    await control.clock.install({ time: nextDaytime() })
    await control.goto(`/s/${space.spaceId}${query}`)
    await seedLocalDoc(control, space.spaceId, doc)
    await expect(control.getByRole('button', { name: '编辑这块屏' })).toBeVisible()

    // P2P DataChannel 就绪：空间详情出现「局域网直连已就绪」。
    await expect(control.getByText(/局域网直连已就绪/)).toBeVisible({ timeout: 25_000 })

    await pickPhoto(control, space.spaceId, noisyPng(720, 540))
    const startedAt = Date.now()
    await control.getByRole('button', { name: '发送照片到屏幕' }).click()
    await expect(control.getByText(/已发送到屏幕/)).toBeVisible({ timeout: 25_000 })
    const ackedAt = Date.now()

    // 屏端当前组件就是相册：靠数据通知即时刷新，不需要额外提示。
    const photo = block(display, 'album').locator('img')
    await expect(photo).toBeVisible({ timeout: 15_000 })
    await expect
      .poll(async () => photo.evaluate((element) => (element as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)
    await expect.poll(async () => idbCount(display, 'photoReceipts')).toBe(1)

    const summary = await control.getByText(/已发送到屏幕/).textContent()
    console.log(
      `[照片上屏] ${summary?.trim()}；控制端确认 ${ackedAt - startedAt}ms，屏端可见 ${
        Date.now() - startedAt
      }ms`,
    )

    // 同一张再发一次：屏端回 ack 但不重复落库。
    await control.getByRole('button', { name: '发送照片到屏幕' }).click()
    await expect(control.getByText(/已发送到屏幕/)).toBeVisible({ timeout: 25_000 })
    expect(await idbCount(display, 'photoReceipts')).toBe(1)
    expect(await idbCount(display, 'assets')).toBe(1)
  } finally {
    await ctxDisplay.close()
    await ctxControl.close()
  }
})

test('屏端当前不是相册时，收到照片给一次轻提示', async ({ browser, request }) => {
  const created = await request.post('/api/spaces', { data: { name: '照片提示测试' } })
  expect(created.status()).toBe(201)
  const space = (await created.json()) as SpacePayload
  const query = `?space=${encodeURIComponent(space.spaceId)}&token=${encodeURIComponent(space.token)}&noOnboarding=1`
  const controlDoc = buildDoc([{ id: 'b1_album', widget: 'album', props: { albumId: 'default' } }])
  const displayDoc = buildDoc([{ id: 'b1_clock', widget: 'clock', props: {} }])

  const ctxDisplay = await browser.newContext()
  const ctxControl = await browser.newContext()
  try {
    const display = await ctxDisplay.newPage()
    await display.clock.install({ time: nextDaytime() })
    await display.goto(`/display${query}`)
    await seedLocalDoc(display, space.spaceId, displayDoc)
    await expect(block(display, 'clock')).toBeVisible()

    const control = await ctxControl.newPage()
    await control.clock.install({ time: nextDaytime() })
    await control.goto(`/s/${space.spaceId}${query}`)
    await seedLocalDoc(control, space.spaceId, controlDoc)
    await expect(control.getByText(/局域网直连已就绪/)).toBeVisible({ timeout: 25_000 })

    await pickAndSend(control, space.spaceId, noisyPng(640, 480))
    await expect(control.getByText(/已发送到屏幕/)).toBeVisible({ timeout: 25_000 })

    await expect(display.getByRole('status')).toContainText('收到一张照片', { timeout: 15_000 })
    expect(await idbCount(display, 'photoReceipts')).toBe(1)
  } finally {
    await ctxDisplay.close()
    await ctxControl.close()
  }
})
