import { createHash } from "node:crypto"
import type { RequestHandler } from "express"
import { z } from "zod"
import { ownerTransaction } from "../lib/productLogic.js"
import { dayString, instantField } from "../validation/dateTime.js"

const base = z.object({
  operationId: z.string().uuid(),
  occurredAt: instantField,
  expectedUpdatedAt: instantField,
  completed: z.boolean(),
}).strict()
const dated = base.extend({ day: dayString })
const maxAge = 30 * 86400000

export function setCompletion(kind: "task" | "habit"): RequestHandler {
  return async (req, res) => {
    const owner = req.userId
    if (req.get("X-Collection-Owner") !== owner) return void res.sendStatus(403)
    const input = (kind === "habit" ? dated : base).safeParse(req.body)
    const key = z.string().uuid().safeParse(req.params.id)
    if (!input.success || !key.success) return void res.sendStatus(400)
    const id = key.data
    const body = input.data
    const day = "day" in body ? String(body.day) : ""
    const { operationId, occurredAt, expectedUpdatedAt, completed } = body
    const target = [kind, id, day].join(":")
    const digest = createHash("sha256").update(JSON.stringify([target, occurredAt, expectedUpdatedAt, completed])).digest("hex")
    const result = await ownerTransaction(owner, async tx => {
      const [prior] = await tx.$queryRaw<{ digest: string; version: Date }[]>`
        SELECT digest, version FROM "OfflineReceipt"
        WHERE "userId" = ${owner} AND "operationId" = ${operationId}::uuid`
      if (prior) return prior.digest === digest
        ? { status: 200, version: prior.version, replay: true }
        : { status: 409, error: "Operation reused" }
      const age = Date.now() - occurredAt.getTime()
      if (age > maxAge || age < -300000) return { status: 422, error: "Check operation time" }

      // Lock before reading, including against legacy PATCH requests.
      const [row] = kind === "habit"
        ? await tx.$queryRaw<{ updatedAt: Date; done: boolean }[]>`
            SELECT "updatedAt", ${day} = ANY("completedDates") AS done FROM "Habit"
            WHERE id = ${id} AND "userId" = ${owner} FOR UPDATE`
        : await tx.$queryRaw<{ updatedAt: Date; done: boolean }[]>`
            SELECT "updatedAt", completed AS done FROM "Task"
            WHERE id = ${id} AND "userId" = ${owner} FOR UPDATE`
      if (!row) return { status: 404, error: "Record unavailable" }
      let version = row.updatedAt
      if (row.done !== completed) {
        if (version.getTime() !== expectedUpdatedAt.getTime()) {
          // Different days commute. Never replay over a later decision for this day.
          if (kind === "task" || expectedUpdatedAt > version ||
              (await tx.$queryRaw<unknown[]>`SELECT 1 FROM "OfflineReceipt" WHERE "userId" = ${owner}
                AND target = ${target} AND version > ${expectedUpdatedAt} LIMIT 1`).length)
            return { status: 409, error: "Changed elsewhere" }
        }
        version = new Date(Math.max(Date.now(), version.getTime() + 1))
        if (kind === "habit") {
          await tx.$executeRaw`UPDATE "Habit" SET "updatedAt" = ${version},
            "completedDates" = CASE WHEN ${completed} THEN array_append("completedDates", ${day}::text)
              ELSE array_remove("completedDates", ${day}::text) END
            WHERE id = ${id} AND "userId" = ${owner}`
        } else {
          await tx.task.update({ where: { id }, data: { completed, completedAt: completed ? occurredAt : null, updatedAt: version } })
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
