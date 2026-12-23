// Standalone VPS helper. No incoming commands, webhook, listening port or application DB credentials.
import { readFileSync, lstatSync, realpathSync } from "node:fs"
import { basename, dirname, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { spawnSync } from "node:child_process"
import { randomBytes, createHash } from "node:crypto"
import { gzipSync, gunzipSync } from "node:zlib"
import { createInterface } from "node:readline/promises"

const configPath = "/home/deploy/.config/mytracker/telegram.json"
const folder = "/home/deploy/backups"
const limit = 49_000_000
class SafeError extends Error {}
function check(ok, reason) {
  if (!ok) throw new SafeError(reason)
}

export function config() {
  const info = lstatSync(configPath)
  check(
    realpathSync(configPath) === configPath &&
      info.isFile() &&
      info.uid === process.getuid() &&
      !(info.mode & 0o077),
    "Check config ownership and permissions (0600).",
  )
  const data = JSON.parse(readFileSync(configPath, "utf8"))
  check(typeof data.token === "string" && /^\d+:[\w-]{25,}$/.test(data.token), "Invalid bot configuration.")
  return data
}

export async function telegram(token, method, fields) {
  const body = new FormData()
  for (const [name, value] of Object.entries(fields)) body.append(name, value)
  const res = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    body,
    redirect: "error",
    signal: AbortSignal.timeout(120000),
  })
  check(res.ok, "Telegram request failed: HTTP " + res.status)
  const result = await res.json()
  check(result.ok, "Telegram did not confirm the request.")
  return result.result
}

async function identify(call) {
  check(!process.env.CI && !process.env.GITHUB_ACTIONS && process.stdin.isTTY && process.stdout.isTTY, "Run --identify in a private interactive terminal.")
  const code = "/start " + randomBytes(16).toString("hex")
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    await rl.question("Send this to your bot in a private chat, then press Enter here: " + code + "\n")
  } finally {
    rl.close()
  }
  const updates = await call("getUpdates", { limit: "100", timeout: "0" })
  const message = updates
    .map(u => u.message)
    .find(m => m?.text === code && m.chat.type === "private" && m.chat.id === m.from?.id && !m.from.is_bot)
  check(message, "No matching private message.")
  console.log("Set chatId in the private configuration to", message.chat.id)
}

export function readArchive(path, now = Date.now(), initial = false) {
  check(
    dirname(path) === folder &&
      /^tasktracker_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.sql\.gz$/.test(basename(path)),
    "Unexpected backup path.",
  )
  const info = lstatSync(path)
  check(
    realpathSync(path) === path && info.isFile() && info.uid === process.getuid() && !(info.mode & 0o077),
    "Expected a private regular backup file.",
  )
  check(now >= info.mtimeMs && now - info.mtimeMs < (initial ? 25 : 1) * 3600000, "Backup is stale.")
  check(info.size > 0 && info.size <= limit, "Backup is empty or too large.")
  return readFileSync(path)
}

export const ageBinary = "/home/deploy/mytracker-age-v1.4.0/age"

// Reject other recipient types before spawning age. The CLI verifies the key and checksum.
const recipientPattern = /^age1(?:[023456789acdefghjklmnpqrstuvwxyz]{58}|pq1[023456789acdefghjklmnpqrstuvwxyz]{1952})$/

function encrypt(data, recipient) {
  const result = spawnSync(ageBinary, ["-r", recipient], {
    input: data,
    maxBuffer: limit + 1,
    timeout: 60000,
  })
  check(!result.error && result.status === 0, "age encryption failed.")
  return result.stdout
}

