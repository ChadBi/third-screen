import { expect, test } from '@playwright/test'
import {
  block,
  forceLowPower,
  idbWrite,
  openControl,
  openDisplay,
  seedAlbumPhoto,
  seedDoc,
  todoRows,
} from './m1-fixtures'

/**
 * perfTier=low 的降级：关闭轮播/秒级刷新/过渡，信息层级不变。
 * 依据 docs/specs/M1-components.md 1.2（降级）、各组件 3.3 与 6.3。
 */

test.use({ viewport: { width: 720, height: 1280 } })

test('低配：待办只渲染 5 条并给出还有 N 项', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-todo', widget: 'todo', size: 'hero', props: { maxVisible: 10, allowCheck: false } },
  ])
  await openDisplay(page)
  await idbWrite(page, 'todos', todoRows('default', 12))

  await forceLowPower(page)
  await page.reload()

  const todo = block(page, 'todo')
  await expect(todo).toContainText('0/12 完成')
  // 低配走非窗口化分支，只渲染固定 5 条。
  await expect(todo.getByText(/^第 \d+ 件事$/)).toHaveCount(5)
  await expect(todo).toContainText('还有 7 项')
  await expect(todo).not.toContainText('第 6 件事')

  const scrolling = await todo.locator('.overflow-hidden').count()
  expect(scrolling).toBe(1)
})

test('低配：时钟去掉秒，只保留分钟', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-clock', widget: 'clock', size: 'hero', props: { format: 'HH:mm:ss' } },
  ])
  await openDisplay(page)
  await expect(block(page, 'clock')).toContainText('12:00:00')

  await forceLowPower(page)
  await page.reload()

  const clock = block(page, 'clock')
  await expect(clock).toContainText('12:00')
  await expect(clock).not.toContainText('12:00:00')
})

test('低配：信息板 feed 停在同一条，不轮播', async ({ context }) => {
  const display = await context.newPage()
  await seedDoc(display, [
    {
      id: 'b-board',
      widget: 'board',
      size: 'lg',
      props: { source: 'feed', maxItems: 2, rotateSec: 5, order: 'latest' },
    },
  ])
  await openDisplay(display)

  const control = await context.newPage()
  await openControl(control)
  for (const text of ['第一条留言', '第二条留言']) {
    await control.getByLabel('发到屏上').fill(text)
    await control.getByRole('button', { name: '发到屏上' }).click()
  }
  await expect(block(display, 'board')).toContainText('第二条留言')

  await forceLowPower(display)
  await display.reload()

  const board = block(display, 'board')
  await expect(board).toContainText('第二条留言')
  const before = await board.innerText()
  await display.clock.runFor(30_000)
  expect(await board.innerText()).toBe(before)
})

test('低配：相册只保留一张静态图，无过渡', async ({ page }) => {
  await seedDoc(page, [
    {
      id: 'b-album',
      widget: 'album',
      size: 'lg',
      props: { mode: 'carousel', intervalSec: 5, transition: 'fade' },
    },
  ])
  await openDisplay(page)
  await seedAlbumPhoto(page, 'default', 2)

  await forceLowPower(page)
  await page.reload()

  const album = block(page, 'album')
  const image = album.locator('img')
  await expect(image).toHaveAttribute('alt', '窗外')

  const transition = await image.evaluate((node) => getComputedStyle(node).transitionDuration)
  expect(['0s', '']).toContain(transition)

  await page.clock.runFor(30_000)
  await expect(image).toHaveAttribute('alt', '窗外')
})
