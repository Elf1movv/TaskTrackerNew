import { createHash } from "node:crypto"
import type { RequestHandler } from "express"
import { z } from "zod"
import { ownerTransaction } from "../lib/productLogic.js"
import { instantField } from "../validation/dateTime.js"

const command = z.object({
  id: z.string().uuid(),
  operationId: z.string().uuid(),
  occurredAt: instantField,
  expectedUpdatedAt: instantField,
}).strict()

type Current = { title: string; description: string | null; updatedAt: Date }

export function queuedDelete(kind: "task" | "note" | "plan"): RequestHandler {
  return async (req, res) => {
    const owner = req.userId
    if (req.get("X-Collection-Owner") !== owner) return void res.sendStatus(403)
    const input = command.safeParse(req.body)
    if (!input.success) return void res.sendStatus(400)
    const { id, operationId, occurredAt, expectedUpdatedAt } = input.data
    const target = kind + ":delete:" + id
    const digest = createHash("sha256").update(JSON.stringify([target, occurredAt, expectedUpdatedAt])).digest("hex")
    const result = await ownerTransaction(owner, async tx => {
      const [receipt] = await tx.$queryRaw<{ digest: string; version: Date }[]>`
        SELECT digest, version FROM "OfflineReceipt"
        WHERE "userId" = ${owner} AND "operationId" = ${operationId}::uuid`
      if (receipt) return receipt.digest === digest
        ? { status: 200, version: receipt.version, replay: true }
        : { status: 409, error: "Operation reused" }
      const age = Date.now() - occurredAt.getTime()
      if (age > 30 * 86400000 || age < -300000) return { status: 422, error: "Check operation time" }

      const [current] = kind === "plan"
        ? await tx.$queryRaw<Current[]>`
            SELECT title, description, "updatedAt", completed,
              json_build_object('date', to_char(date, 'YYYY-MM-DD'), 'time', time, 'endTime', "endTime",
                'durationMinutes', "durationMinutes", 'onHold', "onHold") AS schedule FROM "CalendarPlan"
            WHERE id = ${id} AND "userId" = ${owner} FOR UPDATE`
        : kind === "task"
        ? await tx.$queryRaw<Current[]>`
            SELECT title, description, "updatedAt" FROM "Task"
            WHERE id = ${id} AND "userId" = ${owner} FOR UPDATE`
        : await tx.$queryRaw<Current[]>`
            SELECT title, description, "updatedAt" FROM "Note"
            WHERE id = ${id} AND "userId" = ${owner} FOR UPDATE`
      if (current) {
        if (current.updatedAt.getTime() !== expectedUpdatedAt.getTime()) return { status: 409, current }
        const where = { id, userId: owner }
        if (kind === "task") await tx.task.delete({ where })
        else if (kind === "plan") await tx.calendarPlan.delete({ where })
        else await tx.note.delete({ where })
      }
      // Record absence too, so a replay cannot delete a later record with the same ID.
      const version = new Date()
      await tx.$executeRaw`INSERT INTO "OfflineReceipt" ("userId", "operationId", digest, target, version)
        VALUES (${owner}, ${operationId}::uuid, ${digest}, ${target}, ${version})`
      return { status: 200, version, replay: false }
    })
    const { status, ...response } = result
    res.status(status).json(response)
  }
}
