import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'
import { sendMessage } from './m1-fixtures'

interface SpacePayload {
  spaceId: string
  token: string
  code: string
}

test('云端双端同步、断线补发与错误令牌拒绝', async ({ context, request }) => {
  const health = await request.get('/health')
  expect(health.ok()).toBeTruthy()

  const healthBody = (await health.json()) as { version: string; time: string }
  expect(healthBody.version).toBe('2.2.0')
  expect(Number.isNaN(Date.parse(healthBody.time))).toBe(false)

  const created = await request.post('/api/spaces', { data: { name: '云端测试空间' } })
  expect(created.status()).toBe(201)

  const space = (await created.json()) as SpacePayload
  expect(space.spaceId).toMatch(/^[a-z0-9]{8,32}$/)
  expect(space.token.length).toBeGreaterThanOrEqual(32)
  expect(space.code).toMatch(/^\d{6}$/)

  // noP2P 隔离：本用例验证纯 Cloud 断线补发，禁用 P2P 避免同 context 双页直连干扰。
  const query = `?space=${encodeURIComponent(space.spaceId)}&token=${encodeURIComponent(space.token)}&noP2P=1&noOnboarding=1`

  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto(`/display${query}`)
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  const control = await context.newPage()
  await control.goto(`/s/${space.spaceId}/messages${query}`)
  await sendMessage(control, '云端同步测试')

  await expect(display.getByText('云端同步测试')).toBeVisible({ timeout: 10_000 })

  // 断线：先回到空间详情确认进入离线态，再回留言页发一条只进本地队列的留言。
  // 全程用客户端导航，离线时不做整页跳转。
  await control.getByLabel('返回').click()
  await context.setOffline(true)
  await expect(control.getByText(/离线/).first()).toBeVisible({ timeout: 10_000 })

  await control.getByRole('button', { name: '发留言' }).click()
  await sendMessage(control, '断线补发测试')
  await expect(display.getByText('断线补发测试')).toHaveCount(0)

  await context.setOffline(false)
  await expect(display.getByText('断线补发测试')).toBeVisible({ timeout: 20_000 })

  // 错误令牌：拒绝且不泄露房间内容
  const denied = await request.get(`/api/rooms/${space.spaceId}/snapshot?token=wrong-token`)
  expect(denied.status()).toBe(401)

  const deniedBody = await denied.text()
  expect(deniedBody).not.toContain('云端测试空间')
})
