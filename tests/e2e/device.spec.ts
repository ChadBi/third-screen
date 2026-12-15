import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'
import { sendMessage } from './m1-fixtures'

test('屏端可打开设置并切换低配模式', async ({ page }) => {
  await page.clock.install({ time: nextDaytime() })
  await page.goto('/display?noOnboarding=1')

  await expect(page.locator('[data-role="main"]')).toBeVisible()

  await page.getByRole('button', { name: '屏端设置' }).click()
  await expect(page.getByRole('dialog', { name: '屏端设置' })).toBeVisible()
  await expect(page.getByText('本机能力')).toBeVisible()

  await page.getByRole('button', { name: /强制低配/ }).click()
  await expect(page.locator('.display-root')).toHaveAttribute('data-low-power', 'true')

  // 刷新后仍保持低配偏好（按设备存储）
  await page.reload()
  await expect(page.locator('.display-root')).toHaveAttribute('data-low-power', 'true')
})

test('断网后保留最后一帧，不白屏', async ({ context }) => {
  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto('/display?noOnboarding=1')
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  const control = await context.newPage()
  await control.goto('/s/dorm-301/messages')
  await sendMessage(control, '断网前的最后一帧')

  await expect(display.getByText('断网前的最后一帧')).toBeVisible()

  await context.setOffline(true)
  await expect(display.locator('[data-role="main"]')).toBeVisible()
  await expect(display.getByText('断网前的最后一帧')).toBeVisible()

  // 恢复联网：保留最后一帧并继续接收新内容，不需要手动刷新。
  await context.setOffline(false)
  await sendMessage(control, '恢复后的新留言')
  await expect(display.getByText('恢复后的新留言')).toBeVisible()
})
