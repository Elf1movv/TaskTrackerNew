import {linkGoalTasks} from "./linkGoalTasks.js"
import { z } from "zod"
import { randomUUID } from "node:crypto"
import { Router } from "express"
import type { Prisma } from "@prisma/client"
import { ownerTransaction } from "../lib/productLogic.js"
import { db } from "../db.js"
import { computeGoalProgress } from "../lib/goalProgress.js"
import { requireAuth } from "../middleware/requireAuth.js"
import { goalItemChange, createGoalSchema, reorderSchema, updateGoalSchema } from "../validation/goal.js"

export const goalsRouter = Router()

goalsRouter.use(requireAuth)
goalsRouter.post("/link",linkGoalTasks)

interface ClientMilestone {
  id: string
  title: string
  completed: boolean
}

interface ClientSubgoal {
  id: string
  title: string
  milestones: ClientMilestone[]
}

interface ClientGoal {
  id: string
  title: string
  description: string
  progress: number
  targetDate: string | null
  color: string
  category: string | null
  milestones: ClientMilestone[]
  subgoals: ClientSubgoal[]
  updatedAt: Date
}

function toClientGoal(goal: {
  id: string
  title: string
  description: string
  progress: number
  targetDate: string | null
  color: string
  category: string | null
  milestones: unknown
  subgoals: unknown
  updatedAt: Date
}): ClientGoal {
  return {
    id: goal.id,
    title: goal.title,
    description: goal.description,
    progress: goal.progress,
    targetDate: goal.targetDate,
    color: goal.color,
    category: goal.category,
    milestones: goal.milestones as ClientMilestone[],
    subgoals: (goal.subgoals ?? []) as ClientSubgoal[],
    updatedAt: goal.updatedAt,
  }
}

goalsRouter.get("/", async (req, res) => {
  const goals = await db.goal.findMany({ where: { userId: req.userId }, orderBy: { order: "asc" } })
  if (req.query.view === "picker") {
    const label = ({ id, title, completed, order }: ClientMilestone & { order?: number }) => ({
      id,
      title,
      completed,
      order,
    })
    return res.json(
      goals.map(toClientGoal).map(({ id, title, color, progress, milestones, subgoals }) => ({
        id,
        title,
        color,
        progress,
        milestones: milestones.map(label),
        subgoals: subgoals.map((sub: ClientSubgoal & { order?: number }) => ({
          id: sub.id,
          title: sub.title,
          order: sub.order,
          milestones: sub.milestones.map(label),
        })),
      })),
    )
  }
  res.json(goals.map(toClientGoal))
})

goalsRouter.post("/", async (req, res) => {
  const parsed = createGoalSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid goal", details: parsed.error.flatten() })
    return
  }

  // A new goal goes first (owner decision 2026-11-12): the client puts it at
  // the top, so it needs an order smaller than everything currently stored —
  // that also makes it show on Today's first-5 goal card right away.
  const { _min } = await db.goal.aggregate({ where: { userId: req.userId }, _min: { order: true } })
  const subgoals = parsed.data.subgoals ?? []
  const created = await db.goal.create({
    data: {
      ...parsed.data,
      userId: req.userId,
      milestones: parsed.data.milestones as unknown as Prisma.InputJsonValue,
      subgoals: subgoals as unknown as Prisma.InputJsonValue,
      progress: computeGoalProgress(parsed.data.milestones, subgoals),
      order: (_min.order ?? 1) - 1,
    },
  })
  res.status(201).json(toClientGoal(created))
})

goalsRouter.patch("/reorder", async (req, res) => {
  const parsed = reorderSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid reorder payload", details: parsed.error.flatten() })
    return
  }

  // Sorted by id — see the matching comment in routes/tasks.ts's reorder
  // handler for why (deterministic lock order avoids deadlocking
  // overlapping reorder transactions).
  await db.$transaction(
    [...parsed.data]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(({ id, order }) => db.goal.updateMany({ where: { id, userId: req.userId }, data: { order } })),
  )
  // Prisma's @updatedAt bumps updatedAt on every reordered row even though
  // only `order` changed — the client must learn the new values, or its
  // next per-item PATCH on any of these goals will carry a stale
  // expectedUpdatedAt and get a false 409 "changed elsewhere".
  const updated = await db.goal.findMany({
    where: { id: { in: parsed.data.map(d => d.id) }, userId: req.userId },
    select: { id: true, updatedAt: true },
  })
  res.json(updated)
})

