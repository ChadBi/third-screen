import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DEFAULT_SPACE, seedDoc } from './m1-fixtures'

const spacePath = `/s/${DEFAULT_SPACE}`
const MOBILE = { width: 390, height: 844 }
const DESKTOP = { width: 1440, height: 900 }

/** 走查 P0：先确认本机空间存在（快照由 init 落盘，seedDoc 后打开任意页面即可）。 */
async function seedLocalSpace(page: Page, name = '走查本机空间'): Promise<void> {
  await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])
  await page.goto('/')
  const key = `third-screen:snapshot:v1:${DEFAULT_SPACE}`
  await page.waitForFunction((storageKey) => localStorage.getItem(storageKey) !== null, key)
  await page.evaluate(
    ({ storageKey, value }) => {
      const record = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as {
        space?: Record<string, unknown>
      }
      if (!record.space) throw new Error('本机快照还没写入')
      record.space.name = value
      localStorage.setItem(storageKey, JSON.stringify(record))
    },
    { storageKey: key, value: name },
  )
}

test.describe('P0 本机空间重建先确认', () => {
  test('/new 第 3 步：已有本机空间时二次确认，取消不清空', async ({ page }) => {
    await page.setViewportSize(MOBILE)
    await seedLocalSpace(page)

    await page.goto('/new')
    await page.getByLabel('空间名称').fill('走查验收')
    await page.getByRole('button', { name: '下一步' }).click()
    await page.getByRole('button', { name: '下一步' }).click()

    // 空间注册表落地前，本机入口只可能是「重置」而不是「新建第二个」。
    await expect(page.getByRole('button', { name: /^重置本机空间/ })).toBeVisible()
    await page.getByRole('button', { name: '完成创建' }).click()

    const dialog = page.getByRole('dialog', { name: '重置本机空间？' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('走查本机空间')
    await expect(dialog).toContainText('会被清空')

    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/\/new$/)

    await page.getByRole('button', { name: '完成创建' }).click()
    await page.getByRole('button', { name: '重置并继续' }).click()
    await expect(page).toHaveURL(new RegExp(`${spacePath}$`))
    await expect(page.getByRole('heading', { name: '走查验收' })).toBeVisible()
  })

  test('/join 的「重置本机空间」走同一个确认', async ({ page }) => {
    await page.setViewportSize(MOBILE)
    await seedLocalSpace(page, '玄关屏')

    await page.goto('/join')
    await page.getByRole('button', { name: '重置本机空间' }).click()

    const dialog = page.getByRole('dialog', { name: '重置本机空间？' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('玄关屏')

    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/\/join$/)

    await page.getByRole('button', { name: '重置本机空间' }).click()
    await page.getByRole('button', { name: '重置并继续' }).click()
    await expect(page).toHaveURL(new RegExp(`${spacePath}$`))
  })

  test('没有本机空间时不打扰用户，直接创建', async ({ page }) => {
    await page.setViewportSize(MOBILE)
    await page.addInitScript(() => {
      localStorage.clear()
      localStorage.setItem('third-screen:no-local-space:v1', '1')
    })

    await page.goto('/join')
    await page.getByRole('button', { name: '重置本机空间' }).click()

    await expect(page.getByRole('dialog', { name: '重置本机空间？' })).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`${spacePath}$`))
  })
})

