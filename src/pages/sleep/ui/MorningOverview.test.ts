import { expect, it } from "vitest"
import type { SleepEntry } from "@/entities/sleep"
import { morningData } from "./morning-data"

function night(startAt: string, endAt: string): SleepEntry {
  return {
    id: startAt,
    startAt,
    endAt,
    startZone: "UTC",
    endZone: "UTC",
    updatedAt: endAt,
    goalMinutes: 480,
    quality: 4,
    kind: "main",
    comment: "",
  }
}

it("averages around midnight and compares only nights with a saved goal in the last seven days", () => {
  const entries = [
    night("2025-01-01T23:50Z", "2025-01-02T08:10Z"),
    night("2025-01-07T00:10Z", "2025-01-07T07:50Z"),
    night("2024-12-31T22:00Z", "2025-01-01T06:00Z"),
    { ...night("2025-01-08T12:00Z", "2025-01-08T13:00Z"), kind: "nap" as const },
  ]
  expect(morningData(entries, "2025-01-08", "")).toMatchObject({
    date: "2025-01-07",
    meanStart: "00:00",
    meanEnd: "08:00",
    goals: 2,
    hits: 1,
  })
  expect(morningData(entries, "2025-01-08", "2025-01-08").times).toBeNull()
})

it("totals split sleep without counting the gap or changing the date to the current day", () => {
  const data = morningData(
    [
      night("2025-01-01T23:00Z", "2025-01-02T03:00Z"),
      { ...night("2025-01-02T04:00Z", "2025-01-02T08:00Z"), goalMinutes: null },
    ],
    "2025-01-03",
    "",
  )
  expect(data.times).toMatchObject({ start: "23:00", end: "08:00", count: 2 })
  expect(data.night?.main).toBe(480)
  expect(data.goals).toBe(0)
})
