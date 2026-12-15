import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DEFAULT_SPACE, seedDoc } from './m1-fixtures'

const spacePath = `/s/${DEFAULT_SPACE}`

/** 21 条路由（含 not-found 之外的 19 条控制端页面）逐条直达。 */
const ROUTES: Array<{ path: string; expected: string; primary?: boolean }> = [
  { path: '/', expected: '空间', primary: true },
  { path: '/new', expected: '新建空间 1/3' },
  { path: '/join', expected: '配对码' },
  { path: '/settings', expected: '设置', primary: true },
  { path: '/settings/server', expected: '新地址' },
  { path: '/settings/about', expected: '关于与诊断' },
  { path: spacePath, expected: '编辑这块屏' },
  { path: `${spacePath}/screen`, expected: '开始编辑' },
  { path: `${spacePath}/screen/add`, expected: '添加组件' },
  { path: `${spacePath}/templates`, expected: '模板库' },
  { path: `${spacePath}/ai`, expected: '一句话造屏' },
  { path: `${spacePath}/messages`, expected: '留言' },
  { path: `${spacePath}/photos`, expected: '照片' },
  { path: `${spacePath}/members`, expected: '成员' },
  { path: `${spacePath}/settings`, expected: '空间设置' },
  { path: `${spacePath}/settings/connection`, expected: '连接与配对' },
  { path: `${spacePath}/settings/rules`, expected: '空间规则' },
  { path: `${spacePath}/screen/nope`, expected: '找不到这个组件' },
  { path: `${spacePath}/screen/nope/data`, expected: '找不到这个组件' },
]

/** 88cee98 之前 /screens 是预留多屏路由；现在必须回落到唯一那块屏。 */
test('预留多屏路由回落到单屏', async ({ page }) => {
  await page.goto(`${spacePath}/screens`)
  await expect(page).toHaveURL(new RegExp(`${spacePath}/screen$`))
  await expect(page.getByRole('button', { name: '开始编辑' })).toBeVisible()
})

test('19 条控制端路由都能直达，二级页都有返回', async ({ page }) => {
  // 桌面宽度下侧栏常驻，避免 4 个 tab 文案与页面标题同名造成歧义。
  await page.setViewportSize({ width: 1440, height: 900 })

  for (const route of ROUTES) {
    await page.goto(route.path)
    await expect(page.getByText(route.expected, { exact: false }).first()).toBeVisible()

    if (route.primary) {
      await expect(page.getByLabel('返回')).toHaveCount(0)
    } else {
      await expect(page.getByLabel('返回')).toBeVisible()
    }
  }
})

test('一级导航固定 4 项，二级页隐藏', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })

  for (const path of ['/', spacePath, `${spacePath}/templates`, `${spacePath}/ai`, '/settings']) {
    await page.goto(path)
    const nav = page.getByRole('navigation', { name: '底部导航' })
    await expect(nav).toBeVisible()
    for (const label of ['空间', '模板', '造屏', '设置']) {
      await expect(nav.getByRole('button', { name: label })).toBeVisible()
    }
  }

  await page.goto(`${spacePath}/messages`)
  await expect(page.getByRole('navigation', { name: '底部导航' })).toHaveCount(0)
  await expect(page.getByLabel('返回')).toBeVisible()
})

test('返回逐层向上：数据 → 配置 → 画布 → 空间 → 列表', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-todo', widget: 'todo', size: 'lg' },
    { id: 'b-clock', widget: 'clock', size: 'hero' },
  ])
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto(`${spacePath}/screen`)
  await page.getByRole('button', { name: /2\. 时钟/ }).click()
  await expect(page).toHaveURL(new RegExp(`${spacePath}/screen/b-clock$`))

  await page.getByLabel('返回').click()
  await expect(page).toHaveURL(new RegExp(`${spacePath}/screen$`))

  await page.getByLabel('返回').click()
  await expect(page).toHaveURL(new RegExp(`${spacePath}$`))

  await page.getByLabel('返回').click()
  await expect(page).toHaveURL(/\/$/)
})

