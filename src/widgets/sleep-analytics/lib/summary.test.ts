import { describe, it, expect } from "vitest"
import type { SleepEntry } from "@/entities/sleep"
import { byDay, summarize } from "./summary"

function entry(values: Partial<SleepEntry>): SleepEntry {
  return {
    id: "test",
    startAt: "2026-01-31T14:00:00Z",
    endAt: "2026-01-31T22:00:00Z",
    startZone: "Europe/Moscow",
    endZone: "Europe/Moscow",
    kind: "main",
    quality: 4,
    comment: "",
    goalMinutes: 480,
    updatedAt: "2026-01-31T22:00:00Z",
    ...values,
  }
}

describe("sleep analytics", () => {
  it("uses local wake date and excludes running intervals", () => {
    const days = byDay([entry({}), entry({ endAt: null })])
    expect([...days.keys()]).toEqual(["2026-02-01"])
    expect(days.get("2026-02-01")?.intervals).toEqual([{ from: -420, to: 60 }])
  })
  it("adds split intervals and counts naps separately from goal", () => {
    const days = byDay([
      entry({ endAt: "2026-01-31T21:00:00Z" }),
      entry({ startAt: "2026-01-31T21:30:00Z", quality: 2 }),
      entry({ kind: "nap", startAt: "2026-02-01T10:00:00Z", endAt: "2026-02-01T11:00:00Z", quality: null }),
    ])
    expect(summarize([...days.values()])).toMatchObject({
      main: 450,
      total: 510,
      hits: 0,
      goals: 1,
      quality: 3,
      ratings: 2,
    })
  })
  it("does not turn empty or unrated days into zeros", () => {
    expect(summarize([])).toMatchObject({ main: null, total: null, quality: null })
    expect(summarize([...byDay([entry({ quality: null, goalMinutes: null })]).values()])).toMatchObject({
      quality: null,
      ratings: 0,
      goals: 0,
    })
  })
  it("uses elapsed time across the daylight saving change", () => {
    const days = byDay([
      entry({ startAt: "2026-03-28T22:00:00Z", endAt: "2026-03-29T05:00:00Z", endZone: "Europe/Berlin" }),
    ])
    expect(days.get("2026-03-29")?.main).toBe(420)
  })
})
