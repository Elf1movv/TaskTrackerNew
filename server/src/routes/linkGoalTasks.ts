import type { RequestHandler } from "express"
import { randomUUID } from "node:crypto"
import { z } from "zod"
import type { Prisma } from "@prisma/client"
import { ownerTransaction, fail } from "../lib/productLogic.js"
import { computeGoalProgress } from "../lib/goalProgress.js"
import { createGoalSchema } from "../validation/goal.js"
import type { State } from "../lib/pomodoro.js"

const source = z.object({ id: z.string().uuid(), updatedAt: z.string().datetime() }).strict()
const command = z
  .object({
    tasks: z.array(source).min(1).max(100),
    destination: z.union([
      source,
      createGoalSchema
        .pick({ title: true, description: true, targetDate: true, color: true, category: true })
        .strict(),
    ]),
  })
  .strict()

export const linkGoalTasks: RequestHandler = async (req, res) => {
  const parsed = command.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid selection" })
    return
  }
  const { tasks, destination } = parsed.data
  const userId = req.userId
  const ids = tasks.map(t => t.id)
  if (new Set(ids).size !== ids.length) {
    res.status(400).json({ error: "Repeated task" })
    return
  }
  const id = await ownerTransaction(userId, async tx => {
    const originals = await tx.task.findMany({ where: { userId, id: { in: ids }, completed: false } })
    const selected = tasks.map(t => {
      const task = originals.find(r => r.id === t.id)
      if (!task || task.updatedAt.getTime() !== Date.parse(t.updatedAt)) fail(409, "Task changed")
      return task
    })
    const current =
      "id" in destination
        ? await tx.goal.findFirst({
            where: { id: destination.id, userId, updatedAt: new Date(destination.updatedAt) },
          })
        : null
    if ("id" in destination && !current) fail(409, "Goal changed")
    const tree = current ? createGoalSchema.parse(current) : null
    const steps = tree?.milestones ?? [],
      groups = tree?.subgoals ?? []
    const roots = [...steps, ...groups]
    if ([...roots, ...groups.flatMap(g => g.milestones)].some(r => ids.includes(r.id)))
      fail(409, "Already linked")
    const order = roots.reduce((n, r, i) => Math.max(n, (r.order ?? i) + 1), 0)
    const milestones = [
      ...steps.map((r, i) => ({ ...r, order: r.order ?? i })),
      ...selected.map((task, i) => ({
        id: task.id,
        title: task.title,
        priority: task.priority,
        description: task.description,
        completed: false,
        dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
        order: order + i,
      })),
    ]
    const subgoals = groups.map((r, i) => ({ ...r, order: r.order ?? steps.length + i }))
    const data = { milestones, subgoals, progress: computeGoalProgress(milestones, subgoals) }
    const goalId = current?.id ?? randomUUID()
    if ("id" in destination) {
      const saved = await tx.goal.updateMany({
        where: { id: goalId, userId, updatedAt: new Date(destination.updatedAt) },
        data,
      })
      if (!saved.count) fail(409, "Goal changed")
    } else {
      if (
        destination.category &&
        !(await tx.category.findFirst({ where: { userId, name: destination.category } }))
      )
        fail(409, "Category changed")
      const { _min } = await tx.goal.aggregate({ where: { userId }, _min: { order: true } })
      await tx.goal.create({
        data: { ...destination, ...data, userId, id: goalId, order: (_min.order ?? 1) - 1 },
      })
    }
    // Move all references before removing standalone rows, including a running timer.
    for (const task of selected) {
      await tx.matrixEntry.updateMany({
        where: { userId, kind: "task", taskId: task.id },
        data: { kind: "milestone", taskId: null, goalId, version: randomUUID() },
      })
      await tx.pomodoroSession.updateMany({
        where: { userId, section: "tasks", itemId: task.id },
        data: { section: "goals", itemId: goalId, stepId: task.id, subgoalId: null },
      })
    }
    const saved = await tx.pomodoroState.findUnique({ where: { userId } })
    const state = saved?.data as unknown as State | undefined
    if (state?.timer?.section === "tasks" && ids.includes(state.timer.itemId)) {
      const timer = { ...state.timer, section: "goals", itemId: goalId, stepId: state.timer.itemId }
      await tx.pomodoroState.update({
        where: { userId },
        data: { version: { increment: 1 }, data: { ...state, timer } as unknown as Prisma.InputJsonValue },
      })
    }
    const removed = await tx.task.deleteMany({
      where: {
        userId,
        completed: false,
        OR: tasks.map(t => ({ id: t.id, updatedAt: new Date(t.updatedAt) })),
      },
    })
    if (removed.count !== tasks.length) fail(409, "Task changed")
    return goalId
  })
  res.json({ id })
}
