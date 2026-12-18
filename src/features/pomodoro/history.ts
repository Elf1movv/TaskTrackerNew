import { eachDayOfInterval, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from "date-fns"
import { formatDateKey } from "@/shared/lib/date"
import { duration, left, sections, type Interval, type Section } from "./timer"

export interface Focus {
  day: string
  elapsed: number
  section: Section
  itemId: string
}

export type Period = "today" | "week" | "month"

export function historyPrefix(userId: string) {
  return "mytracker:focus:" + encodeURIComponent(userId) + ":"
}

// One stable key per work interval. Concurrent tabs and a reload at zero
// address the same record; a break never enters the history.
export function recordFocus(userId: string, timer: Interval, now: number) {
  if (timer.rest) return true
  const remaining = left(timer, now)
  const elapsed = duration(false) - remaining
  if (elapsed < 1000) return true
  const finishedAt = remaining === 0 && timer.end !== null ? timer.end : now
  const key = historyPrefix(userId) + (timer.id ?? "legacy-" + finishedAt)
  const entry: Focus = {
    day: formatDateKey(new Date(finishedAt)),
    elapsed,
    section: timer.section,
    itemId: timer.itemId,
  }
  try {
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify(entry))
      window.dispatchEvent(new Event("pomodoro-history"))
    }
    return true
  } catch {
    return false
  }
}

export function readHistory(userId: string): Focus[] | null {
  const prefix = historyPrefix(userId)
  const rows: Focus[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      try {
        const row = JSON.parse(localStorage.getItem(key) ?? "null")
        if (
          row &&
          typeof row.day === "string" &&
          sections.includes(row.section) &&
          typeof row.itemId === "string" &&
          Number.isFinite(row.elapsed) &&
          row.elapsed > 0 &&
          row.elapsed <= duration(false)
        )
          rows.push(row)
      } catch {
        // Ignore a malformed entry without losing the rest of the history.
      }
    }
    return rows
  } catch {
    return null
  }
}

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
    if (row.elapsed === duration(false)) completed++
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
