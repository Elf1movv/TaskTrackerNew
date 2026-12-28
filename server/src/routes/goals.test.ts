import type { TestAgent } from "supertest"
import request from "supertest"
import { beforeEach, describe, expect, it } from "vitest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"
import { db } from "../db.js"

const app = createApp()
const baseGoal = {
  title: "Learn TypeScript",
  description: "",
  progress: 0,
  targetDate: "2026-12-31",
  color: "#5b7fc7",
  milestones: [],
}

describe("goals router", () => {
  let agent: TestAgent

  beforeEach(async () => {
    await db.goal.deleteMany({})
    agent = await createAuthenticatedAgent(app)
  })

  it("requires a session", async () => {
    const res = await request(app).get("/api/goals")
    expect(res.status).toBe(401)
  })

  it.each(["2026-02-31", "31.12.2026", "soon"])(
    "rejects a goal deadline that isn't a real day: %s",
    async targetDate => {
      const res = await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID(), targetDate })
      expect(res.status).toBe(400)
    },
  )

  it("creates a goal with milestones and lists it", async () => {
    const created = await agent.post("/api/goals").send({
      ...baseGoal,
      id: crypto.randomUUID(),
      milestones: [{ id: crypto.randomUUID(), title: "Step 1", completed: false }],
    })
    expect(created.status).toBe(201)
    expect(created.body.milestones).toHaveLength(1)

    const list = await agent.get("/api/goals")
    expect(list.body).toHaveLength(1)
  })

  it("patches milestones as part of the goal and returns 409 on a stale update", async () => {
    const created = await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID() })

    const firstPatch = await agent.patch(`/api/goals/${created.body.id}`).send({
      patch: { milestones: [{ id: crypto.randomUUID(), title: "Step 1", completed: false }] },
      expectedUpdatedAt: created.body.updatedAt,
    })
    expect(firstPatch.status).toBe(200)
    expect(firstPatch.body.milestones).toHaveLength(1)

    const stale = await agent
      .patch(`/api/goals/${created.body.id}`)
      .send({ patch: { progress: 50 }, expectedUpdatedAt: created.body.updatedAt })
    expect(stale.status).toBe(409)
  })

  it("reorder returns fresh updatedAt so a follow-up patch isn't a false conflict", async () => {
    const a = await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID(), title: "A" })
    const b = await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID(), title: "B" })

    const reordered = await agent.patch("/api/goals/reorder").send([
      { id: b.body.id, order: 0 },
      { id: a.body.id, order: 1 },
    ])
    expect(reordered.status).toBe(200)
    const freshUpdatedAt = reordered.body.find((g: { id: string }) => g.id === a.body.id).updatedAt

    const withStaleTimestamp = await agent
      .patch(`/api/goals/${a.body.id}`)
      .send({ patch: { progress: 25 }, expectedUpdatedAt: a.body.updatedAt })
    expect(withStaleTimestamp.status).toBe(409)

    const withFreshTimestamp = await agent
      .patch(`/api/goals/${a.body.id}`)
      .send({ patch: { progress: 25 }, expectedUpdatedAt: freshUpdatedAt })
    expect(withFreshTimestamp.status).toBe(200)
  })

  it("lists a newly created goal first", async () => {
    await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID(), title: "Older" })
    const newer = await agent
      .post("/api/goals")
      .send({ ...baseGoal, id: crypto.randomUUID(), title: "Newer" })
    const list = await agent.get("/api/goals")
    expect(list.body[0].id).toBe(newer.body.id)
  })

  it("stores an optional category, defaulting to none for older clients", async () => {
    const plain = await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID() })
    expect(plain.status).toBe(201)
    expect(plain.body.category).toBeNull()

    const patched = await agent
      .patch(`/api/goals/${plain.body.id}`)
      .send({ patch: { category: "Work" }, expectedUpdatedAt: plain.body.updatedAt })
    expect(patched.status).toBe(200)
    expect(patched.body.category).toBe("Work")

    const cleared = await agent
      .patch(`/api/goals/${plain.body.id}`)
      .send({ patch: { category: null }, expectedUpdatedAt: patched.body.updatedAt })
    expect(cleared.body.category).toBeNull()
  })

  it("stores subgoals with their own steps and derives progress on the server", async () => {
    const created = await agent.post("/api/goals").send({
      ...baseGoal,
      id: crypto.randomUUID(),
      progress: 99, // ignored — the server computes it
      milestones: [{ id: "s1", title: "Own step", completed: true }],
      subgoals: [
        {
          id: "g1",
          title: "Backend",
          milestones: [
            { id: "a", title: "A", completed: true },
            { id: "b", title: "B", completed: false },
          ],
        },
      ],
    })
    expect(created.status).toBe(201)
    // (1 own step done + 0.5 of the subgoal) / 2 parts = 75%
    expect(created.body.progress).toBe(75)
    expect(created.body.subgoals[0].milestones).toHaveLength(2)

    // A client sending only `milestones` with a wrong progress must not
    // erase the subgoals or store its wrong percentage.
    const ownOnly = await agent.patch(`/api/goals/${created.body.id}`).send({
      patch: { milestones: [{ id: "s1", title: "Own step", completed: false }], progress: 100 },
      expectedUpdatedAt: created.body.updatedAt,
    })
    expect(ownOnly.status).toBe(200)
    expect(ownOnly.body.subgoals).toHaveLength(1)
    expect(ownOnly.body.progress).toBe(25)

    const stale = await agent.patch(`/api/goals/${created.body.id}`).send({
      patch: { subgoals: [] },
      expectedUpdatedAt: created.body.updatedAt,
    })
    expect(stale.status).toBe(409)

    // Even a bare `progress` from the client is replaced by the derived value.
    const bare = await agent.patch(`/api/goals/${created.body.id}`).send({
      patch: { progress: 90 },
      expectedUpdatedAt: ownOnly.body.updatedAt,
    })
    expect(bare.body.progress).toBe(25)
  })

  it("keeps the shared order of the goal's own steps and subgoals", async () => {
    const created = await agent.post("/api/goals").send({
      ...baseGoal,
      id: crypto.randomUUID(),
      milestones: [{ id: "s1", title: "First", completed: false, order: 0 }],
      subgoals: [{ id: "g1", title: "Middle", milestones: [], order: 1 }],
    })
    expect(created.status).toBe(201)
    expect(created.body.milestones[0].order).toBe(0)
    expect(created.body.subgoals[0].order).toBe(1)

    // Subgoal moved above the step.
    const patched = await agent.patch(`/api/goals/${created.body.id}`).send({
      patch: {
        milestones: [{ id: "s1", title: "First", completed: false, order: 1 }],
        subgoals: [{ id: "g1", title: "Middle", milestones: [], order: 0 }],
      },
      expectedUpdatedAt: created.body.updatedAt,
    })
    expect(patched.status).toBe(200)
    const [stored] = (await agent.get("/api/goals")).body
    expect(stored.milestones[0].order).toBe(1)
    expect(stored.subgoals[0].order).toBe(0)
  })

  it("returns an empty subgoal list for goals created by older clients", async () => {
    const created = await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID() })
    expect(created.body.subgoals).toEqual([])
    expect(created.body.progress).toBe(0)
  })

  it("deletes a goal", async () => {
    const created = await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID() })
    expect((await agent.delete(`/api/goals/${created.body.id}`)).status).toBe(204)
    expect((await agent.get("/api/goals")).body).toHaveLength(0)
  })

  it("only lists this user's own goals, not another user's", async () => {
    await agent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID(), title: "Mine" })
    const otherAgent = await createAuthenticatedAgent(app)
    await otherAgent.post("/api/goals").send({ ...baseGoal, id: crypto.randomUUID(), title: "Theirs" })

    const list = await agent.get("/api/goals")
    expect(list.body.map((g: { title: string }) => g.title)).toEqual(["Mine"])
  })
})

