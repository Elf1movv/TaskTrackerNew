import { expect, it } from "vitest"
import { overlayPlans, queuePlan } from "./queuedPlan"

const now = new Date().toISOString()
const plan = {
  id: crypto.randomUUID(), createdAt: now, updatedAt: now, title: "Visit", description: null, completed: false,
  date: "2026-12-22", time: "09:00", endTime: "10:00", durationMinutes: 60, onHold: false,
}

it("folds changes into one offline creation and cancels it on delete until sealed", () => {
  const created = queuePlan([], "a", { action: "create", plan })!
  const patch = { date: null, time: null, endTime: null, onHold: true }
  const held = queuePlan(created, "a", { action: "edit", plan, patch })!
  expect(held).toHaveLength(1)
  expect(held[0].operationId).toBe(plan.id)
  const [visible] = overlayPlans([], held)
  expect(visible).toMatchObject(patch)
  const remove = { action: "delete", plan: visible } as const
  expect(queuePlan(held, "a", remove)).toEqual([])
  expect(queuePlan([{ ...held[0], draft: false }], "a", remove)).toBeNull()
})

it("merges independent drafts from two tabs but refuses a stale second move", () => {
  const move = queuePlan([], "a", { action: "edit", plan, patch: { date: "2026-12-23" } })!
  const title = queuePlan(move, "a", { action: "edit", plan, patch: { title: "Meeting" } })!
  expect(overlayPlans([plan], title)[0]).toMatchObject({ title: "Meeting", date: "2026-12-23" })
  expect(queuePlan(title, "a", { action: "edit", plan, patch: { date: "2026-12-24" } })).toBeNull()
})
