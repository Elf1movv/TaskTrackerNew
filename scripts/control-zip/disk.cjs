// Read-only Linux diagnostics. Only fixed labels and numeric aggregates leave the host.
const fs = require("node:fs")
const {spawnSync} = require("node:child_process")
const mib = 1048576
const values = {}
function run(cmd,args,partial=false) {
  const r = spawnSync(cmd,args,{encoding:"utf8",timeout:60000,maxBuffer:8*mib,
    env:{PATH:"/usr/bin:/bin",LC_ALL:"C",HOME:"/home/deploy"},stdio:["ignore","pipe","ignore"]})
  return r.status === 0 || (partial && r.status === 1) ? r.stdout.trim() : ""
}
function size(s) {
  const m = /^([\d.]+)\s*([kKMGT]?)B/.exec(s)
  if (m) return Number(m[1]) * 1000 ** ["","K","M","G","T"].indexOf(m[2].toUpperCase()) / mib
}
function usage(label,p) {
  try {
    if (fs.realpathSync(p)!==p) return
    const n = run("du",["-sx","-B1","--",p],true).split(/\s/)[0]
    if (n) values[label] = Number(n)/mib
  } catch {}
}
function collect(){
  const d=fs.statfsSync("/home/deploy")
  values.total=d.blocks*d.bsize/mib
  values.used=(d.blocks-d.bfree)*d.bsize/mib
  values.available=d.bavail*d.bsize/mib
  values.reserved=(d.bfree-d.bavail)*d.bsize/mib
  values.inodesFree=d.ffree
  for(const [key,path] of Object.entries({
    home:"/home/deploy",backups:"/home/deploy/backups",archive:"/home/deploy/archive",
    stageBackups:"/var/www/tasktracker-staging/backups",web:"/var/www",logs:"/var/log",
    journal:"/var/log/journal",apt:"/var/cache/apt",usr:"/usr",opt:"/opt",tmp:"/tmp",
    control:"/home/deploy/mytracker-control-zip-v1",panel:"/home/deploy/mytracker-control-monitor-v1"
  })) usage(key,path)
  const rows=run("docker",["system","df","--format","{{json .}}"])
  for(const line of rows.split("\n")){
    let r
    try { r=JSON.parse(line) } catch { continue }
    const key=new Map([["Images","images"],["Containers","containers"],["Local Volumes","volumes"],["Build Cache","cache"]]).get(r.Type)
    if(!key) continue
    values[key]=size(r.Size)
    values[key+"Unused"]=size(r.Reclaimable)
    values[key+"Count"]=Number(r.TotalCount)
    values[key+"Active"]=Number(r.Active)
  }
  const verbose=run("docker",["system","df","-v"])
  let section="", unique=0, unused=0, projects=new Set()
  for(const line of verbose.split("\n")){
    if(line.endsWith("space usage:")) section=line.split(" ")[0]
    const cols=line.trim().split(/\s{2,}/)
    if(section==="Local" && cols[0]==="tasktracker-db-data") values.dbVolume=size(cols.at(-1))
    if(section==="Local" && cols[0].endsWith("_staging-db")) values.stageVolume=size(cols.at(-1))
    if(section!=="Images" || cols.length<8 || !/^(ghcr\.io\/elf1movv\/tasktracker|mytracker-production)$/i.test(cols[0])) continue
    if(projects.has(cols[2])) continue
    projects.add(cols[2])
    if(cols.at(-1)==="0"){
      unused++
      unique+=size(cols.at(-2))||0
    }
  }
  if(projects.size) Object.assign(values,{projectImages:projects.size,projectIdle:unused,projectIdleUnique:unique})
  return Object.entries(values).filter(([,n])=>Number.isFinite(n)&&n>=0)
    .map(([k,n])=>k+"="+Math.round(n*10)/10).join(" ")
}
if(process.argv[1]==="-") console.log(collect())
module.exports={size}
