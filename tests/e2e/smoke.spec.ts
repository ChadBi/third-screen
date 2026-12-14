import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

test('控制端可打开并显示空间信息', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: '第三块屏' })).toBeVisible()
  await expect(page.getByText('301 宿舍')).toBeVisible()
})

test('屏端可打开并渲染四槽布局', async ({ page }) => {
  await page.clock.install({ time: nextDaytime() })
  await page.goto('/display?noOnboarding=1')

  await expect(page.locator('[data-role="main"]')).toBeVisible()
  await expect(page.locator('[data-role="ticker"]')).toBeVisible()
})

test('控制端发送留言后屏端实时出现', async ({ context }) => {
  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto('/display?noOnboarding=1')
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  const control = await context.newPage()
  await control.goto('/')
  await control.getByLabel('发到屏上').fill('跨标签页同步测试')
  await control.getByRole('button', { name: '发到屏上' }).click()

  await expect(display.getByText('跨标签页同步测试')).toBeVisible()

  // 刷新后仍保留最后一帧（localStorage 快照）
  await display.reload()
  await expect(display.getByText('跨标签页同步测试')).toBeVisible()
})
