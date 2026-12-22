'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const O=require('../optimizer.cjs'),S=require('../search.cjs'),N=require('../native-record'),C=require('../core'),D=require('../decision'),B=require('../bridge');
const x=require('../examples/native-run.json'),history=x.history,cfg=S.config(x.config),clone=structuredClone;
async function tests(){
 const checked=await N.unpack(x);
 assert.deepEqual(checked.rounds.map(r=>r.grade.passed),[16,21,21]);assert.equal(checked.best.id,'r03');
 for(const [i,r] of history.entries()){
  assert.deepEqual(r.result,require('../native/sample/'+r.id+'/result.json'));
  assert.deepEqual(checked.rounds[i].grade,r.grade);
  if(!i)continue;
  const prev=history.slice(0,i),o=S.shortlist(prev,cfg);
  assert.deepEqual(o,r.decision.options);assert.equal(S.hash(S.request(prev,cfg,o)),r.decision.promptHash);
  assert.equal(r.decision.method,'model');assert.ok(r.decision.generated>0);
  assert.equal(S.signature(o.find(t=>t.code===r.decision.code)),S.signature(r.params));
 }
 for(const fn of [r=>r.cases[0].power_uw=-1,r=>r.checks.reopened=false,r=>r.id='r02',r=>r.cases[0].load_pf=8,r=>r.params.ib=21,r=>r.cases[0].pm_deg=null]){
  const raw=clone(history[0].result);fn(raw);assert.throws(()=>S.grade(raw,history[0],cfg))
 }
 const tainted=clone(x);tainted.history[0].result.cases[0].gain_db++;await assert.rejects(()=>N.unpack(tainted),/摘要/);
 const fake=clone(x);fake.history[0].grade.passed=21;fake.best='r01';const entry=await N.project(C,fake,'study','工程师');
 const proj=entry.events.reduce((s,e)=>C.apply(s,e.a,e),C.blank());
 assert.deepEqual(proj.mods[0].runs.map(r=>r.pass),[16,21,21]);assert.match(proj.goal,/r03/);
 assert.throws(()=>S.config({power:401}));assert.throws(()=>S.config({minimum:4,rounds:2}));
 assert.throws(()=>O.joinArgs('copy','/tmp/sample','v1',{edits:['M1.w=1u','M1.w=2u']}));
 assert.throws(()=>O.joinArgs('copy','/tmp/sample','v1',{edits:['M1.w=1.2.3u']}));
 assert.throws(()=>O.joinArgs('run','/tmp/sample','v1',{params:cfg.start,source:{cds:'bad file',lib:'A',cell:'C'}}));
 const flow=require('../examples/AMP-joint.json'),draft=await B.draft(flow);
 assert.equal(B.inspect(flow).plan.singleChange,false);
 const m=proj.mods[0],r=C.last(m);
 m.plan={...m.plan,...draft};r.params={w_um:12,ib_ua:12,cc_pf:3};r.order=22;m.orders=[{n:22,flow}];
 const binding=D.token(C,proj,m),a={parameter:'w_um',value:8,extra:{cc_pf:2},target:'E6',estimate:20,hypothesis:'提高交越',risk:'复验过冲'};
 const compile=a=>D.compile(C,proj,m,{binding,...a}),batch=v=>D.batch(C,proj,m,{binding,proposals:[a,v]});
 const test=compile(a);assert.deepEqual(test.decision.next,{w_um:8,ib_ua:12,cc_pf:2});assert.equal(B.inspect(test.flow).count,12);
 assert.equal(batch({...a,extra:{cc_pf:4}}).length,2);
 assert.throws(()=>batch({...a,parameter:'cc_pf',value:2,extra:{w_um:8}}),/重复/);
 for(const extra of [{w_um:10},{cc_pf:1},{fake:2},{cc_pf:3},{ib_ua:999}])assert.throws(()=>compile({...a,extra}));
 const old=require('../examples/workflow.json');m.orders[0].flow=old;Object.assign(m.plan,await B.draft(old));
 assert.throws(()=>compile(a),/未开放/);
 const choice={...a};delete choice.extra;assert.match(compile(choice).flow.title,/单变量/);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'relay-test-')),before=process.env.RELAY_RUNS;
 process.env.RELAY_RUNS=tmp;
 const server=require('node:http').createServer((req,res)=>{req.resume();res.end(JSON.stringify({choices:[{message:{content:'{"choice":"D"}'}}]}))});
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const opts={workspace:'/tmp/replay',model:{name:'test',endpoint:'http://127.0.0.1:'+server.address().port+'/v1/chat/completions'},measure:async q=>history.find(t=>t.id===q.id).result};
  const run=await O.optimize(cfg,opts);assert.equal(run.best,'r03');assert.equal(run.history.length,3);await N.unpack(run);
  const stop=await O.optimize(cfg,{...opts,stop:()=>true});assert.equal(stop.status,'已停止');assert.equal(stop.history.length,0);
  const interrupted=await O.optimize(cfg,{...opts,capture:true,measure:async()=>({ok:false})});assert.equal(interrupted.status,'执行中断');assert.equal(interrupted.best,null);
  const rules=await O.optimize({...cfg,mode:'rules',minimum:1,rounds:1},opts);assert.match(rules.status,/未满足/);
 }finally{server.close();server.closeAllConnections();if(before===undefined)delete process.env.RELAY_RUNS;else process.env.RELAY_RUNS=before;
  if(path.dirname(tmp)===path.resolve(os.tmpdir())&&path.basename(tmp).startsWith('relay-test-'))fs.rmSync(tmp,{recursive:true,force:true})}
 console.log('PASS raw evidence, selection, measured import, joint edits, original workflow, orchestration replay, stop and fail closed')
}
tests().catch(e=>{console.error(e);process.exitCode=1});
