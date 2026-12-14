import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

test('清空空间数据后两端同步回到今天', async ({ context }) => {
  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto('/display?noOnboarding=1')
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  const control = await context.newPage()
  await control.goto('/')
  await control.getByLabel('发到屏上').fill('清空前的留言')
  await control.getByRole('button', { name: '发到屏上' }).click()
  await expect(display.getByText('清空前的留言')).toBeVisible()

  await control.getByRole('button', { name: '清空空间数据' }).click()
  await control.getByRole('button', { name: '确认清空' }).click()

  await expect(control.getByText('还没有留言，发第一条。')).toBeVisible()
  await expect(display.getByText('清空前的留言')).toHaveCount(0)
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  // 清空后刷新仍没有旧留言
  await display.reload()
  await expect(display.getByText('清空前的留言')).toHaveCount(0)
})
