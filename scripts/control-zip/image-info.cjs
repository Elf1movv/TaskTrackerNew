// Production only. Never prune by age alone or touch any volume.
const fs = require("node:fs")
const {execFileSync} = require("node:child_process")
const repo = "ghcr.io/elf1movv/tasktracker"
const deployed = "mytracker-production:deployed"
const id = /^sha256:[0-9a-f]{64}$/
const root = "/home/deploy/mytracker-image-retention-v1"
function check(ok) { if (!ok) throw Error("Guard failed") }
function managed(img) {
  return id.test(img.id) && img.digests.length > 0 &&
    img.digests.every(d => d.startsWith(repo+"@") && id.test(d.slice(repo.length+1))) &&
    img.tags.every(t => {
      if (img.digests.includes(t)) return true
      if (!t.startsWith(repo+":")) return false
      const tag = t.slice(repo.length+1)
      if (/^(latest|stag.*|rollback.*|keep.*|pinned.*|deployed)$/i.test(tag)) return false
      const legacy = img.created >= Date.parse("2026-12-02T00:00Z") && img.created < Date.parse("2026-12-06T00:00Z")
      return legacy || /^[0-9a-f]{40}$/.test(tag) || tag==="<none>"
    })
}
function plan(images, used, active, prior, now) {
  const running = images.find(i=>i.id===active)
  check(running && used.has(active) && Number.isFinite(running.created))
  const pool = images.filter(i=>managed(i) && i.id!==active && Number.isFinite(i.created))
  const keep = new Set(used)
  if (prior) keep.add(prior)
  // Keep the most recent predecessor even after a rapid sequence of releases.
  const older = pool.filter(i=>i.created<running.created).sort((a,b)=>b.created-a.created)
  if (older.length) keep.add(older[0].id)
  return older.filter(i=>!keep.has(i.id) && now-i.created>86400000 &&
    // The first installation retains the known rollback build and anything newer.
    (prior || i.created<Date.parse("2026-12-22T11:25:00Z")))
}
function docker(...args) {
  return execFileSync("/usr/bin/docker",args,{timeout:45000,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim()
}
function inspect(key) {
  const row = docker("image","inspect","--format",
    "{{.Id}} {{.Created}} {{json .RepoTags}} {{json .RepoDigests}}", key)
  const [hash,date,tags,digests] = row.split(" ")
  check(id.test(hash))
  return {id:hash,created:Date.parse(date),tags:JSON.parse(tags)||[],digests:JSON.parse(digests)||[]}
}
function activeImage() {
  const hash = docker("container","inspect","--format","{{if .State.Running}}{{.Image}}{{end}}","tasktracker")
  check(id.test(hash) && inspect(deployed).id===hash)
  return hash
}
function usedImages() {
  const containers = docker("ps","-aq","--no-trunc").split("\n")
  check(containers.every(c=>/^[0-9a-f]{64}$/.test(c)))
  return new Set(docker("container","inspect","--format","{{.Image}}",...containers).split("\n"))
}
function inventory() {
  const ids = docker("image","ls","--no-trunc","--digests","--format","{{.Repository}} {{.ID}}")
    .split("\n").filter(line=>line.startsWith(repo+" ") || line.startsWith("mytracker-production "))
    .map(line=>line.split(" ")[1])
  check(ids.every(key=>id.test(key)))
  return [...new Set(ids)].map(inspect)
}
function available(){
  const s = fs.statfsSync(root)
  return Math.floor(s.bavail*s.bsize/1048576)
}
const used=usedImages()
const active=activeImage()
const out=inventory().sort((a,b)=>b.created-a.created).map(i=>{
 const tags=i.tags.map(t=>t.startsWith(repo+":")?t.slice(repo.length+1):"alias")
 const kind=tags.map(t=>{
   const marker=/^(staging-|stage-|stag|keep|rollback|pinned|deployed|latest|alias|sha-|main-|prod-)/i.exec(t)
   return (marker?marker[1]:/^[a-f0-9]+$/.test(t)?"hex":"other")+t.length
 }).join("+")||"none"
 const digest=i.digests.map(d=>d.startsWith(repo+"@")&&id.test(d.slice(repo.length+1))?"p":"x").join("")||"none"
 return [i.id===active?"live":used.has(i.id)?"used":"idle",kind,digest,managed(i)?"y":"n",new Date(i.created).toISOString().slice(0,16)].join("_")
})
console.log("count="+out.length+" "+out.join(" "))
