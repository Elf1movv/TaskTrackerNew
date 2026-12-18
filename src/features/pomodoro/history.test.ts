import { beforeEach, afterEach, expect, it } from "vitest"
import { advance, start, duration } from "./timer"
import { recordFocus, readHistory, summarize, type Focus } from "./history"

beforeEach(() => localStorage.clear())
afterEach(() => localStorage.clear())

it("records a finished interval once across tabs and reloads, on its actual deadline day", () => {
  const time = new Date(2026, 11, 17, 23, 30).getTime()
  const timer = start("tasks", "t", false, time)
  recordFocus("a", timer, time + duration(false))
  recordFocus("a", JSON.parse(JSON.stringify(timer)), time + 86400000)
  expect(readHistory("a")).toEqual([{ section: "tasks", itemId: "t", elapsed: 1500000, day: "2026-12-17" }])
  expect(readHistory("b")).toEqual([])
})

it("saves only active work, including a manual stop on pause, and ignores breaks", () => {
  const timer = start("goals", "g", false, 0)
  const paused = advance(timer, 120000)
  const resumed = advance(paused, 240000)
  recordFocus("a", advance(resumed, 300000), 600000)
  recordFocus("a", start("tasks", "", true, 0), 400000)
  expect(readHistory("a")?.map(row => row.elapsed)).toEqual([180000])
})

it("uses local Monday and month boundaries and combines unlinked work", () => {
  const date = new Date(2026, 11, 18, 8)
  const sample: Focus = { section: "today", itemId: "", elapsed: 60000, day: "2026-12-18" }
  const rows: Focus[] = [
    sample,
    { ...sample, day: "2026-12-14", section: "tasks" },
    { ...sample, day: "2026-12-13" },
    { ...sample, day: "2026-11-30" },
    { ...sample, itemId: "id", elapsed: duration(false) },
  ]
  expect(summarize(rows, "today", date)).toMatchObject({ total: 1560000, completed: 1, interrupted: 1 })
  const week = summarize(rows, "week", date)
  expect(week.days).toHaveLength(7)
  expect(week.days[0].elapsed).toBe(60000)
  expect(week.groups.map(g => g.elapsed)).toEqual([1500000, 120000])
  expect(summarize(rows, "month", date).total).toBe(1680000)
})
