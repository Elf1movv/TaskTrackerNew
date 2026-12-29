// Run after vite build: node scripts/qa/offline-shell.mjs [output directory].
// Use the built worker and files. Only CacheStorage and browser events are simulated.
import assert from "node:assert/strict"
import { readFileSync, readdirSync, lstatSync } from "node:fs"
import path from "node:path"
import { runInNewContext } from "node:vm"

const root = path.resolve(process.argv[2] ?? "dist")
const origin = "https://offline.test"
function file(url) {
  assert.match(url, /^\/[\w./-]+$/)
  let current = root
  for (const part of url.slice(1).split("/")) {
    assert(part && part !== "." && part !== "..")
    current = path.join(current, part)
    assert(!lstatSync(current).isSymbolicLink())
  }
  return current
}
const worker = readFileSync(file("/sw.js"), "utf8")
const html = readFileSync(file("/index.html"), "utf8")
const storage = new Map()

function start(online) {
  const handlers = new Map()
  async function fetch(input) {
    if (!online) throw new TypeError("Network unavailable")
    if (typeof input !== "string" && input.mode === "navigate")
      return new Response(html, { headers: { "Content-Type": "text/html" } })
    return new Response(readFileSync(file(typeof input === "string" ? input : new URL(input.url).pathname)))
  }
  function open(name) {
    if (!storage.has(name)) storage.set(name, new Map())
    const entries = storage.get(name)
    return {
      async addAll(urls) {
        const responses = await Promise.all(urls.map(fetch))
        urls.forEach((url, i) => entries.set(url, responses[i]))
      },
      async put(url, res) {
        entries.set(url, res)
      },
      async match(url) {
        return entries.get(url)?.clone()
      },
      async keys() {
        return [...entries.keys()].map(url => new URL(url, origin)).map(url => ({ url: url.href }))
      },
      async delete(url) {
        return entries.delete(url)
      },
    }
  }
  const caches = {
    async open(name) {
      return open(name)
    },
    async keys() {
      return [...storage.keys()]
    },
    async delete(name) {
      return storage.delete(name)
    },
    async match(url) {
      for (const entries of storage.values()) if (entries.has(url)) return entries.get(url).clone()
    },
  }
  const self = {
    addEventListener: (type, fn) => handlers.set(type, fn),
    skipWaiting() {},
    clients: { claim() {} },
  }
  runInNewContext(worker, { self, location: { origin }, fetch, caches, URL, Response })
  return async function dispatch(type, url, mode = "same-origin", method = "GET") {
    const pending = []
    let response
    handlers.get(type)({
      request: { url: origin + url, mode, method },
      waitUntil: promise => pending.push(promise),
      respondWith: promise => {
        response = promise
      },
    })
    const result = await response
    await Promise.all(pending)
    return result
  }
}

const install = start(true)
await install("install")
await install("activate")
const cold = start(false)
assert.equal(
  await (await cold("fetch", "/tasks", "navigate")).text(),
  readFileSync(file("/offline.html"), "utf8"),
)
await install("fetch", "/today", "navigate")

// Restart without the original worker's listeners, module state or network.
const offline = start(false)
for (const route of ["/tasks", "/today"]) {
  assert.equal(await (await offline("fetch", route, "navigate")).text(), html)
}
const files = readdirSync(file("/assets")).filter(name => /\.(js|css|woff2)$/.test(name))
assert(files.some(name => name.endsWith(".js")))
const roots = Array.from(html.matchAll(/(?:src|href)="(\/[^"]+)"/g), m => m[1]).filter(
  url => !url.startsWith("/assets/"),
)
assert(roots.includes("/splash.js"))
for (const url of [...roots, ...files.map(name => "/assets/" + name)]) {
  const response = await offline("fetch", url)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync(file(url)), url)
}
assert.equal(await offline("fetch", "/api/tasks"), undefined)
assert.equal(await offline("fetch", "/api/tasks/queued", "same-origin", "PUT"), undefined)
console.log("Offline shell OK:", files.length, "assets,", roots.length, "root files")