test('画布与配置拆开：配置页不再内联数据编辑器', async ({ page }) => {
  await seedDoc(page, [{ id: 'b-todo', widget: 'todo', size: 'lg' }])
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto(`${spacePath}/screen`)
  await page.locator('button[aria-expanded]').filter({ hasText: '待办' }).first().click()

  await expect(page.getByRole('button', { name: '完成' })).toBeVisible()
  await expect(page.getByPlaceholder('添加一条待办')).toHaveCount(0)

  await page.getByRole('button', { name: '管理待办清单' }).click()
  await expect(page).toHaveURL(new RegExp(`/screen/b-todo/data$`))
  await expect(page.getByPlaceholder('添加一条待办')).toBeVisible()
  await expect(page.getByText('这些数据在空间内同步')).toBeVisible()
})

test('v1 的今天面板与投票入口已删除', async ({ page }) => {
  await page.goto(spacePath)
  for (const label of ['投一票', '换个配色', '换一句话', '今天屏']) {
    await expect(page.getByText(label, { exact: true })).toHaveCount(0)
  }

  await page.goto(`${spacePath}/screen/add`)
  await expect(page.getByRole('button', { name: /投票/ })).toHaveCount(0)
})

test('未加入空间：列表空态与深链守卫都可回列表', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear()
    localStorage.setItem('third-screen:no-local-space:v1', '1')
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: '还没有空间' })).toBeVisible()
  await expect(page.getByRole('button', { name: '新建空间' })).toBeVisible()
  await expect(page.getByRole('button', { name: '输入配对码' })).toBeVisible()

  await page.goto(`${spacePath}/screen`)
  await expect(page.getByRole('heading', { name: '还没有空间' })).toBeVisible()
  await page.getByRole('button', { name: '新建空间' }).click()
  await expect(page).toHaveURL(/\/new$/)

  // 「只用这台手机」把本机空间建回来
  await page.goto('/')
  await page.getByRole('button', { name: '只用这台手机' }).click()
  await expect(page).toHaveURL(new RegExp(`${spacePath}$`))
  await expect(page.getByRole('button', { name: '编辑这块屏' })).toBeVisible()
})

test('空间 id 对不上时给可返回的错误页', async ({ page }) => {
  await page.goto('/s/other-space-9')
  await expect(page.getByText('空间不存在')).toBeVisible()
  await page.getByRole('button', { name: '回到空间列表' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('令牌失效守卫：不泄露内容，指向连接与配对', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'third-screen:cloud:v1',
      JSON.stringify({ spaceId: 'aaaaaaa1', token: 't'.repeat(40) }),
    )
  })
  await page.route('**/api/rooms/**', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' }),
  )

  await page.goto('/s/aaaaaaa1')
  await expect(page.getByText('登录已失效')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('编辑这块屏')).toHaveCount(0)
  await page.getByRole('button', { name: '去连接与配对' }).click()
  await expect(page).toHaveURL(/\/settings\/connection$/)
})

test('列表内空态齐全', async ({ page }) => {
  // 默认空间带着欢迎语，先清空再验空态。
  await page.goto(`${spacePath}/settings`)
  await page.getByRole('button', { name: /清空空间数据/ }).click()
  await page.getByRole('button', { name: '确认清空' }).click()
  await expect(page.getByText('空间数据已清空')).toBeVisible()

  await page.goto(`${spacePath}/messages`)
  await expect(page.getByText('还没有留言，发第一条。')).toBeVisible()

  await page.goto(`${spacePath}/photos`)
  await expect(page.getByText(/还没有照片/)).toBeVisible()
})

