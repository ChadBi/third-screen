import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'
import { openMessages, sendMessage } from './m1-fixtures'

test('清空空间数据后两端同步回到今天', async ({ context }) => {
  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto('/display?noOnboarding=1')
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  const control = await context.newPage()
  await openMessages(control)
  await sendMessage(control, '清空前的留言')
  await expect(display.getByText('清空前的留言')).toBeVisible()

  await control.goto('/s/dorm-301/settings')
  await control.getByRole('button', { name: /清空空间数据/ }).click()
  await control.getByRole('button', { name: '确认清空' }).click()

  await expect(control.getByText('空间数据已清空')).toBeVisible()
  await expect(display.getByText('清空前的留言')).toHaveCount(0)
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  await control.goto('/s/dorm-301/messages')
  await expect(control.getByText('还没有留言，发第一条。')).toBeVisible()

  // 清空后刷新仍没有旧留言
  await display.reload()
  await expect(display.getByText('清空前的留言')).toHaveCount(0)
})
