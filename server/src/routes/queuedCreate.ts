import { createHash } from "node:crypto"
import type { RequestHandler } from "express"
import { z } from "zod"
import { ownerTransaction } from "../lib/productLogic.js"
import { instantField } from "../validation/dateTime.js"
import { noteFields } from "../validation/productLogic.js"
import { createReminderSchema } from "../validation/reminder.js"
import { createTaskSchema } from "../validation/task.js"

const envelope = z.object({ occurredAt: instantField, operationId: z.string().uuid(), item: z.unknown() }).strict()

export function queuedCreate(kind: "task" | "note" | "reminder"): RequestHandler {
  return async (req, res) => {
    const owner = req.userId
    if (req.get("X-Collection-Owner") !== owner) return void res.sendStatus(403)
    const parsed = envelope.safeParse(req.body)
    if (!parsed.success) return void res.sendStatus(400)
    const { occurredAt, operationId, item } = parsed.data
    const input = kind === "reminder" ? createReminderSchema.strict().safeParse(item)
      : kind === "task" ? createTaskSchema.strict().safeParse(item) : noteFields.strict().safeParse(item)
    if (!input.success || (kind !== "reminder" && input.data.completed) || input.data.id !== operationId) return void res.sendStatus(400)
    const data = input.data
    if (("completedAt" in data && data.completedAt) || ("archivedAt" in data && data.archivedAt)) return void res.sendStatus(400)
    const target = kind + ":create:" + data.id
    const digest = createHash("sha256").update(JSON.stringify([target, occurredAt, data])).digest("hex")
    const result = await ownerTransaction(owner, async tx => {
      const [receipt] = await tx.$queryRaw<{ digest: string; version: Date }[]>`
        SELECT digest, version FROM "OfflineReceipt"
        WHERE "userId" = ${owner} AND "operationId" = ${operationId}::uuid`
      if (receipt) return receipt.digest === digest
        ? { status: 200, version: receipt.version, replay: true }
        : { status: 409, error: "Operation reused" }
      const age = Date.now() - occurredAt.getTime()
      if (age > 30 * 86400000 || age < -300000) return { status: 422, error: "Check operation time" }
      const where = { userId: owner }
      const version = new Date()
      const stamp = { userId: owner, createdAt: occurredAt, updatedAt: version }
      let count: number
      if ("date" in data) {
        count = (await tx.reminder.createMany({ data: [{
          ...data, userId: owner, updatedAt: version, completedAt: data.completed ? version : null,
        }], skipDuplicates: true })).count
      } else if ("priority" in data) {
        const { _max } = await tx.task.aggregate({ where, _max: { order: true } })
        count = (await tx.task.createMany({ data: [{ ...data, ...stamp, order: (_max.order ?? -1) + 1 }], skipDuplicates: true })).count
      } else {
        const { _max } = await tx.note.aggregate({ where, _max: { order: true } })
        count = (await tx.note.createMany({ data: [{ ...data, ...stamp, order: (_max.order ?? -1) + 1 }], skipDuplicates: true })).count
      }
      if (!count) return { status: 409, error: "Record exists" }
      await tx.$executeRaw`INSERT INTO "OfflineReceipt" ("userId", "operationId", digest, target, version)
        VALUES (${owner}, ${operationId}::uuid, ${digest}, ${target}, ${version})`
      return { status: 201, version, replay: false }
    })
    const { status, ...response } = result
    res.status(status).json(response)
  }
}
