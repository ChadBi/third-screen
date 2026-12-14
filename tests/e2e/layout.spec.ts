import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

test('控制端在桌面宽度下双列且不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')

  await expect(page.getByRole('heading', { name: '第三块屏' })).toBeVisible()
  await expect(page.getByText('云端空间', { exact: true })).toBeVisible()
  await expect(page.getByText('今天', { exact: true })).toBeVisible()

  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(noOverflow).toBe(true)
})

test('控制端在手机宽度下不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/')

  await expect(page.getByRole('heading', { name: '第三块屏' })).toBeVisible()

  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(noOverflow).toBe(true)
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
