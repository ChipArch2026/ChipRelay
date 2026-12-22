'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),C=require('../core'),D=require('../decision'),start=require('../server.cjs');
const file=fs.existsSync('examples/预算选型档案.json')?'examples/预算选型档案.json':'qa/budget-project.json';
const {events}=JSON.parse(fs.readFileSync(file,'utf8')),state=[C.blank()];
for(const e of events)state.push(C.apply(state.at(-1),e.a,e));
const at=events.findIndex(e=>e.a.kind==='batch'),a=events[at].a,done=state.at(-1),full=state.at(-2),pick=events.at(-1).a,owner=events[0].user;
const apply=(p,a)=>C.apply(p,a,{user:owner}),mod=p=>p.mods[0],jobs=C.orders(mod(full)).filter(j=>j.group);
assert.equal(jobs.length,6);assert.equal(C.last(mod(done)).params.r_ohm,375);
assert.equal(C.last(mod(full)).params.r_ohm,500);
assert.deepEqual(jobs.map(j=>j.result.rounds[1].pass),[2,4,4,4,4,4]);
assert.deepEqual(jobs.map(j=>j.result.score.allocation.pass),[false,false,false,true,true,true]);
const alt=n=>({...pick,n:jobs[n].n});
for(const i of [0,1,2])assert.throws(()=>apply(full,alt(i)),/不能采用/);
for(const i of [3,4,5])assert.equal(C.last(mod(apply(full,alt(i)))).params.r_ohm,jobs[i].decision.value);
for(const b of [{bound:4.5},{bound:'3'},{bound:5},{bound:NaN},{key:'v100'},{reason:''},{key:'unknown'},{op:'>='}])
 assert.throws(()=>apply(state[at],{...a,budget:{...a.budget,...b}}));
const baseline=JSON.stringify(jobs);
for(const [g,r] of [[4.5,250],[3.1,330],[3,375],[2.5,430],[2.3,470],[2,undefined]]){
 const set=D.frontier(jobs,g);assert.equal(jobs.find(x=>x.n===set.best[0]?.n)?.decision.value,r);assert.ok(!set.front.some(x=>x.blocked))
}
assert.equal(JSON.stringify(jobs),baseline);assert.throws(()=>D.frontier(jobs,5));
assert.throws(()=>D.frontier(C.orders(mod(state[at+1])).filter(x=>x.group),3));
const g=D.budget(mod(full).plan,'ipeak_ma',{key:'v100',bound:0.8,reason:'只比较建立更快的设计'});
assert.equal(g.op,'>=');assert.ok(D.auditBudget(jobs[1].result.rounds[1],g).pass);
assert.ok(!D.auditBudget(jobs[3].result.rounds[1],g).pass);
let n=0,maxV=0,maxI=0;
for(const r of [...mod(full).runs,...jobs.flatMap(j=>j.result.rounds)])for(const i of [0,1]){
 const R=r.params.r_ohm,Cf=[100e-9,200e-9][i],tau=R*Cf,tr=1e-9;
 const k=-Math.expm1(-tr/tau)*tau/tr;
 const voltage=1-k*Math.exp(-(100e-6-tr)/tau),current=1000*k/R;
 maxV=Math.max(maxV,Math.abs(r.cells[i].value-voltage));maxI=Math.max(maxI,Math.abs(r.cells[i+2].value-current));n++;
}
console.log('RC analytical cross-check',n,'max voltage error (V)',maxV,'max peak error (mA)',maxI);
assert.equal(n,28);assert.ok(maxV<1e-5&&maxI<0.0001);
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-budget-'));let server;
 try{
 const {url,setup}=await new Promise(ok=>{server=start({dir,port:0,onReady:ok})});let sid='';
 async function api(op,body,status=200){
  const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...body})}),j=await r.json();
  assert.equal(r.status,status,op+' '+(j.error||''));return j
 }
 sid=(await api('register',{name:owner,password:require('node:crypto').randomUUID(),code:setup})).sid;
 const pid=full.id,send=(a,version,status)=>api('apply',{pid,version,a},status);
 for(const [i,e] of events.slice(0,-1).entries())await send(e.a,i);
 await send({...alt(1),budget:null,bound:4.5},full.version,400);await send(pick,full.version);
 const read=await api('read',{pid});assert.equal(read.events.length,events.length);
 console.log('PASS stricter upper and lower bounds, preview isolation, eligibility, real server replay and override rejection');
 }finally{
  if(server)await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
  for(const f of ['relay.sqlite','relay.sqlite-shm','relay.sqlite-wal'])if(fs.existsSync(path.join(dir,f)))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir)
 }
})().catch(e=>{console.error(e);process.exitCode=1});
