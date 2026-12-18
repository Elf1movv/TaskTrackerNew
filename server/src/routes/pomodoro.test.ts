import { it, expect } from "vitest"
import request from "supertest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"
import { apply, initial, settle, type Session } from "../lib/pomodoro.js"
import { db } from "../db.js"

const app = createApp()
const url = "/api/pomodoro"
const custom = { name: "Study", work: 10, break: 2, cycles: 3, quotes: true, autoWork: true, autoBreak: true }
const link = { section: "tasks" as const, itemId: "task" }
async function login() {
  const agent = await createAuthenticatedAgent(app)
  const id = (await agent.get("/api/auth/get-session")).body.user.id
  agent.set("X-Pomodoro-User", id)
  return { agent, id }
}
it("keeps settings in one account and rejects stale commands from another device", async () => {
  expect((await request(app).get(url)).status).toBe(401)
  const { agent, id } = await login()
  const other = await login()
  const saved = await agent
    .post(url)
    .send({ version: 0, command: { type: "save", scenario: custom } })
    .expect(200)
  expect(saved.body.state.custom[0].name).toBe("Study")
  expect((await other.agent.get(url)).body.state.custom).toHaveLength(0)
  await other.agent.get(url).set("X-Pomodoro-User", id).expect(403)
  const task = await db.task.create({
    data: { title: "Read", userId: id, category: "Study", priority: "medium", order: 0 },
  })
  const start = {
    version: 1,
    command: { type: "start", ...link, itemId: task.id, scenario: saved.body.state.selected },
  }
  const results = await Promise.all([agent.post(url).send(start), agent.post(url).send(start)])
  expect(results.map(r => r.status).sort()).toEqual([200, 409])
  const current = await agent.get(url).expect(200)
  expect(current.body.state.timer.planned).toBe(600000)
  await agent.get(url + "?version=2").expect(204)
  await agent
    .post(url)
    .send({ version: 2, command: { type: "pause" } })
    .expect(200)
  await agent
    .post(url)
    .send({ version: 3, command: { type: "resume" } })
    .expect(200)
  await agent
    .post(url)
    .send({ version: 4, command: { type: "stop" } })
    .expect(200)
  expect(await db.pomodoroSession.count({ where: { userId: id } })).toBe(1)
  await agent
    .post(url)
    .send({ version: 5, command: { type: "save", scenario: { ...custom, work: 0 } } })
    .expect(400)
})
it("imports once per legacy id and protects history and account preferences", async () => {
  const { agent } = await login()
  const other = await login()
  const command = {
    type: "import",
    sound: false,
    rows: [{ ...link, id: "old", day: "2026-12-17", elapsed: 19000 }],
  }
  await agent.post(url).send({ version: 0, command }).expect(200)
  await agent
    .post(url)
    .send({ version: 1, command: { ...command, sound: true } })
    .expect(200)
  expect((await agent.get(url)).body.state.sound).toBe(false)
  const history = url + "/history?from=2026-12-01&to=2026-12-31"
  expect((await agent.get(history)).body).toHaveLength(1)
  expect((await other.agent.get(history)).body).toHaveLength(0)
})
it("settles missed deadlines without a trailing break or duplicate work", () => {
  const s = initial(),
    rows: Session[] = []
  apply(s, { type: "save", scenario: custom }, 0, "UTC", rows, true)
  apply(s, { type: "start", scenario: s.selected, ...link }, 0, "UTC", rows, false)
  settle(s, 600000, rows)
  expect(s.timer?.rest).toBe(true)
  settle(s, 720000, rows)
  expect(s.timer?.cycle).toBe(2)
  settle(s, 3600000, rows)
  settle(s, 3900000, rows)
  expect(s.timer).toMatchObject({ cycle: 3, rest: false, waiting: true })
  expect(rows.map(r => r.elapsed)).toEqual([600000, 600000, 600000])
})
it("waits for manual transitions and counts only work before a paused stop", () => {
  const s = initial(),
    rows: Session[] = []
  apply(s, { type: "save", scenario: { ...custom, autoBreak: false, autoWork: false } }, 0, "UTC", rows, true)
  apply(s, { type: "start", scenario: s.selected, ...link }, 0, "UTC", rows, false)
  settle(s, 650000, rows)
  expect(s.timer?.waiting).toBe(true)
  apply(s, { type: "next" }, 700000, "UTC", rows, false)
  apply(s, { type: "next" }, 710000, "UTC", rows, false)
  apply(s, { type: "pause" }, 730000, "UTC", rows, false)
  apply(s, { type: "stop" }, 900000, "UTC", rows, false)
  expect(rows.map(r => r.elapsed)).toEqual([600000, 20000])
})

it("authorizes nested links, syncs recents and keeps one history row per work interval", async () => {
  const { agent, id } = await login()
  const other = await login()
  const goal = await db.goal.create({
    data: {
      userId: id,
      title: "Study",
      color: "#123456",
      description: "",
      progress: 0,
      order: 0,
      milestones: [],
      subgoals: [
        {
          id: "s",
          title: "Read",
          milestones: [
            { id: "p", title: "Step", completed: false },
            { id: "x", title: "Done", completed: true },
          ],
        },
      ],
    },
  })
  const picked = { section: "goals", itemId: goal.id, subgoalId: "s", stepId: "p" }
  const start = { type: "start", ...picked, scenario: "classic" }
  await other.agent.post(url).send({ version: 0, command: start }).expect(400)
  for (const change of [{ stepId: "x" }, { subgoalId: "missing" }, { section: "tasks" }])
    await agent
      .post(url)
      .send({ version: 0, command: { ...start, ...change } })
      .expect(400)
  await agent.post(url).send({ version: 0, command: start }).expect(200)
  const snapshot = (await agent.get(url)).body.state
  expect(snapshot.recent).toEqual([picked])
  expect(snapshot.timer).toMatchObject(picked)
  await agent
    .post(url)
    .send({ version: 1, command: { type: "stop" } })
    .expect(200)
  const day = new Date().toISOString().slice(0, 10)
  const rows = await agent.get(url + "/history?from=" + day + "&to=" + day).expect(200)
  expect(rows.body).toHaveLength(1)
  expect(rows.body[0]).toMatchObject(picked)
})

it("keeps three distinct recent starts and carries step IDs through breaks", () => {
  const state = initial(),
    rows: Session[] = []
  for (const itemId of ["a", "b", "a", "c", "d", ""]) {
    apply(state, { type: "start", section: "tasks", itemId, scenario: "classic" }, 0, "UTC", rows, false)
    apply(state, { type: "stop" }, 0, "UTC", rows, false)
  }
  expect(state.recent?.map(r => r.itemId)).toEqual(["d", "c", "a"])
  const target = { section: "goals" as const, itemId: "g", subgoalId: "s", stepId: "p" }
  apply(state, { type: "start", ...target, scenario: "classic" }, 0, "UTC", rows, false)
  settle(state, 1800000, rows)
  apply(state, { type: "next" }, 1800000, "UTC", rows, false)
  expect(state.timer).toMatchObject({ ...target, cycle: 2 })
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject(target)
})
