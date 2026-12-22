// Only on a disposable Linux runner with PostgreSQL tools, age and Node 22+.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { gzipSync, gunzipSync } from "node:zlib"
import { ageBinary, deliver } from "../telegram-backup.mjs"

assert(process.platform === "linux" && process.getuid() !== 0)
process.umask(0o077)
const root = mkdtempSync("/tmp/control-")
const env = { PATH: process.env.PATH, HOME: root, PGHOST: root, PGPORT: "5432", LC_ALL: "C" }
function run(bin, args, input) {
  return execFileSync(bin, args, { cwd: root, env, input, stdio: ["pipe", "pipe", "pipe"] })
}
function sql(db, input) {
  return run("psql", ["-XAt", "-v", "ON_ERROR_STOP=1", "-d", db], input)
}
const query = "SELECT p.id,p.label,t.id,t.pid,t.due FROM parent p FULL JOIN task t ON p.id=t.pid ORDER BY p.id,t.id;"
let started = false
try {
  run("initdb", ["-D", "data", "--auth-local=trust", "--auth-host=reject"])
  run("pg_ctl", ["-D", "data", "-l", "pg.log", "-o", "-c listen_addresses='' -k " + root, "-w", "start"])
  started = true
  for (const name of ["fixture", "restored"]) run("createdb", [name])
  sql("fixture", `
    CREATE TABLE parent(id int PRIMARY KEY,label text);
    CREATE TABLE task(id int PRIMARY KEY,pid int REFERENCES parent,due timestamptz);
    INSERT INTO parent VALUES (1,'alpha'),(2,'beta');
    INSERT INTO task VALUES (3,1,'2026-12-22 10:00+03'),(4,2,NULL);
  `)
  const expected = sql("fixture", query)
  const start = Date.now()
  const dump = gzipSync(run("pg_dump", ["--no-owner", "--no-privileges", "fixture"]))
  for (const key of ["key", "wrong"]) run("age-keygen", ["-o", key])
  const recipient = run("age-keygen", ["-y", "key"]).toString().trim()
  assert.equal(recipient.startsWith("age1pq1") && recipient.length === 1959, true)
  const chat = { type: "private", id: 1 }
  let uploaded
  async function transport(method, fields) {
    assert.equal(fields.chat_id, "1")
    if (method === "getChat") return chat
    assert.equal(method, "sendDocument")
    uploaded = Buffer.from(await fields.document.arrayBuffer())
    return { chat, document: { file_size: uploaded.length } }
  }
  const opts = { chatId: 1, recipient }
  const badRecipient = recipient.slice(0, -1) + (recipient.endsWith("q") ? "p" : "q")
  await assert.rejects(deliver({ ...opts, recipient: badRecipient }, dump, "fixture.sql.gz", assert.fail),
    /age encryption failed/)
  await deliver(opts, dump, "fixture.sql.gz", transport)
  const decrypt = (key, bytes) => run(ageBinary, ["-d", "-i", key], bytes)
  const damaged = Buffer.from(uploaded)
  damaged[damaged.length - 1] ^= 1
  assert.throws(() => decrypt("wrong", uploaded))
  assert.throws(() => decrypt("key", damaged))
  const restore = Date.now()
  const data = decrypt("key", uploaded)
  assert.deepEqual(data, dump)
  sql("restored", gunzipSync(data))
  assert.deepEqual(sql("restored", query), expected)
  assert.throws(() => sql("restored", "INSERT INTO task VALUES (5,999,NULL)"), /foreign key/)
  console.log({ ageMs: restore - start, restoreMs: Date.now() - restore })
  await assert.rejects(deliver(opts, dump, "test", transport, () => Buffer.alloc(49000001)), /oversized/)
  await assert.rejects(deliver(opts, dump, "test", async () => { throw Error("offline") }), /offline/)
  console.log("Synthetic restore and rejection checks passed, Telegram simulated")
} finally {
  if (started) run("pg_ctl", ["-D", "data", "-m", "fast", "-w", "stop"])
  rmSync(root, { recursive: true })
}