test('配置页是单栏限宽，桌面也不会拉宽', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${spacePath}/settings`)

  const width = await page
    .locator('main > div')
    .first()
    .evaluate((node) => node.getBoundingClientRect().width)
  expect(width).toBeLessThanOrEqual(641)
})

test('桌面双栏只出现在空间详情与画布', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])

  await page.goto(spacePath)
  const detail = await page
    .locator('main .grid')
    .first()
    .evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length)
  expect(detail).toBe(2)

  await page.goto(`${spacePath}/screen`)
  const canvas = await page
    .locator('main .grid')
    .first()
    .evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length)
  expect(canvas).toBe(2)

  await page.goto(`${spacePath}/messages`)
  expect(await page.locator('main .grid').count()).toBe(0)
})

/** 触控目标 ≥44、文字 ≥12：最容易被旧样式拖回去的两条硬指标。 */
async function auditPage(page: Page): Promise<{ small: string[]; tiny: string[] }> {
  await page.locator('main').waitFor()
  return page.evaluate(() => {
    const small: string[] = []
    for (const node of Array.from(document.querySelectorAll<HTMLElement>('main button, main a'))) {
      const box = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      if (box.width < 1 || box.height < 1 || style.visibility === 'hidden') continue
      if (box.height < 43.5) {
        small.push(`${node.textContent?.trim().slice(0, 12) || node.getAttribute('aria-label')}=${box.height}`)
      }
    }

    const tiny: string[] = []
    const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT)
    let current: Node | null = walker.nextNode()
    while (current) {
      const text = current.textContent?.trim() ?? ''
      const parent = current.parentElement
      if (text && parent && !parent.closest('.display-root, [data-role], svg')) {
        const size = Number.parseFloat(getComputedStyle(parent).fontSize)
        if (size < 11.5) tiny.push(`${size}:${text.slice(0, 10)}`)
      }
      current = walker.nextNode()
    }

    return { small, tiny }
  })
}

test('移动端关键页：触控 ≥44、字号 ≥12', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-clock', widget: 'clock', size: 'hero' },
    { id: 'b-todo', widget: 'todo', size: 'lg' },
  ])
  await page.setViewportSize({ width: 390, height: 844 })

  for (const path of [
    '/',
    spacePath,
    `${spacePath}/screen`,
    `${spacePath}/screen/b-todo`,
    `${spacePath}/messages`,
    `${spacePath}/templates`,
    '/settings',
  ]) {
    await page.goto(path)
    const audit = await auditPage(page)
    expect(audit.small, `${path} 触控 <44`).toEqual([])
    expect(audit.tiny, `${path} 字号 <12`).toEqual([])
  }
})

test('未应用的修改在返回时拦截一次', async ({ page }) => {
  await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero' }])
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto(`${spacePath}/screen`)
  await page.getByRole('button', { name: /外观/ }).click()
  await page.getByRole('group', { name: '字号' }).getByRole('button', { name: '115%' }).click()
  await expect(page.getByRole('button', { name: '应用' })).toBeVisible()

  await page.getByLabel('返回').click()
  const sheet = page.getByRole('dialog', { name: '还有未应用的修改' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: '继续编辑' }).click()
  await expect(page).toHaveURL(new RegExp(`${spacePath}/screen$`))

  await page.getByLabel('返回').click()
  await page.getByRole('button', { name: '放弃修改' }).click()
  await expect(page).toHaveURL(new RegExp(`${spacePath}$`))
})

test('危险操作先确认再执行', async ({ page }) => {
  await page.goto(`${spacePath}/settings`)

  await page.getByRole('button', { name: /清空空间数据/ }).click()
  const confirm = page.getByRole('button', { name: '确认清空' })
  await expect(confirm).toBeVisible()
  await page.getByRole('button', { name: '取消' }).last().click()
  await expect(confirm).toHaveCount(0)

  await page.getByRole('button', { name: /清空空间数据/ }).click()
  await confirm.click()
  await expect(page.getByText('空间数据已清空')).toBeVisible()
})