export async function deliver(options, data, filename, call, seal = encrypt, time = new Date()) {
  const { chatId, recipient, format, zipPassword } = options
  const zip = format === "zip"
  check(zip || (format === undefined && zipPassword === undefined), "Unexpected backup format.")
  check(Number.isSafeInteger(chatId) && chatId > 0, "A fixed private chat ID is required.")
  check(
    zip || (typeof recipient === "string" && recipientPattern.test(recipient)),
    "Missing or invalid age public key.",
  )
  check(data.length > 0 && data.length <= limit, "Invalid backup size.")
  const sql = gunzipSync(data, { maxOutputLength: 256 * 1024 * 1024 })
  check(
    sql.subarray(0, 512).includes("PostgreSQL database dump\n") &&
      sql.subarray(-512).includes("PostgreSQL database dump complete"),
    "Incomplete SQL dump.",
  )
  const packed = zip
    ? await (await import("./control-zip/index.mjs")).makeZip(sql, data, zipPassword, time, filename === "mytracker-test.sql.gz")
    : null
  const ciphertext = zip ? packed.bytes : seal(data, recipient)
  check(
    ciphertext.length > 0 && ciphertext.length <= limit &&
      (zip ? Buffer.from(ciphertext.subarray(0, 4)).equals(Buffer.from("PK\x03\x04")) :
        ciphertext.subarray(0, 22).toString() === "age-encryption.org/v1\n"),
    "Invalid or oversized encrypted file.",
  )
  const chat = await call("getChat", { chat_id: String(chatId) })
  check(chat.type === "private" && chat.id === chatId, "Unexpected recipient.")
  const document = new File([ciphertext], zip ? packed.name : filename + ".age")
  const digest = createHash("sha256").update(ciphertext).digest("hex")
  const sent = await call("sendDocument", {
    chat_id: String(chatId),
    document,
    caption: zip ? packed.caption : "MyTracker · " + filename + "\nSHA-256 " + digest,
  })
  check(
    sent.chat?.id === chatId &&
      sent.chat.type === "private" &&
      sent.document?.file_size === ciphertext.length,
    "Delivery unconfirmed.",
  )
  return zip && packed.caption.includes("Сводка недоступна") ? "partial" : "delivered"
}

function sample() {
  return gzipSync("-- PostgreSQL database dump\nSELECT 1;\n-- PostgreSQL database dump complete\n")
}

export async function resolvePrivateChat({ code, zipPassword }, call, now = Date.now()) {
  check(typeof code === "string" && /^[A-Za-z0-9_-]{24,64}$/.test(code), "Invalid pairing code.")
  check(typeof zipPassword === "string" && zipPassword.trim().length >= 16 &&
    zipPassword.length <= 256 && zipPassword !== code, "Invalid ZIP password.")
  const updates = await call("getUpdates", { limit: "100", timeout: "0" })
  check(updates.length > 0, "Pairing: no pending updates.")
  const candidates = updates.map(update => update?.message).filter(m =>
    typeof m?.text === "string" && m.text.trim().split(/\s+/).join(" ") === "/start " + code &&
    !m.forward_origin && !m.via_bot &&
    m.chat?.type === "private" && Number.isSafeInteger(m.chat.id) && m.chat.id > 0 &&
    m.chat.id === m.from?.id && m.from.is_bot === false)
  check(candidates.length > 0, "Pairing: no matching direct private command.")
  const matches = candidates.filter(m => Number.isSafeInteger(m.date) && m.date * 1000 <= now && now - m.date * 1000 < 600000)
  check(matches.length > 0, "Pairing: command outside time window.")
  check(matches.length === 1, "Pairing: duplicate recent commands.")
  return matches[0].chat.id
}

export async function probeZip({ code, zipPassword }, call, now = Date.now()) {
  const chatId = await resolvePrivateChat({ code, zipPassword }, call, now)
  await deliver({ chatId, format: "zip", zipPassword },
    sample(), "mytracker-test.sql.gz", call)
}

async function main() {
  const [mode, path] = process.argv.slice(2)
  if (mode === "--probe-zip") {
    check(process.argv.length === 3 && !process.stdin.isTTY, "Expected private input.")
    let input = ""
    for await (const chunk of process.stdin.setEncoding("utf8")) {
      input += chunk
      check(input.length <= 4096, "Invalid probe input.")
    }
    const { token, code, zipPassword } = JSON.parse(input)
    check(typeof token === "string" && /^\d+:[\w-]{25,}$/.test(token), "Invalid bot configuration.")
    await probeZip({ code, zipPassword }, (method, fields) => telegram(token, method, fields))
    console.log("MyTracker: test ZIP delivered.")
    return
  }
  const options = config()
  const call = (method, values) => telegram(options.token, method, values)
  if (mode === "--identify") return identify(call)
  if (mode === "--test") {
    await deliver(options, sample(), "mytracker-test.sql.gz", call)
  } else {
    check(mode === "--send" && path && options.enabled === true, "Daily transfer disabled. Use --test first.")
    if (options.format === "zip") check(options.zipEnabled === true, "Daily ZIP disabled.")
    const data = readArchive(path)
    await deliver(options, data, basename(path), call, encrypt, lstatSync(path).mtime)
  }
  console.log("MyTracker: encrypted file delivered.")
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(
      error instanceof SafeError
        ? error.message
        : "MyTracker: failed to validate, encrypt or deliver backup.",
    )
    process.exitCode = 1
  })
}
