import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/** 固定到今天的某个本地时刻；夜间用例不能依赖运行机器当时的钟点。 */
function atLocal(hour: number, minute = 0): Date {
  const date = new Date()
  date.setHours(hour, minute, 0, 0)
  return date
}

/** 压暗层是普通 div，直接读 inline opacity，不受 CSS 过渡时序影响。 */
function dimOpacity(page: Page): Promise<string> {
  return page
    .locator('[data-night] > div')
    .first()
    .evaluate((element) => (element as HTMLElement).style.opacity)
}

test('夜间到点压暗，触摸唤醒，30 秒无操作重新压暗', async ({ page }) => {
  await page.clock.install({ time: atLocal(23, 0) })
  await page.goto('/display?noOnboarding=1')

  const night = page.locator('[data-night]')
  await expect(page.locator('[data-role="main"]')).toBeVisible()

  await expect(night).toHaveAttribute('data-night', 'dimmed')
  expect(await dimOpacity(page)).toBe('0.6')

  // 触摸 / 点击任意位置都算唤醒，且压暗层不吃掉这次交互
  await page.mouse.click(8, 8)
  await expect(night).toHaveAttribute('data-night', 'awake')
  expect(await dimOpacity(page)).toBe('0')

  await page.clock.runFor(30_000)
  await expect(night).toHaveAttribute('data-night', 'dimmed')
})

test('夜间时段可改：改为不覆盖当前时刻后立即恢复，且本机保存', async ({ page }) => {
  await page.clock.install({ time: atLocal(23, 30) })
  await page.goto('/display?noOnboarding=1')

  const night = page.locator('[data-night]')
  await expect(night).toHaveAttribute('data-night', 'dimmed')

  await page.getByRole('button', { name: '屏端设置' }).click()
  const dialog = page.getByRole('dialog', { name: '屏端设置' })
  await expect(dialog.getByText(/22:00–次日 07:00/)).toBeVisible()

  // 起点推到 23:45，23:30 就不再命中时段
  await dialog.getByLabel('夜间开始时间').fill('23:45')
  await expect(night).toHaveAttribute('data-night', 'off')

  await dialog.getByRole('button', { name: '关闭', exact: true }).click()
  await page.reload()

  await expect(night).toHaveAttribute('data-night', 'off')
  await page.getByRole('button', { name: '屏端设置' }).click()
  await expect(page.getByLabel('夜间开始时间')).toHaveValue('23:45')
})

test('防烧屏位移默认关闭，高端可开，低端不启用；模式可切到极简时钟', async ({ page }) => {
  await page.clock.install({ time: atLocal(23, 0) })
  await page.goto('/display?noOnboarding=1')

  const root = page.locator('.display-root')
  const night = page.locator('[data-night]')
  await expect(night).toHaveAttribute('data-night', 'dimmed')
  await expect(root).toHaveAttribute('data-night-shift', 'false')

  await page.getByRole('button', { name: '屏端设置' }).click()
  const dialog = page.getByRole('dialog', { name: '屏端设置' })

  await dialog.getByRole('button', { name: /压暗并显示时钟/ }).click()
  await expect(night).toHaveAttribute('data-night-mode', 'dim-clock')
  await expect(night.locator('p')).toHaveText('23:00')

  // 低端档位下即便勾了位移也不生效（D064）
  await dialog.getByRole('button', { name: /高端/ }).click()
  await dialog.getByRole('switch', { name: '防烧屏位移' }).click()
  // 点设置按钮本身也算一次触摸唤醒，30 秒后回到压暗才谈得上位移
  await page.clock.runFor(30_000)
  await expect(night).toHaveAttribute('data-night', 'dimmed')
  await expect(root).toHaveAttribute('data-night-shift', 'true')

  await dialog.getByRole('button', { name: /强制低配/ }).click()
  await page.clock.runFor(30_000)
  await expect(root).toHaveAttribute('data-low-power', 'true')
  await expect(root).toHaveAttribute('data-night-shift', 'false')
})

test('关闭夜间守护后白天与深夜都不压暗', async ({ page }) => {
  await page.clock.install({ time: atLocal(23, 0) })
  await page.goto('/display?noOnboarding=1')

  const night = page.locator('[data-night]')
  await expect(night).toHaveAttribute('data-night', 'dimmed')

  await page.getByRole('button', { name: '屏端设置' }).click()
  await page.getByRole('switch', { name: '夜间守护' }).click()
  await expect(night).toHaveAttribute('data-night', 'off')

  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await page.reload()
  await expect(night).toHaveAttribute('data-night', 'off')
})
