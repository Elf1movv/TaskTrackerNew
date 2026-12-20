import { useRef } from "react"
import { generateId } from "@/shared/lib/id"
import { useTracker } from "@/shared/lib/useTracker"

export const moodFactors = [
  "work",
  "sleep",
  "family",
  "social",
  "health",
  "sport",
  "rest",
  "finance",
  "weather",
] as const
export type MoodFactor = (typeof moodFactors)[number]
const labels: Record<MoodFactor, [string, string]> = {
  work: ["Работа", "Work"],
  sleep: ["Сон", "Sleep"],
  family: ["Семья", "Family"],
  social: ["Общение", "Social life"],
  health: ["Здоровье", "Health"],
  sport: ["Спорт", "Exercise"],
  rest: ["Отдых", "Rest"],
  finance: ["Финансы", "Finances"],
  weather: ["Погода", "Weather"],
}
export function factorLabel(factor: MoodFactor, language: string) {
  return labels[factor][language === "ru" ? 0 : 1]
}
export function ratingLabel(score: number, language: string) {
  const ratings =
    language === "ru"
      ? ["Тяжело", "Плохо", "Ровно", "Хорошо", "Отлично"]
      : ["Very low", "Low", "Neutral", "Good", "Great"]
  return ratings[score - 1]
}

export interface MoodInput {
  recordedAt: string
  timeZone: string
  score: number
  factors: MoodFactor[]
  comment: string
}
export interface MoodEntry extends MoodInput {
  id: string
  updatedAt: string
}

const clocks = new Map<string, Intl.DateTimeFormat>()
export function moodDay(entry: MoodEntry) {
  let clock = clocks.get(entry.timeZone)
  if (!clock) {
    clock = new Intl.DateTimeFormat("sv-SE", {
      timeZone: entry.timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
    clocks.set(entry.timeZone, clock)
  }
  return clock.format(new Date(entry.recordedAt))
}

export function useMood(today?: string) {
  const { snapshot, write, ...state } = useTracker<{ entries: MoodEntry[] }>("mood", today)
  // If a response was lost, repeating the same submission must reuse its identifier.
  const pending = useRef<{ id: string; payload: string } | null>(null)
  async function create(input: MoodInput) {
    const payload = JSON.stringify(input)
    if (pending.current?.payload !== payload) pending.current = { payload, id: generateId() }
    const saved = await write("POST", "", { ...input, id: pending.current.id })
    if (saved) pending.current = null
    return saved
  }
  return {
    ...state,
    entries: snapshot?.entries ?? [],
    create,
    update: (entry: MoodEntry, patch: MoodInput) =>
      write("PATCH", "/" + entry.id, { patch, expectedUpdatedAt: entry.updatedAt }),
    remove: (entry: MoodEntry) => write("DELETE", "/" + entry.id, { expectedUpdatedAt: entry.updatedAt }),
  }
}
