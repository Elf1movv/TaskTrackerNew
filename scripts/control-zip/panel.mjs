const rows = [["📊 День","📈 7 дней","📅 30 дней"],["🖥 Сервер","🔒 Копии"],["🚀 Выкладки","🔔 События"]]
const commands = ["/day","/week","/month","/server","/backups","/deploy","/events"]
export const keyboard = JSON.stringify({keyboard:rows.map(row => row.map(text=>({text}))),resize_keyboard:true})

export function action(msg, owner, now) {
  if (!Number.isSafeInteger(owner) || owner <= 0 || msg?.chat?.type !== "private" ||
    msg.chat.id !== owner || msg.from?.id !== owner || msg.from.is_bot !== false ||
    msg.forward_origin || msg.via_bot || !Number.isSafeInteger(msg.date) ||
    msg.date*1000 > now || now-msg.date*1000 >= 300000) return
  const i = rows.flat().indexOf(msg.text)
  if (i >= 0) return commands[i]
  if (["/start","/menu",...commands].includes(msg.text)) return msg.text
}

export function answer(key, state) {
  const days = {"/day":1, "/week":7, "/month":30}[key]
  if (days) return state.reports?.[days] ?? "Сводка пока недоступна."
  if (key === "/server") return state.server
  if (key === "/backups") return state.backups
  if (key === "/deploy") return Object.values(state.releases ?? {}).map(r=>r.text).join("\n") || "Нет данных о выкладках."
  if (key === "/events") return state.events?.join("\n") || "Новых событий нет."
  return "MyTracker Control · выбери раздел. Данные об аудитории обновляются по утренней копии."
}

export async function poll(state, owner, call, notify, now) {
  const updates = await call("getUpdates", {offset:String(state.offset ?? 0),limit:"100",timeout:"0"})
  let replies = 0
  for (const update of updates) {
    if (!Number.isSafeInteger(update.update_id) || update.update_id < (state.offset ?? 0)) continue
    const key = action(update.message,owner,now)
    if (key && replies >= 5) break
    if (key) {
      await notify(answer(key,state))
      replies++
    }
    state.offset = update.update_id + 1
  }
}

export function transition(state, id, failed, label, now, threshold = 1) {
  state.checks ??= {}
  const check = state.checks[id] ??= {failures:0}
  if (failed) {
    if (check.failures++ === 0) check.since = now
    if (check.failures === threshold) return "⚠️ " + label + " · с " + stamp(check.since)
  } else {
    const recovering = check.failures >= threshold
    check.failures = 0
    if (recovering) return "✅ Проблема устранена · «" + label + "» · " + stamp(now)
  }
}
export const stamp = time => new Date(time + 10800000).toISOString().slice(0,16).replace("T"," ") + " МСК"

export function backupHealth(now, snapshot, delivered) {
  // At 03:30 UTC today's scheduled archive and delivery should both exist.
  const due = Math.floor((now - 3.5*3600000)/86400000)*86400000 + 3*3600000
  const missing = !snapshot || snapshot.time < due || snapshot.time > now
  const late = !missing && snapshot.name !== delivered && now >= snapshot.time + 1800000
  return {missing, late}
}

export function release(run, branch) {
  if (run?.status !== "completed" || run.head_branch !== branch || run.event !== "push" ||
      !Number.isSafeInteger(run.id) || !/^[a-f0-9]{40}$/.test(run.head_sha)) return
  const result = run.conclusion === "success" ? "✅ успех" :
    run.conclusion === "failure" ? "❌ ошибка" : "⚠️ без подтверждения"
  const text = (branch === "main" ? "Production" : "Стенд") + " · " +
    run.head_sha.slice(0,7) + " · " + result + "\nhttps://github.com/Elf1movv/TaskTrackerNew/actions/runs/" + run.id
  return {id:run.id, attempt:run.run_attempt, text}
}