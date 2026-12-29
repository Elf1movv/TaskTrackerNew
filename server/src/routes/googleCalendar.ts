import { randomUUID } from "node:crypto"
import { Router } from "express"
import { z } from "zod"
import { db } from "../db.js"
import { reportCalendarFailure } from "../lib/calendarMonitor.js"
import { ConsentExpired } from "../lib/googleCalendar.js"
import { requireAuth } from "../middleware/requireAuth.js"
import { access, authorization, calendarConfig, exchange, listCalendars, meetings, open, revoke, seal } from "../lib/googleCalendar.js"

type Config = NonNullable<ReturnType<typeof calendarConfig>>
type Snapshot = { from: string; to: string; at: number; events: Awaited<ReturnType<typeof meetings>> }
type Source = Awaited<ReturnType<typeof exchange>> & {
  id: string; name: string; color: string; visible: boolean; today: boolean; selected: string[]; last?: number
  cache: Record<string, Snapshot>
  reconnect?: boolean
}
type Vault = { active: string | null; sources: Source[] }

async function load(owner: string, config: Config) {
  const [row] = await db.$queryRaw<{ version: number; payload: string }[]>
    `SELECT "version", "payload" FROM "CalendarVault" WHERE "userId" = ${owner}`
  const vault: Vault = row ? open(config, "vault:" + owner, row.payload) : { active: null, sources: [] }
  // Optimistic versioning keeps slow Google responses from undoing a switch or disconnect.
  async function save() {
    const payload = seal(config, "vault:" + owner, vault)
    const n = row
      ? await db.$executeRaw`UPDATE "CalendarVault" SET "payload" = ${payload}, "version" = "version" + 1
          WHERE "userId" = ${owner} AND "version" = ${row.version}`
      : await db.$executeRaw`INSERT INTO "CalendarVault" ("userId","payload") VALUES (${owner},${payload})
          ON CONFLICT DO NOTHING`
    if (n !== 1) throw new Error("Calendar version changed")
  }
  return { vault, save }
}

function settings(vault: Vault) {
  return { enabled: true, active: vault.active, sources: vault.sources.map(s => ({
    id: s.id, name: s.name, email: s.email, color: s.color, visible: s.visible, today: s.today,
    calendars: s.calendars, selected: s.selected, last: s.last, reconnect: s.reconnect === true,
  })) }
}

const edit = z.object({
  activate: z.literal(true).optional(), name: z.string().trim().min(1).max(64).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(), visible: z.boolean().optional(), today: z.boolean().optional(),
  selected: z.array(z.string()).min(1).max(10).optional(),
}).strict()
const range = z.object({ from: z.iso.datetime(), to: z.iso.datetime(), today: z.enum(["0","1"]), force: z.literal("1").optional() })
const router = Router()
export { router as googleCalendarRouter }
router.use((_req, res, next) => {
  res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" })
  next()
})
router.use(requireAuth)

router.get("/callback", async (req, res) => {
  const config = calendarConfig()
  const { state, code } = req.query
  const back = "/today?calendarLink="
  try {
    if (!config || typeof state !== "string" || typeof code !== "string") throw new Error()
    const grant = await exchange(config, req.sessionId, state, code)
    const { vault, save } = await load(req.userId, config)
    const existing = vault.sources.find(s => s.subject === grant.subject)
    const primary = grant.calendars.find(c => c.primary) ?? grant.calendars[0]
    const source: Source = existing ?? {
      ...grant, id: randomUUID(), name: grant.email.slice(0,64), visible: true, today: true,
      selected: [primary.id], color: vault.sources.length % 2 ? "#2563eb" : "#8054ce", cache: {},
    }
    Object.assign(source, grant, { cache: {}, last: undefined, reconnect: false })
    source.selected = source.selected.filter(id => grant.calendars.some(c => c.id === id))
    if (!source.selected.length) source.selected = [primary.id]
    if (!existing) vault.sources.push(source)
    vault.active = source.id
    await save()
    res.redirect(back + "ok")
  } catch {
    res.redirect(back + "error")
  }
})

router.use((req, res, next) => {
  if (req.get("X-Collection-Owner") !== req.userId) return void res.sendStatus(403)
  const config = calendarConfig()
  if (!config) {
    if (req.method === "GET" && req.path === "/") res.json({ enabled: false, active: null, sources: [] })
    else res.sendStatus(503)
    return
  }
  res.locals.config = config
  next()
})

