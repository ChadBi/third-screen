import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

test('控制端桌面：侧栏 + 内容限宽，不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  await expect(page.getByRole('heading', { name: '空间' })).toBeVisible()
  await expect(page.getByRole('button', { name: /301 宿舍/ })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '一级导航' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '底部导航' })).toHaveCount(0)

  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }))
  expect(widths.scroll).toBeLessThanOrEqual(widths.inner + 1)

  // 桌面不再把手机布局拉宽：正文容器最宽 960。
  const contentWidth = await page
    .locator('main > div')
    .first()
    .evaluate((node) => node.getBoundingClientRect().width)
  expect(contentWidth).toBeLessThanOrEqual(961)
})

test('控制端手机：底部导航 + 安全区，不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')

  await expect(page.getByRole('navigation', { name: '底部导航' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '一级导航' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /301 宿舍/ })).toBeVisible()

  const widths = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }))
  expect(widths.scroll).toBeLessThanOrEqual(widths.inner + 1)
})

test('屏端在 4:3 平板尺寸下四槽可见', async ({ page }) => {
  await page.clock.install({ time: nextDaytime() })
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/display?noOnboarding=1')

  for (const slot of ['header', 'main', 'ticker', 'footer']) {
    await expect(page.locator(`[data-role="${slot}"]`)).toBeVisible()
  }

  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(noOverflow).toBe(true)
})

test('PWA manifest 可被浏览器解析', async ({ page }) => {
  await page.goto('/')

  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]')
    if (!link) return null
    const response = await fetch((link as HTMLLinkElement).href)
    return response.ok ? ((await response.json()) as { display?: string; name?: string }) : null
  })

  expect(manifest?.display).toBe('standalone')
  expect(manifest?.name).toBe('第三块屏')
})
