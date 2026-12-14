import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

interface SpacePayload {
  spaceId: string
  token: string
}

test('P2P 双端建链、断网存活与恢复无重复', async ({ browser, request }) => {
  const created = await request.post('/api/spaces', { data: { name: 'P2P 测试空间' } })
  expect(created.status()).toBe(201)
  const space = (await created.json()) as SpacePayload
  const query = `?space=${encodeURIComponent(space.spaceId)}&token=${encodeURIComponent(space.token)}&noOnboarding=1`

  // 两个独立 context：各自持有 WebRTC 与 cloud session，模拟两台设备。
  const ctxA = await browser.newContext()
  const ctxB = await browser.newContext()
  try {
    const display = await ctxB.newPage()
    await display.clock.install({ time: nextDaytime() })
    await display.goto(`/display${query}`)
    await expect(display.locator('[data-role="main"]')).toBeVisible()

    const control = await ctxA.newPage()
    await control.goto(`/${query}`)

    // 协商完成：控制端页脚出现「局域网」，说明 ≥1 条 P2P DataChannel 已 open。
    await expect(control.getByText(/局域网/)).toBeVisible({ timeout: 20_000 })

    await control.getByLabel('发到屏上').fill('P2P 直连同步')
    await control.getByRole('button', { name: '发到屏上' }).click()
    await expect(display.getByText('P2P 直连同步')).toBeVisible({ timeout: 10_000 })

    // 断两端 cloud：若 P2P DataChannel 存活则消息直达；若 WebRTC 也被离线掐断，
    // 则事件留队列，恢复后由 cloud 补发。两种路径最终都应到达且靠 id 去重不重复。
    await ctxA.setOffline(true)
    await ctxB.setOffline(true)

    await control.getByLabel('发到屏上').fill('断网仍同步')
    await control.getByRole('button', { name: '发到屏上' }).click()

    await ctxA.setOffline(false)
    await ctxB.setOffline(false)
    await expect(display.getByText('断网仍同步')).toBeVisible({ timeout: 20_000 })
    await expect(display.getByText('断网仍同步')).toHaveCount(1)
  } finally {
    await ctxA.close()
    await ctxB.close()
  }
})
