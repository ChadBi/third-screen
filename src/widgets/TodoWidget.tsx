import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  dueLabel,
  groupTodos,
  selectTodos,
  todoProgress,
  todoWindow,
  todoWindowSize,
  visibleTodoCount,
} from '../core/todo'
import type { TodoItem } from '../core/todo'
import { localDateKey } from '../core/dates'
import type { LayoutRole, PerfTier, SizeClass, WidgetProps } from '../core/spec/types'
import { useTodos } from '../data/client/todos'
import { todoManifest } from './todo/manifest'
import type { TodoConfig } from './todo/manifest'

interface TodoWidgetProps {
  props: WidgetProps
  size?: SizeClass
  role: LayoutRole
  perfTier: PerfTier
  canWrite: boolean
  now: number
}

type TodoRow = { kind: 'group'; name: string } | { kind: 'item'; item: TodoItem }

type TodoVars = CSSProperties & {
  '--todo-row'?: string
  '--todo-top'?: string
  '--todo-bottom'?: string
}

const VIRTUAL_THRESHOLD = 30

export function TodoWidget(input: TodoWidgetProps) {
  const parsed = todoManifest.props.safeParse(input.props)
  if (!parsed.success) return <Hint text="待办配置无效" />
  return <TodoContent {...input} value={parsed.data} />
}

function TodoContent({
  value,
  perfTier,
  canWrite,
  now,
}: TodoWidgetProps & { value: TodoConfig }) {
  const low = perfTier === 'low'
  const today = localDateKey(now)
  const { items, status, toggle } = useTodos(value.listId)

  if (status === 'loading') {
    return <Hint text={value.emptyText || '正在读取待办'} />
  }

  const selected = selectTodos(items, {
    view: value.view,
    showDone: value.showDone,
    sort: value.sort,
    now,
    today,
  })

  if (selected.length === 0) {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-[1vh]">
        <p style={{ fontSize: 'calc(2.9 * var(--fsu) * var(--font-scale, 1))' }}>
          {value.emptyText || '今天还没有安排'}
        </p>
        <p className="text-[var(--muted)]" style={{ fontSize: 'calc(2.5 * var(--fsu))' }}>
          在控制端添加
        </p>
      </div>
    )
  }

  const rows = buildRows(selected, value.groupBy)
  const visibleCount = visibleTodoCount(value.maxVisible, low)
  const virtual = !low && selected.length > VIRTUAL_THRESHOLD
  const progress = todoProgress(items)
  const checkable = value.allowCheck && canWrite

  const renderItem = (item: TodoItem) => (
    <TodoRowView
      key={item.id}
      item={item}
      showDue={value.showDue}
      today={today}
      checkable={checkable}
      onToggle={() => void toggle(item, !item.done)}
    />
  )

  if (virtual) {
    return (
      <div className="flex h-full w-full min-w-0 flex-col">
        {value.showCount ? <TodoHeader label={progress.label} /> : null}
        <VirtualRows rows={rows} baseCount={visibleCount} perfTier={perfTier}>
          {(row) => (row.kind === 'group' ? <GroupTitle name={row.name} /> : renderItem(row.item))}
        </VirtualRows>
      </div>
    )
  }

  const capped = capRows(rows, low ? 5 : visibleCount)
  const remaining = selected.length - capped.shown

  return (
    <div className="flex h-full w-full min-w-0 flex-col">
      {value.showCount ? <TodoHeader label={progress.label} /> : null}
      <div className={low ? 'min-h-0 flex-1 overflow-hidden' : 'min-h-0 flex-1 overflow-y-auto'}>
        {capped.rows.map((row) => (
          <div key={rowKey(row)}>
            {row.kind === 'group' ? <GroupTitle name={row.name} /> : renderItem(row.item)}
          </div>
        ))}
      </div>
      {remaining > 0 ? (
        <p className="pt-[0.6vh] text-[var(--muted)]" style={{ fontSize: 'calc(2.5 * var(--fsu))' }}>
          还有 {remaining} 项
        </p>
      ) : null}
    </div>
  )
}

function buildRows(items: TodoItem[], groupBy: 'none' | 'group'): TodoRow[] {
  if (groupBy === 'none') return items.map((item) => ({ kind: 'item', item }))
  return groupTodos(items).flatMap((group) => [
    { kind: 'group', name: group.name } as TodoRow,
    ...group.items.map((item) => ({ kind: 'item', item }) as TodoRow),
  ])
}

interface VirtualRowsProps {
  rows: TodoRow[]
  /** props 里声明的可见条数，作为窗口下限。 */
  baseCount: number
  perfTier: PerfTier
  children: (row: TodoRow) => ReactNode
}

