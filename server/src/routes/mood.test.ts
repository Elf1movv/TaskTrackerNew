import request from "supertest"
import { expect, it } from "vitest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"

const app = createApp()
const url = "/api/mood"
const entry = () => ({
  id: crypto.randomUUID(),
  recordedAt: "2025-01-31T23:00:00.000Z",
  timeZone: "Europe/Moscow",
  score: 4,
  factors: ["sleep", "work"],
  comment: "private",
})

it("scopes mood history and redacts comments on the local day in Today", async () => {
  await request(app).get(url).expect(401)
  const a = await createAuthenticatedAgent(app)
  const b = await createAuthenticatedAgent(app)
  const record = entry()
  await a.post(url).set("X-Mood-Owner", "other").send(record).expect(403)
  const { body } = await a.post(url).send(record).expect(201)
  expect(body).toEqual({ ...record, updatedAt: expect.any(String) })
  await a
    .get(url)
    .expect("Cache-Control", /no-store/)
    .expect(200, { entries: [body] })
  await a.get(url + "?today=2025-01-31").expect(200, { entries: [] })
  await a.get(url + "?today=2025-02-01").expect(200, { entries: [{ ...body, comment: "" }] })
  await b.get(url).expect(200, { entries: [] })
  await b.post(url).send(record).expect(409)
  const version = { expectedUpdatedAt: body.updatedAt }
  await b
    .patch(url + "/" + body.id)
    .send({ ...version, patch: { score: 3 } })
    .expect(404)
  await b
    .delete(url + "/" + body.id)
    .send(version)
    .expect(404)
})

it("accepts concurrent retries exactly once and distinct check-ins at the same instant", async () => {
  const agent = await createAuthenticatedAgent(app)
  const record = entry()
  const save = () => agent.post(url).send(record)
  const results = await Promise.all([save(), save()])
  expect(results.map(r => r.status).sort()).toEqual([200, 201])
  expect(results[0].body).toEqual(results[1].body)
  await agent
    .post(url)
    .send({ ...record, score: 1 })
    .expect(409)
  await agent
    .post(url)
    .send({ ...entry(), factors: [] })
    .expect(201)
  expect((await agent.get(url)).body.entries).toHaveLength(2)
})

it("checks versions before updating and deleting a mood entry", async () => {
  const agent = await createAuthenticatedAgent(app)
  const { body } = await agent.post(url).send(entry()).expect(201)
  const path = url + "/" + body.id
  const version = { expectedUpdatedAt: body.updatedAt }
  const edit = { ...version, patch: { score: 2, factors: [] } }
  const saved = await agent.patch(path).send(edit).expect(200)
  expect(saved.body).toMatchObject(edit.patch)
  await agent.patch(path).send(edit).expect(409)
  await agent.delete(path).send(version).expect(409)
  await agent.delete(path).send({ expectedUpdatedAt: saved.body.updatedAt }).expect(204)
  await agent.get(url).expect(200, { entries: [] })
})

it("rejects malformed check-ins and filters", async () => {
  const agent = await createAuthenticatedAgent(app)
  for (const change of [
    { score: 0 },
    { score: 6 },
    { score: 1.5 },
    { timeZone: "bad" },
    { recordedAt: "2099-01-01T00:00:00Z" },
    { comment: "a".repeat(2001) },
    { factors: ["work", "work"] },
    { factors: ["other"] },
    { userId: "other" },
  ]) {
    await agent
      .post(url)
      .send({ ...entry(), ...change })
      .expect(400)
  }
  await agent.get(url + "?today=2025-02-29").expect(400)
})
