// Separate owner-only process. No webhook, SQL, shell commands or archive delivery.
import { readFileSync, writeFileSync, renameSync, readdirSync, lstatSync, realpathSync, statfsSync } from "node:fs"
import { cpus, totalmem, freemem } from "node:os"
import { gunzipSync } from "node:zlib"
import { randomUUID } from "node:crypto"
import { pathToFileURL } from "node:url"
import { config, readArchive, telegram } from "../telegram-backup.mjs"
import { latest } from "./daily.mjs"
import { metrics } from "./metrics.mjs"
import { backupHealth, poll, release, stamp, transition, keyboard } from "./panel.mjs"

const root = "/home/deploy/mytracker-control-monitor-v1"
const stateFile = root + "/state.json"
const folder = "/home/deploy/backups"
const marker = "/home/deploy/mytracker-control-zip-v1/last-delivery"
function privateFile(path) {
  const stat = lstatSync(path)
  if (realpathSync(path) !== path || !stat.isFile() || stat.uid !== process.getuid() ||
      (stat.mode & 0o077) || stat.size > 131072) throw Error()
  return readFileSync(path,"utf8")
}
function optional(path, fallback) {
  try { return privateFile(path) } catch (e) {
    if (e.code !== "ENOENT") throw e
    return fallback
  }
}
function save(state) {
  const tmp = root + "/" + randomUUID()
  writeFileSync(tmp, JSON.stringify(state), {flag:"wx", mode:0o600})
  renameSync(tmp,stateFile)
}
function newest() {
  if (realpathSync(folder) !== folder) throw Error()
  const name = latest(readdirSync(folder))
  if (!name) return
  const path = folder + "/" + name
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.uid !== process.getuid() || (stat.mode & 0o077) || !stat.size) throw Error()
  return {name, time:Math.floor(stat.mtimeMs), size:stat.size}
}
function snapshot(s, last, now) {
  const sql = gunzipSync(readArchive(folder+"/"+s.name,now,true), {maxOutputLength:256*1024*1024})
  if (!sql.subarray(-512).includes("PostgreSQL database dump complete")) throw Error()
  return metrics(sql,s.time,last)
}
async function json(url) {
  const res = await fetch(url,{redirect:"error",signal:AbortSignal.timeout(6000),
    headers:{"User-Agent":"MyTracker-Control"}})
  if (!res.ok) throw Error()
  return res.json()
}
function resources(state) {
  const sample = cpus().reduce((a,c) => {
    a.idle += c.times.idle
    a.total += Object.values(c.times).reduce((x,y)=>x+y,0)
    return a
  }, {idle:0,total:0})
  const prev = state.cpu
  state.cpu = sample
  const cpu = prev && sample.total > prev.total && sample.idle >= prev.idle ?
    Math.round(100*(1-(sample.idle-prev.idle)/(sample.total-prev.total)))+"%" : "первый замер"
  const disk = statfsSync(root)
  const gb = n => (n/2**30).toFixed(1)+" ГиБ"
  return ["CPU · "+cpu,"RAM свободно · "+gb(freemem())+" из "+gb(totalmem()),
    "Диск свободно · "+gb(disk.bavail*disk.bsize)+" из "+gb(disk.blocks*disk.bsize)]
}

export function inspectCopy(state, now, s, delivered, parse, emit) {
  const {missing,late} = backupHealth(now,s,delivered)
  emit(transition(state,"archive",missing,"Свежая копия отсутствует",now))
  if (!missing && (late || s.name === delivered)) emit(transition(state,"delivery",late,"Нет подтверждения доставки",now))
  state.backups = s ? "Копия · "+stamp(s.time)+" · "+(s.size/1048576).toFixed(2)+" МиБ\n"+
    (s.name === delivered ? "Доставка подтверждена" : "Нет подтверждения доставки") : "Копия не найдена"
  if (missing) {
    state.backups += "\n⚠ Нет свежей копии"
    delete state.reports
    return
  }
  if (now-s.time < 60000 || (state.last === s.time && state.reports)) return
  if (state.failedAt === s.time && now - state.failedCheck < 900000) return
  try {
    const {reports,registrations,feedback} = parse(s,state.last,now)
    if (state.last && s.time > state.last && (registrations || feedback)) {
      emit("📬 С прошлого снимка · регистрации "+registrations+" · обращения "+feedback)
    }
    state.reports = reports
    state.last = s.time
    emit(transition(state,"stats",false,"Статистика недоступна",now))
  } catch {
    state.failedAt = s.time
    state.failedCheck = now
    delete state.reports
    emit(transition(state,"stats",true,"Статистика недоступна",now))
  }
}

