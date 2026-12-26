import { Router, type ErrorRequestHandler } from "express"
import { z } from "zod"
import type { Prisma, SleepEntry } from "@prisma/client"
import { db } from "../db.js"
import { ownerTransaction, fail } from "../lib/productLogic.js"
import { requireAuth } from "../middleware/requireAuth.js"

const zone = z
  .string()
  .min(1)
  .max(100)
  .refine(timeZone => {
    try {
      return !/^[+-]/.test(timeZone) && !!new Intl.DateTimeFormat("en", { timeZone })
    } catch {
      return false
    }
  })
const instant = z.iso.datetime().transform(value => new Date(value))
const fields = z.strictObject({
  startAt: instant,
  endAt: instant.nullable(),
  startZone: zone,
  endZone: zone,
  kind: z.enum(["main", "nap"]),
  quality: z.number().int().min(1).max(5).nullable(),
  comment: z.string().max(2000),
})
const create = fields.extend({ id: z.uuid() })
const version = z.strictObject({ expectedUpdatedAt: instant })
const update = version.extend({ patch: fields.partial().refine(value => Object.keys(value).length > 0) })
const goal = z.strictObject({ goalMinutes: z.number().int().min(1).max(1440).nullable() })

class SleepConflict extends Error {}

function client({ userId: _owner, ...entry }: SleepEntry) {
  return entry
}

// Half-open intervals allow a new interval to start exactly when another ends.
async function checkInterval(
  tx: Prisma.TransactionClient,
  userId: string,
  entry: Pick<SleepEntry, "id" | "startAt" | "endAt">,
) {
  const { startAt, endAt, id } = entry
  const now = new Date()
  if (startAt > now || (endAt && (endAt <= startAt || endAt > now))) fail(400, "Invalid interval")
  if (endAt && endAt.getTime() - startAt.getTime() > 20 * 60 * 60 * 1000) fail(400, "Sleep exceeds 20 hours")
  const overlap = await tx.sleepEntry.findFirst({
    where: {
      userId,
      id: { not: id },
      ...(endAt && { startAt: { lt: endAt } }),
      OR: [{ endAt: null }, { endAt: { gt: startAt } }],
    },
    select: { id: true },
  })
  if (overlap) throw new SleepConflict("overlap")
}

async function current(tx: Prisma.TransactionClient, userId: string, id: string, expected: Date) {
  const entry = await tx.sleepEntry.findFirst({ where: { userId, id } })
  if (!entry) fail(404, "Missing entry")
  if (entry.updatedAt.getTime() !== expected.getTime()) throw new SleepConflict("conflict")
  return entry
}

export const sleepRouter = Router()
sleepRouter.use(requireAuth)
sleepRouter.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store")
  const owner = req.get("X-Sleep-Owner")
  if (owner !== undefined && owner !== req.userId) return res.status(403).json({ error: "owner" })
  next()
})

sleepRouter.get("/", async (req, res) => {
  const parsed = z
    .strictObject({ today: z.iso.date().optional(), week: z.literal("1").optional() })
    .safeParse(req.query)
  if (!parsed.success) fail(400, "Invalid date")
  const { today, week } = parsed.data
  if (week && !today) fail(400, "Missing date")
  const userId = req.userId
  const day = today ? Date.parse(today) : 0
  const since = day - (week ? 6 : 0) * 86400000
  const first = new Date(since).toISOString().slice(0, 10)
  const entries = await db.sleepEntry.findMany({
    where: {
      userId,
      ...(today && {
        OR: [{ endAt: null }, { endAt: { gte: new Date(since - 86400000), lt: new Date(day + 172800000) } }],
      }),
    },
    orderBy: { startAt: "desc" },
  })
  const settings = await db.sleepGoal.findUnique({ where: { userId } })
  const visible = today
    ? entries
        .filter(e => {
          if (!e.endAt) return true
          const wake = new Intl.DateTimeFormat("sv-SE", { timeZone: e.endZone }).format(e.endAt)
          return wake >= first && wake <= today
        })
        .map(e => ({ ...client(e), comment: "" }))
    : entries.map(client)
  res.json({ entries: visible, goalMinutes: settings?.goalMinutes ?? null })
})

sleepRouter.put("/goal", async (req, res) => {
  const value = goal.safeParse(req.body)
  if (!value.success) fail(400, "Invalid goal")
  const userId = req.userId
  await ownerTransaction(userId, tx =>
    tx.sleepGoal.upsert({
      where: { userId },
      create: { userId, ...value.data },
      update: value.data,
    }),
  )
  res.json(value.data)
})

sleepRouter.post("/", async (req, res) => {
  const value = create.safeParse(req.body)
  if (!value.success) fail(400, "Invalid entry")
  const userId = req.userId
  const entry = await ownerTransaction(userId, async tx => {
    await checkInterval(tx, userId, value.data)
    const settings = await tx.sleepGoal.findUnique({ where: { userId } })
    return tx.sleepEntry.create({
      data: { userId, ...value.data, goalMinutes: settings?.goalMinutes ?? null },
    })
  })
  res.status(201).json(client(entry))
})

sleepRouter.patch("/:id", async (req, res) => {
  const value = update.safeParse(req.body)
  if (!value.success) fail(400, "Invalid patch")
  const userId = req.userId
  const saved = await ownerTransaction(userId, async tx => {
    const entry = await current(tx, userId, req.params.id, value.data.expectedUpdatedAt)
    await checkInterval(tx, userId, { ...entry, ...value.data.patch })
    return tx.sleepEntry.update({
      where: { id: entry.id },
      data: { ...value.data.patch, updatedAt: new Date(Math.max(Date.now(), entry.updatedAt.getTime() + 1)) },
    })
  })
  res.json(client(saved))
})

sleepRouter.delete("/:id", async (req, res) => {
  const value = version.safeParse(req.body)
  if (!value.success) fail(400, "Invalid version")
  const userId = req.userId
  await ownerTransaction(userId, async tx => {
    const entry = await current(tx, userId, req.params.id, value.data.expectedUpdatedAt)
    await tx.sleepEntry.delete({ where: { id: entry.id } })
  })
  res.sendStatus(204)
})

const handleConflict: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof SleepConflict) res.status(409).json({ error: error.message })
  else if (error?.code === "P2002") res.status(409).json({ error: "conflict" })
  else next(error)
}
sleepRouter.use(handleConflict)