test.describe('P1 视觉与可用性', () => {
  test('模板库 4 个分组在 390 宽一屏放下', async ({ page }) => {
    await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])
    await page.setViewportSize(MOBILE)
    await page.goto(`${spacePath}/templates`)

    for (const label of ['时间日程', '家人留言', '待办专注', '照片创作']) {
      await expect(page.getByRole('button', { name: label })).toBeInViewport()
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    )
    expect(overflow).toBe(false)

    await page.getByRole('button', { name: '照片创作' }).click()
    await expect(page.getByRole('button', { name: '照片创作' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  test('9:16 预览有边框与标签，桌面铺满所在列宽', async ({ page }) => {
    await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])
    await page.setViewportSize(MOBILE)
    await page.goto(`${spacePath}/screen`)

    const frame = page.getByLabel('9:16 预览')
    await expect(frame).toBeVisible()
    const border = await frame.evaluate((node) => getComputedStyle(node).borderTopWidth)
    expect(border).toBe('1px')
    await expect(page.getByText('9:16 预览', { exact: true })).toBeVisible()

    await page.setViewportSize(DESKTOP)
    await page.goto(`${spacePath}/screen`)
    const desktopBox = await page.getByLabel('9:16 预览').boundingBox()
    // 桌面预览铺满 320px 右列，不再固定 240。
    expect(desktopBox?.width ?? 0).toBeGreaterThan(300)
  })

  test('组件行用真实的上移/下移按钮，热区 ≥44', async ({ page }) => {
    await seedDoc(page, [
      { id: 'b-clock', widget: 'clock', size: 'hero' },
      { id: 'b-todo', widget: 'todo', size: 'lg' },
    ])
    await page.setViewportSize(MOBILE)
    await page.goto(`${spacePath}/screen`)

    const up = page.getByRole('button', { name: '上移待办' })
    const down = page.getByRole('button', { name: '下移待办' })
    for (const button of [up, down]) {
      const box = await button.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
    }

    await up.click()
    await expect(page.getByRole('button', { name: /^1\. 待办/ })).toBeVisible()
    await down.click()
    await expect(page.getByRole('button', { name: /^1\. 时钟/ })).toBeVisible()
  })

  test('块配置只渲染支持的分区/尺寸，并说明原因', async ({ page }) => {
    await seedDoc(page, [
      { id: 'b-todo', widget: 'todo', size: 'lg' },
      { id: 'b-weather', widget: 'weather', size: 'md' },
    ])
    await page.setViewportSize(MOBILE)

    // todo 只支持主区/侧栏：不再渲染三个置灰项，直接说明限制。
    await page.goto(`${spacePath}/screen/b-todo`)
    const roles = page.getByRole('group', { name: '分区' })
    await expect(roles.getByRole('button')).toHaveCount(2)
    await expect(page.getByText('只支持 主区、侧栏，其他分区不适用这个组件。')).toBeVisible()

    // weather 没有 hero 尺寸：整屏直接不出现。
    await page.goto(`${spacePath}/screen/b-weather`)
    await expect(page.getByRole('group', { name: '分区' }).getByRole('button')).toHaveCount(4)
    await expect(
      page.getByText('只支持 顶部、主区、侧栏、页脚，其他分区不适用这个组件。'),
    ).toBeVisible()
    const sizes = page.getByRole('group', { name: '尺寸' })
    await expect(sizes.getByRole('button')).toHaveCount(3)
    await expect(sizes.getByRole('button', { name: '整屏' })).toHaveCount(0)
    await expect(page.locator('main button:disabled')).toHaveCount(0)
  })

  test('块配置的选择项：2–5 项分段、多项 sheet，输入 16px', async ({ page }) => {
    await seedDoc(page, [
      { id: 'b-clock', widget: 'clock', size: 'lg' },
      { id: 'b-weather', widget: 'weather', size: 'md' },
      { id: 'b-board', widget: 'board', size: 'lg' },
    ])
    await page.setViewportSize(MOBILE)

    await page.goto(`${spacePath}/screen/b-clock`)
    await expect(page.locator('main select')).toHaveCount(0)
    const format = page.getByRole('group', { name: '时间格式' })
    await expect(format.getByRole('button')).toHaveCount(3)
    await format.getByRole('button', { name: 'HH:mm', exact: true }).click()
    await expect(format.getByRole('button', { name: 'HH:mm', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await page.goto(`${spacePath}/screen/b-weather`)
    const cityTrigger = page.locator('main button[aria-haspopup="dialog"]')
    await cityTrigger.click()
    const sheet = page.getByRole('dialog', { name: '城市（内置表，不使用定位）' })
    await expect(sheet).toBeVisible()
    expect(await cityTrigger.evaluate((node) => getComputedStyle(node).fontSize)).toBe('16px')
    await sheet.getByRole('button', { name: '上海' }).click()
    await expect(sheet).toHaveCount(0)
    await expect(cityTrigger).toContainText('上海')

    await page.goto(`${spacePath}/screen/b-board`)
    const textareaSize = await page
      .locator('main textarea')
      .first()
      .evaluate((node) => getComputedStyle(node).fontSize)
    expect(textareaSize).toBe('16px')
  })

  test('viewport 声明 interactive-widget，键盘不会盖住底部操作条', async ({ page }) => {
    await page.goto('/new')
    const content = await page.locator('meta[name="viewport"]').getAttribute('content')
    expect(content).toContain('interactive-widget=resizes-content')
  })

  test('桌面组件配置是 480px 抽屉，画布保持可见', async ({ page }) => {
    await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])
    await page.setViewportSize(DESKTOP)
    await page.goto(`${spacePath}/screen/b-clock`)

    const drawer = page.getByRole('complementary', { name: '组件配置' })
    await expect(drawer).toBeVisible()
    expect((await drawer.boundingBox())?.width ?? 0).toBe(480)
    // 画布仍在：组件列表、添加组件、预览都在。
    await expect(page.getByRole('button', { name: '添加组件' })).toBeVisible()
    await expect(page.getByLabel('9:16 预览')).toBeVisible()

    await drawer.getByRole('button', { name: '完成' }).click()
    await expect(page).toHaveURL(new RegExp(`${spacePath}/screen$`))
  })

  test('移动端组件配置仍是整页表单', async ({ page }) => {
    await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])
    await page.setViewportSize(MOBILE)
    await page.goto(`${spacePath}/screen/b-clock`)

    await expect(page.getByRole('complementary', { name: '组件配置' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '完成' })).toBeVisible()
    await expect(page.getByRole('button', { name: '添加组件' })).toHaveCount(0)
  })

  test('画布「应用」至少 44px、文字 16px', async ({ page }) => {
    await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])
    await page.setViewportSize(MOBILE)
    await page.goto(`${spacePath}/screen`)

    await page.getByRole('button', { name: /外观/ }).click()
    await page.getByRole('group', { name: '字号' }).getByRole('button', { name: '115%' }).click()

    const apply = page.getByRole('button', { name: '应用' })
    expect((await apply.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect(await apply.evaluate((node) => getComputedStyle(node).fontSize)).toBe('16px')
  })
})

