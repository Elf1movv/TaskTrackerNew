import { expect, it } from "vitest"
import request from "supertest"
import { createApp } from "../app.js"
import { db } from "../db.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"

const app = createApp()
async function setup() {
  const agent = await createAuthenticatedAgent(app)
  const groupId = (await agent.get("/api/habit-groups")).body[0].id
  const { userId } = await db.habitGroup.findUniqueOrThrow({ where: { id: groupId } })
  const habit = await db.habit.create({ data: {
    title: "Walk", color: "blue", icon: "sun", activeDays: [1], userId, groupId, completedDates: [], order: 0,
  } })
  const command = {
    operationId: crypto.randomUUID(), completed: true, occurredAt: new Date().toISOString(),
    expectedUpdatedAt: habit.updatedAt.toISOString(), day: "2026-12-01",
  }
  const url = "/api/habits/" + habit.id + "/completion"
  const send = (value: object) => agent.put(url).set("X-Collection-Owner", userId).send(value)
  return { agent, habit, command, userId, url, send }
}

it("serializes duplicates, merges separate days and never replays over an undo", async () => {
  const { command, send, habit } = await setup()
  const pair = await Promise.all([send(command), send(command)])
  expect(pair.map(r => r.status)).toEqual([200, 200])
  expect(pair.map(r => r.body.replay).sort()).toEqual([false, true])
  const other = { ...command, day: "2026-12-02", operationId: crypto.randomUUID() }
  await send(other).expect(200)
  const read = () => db.habit.findUniqueOrThrow({ where: { id: habit.id } })
  expect((await read()).completedDates).toEqual([command.day, other.day])
  await send({ ...command, completed: false, operationId: crypto.randomUUID(),
    expectedUpdatedAt: pair[0].body.version }).expect(200)
  await send(command).expect(200)
  await send({ ...command, operationId: crypto.randomUUID() }).expect(409)
  await send({ ...command, completed: false }).expect(409)
  expect((await read()).completedDates).toEqual([other.day])
  await db.habit.delete({ where: { id: habit.id } })
  await send(command).expect(200)
  await send({ ...command, operationId: crypto.randomUUID() }).expect(404)
})

it("rejects unauthenticated, wrong-owner, invalid and expired writes", async () => {
  const { command, send, url, agent, userId } = await setup()
  await request(app).put(url).send(command).expect(401)
  await agent.put(url).send(command).expect(403)
  const other = await createAuthenticatedAgent(app)
  await other.put(url).set("X-Collection-Owner", userId).send(command).expect(403)
  await send({ ...command, day: "2026-02-30" }).expect(400)
  await send({ ...command, occurredAt: new Date(Date.now() - 31 * 86400000).toISOString() }).expect(422)
  await send(command).expect(200)
})

it("preserves task completion time on duplicate and convergent requests", async () => {
  const { userId, agent } = await setup()
  const task = await db.task.create({ data: {
    title: "test", category: "Work", priority: "medium", completed: false, order: 0, userId,
  } })
  const command = { operationId: crypto.randomUUID(), expectedUpdatedAt: task.updatedAt.toISOString(),
    occurredAt: new Date(Date.now() - 3600000).toISOString(), completed: true }
  const send = (value: object) => agent.put("/api/tasks/" + task.id + "/completion")
    .set("X-Collection-Owner", userId).send(value)
  await send(command).expect(200)
  await send(command).expect(200)
  await send({ ...command, operationId: crypto.randomUUID(), occurredAt: new Date().toISOString() }).expect(200)
  await send({ ...command, completed: false, operationId: crypto.randomUUID() }).expect(409)
  expect((await db.task.findUniqueOrThrow({ where: { id: task.id } })).completedAt?.toISOString()).toBe(command.occurredAt)
})

it.each(["tasks", "notes"])("never recreates deleted %s after losing a creation response", async kind => {
  const { userId, agent } = await setup()
  const id = crypto.randomUUID()
  const item = { id, title: "Trip", description: "Train tickets", completed: false,
    ...(kind === "tasks" ? { category: "Work", priority: "medium", completedAt: null, dueDate: "2026-12-25" } : { archivedAt: null }),
  }
  const path = "/api/" + kind + "/queued"
  const command = { operationId: id, occurredAt: new Date().toISOString(), item }
  const send = (body: object) => agent.post(path).set("X-Collection-Owner", userId).send(body)
  await agent.post(path).send(command).expect(403)
  const other = await createAuthenticatedAgent(app)
  await other.post(path).set("X-Collection-Owner", userId).send(command).expect(403)
  expect(await (kind === "tasks" ? db.task.findUnique({ where: { id } }) : db.note.findUnique({ where: { id } }))).toBeNull()
  await send({ ...command, operationId: crypto.randomUUID() }).expect(400)
  await send({ ...command, occurredAt: new Date(0).toISOString() }).expect(422)
  const responses = await Promise.all([send(command), send(command)])
  expect(responses.map(r => r.status).sort()).toEqual([200, 201])
  const where = { id, userId }
  const read = () => kind === "tasks" ? db.task.findFirst({ where }) : db.note.findFirst({ where })
  expect(await read()).toMatchObject({ title: "Trip", description: "Train tickets" })
  await send({ ...command, item: { ...item, title: "Changed" } }).expect(409)
  await agent.delete("/api/" + kind + "/" + id).expect(204)
  await send(command).expect(200)
  expect(await read()).toBeNull()
})
