import type { PlanValues, Schedule } from "./queuedPlan"
import { applyOrder, type Order, type OrderReview } from "./queuedOrder"

interface Draft {
  id: string
  title: string
  completed: boolean
  description: string | null
}
type ReminderDraft = Pick<Draft, "id" | "title" | "completed"> & {
  date: string; time: string | null; priority: "normal" | "critical"
}
export type Creation = ReminderDraft | (Draft & { schedule: Schedule }) | (Draft & { archivedAt: null }) | (Draft & {
  completedAt: null
  priority: "low" | "medium" | "high"
  category: string
  dueDate: string | null
})

export type EditFields = Pick<Draft, "title" | "description"> & {
  schedule?: Schedule
  completed?: boolean
  priority?: "low" | "medium" | "high"
  category?: string
  dueDate?: string | null
}
export type Review = { current: EditFields; conflicts: (keyof EditFields)[] }
export type DeleteTarget = { id: string; title: string; updatedAt: string }
type DeleteReview = { schedule?: Schedule; completed?: boolean; title: string; description: string | null; updatedAt: string }
export interface Completion {
  owner: string
  kind: "task" | "habit" | "note" | "plan" | "reminder"
  order?: Order
  draft?: boolean
  orderReview?: OrderReview
  deletion?: { title: string; current?: DeleteReview }
  creation?: Creation
  edit?: { base: EditFields; local: EditFields }
  review?: Review
  id: string
  day?: string
  operationId: string
  occurredAt: string
  expectedUpdatedAt: string
  completed: boolean
  issue?: "conflict" | "expired" | "missing" | "invalid"
}
export type Change = (rows: Completion[]) => Completion[]
export const sameRecord = (a: Completion, b: Completion) =>
  a.owner === b.owner && a.kind === b.kind && a.id === b.id && a.day === b.day

// A 5b tab treats any task operation without creation as a completion.
// Store edits, moves and deletions as blocked, distinct records so an old tab never sends or overlays them.
type StoredOperation = Completion | {
  owner: string
  id: string
  operationId: string
  kind: "edit" | "delete" | "order"
  issue: "invalid"
  operation: Completion
}

export function storeOperation(row: Completion): StoredOperation {
  if (row.kind !== "plan" && row.kind !== "reminder" && !row.edit && !row.deletion && !row.order) return row
  const { owner, id, operationId } = row
  return { owner, id, operationId, kind: row.order ? "order" : row.deletion ? "delete" : "edit", issue: "invalid", operation: row }
}

export function loadOperation(row: StoredOperation): Completion {
  return "operation" in row ? row.operation : row
}

// One short read-modify-write transaction per account. Never hold it across fetch.
export async function queueTransaction(owner: string, change?: Change): Promise<Completion[]> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("mytracker-completions", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("accounts")
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise<Completion[]>((resolve, reject) => {
      const tx = db.transaction("accounts", change ? "readwrite" : "readonly")
      const store = tx.objectStore("accounts")
      const read = store.get(owner)
      let result: Completion[]
      tx.onabort = () => reject(tx.error)
      tx.oncomplete = () => resolve(result)
      read.onsuccess = () => {
        try {
          const rows: Completion[] = (read.result ?? []).map(loadOperation)
          result = change ? change(rows) : rows
          if (result.some(row => row.owner !== owner) || result.length > 1000) throw Error()
          if (change && result !== rows) {
            if (result.length) store.put(result.map(storeOperation), owner)
            else store.delete(owner)
          }
        } catch {
          tx.abort()
        }
      }
    })
  } finally {
    db.close()
  }
}

export function acknowledge(rows: Completion[], op: Completion, version: string) {
  if (!rows.some(row => row.operationId === op.operationId)) return rows
  let advanced = false
  return rows.filter(row => row.operationId !== op.operationId).map(row => {
    if (advanced || !sameRecord(row, op)) return row
    advanced = true
    // A previous mark may already have converged on another device. Its receipt
    // must not authorize deletion of an unseen revision.
    return row.deletion || row.order ? row : { ...row, expectedUpdatedAt: version }
  })
}

export function nextOperations(rows: Completion[]) {
  return rows.filter((op, index) => !op.issue && rows.findIndex(row => sameRecord(row, op)) === index)
}

