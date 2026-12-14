import { expect, test } from '@playwright/test'
import { nextDaytime } from './time'

const SNAPSHOT_KEY = 'third-screen:snapshot:v1:dorm-301'

test('首次打开即有今天的屏，切换模板保留成员与规则', async ({ context }) => {
  const control = await context.newPage()
  await control.goto('/')

  await expect(control.getByText('先选模板')).toBeVisible()
  await expect(control.getByRole('button', { name: /宿舍 \/ 合租/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  const membersBefore = await control.getByText(/4 人 ·/).innerText()

  await control.getByRole('button', { name: /家庭玄关/ }).click()
  await expect(control.getByRole('button', { name: /家庭玄关/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(control.getByText('已切换到「家庭玄关」').first()).toBeVisible()

  // 成员与规则不随模板切换丢失
  await expect(control.getByText(/4 人 ·/)).toHaveText(membersBefore)

  await control.getByRole('button', { name: '换一句话' }).click()
  await expect(control.getByText('已换一句').first()).toBeVisible()

  const display = await context.newPage()
  await display.clock.install({ time: nextDaytime() })
  await display.goto('/display?noOnboarding=1')

  await expect(display.locator('[data-theme="home-warm"]')).toBeVisible({ timeout: 10_000 })
  await expect(display.locator('[data-role="main"]')).toBeVisible()
})

test('8 个组件在 720×1280 与 1280×720 下都不溢出', async ({ page }) => {
  await page.clock.install({ time: nextDaytime() })
  await page.goto('/display?noOnboarding=1')
  await expect(page.locator('[data-role="main"]')).toBeVisible()

  await page.evaluate((key) => {
    const raw = localStorage.getItem(key)
    if (!raw) throw new Error('缺少初始快照')

    const snapshot = JSON.parse(raw) as {
      space: unknown
      spec: Record<string, unknown>
      mode: unknown
      events: unknown[]
    }

    snapshot.spec = {
      version: '1.0',
      meta: { title: '八组件验收', tone: 'calm', refresh: 60 },
      theme: { mode: 'dorm-night', accent: '#7DD3FC', fontScale: 1, density: 'normal' },
      slots: {
        header: [
          { id: 'w-clock', type: 'clock', slot: 'header', props: { format: 'HH:mm' }, visibility: 'space' },
          {
            id: 'w-metric',
            type: 'metric',
            slot: 'header',
            props: { label: '专注', value: '25', unit: '分钟' },
            visibility: 'space',
          },
        ],
        main: [
          {
            id: 'w-countdown',
            type: 'countdown',
            slot: 'main',
            props: { label: '距离周末', target: '2026-12-31' },
            visibility: 'space',
          },
          {
            id: 'w-presence',
            type: 'presence',
            slot: 'main',
            props: { show: 'list' },
            visibility: 'space',
          },
        ],
        ticker: [
          { id: 'w-note', type: 'note', slot: 'ticker', props: { text: '八组件验收' }, visibility: 'space' },
          {
            id: 'w-list',
            type: 'list',
            slot: 'ticker',
            props: { title: '清单', items: '第一件\n第二件' },
            visibility: 'space',
          },
          {
            id: 'w-vote',
            type: 'vote',
            slot: 'ticker',
            props: { question: '去哪吃', options: '食堂\n外卖' },
            visibility: 'space',
          },
        ],
        footer: [
          { id: 'w-footer-note', type: 'note', slot: 'footer', props: { text: '底部的一句话' }, visibility: 'space' },
          {
            id: 'w-image',
            type: 'image',
            slot: 'footer',
            props: { src: 'https://example.com/a.jpg', caption: '照片' },
            visibility: 'space',
          },
        ],
      },
    }

    localStorage.setItem(key, JSON.stringify(snapshot))
  }, SNAPSHOT_KEY)

  for (const viewport of [
    { width: 720, height: 1280 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(viewport)
    await page.reload()

    await expect(page.locator('[data-role="main"]')).toBeVisible()
    await expect(page.getByText('距离周末')).toBeVisible()
    await expect(page.getByText('去哪吃')).toBeVisible()

    const fits = await page.evaluate(() => {
      const slots = Array.from(document.querySelectorAll<HTMLElement>('[data-role]'))
      if (slots.length !== 4) return false

      return slots.every((slot) => {
        const box = slot.getBoundingClientRect()
        return (
          box.width > 0 &&
          box.height > 0 &&
          box.left >= -1 &&
          box.top >= -1 &&
          box.right <= window.innerWidth + 1 &&
          box.bottom <= window.innerHeight + 1
        )
      })
    })

    expect(fits, `${viewport.width}×${viewport.height}`).toBe(true)
  }
})
