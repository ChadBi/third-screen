import { useCallback, useEffect, useState } from 'react'
import type { CalendarEvent } from '../../core/calendar'
import { calendarEventTitle } from '../../core/calendar'
import { ME_ID } from '../seed'
import { idbDelete, idbGetAll, idbPut, isMemoryMode, newId, notifyStore, subscribeStore } from './idb'
import type { DataStatus } from './idb'

export async function loadCalendarEvents(): Promise<CalendarEvent[]> {
  const rows = await idbGetAll<CalendarEvent>('calendarEvents')
  return rows
    .filter((event) => !event.deletedAt)
    .sort((left, right) => left.date.localeCompare(right.date) || left.createdAt - right.createdAt)
}

export async function addCalendarEvent(date: string, title: string): Promise<CalendarEvent | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const text = calendarEventTitle(title)
  if (!text) return null

  const now = Date.now()
  const event: CalendarEvent = {
    id: newId('cal'),
    date,
    title: text,
    allDay: true,
    visibility: 'space',
    createdAt: now,
    updatedAt: now,
    actorId: ME_ID,
  }
  await idbPut('calendarEvents', event)
  notifyStore('calendarEvents')
  return event
}

export async function deleteCalendarEvent(id: string): Promise<void> {
  const rows = await idbGetAll<CalendarEvent>('calendarEvents')
  const event = rows.find((row) => row.id === id)
  if (!event) return
  await idbPut('calendarEvents', { ...event, deletedAt: Date.now(), updatedAt: Date.now() })
  notifyStore('calendarEvents')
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
  add: (date: string, title: string) => Promise<void>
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

  const add = useCallback(async (date: string, title: string) => {
    await addCalendarEvent(date, title)
  }, [])

  const remove = useCallback(async (id: string) => {
    setEvents((current) => current.filter((event) => event.id !== id))
    await deleteCalendarEvent(id)
  }, [])

  return { events, status, persistent: !isMemoryMode(), add, remove }
}
