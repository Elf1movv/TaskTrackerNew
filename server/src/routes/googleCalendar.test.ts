import { randomBytes } from "node:crypto"
import request from "supertest"
import { afterEach, expect, it, vi } from "vitest"
import { createApp } from "../app.js"
import { db } from "../db.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"

const app = createApp()
const root = "/api/google-calendar"
const header = "X-Collection-Owner"
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

it("binds consent to the session, isolates sources and preserves only complete snapshots", async () => {
  vi.stubEnv("CALENDAR_CLIENT_ID", "test-calendar")
  vi.stubEnv("CALENDAR_CLIENT_SECRET", "test-only")
  vi.stubEnv("CALENDAR_VAULT_KEY", randomBytes(32).toString("base64"))
  const a = await createAuthenticatedAgent(app)
  const b = await createAuthenticatedAgent(app)
  const owner = (await a.get("/api/auth/get-session")).body.user.id
  const other = (await b.get("/api/auth/get-session")).body.user.id
  let subject = "personal"
  let fail = false
  let expired = false
  let attempts = 0
  let cancelled = false
  const google = vi.fn(async (url: string) => {
    if (url.endsWith("/token")) {
      if (expired) return Response.json({ error: "invalid_grant" }, { status: 400 })
      return Response.json({ access_token: "fixture", refresh_token: "private-refresh" })
    }
    if (url.endsWith("/userinfo")) return Response.json({ sub: subject, email: subject + "@example.org", email_verified: true })
    if (url.includes("/calendarList?")) return Response.json({ items: [{ id: "cal", summary: "Primary", primary: true }] })
    if (url.includes("/events?")) {
      const params = new URL(url).searchParams
      expect(params.get("singleEvents")).toBe("true")
      if (!params.has("pageToken")) return Response.json({ items: [], nextPageToken: "next" })
      if (fail) return new Response(null, { status: 503, headers: { "Retry-After": "120" } })
      if (++attempts === 1) return new Response(null, { status: 429 })
      return Response.json({ items: cancelled ? [{ id: "one", status: "cancelled" }] : [
        { id: "one", summary: "Private event", start: { date: "2026-12-29" }, end: { date: "2026-12-30" } },
      ] })
    }
    if (url.endsWith("/revoke")) return new Response(null, { status: 200 })
    throw new Error("Unexpected request")
  })
  vi.stubGlobal("fetch", google)
  const list = () => a.get(root).set(header, owner).expect(200)
  async function connect(source?: string) {
    const start = await a.post(root + "/connect").set(header, owner).send({ source }).expect(200)
    const params = new URL(start.body.url).searchParams
    expect(params.get("scope")?.split(" ")).toEqual(["openid", "email",
      "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      "https://www.googleapis.com/auth/calendar.events.readonly"])
    expect(params.get("code_challenge_method")).toBe("S256")
    const query = { state: params.get("state"), code: "fixture" }
    await b.get(root + "/callback").query(query).expect("Location", "/today?calendarLink=error").expect(302)
    await a.get(root + "/callback").query(query).expect("Location", "/today?calendarLink=ok").expect(302)
    const result = await list()
    expect(result.text).not.toContain("private-refresh")
    return result.body.active
  }
  await request(app).get(root).expect(401)
  await a.get(root).set(header, other).expect(403)
  const first = await connect()
  await a.patch(root + "/" + first).set(header, owner).send({ selected: ["missing"] }).expect(400)
  await a.patch(root + "/" + first).set(header, owner).send({ name: "Home", color: "#123456" }).expect(200)
  expect((await list()).body.sources[0]).toMatchObject({ name: "Home", color: "#123456" })
  const events = (id: string) => a.get(root + "/" + id + "/events").set(header, owner).query({
    from: "2026-12-29T00:00:00Z", to: "2026-12-30T00:00:00Z", today: "1", force: "1",
  })
  expect((await events(first).expect(200)).body.events[0].title).toBe("Private event")
  expect(attempts).toBe(2)
  expired = true
  expect((await events(first)).body).toMatchObject({ stale: true, reconnect: true, events: [{ title: "Private event" }] })
  const calls = google.mock.calls.length
  expect((await events(first)).body.reconnect).toBe(true)
  expect(google.mock.calls.length).toBe(calls)
  expired = false
  const retry = await a.post(root + "/connect").set(header, owner).send({ source: first }).expect(200)
  subject = "unexpected"
  await a.get(root + "/callback").query({ code: "fixture", state: new URL(retry.body.url).searchParams.get("state") })
    .expect("Location", "/today?calendarLink=error")
  expect((await list()).body.sources).toHaveLength(1)
  subject = "personal"
  expect(await connect(first)).toBe(first)
  expect((await list()).body.sources[0].name).toBe("Home")
  expect((await list()).body.sources[0].reconnect).toBe(false)
  expect((await events(first)).body.events[0].title).toBe("Private event")
  const [row] = await db.$queryRaw<{ payload: string }[]>`SELECT payload FROM "CalendarVault" WHERE "userId" = ${owner}`
  expect(row.payload).not.toMatch(/private-refresh|Private event|example.org/)
  fail = true
  expect((await events(first)).body).toMatchObject({ stale: true, events: [{ title: "Private event" }] })
  subject = "work"
  const second = await connect()
  expect(second).not.toBe(first)
  expect((await events(first)).body).toMatchObject({ events: [], settings: { active: second } })
  expect((await events(second)).body.events).toEqual([])
  await b.delete(root + "/" + first).set(header, other).expect(404)
  await a.patch(root + "/" + first).set(header, owner).send({ activate: true, today: false }).expect(200)
  expect((await events(first)).body).toMatchObject({ events: [], settings: { active: first } })
  await a.patch(root + "/" + first).set(header, owner).send({ today: true }).expect(200)
  fail = false
  cancelled = true
  expect((await events(first)).body).toMatchObject({ events: [], settings: { active: first } })
  const removed = await a.delete(root + "/" + first).set(header, owner).expect(200)
  expect(removed.body).toMatchObject({ active: second, revoked: true })
  expect(removed.body.sources).toHaveLength(1)
  expect(google.mock.calls.some(([url]) => url.endsWith("/revoke"))).toBe(true)
}, 20000)
