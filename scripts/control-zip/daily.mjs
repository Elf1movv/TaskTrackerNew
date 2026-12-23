import { lstatSync, realpathSync, readdirSync, writeFileSync, renameSync, readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { config, deliver, readArchive, telegram } from "../telegram-backup.mjs"

const folder = "/home/deploy/backups"
const state = "/home/deploy/mytracker-control-zip-v1/last-delivery"
export function latest(files) {
  return files.filter(f => /^tasktracker_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.sql\.gz$/.test(f)).sort().at(-1)
}

export async function sendLatest(initial) {
  const options = config()
  if (options.enabled !== true || options.zipEnabled !== true || options.format !== "zip") throw Error()
  if (realpathSync(folder) !== folder) throw Error()
  const name = latest(readdirSync(folder))
  if (!name) throw Error()
  const path = folder + "/" + name
  const before = lstatSync(path)
  const time = before.mtime
  const data = readArchive(path, Date.now(), initial)
  const after = lstatSync(path)
  if (before.ino !== after.ino || before.mtimeMs !== after.mtimeMs || after.size !== data.length) throw Error()
  let previous
  try {
    if (!lstatSync(state).isFile()) throw Error()
    previous = readFileSync(state, "utf8")
  } catch (e) { if (e.code !== "ENOENT") throw e }
  if (previous === name) return "already delivered"
  if (initial && previous) throw Error()
  const result = await deliver(options, data, name,
    (method, fields) => telegram(options.token, method, fields), undefined, time)
  writeFileSync(state + ".new", name, {mode:0o600, flag:"wx"})
  renameSync(state + ".new", state)
  return result
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.umask(0o077)
  const mode = process.argv[2]
  if (!["--first", "--daily"].includes(mode)) process.exit(1)
  sendLatest(mode === "--first").then(result => console.log(result)).catch(() => {
    console.error("Control delivery unconfirmed")
    process.exitCode = 1
  })
}