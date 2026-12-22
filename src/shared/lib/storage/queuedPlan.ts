import type { Completion, EditFields } from "./completionQueue"

export interface Schedule {
  date: string | null
  time: string | null
  endTime: string | null
  durationMinutes: number
  onHold: boolean
}
export type PlanValues = Pick<EditFields, "title" | "description"> & { completed: boolean; schedule: Schedule }
type RecordData = Omit<PlanValues, "schedule"> & Schedule & { id: string; updatedAt: string; createdAt: string }
export type PlanChange =
  | { action: "create"; plan: RecordData }
  | { action: "edit"; plan: RecordData; patch: Partial<RecordData> }
  | { action: "delete"; plan: RecordData }

function values(plan: RecordData): PlanValues {
  const { title, description, completed, date, time, endTime, durationMinutes, onHold } = plan
  return { title, description, completed, schedule: { date, time, endTime, durationMinutes, onHold } }
}

const fields = ["title", "description", "completed", "schedule"] as const
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function queuePlan(rows: Completion[], owner: string, change: PlanChange): Completion[] | null {
  const { plan } = change
  const { id } = plan
  const previous = rows.find(row => row.kind === "plan" && row.id === id)
  // Once sent the payload is immutable, even when the response was lost.
  if (previous && (!previous.draft || previous.issue || previous.deletion || change.action === "create")) return null
  const rest = rows.filter(row => row !== previous)
  const now = new Date().toISOString()
  const op: Completion = {
    kind: "plan", owner, id, operationId: crypto.randomUUID(), occurredAt: now,
    expectedUpdatedAt: previous?.expectedUpdatedAt ?? plan.updatedAt, completed: false, draft: true,
  }
  if (change.action === "delete") {
    if (previous?.creation) return rest
    return [...rest, { ...op, deletion: { title: plan.title } }]
  }
  const base = values(plan)
  const local = change.action === "edit" ? values({ ...plan, ...change.patch }) : base
  const prior = previous?.creation ?? previous?.edit?.local
  if (prior && "schedule" in prior) {
    for (const key of fields) {
      if (equal(base[key], local[key])) Object.assign(local, { [key]: prior[key] })
      else if (!equal(base[key], prior[key]) && !equal(local[key], prior[key])) return null
    }
  }
  if (change.action === "create" || previous?.creation) {
    return [...rest, { ...op, operationId: id, occurredAt: previous?.occurredAt ?? now, creation: { ...local, id } }]
  }
  const original = previous?.edit?.base ?? base
  if (fields.every(key => equal(original[key], local[key]))) return rest
  return [...rest, { ...op, edit: { base: original, local } }]
}

export function overlayPlans(items: RecordData[], rows: Completion[]) {
  const result = new Map(items.map(item => [item.id, item]))
  for (const op of rows) {
    if (op.kind !== "plan") continue
    if (op.deletion && !op.issue) result.delete(op.id)
    if (op.creation && "schedule" in op.creation) {
      const { schedule, ...other } = op.creation
      result.set(op.id, { ...other, ...schedule, createdAt: op.occurredAt, updatedAt: op.occurredAt })
    }
    const item = result.get(op.id)
    if (item && op.edit) {
      const { base, local } = op.edit
      const next = { ...item }
      for (const key of fields) {
        if (!equal(base[key], local[key])) Object.assign(next, key === "schedule" ? local.schedule : { [key]: local[key] })
      }
      result.set(op.id, next)
    }
  }
  return [...result.values()]
}
