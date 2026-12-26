import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import type { MoodEntry } from "@/entities/mood"
import { factorsFor, indexDays, summarize } from "../lib/summary"
import { moodColors } from "./moodWash"
import { MoodAnalytics } from "./MoodAnalytics"
vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "en" }) }))
vi.mock("@/shared/lib/date", async importOriginal => ({
  ...(await importOriginal<typeof import("@/shared/lib/date")>()),
  useLocalDay: () => "2026-12-31",
}))
afterEach(cleanup)
const entry = (id: string, recordedAt: string, score: number, factors: MoodEntry["factors"]): MoodEntry => ({
  id,
  recordedAt,
  updatedAt: recordedAt,
  score,
  factors,
  timeZone: "Europe/Moscow",
  comment: "",
})
const rows = [
  entry("a", "2026-12-30T22:00:00Z", 1, ["work", "sleep"]),
  entry("b", "2026-12-31T09:00:00Z", 3, ["work"]),
  entry("c", "2026-12-29T09:00:00Z", 5, []),
]
it("averages local days equally and ignores gaps", () => {
  const days = indexDays(rows)
  expect(days.get("2026-12-31")).toEqual(rows.slice(0, 2))
  expect(summarize([...days.values(), []])).toMatchObject({ quality: 3.5, min: 1, max: 5, count: 2 })
  expect(summarize([[]]).quality).toBeNull()
  expect(factorsFor(rows)).toMatchObject([
    { factor: "work", days: 1, mean: 2, items: rows.slice(0, 2) },
    { factor: "sleep", mean: 1 },
  ])
})
it("opens day, rating and factor groups without excluding untagged records", () => {
  const onSelect = vi.fn()
  const { container } = render(<MoodAnalytics entries={rows} onSelect={onSelect} />)
  const choose = (label: string) => fireEvent.click(screen.getByText(label))
  const points = () => container.querySelectorAll("button[title]")
  expect(points()).toHaveLength(7)
  expect(container.querySelectorAll('circle[fill^="url"]')).toHaveLength(2)
  expect(container.querySelectorAll("linearGradient stop")).toHaveLength(5)
  expect(container.querySelectorAll('line[stroke^="url"]')).toHaveLength(1) // Range only, gaps stay open.
  fireEvent.pointerEnter(points()[3])
  expect(container.querySelector('circle[r="14"]')).toBeTruthy()
  fireEvent.pointerLeave(points()[3])
  expect(container.querySelector('circle[r="14"]')).toBeNull()
  fireEvent.click(points()[3])
  expect(onSelect).toHaveBeenLastCalledWith(rows.slice(0, 2), expect.any(String), expect.any(String))
  choose("Day")
  expect(points()).toHaveLength(2)
  expect(container.querySelectorAll('line[stroke^="url"]')).toHaveLength(1)
  choose("Year")
  choose("Calendar")
  expect(points()).toHaveLength(12)
  fireEvent.click(points()[11])
  expect(points()).toHaveLength(31)
  expect(screen.getByText("Distribution")).toBeTruthy()
  choose("Great")
  expect(onSelect).toHaveBeenLastCalledWith([rows[2]], "Great", expect.any(String))
  expect(screen.getByText("Factors")).toBeTruthy()
  choose("Work")
  expect(onSelect).toHaveBeenLastCalledWith(rows.slice(0, 2), "Work", expect.any(String))
  expect(container.querySelector(".overflow-x-auto, [style*='min-width']")).toBeNull()
})
it("shares the card palette across trend, factors, distribution and calendar", () => {
  const { container } = render(<MoodAnalytics entries={rows} onSelect={vi.fn()} />)
  expect(
    Array.from(container.querySelectorAll("linearGradient stop"), stop => stop.getAttribute("stop-color")),
  ).toEqual(moodColors)
  const bar = (label: string) =>
    screen.getByText(label).closest("button")!.querySelector<HTMLElement>("[style]")!.style
  const swatch = document.createElement("span")
  swatch.style.backgroundColor = moodColors[1]
  expect(bar("Work").backgroundColor).toBe(swatch.style.backgroundColor)
  expect(parseFloat(bar("Work").width)).toBeCloseTo(200 / 3)
  expect(bar("Low").backgroundColor).toBe(swatch.style.backgroundColor)
  fireEvent.click(screen.getByText("Calendar"))
  expect(container.querySelectorAll<HTMLButtonElement>("button[title]")[3].style.backgroundColor).toBe(
    swatch.style.backgroundColor,
  )
})
