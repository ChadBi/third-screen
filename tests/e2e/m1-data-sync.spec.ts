import { expect, test } from '@playwright/test'
import {
  PNG_BASE64,
  block,
  openBlockEditor,
  openControl,
  openDisplay,
  seedDoc,
} from './m1-fixtures'

/**
 * 控制端 → 屏端的数据同步。
 * 覆盖 M1 的四条真实数据通路（IndexedDB + BroadcastChannel），
 * 以及文档 props 变更这条已知缺失的链路（BUG-01）。
 */

test('todo：控制端新增在屏端出现，屏端勾选回到控制端', async ({ context }) => {
  const control = await context.newPage()
  await seedDoc(control, [
    { id: 'b-todo', widget: 'todo', size: 'lg', props: { showCount: true, showDone: true } },
  ])
  await openControl(control)

  const display = await context.newPage()
  await openDisplay(display)
  await expect(block(display, 'todo')).toContainText('今天还没有安排')

  const card = await openBlockEditor(control, '待办')
  await card.getByPlaceholder('添加一条待办').fill('买纸巾')
  await card.getByRole('button', { name: '添加' }).click()

  await expect(block(display, 'todo')).toContainText('买纸巾')
  await expect(block(display, 'todo')).toContainText('0/1 完成')

  await block(display, 'todo').getByRole('button', { name: /完成：买纸巾/ }).click()

  await expect(block(display, 'todo')).toContainText('1/1 完成')
  await expect(card.locator('li', { hasText: '买纸巾' }).locator('.line-through')).toHaveCount(1)
})

test('notebook：控制端输入自动保存后出现在屏端', async ({ context }) => {
  const control = await context.newPage()
  await seedDoc(control, [
    { id: 'b-note', widget: 'notebook', size: 'lg', props: { title: '留言本' } },
  ])
  await openControl(control)

  const display = await context.newPage()
  await openDisplay(display)
  await expect(block(display, 'notebook')).toContainText('还没有内容')

  const editor = (await openBlockEditor(control, '记事本')).locator('textarea')
  await editor.fill('今晚谁最后一个走，记得关窗。')

  // 自动保存防抖 500ms，再等屏端订阅刷新。
  await expect(block(display, 'notebook')).toContainText('今晚谁最后一个走', { timeout: 5_000 })
})

test('calendar：控制端加事件后屏端今天出现事件点', async ({ context }) => {
  const control = await context.newPage()
  await seedDoc(control, [{ id: 'b-cal', widget: 'calendar', size: 'hero', props: {} }])
  await openControl(control)

  const display = await context.newPage()
  await openDisplay(display)
  await expect(block(display, 'calendar')).toContainText('2027 年 1 月')
  await expect(block(display, 'calendar').locator('[aria-label*="个事件"]')).toHaveCount(0)

  const card = await openBlockEditor(control, '日历')
  await card.getByPlaceholder('事件标题').fill('交作业')
  await card.getByRole('button', { name: '添加' }).click()

  const today = block(display, 'calendar').locator('[data-today="true"]')
  await expect(today.locator('[aria-label="1 个事件"]')).toHaveCount(1)
})

test('album：控制端选择照片后屏端显示图片', async ({ context }) => {
  const control = await context.newPage()
  await seedDoc(control, [
    { id: 'b-album', widget: 'album', size: 'lg', props: { showCaption: true } },
  ])
  await openControl(control)

  const display = await context.newPage()
  await openDisplay(display)
  await expect(block(display, 'album')).toContainText('还没有照片')

  const card = await openBlockEditor(control, '相册')
  await card.locator('input[type="file"]').setInputFiles({
    name: '窗外.png',
    mimeType: 'image/png',
    buffer: Buffer.from(PNG_BASE64, 'base64'),
  })

  const image = block(display, 'album').locator('img')
  await expect(image).toBeVisible({ timeout: 10_000 })
  await expect(block(display, 'album')).toContainText('窗外')
})

test('文档 props 改动应立即同步到已打开的屏端', async ({ context }) => {
  // BUG-01：ScreenDoc 只写 localStorage，屏端没有 storage/BroadcastChannel 监听，
  // 已打开的屏不会随控制端编辑变化；必须手动刷新才更新。
  test.fail(true, 'BUG-01：ScreenDoc 变更不会推送到已打开的屏端')
  const control = await context.newPage()
  await seedDoc(control, [
    {
      id: 'b-board',
      widget: 'board',
      size: 'lg',
      props: { source: 'static', text: '改动前的一句话' },
    },
  ])
  await openControl(control)

  const display = await context.newPage()
  await openDisplay(display)
  await expect(block(display, 'board')).toContainText('改动前的一句话')

  const card = await openBlockEditor(control, '信息板')
  await card.locator('textarea').first().fill('改动后的一句话')
  // M2 起编辑是草稿态，需要点「应用」才写入文档。
  await control.getByRole('button', { name: '应用' }).click()

  await expect(block(display, 'board')).toContainText('改动后的一句话', { timeout: 5_000 })
})

test('单机同步延迟：5 条留言的平均与 P95 都在预算内', async ({ context }) => {
  const display = await context.newPage()
  await seedDoc(display, [
    { id: 'b-board', widget: 'board', size: 'lg', props: { source: 'feed', maxItems: 1, order: 'latest' } },
  ])
  await openDisplay(display)

  const control = await context.newPage()
  await openControl(control)
  await expect(control.getByLabel('发到屏上')).toBeVisible()

  const samples: number[] = []
  for (let index = 0; index < 5; index += 1) {
    const text = `延迟样本 ${index + 1}`
    const started = Date.now()
    await control.getByLabel('发到屏上').fill(text)
    await control.getByRole('button', { name: '发到屏上' }).click()
    await expect(block(display, 'board')).toContainText(text, { timeout: 5_000 })
    samples.push(Date.now() - started)
  }

  const sorted = [...samples].sort((left, right) => left - right)
  const average = Math.round(samples.reduce((sum, item) => sum + item, 0) / samples.length)
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]

  test.info().annotations.push({
    type: 'latency',
    description: `单机广播 5 次：平均 ${average}ms / P95 ${p95}ms / 样本 ${samples.join(',')}`,
  })

  // M1 预算：局域网 P95 ≤ 300ms（单机 BroadcastChannel 必然更接近 0）。
  expect(p95).toBeLessThanOrEqual(300)
})