type Delivery = { version: string } | { orderReview: OrderReview } | { deletionReview: DeleteReview } | { review: Review } | NonNullable<Completion["issue"]> | "retry" | "session"
export async function deliver(op: Completion, signal: AbortSignal): Promise<Delivery> {
  const { owner, kind, id, day, operationId, occurredAt, expectedUpdatedAt, completed } = op
  if (Date.now() - Date.parse(occurredAt) > 30 * 86400000) return "expired"
  const action = op.order ? "queued/order" : op.deletion ? "queued/delete" : op.creation || op.edit ? "queued" : encodeURIComponent(id) + "/completion"
  const response = await fetch(import.meta.env.VITE_API_URL + "/" + kind + "s/" + action, {
    method: op.creation || op.deletion || op.order ? "POST" : "PUT", credentials: "include", signal,
    headers: { "Content-Type": "application/json", "X-Collection-Owner": owner },
    body: JSON.stringify(op.order ? { operationId, occurredAt, ...op.order }
      : op.deletion ? { id, operationId, occurredAt, expectedUpdatedAt }
      : op.creation ? { operationId, occurredAt, item: op.creation }
      : op.edit ? { id, operationId, occurredAt, ...op.edit }
      : { day, operationId, occurredAt, expectedUpdatedAt, completed }),
  })
  if (response.status === 401 || response.status === 403) return "session"
  if (response.status === 404) return "missing"
  if (response.status === 409 && op.order) {
    const { current } = await response.json()
    const ids = new Set(op.order.base)
    if (!Array.isArray(current) || current.length < 2 ||
      !current.every(item => typeof item?.title === "string" && ids.delete(item.id))) return "invalid"
    return { orderReview: current as OrderReview }
  }
  if (response.status === 409 && op.deletion) {
    const { current } = await response.json()
    if (typeof current?.title !== "string" || typeof current.updatedAt !== "string" ||
        !Number.isFinite(Date.parse(current.updatedAt)) ||
        (current.description !== null && typeof current.description !== "string")) return "invalid"
    return { deletionReview: current as DeleteReview }
  }
  if (response.status === 409 && op.edit) {
    const review: Review = await response.json()
    if (!review.current || !Array.isArray(review.conflicts) || !review.conflicts.length ||
        !review.conflicts.every(key => Object.keys(op.edit!.base).includes(key) && Object.keys(review.current).includes(key)))
      return "invalid"
    return { review }
  }
  if (response.status === 409) return "conflict"
  if (response.status === 422) return "expired"
  if (response.status === 408 || response.status === 429 || response.status >= 500) return "retry"
  if (!response.ok) return "invalid"
  const { version } = await response.json()
  if (typeof version !== "string" || !Number.isFinite(Date.parse(version))) return "retry"
  return { version }
}

export function overlayHabits<T extends { id: string; completedDates: string[] }>(items: T[], rows: Completion[]) {
  const pending = rows.filter(row => row.kind === "habit")
  if (!pending.length) return items
  return items.map(item => {
    const dates = new Set(item.completedDates)
    for (const row of pending) {
      if (row.id !== item.id || !row.day) continue
      if (row.completed) dates.add(row.day)
      else dates.delete(row.day)
    }
    return { ...item, completedDates: Array.from(dates) }
  })
}

export function overlayEdits<T extends { id: string }>(items: T[], rows: Completion[], kind: "task" | "note") {
  const hidden = new Set(rows.filter(row => row.kind === kind && row.deletion && !row.issue).map(row => row.id))
  if (hidden.size) items = items.filter(item => !hidden.has(item.id))
  const edits = new Map(rows.filter(row => row.kind === kind && row.edit).map(row => [row.id, row.edit]))
  if (!edits.size) return applyOrder(items, rows, kind)
  const edited = items.map(item => {
    const edit = edits.get(item.id)
    if (!edit) return item
    const result = { ...item }
    for (const key of Object.keys(edit.local) as (keyof EditFields)[]) {
      if (edit.local[key] !== edit.base[key]) Object.assign(result, { [key]: edit.local[key] })
    }
    return result
  })
  return applyOrder(edited, rows, kind)
}

export function overlayTasks<T extends { id: string; completed: boolean; completedAt: string | null }>(items: T[], rows: Completion[]) {
  items = overlayEdits(items, rows, "task")
  const pending = new Map(rows.filter(row => row.kind === "task" && !row.creation && !row.edit && !row.deletion && !row.order).map(row => [row.id, row]))
  if (!pending.size) return items
  return items.map(item => {
    const row = pending.get(item.id)
    return row ? { ...item, completed: row.completed, completedAt: row.completed ? row.occurredAt : null } : item
  })
}

export function resolveEditRow(row: Completion, choice: "local" | "server" | "copy"): Completion {
  if (!row.edit) return row
  const operationId = crypto.randomUUID()
  const occurredAt = new Date().toISOString()
  const { base, local } = row.edit
  if (choice === "copy" && row.issue === "missing") {
    const draft = { id: operationId, title: local.title, description: local.description, completed: false }
    const creation: Creation = row.kind === "plan"
      ? { ...(local as PlanValues), id: operationId }
      : row.kind === "task"
      ? { ...draft, priority: local.priority!, category: local.category!, dueDate: local.dueDate!, completedAt: null }
      : { ...draft, archivedAt: null }
    return { ...row, id: operationId, operationId, occurredAt, creation, draft: row.kind === "plan", edit: undefined, issue: undefined }
  }
  if (!row.review || choice === "copy") return row
  const { current, conflicts } = row.review
  const [key, ...remaining] = conflicts
  const selected = { [key]: current[key] }
  const edit = { base: { ...base, ...selected }, local: choice === "local" ? local : { ...local, ...selected } }
  return { ...row, edit, operationId, occurredAt, issue: remaining.length ? row.issue : undefined,
    review: remaining.length ? { current, conflicts: remaining } : undefined }
}
