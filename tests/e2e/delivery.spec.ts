import { expect, test } from '@playwright/test'
import { openMessages, sendMessage } from './m1-fixtures'

test('控制端设置显示版本与传输方式', async ({ page }) => {
  await page.goto('/settings')

  await expect(page.getByRole('main').getByText('v2.2.1 · 单机', { exact: true })).toBeVisible()
})

test('可导出空间数据且不包含 private 留言', async ({ page }) => {
  // 在页面脚本执行前截获 Blob，避免测试依赖 Node 文件系统类型。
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

  await openMessages(page)
  await sendMessage(page, '只有我自己能看到', { visibility: '仅自己' })
  await expect(page.getByText('只有我自己能看到')).toBeVisible()

  await page.goto('/s/dorm-301/settings')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: /导出空间数据（JSON）/ }).click()
  const download = await downloadPromise

  expect(download.suggestedFilename()).toMatch(/^third-screen-.+\.json$/)

  await expect
    .poll(async () =>
      page.evaluate(() => (window as Window & { __exported?: string }).__exported ?? ''),
    )
    .toContain('"events"')

  const exported = await page.evaluate(
    () => (window as Window & { __exported?: string }).__exported ?? '',
  )
  expect(exported).toContain('"space"')
  expect(exported).not.toContain('只有我自己能看到')
})
