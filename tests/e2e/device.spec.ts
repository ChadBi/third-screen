import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

test('屏端可打开设置并切换低配模式', async ({ page }) => {
  await page.clock.install({ time: nextDaytime() })
  await page.goto('/display')

  await expect(page.locator('[data-slot="main"]')).toBeVisible()

  await page.getByRole('button', { name: '屏端设置' }).click()
  await expect(page.getByRole('dialog', { name: '屏端设置' })).toBeVisible()
  await expect(page.getByText('本机能力')).toBeVisible()

  await page.getByRole('button', { name: /强制低配/ }).click()
  await expect(page.locator('main.display-root')).toHaveAttribute('data-low-power', 'true')

  // 刷新后仍保持低配偏好（按设备存储）
  await page.reload()
  await expect(page.locator('main.display-root')).toHaveAttribute('data-low-power', 'true')
})

test('断网后保留最后一帧，不白屏', async ({ context }) => {
  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto('/display')
  await expect(display.locator('[data-slot="main"]')).toBeVisible()

  const control = await context.newPage()
  await control.goto('/')
  await control.getByLabel('发到屏上').fill('断网前的最后一帧')
  await control.getByRole('button', { name: '发到屏上' }).click()

  await expect(display.getByText('断网前的最后一帧')).toBeVisible()

  await context.setOffline(true)
  await expect(display.locator('[data-slot="main"]')).toBeVisible()
  await expect(display.getByText('断网前的最后一帧')).toBeVisible()
})
