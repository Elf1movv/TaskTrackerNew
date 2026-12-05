import type { TestAgent } from "supertest"
import request from "supertest"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

// The push service itself is replaced: no network in tests. Each call is
// recorded; an endpoint containing "gone" answers 410 like a removed app.
const sent: { endpoint: string; payload: string }[] = []
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: vi.fn(async (sub: { endpoint: string }, payload: string) => {
      if (sub.endpoint.includes("gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 })
      sent.push({ endpoint: sub.endpoint, payload })
    }),
  },
}))

const KEYS = {
  VAPID_PUBLIC_KEY: "test-public",
  VAPID_PRIVATE_KEY: "test-private",
  VAPID_SUBJECT: "mailto:t@example.com",
}
let saved: Record<string, string | undefined>

beforeAll(() => {
  saved = Object.fromEntries(Object.keys(KEYS).map(k => [k, process.env[k]]))
  Object.assign(process.env, KEYS)
})
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

const { createApp } = await import("../app.js")
const { createAuthenticatedAgent } = await import("../test-utils/auth.js")
const { db } = await import("../db.js")
const { runPushCheck } = await import("../lib/push/scheduler.js")

const app = createApp()
const subscription = (endpoint: string) => ({
  endpoint,
  keys: { p256dh: "p256dh-key", auth: "auth-key" },
  timeZone: "Europe/Kyiv",
  language: "ru",
})

describe("push routes", () => {
  let agent: TestAgent

  beforeEach(async () => {
    sent.length = 0
    agent = await createAuthenticatedAgent(app)
  })

  it("requires a session", async () => {
    expect((await request(app).get("/api/push/key")).status).toBe(401)
  })

  it("gives the public key", async () => {
    const res = await agent.get("/api/push/key")
    expect(res.body).toEqual({ publicKey: "test-public" })
  })

  it("stores a subscription and the time zone, and forgets it on delete", async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
    expect((await agent.post("/api/push/subscriptions").send(subscription(endpoint))).status).toBe(201)
    const settings = await agent.get("/api/me/notifications")
    expect(settings.body).toEqual({
      notifyTime: "09:00",
      notifyDigest: true,
      notifyHabits: false,
      notifyReturn: false,
      timeZone: "Europe/Kyiv",
    })
    expect(await db.pushSubscription.count({ where: { endpoint } })).toBe(1)

    // The same browser again: still one row.
    await agent.post("/api/push/subscriptions").send(subscription(endpoint))
    expect(await db.pushSubscription.count({ where: { endpoint } })).toBe(1)

    expect((await agent.delete("/api/push/subscriptions").send({ endpoint })).status).toBe(204)
    expect(await db.pushSubscription.count({ where: { endpoint } })).toBe(0)
  })

  it("rejects an unknown time zone and a bad time", async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
    const bad = await agent
      .post("/api/push/subscriptions")
      .send({ ...subscription(endpoint), timeZone: "Mars/Base" })
    expect(bad.status).toBe(400)
    expect((await agent.put("/api/me/notifications").send({ notifyTime: "25:00" })).status).toBe(400)
    const ok = await agent.put("/api/me/notifications").send({ notifyTime: "07:30", notifyDigest: false })
    expect(ok.body).toMatchObject({ notifyTime: "07:30", notifyDigest: false })
  })

  it("sends a test notification", async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
    await agent.post("/api/push/subscriptions").send(subscription(endpoint))
    const res = await agent.post("/api/push/test")
    expect(res.body).toEqual({ result: "delivered" })
    expect(JSON.parse(sent.find(s => s.endpoint === endpoint)!.payload)).toMatchObject({
      title: "Проверка уведомлений",
      body: "Уведомления работают.",
    })
  })

  it("only sends to supported push services and can remove a legacy subscription", async () => {
    const endpoint = "https://retired-push.example.invalid/subscription"
    expect((await agent.post("/api/push/subscriptions").send(subscription(endpoint))).status).toBe(400)
    const user = await agent.get("/api/auth/get-session")
    await db.pushSubscription.create({
      data: { endpoint, p256dh: "key", auth: "auth", language: "ru", userId: user.body.user.id },
    })
    expect((await agent.post("/api/push/test")).body).toEqual({ result: "gone" })
    expect(sent).toHaveLength(0)
    expect((await agent.delete("/api/push/subscriptions").send({ endpoint })).status).toBe(204)
  })
})

