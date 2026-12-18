export const sections = ["today", "tasks", "goals", "habits"] as const
export type Section = (typeof sections)[number]
export interface Scenario {
  id: string
  name: string
  work: number
  break: number
  cycles: number
  autoBreak: boolean
  autoWork: boolean
  quotes: boolean
}
export interface Target {
  section: Section
  itemId: string
  subgoalId?: string
  stepId?: string
}
export interface Interval extends Target {
  id: string
  scenario: Scenario
  cycle: number
  planned: number
  rest: boolean
  remaining: number
  end: number | null
  waiting: boolean
}
export interface Snapshot {
  version: number
  now: number
  presets: Scenario[]
  state: { recent?: Target[]; timer: Interval | null; selected: string; sound: boolean; custom: Scenario[] }
}
export type Action =
  | ({ type: "start"; scenario: string } & Target)
  | { type: "pause" | "resume" | "next" | "stop" }
  | { type: "sound"; enabled: boolean }
  | { type: "save"; scenario: Omit<Scenario, "id">; id?: string }
  | { type: "delete"; id: string }
  | { type: "import"; rows: unknown[]; sound?: boolean; timer?: unknown }

export function left(timer: Interval, now: number) {
  return timer.end === null ? timer.remaining : Math.max(0, Math.min(timer.remaining, timer.end - now))
}
export function lengthInMinutes(s: Omit<Scenario, "id">) {
  return s.work * s.cycles + s.break * (s.cycles - 1)
}

export function scenarioName(s: Scenario, language: "ru" | "en") {
  const names: Record<string, string[]> = {
    classic: ["Классический", "Classic"],
    deep: ["Глубокий фокус", "Deep focus"],
    quick: ["Быстрый старт", "Quick start"],
    long: ["Длинная сессия", "Long session"],
  }
  return names[s.id]?.[language === "ru" ? 0 : 1] ?? s.name
}
