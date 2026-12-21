import { once } from "node:events"
import request from "supertest"
import { expect, it } from "vitest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"

const app = createApp()

it("protects the stream and limits reconciliation to the signed-in account", async () => {
  await request(app).get("/api/sync/events").expect(401)
  const agent = await createAuthenticatedAgent(app)
  await agent.get("/api/sync").set("X-Collection-Owner", "wrong-account").expect(403)
  await agent.get("/api/tasks").set("X-Collection-Owner", "wrong-account").expect(403)
  const initial = await agent.get("/api/sync").expect(200)
  await agent.post("/api/tasks").send({}).expect(400)
  expect((await agent.get("/api/sync")).body).toEqual(initial.body)
})

it("signals another connection after a successful write without streaming personal data", async () => {
  const agent = await createAuthenticatedAgent(app)
  const other = await createAuthenticatedAgent(app)
  const before = (await other.get("/api/sync")).body
  const server = app.listen(0, "127.0.0.1")
  const controller = new AbortController()
  try {
    await once(server, "listening")
    const address = server.address()
    if (!address || typeof address === "string") throw Error("No local test port")
    const path = "/api/sync/events"
    const cookie = agent.jar.getCookies({ domain: "127.0.0.1", path, secure: false, script: false })
    const response = await fetch("http://127.0.0.1:" + address.port + path, {
      headers: { Cookie: cookie.toValueString(), "Accept-Encoding": "gzip" },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-encoding")).toBeNull()
    expect(response.headers.get("x-accel-buffering")).toBe("no")
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    expect((await reader.read()).value).toContain("retry:")
    await agent.post("/api/tasks").send({
      id: crypto.randomUUID(), title: "Test", description: null, category: "Work",
      priority: "low", completed: false, completedAt: null, dueDate: null,
    }).expect(201)
    expect((await reader.read()).value).toBe("data: 1\n\n")
    expect((await agent.get("/api/sync")).body.versions).toEqual({ task: 1 })
    expect((await other.get("/api/sync")).body).toEqual(before)
  } finally {
    controller.abort()
    server.closeAllConnections()
    server.close()
  }
})
