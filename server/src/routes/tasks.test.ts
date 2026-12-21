import type { TestAgent } from "supertest"
import request from "supertest"
import { beforeEach, describe, expect, it } from "vitest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"
import { db } from "../db.js"

const app = createApp()
const baseTask = {
  title: "Write tests",
  completed: false,
  priority: "medium",
  category: "Work",
  dueDate: null,
  completedAt: null,
  description: null,
}

describe("tasks router", () => {
  let agent: TestAgent

  beforeEach(async () => {
    await db.task.deleteMany({})
    agent = await createAuthenticatedAgent(app)
  })

  it("requires a session", async () => {
    const res = await request(app).get("/api/tasks")
    expect(res.status).toBe(401)
  })

  it("replays a lost create response once, scoped to the owner and identical fields", async () => {
    const body = { ...baseTask, id: crypto.randomUUID(), description: "draft", dueDate: "2026-12-21" }
    const send = () => agent.post("/api/tasks").send(body)
    const replies = await Promise.all([send(), send()])
    expect(replies.map(r => r.status).sort()).toEqual([200, 201])
    expect(replies[0].body).toEqual(replies[1].body)
    expect((await send()).body).toEqual(replies[0].body)
    expect((await agent.post("/api/tasks").send({ ...body, description: "changed" })).status).toBe(409)
    const other = await createAuthenticatedAgent(app)
    const denied = await other.post("/api/tasks").send(body)
    expect(denied.status).toBe(409)
    expect(denied.body).not.toHaveProperty("description")
    expect((await other.get("/api/tasks")).body).toEqual([])
    expect((await agent.get("/api/tasks")).body).toEqual([replies[0].body])
  })

  it("pages only the owner's archive with stable ties, category totals, focus and calendar deadlines", async () => {
    const ids = Array.from({ length: 13 }, () => crypto.randomUUID()).sort()
    const time = "2026-12-20T22:15:00.000Z"
    for (const [index, id] of ids.entries()) {
      await agent.post("/api/tasks").send({
        ...baseTask, id, completed: true, completedAt: time,
        category: index === 12 ? "Home" : "Work",
        dueDate: index === 0 ? "2026-12-22" : null,
      }).expect(201)
    }
    const active = crypto.randomUUID()
    await agent.post("/api/tasks").send({ ...baseTask, id: active }).expect(201)
    const current = (await agent.get("/api/tasks?view=current").expect(200)).body
    expect(current.items.map((row: { id: string }) => row.id)).toEqual([active])
    const total = (rows: { count: number }[]) => rows.reduce((sum, item) => sum + item.count, 0)
    expect(total(current.omitted)).toBe(13)
    const page = (await agent.get("/api/tasks?view=history&page=2&category=Work&zone=Europe%2FMoscow").expect(200)).body
    expect(page.pageIds).toEqual(ids.slice(10, 12))
    expect(total(page.omitted)).toBe(11)
    const focus = (await agent.get("/api/tasks?view=current&focus=" + ids[4]).expect(200)).body
    expect(focus.items).toHaveLength(2)
    expect(total(focus.omitted)).toBe(12)
    const calendar = (await agent.get("/api/tasks?view=calendar").expect(200)).body
    expect(calendar.items.map((row: { id: string }) => row.id)).toEqual([ids[0], active])
    expect(total(calendar.omitted)).toBe(12)
    expect((await agent.get("/api/tasks?view=matrix")).body.items).toHaveLength(14)
    const titles = (await agent.get("/api/tasks?view=targets").expect(200)).body
    expect(titles).toHaveLength(13)
    expect(titles[0]).toEqual({ id: expect.any(String), title: baseTask.title })
    expect((await agent.get("/api/tasks")).body).toHaveLength(14)
    const other = await createAuthenticatedAgent(app)
    const empty = await other.get("/api/tasks?view=history&focus=" + ids[0]).expect(200)
    expect(empty.body).toMatchObject({ items: [], omitted: [], pageIds: [], reuseActive: false })
    const nextPage = "/api/tasks?view=history&activeRevision=" + current.revision
    const reused = (await agent.get(nextPage).expect(200)).body
    expect(reused.reuseActive).toBe(true)
    expect(reused.items).toHaveLength(10)
    await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() }).expect(201)
    const changed = (await agent.get(nextPage).expect(200)).body
    expect(changed.reuseActive).toBe(false)
    expect(changed.items).toHaveLength(12)
    await agent.get("/api/tasks?view=history&page=-1").expect(400)
    await agent.get("/api/tasks?view=current&zone=unknown").expect(400)
  })

  it("creates and lists a task", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    expect(created.status).toBe(201)
    expect(created.body.updatedAt).toBeTypeOf("string")

    const list = await agent.get("/api/tasks")
    expect(list.body).toHaveLength(1)
  })

  it("round-trips dueDate as the same YYYY-MM-DD string, no timezone drift", async () => {
    const created = await agent
      .post("/api/tasks")
      .send({ ...baseTask, id: crypto.randomUUID(), dueDate: "2026-01-01" })
    expect(created.status).toBe(201)
    expect(created.body.dueDate).toBe("2026-01-01")

    const list = await agent.get("/api/tasks")
    expect(list.body[0].dueDate).toBe("2026-01-01")
  })

  it("round-trips completedAt when a task is marked completed", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    expect(created.body.completedAt).toBeNull()

    const completedAt = new Date().toISOString()
    const res = await agent
      .patch(`/api/tasks/${created.body.id}`)
      .send({ patch: { completed: true, completedAt }, expectedUpdatedAt: created.body.updatedAt })
    expect(res.status).toBe(200)
    expect(res.body.completedAt).toBe(completedAt)
  })

  it("rejects a malformed dueDate", async () => {
    const res = await agent
      .post("/api/tasks")
      .send({ ...baseTask, id: crypto.randomUUID(), dueDate: "01/01/2026" })
    expect(res.status).toBe(400)
  })

  it.each([["an impossible dueDate", { dueDate: "2026-02-31" }]])(
    "rejects %s (shared date/time check)",
    async (_, fields) => {
      const res = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID(), ...fields })
      expect(res.status).toBe(400)
    },
  )

  it("rejects an impossible dueDate in a patch", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    const res = await agent
      .patch(`/api/tasks/${created.body.id}`)
      .send({ patch: { dueDate: "2026-13-01" }, expectedUpdatedAt: created.body.updatedAt })
    expect(res.status).toBe(400)
  })

  it("no longer returns an hour for a task (audit batch 4)", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    expect(created.status).toBe(201)
    expect(created.body).not.toHaveProperty("time")
    expect(created.body).not.toHaveProperty("endTime")
  })

  it("rejects an invalid task", async () => {
    const res = await agent
      .post("/api/tasks")
      .send({ ...baseTask, id: crypto.randomUUID(), priority: "urgent" })
    expect(res.status).toBe(400)
  })

  it("updates a task when expectedUpdatedAt matches", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    const res = await agent
      .patch(`/api/tasks/${created.body.id}`)
      .send({ patch: { completed: true }, expectedUpdatedAt: created.body.updatedAt })
    expect(res.status).toBe(200)
    expect(res.body.completed).toBe(true)
  })

  it("returns 409 with the current record on a stale expectedUpdatedAt", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    await agent
      .patch(`/api/tasks/${created.body.id}`)
      .send({ patch: { title: "First edit" }, expectedUpdatedAt: created.body.updatedAt })

    const res = await agent
      .patch(`/api/tasks/${created.body.id}`)
      .send({ patch: { title: "Second edit" }, expectedUpdatedAt: created.body.updatedAt })
    expect(res.status).toBe(409)
    expect(res.body.current.title).toBe("First edit")
  })

  it("returns 404 when patching a task that doesn't exist", async () => {
    const res = await agent
      .patch(`/api/tasks/${crypto.randomUUID()}`)
      .send({ patch: { completed: true }, expectedUpdatedAt: new Date().toISOString() })
    expect(res.status).toBe(404)
  })

  it("returns 404 when patching a task that belongs to a different user", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    const otherAgent = await createAuthenticatedAgent(app)
    const res = await otherAgent
      .patch(`/api/tasks/${created.body.id}`)
      .send({ patch: { completed: true }, expectedUpdatedAt: created.body.updatedAt })
    expect(res.status).toBe(404)
  })

  it("deletes a task", async () => {
    const created = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID() })
    expect((await agent.delete(`/api/tasks/${created.body.id}`)).status).toBe(204)
    expect((await agent.get("/api/tasks")).body).toHaveLength(0)
  })

  it("reorders tasks without touching other fields", async () => {
    const a = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID(), title: "A" })
    const b = await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID(), title: "B" })

    await agent.patch("/api/tasks/reorder").send([
      { id: b.body.id, order: 0 },
      { id: a.body.id, order: 1 },
    ])

    const list = await agent.get("/api/tasks")
    expect(list.body.map((t: { id: string }) => t.id)).toEqual([b.body.id, a.body.id])
    // Titles must be untouched — reorder only ever writes the `order` column.
    expect(list.body.map((t: { title: string }) => t.title)).toEqual(["B", "A"])
  })

  it("only lists this user's own tasks, not another user's", async () => {
    await agent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID(), title: "Mine" })
    const otherAgent = await createAuthenticatedAgent(app)
    await otherAgent.post("/api/tasks").send({ ...baseTask, id: crypto.randomUUID(), title: "Theirs" })

    const list = await agent.get("/api/tasks")
    expect(list.body.map((t: { title: string }) => t.title)).toEqual(["Mine"])
  })

  it("returns a JSON 404 for an unknown path under /api, not the SPA fallback", async () => {
    const res = await agent.get("/api/tasks/does/not/exist")
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: "Not found" })
  })
})
