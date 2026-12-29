import { Router } from "express"
import { db } from "../db.js"
import { requireAuth } from "../middleware/requireAuth.js"
import { updateOnboardingSchema } from "../validation/onboarding.js"
import { notificationSettingsSchema } from "../validation/push.js"

// Per-account settings that belong to the person rather than to one of their
// records: the onboarding outcome and the notification settings.
export const meRouter = Router()

meRouter.use(requireAuth)

function deviceLabel(ua: string) {
  const platform = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iOS"
    : /Windows/i.test(ua) ? "Windows" : /Macintosh/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : ""
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /YaBrowser\//.test(ua) ? "Yandex"
    : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : ""
  return [browser, platform].filter(Boolean).join(" · ")
}

meRouter.use("/sessions", (req, res, next) => {
  res.set("Cache-Control", "private, no-store")
  if (req.get("X-Collection-Owner") !== req.userId) {
    res.sendStatus(403)
    return
  }
  next()
})

meRouter.get("/sessions", async (req, res) => {
  const sessions = await db.session.findMany({
    where: { userId: req.userId, expiresAt: { gt: new Date() } },
    select: { id: true, createdAt: true, userAgent: true },
    orderBy: { createdAt: "desc" },
  })
  res.json(sessions.map(({ id, createdAt, userAgent }) => ({
    id, createdAt, current: id === req.sessionId, device: deviceLabel(userAgent ?? ""),
  })).sort((a, b) => Number(b.current) - Number(a.current)))
})

meRouter.delete("/sessions/:id", async (req, res) => {
  const others = req.params.id === "others"
  const { count } = await db.session.deleteMany({
    where: {
      userId: req.userId, expiresAt: { gt: new Date() },
      id: { not: req.sessionId, ...(others ? {} : { equals: req.params.id }) },
    },
  })
  res.sendStatus(count || others ? 204 : 404)
})

meRouter.get("/onboarding", async (req, res) => {
  const user = await db.user.findUniqueOrThrow({
    where: { id: req.userId },
    select: { onboardingStatus: true },
  })
  res.json({ status: user.onboardingStatus })
})

meRouter.put("/onboarding", async (req, res) => {
  const parsed = updateOnboardingSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid onboarding status", details: parsed.error.flatten() })
    return
  }
  const user = await db.user.update({
    where: { id: req.userId },
    data: { onboardingStatus: parsed.data.status, onboardingAt: new Date() },
    select: { onboardingStatus: true },
  })
  res.json({ status: user.onboardingStatus })
})

// Push notification settings (2026-11-12): when untimed reminders and the
// morning digest arrive, whether the digest is on, and the time zone.
const notificationSelect = {
  notifyTime: true,
  notifyDigest: true,
  notifyHabits: true,
  notifyReturn: true,
  timeZone: true,
} as const

meRouter.get("/notifications", async (req, res) => {
  const user = await db.user.findUniqueOrThrow({ where: { id: req.userId }, select: notificationSelect })
  res.json(user)
})

meRouter.put("/notifications", async (req, res) => {
  const parsed = notificationSettingsSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid notification settings", details: parsed.error.flatten() })
    return
  }
  const user = await db.user.update({
    where: { id: req.userId },
    data: {
      ...parsed.data,
      ...(parsed.data.notifyReturn !== undefined && {
        notificationActivityAt: parsed.data.notifyReturn ? new Date() : null,
        returnPromptForActivityAt: null,
      }),
    },
    select: notificationSelect,
  })
  res.json(user)
})

meRouter.post("/notifications/activity", async (req, res) => {
  const now = new Date()
  await db.user.updateMany({
    where: {
      id: req.userId,
      notifyReturn: true,
      OR: [
        { notificationActivityAt: null },
        { notificationActivityAt: { lt: new Date(now.getTime() - 3_600_000) } },
      ],
    },
    data: { notificationActivityAt: now, returnPromptForActivityAt: null },
  })
  res.sendStatus(204)
})
