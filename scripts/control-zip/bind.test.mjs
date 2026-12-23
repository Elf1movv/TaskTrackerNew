import test from "node:test"
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { binding } from "./bind.mjs"
import save from "./save-config.cjs"

const hex = () => randomBytes(16).toString("hex")
const input = { token: "123:" + hex(), code: hex(), zipPassword: hex() }
const chat = { type: "private", id: 101 }
const msg = { date: Math.floor(Date.now()/1000), chat, from: { id: chat.id, is_bot: false }, text: "/start " + input.code }
const cfg = { token: input.token, chatId: chat.id, zipPassword: input.zipPassword, format: "zip", enabled: false, zipEnabled: false }

test("binding only reads Telegram and excludes the code", async () => {
  const calls = []
  const call = async method => {
    calls.push(method)
    return method === "getUpdates" ? [{message: msg}] : chat
  }
  const stages = []
  assert.deepEqual(await binding(input, call, stage => stages.push(stage)), cfg)
  assert.deepEqual(stages, ["bot token format", "pairing code format", "ZIP password format", "private command", "private chat verification"])
  assert.deepEqual(calls, ["getUpdates", "getChat"])
  await assert.rejects(binding(input, method => method === "getChat" ? {...chat,id:102} : call(method)))
  await assert.rejects(binding({...input, zipPassword: input.code}, call))
})

function fake() {
  const files = new Map()
  const io = {
    mkdirSync(path, options) { assert.equal(options.mode, 0o700) },
    lstatSync(path) {
      return files.has(path) ? { isFile:()=>true, uid:1, mode:0o600, nlink:1 } :
        { isDirectory:()=>true, uid:1, mode:0o700 }
    },
    openSync(path, flags, mode) {
      assert.equal(flags, "wx")
      assert.equal(mode, 0o600)
      return path
    },
    writeFileSync(path, data) { files.set(path, data) },
    fsyncSync() {}, closeSync() {},
    linkSync(src, dest) {
      if (files.has(dest)) throw Error("exists")
      files.set(dest, files.get(src))
    },
    unlinkSync(path) { files.delete(path) },
    readFileSync(path) { return files.get(path) },
  }
  return { io, files }
}
test("exclusive save, verified readback, no overwrite or temporary file left", () => {
  const {io, files} = fake()
  save("/fixture", 1, JSON.stringify(cfg), io)
  assert.throws(() => save("/fixture", 1, JSON.stringify({...cfg, chatId: 99}), io), /exists/)
  assert.equal(files.size, 1)
  assert.deepEqual(JSON.parse(files.get("/fixture/.config/mytracker/telegram.json")), cfg)
})
test("reject enabled settings, wrong owner, links and writable directories", () => {
  const {io, files} = fake()
  for (const change of [{enabled:true}, {zipEnabled:true}, {code:hex()}])
    assert.throws(() => save("/fixture", 1, JSON.stringify({...cfg,...change}), io))
  assert.throws(() => save("/fixture", 2, JSON.stringify(cfg), io))
  for (const dir of [false,true]) {
    io.lstatSync = () => ({isDirectory:()=>dir, uid:1, mode:0o777})
    assert.throws(() => save("/fixture", 1, JSON.stringify(cfg), io))
  }
  assert.equal(files.size, 0)
})

test("trim pasted token and code only, preserve ZIP password exactly", async () => {
  const code = "Z" + hex().slice(1)
  const zipPassword = " " + hex() + " "
  const settings = { token: input.token + "\r\n", code: " " + code + "\n", zipPassword }
  const value = await binding(settings, method => method === "getUpdates" ?
    [{ message: {...msg, text: "/start " + code} }] : chat)
  assert.deepEqual(value, {...cfg, zipPassword})
})
test("identify invalid field before any API call", async () => {
  for (const [field, expected] of [["token","bot token format"], ["code","pairing code format"], ["zipPassword","ZIP password format"]]) {
    let stage, calls = 0
    await assert.rejects(binding({...input,[field]:""}, () => calls++, s => { stage = s }))
    assert.equal(stage, expected)
    assert.equal(calls, 0)
  }
})
