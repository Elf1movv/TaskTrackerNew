import { useCallback, useEffect, useRef, useState } from "react"
import type { Action, Snapshot } from "./timer"
import { useSyncRefresh } from "@/shared/lib/collectionSync"
import { legacyBatch } from "./legacy"

const url = import.meta.env.VITE_API_URL + "/pomodoro"
const headers = (user: string) => ({
  "X-Pomodoro-User": user,
  "X-Time-Zone": Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
})
export async function fetchHistory(user: string, from: string, to: string, signal: AbortSignal) {
  const res = await fetch(url + "/history?from=" + from + "&to=" + to, {
    headers: headers(user),
    signal,
    cache: "no-store",
  })
  if (!res.ok) throw Error("Pomodoro history")
  return res.json()
}
export function usePomodoro(user: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const latest = useRef<Snapshot | undefined>(undefined)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<
    "unavailableLink" | "conflict" | "network" | "importError" | "invalid" | null
  >(null)
  const [offset, setOffset] = useState(0)
  const channel = useRef<BroadcastChannel | null>(null)
  const sending = useRef(false)
  const reading = useRef(false)
  const [retry, setRetry] = useState(0)

  const request = useCallback(
    async (command?: Action, signal?: AbortSignal) => {
      const version = latest.current?.version
      const response = await fetch(url + (command || version === undefined ? "" : "?version=" + version), {
        method: command ? "POST" : "GET",
        cache: "no-store",
        headers: { ...headers(user), ...(command ? { "Content-Type": "application/json" } : {}) },
        body: command ? JSON.stringify({ version, command }) : undefined,
        signal:
          signal && AbortSignal.any
            ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
            : (signal ?? AbortSignal.timeout(10000)),
      })
      if (response.status === 204) return true
      if (!response.ok && response.status !== 409)
        throw Error(response.status === 400 ? "invalid" : "network")
      const data: Snapshot = await response.json()
      if (!data.state) throw Error("conflict")
      if (signal?.aborted) return false
      if (!latest.current || latest.current.version <= data.version) {
        latest.current = data
        setOffset(data.now - Date.now())
        setSnapshot(data)
      }
      if (command && response.ok) channel.current?.postMessage(data.version)
      return response.ok
    },
    [user],
  )
  const refresh = useCallback(async () => {
    if (sending.current || reading.current) return false
    reading.current = true
    try {
      await request()
      setError(e => (e === "network" ? null : e))
    } catch {
      setError("network")
      return false
    } finally {
      reading.current = false
    }
  }, [request])
  useSyncRefresh("pomodoro", refresh)

  useEffect(() => {
    const abort = new AbortController()
    let importing = false
    async function load() {
      sending.current = true
      try {
        await request(undefined, abort.signal)
        importing = true
        while (!abort.signal.aborted) {
          const batch = legacyBatch(user)
          if (!batch) break
          if (!(await request(batch.command, abort.signal))) throw Error("conflict")
          batch.clear()
        }
        if (!abort.signal.aborted) setError(null)
      } catch {
        if (!abort.signal.aborted) setError(importing ? "importError" : "network")
      } finally {
        if (!abort.signal.aborted) {
          sending.current = false
          setBusy(false)
        }
      }
    }
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("pomodoro:" + user)
      channel.current.onmessage = () => void refresh()
    }
    void load()
    const wake = () => {
      if (!document.hidden) void refresh()
    }
    window.addEventListener("focus", wake)
    window.addEventListener("online", wake)
    document.addEventListener("visibilitychange", wake)
    return () => {
      abort.abort()
      channel.current?.close()
      channel.current = null
      window.removeEventListener("focus", wake)
      window.removeEventListener("online", wake)
      document.removeEventListener("visibilitychange", wake)
    }
  }, [user, request, refresh, retry])
  const active = !!snapshot?.state.timer
  useEffect(() => {
    const id = window.setInterval(
      () => {
        if (!document.hidden) void refresh()
      },
      active ? 10000 : 45000,
    )
    return () => window.clearInterval(id)
  }, [active, refresh])

  async function send(command: Action) {
    if (sending.current || !latest.current) return false
    sending.current = true
    setBusy(true)
    try {
      const ok = await request(command)
      setError(ok ? null : "conflict")
      return ok
    } catch (err) {
      const reason = err instanceof Error ? err.message : "network"
      setError(
        reason === "invalid" && command.type === "start" && command.itemId
          ? "unavailableLink"
          : reason === "invalid"
            ? "invalid"
            : reason === "conflict"
              ? "conflict"
              : "network",
      )
      return false
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  return {
    snapshot,
    busy,
    error,
    send,
    offset,
    refresh,
    reload: () => {
      setBusy(true)
      setRetry(v => v + 1)
    },
  }
}
