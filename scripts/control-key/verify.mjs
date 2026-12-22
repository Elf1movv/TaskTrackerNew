// No identities are generated in this smoke test.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { runInNewContext } from "node:vm"
const html = await readFile("control-key.html", "utf8")
const js = html.match(/<script>([\s\S]+)<\/script>/)[1]
const digest = createHash("sha256").update(js).digest("base64")
assert.ok(html.includes("script-src 'sha256-" + digest + "'"))
assert.ok(html.includes("connect-src 'none'"))
assert.doesNotMatch(html, /<(?:script|img|link|iframe)\b[^>]*(?:src|href)=/i)
const fields = Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(([,id]) =>
  [id, { removeAttribute() {}, files: [] }]))
const events = {}
const navigator = { onLine: true }
const window = { isSecureContext: true, addEventListener(name, fn) { events[name] = fn } }
const crypto = { subtle: {} }
runInNewContext(js, {
  window, navigator, crypto, document: { getElementById: id => fields[id] },
  TextEncoder, TextDecoder, URL, Blob, ReadableStream, WritableStream, TransformStream,
}, {timeout: 5000})
events.pageshow()
assert.equal(fields.fields.disabled, true)
navigator.onLine = false
events.offline()
assert.equal(fields.fields.disabled, false)
fields.pass.value = "short"
await fields.create.onclick()
assert.match(fields.status.textContent, /16/)
await fields.verify.onclick()
assert.ok(fields.result.hidden)
events.online()
assert.equal(fields.pass.value, "")
assert.ok(fields.saved.hidden)
assert.ok(fields.result.hidden)
console.log("CSP, startup, network gate, invalid inputs and reset OK")