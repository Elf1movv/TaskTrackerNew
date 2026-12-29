import type { TestAgent } from "supertest"
import request from "supertest"
import { beforeEach, describe, expect, it } from "vitest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"

const app = createApp()

describe("active sessions", () => {
  const path = "/api/me/sessions"
  const owner = "X-Collection-Owner"

  it("isolates accounts, hides secrets and revokes another client only", async () => {
    const first = await createAuthenticatedAgent(app)
    const second = request.agent(app)
    const other = await createAuthenticatedAgent(app)
    const { user } = (await first.get("/api/auth/get-session")).body
    const foreign = (await other.get("/api/auth/get-session")).body
    await second.post("/api/auth/sign-in/email").set("User-Agent", "Android Chrome/123")
      .send({ email: user.email, password: "test-password-123" }).expect(200)
    await request(app).get(path).expect(401)
    await first.get(path).expect(403)
    await first.delete(path + "/others").set(owner, foreign.user.id).expect(403)
    const list = await first.get(path).set(owner, user.id).expect(200)
    expect(list.headers["cache-control"]).toContain("no-store")
    expect(list.body).toHaveLength(2)
    const [current, remote] = list.body
    expect(current.current).toBe(true)
    expect(remote).toEqual({ id: expect.any(String), createdAt: expect.any(String), current: false, device: "Chrome · Android" })
    await first.delete(path + "/" + current.id).set(owner, user.id).expect(404)
    await first.delete(path + "/" + foreign.session.id).set(owner, user.id).expect(404)
    await first.delete(path + "/" + remote.id).set(owner, user.id).expect(204)
    await second.get("/api/goals").expect(401)
    await first.get("/api/goals").expect(200)
    await other.get("/api/goals").expect(200)
    await second.post("/api/auth/sign-in/email").send({ email: user.email, password: "test-password-123" }).expect(200)
    await first.delete(path + "/others").set(owner, user.id).expect(204)
    await second.get("/api/goals").expect(401)
    await first.get("/api/goals").expect(200)
    await other.get("/api/goals").expect(200)
  })
})

describe("me router — onboarding", () => {
  let agent: TestAgent

  beforeEach(async () => {
    agent = await createAuthenticatedAgent(app)
  })

  it("requires a session", async () => {
    const res = await request(app).get("/api/me/onboarding")
    expect(res.status).toBe(401)
  })

  it("starts as not seen for a new account", async () => {
    const res = await agent.get("/api/me/onboarding")
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ status: null })
  })

  it("stores skipped, then completed after a later rerun", async () => {
    const skipped = await agent.put("/api/me/onboarding").send({ status: "skipped" })
    expect(skipped.body).toEqual({ status: "skipped" })

    const completed = await agent.put("/api/me/onboarding").send({ status: "completed" })
    expect(completed.body).toEqual({ status: "completed" })

    const read = await agent.get("/api/me/onboarding")
    expect(read.body).toEqual({ status: "completed" })
  })

  it("rejects any other status, including resetting to not seen", async () => {
    for (const status of ["done", null, ""]) {
      const res = await agent.put("/api/me/onboarding").send({ status })
      expect(res.status).toBe(400)
    }
  })

  it("keeps each account's status separate", async () => {
    await agent.put("/api/me/onboarding").send({ status: "skipped" })
    const other = await createAuthenticatedAgent(app)
    const res = await other.get("/api/me/onboarding")
    expect(res.body).toEqual({ status: null })
  })
})
