import test from "node:test"
import assert from "node:assert/strict"
import { gzipSync } from "node:zlib"
import { ageBinary, deliver, readArchive } from "../telegram-backup.mjs"

const options = { chatId: 123, recipient: "age1" + "a".repeat(58) }
const archive = gzipSync("-- PostgreSQL database dump\nSELECT 1;\n-- PostgreSQL database dump complete\n")
const mockCipher = Buffer.from("age-encryption.org/v1\nmock-ciphertext")
test("uploads the encrypted file to the designated private chat", async () => {
  const calls = []
  await deliver(
    options,
    archive,
    "fixture.sql.gz",
    async (method, fields) => {
      calls.push(method)
      assert.equal(fields.chat_id, "123")
      const chat = { type: "private", id: 123 }
      if (method === "getChat") return chat
      assert.equal(fields.document.name, "fixture.sql.gz.age")
      assert.deepEqual(Buffer.from(await fields.document.arrayBuffer()), mockCipher)
      assert.match(fields.caption, /SHA-256 [a-f0-9]{64}/)
      return { chat, document: { file_size: mockCipher.length } }
    },
    () => mockCipher,
  )
  assert.deepEqual(calls, ["getChat", "sendDocument"])
})
test("never uploads to another account, group or channel", async () => {
  for (const chat of [
    { id: 321, type: "private" },
    { id: 123, type: "group" },
    { id: 123, type: "channel" },
  ]) {
    const calls = []
    await assert.rejects(
      deliver(
        options,
        archive,
        "fixture",
        async method => {
          calls.push(method)
          return chat
        },
        () => mockCipher,
      ),
      /Unexpected recipient/,
    )
    assert.deepEqual(calls, ["getChat"])
  }
})
test("rejects incomplete archives, plaintext, missing keys and non-private IDs before network access", async () => {
  let calls = 0
  const call = async () => {
    calls++
  }
  for (const input of [Buffer.alloc(0), archive.subarray(0, -5), gzipSync("incomplete"), archive])
    await assert.rejects(deliver(options, input, "fixture", call, b => b))
  for (const config of [
    { ...options, chatId: -1 },
    { ...options, recipient: "" },
  ])
    await assert.rejects(deliver(config, archive, "fixture", call, () => mockCipher))
  assert.equal(calls, 0)
  assert.throws(() => readArchive("other.sql.gz"), /Unexpected backup path/)
})
test("a missing delivery acknowledgement fails the job", async () => {
  await assert.rejects(
    deliver(
      options,
      archive,
      "fixture",
      async method => (method === "getChat" ? { type: "private", id: 123 } : {}),
      () => mockCipher,
    ),
    /Delivery unconfirmed/,
  )
})

test("accepts the age 1.4 recipient format before mocked encryption and rejects malformed addresses", async () => {
  assert.equal(ageBinary, "/home/deploy/mytracker-age-v1.4.0/age")
  const recipient = "age1pq1" + "q".repeat(1952)
  const chat = { type: "private", id: options.chatId }
  let encrypted = false
  await deliver({ ...options, recipient }, archive, "fixture", async method => {
    assert.equal(encrypted, true)
    return method === "getChat" ? chat : { chat, document: { file_size: mockCipher.length } }
  }, (data, address) => {
    assert.equal(address, recipient)
    assert.equal(data, archive)
    encrypted = true
    return mockCipher
  })
  for (const invalid of [recipient.slice(1), recipient.slice(0, -1), recipient + "q",
    recipient.slice(0, -1) + "b", "age1pq1" + "q".repeat(55), recipient + "\n", "AGE-SECRET-KEY-TEST"]) {
    await assert.rejects(deliver({ ...options, recipient: invalid }, archive, "fixture",
      assert.fail, assert.fail), /invalid age public key/)
  }
})
