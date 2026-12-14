import { useCallback, useEffect, useState } from 'react'
import type { TodoItem } from '../../core/todo'
import { createTodoItem, TODO_TEXT_MAX } from '../../core/todo'
import { ME_ID } from '../seed'
import { idbDelete, idbGetAll, idbPut, isMemoryMode, newId, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'

function sortItems(items: TodoItem[]): TodoItem[] {
  return items.sort((left, right) => left.order - right.order || left.createdAt - right.createdAt)
}

export async function loadTodos(listId: string): Promise<TodoItem[]> {
  const rows = await idbGetAll<TodoItem>('todos')
  return sortItems(rows.filter((item) => item.listId === listId && !item.deletedAt))
}

export async function addTodoItem(listId: string, text: string, due?: string): Promise<TodoItem> {
  const item = createTodoItem({
    id: newId('todo'),
    listId,
    text: text.slice(0, TODO_TEXT_MAX),
    now: Date.now(),
    actorId: ME_ID,
    ...(due ? { due } : {}),
  })
  await idbPut('todos', item)
  notifyStore('todos')
  return item
}

export async function saveTodoItem(item: TodoItem): Promise<void> {
  await idbPut('todos', item)
  notifyStore('todos')
}

export async function deleteTodoItem(id: string, actorId: string): Promise<void> {
  const now = Date.now()
  const rows = await idbGetAll<TodoItem>('todos')
  const item = rows.find((row) => row.id === id)
  if (!item) return
  await idbPut('todos', { ...item, deletedAt: now, updatedAt: now, actorId })
  notifyStore('todos')
}

export async function purgeTodoItems(): Promise<void> {
  const rows = await idbGetAll<TodoItem>('todos')
  await Promise.all(rows.map((row) => idbDelete('todos', row.id)))
  notifyStore('todos')
}

export interface TodosState {
  items: TodoItem[]
  status: DataStatus
  persistent: boolean
  add: (text: string, due?: string) => Promise<void>
  toggle: (item: TodoItem, done: boolean) => Promise<void>
  remove: (id: string) => Promise<void>
}

/** 读改写都走 IndexedDB；同浏览器其他标签页通过 BroadcastChannel 刷新。 */
export function useTodos(listId: string): TodosState {
  const [items, setItems] = useState<TodoItem[]>([])
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      const next = await loadTodos(listId)
      setItems(next)
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [listId])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('todos', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  const add = useCallback(
    async (text: string, due?: string) => {
      if (!text.trim()) return
      await addTodoItem(listId, text, due)
    },
    [listId],
  )

  const toggle = useCallback(async (item: TodoItem, done: boolean) => {
    const next = { ...item, done, updatedAt: Date.now(), actorId: ME_ID }
    setItems((current) => current.map((row) => (row.id === next.id ? next : row)))
    await saveTodoItem(next)
  }, [])

  const remove = useCallback(async (id: string) => {
    setItems((current) => current.filter((row) => row.id !== id))
    await deleteTodoItem(id, ME_ID)
  }, [])

  return { items, status, persistent: !isMemoryMode(), add, toggle, remove }
}
