'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const V=require('../vt-record'),N=require('../native-record'),C=require('../core'),O=require('../vt-run.cjs');
const raw=require('../examples/vt-spectre.json'),browser=require('../examples/vt-ng.json');
async function main(){
 const a=await V.review(raw),b=await V.review(browser);
 for(const report of [a,b]){
  assert.deepEqual(report.rows.map(x=>x.valid),[6,27,27]);assert.deepEqual(report.rows.map(x=>x.passed),[156,189,189]);
  assert.equal(report.best.id,'r03');assert.equal(V.label(report.best.cases[report.best.worst.ugbw_mhz.num]),'1.62 V · 85 °C · 16 pF')
 }
 let checks=0;
 for(const [i,t] of a.rows.entries()){
  assert.deepEqual(require('../native/vt-sample/'+t.id+'/summary.json'),raw.history[i].result);
  const u=b.rows[i];assert.deepEqual(t.params,u.params);
  for(const [j,c] of t.cases.entries()){
   assert.equal(V.label(c),V.label(u.cases[j]));
   for(const m of V.metrics){assert.equal(c.bad.includes(m.key),u.cases[j].bad.includes(m.key));checks++}
  }
 }
 assert.equal(checks,567);
 const e=await V.project(C,raw,'p9','工程师');
 const project=e.events.reduce((s,x)=>C.apply(s,x.a,x),C.blank());
 assert.deepEqual(project.mods[0].runs.map(t=>t.pass),[156,189,189]);assert.ok(project.mods[0].runs[0].cells.every(c=>c.source.includes('metrics')));
 for(const f of [
  r=>r.groups.pop(),r=>r.groups[1]=r.groups[0],r=>r.groups[0].cases[1].load_pf=5,r=>r.groups[0].cases[2].power_uw=-4,
  r=>r.groups[0].cases[0].pm_deg=null,r=>r.params.w=10,r=>r.limits.pm_deg[1]=50,r=>r.groups[0].sha256['ac.csv']='',r=>r.netlist='f'.repeat(64)
 ]){
  const x=structuredClone(raw),h=x.history[0];f(h.result);h.resultHash=await V.digest(h.result);await assert.rejects(()=>V.review(x))
 }
 const partial=structuredClone(raw);partial.history.pop();await assert.rejects(()=>V.review(partial));
 const fake=structuredClone(browser);let h=fake.history[1],g=h.result.groups[0];g.cases[1].gain_db=60;g.sha256['metrics.json']=await V.digest(g.cases);h.resultHash=await V.digest(h.result);
 await assert.rejects(()=>V.review(fake),/日志/);
 for(const answer of ['EXISTS','ABSENT']){
  let n=0;const trial=O.dispatch([], '/tmp/demo',async()=>{if(++n===1)throw Error('Wsl/Service/0x8007274c');return n===2?answer:'ok'});
  if(answer==='EXISTS'){await assert.rejects(()=>trial,/保留现场/);assert.equal(n,2)}else{assert.equal(await trial,'ok');assert.equal(n,3)}
 }
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'vt-record-')),old=process.env.RELAY_RUNS;
 try{
  process.env.RELAY_RUNS=temp;
  const src=await O.select('sample',['r03','r02']);assert.deepEqual(src.plan.map(p=>p.id),['r02','r03']);
  await assert.rejects(()=>O.select('sample',['r03','r03']));await assert.rejects(()=>O.select('sample',['r04']));
  const hooks={workspace:'/tmp/replay',measure:p=>raw.history.find(h=>h.result.id===p.id).result};
  const ok=await O.run(src,hooks);assert.equal(ok.best,'r03');assert.equal((await V.review(ok)).rows.length,2);
  let flag=false;const stop=await O.run(src,{...hooks,stop:()=>flag,progress:x=>flag=!!x.history.length});
  assert.equal(stop.status,'已停止');assert.equal(stop.history.length,1);await assert.rejects(()=>V.review(stop));
  const bad=await O.run(src,{...hooks,measure:async()=>{throw Error('test')}});assert.equal(bad.status,'执行中断');assert.equal(bad.history.length,0);
 }finally{if(old===undefined)delete process.env.RELAY_RUNS;else process.env.RELAY_RUNS=old;
  if(path.dirname(temp)===path.resolve(os.tmpdir())&&path.basename(temp).startsWith('vt-record-'))fs.rmSync(temp,{recursive:true,force:true})}
 console.log('PASS 81 cases, 567 cross-engine decisions, 162 ngspice logs, version checks, incomplete and tampered data, safe interruption, verified matrix')
}
main().catch(e=>{console.error(e);process.exitCode=1})
