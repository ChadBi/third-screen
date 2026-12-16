import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

interface SpacePayload {
  spaceId: string
  token: string
  code: string
}

const SESSION_KEY = 'third-screen:cloud:v1'
const MODE_KEY = 'third-screen:display-mode:v1'
const DOC_PREFIX = 'third-screen:doc:v1:'

/**
 * 用 mock registry 顶替 Worker 的配对码索引：
 * 空间与令牌来自真实本地 Worker（控制端建空间），只有「码 → 空间」这一步被替换，
 * 这样能稳定覆盖码错误、码过期等分支，同时保留真实房间与文档同步链路。
 */
async function mockRegistry(page: Page, space: SpacePayload, received: string[]): Promise<void> {
  await page.route('**/api/spaces/join', async (route) => {
    const body = route.request().postDataJSON() as { code?: string }
    const code = body.code ?? ''
    received.push(code)

    if (code === space.code) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ spaceId: space.spaceId, token: space.token }),
      })
      return
    }

    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'pairing_code_invalid' }),
    })
  })
}

/** 模拟 Capacitor 壳：App 内没有 /display 路径，入口判定只看 isNativeShell。 */
async function asAndroidApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Capacitor', {
      configurable: true,
      value: {
        isNativePlatform: () => true,
        getPlatform: () => 'android',
        nativePromise: async () => null,
      },
    })
  })
}

test('App 显示端输入配对码加入空间，控制端改屏能实时到达，退出后回到单机', async ({
  context,
  request,
}) => {
  const created = await request.post('/api/spaces', { data: { name: '显示端加入测试' } })
  expect(created.status()).toBe(201)
  const space = (await created.json()) as SpacePayload

  const display = await context.newPage()
  const received: string[] = []
  await asAndroidApp(display)
  await mockRegistry(display, space, received)

  await display.goto('/display?noOnboarding=1&noP2P=1')

  // 首次打开：先选单机或加入空间
  await expect(display.getByRole('button', { name: /^加入空间/ })).toBeVisible()
  await display.getByRole('button', { name: /^加入空间/ }).click()

  // 错误配对码：明确提示且可重试，不白屏
  await display.getByLabel('配对码').fill('000000')
  await display.getByRole('button', { name: '加入空间' }).click()
  await expect(display.getByRole('alert')).toContainText('配对码无效')
  await expect(display.getByRole('button', { name: '重试' })).toBeVisible()

  // 正确配对码：写入令牌并重载，进入屏端运行时
  await display.getByLabel('配对码').fill(space.code)
  await display.getByRole('button', { name: '加入空间' }).click()
  await expect(display.locator('[data-role="main"]')).toBeVisible({ timeout: 15_000 })

  // 加入成功后屏端会整页重载；直接 evaluate 可能撞上导航（Execution context destroyed），
  // 用 poll 等令牌落盘，读的不再是即将被换掉的上下文。
  await expect
    .poll(() => display.evaluate((key) => localStorage.getItem(key), SESSION_KEY), {
      timeout: 10_000,
    })
    .toContain(space.spaceId)

  // 控制端建好同一空间的会话，并通过编辑器加组件、应用
  const control = await context.newPage()
  const query = `?space=${encodeURIComponent(space.spaceId)}&token=${encodeURIComponent(space.token)}&noP2P=1&noOnboarding=1`
  await control.goto(`/s/${space.spaceId}/screen${query}`)
  await control.getByRole('button', { name: '开始编辑' }).click()
  await control.getByRole('button', { name: '添加组件' }).click()
  await control.getByRole('button', { name: /每日一句/ }).click()
  await control.getByRole('button', { name: '应用' }).click()

  // 改屏到达显示端：本机文档投影出现新增组件
  await expect
    .poll(
      async () =>
        display.evaluate(
          ({ prefix, spaceId }) => {
            const raw = localStorage.getItem(`${prefix}${spaceId}`)
            if (!raw) return false
            const doc = JSON.parse(raw) as { blocks?: Array<{ widget?: string }> }
            return (doc.blocks ?? []).some((block) => block.widget === 'daily-quote')
          },
          { prefix: DOC_PREFIX, spaceId: space.spaceId },
        ),
      { timeout: 20_000 },
    )
    .toBe(true)
  await expect(display.locator('[data-role="main"]')).toBeVisible()

  // 退出空间：回到单机模式，令牌清掉，屏仍然可见
  await display.getByRole('button', { name: '屏端设置' }).click()
  await expect(display.getByText('已加入空间')).toBeVisible()
  await display.getByRole('button', { name: '退出空间' }).click()
  await display.getByRole('button', { name: '确认退出' }).click()

  await expect(display.locator('[data-role="main"]')).toBeVisible({ timeout: 15_000 })
  expect(await display.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toBeNull()
  expect(await display.evaluate((key) => localStorage.getItem(key), MODE_KEY)).toBe('single')

  await display.getByRole('button', { name: '屏端设置' }).click()
  await expect(display.getByRole('button', { name: '加入空间' })).toBeVisible()
  await expect(display.getByText('单机模式：只显示本机内容，不需要网络。')).toBeVisible()
})

test('Web /display?code= 仍可直接加入空间', async ({ context, request }) => {
  const created = await request.post('/api/spaces', { data: { name: 'Web 带码加入' } })
  expect(created.status()).toBe(201)
  const space = (await created.json()) as SpacePayload

  const display = await context.newPage()
  const received: string[] = []
  await mockRegistry(display, space, received)

  await display.goto(`/display?code=${space.code}&noOnboarding=1&noP2P=1`)
  await expect(display.locator('[data-role="main"]')).toBeVisible({ timeout: 15_000 })
  await expect(display.getByRole('button', { name: /加入空间/ })).toHaveCount(0)

  expect(received).toContain(space.code)
  expect(await display.evaluate((key) => localStorage.getItem(key), SESSION_KEY)).toContain(
    space.spaceId,
  )
  // 令牌落到本机后，地址栏不再保留配对码
  expect(display.url()).not.toContain('code=')
})
