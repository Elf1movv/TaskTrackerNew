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

vi.stubEnv("GOOGLE_CLIENT_ID", "test-client")
vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-only")
const { createApp } = await import("./app.js")
const { auth } = await import("./auth.js")
vi.unstubAllEnvs()
const { db } = await import("./db.js")

const app = createApp()
const emailLinks = (email: string, subject: string) =>
  sent
    .filter(m => m.to === email && m.subject.includes(subject))
    .map(m => new URL(m.html.match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&")))
const verifyLinks = (email: string) => emailLinks(email, "подтвердите почту")

async function googleLogin(email: string, id: string, agent = request.agent(app), password?: string) {
  const provider = (await auth.$context).socialProviders.find(p => p.id === "google")!
  const exchange = vi.spyOn(provider, "validateAuthorizationCode").mockResolvedValue({ accessToken: "fixture" })
  const profile = vi.spyOn(provider, "getUserInfo").mockResolvedValue({
    user: { id, email, name: "Test", emailVerified: true }, data: { sub: id },
  })
  try {
    const start = await agent.post(password ? "/api/auth/link-social" : "/api/auth/sign-in/social").send({
      password,
      provider: "google", callbackURL: "/today", errorCallbackURL: "/login?google=1", disableRedirect: true,
    }).expect(200)
    const url = new URL(start.body.url)
    expect(url.searchParams.get("scope")?.split(" ").sort()).toEqual(["email", "openid", "profile"])
    const result = await agent.get("/api/auth/callback/google")
      .query({ state: url.searchParams.get("state"), code: "fixture" }).expect(302)
    return { agent, location: result.headers.location as string }
  } finally {
    exchange.mockRestore()
    profile.mockRestore()
  }
}

it("requires the owner's password to link and unlink only Google and preserves the profile", async () => {
  const email = `test-${crypto.randomUUID()}@example.com`
  const password = "example-123"
  const agent = request.agent(app)
  await agent.post("/api/auth/sign-up/email").send({ name: "Test", email, password }).expect(200)
  const user = await db.user.update({ where: { email }, data: { emailVerified: true } })
  await agent.post("/api/auth/sign-in/email").send({ email, password }).expect(200)
  const id = crypto.randomUUID()
  await agent.post("/api/auth/link-social").send({ provider: "google", password: "wrong" }).expect(403)
  const mismatch = await googleLogin("other@example.com", id, agent, password)
  expect(mismatch.location).toContain("error=")
  const taken = crypto.randomUUID()
  await googleLogin("owner-" + email, taken)
  const conflict = await googleLogin(email, taken, agent, password)
  expect(conflict.location).toContain("error=")
  expect(await db.account.count({ where: { userId: user.id } })).toBe(1)
  expect((await googleLogin(email, id, agent, password)).location).toBe("/today")
  const accounts = await db.account.findMany({ where: { userId: user.id } })
  expect(accounts).toHaveLength(2)
  const accountId = accounts.find(a => a.providerId === "google")!.id
  const listed = await agent.get("/api/auth/list-accounts").expect(200)
  expect(listed.body).toContainEqual(expect.objectContaining({ providerId: "google", id: accountId }))
  const login = await googleLogin(email, id)
  const session = await login.agent.get("/api/auth/get-session").expect(200)
  expect(session.body.user.id).toBe(user.id)
  await agent.post("/api/auth/unlink-account").send({ accountId }).expect(403)
  await agent.post("/api/auth/unlink-account").send({ accountId: accounts.find(a => a.providerId === "credential")!.id, password }).expect(400)
  await agent.post("/api/auth/unlink-account").send({ accountId, password }).expect(200)
  expect(await db.account.count({ where: { userId: user.id } })).toBe(1)
  await agent.post("/api/auth/sign-in/email").send({ email, password }).expect(200)
})

it("Google login preserves identity, stores no provider token and supports a first password", async () => {
  const email = `test-${crypto.randomUUID()}@example.com`
  const id = crypto.randomUUID()
  await request(app).get("/api/auth/providers").expect(200, { google: true })
  await request(app).post("/api/auth/sign-in/social").send({ provider: "google", scopes: ["extra"] }).expect(400)
  const { agent, location } = await googleLogin(email, id)
  expect(location).toBe("/today")
  await agent.get("/api/goals").expect(200)
  expect((await googleLogin(email, id)).location).toBe("/today")
  const user = await db.user.findUniqueOrThrow({ where: { email } })
  const accounts = await db.account.findMany({ where: { userId: user.id } })
  expect(accounts).toMatchObject([{ providerId: "google", accessToken: null, refreshToken: null, idToken: null }])
  await agent.post("/api/auth/unlink-account").send({ accountId: accounts[0].id, password: "example-123" }).expect(403)
  await request(app).post("/api/auth/request-password-reset").send({ email, redirectTo: "/reset-password" }).expect(200)
  const links = () => emailLinks(email, "Восстановление пароля")
  await vi.waitFor(() => expect(links()).toHaveLength(1))
  const [link] = links()
  const redirect = await request(app).get(link.pathname + link.search).expect(302)
  const token = new URL(redirect.headers.location, link.origin).searchParams.get("token")
  const newPassword = "first-password-456"
  await request(app).post("/api/auth/reset-password").send({ token, newPassword }).expect(200)
  expect(sent.some(m => m.to === email && m.subject === "Пароль MyTracker изменён")).toBe(true)
  await request(app).post("/api/auth/reset-password").send({ token, newPassword }).expect(400)
  await agent.get("/api/goals").expect(401)
  const login = await request(app).post("/api/auth/sign-in/email").send({ email, password: newPassword }).expect(200)
  expect(login.body.user.id).toBe(user.id)
})

it("expires first-password links after 15 minutes without adding a credential", async () => {
  const email = `test-${crypto.randomUUID()}@example.com`
  await googleLogin(email, crypto.randomUUID())
  const user = await db.user.findUniqueOrThrow({ where: { email } })
  const start = Date.now()
  await request(app).post("/api/auth/request-password-reset").send({ email, redirectTo: "/reset-password" }).expect(200)
  const links = () => emailLinks(email, "Восстановление пароля")
  await vi.waitFor(() => expect(links()).toHaveLength(1))
  const [link] = links()
  const redirect = await request(app).get(link.pathname + link.search).expect(302)
  const token = new URL(redirect.headers.location, link.origin).searchParams.get("token")
  const record = await db.verification.findFirstOrThrow({ where: { value: user.id, identifier: { startsWith: "reset-password:" } } })
  expect(record.expiresAt.getTime()).toBeGreaterThanOrEqual(start + 899000)
  expect(record.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 900000)
  await db.verification.update({ where: { id: record.id }, data: { expiresAt: new Date(0) } })
  await request(app).post("/api/auth/reset-password").send({ token, newPassword: "expired-123" }).expect(400)
  expect(await db.account.count({ where: { userId: user.id, providerId: "credential" } })).toBe(0)
})

it("does not link Google by matching email", async () => {
  const email = `test-${crypto.randomUUID()}@example.com`
  await request(app).post("/api/auth/sign-up/email").send({ name: "Test", email, password: "example-123" }).expect(200)
  const user = await db.user.update({ where: { email }, data: { emailVerified: true } })
  const { location, agent } = await googleLogin(email, crypto.randomUUID())
  expect(location).toContain("google=1&error=account_not_linked")
  await agent.get("/api/goals").expect(401)
  expect(await db.account.count({ where: { userId: user.id } })).toBe(1)
})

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
