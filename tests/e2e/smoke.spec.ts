import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'
import { openMessages, sendMessage } from './m1-fixtures'

test('控制端可打开并显示空间列表与空间信息', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: '空间' })).toBeVisible()
  await expect(page.getByRole('button', { name: /301 宿舍/ })).toBeVisible()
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
  await openMessages(control)
  await sendMessage(control, '跨标签页同步测试')

  await expect(display.getByText('跨标签页同步测试')).toBeVisible()

  // 刷新后仍保留最后一帧（localStorage 快照）
  await display.reload()
  await expect(display.getByText('跨标签页同步测试')).toBeVisible()
})
