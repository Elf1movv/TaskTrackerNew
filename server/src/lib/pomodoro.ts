import { randomUUID } from "node:crypto"
import { z } from "zod"
import { fail } from "./productLogic.js"

const section = z.enum(["today", "tasks", "goals", "habits"])
const link = { section, itemId: z.string().max(160) }
const minutes = z.number().int().min(1).max(180)
const scenario = z.object({
  name: z.string().trim().min(1).max(48),
  work: minutes,
  break: minutes,
  cycles: z.number().int().min(1).max(12),
  autoBreak: z.boolean(),
  autoWork: z.boolean(),
  quotes: z.boolean(),
})
export type Scenario = z.infer<typeof scenario> & { id: string }
export const presets: Scenario[] = [
  ["classic", 25, 5, 4],
  ["deep", 50, 10, 3],
  ["quick", 15, 3, 2],
  ["long", 90, 20, 2],
].map(([id, work, pause, cycles]) => ({
  id: String(id),
  name: String(id),
  work: Number(work),
  break: Number(pause),
  cycles: Number(cycles),
  autoBreak: true,
  autoWork: false,
  quotes: true,
}))

const id = z.string().min(1).max(120)
const legacyTimer = z.object({
  ...link,
  id: id.optional(),
  rest: z.boolean(),
  remaining: z.number().int().positive().max(1500000),
  end: z.number().int().positive().max(8640000000000000).nullable(),
})
const legacyRow = z.object({
  ...link,
  id,
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  elapsed: z.number().int().positive().max(1500000),
})
export const command = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("start"),
    ...link,
    subgoalId: id.optional(),
    stepId: id.optional(),
    scenario: id,
  }),
  z.object({ type: z.literal("sound"), enabled: z.boolean() }),
  z.object({ type: z.literal("save"), scenario, id: id.optional() }),
  z.object({ type: z.literal("delete"), id }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("stop") }),
  z.object({ type: z.literal("next") }),
  z.object({
    type: z.literal("import"),
    rows: z.array(legacyRow).max(100),
    timer: legacyTimer.nullish(),
    sound: z.boolean().optional(),
  }),
])
export const requestSchema = z.object({ version: z.number().int().nonnegative(), command })
type Command = z.infer<typeof command>
type Link = { section: z.infer<typeof section>; itemId: string; subgoalId?: string; stepId?: string }
export type Session = Link & { id: string; day: string; elapsed: number; planned: number }
type Timer = Link & {
  id: string
  zone: string
  rest: boolean
  cycle: number
  scenario: Scenario
  end: number | null
  remaining: number
  planned: number
  waiting: boolean
}
export type State = {
  recent?: Link[]
  custom: Scenario[]
  selected: string
  sound: boolean
  timer: Timer | null
}
export const initial = (): State => ({ custom: [], selected: "classic", sound: true, timer: null })

export function zoneOrUtc(input?: string) {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: input || "UTC" }).resolvedOptions().timeZone
  } catch {
    return "UTC"
  }
}

function target({ section, itemId, subgoalId, stepId }: Link): Link {
  return { section, itemId, ...(subgoalId ? { subgoalId } : {}), ...(stepId ? { stepId } : {}) }
}
function interval(
  scenario: Scenario,
  link: Link,
  cycle: number,
  rest: boolean,
  at: number,
  zone: string,
): Timer {
  const planned = (rest ? scenario.break : scenario.work) * 60000
  return {
    ...target(link),
    scenario,
    cycle,
    rest,
    planned,
    zone,
    id: randomUUID(),
    remaining: planned,
    end: at + planned,
    waiting: false,
  }
}
function record(t: Timer, at: number, rows: Session[]) {
  if (t.rest || t.waiting) return
  const remaining = t.end === null ? t.remaining : Math.max(0, t.end - at)
  const elapsed = t.planned - remaining
  if (elapsed < 1) return
  rows.push({
    id: t.id,
    ...target(t),
    planned: t.planned,
    elapsed,
    day: new Intl.DateTimeFormat("sv-SE", { timeZone: t.zone }).format(at),
  })
}
const last = (t: Timer) => !t.rest && t.cycle >= t.scenario.cycles
function next(t: Timer, at: number) {
  return interval(t.scenario, t, t.cycle + (t.rest ? 1 : 0), !t.rest, at, t.zone)
}

// Advance at the stored deadlines, not at the time a sleeping browser reconnects.
// Each pass either stops or advances one of at most 23 intervals.
export function settle(state: State, now: number, rows: Session[]) {
  while (state.timer?.end != null && state.timer.end <= now) {
    const t: Timer = state.timer
    const at = t.end!
    record(t, at, rows)
    if (last(t) || !(t.rest ? t.scenario.autoWork : t.scenario.autoBreak)) {
      state.timer = { ...t, end: null, remaining: 0, waiting: true }
      break
    }
    state.timer = next(t, at)
  }
}
export function apply(
  state: State,
  action: Command,
  now: number,
  zone: string,
  rows: Session[],
  fresh: boolean,
) {
  const t = state.timer
  switch (action.type) {
    case "import": {
      for (const row of action.rows) rows.push({ ...row, planned: 1500000 })
      if (!fresh) break
      state.sound = action.sound ?? true
      const old = action.timer
      if (old) {
        const scenario = { ...presets[0], autoBreak: false }
        const timer = interval(scenario, old, 1, old.rest, now, zone)
        timer.id = old.id ?? "legacy-" + (old.end ?? now)
        timer.remaining = Math.min(old.remaining, timer.planned)
        timer.end = old.end === null ? null : Math.min(old.end, now + timer.remaining)
        state.timer = timer
        settle(state, now, rows)
      }
      break
    }
    case "sound":
      state.sound = action.enabled
      break
    case "save": {
      const idx = state.custom.findIndex(s => s.id === action.id)
      if (action.id && idx < 0) fail(400, "Unknown scenario")
      if (idx < 0 && state.custom.length >= 30) fail(400, "Scenario limit")
      const saved = { ...action.scenario, id: action.id ?? randomUUID() }
      if (idx < 0) state.custom.push(saved)
      else state.custom[idx] = saved
      state.selected = saved.id
      break
    }
    case "delete":
      state.custom = state.custom.filter(s => s.id !== action.id)
      if (state.selected === action.id) state.selected = "classic"
      break
    case "start": {
      if (t) fail(409, "Already running")
      const selected = [...presets, ...state.custom].find(s => s.id === action.scenario)
      if (!selected) fail(400, "Unknown scenario")
      if (action.itemId) {
        const picked = target(action)
        state.recent = [
          picked,
          ...(state.recent ?? []).filter(
            r =>
              r.section !== picked.section ||
              r.itemId !== picked.itemId ||
              r.subgoalId !== picked.subgoalId ||
              r.stepId !== picked.stepId,
          ),
        ].slice(0, 3)
      }
      state.selected = selected.id
      state.timer = interval(selected, action, 1, false, now, zone)
      break
    }
    case "pause":
      if (!t?.end) fail(409, "Not running")
      t.remaining = t.end - now
      t.end = null
      break
    case "resume":
      if (!t || t.end !== null || t.waiting) fail(409, "Not paused")
      t.end = now + t.remaining
      break
    case "next":
      if (!t || last(t) || (!t.waiting && !t.rest)) fail(409, "No next interval")
      state.timer = next(t, now)
      break
    case "stop":
      if (t) record(t, now, rows)
      state.timer = null
      break
  }
}
