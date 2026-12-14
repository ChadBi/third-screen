/**
 * 本机数据层：IndexedDB 优先，不可用时退回内存（控制端提示本次不保存）。
 * 只做存储封装，不 import React；业务 hook 在各领域文件里。
 */

export const STORE_NAMES = [
  'assets',
  'albums',
  'todos',
  'calendarEvents',
  'privateStore',
  'weatherCache',
  'drawings',
  'voiceNotes',
  'photoWallSelections',
  'photoReceipts',
  'docs',
] as const

export type StoreName = (typeof STORE_NAMES)[number]

export type DataStatus = 'loading' | 'ready' | 'error'

interface Row {
  id: string
}

const DB_NAME = 'third-screen-data'
const DB_VERSION = 5
const CHANNEL_NAME = 'third-screen:data'

const memory: Record<StoreName, Map<string, Row>> = {
  assets: new Map(),
  albums: new Map(),
  todos: new Map(),
  calendarEvents: new Map(),
  privateStore: new Map(),
  weatherCache: new Map(),
  drawings: new Map(),
  voiceNotes: new Map(),
  photoWallSelections: new Map(),
  photoReceipts: new Map(),
  docs: new Map(),
}

const listeners = new Map<StoreName, Set<() => void>>()
let channel: BroadcastChannel | null = null
let dbPromise: Promise<IDBDatabase | null> | null = null
let memoryOnly = false

function isStoreName(value: unknown): value is StoreName {
  return typeof value === 'string' && (STORE_NAMES as readonly string[]).includes(value)
}

function emitLocal(store: StoreName): void {
  listeners.get(store)?.forEach((listener) => listener())
}

function ensureChannel(): void {
  if (channel || typeof BroadcastChannel === 'undefined') return
  channel = new BroadcastChannel(CHANNEL_NAME)
  channel.onmessage = (event: MessageEvent) => {
    if (isStoreName(event.data)) emitLocal(event.data)
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    memoryOnly = true
    return Promise.resolve(null)
  }
  if (dbPromise) return dbPromise

  dbPromise = new Promise((resolve) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch {
      memoryOnly = true
      resolve(null)
      return
    }

    request.onupgradeneeded = () => {
      const db = request.result
      for (const store of STORE_NAMES) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: 'id' })
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      memoryOnly = true
      resolve(null)
    }
    request.onblocked = () => {
      memoryOnly = true
      resolve(null)
    }
  })

  return dbPromise
}

export function isMemoryMode(): boolean {
  return memoryOnly
}

async function withStore<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  run: (objectStore: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  if (!db) throw new Error('IndexedDB unavailable')

  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode)
    const request = run(transaction.objectStore(store))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

export async function idbGetAll<T extends Row>(store: StoreName): Promise<T[]> {
  try {
    const rows = await withStore<T[]>(store, 'readonly', (objectStore) => objectStore.getAll())
    return rows
  } catch {
    memoryOnly = true
    return [...memory[store].values()] as T[]
  }
}

/**
 * 按 id 批量读取：用游标遍历一遍，只收集命中的行。
 * 相册这类存了 Blob 的 store 不能用 getAll —— 会把所有照片整块读进内存。
 */
export async function idbGetByKeys<T extends Row>(
  store: StoreName,
  keys: readonly string[],
): Promise<T[]> {
  if (keys.length === 0) return []
  const wanted = new Set(keys)

  const db = await openDb()
  if (!db) {
    return keys
      .map((key) => memory[store].get(key) as T | undefined)
      .filter((row): row is T => Boolean(row))
  }

  try {
    return await new Promise<T[]>((resolve, reject) => {
      const transaction = db.transaction(store, 'readonly')
      const request = transaction.objectStore(store).openCursor()
      const rows: T[] = []

      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) {
          resolve(rows)
          return
        }
        const row = cursor.value as T
        if (wanted.has(row.id)) rows.push(row)
        cursor.continue()
      }
      request.onerror = () => reject(request.error ?? new Error('IndexedDB cursor failed'))
    })
  } catch {
    memoryOnly = true
    return keys
      .map((key) => memory[store].get(key) as T | undefined)
      .filter((row): row is T => Boolean(row))
  }
}

export async function idbGet<T extends Row>(store: StoreName, id: string): Promise<T | null> {
  try {
    const row = await withStore<T | undefined>(store, 'readonly', (objectStore) =>
      objectStore.get(id),
    )
    return row ?? null
  } catch {
    memoryOnly = true
    return (memory[store].get(id) as T | undefined) ?? null
  }
}

export async function idbPut<T extends Row>(store: StoreName, value: T): Promise<void> {
  memory[store].set(value.id, value)
  try {
    await withStore<IDBValidKey>(store, 'readwrite', (objectStore) => objectStore.put(value))
  } catch {
    memoryOnly = true
  }
}

export async function idbDelete(store: StoreName, id: string): Promise<void> {
  memory[store].delete(id)
  try {
    await withStore<undefined>(store, 'readwrite', (objectStore) => objectStore.delete(id))
  } catch {
    memoryOnly = true
  }
}

/** 同一浏览器的其他标签页（控制端与屏端）靠它刷新，不经过网络。 */
export function notifyStore(store: StoreName): void {
  ensureChannel()
  emitLocal(store)
  channel?.postMessage(store)
}

export function subscribeStore(store: StoreName, listener: () => void): () => void {
  ensureChannel()
  const set = listeners.get(store) ?? new Set<() => void>()
  set.add(listener)
  listeners.set(store, set)
  return () => {
    set.delete(listener)
  }
}

export function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`
}
