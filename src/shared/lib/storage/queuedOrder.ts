import type { Completion } from "./completionQueue"

export type Order = { base: string[]; local: string[]; category: string | null; archived: boolean }
export type OrderReview = { id: string; title: string }[]
export type OrderMove = Pick<Order, "category" | "archived"> & {
  kind: "task" | "note"
  ids: string[]
  from: string
  to: string
}

type Entry = { id: string; category?: string; completed?: boolean; dueDate?: string | null; archivedAt?: string | null }

// Replace just the slots still occupied by members of this permutation.
export function applyOrder<T extends Entry>(items: T[], rows: Completion[], kind: "task" | "note") {
  let result = items
  for (const row of rows) {
    if (row.kind !== kind || !row.order) continue
    const { category, archived, local } = row.order
    const available = new Map(result.filter(item => kind === "task"
      ? !item.completed && !item.dueDate && (category === null || category === item.category)
      : !!item.archivedAt === archived).map(item => [item.id, item]))
    const wanted = local.filter(id => available.has(id))
    const slots = new Set(wanted)
    let i = 0
    result = result.map(item => slots.has(item.id) ? available.get(wanted[i++])! : item)
  }
  return result
}

export function queueMove(rows: Completion[], owner: string, move: OrderMove): Completion[] {
  const { from, to, kind, archived, category } = move
  const id = archived ? "@archive" : "@order"
  const previous = [...rows].reverse().find(row => row.kind === kind && row.id === id)
  const blocked = new Set(rows.filter(row => row.kind === kind && !row.order).map(row => row.id))
  const visible = move.ids.filter(key => !blocked.has(key))
  if (from === to || !visible.includes(from) || !visible.includes(to)) return rows
  // Re-read the latest local order inside the transaction for fast consecutive drags.
  let ids = visible
  for (const row of rows) {
    if (row.kind !== kind || row.id !== id || !row.order) continue
    const present = new Set(ids)
    const desired = row.order.local.filter(key => present.has(key))
    const slots = new Set(desired)
    let i = 0
    ids = ids.map(key => slots.has(key) ? desired[i++] : key)
  }
  const start = ids.indexOf(from)
  const end = ids.indexOf(to)
  // Stay within the existing 256 KiB request limit for very large collections.
  if (ids.length > 3000) ids = ids.slice(Math.min(start, end), Math.max(start, end) + 1)
  if (ids.length > 3000) {
    // Split a long drag into adjacent moves. Persist them together and send in order.
    const forward = start < end
    const path = forward ? ids : [...ids].reverse()
    let queued = rows
    for (let i = 1; i < path.length; i += 2999) {
      const part = [from, ...path.slice(i, i + 2999)]
      const target = part[part.length - 1]
      queued = queueMove(queued, owner, { ...move, ids: forward ? part : part.reverse(), to: target })
    }
    return queued
  }
  const local = ids.slice()
  local.splice(ids.indexOf(from), 1)
  local.splice(ids.indexOf(to), 0, from)
  const merge = previous?.order && previous.draft && previous.order.category === category &&
    previous.order.local.length === ids.length && previous.order.local.every((key, i) => key === ids[i])
  const base = merge ? previous.order!.base : ids
  const remaining = merge ? rows.filter(row => row !== previous) : rows
  if (base.every((key, i) => key === local[i])) return remaining
  const now = new Date().toISOString()
  return [...remaining, {
    owner, id, kind, operationId: crypto.randomUUID(), occurredAt: now, expectedUpdatedAt: now,
    completed: false, draft: true, order: { base, local, category, archived },
  }]
}

export function acceptOrder(row: Completion): Completion {
  if (!row.order || !row.orderReview) return row
  const base = row.orderReview.map(item => item.id)
  const present = new Set(base)
  const local = row.order.local.filter(id => present.has(id))
  return { ...row, order: { ...row.order, base, local }, orderReview: undefined, issue: undefined,
    operationId: crypto.randomUUID(), occurredAt: new Date().toISOString() }
}
