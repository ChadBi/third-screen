import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

interface SpacePayload {
  spaceId: string
  token: string
  code: string
}

test('AI 造屏：预览不直接上屏、确认应用、patch 修改与非法输出回退', async ({
  context,
  request,
}) => {
  const created = await request.post('/api/spaces', { data: { name: 'AI 测试空间' } })
  expect(created.status()).toBe(201)

  const space = (await created.json()) as SpacePayload
  const query = `?space=${encodeURIComponent(space.spaceId)}&token=${encodeURIComponent(space.token)}&noOnboarding=1`

  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto(`/display${query}`)
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  const control = await context.newPage()
  await control.goto(`/s/${space.spaceId}/ai${query}`)

  const prompt = control.getByLabel('一句话造屏')
  await prompt.fill('做个深夜模式的屏，写一句今晚早点睡')
  await control.getByRole('button', { name: '生成预览' }).click()

  await expect(control.getByRole('button', { name: '应用这块屏' })).toBeVisible({
    timeout: 15_000,
  })

  // 预览阶段只显示在控制端，屏端保持上一版。
  await expect(display.getByText('今晚早点睡，明天再说')).toHaveCount(0)

  await control.getByRole('button', { name: '应用这块屏' }).click()
  await expect(display.getByText('今晚早点睡，明天再说')).toBeVisible({ timeout: 10_000 })
  await expect(control.getByText('已应用到屏端')).toBeVisible({ timeout: 10_000 })

  // modify 走 patch：只换主题，原有留言必须保留。
  await prompt.fill('换个配色，暖一点')
  await control.getByRole('button', { name: '生成预览' }).click()
  await expect(control.getByRole('button', { name: '应用这块屏' })).toBeVisible({
    timeout: 15_000,
  })
  await control.getByRole('button', { name: '应用这块屏' }).click()
  await expect(display.getByText('今晚早点睡，明天再说')).toBeVisible({ timeout: 10_000 })

  await prompt.fill('INVALID')
  await control.getByRole('button', { name: '生成预览' }).click()
  await expect(control.getByText(/模型返回的屏不合法/)).toBeVisible({ timeout: 15_000 })
  await expect(display.getByText('今晚早点睡，明天再说')).toBeVisible()

  await prompt.fill('我回来了')
  await control.getByRole('button', { name: '生成预览' }).click()
  await expect(control.getByText('这是一条状态或动作，不生成新屏')).toBeVisible({
    timeout: 10_000,
  })
  await expect(control.getByRole('button', { name: '应用这块屏' })).toHaveCount(0)
})

test('单空间超过每分钟配额时返回 429', async ({ request }) => {
  const created = await request.post('/api/spaces', { data: { name: '配额测试空间' } })
  const space = (await created.json()) as SpacePayload

  for (let index = 0; index < 6; index += 1) {
    const response = await request.post('/api/ai/compile', {
      headers: { Authorization: `Bearer ${space.token}` },
      data: { spaceId: space.spaceId, prompt: `配额测试 ${index}` },
    })
    expect(response.status()).toBe(200)
  }

  const limited = await request.post('/api/ai/compile', {
    headers: { Authorization: `Bearer ${space.token}` },
    data: { spaceId: space.spaceId, prompt: '配额测试 超出' },
  })
  expect(limited.status()).toBe(429)
})
