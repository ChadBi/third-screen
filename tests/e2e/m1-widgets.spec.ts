import { expect, test } from '@playwright/test'
import {
  DAYTIME,
  block,
  buildDoc,
  calendarRows,
  idbWrite,
  notebookRow,
  openMessages,
  openDisplay,
  seedAlbumPhoto,
  sendMessage,
  seedDoc,
  showDisplay,
  swipeLeft,
  todoRows,
} from './m1-fixtures'

/**
 * M1 首批六组件的空态 / 正常渲染 / 关键交互。
 * 视觉与字号由单测与人工验收覆盖，这里只锁行为与 DOM 契约。
 */

test.use({ viewport: { width: 720, height: 1280 } })

test('clock：时间/日期/星期正确，并在分钟边界刷新', async ({ page }) => {
  await seedDoc(page, [
    {
      id: 'b-clock',
      widget: 'clock',
      size: 'hero',
      props: { format: 'HH:mm', showDate: true, showWeekday: true },
    },
  ])
  await openDisplay(page, DAYTIME)

  const clock = block(page, 'clock')
  await expect(clock).toContainText('12:00')
  await expect(clock).toContainText('1月12日')
  await expect(clock).toContainText('星期二')

  // 中央时钟只在分钟边界推送，runFor 推进到下一分钟。
  await page.clock.runFor(60_000)
  await expect(clock).toContainText('12:01')
})

test('clock：HH:mm:ss 秒位随中央时钟推进', async ({ page }) => {
  await seedDoc(page, [{ id: 'b-clock', widget: 'clock', size: 'hero', props: { format: 'HH:mm:ss' } }])
  await openDisplay(page, DAYTIME)

  const clock = block(page, 'clock')
  await expect(clock).toContainText(/12:00:\d{2}/)

  // install 之后时钟仍按真实时间走，页面加载慢几秒起点就漂几秒（CI 并行时更明显），
  // 直接断言绝对秒数会红。先快进 1 秒并冻结，再断言 runFor(3s) 的推进量。
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))
  const readSeconds = async (): Promise<number> => {
    const match = /(\d{2}):(\d{2}):(\d{2})/.exec((await clock.textContent()) ?? '')
    return match ? Number(match[3]) : -1
  }

  const before = await readSeconds()
  await page.clock.runFor(3_000)
  await expect.poll(readSeconds).toBe((before + 3) % 60)
})

test('album：无照片时给出空态与指引', async ({ page }) => {
  await seedDoc(page, [{ id: 'b-album', widget: 'album', size: 'lg', props: { emptyText: '相册还是空的' } }])
  await openDisplay(page)

  const album = block(page, 'album')
  await expect(album).toContainText('相册还是空的')
  await expect(album).toContainText('在控制端选择照片')
})

test('album：本机照片渲染并与空态互斥', async ({ page }) => {
  await seedDoc(page, [
    {
      id: 'b-album',
      widget: 'album',
      size: 'lg',
      props: { showCaption: true, fit: 'contain', frame: 'hairline' },
    },
  ])
  // 先加载一次让应用建库，再写照片，最后重新加载。
  await openDisplay(page)
  await seedAlbumPhoto(page)
  await page.reload()

  const album = block(page, 'album')
  const image = album.locator('img')
  await expect(image).toBeVisible()
  await expect(image).toHaveAttribute('alt', '窗外')
  await expect(album).toContainText('窗外')
  await expect(album).not.toContainText('还没有照片')

  const decoded = await image.evaluate((node) => (node as HTMLImageElement).naturalWidth)
  expect(decoded).toBeGreaterThan(0)
})

test('album：轮播模式在间隔后切到下一张', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-album', widget: 'album', size: 'lg', props: { mode: 'carousel', intervalSec: 5 } },
  ])
  await openDisplay(page)
  await seedAlbumPhoto(page, 'default', 2)
  await page.reload()

  const first = await block(page, 'album').locator('img').getAttribute('alt')
  expect(first).toBe('窗外')

  await page.clock.runFor(6_000)
  await expect
    .poll(async () => block(page, 'album').locator('img').getAttribute('alt'))
    .toBe('门口')
})

test('album：只读屏端点击/滑动切到下一张', async ({ page }) => {
  // spec 4.3：只读显示端可点击 / 左右滑动切图（BUG-03 修复后的回归）。
  await seedDoc(page, [
    { id: 'b-album', widget: 'album', size: 'hero', props: { mode: 'carousel', intervalSec: 3600 } },
  ])
  await openDisplay(page)
  await seedAlbumPhoto(page, 'default', 2)
  await page.reload()

  const image = block(page, 'album').locator('img')
  await expect(image).toHaveAttribute('alt', '窗外')

  await image.click()
  await expect(image).toHaveAttribute('alt', '门口')

  await swipeLeft(page, '.lr-block[data-widget="album"]')
  await expect(image).toHaveAttribute('alt', '窗外')
})