router.post("/connect", async (req, res) => {
  const id = req.body?.source
  let subject: string | undefined
  if (id !== undefined) {
    const { vault } = await load(req.userId, res.locals.config)
    subject = vault.sources.find(s => s.id === id)?.subject
    if (!subject) return void res.sendStatus(404)
  }
  res.json({ url: authorization(res.locals.config, req.sessionId, subject) })
})
router.get("/", async (req, res) => {
  const { vault } = await load(req.userId, res.locals.config)
  res.json(settings(vault))
})

router.patch("/:id", async (req, res) => {
  const { vault, save } = await load(req.userId, res.locals.config)
  const source = vault.sources.find(s => s.id === req.params.id)
  if (!source) return void res.sendStatus(404)
  const parsed = edit.safeParse(req.body)
  if (!parsed.success) return void res.sendStatus(400)
  const { activate, selected, ...fields } = parsed.data
  if (selected) {
    if (selected.some(id => !source.calendars.some(c => c.id === id))) return void res.sendStatus(400)
    source.selected = [...new Set(selected)]
    source.cache = {}
    source.last = undefined
  }
  Object.assign(source, fields)
  if (activate) vault.active = source.id
  await save()
  res.json(settings(vault))
})

router.delete("/:id", async (req, res) => {
  const { vault, save } = await load(req.userId, res.locals.config)
  const source = vault.sources.find(s => s.id === req.params.id)
  if (!source) return void res.sendStatus(404)
  vault.sources = vault.sources.filter(s => s !== source)
  if (vault.active === source.id) vault.active = vault.sources[0]?.id ?? null
  await save()
  const revoked = await revoke(source.refresh).catch(() => false)
  res.json({ ...settings(vault), revoked })
})

router.get("/:id/events", async (req, res) => {
  const parsed = range.safeParse(req.query)
  if (!parsed.success) return void res.sendStatus(400)
  const { from, to, today, force } = parsed.data
  const duration = Date.parse(to) - Date.parse(from)
  if (!(duration > 0 && duration <= 370 * 86400000)) return void res.sendStatus(400)
  const config: Config = res.locals.config
  const { vault, save } = await load(req.userId, config)
  const source = vault.sources.find(s => s.id === req.params.id && s.id === vault.active)
  if (!source || !source.visible || (today === "1" && !source.today)) {
    res.json({ events: [], settings: settings(vault) })
    return
  }
  const cached = source.cache[today]
  const prior = cached?.from === from && cached.to === to ? cached : undefined
  if (source.reconnect) {
    res.json({ ...prior, events: prior?.events ?? [], stale: true, reconnect: true })
    return
  }
  if (!force && prior && Date.now() - prior.at < 900000) return void res.json(prior)
  let snapshot: Snapshot
  try {
    const token = await access(config, source.refresh)
    const calendars = await listCalendars(token)
    const events: Snapshot["events"] = []
    for (const id of source.selected) {
      if (!calendars.some(c => c.id === id)) continue
      const items = await meetings(token, id, from, to)
      events.push(...items.map(e => ({ ...e, id: JSON.stringify([id, e.id]) })))
      if (events.length > 5000) throw new Error("Too many events")
    }
    events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    source.calendars = calendars
    source.selected = source.selected.filter(id => calendars.some(c => c.id === id))
    snapshot = { from, to, events, at: Date.now() }
  } catch (error) {
    if (error instanceof ConsentExpired) {
      source.reconnect = true
      await save()
      res.json({ ...prior, events: prior?.events ?? [], stale: true, reconnect: true, settings: settings(vault) })
      return
    }
    reportCalendarFailure(source.id)
    res.json({ ...prior, events: prior?.events ?? [], stale: true })
    return
  }
  source.last = snapshot.at
  source.cache[today] = snapshot
  await save()
  res.json({ ...snapshot, settings: settings(vault) })
})

// Do not let upstream exceptions or credentials reach the global logger.
router.use((_error: unknown, _req: import("express").Request, res: import("express").Response, _next: import("express").NextFunction) => {
  res.status(503).json({ error: "Calendar unavailable" })
})
