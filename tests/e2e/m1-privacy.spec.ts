import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PNG_BASE64, block, openBlockEditor, openControl, openDisplay, openMessages, seedDoc, sendMessage } from './m1-fixtures'

/**
 * private / local 数据的边界：屏端不出现、空间快照与导出都不带原文。
 * 依据 docs/specs/M1-components.md 4.4 / 5.4 / 8.4（D022 / D043）。
 */

const NOTEBOOK_TEXT = '只有本机能看到的记事本正文'
const PRIVATE_NOTE = '只有我自己能看到的留言'

/** 截获导出 JSON，避免依赖下载文件落盘。 */
async function captureExport(page: Page): Promise<void> {
  await page.addInitScript(() => {
    type ExportWindow = Window & { __exported?: string }
    const target = window as ExportWindow
    const original = URL.createObjectURL.bind(URL)
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      if (blob instanceof Blob) {
        void blob.text().then((text) => {
          target.__exported = text
        })
      }
      return original(blob)
    }
  })
}

async function readExport(page: Page): Promise<string> {
  // 导出入口在空间设置 → 隐私与数据（v2 IA）。
  await page.goto('/s/dorm-301/settings')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出空间数据（JSON）' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^third-screen-.+\.json$/)
  await expect
    .poll(async () => page.evaluate(() => (window as Window & { __exported?: string }).__exported ?? ''))
    .toContain('"events"')
  return page.evaluate(() => (window as Window & { __exported?: string }).__exported ?? '')
}

async function readSnapshot(page: Page): Promise<string> {
  return page.evaluate(
    () => localStorage.getItem('third-screen:snapshot:v1:dorm-301') ?? '',
  )
}

test('notebook：正文不进导出与空间快照，另一台设备只看到空态', async ({ browser }) => {
  const device = await browser.newContext()
  const control = await device.newPage()
  await captureExport(control)
  await seedDoc(control, [
    { id: 'b-note', widget: 'notebook', size: 'lg', props: { title: '留言本' } },
  ])
  await openControl(control)

  const editor = (await openBlockEditor(control, '记事本')).locator('textarea')
  await editor.fill(NOTEBOOK_TEXT)
  await expect(control.getByText(`${NOTEBOOK_TEXT.length}/20000 字`)).toBeVisible()

  const exported = await readExport(control)
  expect(exported).not.toContain(NOTEBOOK_TEXT)
  expect(await readSnapshot(control)).not.toContain(NOTEBOOK_TEXT)

  // 另一台设备：文档同步过去，但本机没有 privateStore。
  const other = await browser.newContext()
  const otherDisplay = await other.newPage()
  await seedDoc(otherDisplay, [
    { id: 'b-note', widget: 'notebook', size: 'lg', props: { title: '留言本' } },
  ])
  await openDisplay(otherDisplay)

  const notebook = block(otherDisplay, 'notebook')
  await expect(notebook).toContainText('还没有内容')
  await expect(notebook).toContainText('在控制端写下第一句')
  await expect(notebook).not.toContainText(NOTEBOOK_TEXT)

  await device.close()
  await other.close()
})

test('album：照片不在文档/导出/快照里，另一台设备为空态', async ({ browser }) => {
  const device = await browser.newContext()
  const control = await device.newPage()
  await captureExport(control)
  await seedDoc(control, [{ id: 'b-album', widget: 'album', size: 'lg', props: { showCaption: true } }])
  await openControl(control)

  const albumEditor = await openBlockEditor(control, '相册')
  // 排除「发送照片到屏幕」的输入，只选相册自己的上传框（Issue #36）。
  await albumEditor
    .locator('input[type="file"]:not([data-testid="photo-send-input"])')
    .setInputFiles({
      name: '窗外.png',
      mimeType: 'image/png',
      buffer: Buffer.from(PNG_BASE64, 'base64'),
    })
  await expect(control.getByText('本机照片 · 1 张')).toBeVisible()

  const exported = await readExport(control)
  expect(exported).not.toContain('iVBORw0KGgo')
  expect(exported).not.toContain('data:image')
  expect(exported).not.toContain('asset_')

  const snapshot = await readSnapshot(control)
  expect(snapshot).not.toContain('iVBORw0KGgo')
  expect(snapshot).not.toContain('asset_')

  const otherDisplay = await browser.newPage()
  await seedDoc(otherDisplay, [
    { id: 'b-album', widget: 'album', size: 'lg', props: { showCaption: true } },
  ])
  await openDisplay(otherDisplay)
  await expect(block(otherDisplay, 'album')).toContainText('还没有照片')
  await expect(block(otherDisplay, 'album').locator('img')).toHaveCount(0)

  await device.close()
  await otherDisplay.context().close()
})

test('board：private 留言只在控制端，不进屏端、快照与导出', async ({ browser }) => {
  const device = await browser.newContext()
  const control = await device.newPage()
  await captureExport(control)
  await seedDoc(control, [
    { id: 'b-board', widget: 'board', size: 'lg', props: { source: 'feed', order: 'latest' } },
  ])
  await openControl(control)

  const display = await device.newPage()
  await openDisplay(display)

  await openMessages(control)
  await sendMessage(control, PRIVATE_NOTE, { visibility: '仅自己' })

  await expect(control.getByText(PRIVATE_NOTE)).toBeVisible()
  await expect(control.getByText(/仅自己/).first()).toBeVisible()
  await expect(display.getByText(PRIVATE_NOTE)).toHaveCount(0)

  const exported = await readExport(control)
  expect(exported).not.toContain(PRIVATE_NOTE)

  const snapshot = await readSnapshot(control)
  expect(snapshot).not.toContain(PRIVATE_NOTE)

  // 刷新屏端后仍然不会出现。
  await display.reload()
  await expect(display.getByText(PRIVATE_NOTE)).toHaveCount(0)

  await device.close()
})
