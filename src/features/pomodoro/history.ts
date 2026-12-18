import { eachDayOfInterval, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from "date-fns"
import { formatDateKey } from "@/shared/lib/date"
import type { Target } from "./timer"

export interface Focus extends Target {
  day: string
  elapsed: number
  planned: number
}

export interface Group extends Target {
  elapsed: number
  direct: number
  children: Map<string, Group>
}
function accumulate(groups: Map<string, Group>, key: string, link: Target, elapsed: number) {
  let group = groups.get(key)
  if (!group) {
    group = { ...link, elapsed: 0, direct: 0, children: new Map() }
    groups.set(key, group)
  }
  group.elapsed += elapsed
  return group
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
  const groups = new Map<string, Group>()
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

    const { section, itemId, subgoalId, stepId, elapsed } = row
    let group = accumulate(groups, key, { section, itemId }, elapsed)
    if (subgoalId)
      group = accumulate(group.children, "sub:" + subgoalId, { section, itemId, subgoalId }, elapsed)
    if (stepId)
      group = accumulate(group.children, "step:" + stepId, { section, itemId, subgoalId, stepId }, elapsed)
    group.direct += elapsed
  }
  return {
    days,
    total,
    completed,
    interrupted,
    groups: [...groups.values()].sort((a, b) => b.elapsed - a.elapsed),
  }
}