describe("push scheduler", () => {
  it("adds a scheduled unchecked streak to the digest once and sends a standalone habit link with the digest off", async () => {
    const agent = await createAuthenticatedAgent(app)
    const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
    await agent.post("/api/push/subscriptions").send(subscription(endpoint))
    await agent.put("/api/me/notifications").send({ notifyHabits: true })
    const { body: { user } } = await agent.get("/api/auth/get-session")
    const groups = await agent.get("/api/habit-groups").expect(200)
    const habit = await db.habit.create({
      data: {
        title: "Чтение",
        userId: user.id,
        groupId: groups.body[0].id,
        icon: "book-open",
        color: "#0f766e",
        activeDays: [1, 3, 5],
        order: 0,
        completedDates: ["2026-12-02", "2026-11-30"],
      },
    })
    const mine = () => sent.filter(item => item.endpoint === endpoint).map(item => JSON.parse(item.payload))

    await runPushCheck(new Date("2026-12-04T07:00:00Z"))
    await runPushCheck(new Date("2026-12-04T07:01:00Z"))
    expect(mine()).toEqual([expect.objectContaining({
      url: "/today",
      body: expect.stringContaining("Чтение — 2 отметки подряд"),
    })])

    await db.habit.update({ where: { id: habit.id }, data: { completedDates: { push: "2026-12-04" } } })
    await agent.put("/api/me/notifications").send({ notifyDigest: false })
    await runPushCheck(new Date("2026-12-06T07:00:00Z"))
    expect(mine()).toHaveLength(1)
    await runPushCheck(new Date("2026-12-07T07:00:00Z"))
    expect(mine()[1]).toMatchObject({ title: "Чтение", url: `/habits/${habit.id}` })
    await db.habit.update({ where: { id: habit.id }, data: { completedDates: { push: ["2026-12-07", "2026-12-09"] } } })
    await runPushCheck(new Date("2026-12-09T07:00:00Z"))
    expect(mine()).toHaveLength(2)
  })

  it("requires opt-in and sends one return prompt per break even after sent records expire", async () => {
    const agent = await createAuthenticatedAgent(app)
    const endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
    const secondEndpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`
    await agent.post("/api/push/subscriptions").send(subscription(endpoint))
    await agent.post("/api/push/subscriptions").send(subscription(secondEndpoint))
    await db.pushSubscription.update({ where: { endpoint }, data: { lastSuccessAt: new Date() } })
    await agent.put("/api/me/notifications").send({ notifyDigest: false })
    const { body: { user } } = await agent.get("/api/auth/get-session")
    await agent.post("/api/me/notifications/activity").expect(204)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).notificationActivityAt).toBeNull()
    await agent.put("/api/me/notifications").send({ notifyReturn: true }).expect(200)
    const activity = new Date("2026-11-28T07:05:00Z")
    await db.user.update({ where: { id: user.id }, data: { notificationActivityAt: activity } })
    const mine = () => sent.filter(item => item.endpoint === endpoint).map(item => JSON.parse(item.payload))
    await runPushCheck(new Date("2026-12-05T07:00:00Z"))
    expect(mine()).toHaveLength(0)
    await runPushCheck(new Date("2026-12-05T07:05:00Z"))
    expect(mine()).toEqual([expect.objectContaining({ url: "/tasks?new=1" })])
    expect(sent.some(item => item.endpoint === secondEndpoint)).toBe(false)

    await db.pushSent.deleteMany({ where: { userId: user.id } })
    await runPushCheck(new Date("2026-12-13T07:00:00Z"))
    expect(mine()).toHaveLength(1)

    const priorVisit = new Date(Date.now() - 172_800_000)
    await db.user.update({
      where: { id: user.id },
      data: { notificationActivityAt: priorVisit, returnPromptForActivityAt: priorVisit },
    })
    await agent.post("/api/me/notifications/activity").expect(204)
    const reopened = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(reopened.notificationActivityAt!.getTime()).toBeGreaterThan(priorVisit.getTime())
    expect(reopened.returnPromptForActivityAt).toBeNull()
    await db.user.update({ where: { id: user.id }, data: { notificationActivityAt: new Date("2026-12-06T06:00:00Z") } })
    await db.calendarPlan.create({ data: { userId: user.id, title: "План на завтра", date: new Date("2026-12-14") } })
    await runPushCheck(new Date("2026-12-13T07:00:00Z"))
    expect(mine()[1]).toMatchObject({ url: "/calendar?date=2026-12-14&view=day", body: "1 план" })
  })

  it("sends a due reminder once, in the person's zone, and drops a gone device", async () => {
    sent.length = 0
    const agent = await createAuthenticatedAgent(app)
    const live = `https://updates.push.services.mozilla.com/wpush/v2/${crypto.randomUUID()}`
    const gone = `https://web.push.apple.com/gone-${crypto.randomUUID()}`
    await agent.post("/api/push/subscriptions").send(subscription(live))
    await agent.post("/api/push/subscriptions").send(subscription(gone))
    await agent.put("/api/me/notifications").send({ notifyDigest: false })
    const created = await agent.post("/api/reminders").send({
      id: crypto.randomUUID(),
      title: "Позвонить маме",
      date: "2026-11-12",
      time: "14:30",
      priority: "normal",
      completed: false,
    })
    expect(created.status).toBe(201)

    // 12:30 UTC = 14:30 in Kyiv.
    const now = new Date("2026-11-12T12:30:00Z")
    await runPushCheck(now)
    const mine = sent.filter(s => s.endpoint === live)
    expect(mine).toHaveLength(1)
    expect(JSON.parse(mine[0].payload)).toMatchObject({
      title: "Позвонить маме",
      body: "Напоминание · 14:30",
    })
    expect(await db.pushSubscription.count({ where: { endpoint: gone } })).toBe(0)

    await runPushCheck(new Date(now.getTime() + 60_000))
    expect(sent.filter(s => s.endpoint === live)).toHaveLength(1)
  })
})