/**
 * 固定行高窗口化：窗口行数按容器实测高度换算（BUG-02），
 * 滚动起点再夹到 `总行数 - 窗口`，保证最后一条一定可达。
 */
function VirtualRows({ rows, baseCount, perfTier, children }: VirtualRowsProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const rowHeightRef = useRef(0)
  const [start, setStart] = useState(0)
  const [size, setSize] = useState(baseCount + 4)

  useLayoutEffect(() => {
    const element = scrollerRef.current
    if (!element) return

    const measure = () => {
      const first = element.querySelector<HTMLElement>('[data-todo-row]')
      const height = first?.offsetHeight ?? 0
      if (height <= 0) return
      rowHeightRef.current = height
      const next = todoWindowSize(element.clientHeight, height, baseCount, perfTier)
      setSize((current) => (current === next ? current : next))
    }

    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [baseCount, perfTier, rows.length])

  const range = todoWindow(rows.length, start, size)

  return (
    <div
      ref={scrollerRef}
      className="min-h-0 flex-1 overflow-y-auto"
      onScroll={(event) => {
        const height = rowHeightRef.current
        if (height <= 0) return
        const next = Math.max(0, Math.floor(event.currentTarget.scrollTop / height) - 1)
        setStart(next)
      }}
      style={{ '--todo-row': 'calc(5.4 * var(--fsu))' } as TodoVars}
    >
      <div style={{ height: `calc(var(--todo-row) * ${range.topOffset})` }} />
      {rows.slice(range.start, range.end).map((row) => (
        <div key={rowKey(row)} data-todo-row style={{ height: 'var(--todo-row)' }}>
          {children(row)}
        </div>
      ))}
      <div style={{ height: `calc(var(--todo-row) * ${range.bottomOffset})` }} />
    </div>
  )
}

function rowKey(row: TodoRow): string {
  return row.kind === 'group' ? `g:${row.name}` : `i:${row.item.id}`
}

function capRows(rows: TodoRow[], limit: number): { rows: TodoRow[]; shown: number } {
  const capped: TodoRow[] = []
  let shown = 0
  for (const row of rows) {
    if (row.kind === 'item') {
      if (shown >= limit) break
      shown += 1
    }
    capped.push(row)
  }
  return { rows: capped, shown }
}

function TodoHeader({ label }: { label: string }) {
  return (
    <p
      className="pb-[0.6vh] text-[var(--muted)]"
      style={{ fontSize: 'calc(2.6 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {label}
    </p>
  )
}

function GroupTitle({ name }: { name: string }) {
  return (
    <p
      className="truncate pt-[0.6vh] text-[var(--muted)]"
      style={{ fontSize: 'calc(2.5 * var(--fsu))' }}
    >
      {name.slice(0, 10)}
    </p>
  )
}

function TodoRowView({
  item,
  showDue,
  today,
  checkable,
  onToggle,
}: {
  item: TodoItem
  showDue: boolean
  today: string
  checkable: boolean
  onToggle: () => void
}) {
  const content = (
    <>
      <span
        className="flex size-[1.6em] shrink-0 items-center justify-center rounded-[0.25em] border border-[var(--border)]"
        aria-hidden="true"
      >
        {item.done ? (
          <svg viewBox="0 0 16 16" className="size-[1em]" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 8.5 6.2 12 13 4.5" />
          </svg>
        ) : null}
      </span>
      <span className="min-w-0 flex-1 truncate" style={{ textDecoration: item.done ? 'line-through' : 'none' }}>
        {item.text.slice(0, 40)}
      </span>
      {showDue && item.due ? (
        <span className="shrink-0 text-[var(--muted)]" style={{ fontSize: '0.62em' }}>
          {dueLabel(item.due, today)}
        </span>
      ) : null}
    </>
  )

  const style = {
    fontSize: 'calc(2.9 * var(--fsu) * var(--font-scale, 1))',
    minHeight: 'calc(4.6 * var(--fsu))',
    opacity: item.done ? 0.55 : 1,
  }

  if (!checkable) {
    return (
      <div className="flex w-full items-center gap-[2%] px-[1%]" style={style}>
        {content}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={item.done}
      aria-label={`${item.done ? '取消完成' : '完成'}：${item.text.slice(0, 20)}`}
      className="flex w-full items-center gap-[2%] px-[1%] text-left"
      style={style}
    >
      {content}
    </button>
  )
}

function Hint({ text }: { text: string }) {
  return (
    <p
      className="text-[var(--muted)]"
      style={{ fontSize: 'calc(2.8 * var(--fsu) * var(--font-scale, 1))' }}
    >
      {text}
    </p>
  )
}
