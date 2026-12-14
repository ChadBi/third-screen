import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

test('显示端首次打开出现三步引导，跳过后续不再重复', async ({ page }) => {
  await page.clock.install({ time: nextDaytime() })
  await page.goto('/display')
  await page.clock.runFor(1_000)

  const dialog = page.getByRole('dialog', { name: '屏端首次使用引导' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('开始使用 · 1/3')).toBeVisible()

  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByText('插上充电器')).toBeVisible()

  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByRole('heading', { name: /添加到主屏|已安装 App/ })).toBeVisible()

  await dialog.getByRole('button', { name: '跳过' }).click()
  await expect(dialog).toBeHidden()

  await page.reload()
  await page.clock.runFor(1_000)
  await expect(page.locator('.display-root')).toBeVisible()
  await expect(page.getByRole('dialog', { name: '屏端首次使用引导' })).toHaveCount(0)
})
