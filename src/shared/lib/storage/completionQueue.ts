interface Draft {
  id: string
  title: string
  completed: boolean
  description: string | null
}
export type Creation = (Draft & { archivedAt: null }) | (Draft & {
  completedAt: null
  priority: "low" | "medium" | "high"
  category: string
  dueDate: string | null
})

export interface Completion {
  owner: string
  kind: "task" | "habit" | "note"
  creation?: Creation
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
          const rows: Completion[] = read.result ?? []
          result = change ? change(rows) : rows
          if (result.some(row => row.owner !== owner) || result.length > 1000) throw Error()
          if (change && result !== rows) {
            if (result.length) store.put(result, owner)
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
    return { ...row, expectedUpdatedAt: version }
  })
}

export function nextOperations(rows: Completion[]) {
  return rows.filter((op, index) => !op.issue && rows.findIndex(row => sameRecord(row, op)) === index)
}

export async function deliver(op: Completion, signal: AbortSignal) {
  const { owner, kind, id, day, operationId, occurredAt, expectedUpdatedAt, completed } = op
  if (Date.now() - Date.parse(occurredAt) > 30 * 86400000) return "expired"
  const action = op.creation ? "queued" : encodeURIComponent(id) + "/completion"
  const response = await fetch(import.meta.env.VITE_API_URL + "/" + kind + "s/" + action, {
    method: op.creation ? "POST" : "PUT", credentials: "include", signal,
    headers: { "Content-Type": "application/json", "X-Collection-Owner": owner },
    body: JSON.stringify(op.creation ? { operationId, occurredAt, item: op.creation }
      : { day, operationId, occurredAt, expectedUpdatedAt, completed }),
  })
  if (response.status === 401 || response.status === 403) return "session"
  if (response.status === 404) return "missing"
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

export function overlayTasks<T extends { id: string; completed: boolean; completedAt: string | null }>(items: T[], rows: Completion[]) {
  const pending = new Map(rows.filter(row => row.kind === "task" && !row.creation).map(row => [row.id, row]))
  if (!pending.size) return items
  return items.map(item => {
    const row = pending.get(item.id)
    return row ? { ...item, completed: row.completed, completedAt: row.completed ? row.occurredAt : null } : item
  })
}
