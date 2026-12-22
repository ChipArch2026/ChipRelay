'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),http=require('node:http'),{DatabaseSync}=require('node:sqlite'),{randomUUID}=require('node:crypto');
const {fixture}=require('./oversight.cjs'),S=require('../skills'),B=require('../snapshot.cjs'),E=require('../circuit-policy');
async function withModel(test){
 const fake={calls:[],flag:'ok'};
 const server=http.createServer(async(req,res)=>{
  let body='';for await(const b of req)body+=b;
  fake.calls.push(JSON.parse(body));
  if(fake.before){const fn=fake.before;fake.before=null;await fn()}
  const content=JSON.stringify({focus:fake.flag==='bad'?'E99':'E1',hypothesis:'冷角计数起点可能不一致。',nextCheck:'对照相同参考边沿复验 Cold 和 Nom。'});
  res.end(JSON.stringify({choices:[{message:{content}}]}))
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 try{await fixture(q=>test({...q,fake}),{model:'QA-loopback',endpoint:'http://127.0.0.1:'+server.address().port+'/v1/chat/completions'})}
 finally{server.closeAllConnections();await new Promise(ok=>server.close(ok))}
}
const spec={name:'锁定边界',body:'先比较计数起点，再核查有效标志。',description:'检查锁定周期裕量',match:'lock',type:'limit'};
async function prep(q,pid){
 const {designer,reviewer,manage,apply,api}=q;
 await manage(pid,designer,{kind:'contract',mid:'M1',fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA-'+k])),reason:'冻结测试计划'});
 await manage(pid,reviewer,{kind:'contractDecision',mid:'M1',approve:true,reason:'逐项确认'});
 const p=(await api(designer,'portfolio')).projects.find(p=>p.pid===pid),binding=p.mods[0].electrical.binding;
 const csv=['绑定版本,工况,指标,单位,实测,执行状态,来源',binding+',Nom,lock,cyc,25,OK,private-path-nom',binding+',Cold,lock,cyc,35,OK,private-path-cold'].join('\n');
 await apply(pid,designer,{kind:'run',id:'M1',csv,binding,file:'clock.csv',revision:'R1'})
}
function helper(q){
 const {api}=q,mid='M1';
 const read=(u,pid='A',detail=false,code)=>api(u,'skills',{action:'list',pid,...(detail?{mid}: {})},code);
 const send=(user,d,code)=>api(user,'skills',d,code);
 const data=async(user,action,fields={},pid='A')=>{
  const r=await read(user,pid,true);
  return {pid,action,stamp:r.stamp,request:randomUUID(),...(['preview','bind','unbind','run'].includes(action)?{mid,last:r.last}:{}),...fields}
 };
 const write=async(user,action,fields,pid,code)=>send(user,await data(user,action,fields,pid),code);
 const release=async(fields={})=>{
  const version=(await write(q.designer,'submit',{spec,...fields})).id;
  await write(q.reviewer,'review',{version,approve:true,reason:'逐条复核'});
  await write(q.boss,'publish',{version});return version
 };
 return {send,read,data,write,release}
}
async function run(q){
 const {boss,lead,designer,reviewer,grant,apply,plan,root,restart,fake}=q;
 const {read,send,data,write,release}=helper(q);
 const parsed=S.parse('\uFEFF---\r\nname: "clock-check"\r\ndescription: >-\r\n  compare\r\n  corners\r\n---\r\n# A\n<script>no()</script>');
 assert.deepEqual(parsed,{name:'clock-check',description:'compare corners',body:'# A\n<script>no()</script>'});assert.throws(()=>S.parse('---\nname: x'));
 assert.throws(()=>S.spec({...spec,type:'constructor'}));assert.throws(()=>S.parse('a'.repeat(18001)));
 await read(lead,'A',false,403);
 await write(reviewer,'submit',{spec},'A',403);
 const draft=await data(boss,'submit',{spec}),first=await send(boss,draft),v0=first.id;
 assert.equal((await send(boss,draft)).replayed,true);await send(boss,{...draft,spec:{...spec,name:'冲突'}},409);
 assert.equal((await read(designer,'A',true)).library.length,0);
 await write(boss,'review',{version:v0,approve:true,reason:'自行通过'},'A',403);
 await write(boss,'publish',{version:v0},'A',409);
 await write(reviewer,'review',{version:v0,approve:false,reason:'补充计数口径'});
 await write(boss,'publish',{version:v0},'A',409);
 const version=await release({version:v0});
 await write(designer,'submit',{version:v0,spec},'A',409);
 await write(designer,'share',{version,target:'B',enable:true},'A',403);
 await write(boss,'share',{version,target:'D',enable:true},'A',403);
 await write(designer,'bind',{version},'B',403);
 await write(boss,'share',{version,target:'B',enable:true});
 const shared=(await read(lead,'B')).library[0];assert(!shared.local&&!shared.author&&!shared.grants);assert.equal(shared.rev,2);
 await write(boss,'bind',{version},'B',403);
 await write(designer,'bind',{version});
 await write(designer,'run',{mode:'rule',version},'A',409);
 await prep(q,'A');await prep(q,'B');
 assert(!(await read(designer,'A',true)).pin.valid);
 const bind=await data(designer,'bind',{version});
 await send(designer,bind);await send(designer,{...bind,request:randomUUID()},409);
 await write(designer,'bind',{version},'B');
 const vr=await release({version,spec:{...spec,name:'新版锁定边界'}});
 assert.equal((await read(boss,'A',true)).pin.version,version);
 await write(designer,'run',{version:vr,mode:'rule'},'A',403);
 const rule=await data(designer,'run',{version,mode:'rule',result:{total:9999}});
 await send(designer,rule);assert((await send(designer,rule)).replayed);
 const r=(await read(reviewer,'A',true)).history[0];
 assert(r.current&&r.result.total===2&&r.result.failed===1&&r.result.focus[0].margin===-3&&r.result.focus[0].source==='private-path-cold'&&!r.advice);
 await write(designer,'run',{version,mode:'rule'},'B');
 const preview=await write(designer,'preview',{version});
 assert.equal(fake.calls.length,0);assert.doesNotMatch(JSON.stringify(preview.input),/private-path|星海|时钟设计|项目总监/);
 const ai=await data(designer,'run',{version,mode:'model',binding:preview.binding,confirm:true});
 await send(designer,{...ai,confirm:false},409);await send(designer,{...ai,binding:'changed'},409);assert.equal(fake.calls.length,0);
 fake.flag='bad';await send(designer,{...ai,request:randomUUID()},502);fake.flag='ok';
 assert.equal((await read(reviewer,'A',true)).history.length,1);
 await send(designer,ai);assert((await send(designer,ai)).replayed);assert.equal(fake.calls.length,2);
 assert.deepEqual(fake.calls[1].messages,preview.input.messages);
 assert.equal((await read(boss,'A',true)).history[0].advice.focus,'E1');
 const revoke=async()=>write(boss,'share',{version,enable:false,grant:(await read(boss)).library.find(v=>v.id===version).grants[0].grant});
 const bp=await write(designer,'preview',{version},'B');
 fake.before=revoke;
 await write(designer,'run',{version,mode:'model',binding:bp.binding,confirm:true},'B',403);
 const hidden=await read(lead,'B',true);
 assert(!hidden.pin.valid&&!hidden.pin.version&&hidden.history.length===1&&hidden.history[0].hidden&&!hidden.history[0].result&&!hidden.library.length);
 await write(boss,'share',{version,target:'B',enable:true});
 assert(!(await read(lead,'B',true)).pin.valid);
 await write(designer,'run',{version,mode:'rule'},'B',403);
 await write(designer,'bind',{version},'B');
 await grant('B',[{name:boss,role:'none'}]);
 assert.equal((await read(boss)).library.find(v=>v.id===version).grants[0].pid,null);
 await revoke();
 const cv=await release({spec:{...spec,name:'覆盖',type:'coverage'}});
 await write(designer,'bind',{version:cv});
 const binding=(await q.api(designer,'portfolio')).projects.find(p=>p.pid==='A').mods[0].electrical.binding;
 await apply('A',designer,{kind:'run',id:'M1',csv:'绑定版本,工况,指标,单位,实测,执行状态,来源\n'+binding+',Nom,lock,cyc,25,OK,private-path-nom',binding,file:'coverage.csv',revision:'R2'});
 await write(designer,'run',{version:cv,mode:'rule'});
 const gap=(await read(boss,'A',true)).history[0].result;
 assert(gap.missing===1&&gap.valid===1&&gap.failed===0&&gap.focus[0].condition==='Cold'&&gap.focus[0].value===null);
 await write(designer,'bind',{version});
 await apply('A',designer,{kind:'plan',id:'M1',plan:plan(2),reason:'改变接口约束'});
 const after=await read(boss,'A',true);assert(!after.pin.valid&&after.history.every(h=>!h.current));
 await write(designer,'run',{version,mode:'rule'},'A',409);
 await write(designer,'unbind');await write(boss,'retire',{version,reason:'旧版停用'});
 await write(designer,'bind',{version},'A',403);
 const history=await read(boss,'A',true);await restart();assert.deepEqual(await read(boss,'A',true),history);
 const copy=path.join(root,'backup'),restored=path.join(root,'restored');
 const backup=await B.snapshot(root,copy);await B.verify(copy);assert(backup.counts.skillEvents>=20);
 assert.deepEqual((await B.snapshot(copy,restored,true)).counts,backup.counts);
 const file=path.join(restored,'relay.sqlite'),db=new DatabaseSync(file);
 try{db.exec("UPDATE skill_events SET data=data||' ' WHERE seq=1")}finally{db.close()}
 await assert.rejects(B.audit(file),/Skill/);
 const liveDb=new DatabaseSync(path.join(root,'relay.sqlite'));
 try{liveDb.exec("UPDATE skill_events SET data=data||' ' WHERE seq=1")}finally{liveDb.close()}
 await read(boss,'A',true,409);
 console.log('PASS skills | import, independent review, fixed versions, project isolation, rule evidence, duplicate receipts, explicit model preview, invalid output, revocation in flight, stale plan, restart, restore and tamper detection',backup.counts.skillEvents)
}
module.exports={helper,prep,withModel};
if(require.main===module)withModel(run).catch(e=>{console.error(e);process.exitCode=1});
