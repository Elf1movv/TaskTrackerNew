import request from "supertest"
import { beforeEach, describe, expect, it, vi } from "vitest"

// Captures outgoing emails instead of sending them — the links inside are
// what these tests check.
const sent = vi.hoisted(() => [] as { to: string; subject: string; html: string }[])
vi.mock("./lib/email.js", () => ({
  sendEmail: async (email: { to: string; subject: string; html: string }) => {
    sent.push(email)
  },
}))

const { createApp } = await import("./app.js")
const { db } = await import("./db.js")

const app = createApp()
const emailLinks = (email: string, subject: string) =>
  sent
    .filter(m => m.to === email && m.subject.includes(subject))
    .map(m => new URL(m.html.match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&")))
const verifyLinks = (email: string) => emailLinks(email, "подтвердите почту")

describe("email verification and password recovery", () => {
  beforeEach(() => {
    sent.length = 0
  })

  it("re-sent verification link (sign-in before verifying) lands on /login?verified=1", async () => {
    const email = `test-${crypto.randomUUID()}@example.com`
    const password = "test-password-123"
    await request(app)
      .post("/api/auth/sign-up/email")
      .send({ name: "Test User", email, password, callbackURL: "/login?verified=1" })
    const signIn = await request(app).post("/api/auth/sign-in/email").send({ email, password })
    expect(signIn.status).toBe(403)

    await vi.waitFor(() => expect(verifyLinks(email)).toHaveLength(2))
    const resent = verifyLinks(email)[1]
    expect(resent.searchParams.get("callbackURL")).toBe("/login?verified=1")

    const verify = await request(app).get(resent.pathname + resent.search)
    expect(verify.status).toBe(302)
    expect(verify.headers.location).toBe("/login?verified=1")
    expect((await db.user.findUnique({ where: { email } }))?.emailVerified).toBe(true)
  })

  it("signing up with an already registered email looks like a normal sign-up and changes nothing", async () => {
    const email = `test-${crypto.randomUUID()}@example.com`
    const password = "test-password-123"
    const first = await request(app).post("/api/auth/sign-up/email").send({ name: "Owner", email, password })
    await db.user.update({ where: { email }, data: { emailVerified: true } })

    const again = await request(app)
      .post("/api/auth/sign-up/email")
      .send({ name: "Attacker", email, password: "other-password-456" })
    // Same status as a fresh sign-up — the form can't tell whether the email exists.
    expect(again.status).toBe(first.status)
    expect((await db.user.findUnique({ where: { email } }))?.name).toBe("Owner")
    const signIn = await request(app).post("/api/auth/sign-in/email").send({ email, password })
    expect(signIn.status).toBe(200)
  })

  it("revokes existing sessions when a password is reset and allows a new sign-in", async () => {
    const email = `test-${crypto.randomUUID()}@example.com`
    const password = "test-password-123"
    const newPassword = "new-password-456"
    const first = request.agent(app)
    const second = request.agent(app)
    const recovery = request.agent(app)
    await request(app)
      .post("/api/auth/sign-up/email")
      .send({ name: "Test User", email, password })
      .expect(200)
    await db.user.update({ where: { email }, data: { emailVerified: true } })

    for (const agent of [first, second]) {
      await agent.post("/api/auth/sign-in/email").send({ email, password }).expect(200)
      await agent.get("/api/goals").expect(200)
    }

    await recovery
      .post("/api/auth/request-password-reset")
      .send({ email, redirectTo: "/reset-password" })
      .expect(200)
    const resetLinks = () => emailLinks(email, "Восстановление пароля")
    await vi.waitFor(() => expect(resetLinks()).toHaveLength(1))
    const link = resetLinks()[0]
    const redirect = await recovery.get(link.pathname + link.search).expect(302)
    const token = new URL(redirect.headers.location, link.origin).searchParams.get("token")
    expect(Boolean(token)).toBe(true)
    await recovery.post("/api/auth/reset-password").send({ token, newPassword }).expect(200)

    for (const agent of [first, second]) await agent.get("/api/goals").expect(401)
    await recovery.post("/api/auth/sign-in/email").send({ email, password }).expect(401)
    await recovery.post("/api/auth/sign-in/email").send({ email, password: newPassword }).expect(200)
    await recovery.get("/api/goals").expect(200)
  })
})
