import { expect, it } from "vitest"
import { loadOperation, storeOperation, nextOperations, acknowledge } from "./completionQueue"
import { applyOrder, queueMove, type OrderMove } from "./queuedOrder"

const move: OrderMove = {
  kind: "task", ids: ["a", "b", "c"], from: "c", to: "a", category: "Work", archived: false,
}
const items = ["a", "hidden", "b", "new", "c"].map(id => ({
  id, completed: false, dueDate: null, category: id === "hidden" ? "Other" : "Work",
}))

it("keeps new, hidden, completed and dated rows in their slots and never recreates missing tasks", () => {
  const rows = queueMove([], "user", move)
  expect(applyOrder(items, rows, "task").map(t => t.id)).toEqual(["c", "hidden", "a", "new", "b"])
  expect(applyOrder(items.slice(1), rows, "task").map(t => t.id)).toEqual(["hidden", "c", "new", "b"])
  for (const patch of [{ completed: true }, { dueDate: "2026-12-24" }, { category: "Other" }]) {
    const changed = items.map(t => t.id === "c" ? { ...t, ...patch } : t)
    expect(applyOrder(changed, rows, "task")).toEqual(changed)
  }
  expect(applyOrder(items, rows, "note")).toEqual(items)
  const stored = storeOperation(rows[0])
  expect(stored.kind).toBe("order")
  expect(stored.issue).toBeTruthy()
  expect(loadOperation(structuredClone(stored))).toEqual(rows[0])
})

it("combines offline drags, cancels an undo and never mutates an operation already sent", () => {
  const first = queueMove([], "user", move)
  const undo = { ...move, from: "c", to: "b" }
  expect(queueMove(first, "user", undo)).toEqual([])
  const next = { ...move, from: "b", to: "a" }
  const combined = queueMove(first, "user", next)
  expect(combined).toHaveLength(1)
  expect(combined[0].order).toMatchObject({ base: move.ids, local: ["c", "b", "a"] })
  const sealed = { ...first[0], draft: false }
  const queued = queueMove([sealed], "user", next)
  expect(queued[0]).toEqual(sealed)
  expect(queued[1].order?.base).toEqual(sealed.order?.local)
  expect(nextOperations(queued)).toEqual([sealed])
  expect(acknowledge(queued, sealed, "ignored")).toEqual([queued[1]])
})

it("orders current and archived notes independently", () => {
  const notes = ["a", "x", "b", "y"].map(id => ({ id, archivedAt: "xy".includes(id) ? "2026" : null }))
  const current = queueMove([], "user", {
    ...move, kind: "note", category: null, ids: ["a", "b"], from: "a", to: "b",
  })
  const both = queueMove(current, "user", {
    ...move, kind: "note", category: null, archived: true, ids: ["x", "y"], from: "y", to: "x",
  })
  expect(applyOrder(notes, both, "note").map(n => n.id)).toEqual(["b", "y", "a", "x"])
  expect(nextOperations(both)).toHaveLength(2)
})

it.each([true, false])("splits long drags without losing positions (forward=%s)", forward => {
  const ids = Array.from({ length: 6020 }, (_, i) => String(i))
  const from = forward ? ids[0] : ids[ids.length - 1]
  const to = forward ? ids[ids.length - 1] : ids[0]
  const rows = queueMove([], "user", { ...move, ids, from, to })
  expect(rows).toHaveLength(3)
  expect(rows.every(row => row.order!.base.length <= 3000)).toBe(true)
  const result = applyOrder(ids.map(id => ({ id, category: "Work" })), rows, "task")
  expect(result.map(item => item.id)).toEqual(forward ? [...ids.slice(1), from] : [from, ...ids.slice(0, -1)])
})
