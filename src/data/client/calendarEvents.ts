import { useCallback, useEffect, useState } from 'react'
import type { CalendarEvent } from '../../core/calendar'
import { calendarEventTitle, isValidTimeRange } from '../../core/calendar'
import { ME_ID } from '../seed'
import { idbDelete, idbGetAll, isMemoryMode, newId, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'
import { commitCalendarEvent, removeCalendarEvent } from './sync'

export async function loadCalendarEvents(): Promise<CalendarEvent[]> {
  const rows = await idbGetAll<CalendarEvent>('calendarEvents')
  return rows
    .filter((event) => !event.deletedAt)
    .sort((left, right) => left.date.localeCompare(right.date) || left.createdAt - right.createdAt)
}

export async function addCalendarEvent(
  date: string,
  title: string,
  startMin?: number,
  endMin?: number,
): Promise<CalendarEvent | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const text = calendarEventTitle(title)
  if (!text) return null
  if (!isValidTimeRange(startMin, endMin)) return null

  const now = Date.now()
  const event: CalendarEvent = {
    id: newId('cal'),
    date,
    title: text,
    ...(startMin !== undefined && endMin !== undefined ? { startMin, endMin } : {}),
    allDay: startMin === undefined || endMin === undefined,
    visibility: 'space',
    createdAt: now,
    updatedAt: now,
    actorId: ME_ID,
  }
  await commitCalendarEvent(event)
  return event
}

export async function deleteCalendarEvent(id: string): Promise<void> {
  await removeCalendarEvent(id)
}

export async function clearCalendarEvents(): Promise<void> {
  const rows = await idbGetAll<CalendarEvent>('calendarEvents')
  await Promise.all(rows.map((row) => idbDelete('calendarEvents', row.id)))
  notifyStore('calendarEvents')
}

export interface CalendarEventsState {
  events: CalendarEvent[]
  status: DataStatus
  persistent: boolean
  add: (date: string, title: string, startMin?: number, endMin?: number) => Promise<void>
  remove: (id: string) => Promise<void>
}

export function useCalendarEvents(): CalendarEventsState {
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [status, setStatus] = useState<DataStatus>('loading')

  const reload = useCallback(async () => {
    try {
      setEvents(await loadCalendarEvents())
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    let active = true
    void reload()
    const unsubscribe = subscribeStore('calendarEvents', () => {
      if (active) void reload()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [reload])

  const add = useCallback(
    async (date: string, title: string, startMin?: number, endMin?: number) => {
      await addCalendarEvent(date, title, startMin, endMin)
    },
    [],
  )

  const remove = useCallback(async (id: string) => {
    setEvents((current) => current.filter((event) => event.id !== id))
    await deleteCalendarEvent(id)
  }, [])

  return { events, status, persistent: !isMemoryMode(), add, remove }
}
