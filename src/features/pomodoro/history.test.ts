import { beforeEach, afterEach, expect, it } from "vitest"
import { legacyBatch } from "./legacy"
import { summarize, type Focus } from "./history"

beforeEach(() => localStorage.clear())
afterEach(() => localStorage.clear())

it("only clears acknowledged unchanged data for the current account", () => {
  localStorage.setItem("mytracker:focus:a:id", '{"elapsed":1000}')
  localStorage.setItem("mytracker:pomodoro:a:sound", "off")
  localStorage.setItem("mytracker:pomodoro:b:sound", "off")
  const batch = legacyBatch("a")!
  expect(batch.command).toEqual({ type: "import", sound: false, rows: [{ id: "id", elapsed: 1000 }] })
  expect(localStorage.length).toBe(3)
  localStorage.setItem("mytracker:pomodoro:a:sound", "on")
  batch.clear()
  expect(localStorage.length).toBe(2)
  expect(legacyBatch("b")!.command.sound).toBe(false)
})
it("uses local Monday and month boundaries and combines unlinked work", () => {
  const date = new Date(2026, 11, 18, 8)
  const sample: Focus = { section: "today", itemId: "", planned: 900000, elapsed: 60000, day: "2026-12-18" }
  const rows: Focus[] = [
    sample,
    { ...sample, day: "2026-12-14", section: "tasks" },
    { ...sample, day: "2026-12-13" },
    { ...sample, day: "2026-11-30" },
    { ...sample, itemId: "id", elapsed: 1500000, planned: 1500000 },
  ]
  expect(summarize(rows, "today", date)).toMatchObject({ total: 1560000, completed: 1, interrupted: 1 })
  const week = summarize(rows, "week", date)
  expect(week.days).toHaveLength(7)
  expect(week.days[0].elapsed).toBe(60000)
  expect(week.groups.map(g => g.elapsed)).toEqual([1500000, 120000])
  expect(summarize(rows, "month", date).total).toBe(1680000)
})

it("rolls up direct, subgoal and step time without counting it twice", () => {
  const row: Focus = { section: "goals", itemId: "g", day: "2026-12-18", elapsed: 60000, planned: 60000 }
  const summary = summarize(
    [row, { ...row, subgoalId: "s" }, { ...row, subgoalId: "s", stepId: "p" }, { ...row, stepId: "p" }],
    "today",
    new Date(2026, 11, 18),
  )
  expect(summary.total).toBe(240000)
  expect(summary.groups).toHaveLength(1)
  const goal = summary.groups[0]
  expect(goal.elapsed).toBe(summary.total)
  expect(goal.direct).toBe(60000)
  expect(goal.children.get("sub:s")?.elapsed).toBe(120000)
  expect(goal.children.get("sub:s")?.children.get("step:p")?.elapsed).toBe(60000)
})
