import { useCallback, useEffect, useRef, useState } from "react"
import { useLanguage } from "@/shared/lib/i18n"
import { useSyncRefresh } from "./collectionSync"
import { useSession } from "@/shared/lib/auth"
import { isNetworkError, isOfflineMode, reportNetworkFailure, useIsOffline } from "@/shared/lib/pwa"

function visible(key: string) {
  try {
    return localStorage.getItem(key) !== "hidden"
  } catch {
    return true
  }
}

// Today requests one local day, or seven for the sleep chart. Never persist personal records in browser storage.
export function useTracker<Snapshot>(tracker: "sleep" | "mood" | "matrix", today?: string) {
  const url = import.meta.env.VITE_API_URL + "/" + tracker
  const header = { sleep: "X-Sleep-Owner", mood: "X-Mood-Owner", matrix: "X-Matrix-Owner" }[tracker]
  const { data } = useSession()
  const owner = data?.user.id
  const key = "mytracker:" + tracker + "-card:" + owner
  const { language } = useLanguage()
  const ru = language === "ru"
  const offline = useIsOffline()
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState("")
  const [showToday, setVisible] = useState(() => tracker === "matrix" || visible(key))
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
    if (!enabled || !owner || offline || writing.current) return false
    const id = ++sequence.current
    try {
      const response = await fetch(
        url + (today ? "?today=" + today + (tracker === "sleep" ? "&week=1" : "") : ""),
        {
          headers: { [header]: owner },
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        },
      )
      if (!response.ok) throw new Error("Could not load tracker entries")
      const next: Snapshot = await response.json()
      if (sequence.current === id) {
        setSnapshot(next)
        setFailure("")
      }
    } catch (e) {
      if (sequence.current !== id) return
      if (isNetworkError(e)) reportNetworkFailure()
      setFailure("load")
      return false
    }
  }, [enabled, owner, today, offline, header, url, tracker])

  useSyncRefresh(tracker, refresh)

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

  async function write(method: string, path: string, body: object, onCommitted?: (next: Snapshot) => void) {
    if (!owner || writing.current || isOfflineMode()) return false
    writing.current = true
    invalidate()
    setBusy(true)
    let problem = ""
    try {
      const response = await fetch(url + path, {
        method,
        headers: { "Content-Type": "application/json", [header]: owner },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      })
      if (response.ok && tracker === "matrix") {
        // Matrix writes already return the complete, committed board.
        const next: Snapshot = await response.json()
        setSnapshot(next)
        onCommitted?.(next)
        setFailure("")
      } else if (!response.ok) {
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
    if (tracker !== "matrix" || problem) await refresh()
    setBusy(false)
    if (problem) setFailure(problem)
    return !problem
  }

  const messages: Record<string, string> = {
    load:
      tracker === "matrix"
        ? ru
          ? "Не удалось загрузить матрицу"
          : "Could not load matrix"
        : ru
          ? "Не удалось загрузить историю"
          : "Could not load history",
    save: ru ? "Не удалось сохранить. Проверьте данные." : "Could not save. Check the values.",
    uncertain:
      tracker === "matrix"
        ? ru
          ? "Ответ не получен. Обновите матрицу перед повтором."
          : "No response. Refresh the matrix before retrying."
        : ru
          ? "Ответ не получен. Проверьте историю перед повтором."
          : "No response. Check history before retrying.",
    conflict: ru ? "Запись изменилась. Откройте её заново." : "Entry changed. Please reopen it.",
    overlap: ru ? "Это время уже занято другой записью сна." : "This overlaps another sleep entry.",
  }
  const error =
    offline || !owner
      ? ru
        ? tracker === "matrix"
          ? "Для работы с матрицей нужно подключение"
          : "Для работы с трекером нужно подключение"
        : "A connection is required"
      : failure
        ? (messages[failure] ?? messages.save)
        : null
  return {
    snapshot,
    loaded: !!snapshot,
    loading: enabled && !snapshot && !error,
    busy,
    error,
    refresh,
    showToday,
    setShowToday,
    write,
  }
}
