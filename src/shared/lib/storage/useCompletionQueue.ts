import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { useLanguage } from "@/shared/lib/i18n"
import { isOfflineMode, useIsOffline } from "@/shared/lib/pwa"
import { collectionOwner } from "./collectionCache"
import { acknowledge, deliver, nextOperations, queueTransaction, sameRecord, type Completion, type Change, type Creation, type EditFields, type DeleteTarget, resolveEditRow } from "./completionQueue"
import { queuePlan, type PlanChange } from "./queuedPlan"
import { acceptOrder, queueMove, type OrderMove } from "./queuedOrder"

type Input = Pick<Completion, "id" | "kind" | "day" | "completed" | "expectedUpdatedAt">
const channelName = "mytracker-queue"
export const CompletionContext = createContext<ReturnType<typeof useCompletionQueue> | null>(null)
export const useCompletions = () => useContext(CompletionContext)

export function usePendingCreation(id?: string | null) {
  return !!useCompletions()?.rows.some(row => (row.creation || row.edit || row.deletion) && row.id === id)
}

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
      channel.current.onmessage = ({ data }) => {
        if (data?.owner === owner && ["habit", "task", "note", "plan", "reminder"].includes(data.saved))
          window.dispatchEvent(new CustomEvent("collection-invalidated", { detail: [data.saved] }))
        void transact()
      }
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
  }, [owner, transact, wake])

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
        for (let op of nextOperations(current)) {
          if (!active() || isOfflineMode()) return
          if (op.draft) {
            // Seal before sending. A second tab may have replaced this draft.
            const sealed = await transact(list => list.map(row =>
              row.operationId === op.operationId && row.draft ? { ...row, draft: false } : row))
            if (!sealed || !active()) return
            const submitted = sealed.find(row => row.operationId === op.operationId && !row.issue)
            if (!submitted) {
              more = true
              continue
            }
            op = submitted
          }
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
          const ok = typeof result === "object" && "version" in result
          if (result === "conflict" || result === "missing" || (typeof result === "object" && !ok))
            window.dispatchEvent(new CustomEvent("collection-invalidated", { detail: [op.kind] }))
          if (ok) {
            const reads: Promise<unknown>[] = []
            window.dispatchEvent(new CustomEvent("completion-saved", { detail: { kind: op.kind, reads } }))
            const refreshed = await Promise.allSettled(reads)
            if (refreshed.some(read => read.status === "rejected" || read.value !== true)) {
              if (active()) timer = setTimeout(wake, retryDelay.current)
              retryDelay.current = Math.min(60000, retryDelay.current * 2)
              return
            }
          }
          const saved = await transact(list => ok ? acknowledge(list, op, result.version) :
            list.map(row => row.operationId !== op.operationId || row.issue ? row :
              typeof result !== "object" ? { ...row, issue: result } :
              "orderReview" in result ? { ...row, issue: "conflict", orderReview: result.orderReview } :
              "deletionReview" in result ? {
                ...row, issue: "conflict", deletion: { title: row.deletion!.title, current: result.deletionReview },
              } : { ...row, issue: "conflict", review: result.review }))
          if (!saved) return
          if (ok) channel.current?.postMessage({ owner, saved: op.kind })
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
      if (previous?.deletion) return list
      return !previous?.edit && previous?.completed === operation.completed ? list : [...list, operation]
    })
    if (!saved) toast.error(t("offline.writeFailed"))
    else wake()
  }, [owner, t, transact, wake])

  const createQueued = useCallback(async (creation: Creation) => {
    if (stopping.current || owner !== collectionOwner()) return false
    const now = new Date().toISOString()
    const operation: Completion = {
      owner, kind: "date" in creation ? "reminder" : "priority" in creation ? "task" : "note", id: creation.id, creation,
      operationId: creation.id, occurredAt: now, expectedUpdatedAt: now, completed: false,
    }
    const saved = await transact(list => list.some(row => row.operationId === operation.operationId)
      ? list : [...list, operation])
    const existing = saved?.find(row => row.operationId === operation.operationId)
    if (!existing || JSON.stringify(existing.creation) !== JSON.stringify(creation)) {
      toast.error(t("offline.writeFailed"))
      return false
    }
    wake()
    return true
  }, [owner, t, transact, wake])

  const savePlan = useCallback(async (change: PlanChange) => {
    if (stopping.current || owner !== collectionOwner()) return false
    let blocked = false
    const saved = await transact(list => {
      const result = queuePlan(list, owner, change)
      blocked = result === null
      return result ?? list
    })
    if (!saved || blocked) {
      toast.error(t(blocked ? "offline.wait" : "offline.writeFailed"))
      return false
    }
    wake()
    return true
  }, [owner, t, transact, wake])

  const moveQueued = useCallback(async (move: OrderMove) => {
    if (stopping.current || owner !== collectionOwner()) return
    const saved = await transact(list => queueMove(list, owner, move))
    if (!saved) toast.error(t("offline.writeFailed"))
    else wake()
  }, [owner, t, transact, wake])

  async function resolveOrder(op: Completion, keepLocal: boolean) {
    if (stopping.current || owner !== collectionOwner()) return
    const saved = await transact(list => list.flatMap(row =>
      row.operationId !== op.operationId || !row.issue ? [row] : keepLocal ? [acceptOrder(row)] : []))
    if (!saved) toast.error(t("offline.writeFailed"))
    if (!keepLocal) window.dispatchEvent(new CustomEvent("collection-invalidated", { detail: [op.kind] }))
    wake()
  }

  async function deleteQueued(kind: "task" | "note", target: DeleteTarget) {
    if (stopping.current || owner !== collectionOwner()) return
    const op: Completion = {
      owner, kind, id: target.id, expectedUpdatedAt: target.updatedAt, deletion: { title: target.title },
      operationId: crypto.randomUUID(), occurredAt: new Date().toISOString(), completed: false,
    }
    const saved = await transact(list => {
      if (list.some(row => sameRecord(row, op) && (row.creation || row.edit || row.deletion))) return list
      // An explicit deletion supersedes unsent toggles. A toggle already accepted
      // by the server changes the version and will require another confirmation.
      return [...list.filter(row => !sameRecord(row, op)), op]
    })
    if (!saved) toast.error(t("offline.writeFailed"))
    else if (!saved.some(row => sameRecord(row, op) && row.deletion)) toast.error(t("offline.wait"))
    else wake()
  }

  async function editQueued(kind: "task" | "note", id: string, base: EditFields, local: EditFields) {
    if (stopping.current || owner !== collectionOwner()) return false
    if ((Object.keys(local) as (keyof EditFields)[]).every(key => local[key] === base[key])) return true
    const now = new Date().toISOString()
    const op: Completion = {
      kind, id, owner, edit: { base, local }, operationId: crypto.randomUUID(),
      occurredAt: now, expectedUpdatedAt: now, completed: false,
    }
    const saved = await transact(list => list.some(row => sameRecord(row, op) && (row.creation || row.edit || row.deletion))
      ? list : [...list, op])
    if (!saved?.some(row => row.operationId === op.operationId)) {
      toast.error(t("offline.writeFailed"))
      return false
    }
    wake()
    return true
  }

  async function resolveEdit(op: Completion, choice: "local" | "server" | "copy") {
    if (stopping.current || owner !== collectionOwner() || !op.edit) return
    const saved = await transact(list => list.map(row =>
      row.operationId === op.operationId ? resolveEditRow(row, choice) : row))
    if (!saved) toast.error(t("offline.writeFailed"))
    wake()
  }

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
    if (stopping.current || owner !== collectionOwner()) return
    const known = rows.filter(row => sameRecord(row, op) &&
      (op.creation || (!!row.edit === !!op.edit && !!row.deletion === !!op.deletion)))
      .map(row => row.operationId)
    const saved = await transact(list => list.some(row => row.operationId === op.operationId && row.issue)
      ? list.filter(row => !known.includes(row.operationId)) : list)
    if (!saved) toast.error(t("offline.writeFailed"))
    window.dispatchEvent(new CustomEvent("collection-invalidated", { detail: [op.kind] }))
    wake()
  }

  async function reapply(op: Completion, version: string) {
    if (stopping.current || owner !== collectionOwner()) return
    // Reconfirm only the version shown in the conflict dialog.
    const id = crypto.randomUUID()
    const saved = await transact(list => list.map(row => {
      if (row.operationId !== op.operationId || row.issue !== "conflict") return row
      const next = { ...row, operationId: id, expectedUpdatedAt: version, issue: undefined }
      if (!row.deletion) return next
      if (row.deletion.current?.updatedAt !== version) return row
      return { ...next, deletion: { title: row.deletion.current.title }, occurredAt: new Date().toISOString() }
    }))
    if (!saved) toast.error(t("offline.writeFailed"))
    wake()
  }

  return { rows, unavailable, sessionLost, enqueue, createQueued, savePlan, moveQueued, resolveOrder, deleteQueued, editQueued, resolveEdit, prepareLogout, discard, reapply, wake }
}
