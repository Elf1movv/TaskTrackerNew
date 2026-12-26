import request from "supertest"
import { expect, it } from "vitest"
import { createApp } from "../app.js"
import { createAuthenticatedAgent } from "../test-utils/auth.js"

const app = createApp()
const url = "/api/sleep"
const entry = () => ({
  id: crypto.randomUUID(),
  startAt: "2025-01-31T15:00:00.000Z",
  endAt: "2025-01-31T23:00:00.000Z",
  startZone: "Europe/Moscow",
  endZone: "Europe/Moscow",
  kind: "main",
  quality: 4,
  comment: "private",
})

it("allows exactly 20 hours and rejects one extra millisecond on create and update", async () => {
  const a = await createAuthenticatedAgent(app)
  const record = { ...entry(), endAt: "2025-02-01T11:00:00.000Z" }
  const endAt = "2025-02-01T11:00:00.001Z"
  await a
    .post(url)
    .send({ ...record, kind: "nap", endAt })
    .expect(400)
  const { body } = await a.post(url).send(record).expect(201)
  await a
    .patch(url + "/" + record.id)
    .send({ expectedUpdatedAt: body.updatedAt, patch: { endAt } })
    .expect(400)
})

it("protects sleep history and limits Today to local wake dates without comments", async () => {
  await request(app).get(url).expect(401)
  const a = await createAuthenticatedAgent(app)
  const b = await createAuthenticatedAgent(app)
  await a.post(url).set("X-Sleep-Owner", "other").send(entry()).expect(403)
  await a
    .put(url + "/goal")
    .send({ goalMinutes: 480 })
    .expect(200)
  const record = entry()
  const { body } = await a.post(url).send(record).expect(201)
  await a
    .put(url + "/goal")
    .send({ goalMinutes: 420 })
    .expect(200)
  const history = await a
    .get(url)
    .expect("Cache-Control", /no-store/)
    .expect(200)
  expect(history.body).toEqual({
    entries: [{ ...record, updatedAt: body.updatedAt, goalMinutes: 480 }],
    goalMinutes: 420,
  })
  expect((await a.get(url + "?today=2025-01-31")).body.entries).toEqual([])
  expect((await a.get(url + "?today=2025-02-01")).body.entries).toEqual([{ ...body, comment: "" }])
  expect((await a.get(url + "?today=2025-02-07&week=1")).body.entries).toEqual([{ ...body, comment: "" }])
  expect((await a.get(url + "?today=2025-02-08&week=1")).body.entries).toEqual([])
  expect((await a.get(url + "?today=2025-01-31&week=1")).body.entries).toEqual([])
  await a.get(url + "?week=1").expect(400)
  expect((await b.get(url)).body).toEqual({ entries: [], goalMinutes: null })
  await b
    .delete(url + "/" + body.id)
    .send({ expectedUpdatedAt: body.updatedAt })
    .expect(404)
})

it("serializes competing starts, refuses stale writes, accepts adjacent sleep", async () => {
  const a = await createAuthenticatedAgent(app)
  const start = () => a.post(url).send({ ...entry(), endAt: null, quality: null })
  const results = await Promise.all([start(), start()])
  expect(results.map(x => x.status).sort()).toEqual([201, 409])
  const active = results.find(x => x.status === 201)!.body
  const path = url + "/" + active.id
  const version = { expectedUpdatedAt: active.updatedAt }
  const saved = await a
    .patch(path)
    .send({ ...version, patch: { endAt: entry().endAt } })
    .expect(200)
  await a
    .patch(path)
    .send({ ...version, patch: { quality: 1 } })
    .expect(409)
  await a.delete(path).send(version).expect(409)
  await a
    .post(url)
    .send({ ...entry(), startAt: entry().endAt, endAt: null })
    .expect(201)
  await a.delete(path).send({ expectedUpdatedAt: saved.body.updatedAt }).expect(204)
})

it("rejects invalid dates, zones, scores, ownership and targets", async () => {
  const a = await createAuthenticatedAgent(app)
  for (const patch of [
    { startAt: entry().endAt },
    { startZone: "bad" },
    { quality: 8 },
    { userId: "other" },
  ]) {
    await a
      .post(url)
      .send({ ...entry(), ...patch })
      .expect(400)
  }
  await a
    .put(url + "/goal")
    .send({ goalMinutes: -1 })
    .expect(400)
})