// A task page holds only a slice of each tree. Merge one item on the server
// before running the normal versioned update and matrix cleanup.
goalsRouter.patch<{ id: string }>(["/:id", "/:id/item"], async (req, res) => {
  const partial = req.path.split("/").filter(Boolean).length === 2
  if (partial) {
    const result = goalItemChange.safeParse(req.body)
    if (!result.success) {
      res.status(400).json({ error: "Invalid item" })
      return
    }
    const { expectedUpdatedAt, id, item, create } = result.data
    const goal = await db.goal.findFirst({
      where: { userId: req.userId, id: req.params.id, updatedAt: new Date(expectedUpdatedAt) },
    })
    if (!goal) {
      res.status(409).json({ error: "Goal changed" })
      return
    }
    const { milestones, subgoals = [] } = createGoalSchema.parse(toClientGoal(goal))
    const rows = [...milestones, ...subgoals].map((row, i) => ({ ...row, order: row.order ?? i }))
    const existing = rows.filter(r => r.id === id)
    if (existing.length !== (create ? 0 : 1) || (!item && create) || (item && item.id !== id)) {
      res.status(409).json({ error: "Unexpected item" })
      return
    }
    const next = rows.filter(r => r.id !== id)
    if (item)
      next.push({ ...item, order: existing[0]?.order ?? rows.reduce((n, r) => Math.max(n, r.order + 1), 0) })
    const ids = next.flatMap(r => [r.id, ...("milestones" in r ? r.milestones.map(m => m.id) : [])])
    if (new Set(ids).size !== ids.length) {
      res.status(400).json({ error: "Duplicate item" })
      return
    }
    req.body = {
      expectedUpdatedAt,
      patch: {
        milestones: next.filter(r => !("milestones" in r)),
        subgoals: next.filter(r => "milestones" in r),
      },
    }
  }
  const parsed = updateGoalSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid goal patch", details: parsed.error.flatten() })
    return
  }
  const { patch, expectedUpdatedAt } = parsed.data

  // Progress is derived, never trusted from the client: whenever steps or
  // subgoals change, recompute it from the new value plus the stored other
  // half. The version check below still guards against a concurrent write.
  let progress = patch.progress
  if (patch.milestones !== undefined || patch.subgoals !== undefined || patch.progress !== undefined) {
    const stored = await db.goal.findFirst({
      where: { id: req.params.id, userId: req.userId },
      select: { milestones: true, subgoals: true },
    })
    if (stored) {
      progress = computeGoalProgress(
        patch.milestones ?? (stored.milestones as unknown as ClientMilestone[]),
        patch.subgoals ?? (stored.subgoals as unknown as ClientSubgoal[]),
      )
    }
  }

  const result = await ownerTransaction(req.userId, async tx => {
    const saved = await tx.goal.updateMany({
      where: { id: req.params.id, userId: req.userId, updatedAt: new Date(expectedUpdatedAt) },
      data: {
        ...patch,
        progress,
        milestones:
          patch.milestones !== undefined ? (patch.milestones as unknown as Prisma.InputJsonValue) : undefined,
        subgoals:
          patch.subgoals !== undefined ? (patch.subgoals as unknown as Prisma.InputJsonValue) : undefined,
      },
    })

    if (saved.count && (patch.milestones || patch.subgoals)) {
      const goal = await tx.goal.findUniqueOrThrow({
        where: { id: req.params.id },
        select: { milestones: true, subgoals: true },
      })
      const subs = goal.subgoals as unknown as ClientSubgoal[]
      const steps = [
        ...(goal.milestones as unknown as ClientMilestone[]),
        ...subs.flatMap(sub => sub.milestones),
      ]
      await tx.matrixEntry.deleteMany({
        where: {
          goalId: req.params.id,
          userId: req.userId,
          OR: [
            { kind: "subgoal", id: { notIn: subs.map(sub => sub.id) } },
            { kind: "milestone", id: { notIn: steps.map(step => step.id) } },
          ],
        },
      })
    }
    return saved
  })
  if (partial) {
    res.status(result.count ? 204 : 409).end()
    return
  }
  if (result.count === 0) {
    const current = await db.goal.findFirst({ where: { id: req.params.id, userId: req.userId } })
    if (!current) {
      res.status(404).json({ error: "Goal not found" })
      return
    }
    res.status(409).json({ error: "Goal was changed elsewhere", current: toClientGoal(current) })
    return
  }

  const updated = await db.goal.findUniqueOrThrow({ where: { id: req.params.id } })
  res.json(toClientGoal(updated))
})

const detachSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  keep: z.array(z.string()),
})
goalsRouter.post("/:id/detach", async (req, res) => {
  const parsed = detachSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid selection" })
    return
  }
  const { keep, expectedUpdatedAt } = parsed.data
  const userId = req.userId
  const ok = await ownerTransaction(userId, async tx => {
    const where = { id: req.params.id, userId, updatedAt: new Date(expectedUpdatedAt) }
    const goal = await tx.goal.findFirst({ where })
    if (!goal) return false
    const tree = createGoalSchema.parse(toClientGoal(goal))
    const rows = [
      ...tree.milestones,
      ...(tree.subgoals ?? []).flatMap(parent => [
        { ...parent, completed: parent.milestones.length > 0 && parent.milestones.every(m => m.completed) },
        ...parent.milestones,
      ]),
    ]
    const selected = rows.filter(row => keep.includes(row.id))
    if (selected.length !== keep.length || new Set(selected.map(r => r.id)).size !== keep.length) return false
    if (!(await tx.goal.deleteMany({ where })).count) return false
    if (selected.length) {
      const { _max } = await tx.task.aggregate({ where: { userId }, _max: { order: true } })
      await tx.task.createMany({
        data: selected.map((row, index) => ({
          id: randomUUID(),
          userId,
          title: row.title,
          category: goal.category ?? "",
          priority: row.priority ?? "medium",
          dueDate: row.dueDate ? new Date(row.dueDate) : null,
          description: row.description ?? null,
          completed: row.completed,
          completedAt: row.completed && row.completedAt ? new Date(row.completedAt) : null,
          order: (_max.order ?? -1) + 1 + index,
        })),
      })
    }
    return true
  })
  if (!ok) {
    res.status(409).json({ error: "Goal changed or selection invalid" })
    return
  }
  res.status(204).end()
})

goalsRouter.delete("/:id", async (req, res) => {
  const result = await db.goal.deleteMany({ where: { id: req.params.id, userId: req.userId } })
  if (result.count === 0) {
    res.status(404).json({ error: "Goal not found" })
    return
  }
  res.status(204).end()
})