it("keeps selected tasks only and rejects stale or foreign detach", async () => {
  const agent = await createAuthenticatedAgent(app)
  const id = crypto.randomUUID()
  const row = { id: "a", completed: false, title: "Keep", dueDate: "2026-12-29", priority: "high" }
  const created = await agent
    .post("/api/goals")
    .send({ ...baseGoal, id, category: "Work", milestones: [row, { ...row, id: "b", title: "Drop" }] })
    .expect(201)
  const path = "/api/goals/" + id + "/detach"
  const payload = { keep: ["a"], expectedUpdatedAt: created.body.updatedAt }
  await (await createAuthenticatedAgent(app)).post(path).send(payload).expect(409)
  await agent
    .post(path)
    .send({ ...payload, expectedUpdatedAt: "2025-01-01T00:00:00.000Z" })
    .expect(409)
  await agent
    .post(path)
    .send({ ...payload, keep: ["unknown"] })
    .expect(409)
  await agent.post(path).send(payload).expect(204)
  expect((await agent.get("/api/tasks")).body).toMatchObject([
    { title: "Keep", category: "Work", priority: "high", dueDate: row.dueDate },
  ])
  expect((await agent.get("/api/goals")).body).toEqual([])
})

it("combines standalone and linked history in pages of ten", async () => {
  const agent = await createAuthenticatedAgent(app)
  const id = crypto.randomUUID()
  const milestones = Array.from({ length: 10 }, (_, i) => ({ id: String(i), title: "Done", completed: true }))
  await agent
    .post("/api/goals")
    .send({
      ...baseGoal,
      id,
      category: "Work",
      milestones,
      subgoals: [{ id: "p", title: "Parent", milestones: [{ id: "q", title: "Child", completed: true }] }],
    })
    .expect(201)
  const taskId = crypto.randomUUID()
  await agent
    .post("/api/tasks")
    .send({
      id: taskId,
      title: "Task",
      category: "Work",
      completed: true,
      completedAt: new Date().toISOString(),
      description: null,
      dueDate: null,
      priority: "low",
    })
    .expect(201)
  const path = "/api/tasks?view=history&linked=1&category=Work&page="
  const first = await agent.get(path + "1").expect(200)
  const next = await agent.get(path + "2").expect(200)
  expect(first.body.pageIds).toHaveLength(10)
  expect(next.body.pageIds).toHaveLength(2)
  expect(new Set([...first.body.pageIds, ...next.body.pageIds])).toEqual(
    new Set([taskId, id + ":p", ...milestones.map(m => id + ":" + m.id)]),
  )
  expect((await agent.get("/api/tasks?view=history")).body.pageIds).toEqual([taskId])
})

