import test from "node:test"
import assert from "node:assert/strict"
import { metrics } from "./metrics.mjs"
import { action, answer, backupHealth, poll, release, transition } from "./panel.mjs"
import { inspectCopy } from "./monitor.mjs"

const now = Date.parse("2026-12-23T03:30:00Z")
const day = 86400000
const copy = (table,cols,rows) => 'COPY public."'+table+'" ('+cols+') FROM stdin;\n'+
  rows.map(row=>row.join("\t")+"\n").join("")+"\\.\n"
const yesterday = "2026-12-22 04:00:00"
const secret = "sample-email-marker"
const sql = Buffer.from(
  copy("user",'"createdAt", "emailVerified", email',[[yesterday,"t",secret],["2026-12-20 21:00:00","f",secret]])+
  copy("Task",'"userId", "createdAt", "completedAt"',[[secret,yesterday,yesterday],[secret,yesterday,"\\N"]])+
  copy("Habit",'"createdAt", "userId"',[[yesterday,"two"]])+
  copy("Reminder",'"createdAt", "userId"',[["2026-12-22 21:00:00","excluded"]])+
  copy("Feedback",'"createdAt", message',[[yesterday,secret]]))
test("full Moscow periods, distinct actions, confirmed users and no raw data",()=>{
  const result = metrics(sql,now,now-day)
  assert.equal(result.registrations,1)
  assert.equal(result.feedback,1)
  assert.match(result.reports[1],/подтверждено 1/)
  assert.match(result.reports[1],/Активные по действиям · 2/)
  assert.match(result.reports[1],/Выполнено задач · 1/)
  assert.match(result.reports[1],/Регистрации · 1 \(0\)/)
  assert.match(result.reports[7],/Регистрации · 2 \(\+2\)/)
  assert.ok(!JSON.stringify(result).includes(secret))
  assert.throws(()=>metrics(sql.subarray(0,-5),now))
})
const message = { text:"/week",chat:{type:"private",id:12},from:{id:12,is_bot:false},date:now/1000 }
test("only owner, fresh, direct, fixed read commands",()=>{
  assert.equal(action(message,12,now),"/week")
  assert.equal(action({...message,text:"📊 День"},12,now),"/day")
  for (const change of [{chat:{id:12,type:"group"}},{from:{id:13,is_bot:false}},{from:{id:12,is_bot:true}},
    {text:"/send"},{text:"/start secret"},{forward_origin:{}},{date:message.date-300},{via_bot:{}}]) {
    assert.equal(action({...message,...change},12,now),undefined)
  }
})
test("ignore duplicate updates and never echo input",async()=>{
  const state = {reports:{7:"safe"}}
  const out=[]
  const request = async method=>{
    assert.equal(method,"getUpdates")
    return [{update_id:41,message},{update_id:42,message:{...message,text:secret}}]
  }
  for(let i=0;i<2;i++) await poll(state,12,request,x=>out.push(x),now)
  assert.deepEqual(out,["safe"])
  assert.equal(state.offset,43)
  assert.ok(answer("/month",state).includes("недоступна"))
})
test("alerts only after threshold and once on recovery",()=>{
  const s={}
  const update = v=>transition(s,"api",v,"API",now,2)
  assert.equal(update(true),undefined)
  assert.match(update(true),/API/)
  assert.equal(update(true),undefined)
  assert.match(update(false),/Проблема устранена/)
  assert.equal(update(false),undefined)
})
test("missing and late backups at deadline, no repeated snapshot notifications",()=>{
  const s={name:"today",time:now-1800000,size:1024}
  assert.equal(backupHealth(now,s,"old").late,true)
  assert.equal(backupHealth(now-1,s,"old").late,false)
  assert.equal(backupHealth(now,{...s,time:s.time-day},"old").missing,true)
  const state={},events=[]
  const inspect = offset=>inspectCopy(state,now+offset,{...s,time:s.time+offset},"today",
    ()=>metrics(sql,now,now-day),event=>{if(event)events.push(event)})
  inspect(0)
  assert.equal(events.length,0)
  inspect(day)
  inspect(day)
  assert.equal(events.length,1)
  assert.match(events[0],/регистрации 1 · обращения 1/)
  assert.ok(!JSON.stringify(state).includes(secret))
})
test("release links use fixed repository, no titles, logs or arbitrary URLs",()=>{
  const run={id:123,status:"completed",event:"push",head_branch:"main",head_sha:"a".repeat(40),
    conclusion:"failure",display_title:secret,html_url:"https://example.invalid"}
  assert.equal(release(run,"develop"),undefined)
  assert.equal(release({...run,id:"bad"},"main"),undefined)
  assert.match(release(run,"main").text,/ошибка.*\nhttps:\/\/github.com\/Elf1movv\/TaskTrackerNew\/actions\/runs\/123$/)
})

test("missing backup alerts once, recovers and rejects broken reports",()=>{
  const state={}, events=[]
  const observe = s=>inspectCopy(state,now,s,"today",()=>{throw Error(secret)},text=>{if(text)events.push(text)})
  observe()
  observe()
  assert.equal(events.length,1)
  observe({name:"today",time:now-1800000,size:2048})
  assert.equal(events.length,3)
  assert.ok(!JSON.stringify(state).includes(secret))
  assert.equal(answer("/day",state),"Сводка пока недоступна.")
})
