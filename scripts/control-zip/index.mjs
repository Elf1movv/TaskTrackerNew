import { ZipWriter, Uint8ArrayReader, Uint8ArrayWriter } from "@zip.js/zip.js"
import { createHash } from "node:crypto"

const tables = new Map([["user", "Пользователи"], ["Task", "Задачи"], ["Habit", "Привычки"], ["Reminder", "Напоминания"]])
const day = 86400000
function requireValid(value) {
  if (!value) throw new Error("Invalid Control ZIP input")
}

// Only standard pg_dump COPY text blocks. Never interpret SQL or include cell values in output.
export function summary(sql, time) {
  const end = Math.floor((time.getTime() + 10800000) / day) * day - 10800000
  const start = end - day
  const rows = new Map()
  let block
  for (let pos = 0; pos < sql.length;) {
    let next = sql.indexOf(10, pos)
    if (next < 0) next = sql.length
    const line = sql.toString("utf8", pos, next).replace(/\r$/, "")
    pos = next + 1
    if (!block) {
      if (!line.startsWith("COPY ")) continue
      const match = /^COPY public\.("[^"]+"|\w+) \((.+)\) FROM stdin;$/.exec(line)
      requireValid(match)
      const name = match[1].replaceAll('"', "")
      block = {}
      if (!tables.has(name)) continue
      const columns = match[2].replaceAll('"', "").split(", ")
      const index = columns.indexOf("createdAt")
      requireValid(index >= 0 && !rows.has(name))
      block = { index, count: columns.length, total: 0, added: 0 }
      rows.set(name, block)
    } else if (line === "\\.") {
      block = undefined
    } else if (block.index !== undefined) {
      const fields = line.split("\t")
      const value = fields[block.index]
      requireValid(fields.length === block.count && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(value))
      const created = Date.parse(value.replace(" ", "T") + "Z")
      requireValid(Number.isFinite(created))
      block.total++
      if (created >= start && created < end) block.added++
    }
  }
  requireValid(!block && rows.size === tables.size)
  const date = new Date(start + 10800000).toISOString().slice(0, 10).split("-").reverse().join(".")
  return ["📊 Всего · создано за " + date + " МСК", ...Array.from(tables, ([name, label]) => {
    const row = rows.get(name)
    return label + ": " + row.total + " · +" + row.added
  })].join("\n")
}

export async function makeZip(sql, data, password, time, test) {
  requireValid(typeof password === "string" && password.trim().length >= 16 && password.length <= 256)
  const stamp = new Date(time.getTime() + 10800000).toISOString().slice(0, 19)
  const name = "MyTracker_" + (test ? "TEST_" : "") + stamp.replace(/:/g, "-") + ".zip"
  let stats = "Тест SELECT 1 · без рабочих данных"
  if (!test) {
    try {
      stats = summary(sql, time)
    } catch {
      stats = "⚠ Сводка недоступна · проверьте формат копии"
    }
  }
  const report = [
    test ? "🧪 MyTracker · проверка" : "✅ MyTracker · резервная копия создана",
    "🕒 " + stamp.replace("T", " ") + " МСК",
    stats,
    "SHA-256 backup.sql.gz\n" + createHash("sha256").update(data).digest("hex"),
  ].join("\n")
  const writer = new ZipWriter(new Uint8ArrayWriter())
  const options = { password, encryptionStrength: 3, zipCrypto: false, level: 0, useWebWorkers: false }
  await writer.add("backup.sql.gz", new Uint8ArrayReader(data), options)
  await writer.add("summary.txt", new Uint8ArrayReader(Buffer.from(report)), options)
  const bytes = await writer.close()
  return { bytes, name, caption: report.split("\nSHA-256")[0] + "\n🔒 ZIP · " + bytes.length + " Б" }
}
