import request from "supertest"
import { expect, it } from "vitest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"

const app = createApp()
const url = "/api/matrix"
it("scopes selection to its owner and uses versions without deleting originals", async () => {
  const a = await createAuthenticatedAgent(app)
  const b = await createAuthenticatedAgent(app)
  await request(app).get(url).expect(401)
  await a.get(url).set("X-Matrix-Owner", "other").expect(403)
  const id = crypto.randomUUID()
  await a
    .post("/api/tasks")
    .send({
      id,
      title: "Read",
      completed: false,
      priority: "medium",
      category: "Work",
      dueDate: null,
      completedAt: null,
      description: null,
    })
    .expect(201)
  const ref = { id, kind: "task", version: null }
  await b
    .put(url)
    .send({ items: [ref], zone: 0 })
    .expect(409)
  await a
    .put(url)
    .send({ items: [ref, ref], zone: 0 })
    .expect(400)
  await a
    .put(url)
    .send({ items: [ref], zone: 5 })
    .expect(400)
  await a
    .put(url)
    .send({ items: [ref, { ...ref, id: crypto.randomUUID() }], zone: 0 })
    .expect(409)
  await a.get(url).expect(200, { entries: [] })
  const { body } = await a
    .put(url)
    .send({ items: [ref], zone: 4 })
    .expect(200)
  const move = { ...ref, version: body.entries[0].version }
  const moved = await a
    .put(url)
    .send({ items: [move], zone: 1 })
    .expect(200)
  await a
    .put(url)
    .send({ items: [move], zone: null })
    .expect(409)
  await b.get(url).expect(200, { entries: [] })
  await a
    .put(url)
    .send({ items: [{ ...ref, version: moved.body.entries[0].version }], zone: null })
    .expect(200, { entries: [] })
  await a
    .put(url)
    .send({ items: [ref], zone: 2 })
    .expect(200)
  await a.delete("/api/tasks/" + id).expect(204)
  await a.get(url).expect(200, { entries: [] })
})
it("selects different levels separately and drops removed children", async () => {
  const a = await createAuthenticatedAgent(app)
  const id = crypto.randomUUID()
  const { body: g } = await a
    .post("/api/goals")
    .send({
      id,
      title: "Goal",
      description: "",
      progress: 0,
      color: "#5b7fc7",
      targetDate: null,
      milestones: [],
      subgoals: [{ id: "s", title: "Sub", milestones: [{ id: "m", completed: false, title: "Step" }] }],
    })
    .expect(201)
  const items = [
    { kind: "goal", id: g.id },
    { kind: "subgoal", id: "s" },
    { kind: "milestone", id: "m" },
  ].map(r => ({ ...r, version: null }))
  const { body } = await a.put(url).send({ items, zone: 0 }).expect(200)
  expect(body.entries).toHaveLength(3)
  await a
    .patch("/api/goals/" + g.id)
    .send({ expectedUpdatedAt: g.updatedAt, patch: { subgoals: [] } })
    .expect(200)
  const res = await a.get(url).expect(200)
  expect(res.body.entries.map((e: { kind: string }) => e.kind)).toEqual(["goal"])
})