async function observe(state,now,emit) {
  try {
    inspectCopy(state,now,newest(),optional(marker,""),snapshot,emit)
    emit(transition(state,"access",false,"Проверка копий недоступна",now))
  } catch {
    delete state.reports
    state.backups = "Проверка копий недоступна"
    emit(transition(state,"access",true,state.backups,now))
  }
  const lines = resources(state)
  const disk = statfsSync(root)
  emit(transition(state,"disk",disk.bavail < disk.blocks * 0.1,"На диске свободно менее 10%",now,2))
  for (const [site,label] of [["mytracker.space","Production"],["test.mytracker.space","Стенд"]]) {
    const start = Date.now()
    let ok = false
    try { ok = (await json("https://"+site+"/api/health")).ok === true } catch {}
    lines.push(label+" · "+(ok ? (Date.now()-start)+" мс" : "нет ответа"))
    emit(transition(state,site,!ok,label+" · API недоступен",now,2))
  }
  state.server = [stamp(now),...lines].join("\n")
  if (now-(state.checked ?? 0) < 600000) return
  state.checked = now
  state.releases ??= {}
  for (const [workflow,branch] of [["deploy","main"],["staging","develop"]]) {
    try {
      const url = "https://api.github.com/repos/Elf1movv/TaskTrackerNew/actions/workflows/"+workflow+
        ".yml/runs?branch="+branch+"&status=completed&event=push&per_page=20"
      const data = await json(url)
      const list = data.workflow_runs.map(r=>release(r,branch)).filter(Boolean)
      const prev = state.releases[branch]
      if (prev) for (const item of list.slice().reverse()) {
        if (item.id > prev.id || (item.id === prev.id && item.attempt > prev.attempt)) emit(item.text)
      }
      if (list.length) state.releases[branch] = list[0]
      emit(transition(state,branch,false,"Статус выкладок недоступен · "+branch,now))
    } catch { emit(transition(state,branch,true,"Статус выкладок недоступен · "+branch,now,2)) }
  }
}

async function main() {
  process.umask(0o077)
  const dir = lstatSync(root)
  if (!dir.isDirectory() || realpathSync(root)!==root || dir.uid!==process.getuid() || (dir.mode&0o077)) throw Error()
  const {token,chatId} = config()
  if (!Number.isSafeInteger(chatId) || chatId <= 0) throw Error()
  const call = (method,fields) => telegram(token,method,fields)
  const state = JSON.parse(optional(stateFile,'{"events":[],"queue":[]}'))
  const now = Date.now()
  if (!state.started) {
    state.queue.push("MyTracker Control подключён. Выбери раздел или отправь /menu.")
    state.started = true
  }
  await observe(state,now,text=>{
    if (!text) return
    state.events.unshift(text)
    state.events.length = Math.min(5,state.events.length)
    state.queue.push(text)
    if (state.queue.length>30) state.queue.shift()
  })
  save(state)
  const notify = async text => {
    const sent = await call("sendMessage",{chat_id:String(chatId),text,reply_markup:keyboard,disable_web_page_preview:"true"})
    if (sent?.chat?.type!=="private" || sent.chat.id!==chatId) throw Error()
  }
  if (state.queue.length) {
    await notify(state.queue.slice(0,5).join("\n\n"))
    state.queue.splice(0,5)
    save(state)
  }
  try {
    await poll(state,chatId,call,notify,now)
    state.polled = true
  } finally { save(state) }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(()=>{console.error("Control monitor failed");process.exitCode=1})
}