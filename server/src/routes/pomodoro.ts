import { Router } from "express"
import type { Prisma } from "@prisma/client"
import { requireAuth } from "../middleware/requireAuth.js"
import { db } from "../db.js"
import { ownerTransaction } from "../lib/productLogic.js"
import {
  apply,
  initial,
  presets,
  requestSchema,
  settle,
  zoneOrUtc,
  type State,
  type Session,
} from "../lib/pomodoro.js"

export const pomodoroRouter = Router()
pomodoroRouter.use(requireAuth)
pomodoroRouter.use((req, res, next) => {
  res.set("Cache-Control", "no-store")
  // A stale tab must never import one account's history into another account.
  if (req.get("X-Pomodoro-User") !== req.userId) {
    res.sendStatus(403)
    return
  }
  next()
})

type Update = ReturnType<typeof requestSchema.parse>
function change(userId: string, zone: string, update?: Update) {
  return ownerTransaction(userId, async tx => {
    const saved = await tx.pomodoroState.findUnique({ where: { userId } })
    const state = saved ? (saved.data as unknown as State) : initial()
    const version = saved?.version ?? 0
    const rows: Session[] = []
    const now = Date.now()
    const due = state.timer?.end != null && state.timer.end <= now
    if (due) settle(state, now, rows)
    const conflict = !!update && (update.version !== version || due)
    if (update && !conflict) apply(state, update.command, now, zone, rows, !saved)
    const changed = due || (!!update && !conflict)
    if (changed) {
      if (rows.length)
        await tx.pomodoroSession.createMany({
          data: rows.map(row => ({ ...row, userId })),
          skipDuplicates: true,
        })
      const data = state as unknown as Prisma.InputJsonValue
      await tx.pomodoroState.upsert({
        where: { userId },
        create: { userId, data, version: 1 },
        update: { data, version: { increment: 1 } },
      })
    }
    return { conflict, state, version: version + Number(changed) }
  })
}

pomodoroRouter.get("/", async (req, res) => {
  const userId = req.userId
  const saved = await db.pomodoroState.findUnique({ where: { userId } })
  const state = saved ? (saved.data as unknown as State) : initial()
  const due = state.timer?.end != null && state.timer.end <= Date.now()
  const result = due ? await change(userId, "UTC") : { state, version: saved?.version ?? 0 }
  if (req.query.version === String(result.version)) {
    res.status(204).end()
    return
  }
  res.json({ ...result, presets, now: Date.now() })
})
pomodoroRouter.post("/", async (req, res) => {
  const parsed = requestSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid Pomodoro action" })
    return
  }
  const result = await change(req.userId, zoneOrUtc(req.get("X-Time-Zone")), parsed.data)
  res.status(result.conflict ? 409 : 200).json({ ...result, presets, now: Date.now() })
})
pomodoroRouter.get("/history", async (req, res) => {
  const from = req.query.from
  const to = req.query.to
  const date = /^\d{4}-\d{2}-\d{2}$/
  if (
    typeof from !== "string" ||
    typeof to !== "string" ||
    !date.test(from) ||
    !date.test(to) ||
    !(Date.parse(to) >= Date.parse(from)) ||
    Date.parse(to) - Date.parse(from) > 35 * 86400000
  ) {
    res.sendStatus(400)
    return
  }
  const rows = await db.pomodoroSession.findMany({
    where: { userId: req.userId, day: { gte: from, lte: to } },
    select: { day: true, section: true, itemId: true, elapsed: true, planned: true },
  })
  res.json(rows)
})
