import { Router } from "express"
import { z } from "zod"
import type { Prisma } from "@prisma/client"
import { db } from "../db.js"
import { requireAuth } from "../middleware/requireAuth.js"
import { fail, ownerTransaction } from "../lib/productLogic.js"

const item = z.strictObject({
  kind: z.enum(["task", "goal", "subgoal", "milestone"]),
  id: z.string().min(1).max(256),
  version: z.uuid().nullable(),
})
type Ref = z.infer<typeof item>
const key = ({ kind, id }: { kind: string; id: string }) => JSON.stringify([kind, id])
const change = z.strictObject({
  items: z
    .array(item)
    .min(1)
    .max(100)
    .refine(rows => new Set(rows.map(key)).size === rows.length),
  zone: z.number().int().min(0).max(4).nullable(),
})

// Nested items are JSON in Goal. Never resolve a repeated child ID to an arbitrary parent.
async function sources(tx: Prisma.TransactionClient, userId: string) {
  const goals = await tx.goal.findMany({
    where: { userId },
    select: { id: true, subgoals: true, milestones: true },
  })
  const byKey = new Map<string, string | null>()
  function add(kind: Ref["kind"], id: string, owner: string) {
    const k = key({ kind, id })
    byKey.set(k, byKey.has(k) ? null : owner)
  }
  for (const g of goals) {
    add("goal", g.id, g.id)
    for (const m of g.milestones as { id: string }[]) add("milestone", m.id, g.id)
    for (const sub of g.subgoals as { id: string; milestones: { id: string }[] }[]) {
      add("subgoal", sub.id, g.id)
      for (const m of sub.milestones) add("milestone", m.id, g.id)
    }
  }
  return byKey
}
async function read(tx: Prisma.TransactionClient, userId: string, parents: Map<string, string | null>) {
  const rows = await tx.matrixEntry.findMany({ where: { userId } })
  return rows
    .filter(r => r.kind === "task" || parents.get(key(r)) === r.goalId)
    .map(({ kind, id, zone, version }) => ({ kind, id, zone, version }))
}
export const matrixRouter = Router()
matrixRouter.use(requireAuth)
matrixRouter.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store")
  const owner = req.get("X-Matrix-Owner")
  if (owner !== undefined && owner !== req.userId) return res.status(403).json({ error: "owner" })
  next()
})
matrixRouter.get("/", async (req, res) => {
  const userId = req.userId
  res.json({ entries: await read(db, userId, await sources(db, userId)) })
})
matrixRouter.put("/", async (req, res) => {
  const parsed = change.safeParse(req.body)
  if (!parsed.success) fail(400, "Invalid matrix selection")
  const { items, zone } = parsed.data
  const userId = req.userId
  const entries = await ownerTransaction(userId, async tx => {
    const parents = await sources(tx, userId)
    const tasks = await tx.task.findMany({
      where: { userId, id: { in: items.filter(i => i.kind === "task").map(i => i.id) } },
      select: { id: true },
    })
    const taskIds = new Set(tasks.map(t => t.id))
    const current = new Map((await tx.matrixEntry.findMany({ where: { userId } })).map(r => [key(r), r]))
    const additions = []
    const versions: string[] = []
    for (const ref of items) {
      const { kind, id, version } = ref
      const taskId = kind === "task" && taskIds.has(id) ? id : null
      const goalId = kind === "task" ? null : parents.get(key(ref))
      if (!taskId && !goalId) fail(409, "conflict")
      const row = current.get(key(ref))
      if (row && row.goalId !== goalId) fail(409, "conflict")
      if ((row?.version ?? null) !== version) fail(409, "conflict")
      if (row) {
        if (row.zone !== zone) versions.push(row.version)
      } else if (zone !== null) additions.push({ kind, id, userId, taskId, goalId, zone })
    }
    if (additions.length) await tx.matrixEntry.createMany({ data: additions })
    if (versions.length) {
      // Each item gets its own fresh version, even when moved as a group.
      if (zone === null) await tx.matrixEntry.deleteMany({ where: { userId, version: { in: versions } } })
      else
        for (const version of versions)
          await tx.matrixEntry.updateMany({
            where: { userId, version },
            data: { zone, version: crypto.randomUUID() },
          })
    }
    return read(tx, userId, parents)
  })
  res.json({ entries })
})