test('board：static 空态与一句话渲染', async ({ page }) => {
  await seedDoc(page, [{ id: 'b-board', widget: 'board', size: 'lg', props: { emptyText: '今天没有通知' } }])
  await openDisplay(page)
  await expect(block(page, 'board')).toContainText('今天没有通知')

  // 同一块改成 static 文案：重新写文档并刷新（文档只在 init 时读取，见 BUG-01）。
  await seedDoc(page, [
    {
      id: 'b-board',
      widget: 'board',
      size: 'lg',
      props: { source: 'static', text: '垃圾今晚 8 点前扔', title: '今日通知' },
    },
  ])
  await showDisplay(page)

  const board = block(page, 'board')
  await expect(board).toContainText('今日通知')
  await expect(board).toContainText('垃圾今晚 8 点前扔')
  await expect(board).not.toContainText('今天没有通知')
})

test('board：feed 取空间留言并按轮播间隔切换', async ({ context }) => {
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
  await openMessages(control)
  await sendMessage(control, '第一条留言')
  await expect(block(display, 'board')).toContainText('第一条留言')

  await sendMessage(control, '第二条留言')
  await expect(block(display, 'board')).toContainText('第二条留言')

  // 轮播：分数相同按时间排序，推进一个间隔后一定换一条。
  const before = await block(display, 'board').innerText()
  await display.clock.runFor(6_000)
  await expect.poll(async () => block(display, 'board').innerText()).not.toBe(before)
})

test('todo：空态、完成计数与屏端勾选', async ({ page }) => {
  await seedDoc(page, [
    {
      id: 'b-todo',
      widget: 'todo',
      size: 'lg',
      props: { showCount: true, showDone: true, allowCheck: true, maxVisible: 8 },
    },
  ])
  await openDisplay(page)
  await expect(block(page, 'todo')).toContainText('今天还没有安排')

  await idbWrite(page, 'todos', todoRows('default', 3))
  await page.reload()

  const todo = block(page, 'todo')
  await expect(todo).toContainText('0/3 完成')
  await expect(todo).toContainText('第 1 件事')

  const row = todo.getByRole('button', { name: /完成：第 1 件事/ })
  await expect(row).toHaveAttribute('aria-pressed', 'false')

  await row.click()
  await expect(todo.getByRole('button', { name: /取消完成：第 1 件事/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(todo).toContainText('1/3 完成')
})

test('todo：200 条只挂载可见行，DOM 不随数据线性增长', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-todo', widget: 'todo', size: 'hero', props: { maxVisible: 10, allowCheck: false } },
  ])
  await openDisplay(page)
  await idbWrite(page, 'todos', todoRows('default', 200))
  await page.reload()

  const todo = block(page, 'todo')
  await expect(todo).toContainText('0/200 完成')

  const rows = todo.locator('[data-todo-row]')
  // 窗口行数 = 视口可容纳行数 + 1 缓冲：720×1280 的 hero 约 21 行，故上限 24。
  // 关键是「不随数据量增长」，不是某个固定数字（BUG-02）。
  expect(await rows.count()).toBeLessThanOrEqual(24)
  await expect(todo).not.toContainText('第 200 件事')

  // 窗口随滚动推进：首屏条目离开窗口，挂载行数始终有界。
  const scroller = todo.locator('.overflow-y-auto')
  for (let step = 0; step < 4; step += 1) {
    await scroller.evaluate((element) => {
      element.scrollTop = Math.min(element.scrollHeight, element.scrollTop + element.clientHeight)
    })
    await page.waitForTimeout(120)
  }

  await expect(todo).not.toContainText('第 1 件事')
  expect(await rows.count()).toBeLessThanOrEqual(24)
})

test('todo：200 条滚到底能看到最后一条', async ({ page }) => {
  // BUG-02 回归：窗口行数由容器高度换算，滚到最大位置必须覆盖最后一条。
  await seedDoc(page, [
    { id: 'b-todo', widget: 'todo', size: 'hero', props: { maxVisible: 10, allowCheck: false } },
  ])
  await openDisplay(page)
  await idbWrite(page, 'todos', todoRows('default', 200))
  await page.reload()

  const todo = block(page, 'todo')
  await expect(todo).toContainText('0/200 完成')

  const scroller = todo.locator('.overflow-y-auto')
  for (let step = 0; step < 24; step += 1) {
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight
    })
    if ((await todo.innerText()).includes('第 200 件事')) break
    await page.waitForTimeout(120)
  }

  await expect(todo).toContainText('第 200 件事')
  expect(await todo.locator('[data-todo-row]').count()).toBeLessThanOrEqual(24)
})

test('calendar：6×7 网格、今天高亮与事件点', async ({ page }) => {
  await seedDoc(page, [{ id: 'b-cal', widget: 'calendar', size: 'hero', props: {} }])
  await openDisplay(page)
  await idbWrite(page, 'calendarEvents', calendarRows(['2027-01-12']))
  await page.reload()

  const calendar = block(page, 'calendar')
  await expect(calendar).toContainText('2027 年 1 月')
  await expect(calendar.locator('[data-today]')).toHaveCount(42)

  const today = calendar.locator('[data-today="true"]')
  await expect(today).toHaveCount(1)
  await expect(today).toContainText('今天')
  await expect(today.locator('[aria-label="1 个事件"]')).toHaveCount(1)

  // 补位日期存在但弱化
  await expect(calendar).toContainText('31')
})

