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

it.each(["tasks", "notes"])("merges independent %s edits and requires review of overlapping fields", async kind => {
  const { agent, userId } = await setup()
  const id = crypto.randomUUID()
  const path = "/api/" + kind + "/queued"
  const base = { title: "Original", description: null,
    ...(kind === "tasks" ? { priority: "medium", category: "Work", dueDate: "2026-12-24" } : {}) }
  const item = { ...base, id, completed: false, ...(kind === "tasks" ? { completedAt: null } : { archivedAt: null }) }
  const occurredAt = new Date().toISOString()
  await agent.post(path).set("X-Collection-Owner", userId).send({ operationId: id, occurredAt, item }).expect(201)
  const send = (body: object) => agent.put(path).set("X-Collection-Owner", userId).send(body)
  const edit = { id, occurredAt, operationId: crypto.randomUUID(), base, local: { ...base, title: "Desktop" } }
  const other = await createAuthenticatedAgent(app)
  await other.put(path).set("X-Collection-Owner", userId).send(edit).expect(403)
  await send({ ...edit, local: { ...base, completed: true } }).expect(400)
  const pair = await Promise.all([send(edit).expect(200), send(edit).expect(200)])
  expect(pair.map(r => r.body.replay).sort()).toEqual([false, true])
  await send({ ...edit, local: base }).expect(409)
  const local = { ...base, description: "Phone", ...(kind === "tasks" ? { dueDate: null } : {}) }
  await send({ ...edit, operationId: crypto.randomUUID(), local }).expect(200)
  const read = () => kind === "tasks" ? db.task.findUnique({ where: { id } }) : db.note.findUnique({ where: { id } })
  expect(await read()).toMatchObject({ ...local, title: "Desktop" })
  const collision = { ...edit, operationId: crypto.randomUUID(), local: { ...base, title: "Phone" } }
  const conflict = await send(collision).expect(409)
  expect(conflict.body.conflicts).toEqual(["title"])
  expect(conflict.body.current).toEqual({ ...local, title: "Desktop" })
  const newer = { ...local, title: "Desktop again" }
  await send({ ...edit, operationId: crypto.randomUUID(), base: conflict.body.current, local: newer }).expect(200)
  const reviewed = { ...collision, operationId: crypto.randomUUID(), base: conflict.body.current,
    local: { ...conflict.body.current, title: "Phone" } }
  const again = await send(reviewed).expect(409)
  expect(again.body.current).toEqual(newer)
  expect(again.body.conflicts).toEqual(["title"])
  expect(await read()).toMatchObject(newer)
  await send({ ...reviewed, operationId: crypto.randomUUID(), base: again.body.current }).expect(200)
  expect(await read()).toMatchObject({ ...local, title: "Phone" })
  await agent.delete("/api/" + kind + "/" + id).expect(204)
  await send(edit).expect(200)
  await send({ ...edit, operationId: crypto.randomUUID() }).expect(404)
  expect(await read()).toBeNull()
})

it.each(["tasks", "notes"])("protects changed %s and acknowledges duplicate and already completed deletes", async kind => {
  const { agent, userId } = await setup()
  const other = await setup()
  const id = crypto.randomUUID()
  const path = "/api/" + kind + "/queued/delete"
  const first = new Date(Date.now() - 3000)
  const data = { id, userId, title: "Original", description: null, updatedAt: first, order: 0 }
  const insert = () => kind === "tasks"
    ? db.task.create({ data: { ...data, category: "Work", priority: "low", completed: false } })
    : db.note.create({ data })
  const read = () => kind === "tasks" ? db.task.findUnique({ where: { id } }) : db.note.findUnique({ where: { id } })
  await insert()
  const body = { id, operationId: crypto.randomUUID(), occurredAt: new Date().toISOString(), expectedUpdatedAt: first.toISOString() }
  const send = (payload: object) => agent.post(path).set("X-Collection-Owner", userId).send(payload)
  await request(app).post(path).send(body).expect(401)
  await other.agent.post(path).set("X-Collection-Owner", userId).send(body).expect(403)
  const absent = await other.agent.post(path).set("X-Collection-Owner", other.userId).send(body).expect(200)
  expect(absent.body.current).toBeUndefined()
  await send({ ...body, force: true }).expect(400)
  await send({ ...body, occurredAt: new Date(0).toISOString() }).expect(422)
  expect((await read())?.title).toBe("Original")
  const before = (await agent.get("/api/sync").expect(200)).body.versions
  for (const title of ["Changed", "Changed again"]) {
    const patch = { title, updatedAt: new Date(Date.parse(body.expectedUpdatedAt) + 1000) }
    if (kind === "tasks") await db.task.update({ where: { id }, data: patch })
    else await db.note.update({ where: { id }, data: patch })
    const conflict = await send(body).expect(409)
    expect(conflict.body.current).toEqual({ title, description: null, updatedAt: patch.updatedAt.toISOString() })
    expect((await read())?.title).toBe(title)
    body.operationId = crypto.randomUUID()
    body.expectedUpdatedAt = conflict.body.current.updatedAt
  }
  expect((await agent.get("/api/sync").expect(200)).body.versions).toEqual(before)
  const pair = await Promise.all([send(body).expect(200), send(body).expect(200)])
  const after = (await agent.get("/api/sync").expect(200)).body.versions
  if (kind === "tasks") expect(after.matrix).toBeGreaterThan(before.matrix ?? 0)
  else expect(after.matrix).toBe(before.matrix)
  expect(pair.map(r => r.body.replay).sort()).toEqual([false, true])
  expect(await read()).toBeNull()
  const missing = { ...body, operationId: crypto.randomUUID(), expectedUpdatedAt: first.toISOString() }
  await send(missing).expect(200)
  await insert()
  await send(missing).expect(200)
  await send(body).expect(200)
  await send({ ...body, expectedUpdatedAt: first.toISOString() }).expect(409)
  expect((await read())?.title).toBe("Original")
})

