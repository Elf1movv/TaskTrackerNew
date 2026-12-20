import { useCallback, useEffect, useRef, useState } from "react"
import { useLanguage } from "@/shared/lib/i18n"
import { useSession } from "@/shared/lib/auth"
import { isNetworkError, isOfflineMode, reportNetworkFailure, useIsOffline } from "@/shared/lib/pwa"

export interface SleepInput {
  startAt: string
  endAt: string | null
  startZone: string
  endZone: string
  kind: "main" | "nap"
  quality: number | null
  comment: string
}

export interface SleepEntry extends SleepInput {
  id: string
  updatedAt: string
  goalMinutes: number | null
}

interface Snapshot {
  entries: SleepEntry[]
  goalMinutes: number | null
}

const url = import.meta.env.VITE_API_URL + "/sleep"

function visible(key: string) {
  try {
    return localStorage.getItem(key) !== "hidden"
  } catch {
    return true
  }
}

// Only mounted on Sleep and Today. Sleep records stay in memory.
export function useSleep(today?: string) {
  const { data } = useSession()
  const owner = data?.user.id
  const key = "mytracker:sleep-card:" + owner
  const { language } = useLanguage()
  const ru = language === "ru"
  const offline = useIsOffline()
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState("")
  const [showToday, setVisible] = useState(() => visible(key))
  const writing = useRef(false)
  const sequence = useRef(0)
  const invalidate = useCallback(() => {
    sequence.current += 1
  }, [])
  const enabled = !!owner && (!today || showToday)

  function setShowToday(show: boolean) {
    setVisible(show)
    try {
      localStorage.setItem(key, show ? "shown" : "hidden")
    } catch {
      // Preferences may be unavailable in private browsing.
    }
  }

  const refresh = useCallback(async () => {
    if (!enabled || !owner || offline || writing.current) return
    const id = ++sequence.current
    try {
      const response = await fetch(url + (today ? "?today=" + today : ""), {
        headers: { "X-Sleep-Owner": owner },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) throw new Error("sleep")
      const next: Snapshot = await response.json()
      if (sequence.current === id) {
        setSnapshot(next)
        setFailure("")
      }
    } catch (e) {
      if (sequence.current !== id) return
      if (isNetworkError(e)) reportNetworkFailure()
      setFailure("load")
    }
  }, [enabled, owner, today, offline])

  useEffect(() => {
    const wake = () => {
      if (!document.hidden) void refresh()
    }
    const initial = window.setTimeout(wake, 0)
    window.addEventListener("focus", wake)
    document.addEventListener("visibilitychange", wake)
    return () => {
      window.clearTimeout(initial)
      invalidate()
      window.removeEventListener("focus", wake)
      document.removeEventListener("visibilitychange", wake)
    }
  }, [refresh, invalidate])

  async function write(method: string, path: string, body: object) {
    if (!owner || writing.current || isOfflineMode()) return false
    writing.current = true
    invalidate()
    setBusy(true)
    let problem = ""
    try {
      const response = await fetch(url + path, {
        method,
        headers: { "Content-Type": "application/json", "X-Sleep-Owner": owner },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) {
        problem =
          response.status === 409
            ? ((await response.json()).error ?? "conflict")
            : response.status === 404
              ? "conflict"
              : "save"
      }
    } catch (e) {
      if (isNetworkError(e)) reportNetworkFailure()
      problem = "uncertain"
    } finally {
      writing.current = false
    }
    await refresh()
    setBusy(false)
    if (problem) setFailure(problem)
    return !problem
  }

  const messages: Record<string, string> = {
    load: ru ? "Не удалось загрузить сон" : "Could not load sleep history",
    save: ru ? "Не удалось сохранить. Проверьте данные." : "Could not save. Check the values.",
    uncertain: ru
      ? "Ответ не получен. Проверьте историю перед повтором."
      : "No response. Check history before retrying.",
    conflict: ru ? "Запись изменилась. Откройте её заново." : "Entry changed. Please reopen it.",
    overlap: ru ? "Это время уже занято другой записью сна." : "This overlaps another sleep entry.",
  }
  const error =
    offline || !owner
      ? ru
        ? "Для работы со сном нужно подключение"
        : "Sleep requires a connection"
      : failure
        ? (messages[failure] ?? messages.save)
        : null
  return {
    entries: snapshot?.entries ?? [],
    loaded: !!snapshot,
    goalMinutes: snapshot?.goalMinutes ?? null,
    loading: enabled && !snapshot && !error,
    busy,
    error,
    refresh,
    showToday,
    setShowToday,
    create: (input: SleepInput) => write("POST", "", { ...input, id: crypto.randomUUID() }),
    update: (entry: SleepEntry, patch: SleepInput) =>
      write("PATCH", "/" + entry.id, { patch, expectedUpdatedAt: entry.updatedAt }),
    remove: (entry: SleepEntry) => write("DELETE", "/" + entry.id, { expectedUpdatedAt: entry.updatedAt }),
    setGoal: (goalMinutes: number | null) => write("PUT", "/goal", { goalMinutes }),
  }
}
