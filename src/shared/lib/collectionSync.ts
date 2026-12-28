import { useEffect } from "react"

type Refresh = () => Promise<void | boolean>
type Snapshot = { generation: string; versions: Record<string, number> }

const readers = new Map<string, Set<Refresh>>()
const editors = new Map<string, number>()

export function useSyncRefresh(label: string, refresh: Refresh, enabled=true) {
  useEffect(() => {
    if(!enabled)return
    const group = readers.get(label) ?? new Set<Refresh>()
    group.add(refresh)
    readers.set(label, group)
    return () => {
      group.delete(refresh)
      if (!group.size) readers.delete(label)
    }
  }, [label, refresh, enabled])
}

// A remote rename or deletion must not unmount a live editor or silently
// replace the revision that its fields were based on.
export function isEditing(label: string) {
  return editors.has(label)
}

export function useHoldSync(label: string) {
  useEffect(() => {
    editors.set(label, (editors.get(label) ?? 0) + 1)
    return () => {
      const remaining = (editors.get(label) ?? 1) - 1
      if (remaining) editors.set(label, remaining)
      else {
        editors.delete(label)
        window.dispatchEvent(new Event("sync-editor-closed"))
      }
    }
  }, [label])
}

export function startCollectionSync(owner: string) {
  const url = import.meta.env.VITE_API_URL + "/sync"
  const applied = new Map<string, string>()
  let source: EventSource | undefined
  let pending: number | undefined
  let running = false
  let queued = false
  let stopped = false
  let firstGeneration: string | undefined
  let lastCheck = 0
  const lifetime = new AbortController()

  function schedule() {
    if (stopped || document.hidden) return
    if (running) {
      queued = true
      return
    }
    if (pending === undefined) pending = window.setTimeout(check, 150)
  }

  async function check() {
    pending = undefined
    if (stopped || document.hidden) return
    running = true
    try {
      const response = await fetch(url, {
        headers: { "X-Collection-Owner": owner },
        cache: "no-store",
        signal: AbortSignal.any
          ? AbortSignal.any([lifetime.signal, AbortSignal.timeout(10000)])
          : AbortSignal.timeout(10000),
      })
      if (response.status === 401 || response.status === 403) {
        stop()
        return
      }
      if (!response.ok) return
      const { generation, versions }: Snapshot = await response.json()
      if (stopped || document.hidden || !generation || !versions) return
      lastCheck = Date.now()
      firstGeneration ??= generation
      await Promise.allSettled(Array.from(readers, async ([label, group]) => {
        const version = generation + "/" + (versions[label] ?? 0)
        if ((applied.get(label) ?? firstGeneration + "/0") === version || isEditing(label)) return
        const results = await Promise.all([...group].map(refresh => refresh()))
        if (!results.includes(false)) applied.set(label, version)
      }))
    } catch {
      // A missed hint is recoverable. Only data requests determine offline mode.
    } finally {
      running = false
      if (queued) {
        queued = false
        schedule()
      }
    }
  }

  function restored() {
    // The local state can be incomplete after a failed data request.
    // Reconcile once even if the server's in-memory hints didn't advance.
    firstGeneration = ""
    applied.clear()
    schedule()
  }

  function visibility() {
    if (document.hidden) {
      source?.close()
      source = undefined
      return
    }
    if (!source && typeof EventSource !== "undefined") {
      try {
        source = new EventSource(url + "/events")
        source.onopen = schedule
        source.onmessage = schedule
      } catch {
        // Some embedded browsers expose EventSource but block its construction.
        source = undefined
      }
    }
    schedule()
  }

  const timer = window.setInterval(() => {
    if (source?.readyState !== 1 || Date.now() - lastCheck >= 60000) schedule()
  }, 15000)
  document.addEventListener("visibilitychange", visibility)
  window.addEventListener("focus", schedule)
  window.addEventListener("online", schedule)
  window.addEventListener("connection-restored", restored)
  window.addEventListener("sync-editor-closed", schedule)
  visibility()

  function stop() {
    stopped = true
    lifetime.abort()
    source?.close()
    window.clearTimeout(pending)
    window.clearInterval(timer)
    document.removeEventListener("visibilitychange", visibility)
    window.removeEventListener("focus", schedule)
    window.removeEventListener("online", schedule)
    window.removeEventListener("connection-restored", restored)
    window.removeEventListener("sync-editor-closed", schedule)
  }
  return stop
}