it.each(["tasks", "notes"])("reorders only visible %s slots with replay and conflict checks", async kind => {
  const { agent, userId } = await setup()
  const other = await setup()
  const path = "/api/" + kind + "/queued/order"
  const [a, hidden, b, added, c, excluded] = Array.from({ length: 6 }, () => crypto.randomUUID())
  const data = [a, hidden, b, added, c, excluded].map((id, order) => ({
    id, order, userId, title: "Record " + order, description: "original", completed: false,
  }))
  if (kind === "tasks") {
    await db.task.createMany({ data: data.map(row => ({ ...row, priority: "low",
      category: row.id === hidden ? "Other" : "Work", completed: row.id === excluded })) })
  } else {
    await db.note.createMany({ data: data.map(row => ({ ...row,
      archivedAt: row.id === hidden || row.id === excluded ? new Date() : null })) })
  }
  const read = async () => {
    const args = { where: { userId }, orderBy: { order: "asc" as const } }
    return kind === "tasks" ? db.task.findMany(args) : db.note.findMany(args)
  }
  const before = await read()
  const send = (payload: object) => agent.post(path).set("X-Collection-Owner", userId).send(payload)
  const missing = crypto.randomUUID()
  const body = { operationId: crypto.randomUUID(), occurredAt: new Date().toISOString(),
    category: kind === "tasks" ? "Work" : null, archived: false,
    base: [a, hidden, b, c, excluded, missing], local: [c, a, b, hidden, missing, excluded] }
  await agent.post(path).send(body).expect(403)
  await other.agent.post(path).set("X-Collection-Owner", userId).send(body).expect(403)
  await send({ ...body, local: [...body.local.slice(1), a] }).expect(400)
  await send({ ...body, occurredAt: new Date(0).toISOString() }).expect(422)
  const pair = await Promise.all([send(body).expect(200), send(body).expect(200)])
  expect(pair.map(r => r.body.replay).sort()).toEqual([false, true])
  const after = await read()
  expect(after.map(row => row.id)).toEqual([c, hidden, a, added, b, excluded])
  for (const row of after) expect(row.updatedAt).toEqual(before.find(old => old.id === row.id)?.updatedAt)
  const stale = { ...body, operationId: crypto.randomUUID(), base: [a, b, c], local: [b, a, c] }
  const conflict = await send(stale).expect(409)
  expect(conflict.body.current.map((row: { id: string }) => row.id)).toEqual([c, a, b])
  expect(await read()).toEqual(after)
  await send({ ...stale, base: [c, a, b], operationId: crypto.randomUUID() }).expect(200)
  await send(body).expect(200)
  await send({ ...body, local: body.base }).expect(409)
  expect((await read()).map(row => row.id)).toEqual([b, hidden, a, added, c, excluded])
})

