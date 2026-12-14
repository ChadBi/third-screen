import { describe, expect, it } from 'vitest'
import {
  createTodoItem,
  dueLabel,
  groupTodos,
  selectTodos,
  todoProgress,
  todoWindow,
  todoWindowSize,
  visibleTodoCount,
} from '../../src/core/todo'
import type { TodoItem } from '../../src/core/todo'
import { todoManifest } from '../../src/widgets/todo/manifest'

const TODAY = '2026-12-15'
const NOW = 1_800_000_000_000

function item(
  id: string,
  overrides: Partial<TodoItem> = {},
): TodoItem {
  return {
    ...createTodoItem({ id, listId: 'default', text: id, now: NOW, actorId: 'me' }),
    ...overrides,
  }
}

describe('todo 配置校验', () => {
  it('strict props 与 maxVisible 范围', () => {
    expect(todoManifest.props.safeParse({ className: 'x' }).success).toBe(false)
    expect(todoManifest.props.safeParse({ maxVisible: 2 }).success).toBe(false)
    expect(todoManifest.props.safeParse({ maxVisible: 21 }).success).toBe(false)
    expect(todoManifest.props.safeParse({ maxVisible: 3 }).success).toBe(true)
  })

  it('默认值符合规格', () => {
    const result = todoManifest.props.safeParse({})
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data.view).toBe('today')
    expect(result.data.maxVisible).toBe(8)
    expect(result.data.allowCheck).toBe(true)
  })
})

describe('todo 今日视图与排序', () => {
  const items: TodoItem[] = [
    item('no-due'),
    item('today', { due: TODAY }),
    item('overdue', { due: '2026-12-10' }),
    item('future', { due: '2026-12-20' }),
    item('done', { due: TODAY, done: true }),
  ]

  it('today 包含今天/过期/无日期，排除未来日期', () => {
    const selected = selectTodos(items, {
      view: 'today',
      showDone: false,
      sort: 'manual',
      now: NOW,
      today: TODAY,
    })
    expect(selected.map((row) => row.id)).toEqual(['no-due', 'today', 'overdue'])
  })

  it('showDone=true 时保留已完成项', () => {
    const selected = selectTodos(items, {
      view: 'today',
      showDone: true,
      sort: 'manual',
      now: NOW,
      today: TODAY,
    })
    expect(selected.map((row) => row.id)).toEqual(['no-due', 'today', 'overdue', 'done'])
  })

  it('view=all 不按日期过滤', () => {
    const selected = selectTodos(items, {
      view: 'all',
      showDone: false,
      sort: 'manual',
      now: NOW,
    })
    expect(selected.map((row) => row.id)).toContain('future')
    expect(selected).toHaveLength(4)
  })

  it('按截止日期排序时无日期项排最后', () => {
    const selected = selectTodos(items, {
      view: 'all',
      showDone: false,
      sort: 'due',
      now: NOW,
    })
    expect(selected.at(-1)?.id).toBe('no-due')
    expect(selected[0]?.id).toBe('overdue')
  })

  it('软删除项不会出现', () => {
    const selected = selectTodos([...items, item('deleted', { deletedAt: NOW })], {
      view: 'all',
      showDone: true,
      sort: 'manual',
      now: NOW,
    })
    expect(selected.some((row) => row.id === 'deleted')).toBe(false)
  })
})

describe('todo 窗口化与低配降级', () => {
  it('200 条只渲染固定窗口，并给出上下偏移', () => {
    expect(todoWindow(200, 0, 12)).toEqual({
      start: 0,
      end: 12,
      topOffset: 0,
      bottomOffset: 188,
    })
    expect(todoWindow(200, 100, 12)).toEqual({
      start: 100,
      end: 112,
      topOffset: 100,
      bottomOffset: 88,
    })
    expect(todoWindow(200, 999, 12)).toEqual({
      start: 188,
      end: 200,
      topOffset: 188,
      bottomOffset: 0,
    })
  })

  it('低配固定 5 条，高配按 3–20 收敛', () => {
    expect(visibleTodoCount(8, true)).toBe(5)
    expect(visibleTodoCount(8, false)).toBe(8)
    expect(visibleTodoCount(99, false)).toBe(20)
    expect(visibleTodoCount(1, false)).toBe(3)
  })

  it('窗口行数按容器高度与固定行高换算（BUG-02）', () => {
    // hero：1176px 容器 / 56px 行高 → 21 行可见，窗口至少覆盖整屏。
    expect(todoWindowSize(1176, 56, 10)).toBe(22)
    // 矮容器不能比 props 声明少太多，至少 baseCount + 2。
    expect(todoWindowSize(200, 56, 10)).toBe(12)
    // 未测得行高时退回 props 下限，避免除以 0。
    expect(todoWindowSize(0, 0, 8)).toBe(10)
  })

  it('中端窗口只留 1 行缓冲，挂载行数不高于高端', () => {
    expect(todoWindowSize(1176, 56, 10, 'mid')).toBe(21)
    expect(todoWindowSize(200, 56, 10, 'mid')).toBe(11)
    expect(todoWindowSize(1176, 56, 10, 'mid')).toBeLessThan(
      todoWindowSize(1176, 56, 10, 'high'),
    )
  })

  it('滚到底时窗口贴住末尾，最后一条可达', () => {
    const size = todoWindowSize(1176, 56, 10)
    const window = todoWindow(200, 999, size)
    expect(window.end).toBe(200)
    expect(window.bottomOffset).toBe(0)
    expect(200 - window.start).toBeLessThanOrEqual(size)
  })
})

describe('todo 分组、进度与截止徽标', () => {
  it('分组标题不超过 10 字，未分组归入其他', () => {
    const groups = groupTodos([
      item('a', { group: '很长的组名超过十个字' }),
      item('b'),
      item('c', { group: '很长的组名超过十个字' }),
    ])
    expect(groups.map((group) => group.name)).toEqual(['很长的组名超过十个字', '其他'])
    expect(groups[0]?.items).toHaveLength(2)
  })

  it('TDO-06：3/8 完成计数', () => {
    const items = [
      item('a', { done: true }),
      item('b', { done: true }),
      item('c', { done: true }),
      ...Array.from({ length: 5 }, (_, index) => item(`x${index}`)),
    ]
    expect(todoProgress(items)).toEqual({ done: 3, total: 8, label: '3/8 完成' })
  })

  it('截止徽标：今天/明天/周X/逾期', () => {
    expect(dueLabel(TODAY, TODAY)).toBe('今天')
    expect(dueLabel('2026-12-16', TODAY)).toBe('明天')
    expect(dueLabel('2026-12-18', TODAY)).toBe('周五')
    expect(dueLabel('2026-12-01', TODAY)).toBe('逾期')
    expect(dueLabel(undefined, TODAY)).toBe('')
  })
})
