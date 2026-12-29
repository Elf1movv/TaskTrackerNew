import { createContext, useContext, useEffect, useState } from "react"
import { addDays, format, parseISO, startOfDay } from "date-fns"

export interface Source {
  reconnect?: boolean
  id: string; email: string; name: string; color: string; visible: boolean; today: boolean; last?: number
  calendars: { id: string; summary: string }[]
  selected: string[]
}
export interface Settings { active: string | null; enabled: boolean; sources: Source[]; revoked?: boolean }
export interface Meeting { id: string; title: string; start: string; end: string }
export interface Snapshot { events: Meeting[]; stale?: boolean; settings?: Settings; at?: number }
interface Calendar {
  settings?: Settings
  error: boolean
  busy: boolean
  reload: () => void
  save: (id: string, patch?: object) => Promise<boolean>
  connect: (source?: string) => Promise<void>
  refresh: () => Promise<void>
  subscribe: (fn: () => Promise<void>) => () => void
  mountView: () => () => void
  report: (previous: Settings, updated: Settings) => void
  request: <T>(path: string, options?: RequestInit) => Promise<T>
}
export const Context = createContext<Calendar | null>(null)
export const useGoogleCalendar = () => useContext(Context)
export const interval = 15 * 60 * 1000

export function eventPath(id: string, first: Date, last: Date, today: boolean, force = false) {
  // Pad both sides for floating all-day dates in zones either side of UTC.
  const params = new URLSearchParams({ from: addDays(startOfDay(first), -1).toISOString(),
    to: addDays(startOfDay(last), 2).toISOString(), today: today ? "1" : "0" })
  if (force) params.set("force", "1")
  return "/" + id + "/events?" + params
}

export function onDay(event: Meeting, day: Date) {
  const start = parseISO(event.start)
  const end = parseISO(event.end)
  const date = startOfDay(day)
  if (start >= addDays(date, 1) || end <= date) return null
  const timed = event.start.includes("T")
  return { ...event, time: timed ? format(start < date ? date : start, "HH:mm") : "",
    until: timed ? end >= addDays(date, 1) ? "24:00" : format(end, "HH:mm") : "" }
}

export function useMeetings(first: Date, last: Date, today = false) {
  const context = useGoogleCalendar()
  const { settings, busy, request, subscribe, mountView, report } = context ?? {}
  useEffect(() => mountView?.(), [mountView])
  const source = settings?.sources.find(s => s.id === settings.active && s.visible && (!today || s.today))
  const path = source && eventPath(source.id, first, last, today)
  const key = path && JSON.stringify([path, source?.selected])
  const [result, setResult] = useState<Snapshot & { key: string }>()
  const current = key && result?.key === key ? result : undefined
  useEffect(() => {
    if (!request || !subscribe || !settings || !report || !path || !key || busy) return
    let controller: AbortController | undefined
    const load = async (force = false) => {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const data = await request<Snapshot>(path + (force ? "&force=1" : ""),
          { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) })
        if (signal.aborted) return
        if (data.settings) report(settings, data.settings)
        setResult({ ...data, key })
        if (data.stale && force) throw new Error("Sync failed")
      } catch {
        if (signal.aborted) return
        setResult(prev => ({ key, events: prev?.key === key ? prev.events : [], stale: true }))
        if (force) throw new Error("Sync failed")
      }
    }
    const unsubscribe = subscribe(() => load(true))
    const initial = setTimeout(() => void load(), 0)
    return () => { clearTimeout(initial); controller?.abort(); unsubscribe() }
  }, [key, path, request, subscribe, settings, busy, report])
  return { source, events: !busy && source ? current?.events ?? [] : [],
    stale: !!source && (source.reconnect || context?.error || current?.stale) }
}
