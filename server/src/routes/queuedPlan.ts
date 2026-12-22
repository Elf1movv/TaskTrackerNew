import { createHash } from "node:crypto"
import type { RequestHandler } from "express"
import { z } from "zod"
import { ownerTransaction } from "../lib/productLogic.js"
import { instantField } from "../validation/dateTime.js"
import { planFields, validPlan } from "../validation/productLogic.js"

export function durationOf(plan: { time: string | null; endTime: string | null; durationMinutes: number }) {
  if (!plan.time || !plan.endTime) return plan.durationMinutes
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  return minutes(plan.endTime) - minutes(plan.time)
}

const schedule = planFields.pick({ date: true, time: true, endTime: true, durationMinutes: true, onHold: true })
  .strict().refine(validPlan).transform(value => ({ ...value, durationMinutes: durationOf(value) }))
const values = planFields.pick({ title: true, description: true, completed: true }).extend({ schedule }).strict()
const envelope = z.object({ operationId: z.string().uuid(), occurredAt: instantField })
const create = envelope.extend({ item: values.extend({ id: z.string().uuid() }).strict() }).strict()
const edit = envelope.extend({ id: z.string().uuid(), base: values, local: values }).strict()
const fields = ["title", "description", "completed", "schedule"] as const

export const queuedPlan: RequestHandler = async (req, res) => {
  const owner = req.userId
  if (req.get("X-Collection-Owner") !== owner) return void res.sendStatus(403)
  const input = (req.method === "POST" ? create : edit).safeParse(req.body)
  if (!input.success) return void res.sendStatus(400)
  const data = input.data
  const { operationId, occurredAt } = data
  if ("item" in data && data.item.id !== operationId) return void res.sendStatus(400)
  const target = "item" in data ? "plan:create:" + data.item.id : "plan:edit:" + data.id
  const digest = createHash("sha256").update(JSON.stringify([target, data])).digest("hex")
  const result = await ownerTransaction(owner, async tx => {
    const [receipt] = await tx.$queryRaw<{ digest: string; version: Date }[]>`
      SELECT digest, version FROM "OfflineReceipt"
      WHERE "userId" = ${owner} AND "operationId" = ${operationId}::uuid`
    if (receipt) return receipt.digest === digest
      ? { status: 200, version: receipt.version, replay: true }
      : { status: 409, error: "Operation reused" }
    const age = Date.now() - occurredAt.getTime()
    if (age > 30 * 86400000 || age < -300000) return { status: 422, error: "Check operation time" }

    let version = new Date()
    if ("item" in data) {
      const { schedule, ...item } = data.item
      const { count } = await tx.calendarPlan.createMany({ skipDuplicates: true, data: [
        { ...item, ...schedule, userId: owner, createdAt: occurredAt, updatedAt: version },
      ] })
      if (!count) return { status: 409, error: "Plan exists" }
    } else {
      const { id, base, local } = data
      const plan = await tx.calendarPlan.findFirst({ where: { userId: owner, id } })
      if (!plan) return { status: 404, error: "Plan not found" }
      const { title, description, completed, date, time, endTime, durationMinutes, onHold } = plan
      // The interval is indivisible: combining two devices' endpoints can create an invalid day.
      const current = { title, description, completed, schedule: { date, time, endTime, durationMinutes, onHold } }
      const changed = fields.filter(key => JSON.stringify(local[key]) !== JSON.stringify(base[key]) &&
        JSON.stringify(local[key]) !== JSON.stringify(current[key]))
      const conflicts = changed.filter(key => JSON.stringify(base[key]) !== JSON.stringify(current[key]))
      if (conflicts.length) return { status: 409, current: {
        ...current, schedule: { ...current.schedule, date: date?.toISOString().slice(0, 10) ?? null },
      }, conflicts }
      version = plan.updatedAt
      if (changed.length) {
        version = new Date(Math.max(Date.now(), version.getTime() + 1))
        await tx.calendarPlan.update({ where: { id, userId: owner }, data: {
          ...(changed.includes("title") && { title: local.title }),
          ...(changed.includes("description") && { description: local.description }),
          ...(changed.includes("completed") && { completed: local.completed }),
          ...(changed.includes("schedule") && local.schedule),
          updatedAt: version,
        } })
      }
    }
    await tx.$executeRaw`INSERT INTO "OfflineReceipt" ("userId", "operationId", digest, target, version)
      VALUES (${owner}, ${operationId}::uuid, ${digest}, ${target}, ${version})`
    return { status: "item" in data ? 201 : 200, version, replay: false }
  })
  const { status, ...response } = result
  res.status(status).json(response)
}
