import { it, expect } from "vitest"
import { createAuthenticatedAgent } from "../test-utils/auth.js"
import { createApp } from "../app.js"
import { db } from "../db.js"
const app = createApp()
const draft = { title: "Trip", description: "Plan", color: "#699", category: null, targetDate: null }
it("moves selected tasks and their matrix and timer references as one operation", async () => {
  const agent = await createAuthenticatedAgent(app)
  async function add(title: string) {
    const task = {
      id: crypto.randomUUID(),
      title,
      completed: false,
      priority: "high",
      completedAt: null,
      dueDate: "2026-12-29",
      description: "Notes",
      category: "Work",
    }
    const saved = await agent.post("/api/tasks").send(task).expect(201)
    return { id: task.id, updatedAt: saved.body.updatedAt }
  }
  const first = await add("Book"),
    second = await add("Check"),
    third = await add("Pack")
  const userId = (await db.task.findUniqueOrThrow({ where: { id: first.id } })).userId
  await db.matrixEntry.create({ data: { id: first.id, userId, kind: "task", taskId: first.id, zone: 1 } })
  await db.pomodoroSession.create({
    data: {
      id: "session",
      userId,
      day: "2026-12-28",
      section: "tasks",
      itemId: first.id,
      elapsed: 100,
      planned: 60000,
    },
  })
  const url = "/api/goals/link"
  const payload = { tasks: [first, second], destination: draft }
  await (await createAuthenticatedAgent(app)).post(url).send(payload).expect(409)
  await agent
    .post(url)
    .send({ ...payload, tasks: [first, first] })
    .expect(400)
  await agent
    .post(url)
    .send({ ...payload, tasks: [first, { ...second, updatedAt: "2025-01-01T00:00:00Z" }] })
    .expect(409)
  expect((await agent.get("/api/tasks")).body).toHaveLength(3)
  const { id } = (await agent.post(url).send(payload).expect(200)).body
  const goal = (await agent.get("/api/goals")).body[0]
  expect(goal.milestones).toMatchObject([
    { id: first.id, dueDate: "2026-12-29", description: "Notes", priority: "high" },
    { id: second.id },
  ])
  expect(await db.matrixEntry.findFirst({ where: { userId } })).toMatchObject({
    kind: "milestone",
    goalId: id,
    taskId: null,
    zone: 1,
  })
  expect(await db.pomodoroSession.findFirst({ where: { userId } })).toMatchObject({
    section: "goals",
    itemId: id,
    stepId: first.id,
  })
  await agent.post(url).send(payload).expect(409)
  await agent
    .post(url)
    .send({ tasks: [third], destination: { id, updatedAt: goal.updatedAt } })
    .expect(200)
  expect((await agent.get("/api/tasks")).body).toHaveLength(0)
  expect((await agent.get("/api/goals")).body[0].milestones).toHaveLength(3)
})