it("pages active tasks and lazy history without returning other tree entries", async () => {
  const agent = await createAuthenticatedAgent(app)
  const id = crypto.randomUUID()
  const milestones = Array.from({ length: 22 }, (_, i) => ({
    id: String(i),
    title: "Flight " + i,
    completed: i >= 10,
  }))
  await agent
    .post("/api/goals")
    .send({ ...baseGoal, id, title: "Trip", category: "Work", milestones })
    .expect(201)
  const taskId = crypto.randomUUID()
  await agent
    .post("/api/tasks")
    .send({
      id: taskId,
      title: "Task",
      category: "Work",
      completed: false,
      completedAt: null,
      description: null,
      dueDate: "2026-01-01",
      priority: "low",
    })
    .expect(201)
  const path = "/api/tasks?view=planner"
  const first = (await agent.get(path).expect(200)).body
  expect(first.planner.total).toBe(11)
  expect(first.planner.categoryCounts).toEqual([{category:"Work",count:1}])
  expect(first.planner.completed).toBe(12)
  expect(first.items).toHaveLength(1)
  expect(first.planner.goals[0].milestones).toHaveLength(7)
  expect(first.pageIds).toEqual([])
  const second = (await agent.get(path + "&target=" + id + ":9").expect(200)).body
  expect(second.planner.page).toBe(2)
  expect(second.planner.activeIds).toHaveLength(3)
  expect(second.items).toEqual([])
  const history = (await agent.get(path + "&archive=2").expect(200)).body
  expect(history.pageIds).toHaveLength(2)
  expect(history.planner.goals[0].milestones).toHaveLength(9)
  expect((await agent.get(path + "&search=trip&category=Work").expect(200)).body.planner.total).toBe(10)
  expect((await agent.get(path + "&dates=1&through=2026-01-02").expect(200)).body.planner.total).toBe(1)
  expect((await (await createAuthenticatedAgent(app)).get(path).expect(200)).body.planner.goals).toEqual([])
  const change = {
    id: "9",
    item: { ...milestones[9], completed: true },
    expectedUpdatedAt: second.planner.goals[0].updatedAt,
  }
  await agent
    .patch("/api/goals/" + id + "/item")
    .send(change)
    .expect(204)
  await agent
    .patch("/api/goals/" + id + "/item")
    .send(change)
    .expect(409)
  const saved = (await agent.get("/api/goals")).body[0]
  expect(saved.milestones).toHaveLength(22)
  expect(saved.progress).toBe(59)
})

it("edits one compound item without discarding other branches or exposing notes in the timer", async () => {
  const agent = await createAuthenticatedAgent(app)
  const id = crypto.randomUUID()
  const keep = { id: "keep", title: "Other", completed: false, description: "Private note" }
  const added = {
    id: "parent",
    title: "Work",
    milestones: [{ id: "child", title: "Nested", completed: false }],
  }
  const base = (
    await agent
      .post("/api/goals")
      .send({ ...baseGoal, id, milestones: [keep] })
      .expect(201)
  ).body
  const url = "/api/goals/" + id + "/item"
  const payload = { id: added.id, create: true, item: added, expectedUpdatedAt: base.updatedAt }
  await (await createAuthenticatedAgent(app)).patch(url).send(payload).expect(409)
  await agent.patch(url).send(payload).expect(204)
  const picker = (await agent.get("/api/goals?view=picker").expect(200)).body[0]
  expect(picker.milestones[0]).not.toHaveProperty("description")
  expect(picker.subgoals[0].milestones[0].title).toBe("Nested")
  const saved = (await agent.get("/api/goals")).body[0]
  expect(saved.subgoals[0].order).toBe(1)
  await agent.patch(url).send({ id: added.id, item: null, expectedUpdatedAt: saved.updatedAt }).expect(204)
  const final = (await agent.get("/api/goals")).body[0]
  expect(final.subgoals).toHaveLength(0)
  expect(final.milestones).toMatchObject([keep])
})
