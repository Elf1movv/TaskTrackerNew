import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { startOfDay } from "date-fns"
import { Context, eventPath, interval, type Settings, type Snapshot } from "./model"

export function GoogleCalendarProvider({ owner, children }: { owner: string; children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>()
  const report = useCallback((previous: Settings, updated: Settings) => {
    setSettings(current => current === previous ? updated : current)
  }, [])
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const version = useRef(0)
  const views = useRef(0)
  const mountView = useCallback(() => {
    views.current++
    return () => { views.current-- }
  }, [])
  const refreshView = useRef<(() => Promise<void>) | null>(null)
  const request = useCallback(async <T,>(path: string, options: RequestInit = {}): Promise<T> => {
    const response = await fetch(import.meta.env.VITE_API_URL + "/google-calendar" + path, {
      cache: "no-store", ...options, signal: options.signal ?? AbortSignal.timeout(30000),
      headers: { "X-Collection-Owner": owner, "Content-Type": "application/json" },
    })
    if (!response.ok) throw new Error("Calendar unavailable")
    return response.json()
  }, [owner])
  const reload = useCallback(async () => {
    const stamp = ++version.current
    try {
      const data = await request<Settings>("")
      if (!Array.isArray(data?.sources)) throw new Error("Missing calendar settings")
      if (stamp !== version.current) return
      setSettings(data)
      setError(false)
      const active = data.sources.find(s => s.id === data.active && s.visible)
      if (active && !active.reconnect && !views.current && (!active.last || Date.now() - active.last >= interval)) {
        const day = startOfDay(new Date())
        const snapshot = await request<Snapshot>(eventPath(active.id, day, day, false))
        if (stamp !== version.current) return
        if (snapshot.settings) setSettings(snapshot.settings)
        if (snapshot.stale && !snapshot.settings?.sources.some(s => s.id === active.id && s.reconnect)) setError(true)
      }
    } catch {
      if (stamp === version.current) setError(true)
    }
  }, [request])
  useEffect(() => {
    if (busy) return
    const initial = setTimeout(reload, 0)
    const timer = setInterval(reload, interval)
    const resume = () => { if (!document.hidden) void reload() }
    document.addEventListener("visibilitychange", resume)
    window.addEventListener("online", resume)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
      document.removeEventListener("visibilitychange", resume)
      window.removeEventListener("online", resume)
    }
  }, [reload, busy])
  async function save(id: string, patch?: object) {
    version.current++
    setBusy(true)
    try {
      const data = await request<Settings>("/" + id, { method: patch ? "PATCH" : "DELETE", body: JSON.stringify(patch) })
      setSettings(data)
      setError(false)
      return data.revoked !== false
    } finally { setBusy(false) }
  }
  async function connect(source?: string) {
    setBusy(true)
    try {
      const { url } = await request<{ url: string }>("/connect", { method: "POST", body: JSON.stringify({ source }) })
      window.location.assign(url)
    } finally { setBusy(false) }
  }
  const subscribe = useCallback((fn: () => Promise<void>) => {
    refreshView.current = fn
    return () => { if (refreshView.current === fn) refreshView.current = null }
  }, [])
  async function refresh() {
    if (refreshView.current) await refreshView.current()
    else if (settings?.active) {
      const day = startOfDay(new Date())
      const data = await request<Snapshot>(eventPath(settings.active, day, day, false, true))
      if (data.settings) report(settings, data.settings)
      if (data.stale) throw new Error("Sync failed")
    }
    await reload()
  }
  return <Context.Provider value={{ settings, error, busy, reload, save, connect, request, subscribe, refresh, mountView, report }}>
    {children}
  </Context.Provider>
}
