const day = 86400000
const msk = 10800000
const labels = ["Регистрации", "Создано задач", "Выполнено задач", "Обращения", "Активные по действиям"]
const tables = new Set(["user", "Task", "Habit", "Reminder", "Feedback"])
function check(value) { if (!value) throw Error("Unsupported snapshot") }
function timestamp(value) {
  check(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(value))
  const n = Date.parse(value.replace(" ", "T") + "Z")
  check(Number.isFinite(n))
  return n
}

// Only the returned aggregates can leave this function. IDs are local to the distinct sets.
export function metrics(sql, at, previous) {
  const end = Math.floor((at + msk) / day) * day - msk
  const windows = [1, 7, 30].map(days => ({days, periods:[0,1].map(() => ({counts:[0,0,0,0], ids:new Set()}))}))
  const seen = new Set()
  let users = 0, verified = 0, registrations = 0, feedback = 0, block
  function event(t, kind, id) {
    if (t >= previous && t < at) {
      if (kind === 0) registrations++
      if (kind === 3) feedback++
    }
    for (const {days, periods} of windows) {
      const bucket = periods[Math.floor((end - t - 1) / (days * day))]
      if (!bucket) continue
      if (kind >= 0) bucket.counts[kind]++
      if (id && id !== "\\N") bucket.ids.add(id)
    }
  }
  for (let pos = 0; pos < sql.length;) {
    let next = sql.indexOf(10, pos)
    if (next < 0) next = sql.length
    const line = sql.toString("utf8", pos, next).replace(/\r$/, "")
    pos = next + 1
    if (!block) {
      if (!line.startsWith("COPY ")) continue
      const m = /^COPY public\.("[^"]+"|\w+) \((.+)\) FROM stdin;$/.exec(line)
      check(m)
      const name = m[1].replaceAll('"', "")
      block = {}
      if (!tables.has(name)) continue
      check(!seen.has(name))
      seen.add(name)
      const cols = m[2].replaceAll('"', "").split(", ")
      const required = ["createdAt"]
      if (name === "user") required.push("emailVerified")
      if (name === "Task") required.push("completedAt")
      if (!["user","Feedback"].includes(name)) required.push("userId")
      check(required.every(c => cols.includes(c)))
      block = {name, cols}
    } else if (line === "\\.") block = undefined
    else if (block.name) {
      const {name, cols} = block
      const fields = line.split("\t")
      check(fields.length === cols.length)
      const get = c => fields[cols.indexOf(c)]
      const t = timestamp(get("createdAt"))
      if (name === "user") {
        users++
        check(["t","f"].includes(get("emailVerified")))
        if (get("emailVerified") === "t") verified++
        event(t, 0)
      } else if (name === "Feedback") event(t, 3)
      else {
        const id = get("userId")
        event(t, name === "Task" ? 1 : -1, id)
        if (name === "Task" && get("completedAt") !== "\\N") event(timestamp(get("completedAt")), 2, id)
      }
    }
  }
  check(!block && seen.size === tables.size)
  const reports = {}
  for (const {days, periods} of windows) {
    const [current, prior] = periods.map(p => [...p.counts, p.ids.size])
    const date = n => new Date(n + msk).toISOString().slice(0,10)
    reports[days] = [
      "📊 " + date(end-days*day) + " — " + date(end-day) + " МСК",
      "Всего аккаунтов " + users + ", подтверждено " + verified,
      "В скобках изменение к предыдущему периоду",
      ...labels.map((label,i) => {
        const diff = current[i] - prior[i]
        return label + " · " + current[i] + " (" + (diff > 0 ? "+" : "") + diff + ")"
      }),
      "Активность — создание задач, привычек, напоминаний или завершение задач. По сохранившимся записям.",
    ].join("\n")
  }
  return { reports, registrations, feedback }
}