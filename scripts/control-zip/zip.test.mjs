import test from "node:test"
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { gzipSync } from "node:zlib"
import { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } from "@zip.js/zip.js"
import { deliver } from "../telegram-backup.mjs"
import { summary } from "./index.mjs"

const time = new Date("2026-12-23T03:00:00Z")
const opts = { chatId: 123, format: "zip", zipPassword: randomBytes(32).toString("hex") }
const sql = Buffer.from("-- PostgreSQL database dump\n" +
  ["user", "Task", "Habit", "Reminder"].map(name =>
    'COPY public."' + name + '" (name, "createdAt") FROM stdin;\n' +
    ["21 20:59:59", "21 21:00:00", "22 20:59:59.999", "22 21:00:00"].map(date =>
      "private-marker\t2026-12-" + date + "\n").join("") + "\\.\n").join("") +
  "-- PostgreSQL database dump complete\n")
const data = gzipSync(sql)
const chat = { type: "private", id: 123 }

test("ZIP restores both entries, protects both, reports Moscow boundaries only", async () => {
  let sent = 0
  await deliver(opts, data, "fixture.sql.gz", async (method, fields) => {
    if (method === "getChat") return chat
    assert.equal(method, "sendDocument")
    sent++
    const { document, caption } = fields
    assert.equal(document.name, "MyTracker_2026-12-23T06-00-00.zip")
    assert.equal(caption.match(/4 · \+2/g).length, 4)
    assert.match(caption, /22\.12\.2026/)
    assert.ok(!caption.includes(opts.zipPassword) && !caption.includes("private-marker"))
    const bytes = Buffer.from(await document.arrayBuffer())
    assert.ok(!bytes.includes(data) && !bytes.includes("Пользователи"))
    const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false })
    const entries = await reader.getEntries()
    assert.deepEqual(entries.map(e => e.filename), ["backup.sql.gz", "summary.txt"])
    for (const entry of entries) {
      assert.ok(entry.encrypted && !entry.zipCrypto)
      const read = password => entry.getData(new Uint8ArrayWriter(), { password, checkSignature: true })
      await assert.rejects(read("wrong"))
      const restored = Buffer.from(await read(opts.zipPassword))
      if (entry.filename === "backup.sql.gz") assert.deepEqual(restored, data)
      else {
        assert.match(restored.toString(), /Задачи: 4 · \+2/)
        assert.ok(!restored.includes("private-marker"))
      }
    }
    await reader.close()
    return { chat, document: { file_size: bytes.length } }
  }, undefined, time)
  assert.equal(sent, 1)
})

test("missing and broken COPY blocks never give bogus totals", () => {
  assert.throws(() => summary(Buffer.from("SELECT 1"), time))
  assert.throws(() => summary(Buffer.from(sql.toString().replace("createdAt", "unknown")), time))
  assert.throws(() => summary(Buffer.from(sql.toString().replace("\\.", "")), time))
})
test("bad ZIP settings cannot reach Telegram or silently fall back", async () => {
  let calls = 0
  for (const bad of [{zipPassword: "short"}, {format: "other"}, {chatId: -1}]) {
    await assert.rejects(deliver({...opts, ...bad}, data, "fixture.sql.gz", () => calls++))
  }
  assert.equal(calls, 0)
})

test("test delivery and unknown schema have distinct captions without invented counts", async () => {
  const sample = gzipSync("-- PostgreSQL database dump\nSELECT 1;\n-- PostgreSQL database dump complete\n")
  for (const [name, pattern] of [["mytracker-test.sql.gz", /Тест SELECT 1/], ["other.sql.gz", /Сводка недоступна/]]) {
    let calls = 0
    await deliver(opts, sample, name, async (method, fields) => {
      if (method === "getChat") return chat
      calls++
      assert.match(fields.caption, pattern)
      assert.doesNotMatch(fields.caption, /Пользователи/)
      return { chat, document: { file_size: fields.document.size } }
    })
    assert.equal(calls, 1)
  }
})
