import { createHash } from "node:crypto"
import type { RequestHandler } from "express"
import { z } from "zod"
import { ownerTransaction } from "../lib/productLogic.js"
import { instantField } from "../validation/dateTime.js"

const ids = z.array(z.string().uuid()).min(2).max(3000)
const command = z.object({
  operationId: z.string().uuid(), occurredAt: instantField,
  base: ids, local: ids, category: z.string().nullable(), archived: z.boolean(),
}).strict()
type Slot = { id: string; order: number; title: string; category?: string }
const same = (left: string[], right: string[]) => left.every((id, i) => right[i] === id)

export function queuedOrder(kind: "task" | "note"): RequestHandler {
  return async (req, res) => {
    const owner = req.userId
    if (req.get("X-Collection-Owner") !== owner) return void res.sendStatus(403)
    const input = command.safeParse(req.body)
    if (!input.success) return void res.sendStatus(400)
    const { operationId, occurredAt, base, local, category, archived } = input.data
    const scope = new Set(base)
    if (scope.size !== base.length || local.length !== base.length || new Set(local).size !== base.length ||
        local.some(id => !scope.has(id)) || (kind === "task" ? archived : category !== null))
      return void res.sendStatus(400)
    const target = kind + ":order"
    const digest = createHash("sha256").update(JSON.stringify([target, input.data])).digest("hex")
    const result = await ownerTransaction(owner, async tx => {
      const [receipt] = await tx.$queryRaw<{ digest: string; version: Date }[]>`
        SELECT digest, version FROM "OfflineReceipt"
        WHERE "userId" = ${owner} AND "operationId" = ${operationId}::uuid`
      if (receipt) return receipt.digest === digest
        ? { status: 200, version: receipt.version, replay: true }
        : { status: 409, error: "Operation reused" }
      const age = Date.now() - occurredAt.getTime()
      if (age > 30 * 86400000 || age < -300000) return { status: 422, error: "Check operation time" }

      // Lock in ID order, including against legacy PATCH /reorder. Only permute
      // occupied slots. New records and other categories retain their positions.
      const rows = kind === "task"
        ? await tx.$queryRaw<Slot[]>`
          SELECT id, "order", title, category FROM "Task"
          WHERE "userId" = ${owner} AND NOT completed AND "dueDate" IS NULL ORDER BY id FOR UPDATE`
        : await tx.$queryRaw<Slot[]>`
          SELECT id, "order", title FROM "Note"
          WHERE "userId" = ${owner} AND ("archivedAt" IS NOT NULL) = ${archived} ORDER BY id FOR UPDATE`
      rows.sort((a, b) => a.order - b.order)
      const slots = rows.filter(row => scope.has(row.id) && (category === null || category === row.category))
      const current = slots.map(row => row.id)
      const live = new Set(current)
      const wanted = local.filter(id => live.has(id))
      if (!same(current, wanted)) {
        if (!same(current, base.filter(id => live.has(id))))
          return { status: 409, current: slots.map(({ id, title }) => ({ id, title })) }
        // Old clients could assign duplicate ranks. Normalize tied lists without
        // changing their relative order. Never bump the version of a text edit.
        const tied = rows.some((row, i) => i > 0 && rows[i - 1].order === row.order)
        let index = 0
        const changes = rows.flatMap((row, i) => {
          const id = live.has(row.id) ? wanted[index++] : row.id
          const rank = tied ? i : row.order
          return id === row.id && rank === row.order ? [] : [{ id, rank }]
        })
        const payload = JSON.stringify(changes)
        if (kind === "task") {
          await tx.$executeRaw`UPDATE "Task" AS t SET "order" = s.rank
            FROM jsonb_to_recordset(${payload}::jsonb) AS s(id text, rank int)
            WHERE t.id = s.id AND t."userId" = ${owner}`
        } else {
          await tx.$executeRaw`UPDATE "Note" AS n SET "order" = s.rank
            FROM jsonb_to_recordset(${payload}::jsonb) AS s(id text, rank int)
            WHERE n.id = s.id AND n."userId" = ${owner}`
        }
      }
      const version = new Date()
      await tx.$executeRaw`INSERT INTO "OfflineReceipt" ("userId", "operationId", digest, target, version)
        VALUES (${owner}, ${operationId}::uuid, ${digest}, ${target}, ${version})`
      return { status: 200, version, replay: false }
    })
    const { status, ...response } = result
    res.status(status).json(response)
  }
}
