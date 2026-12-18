import { generateId } from "@/shared/lib/id"

export const sections = ["today", "tasks", "goals", "habits"] as const
export type Section = (typeof sections)[number]

export interface Interval {
  id?: string
  section: Section
  itemId: string
  rest: boolean
  end: number | null
  remaining: number
}

export const duration = (rest: boolean) => (rest ? 5 : 25) * 60_000

export function start(section: Section, itemId: string, rest: boolean, now: number): Interval {
  const remaining = duration(rest)
  return { id: generateId(), section, itemId, rest, end: now + remaining, remaining }
}

// A suspended tab can derive elapsed time from the same deadline on return.
export function left(timer: Interval, now: number) {
  return timer.end === null ? timer.remaining : Math.max(0, Math.min(timer.remaining, timer.end - now))
}

export function advance(timer: Interval, now: number): Interval {
  const remaining = left(timer, now)
  if (!remaining) return start(timer.section, timer.itemId, !timer.rest, now)
  return { ...timer, remaining, end: timer.end === null ? now + remaining : null }
}

export function readTimer(key: string): Interval | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null")
    if (
      value &&
      (value.id === undefined || typeof value.id === "string") &&
      sections.includes(value.section) &&
      typeof value.itemId === "string" &&
      typeof value.rest === "boolean" &&
      (value.end === null || Number.isFinite(value.end)) &&
      Number.isFinite(value.remaining) &&
      value.remaining > 0 &&
      value.remaining <= duration(value.rest)
    ) {
      return value
    }
  } catch {
    // Storage can be disabled or contain an older session format.
  }
  return null
}