it("replays calendar creation and merges text while reviewing a time interval as one field", async () => {
  const { agent, userId } = await setup()
  const other = await setup()
  const id = crypto.randomUUID()
  const occurredAt = new Date().toISOString()
  const schedule = { date: "2026-12-22", time: "09:00", endTime: "10:00", onHold: false, durationMinutes: 60 }
  const base = { title: "Plan", description: null, completed: false, schedule }
  const path = "/api/plans/queued"
  const create = { operationId: id, occurredAt, item: { ...base, id } }
  const post = () => agent.post(path).set("X-Collection-Owner", userId).send(create)
  const put = (body: object) => agent.put(path).set("X-Collection-Owner", userId).send(body)
  const read = () => db.calendarPlan.findUnique({ where: { id } })
  await agent.post(path).send(create).expect(403)
  await other.agent.post(path).set("X-Collection-Owner", userId).send(create).expect(403)
  const first = await post().expect(201)
  expect((await post().expect(200)).body.replay).toBe(true)
  const edit = { id, occurredAt, operationId: crypto.randomUUID(), base, local: { ...base, title: "Desktop" } }
  await put({ ...edit, occurredAt: new Date(0).toISOString() }).expect(422)
  await put({ ...edit, local: { ...base, schedule: { ...schedule, endTime: "08:00" } } }).expect(400)
  await put({ ...edit, local: { ...base, schedule: { ...schedule, onHold: true } } }).expect(400)
  await put(edit).expect(200)
  const moved = { ...schedule, date: "2026-12-23", time: "11:30", endTime: "12:15" }
  const move = { ...edit, operationId: crypto.randomUUID(), local: { ...base, schedule: moved } }
  const pair = await Promise.all([put(move).expect(200), put(move).expect(200)])
  expect(pair.map(r => r.body.replay).sort()).toEqual([false, true])
  expect(await read()).toMatchObject({ title: "Desktop", time: "11:30", endTime: "12:15", durationMinutes: 45 })
  const resize = { ...edit, operationId: crypto.randomUUID(), local: { ...base, schedule: { ...schedule, endTime: "10:20" } } }
  const conflict = await put(resize).expect(409)
  expect(conflict.body.conflicts).toEqual(["schedule"])
  expect(conflict.body.current.schedule).toEqual({ ...moved, durationMinutes: 45 })
  const held = { date: null, time: null, endTime: null, durationMinutes: 45, onHold: true }
  const current = conflict.body.current
  const result = await put({ ...edit, operationId: crypto.randomUUID(), base: current,
    local: { ...current, schedule: held } }).expect(200)
  expect(await read()).toMatchObject(held)
  const remove = (expectedUpdatedAt: string) => agent.post(path + "/delete").set("X-Collection-Owner", userId)
    .send({ id, occurredAt, operationId: crypto.randomUUID(), expectedUpdatedAt })
  expect((await remove(first.body.version).expect(409)).body.current.schedule).toEqual(held)
  await remove(result.body.version).expect(200)
  await remove(result.body.version).expect(200)
  await post().expect(200)
  await put(move).expect(200)
  await put({ ...edit, operationId: crypto.randomUUID() }).expect(404)
  expect(await read()).toBeNull()
})

it("creates a queued reminder only once and checks the account and payload", async () => {
  const { agent, userId } = await setup()
  const id = crypto.randomUUID()
  const item = { id, title: "Visit", date: "2026-12-24", time: "09:30", priority: "critical", completed: false }
  const body = { item, operationId: id, occurredAt: new Date().toISOString() }
  const post = (value = body, owner = userId) => agent.post("/api/reminders/queued")
    .set("X-Collection-Owner", owner).send(value)
  await post(body, crypto.randomUUID()).expect(403)
  await post({ ...body, item: { ...item, time: "25:00" } }).expect(400)
  await post().expect(201)
  await post().expect(200)
  await post({ ...body, item: { ...item, title: "Changed" } }).expect(409)
  expect((await agent.get("/api/reminders")).body.filter((r: { id: string }) => r.id === id))
    .toEqual([expect.objectContaining(item)])
})

it("moves a completed task between categories without overwriting independent changes", async () => {
  const { agent, userId } = await setup()
  const id = crypto.randomUUID()
  const completedAt = new Date("2026-12-22T10:00:00Z")
  const base = { title: "Original", description: null, priority: "low" as const, category: "Work", dueDate: null }
  await db.task.create({ data: {
    ...base, title: "Updated elsewhere", id, userId, order: 4, completed: true, completedAt,
  } })
  const move = (category: string) => agent.put("/api/tasks/queued").set("X-Collection-Owner", userId)
    .send({ id, base, local: { ...base, category }, occurredAt: new Date().toISOString(), operationId: crypto.randomUUID() })
  await move("Home").expect(200)
  const conflict = await move("Travel").expect(409)
  expect(conflict.body.conflicts).toEqual(["category"])
  expect(await db.task.findUniqueOrThrow({ where: { id } })).toMatchObject({
    ...base, title: "Updated elsewhere", category: "Home", order: 4, completed: true, completedAt,
  })
})
