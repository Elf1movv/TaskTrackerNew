import test from "node:test"
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { gzipSync, gunzipSync } from "node:zlib"
import { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } from "@zip.js/zip.js"
import { deliver, probeZip } from "../telegram-backup.mjs"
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

test("private probe sends only SELECT 1 and never persists a binding", async () => {
  const code = randomBytes(16).toString("hex")
  const message = { text: "/start " + code, chat, from: { id: chat.id, is_bot: false }, date: time.getTime()/1000 }
  const settings = { code, zipPassword: opts.zipPassword }
  for (const messages of [[], [message,message], ...[
    {date: message.date - 600}, {date: message.date + 1}, {text: "/start"},
    {chat: {...chat, type: "group"}}, {from: {id: 456, is_bot: false}},
    {from: {id: chat.id, is_bot: true}}, {forward_origin: {}},
  ].map(change => [{...message, ...change}])]) {
    const calls = []
    await assert.rejects(probeZip(settings, async method => {
      calls.push(method)
      return messages.map(message => ({message}))
    }, +time))
    assert.deepEqual(calls, ["getUpdates"])
  }
  const calls = []
  await probeZip(settings, async (method, fields) => {
    calls.push(method)
    if (method === "getUpdates") return [{message: {...message, text: " /start  " + code + "\n"}}]
    if (method === "getChat") return chat
    assert.match(fields.caption, /Тест SELECT 1/)
    assert.ok(!fields.caption.includes(code))
    assert.match(fields.document.name, /^MyTracker_TEST_/)
    const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(await fields.document.arrayBuffer())), { useWebWorkers: false })
    const [backup] = await reader.getEntries()
    const content = await backup.getData(new Uint8ArrayWriter(), {password: settings.zipPassword, checkSignature: true})
    assert.equal(gunzipSync(content).toString(), "-- PostgreSQL database dump\nSELECT 1;\n-- PostgreSQL database dump complete\n")
    await reader.close()
    return {chat, document: {file_size: fields.document.size}}
  }, +time)
  assert.deepEqual(calls, ["getUpdates", "getChat", "sendDocument"])
})

test("pairing diagnostics are fixed strings and never reach delivery", async () => {
  const code = randomBytes(16).toString("hex")
  const msg = { text: "/start " + code, chat, from: { id: chat.id, is_bot: false }, date: +time / 1000 }
  for (const [messages, reason] of [
    [[], "no pending updates"],
    [[{...msg, text: msg.text + " extra"}], "no matching direct private command"],
    [[{...msg, date: msg.date - 600}], "command outside time window"],
    [[msg, msg], "duplicate recent commands"],
  ]) {
    await assert.rejects(probeZip({ code, zipPassword: opts.zipPassword }, async method => {
      assert.equal(method, "getUpdates")
      return messages.map(message => ({message}))
    }, +time), { message: "Pairing: " + reason + "." })
  }
})

test("latest scheduled SQL snapshot excludes incomplete filenames", async () => {
  const { latest } = await import("./daily.mjs")
  const name = "tasktracker_2026-12-23_03-00-00.sql.gz"
  assert.equal(latest([name, name + ".tmp", "tasktracker_2026-12-22_03-00-00.sql.gz"]), name)
  assert.equal(latest(["../" + name, "other.sql.gz"]), undefined)
})
