import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { useLanguage } from "@/shared/lib/i18n"
import { isOfflineMode, useIsOffline } from "@/shared/lib/pwa"
import { collectionOwner } from "./collectionCache"
import { acknowledge, deliver, nextOperations, queueTransaction, sameRecord, type Completion, type Change } from "./completionQueue"

type Input = Pick<Completion, "id" | "kind" | "day" | "completed" | "expectedUpdatedAt">
const channelName = "mytracker-queue"
export const CompletionContext = createContext<ReturnType<typeof useCompletionQueue> | null>(null)
export const useCompletions = () => useContext(CompletionContext)

export function useCompletionQueue(owner: string) {
  const { t } = useLanguage()
  const offline = useIsOffline()
  const [rows, setRows] = useState<Completion[]>([])
  const [unavailable, setUnavailable] = useState(false)
  const [sessionLost, setSessionLost] = useState(false)
  const [cycle, setCycle] = useState(0)
  const channel = useRef<BroadcastChannel | null>(null)
  const serial = useRef(0)
  const stopping = useRef(false)
  const wake = useCallback(() => setCycle(i => i + 1), [])

  const transact = useCallback(async (change?: Change) => {
    const ticket = ++serial.current
    try {
      const result = await queueTransaction(owner, change)
      if (ticket === serial.current && collectionOwner() === owner) {
        setRows(result)
        setUnavailable(false)
      }
      if (change) channel.current?.postMessage("changed")
      return result
    } catch {
      if (collectionOwner() === owner) setUnavailable(true)
      return null
    }
  }, [owner])

  useEffect(() => {
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(channelName)
      channel.current.onmessage = () => { void transact() }
    }
    const resume = () => {
      if (!document.hidden) wake()
    }
    window.addEventListener("pageshow", resume)
    window.addEventListener("focus", resume)
    document.addEventListener("visibilitychange", resume)
    return () => {
      channel.current?.close()
      channel.current = null
      window.removeEventListener("pageshow", resume)
      window.removeEventListener("focus", resume)
      document.removeEventListener("visibilitychange", resume)
    }
  }, [transact, wake])

  const running = useRef(false)
  const retryDelay = useRef(2000)
  useEffect(() => {
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    const active = () => !disposed && !stopping.current && owner === collectionOwner()
    async function drain() {
      if (!active() || running.current) return
      running.current = true
      try {
        const current = await transact()
        if (!current || !active() || offline || sessionLost || isOfflineMode()) return
        let more = false
        for (const op of nextOperations(current)) {
          if (!active() || isOfflineMode()) return
          const controller = new AbortController()
          const timeout = setTimeout(() => controller.abort(), 12000)
          const result = await deliver(op, controller.signal).catch(() => "retry" as const)
          clearTimeout(timeout)
          if (stopping.current || owner !== collectionOwner()) return
          if (result === "session") {
            setSessionLost(true)
            return
          }
          if (result === "retry") {
            if (active()) timer = setTimeout(wake, retryDelay.current)
            retryDelay.current = Math.min(retryDelay.current * 2, 60000)
            return
          }
          const ok = typeof result === "object"
          if (result === "conflict") window.dispatchEvent(new CustomEvent("collection-invalidated", { detail: [op.kind] }))
          if (ok) {
            const reads: Promise<unknown>[] = []
            window.dispatchEvent(new CustomEvent("completion-saved", { detail: { kind: op.kind, reads } }))
            await Promise.allSettled(reads)
          }
          const saved = await transact(list => ok ? acknowledge(list, op, result.version) :
            list.map(row => row.operationId === op.operationId ? { ...row, issue: result } : row))
          if (!saved) return
          more = nextOperations(saved).length > 0
          retryDelay.current = 2000
        }
        if (active() && more) timer = setTimeout(wake, 0)
      } finally {
        running.current = false
        if (disposed && owner === collectionOwner() && !stopping.current) wake()
      }
    }
    if (navigator.locks) void navigator.locks.request(channelName + owner, drain).catch(() => setUnavailable(true))
    else void drain()
    return () => { disposed = true; clearTimeout(timer) }
  }, [cycle, offline, owner, sessionLost, transact, wake])

  const enqueue = useCallback(async (input: Input) => {
    if (stopping.current || owner !== collectionOwner()) return
    const operation: Completion = { ...input, owner, operationId: crypto.randomUUID(), occurredAt: new Date().toISOString() }
    const saved = await transact(list => {
      const previous = [...list].reverse().find(row => sameRecord(row, operation))
      return previous?.completed === operation.completed ? list : [...list, operation]
    })
    if (!saved) toast.error(t("offline.writeFailed"))
    else wake()
  }, [owner, t, transact, wake])

  async function prepareLogout(expected: string[]) {
    if (owner !== collectionOwner()) return false
    stopping.current = true
    const left = await transact(list => list.every(row => expected.includes(row.operationId)) ? [] : list)
    if (left && !left.length) return true
    stopping.current = false
    toast.error(t("offline.logoutCheck"))
    wake()
    return false
  }

  async function discard(op: Completion) {
    const known = rows.filter(row => sameRecord(row, op)).map(row => row.operationId)
    await transact(list => list.filter(row => !known.includes(row.operationId)))
    window.dispatchEvent(new CustomEvent("collection-invalidated", { detail: [op.kind] }))
    wake()
  }

  async function reapply(op: Completion, version: string) {
    // A fresh ID only after explicit review. Keep the original day and action time.
    const id = crypto.randomUUID()
    await transact(list => list.map(row => row.operationId === op.operationId && row.issue === "conflict"
      ? { ...row, operationId: id, expectedUpdatedAt: version, issue: undefined }
      : row))
    wake()
  }

  return { rows, unavailable, sessionLost, enqueue, prepareLogout, discard, reapply, wake }
}
