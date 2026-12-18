import { eachDayOfInterval, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from "date-fns"
import { formatDateKey } from "@/shared/lib/date"
import type { Section } from "./timer"

export interface Focus {
  day: string
  elapsed: number
  planned: number
  section: Section
  itemId: string
}

export type Period = "today" | "week" | "month"

export function summarize(rows: Focus[], period: Period, date: Date) {
  const range =
    period === "week"
      ? { start: startOfWeek(date, { weekStartsOn: 1 }), end: endOfWeek(date, { weekStartsOn: 1 }) }
      : period === "month"
        ? { start: startOfMonth(date), end: endOfMonth(date) }
        : { start: date, end: date }
  const days = eachDayOfInterval(range).map(day => ({ day, elapsed: 0 }))
  const byDay = new Map(days.map(d => [formatDateKey(d.day), d]))
  const groups = new Map<string, Pick<Focus, "section" | "itemId" | "elapsed">>()
  let total = 0,
    completed = 0,
    interrupted = 0
  for (const row of rows) {
    const day = byDay.get(row.day)
    if (!day) continue
    day.elapsed += row.elapsed
    total += row.elapsed
    if (row.elapsed === row.planned) completed++
    else interrupted++
    const key = row.itemId ? row.section + ":" + row.itemId : ""
    const group = groups.get(key)
    if (group) group.elapsed += row.elapsed
    else groups.set(key, { section: row.section, itemId: row.itemId, elapsed: row.elapsed })
  }
  return {
    days,
    total,
    completed,
    interrupted,
    groups: [...groups.values()].sort((a, b) => b.elapsed - a.elapsed),
  }
}