test('calendar：allowPaging 决定屏端能否切月', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-cal-locked', widget: 'calendar', size: 'lg', props: { allowPaging: false } },
  ])
  await openDisplay(page)
  await expect(block(page, 'calendar').getByRole('button', { name: '下个月' })).toBeDisabled()

  await seedDoc(page, [
    { id: 'b-cal-free', widget: 'calendar', size: 'lg', props: { allowPaging: true } },
  ])
  await showDisplay(page)

  const calendar = block(page, 'calendar')
  await calendar.getByRole('button', { name: '下个月' }).click()
  await expect(calendar).toContainText('2027 年 2 月')
  await calendar.getByRole('button', { name: '上个月' }).click()
  await expect(calendar).toContainText('2027 年 1 月')
})

test('calendar：allowPaging 时左右滑动切月', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-cal', widget: 'calendar', size: 'hero', props: { allowPaging: true } },
  ])
  await openDisplay(page)

  const calendar = block(page, 'calendar')
  await expect(calendar).toContainText('2027 年 1 月')

  await swipeLeft(page, '.lr-block[data-widget="calendar"]')
  await expect(calendar).toContainText('2027 年 2 月')
})

test('notebook：空态、首页分页与翻页', async ({ page }) => {
  await seedDoc(page, [
    { id: 'b-note', widget: 'notebook', size: 'lg', props: { title: '随手记', pageSize: 200 } },
  ])
  await openDisplay(page)
  await expect(block(page, 'notebook')).toContainText('还没有内容')

  // 200 字/页 + 约 530 字正文 = 3 页
  const text = Array.from({ length: 60 }, (_, index) => `第${index + 1}行正文内容`).join('\n')
  await idbWrite(page, 'privateStore', [notebookRow(text)])
  await page.reload()

  const notebook = block(page, 'notebook')
  await expect(notebook).toContainText('随手记')
  await expect(notebook).toContainText('第 1 / 3 页')
  await expect(notebook).toContainText('第1行正文内容')

  await seedDoc(page, [
    {
      id: 'b-note-flip',
      widget: 'notebook',
      size: 'lg',
      props: { mode: 'flip', pageSize: 200, showPageIndicator: true },
    },
  ])
  await showDisplay(page)

  const flip = block(page, 'notebook')
  await flip.getByRole('button', { name: '下一页' }).click()
  await expect(flip).toContainText('第 2 / 3 页')
  await flip.getByRole('button', { name: '上一页' }).click()
  await expect(flip).toContainText('第 1 / 3 页')
})

test('notebook：flip 模式左右滑动翻页', async ({ page }) => {
  // spec 8.3：flip 模式可左右滑动翻页（BUG-04 修复后的回归）。
  await seedDoc(page, [
    { id: 'b-note', widget: 'notebook', size: 'hero', props: { mode: 'flip', pageSize: 200 } },
  ])
  await openDisplay(page)
  const text = Array.from({ length: 60 }, (_, index) => `第${index + 1}行正文内容`).join('\n')
  await idbWrite(page, 'privateStore', [notebookRow(text)])
  await page.reload()

  const notebook = block(page, 'notebook')
  await expect(notebook).toContainText('第 1 / 3 页')

  await swipeLeft(page, '.lr-block[data-widget="notebook"]')
  await expect(notebook).toContainText('第 2 / 3 页')
})

test('六组件同屏在 720×1280 下不溢出', async ({ page }) => {
  const doc = buildDoc([
    { id: 'b-clock', widget: 'clock', size: 'sm' },
    { id: 'b-board', widget: 'board', size: 'sm', props: { text: '一句话公告' } },
    { id: 'b-todo', widget: 'todo', size: 'md' },
    { id: 'b-cal', widget: 'calendar', size: 'md' },
    { id: 'b-note', widget: 'notebook', size: 'md' },
    { id: 'b-album', widget: 'album', size: 'md' },
  ])
  await seedDoc(page, doc)
  await openDisplay(page)

  await expect(block(page, 'clock')).toBeVisible()
  await expect(block(page, 'album')).toBeVisible()

  const overflow = await page.evaluate(() => {
    const root = document.documentElement
    const blocks = Array.from(document.querySelectorAll<HTMLElement>('.lr-block'))
    const spills = blocks.filter((node) => {
      const box = node.getBoundingClientRect()
      return box.width <= 0 || box.height <= 0 || box.right > window.innerWidth + 1
    })
    return {
      horizontal: root.scrollWidth > window.innerWidth + 1,
      spilled: spills.length,
      count: blocks.length,
    }
  })

  expect(overflow.horizontal).toBe(false)
  expect(overflow.spilled).toBe(0)
  expect(overflow.count).toBe(6)
})
