import { createHash } from "node:crypto"
import type { RequestHandler } from "express"
import { z } from "zod"
import { ownerTransaction } from "../lib/productLogic.js"
import { dayString, instantField } from "../validation/dateTime.js"
import { noteFields } from "../validation/productLogic.js"
import { createTaskSchema } from "../validation/task.js"

const note = noteFields.pick({ title: true, description: true }).strict()
const task = createTaskSchema.pick({ title: true, description: true, category: true, priority: true })
  .extend({ dueDate: dayString.nullable() }).strict()
const command = z.object({ id: z.string().uuid(), operationId: z.string().uuid(), occurredAt: instantField })
const taskEdit = command.extend({ base: task, local: task }).strict()
const noteEdit = command.extend({ base: note, local: note }).strict()

export function queuedEdit(kind: "task" | "note"): RequestHandler {
  return async (req, res) => {
    const owner = req.userId
    if (req.get("X-Collection-Owner") !== owner) return void res.sendStatus(403)
    const input = (kind === "task" ? taskEdit : noteEdit).safeParse(req.body)
    if (!input.success) return void res.sendStatus(400)
    const { id, operationId, occurredAt, base, local } = input.data
    const target = kind + ":edit:" + id
    const digest = createHash("sha256").update(JSON.stringify([target, occurredAt, base, local])).digest("hex")
    const result = await ownerTransaction(owner, async tx => {
      const [receipt] = await tx.$queryRaw<{ digest: string; version: Date }[]>`
        SELECT digest, version FROM "OfflineReceipt"
        WHERE "userId" = ${owner} AND "operationId" = ${operationId}::uuid`
      if (receipt) return receipt.digest === digest
        ? { status: 200, version: receipt.version, replay: true }
        : { status: 409, error: "Operation reused" }
      const age = Date.now() - occurredAt.getTime()
      if (age > 30 * 86400000 || age < -300000) return { status: 422, error: "Check operation time" }

      type Fields = z.infer<typeof note> & Partial<z.infer<typeof task>>
      type Current = Fields & { updatedAt: Date }
      const [row] = kind === "task"
        ? await tx.$queryRaw<Current[]>`
            SELECT title, description, category, priority, to_char("dueDate", 'YYYY-MM-DD') AS "dueDate", "updatedAt"
            FROM "Task" WHERE id = ${id} AND "userId" = ${owner} FOR UPDATE`
        : await tx.$queryRaw<Current[]>`
            SELECT title, description, "updatedAt" FROM "Note" WHERE id = ${id} AND "userId" = ${owner} FOR UPDATE`
      if (!row) return { status: 404, error: "Record unavailable" }
      const { updatedAt, ...current } = row
      const changed = (Object.keys(local) as (keyof Fields)[]).filter(key =>
        (base as Fields)[key] !== (local as Fields)[key] && current[key] !== (local as Fields)[key])
      const conflicts = changed.filter(key => current[key] !== (base as Fields)[key])
      if (conflicts.length) return { status: 409, current, conflicts }

      let version = updatedAt
      if (changed.length) {
        const patch: Partial<Fields> = {}
        for (const key of changed) Object.assign(patch, { [key]: (local as Fields)[key] })
        version = new Date(Math.max(Date.now(), updatedAt.getTime() + 1))
        if (kind === "task") {
          const { dueDate, ...rest } = patch
          await tx.task.update({ where: { id }, data: {
            ...rest, dueDate: dueDate ? new Date(dueDate) : dueDate, updatedAt: version,
          } })
        } else {
          await tx.note.update({ where: { id }, data: { title: patch.title, description: patch.description, updatedAt: version } })
        }
      }
      await tx.$executeRaw`INSERT INTO "OfflineReceipt" ("userId", "operationId", digest, target, version)
        VALUES (${owner}, ${operationId}::uuid, ${digest}, ${target}, ${version})`
      return { status: 200, version, replay: false }
    })
    const { status, ...response } = result
    res.status(status).json(response)
  }
}