test('P1-9 AI 生成中给进度、可取消，慢于 5 秒说明原因，改输入有状态', async ({ page, request }) => {
  const created = await request.post('/api/spaces', { data: { name: 'AI 进度走查' } })
  expect(created.status()).toBe(201)
  const space = (await created.json()) as { spaceId: string; token: string }

  // 故意拖慢模型响应，覆盖「生成中」的三种状态。
  await page.route('**/api/ai/compile', async (route) => {
    const response = await route.fetch()
    await new Promise((resolve) => setTimeout(resolve, 6_500))
    await route.fulfill({ response }).catch(() => {})
  })

  const query = `?space=${encodeURIComponent(space.spaceId)}&token=${encodeURIComponent(space.token)}&noOnboarding=1`
  await page.goto(`/s/${space.spaceId}/ai${query}`)

  const prompt = page.getByLabel('一句话造屏')
  await prompt.fill('做一个大时钟，显示日期和星期')
  await page.getByRole('button', { name: '生成预览' }).click()

  const progress = page.getByRole('status').filter({ hasText: '正在生成预览 · 已等' })
  await expect(progress).toBeVisible()
  await expect(progress.getByRole('button', { name: '取消' })).toBeVisible()

  // 超过 5 秒要给原因，而不是只把按钮变灰。
  await expect(progress).toContainText('比平时慢', { timeout: 12_000 })

  // 生成期间改输入，必须说清这次结果对应的是哪一句。
  await prompt.fill('改成玄关信息板')
  await expect(progress).toContainText('输入已改动')

  await progress.getByRole('button', { name: '取消' }).click()
  await expect(page.getByText('已取消生成，屏端保持上一版')).toBeVisible()
  await expect(page.getByRole('button', { name: '应用这块屏' })).toHaveCount(0)
})
