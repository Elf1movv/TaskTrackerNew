import { Router, type ErrorRequestHandler } from "express"
import { z } from "zod"
import type { MoodEntry, Prisma } from "@prisma/client"
import { db } from "../db.js"
import { requireAuth } from "../middleware/requireAuth.js"
import { fail, ownerTransaction } from "../lib/productLogic.js"

const instant = z.iso.datetime().transform(value => new Date(value))
const factor = z.enum(["work", "sleep", "family", "social", "health", "sport", "rest", "finance", "weather"])
const fields = z.strictObject({
  recordedAt: instant.refine(date => date.getTime() <= Date.now()),
  timeZone: z
    .string()
    .min(1)
    .max(100)
    .refine(timeZone => {
      try {
        return !/^[+-]/.test(timeZone) && !!new Intl.DateTimeFormat("en", { timeZone })
      } catch {
        return false
      }
    }),
  score: z.number().int().min(1).max(5),
  factors: z
    .array(factor)
    .max(factor.options.length)
    .refine(items => new Set(items).size === items.length),
  comment: z
    .string()
    .max(2000)
    .refine(text => !text.includes("\0")),
})
const create = fields.extend({ id: z.uuid() })
const version = z.strictObject({ expectedUpdatedAt: instant })
const update = version.extend({ patch: fields.partial().refine(patch => Object.keys(patch).length > 0) })

function client({ userId: _owner, ...entry }: MoodEntry) {
  return entry
}

class MoodConflict extends Error {}

async function current(tx: Prisma.TransactionClient, userId: string, id: string, expected: Date) {
  const entry = await tx.moodEntry.findFirst({ where: { userId, id } })
  if (!entry) fail(404, "Missing entry")
  if (entry.updatedAt.getTime() !== expected.getTime()) throw new MoodConflict()
  return entry
}

export const moodRouter = Router()
moodRouter.use(requireAuth)
moodRouter.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store")
  const owner = req.get("X-Mood-Owner")
  if (owner !== undefined && owner !== req.userId) return res.status(403).json({ error: "owner" })
  next()
})

moodRouter.get("/", async (req, res) => {
  const parsed = z.strictObject({ today: z.iso.date().optional() }).safeParse(req.query)
  if (!parsed.success) fail(400, "Invalid date")
  const { today } = parsed.data
  const day = today ? Date.parse(today) : 0
  const entries = await db.moodEntry.findMany({
    where: {
      userId: req.userId,
      ...(today && { recordedAt: { gte: new Date(day - 86400000), lt: new Date(day + 172800000) } }),
    },
    orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
  })
  const visible = today
    ? entries
        .filter(
          entry =>
            new Intl.DateTimeFormat("sv-SE", { timeZone: entry.timeZone }).format(entry.recordedAt) === today,
        )
        .map(entry => ({ ...client(entry), comment: "" }))
    : entries.map(client)
  res.json({ entries: visible })
})

moodRouter.post("/", async (req, res) => {
  const value = create.safeParse(req.body)
  if (!value.success) fail(400, "Invalid entry")
  const userId = req.userId
  const result = await ownerTransaction(userId, async tx => {
    const { factors, ...fields } = value.data
    const existing = await tx.moodEntry.findFirst({
      where: { userId, ...fields, factors: { equals: factors } },
    })
    if (existing) return { entry: existing, status: 200 }
    return { entry: await tx.moodEntry.create({ data: { userId, ...value.data } }), status: 201 }
  })
  res.status(result.status).json(client(result.entry))
})

moodRouter.patch("/:id", async (req, res) => {
  const value = update.safeParse(req.body)
  if (!value.success) fail(400, "Invalid patch")
  const userId = req.userId
  const saved = await ownerTransaction(userId, async tx => {
    const entry = await current(tx, userId, req.params.id, value.data.expectedUpdatedAt)
    return tx.moodEntry.update({
      where: { id: entry.id },
      data: { ...value.data.patch, updatedAt: new Date(Math.max(Date.now(), entry.updatedAt.getTime() + 1)) },
    })
  })
  res.json(client(saved))
})

moodRouter.delete("/:id", async (req, res) => {
  const value = version.safeParse(req.body)
  if (!value.success) fail(400, "Invalid version")
  const userId = req.userId
  await ownerTransaction(userId, async tx => {
    const entry = await current(tx, userId, req.params.id, value.data.expectedUpdatedAt)
    await tx.moodEntry.delete({ where: { id: entry.id } })
  })
  res.sendStatus(204)
})

const handleConflict: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof MoodConflict || error?.code === "P2002") res.status(409).json({ error: "conflict" })
  else next(error)
}
moodRouter.use(handleConflict)
