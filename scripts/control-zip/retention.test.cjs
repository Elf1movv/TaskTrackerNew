const {plan,managed}=require("./retention.cjs")
const test=require("node:test")
const assert=require("node:assert/strict")
const hash=n=>"sha256:"+String(n).padStart(64,"0")
const repo="ghcr.io/elf1movv/tasktracker"
const day=86400000
const now=Date.parse("2026-12-23T12:00Z")
const image=n=>({id:hash(n),created:now-day*n,tags:[],digests:[repo+"@"+hash(n)]})
const list=[0,1,2,3,4,5].map(image)
test("keep active, rollback, stopped container and newest predecessor",()=>{
  const keys=plan(list,new Set([hash(0),hash(4)]),hash(0),hash(3),now).map(i=>i.id)
  assert.deepEqual(keys,[hash(2),hash(5)])
})
test("ignore foreign, staging, pinned, shared and unknown images",()=>{
  for(const tag of [repo+":staging-"+"a".repeat(40),repo+":latest","other:tag","mytracker-production:deployed"])
    assert.equal(managed({...image(2),tags:[tag]}),false)
  assert.equal(managed({...image(2),digests:[]}),false)
  assert.equal(managed({...image(2),digests:[repo+"@"+hash(2),"other@"+hash(2)]}),false)
  assert.equal(managed({...image(2),tags:[repo+":"+"a".repeat(40)]}),true)
})
test("do not remove newly pulled builds or run without verified production",()=>{
  assert.deepEqual(plan(list,new Set([hash(4)]),hash(4),null,now),[])
  assert.throws(()=>plan(list,new Set(),hash(0),null,now))
  assert.throws(()=>plan([],new Set([hash(0)]),hash(0),null,now))
})
test("retain the initial rollback window before the first deployment change",()=>{
  const near=image(6)
  near.created=Date.parse("2026-12-22T11:33Z")
  assert.equal(plan([...list,near],new Set([hash(0)]),hash(0),null,now+day).includes(near),false)
})
test("recognize owned digest references and legacy project tags only",()=>{
  const img=image(20)
  assert.ok(managed({...img,tags:img.digests}))
  assert.ok(managed({...img,tags:[repo+":legacy"]}))
  assert.ok(!managed({...img,tags:["another:legacy"]}))
  assert.ok(!managed({...img,tags:[repo+":staging-old"]}))
  assert.ok(!managed({...image(2),tags:[repo+":legacy"]}))
})
