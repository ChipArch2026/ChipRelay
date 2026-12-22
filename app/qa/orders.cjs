'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const C=require('../core.js'),B=require('../bridge.js'),Z=require('../fflate.js'),start=require('../server.cjs');
const source=fs.existsSync('examples/验证单档案.json')?'examples/验证单档案.json':'qa/orders-project.json';
const {events}=JSON.parse(fs.readFileSync(source,'utf8'));
const replay=ev=>ev.reduce((p,e)=>C.apply(p,e.a,e),C.blank());
const base=replay(events.slice(0,-2)),pending=replay(events.slice(0,-1)),done=replay(events);
const j=events.at(-2).a,a=events.at(-1).a,id=a.id,m=C.get(pending,id),owner=m.plan.owner;
const apply=(p,a,user=owner,admin=false)=>C.apply(p,a,{user,admin,team:true,users:[owner,'复核员','同事','林清']});
assert.equal(C.statuses(pending)[id].label,'待回传');
assert.equal(C.statuses(done)[id].code,'ready');
const prompt=C.reviewPrompt(done,C.get(done,id));
const context=JSON.parse(prompt.split('输入数据\n').at(-1)).chipSkills;
assert.equal(context.baseline.cc_pf,2);assert.equal(context.retest.cc_pf,2.5);
assert.deepEqual(context.logs.find(x=>x[0]==='E9'),['E9','5 / 6','11 / 12']);
assert(!prompt.includes('sandboxed run')&&!prompt.includes('No. of Data Rows'));
assert.equal(C.statuses(done).M3.code,'stale');
assert.deepEqual(C.get(done,id).runs.slice(-2).map(r=>r.pass),[20,21]);
assert.throws(()=>apply(pending,a,'复核员'),/执行人/);
assert.throws(()=>apply(pending,j),/已有/);
assert.throws(()=>apply(pending,{kind:'run',id}),/待回传/);
assert.throws(()=>apply(done,a),/过期/);
assert.throws(()=>apply(pending,{kind:'submit',id,comment:'done'}),/检查/);
assert.throws(()=>apply(base,{...j,flow:{...j.flow,nodes:j.flow.nodes.map(n=>n.id==='base'?{...n,config:{...n.config,plan:n.config.plan.replace('27','29')}}:n)}}),/摘要/);
assert.throws(()=>apply(base,j,'同事'),/负责人/);
const cancel=apply(pending,{kind:'withdraw',id,n:a.n,reason:'换版本'});
assert.throws(()=>apply(cancel,a),/过期/);
const newPlan=apply(pending,{kind:'plan',id,plan:{...m.plan,basis:'新的测试台'},reason:'新版本'});
assert.throws(()=>apply(newPlan,a),/过期/);
const dep=apply(base,{kind:'plan',id,plan:{...m.plan,deps:['M1']},reason:'依赖上游'});
const q=apply(dep,{...j,binding:C.sig(dep,C.get(dep,id))});
const change=apply(q,{kind:'plan',id:'M1',plan:{...q.mods[0].plan,basis:'新基准'},reason:'修改工况'},owner,true);
assert.equal(C.orderStatus(change,change.mods[1],change.mods[1].orders[0]),'版本过期');
assert.throws(()=>apply(change,{...a,n:q.version}),/过期/);
const alter=fn=>{
 const z=Z.unzipSync(Buffer.from(a.data,'base64')),r=JSON.parse(Z.strFromU8(z['record.json']));
 fn(z,r);z['record.json']=Z.strToU8(JSON.stringify(r));
 return {...a,data:Buffer.from(Z.zipSync(z)).toString('base64')};
};
const bad=[
 [z=>delete z['raw/1.log'],/数量/],
 [(z,r)=>{r.partial=true},/中断/],
 [(z,r)=>{r.flow.relay.uid='other';z['workflow.json']=Z.strToU8(JSON.stringify(r.flow))},/编号/],
 [(z,r)=>{r.raw[0].log+='\nFatal: test';z['raw/1.log']=Z.strToU8(r.raw[0].log)},/仿真异常/],
 [(z,r)=>{r.raw[0].input+='\n';z['raw/1.cir']=Z.strToU8(r.raw[0].input)},/网表/],
 [(z,r)=>{r.raw[0].measures.gain_db=0},/原始日志/],
 [(z,r)=>{r.experiments[0].tests[0].data.pm_deg=80;r.results[0].experiments=r.experiments},/复算/],
 [z=>{z['checks.csv']=Z.strToU8(Z.strFromU8(z['checks.csv']).replace('未过','通过'))},/checks.csv/],
 [(z,r)=>{r.trace[0].state='error'},/流程节点/],
 [(z,r)=>{r.experiments[0].tests[0].sources=[2,1];r.results[0].experiments=r.experiments},/索引/]
];
for(const [fn,err] of bad)assert.throws(()=>apply(pending,alter(fn)),err);
assert.equal(C.get(pending,id).runs.length,2);
const invalid=alter(bad[7][0]);
console.log('PASS: two rounds from ngspice, 10 damaged records, order ownership, timestamp-independent replay prevention, withdrawal, upstream and local changes');
async function team(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chiprelay-orders-')),password=crypto.randomUUID();
 let server,url;
 const open=()=>new Promise(resolve=>{server=start({port:0,dir,onReady:i=>{url=i.url;resolve(i.setup)}})});
 const close=()=>new Promise(res=>{server.close(res);server.closeAllConnections()});
 const call=async(op,sid,body={},expect=200)=>{
  const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(sid||'')},body:JSON.stringify({op,...body})});
  const v=await r.json();assert.equal(r.status,expect,op+' '+(v.error||''));return v
 };
 try{
  const setup=await open(),reg=async(name,code)=>(await call('register','',{name,password,code})).sid;
  const admin=await reg('负责人',setup),join=async name=>reg(name,(await call('invite',admin)).code);
  const exec=await join(owner),peer=await join('复核员');
  const pid=base.id;let version=0;
  const send=async(sid,a,expect=200)=>{
   const res=await call('apply',sid,{pid,version,a},expect);if(res.entry)version++;return res
  };
  // Same frozen module and sequence as the browser-generated order. No demo flag on the server.
  for(const {a:cmd} of events.slice(0,-2)){
   if(cmd.kind==='create'){
    await send(admin,{...cmd,demo:false});
    await call('grant',admin,{pid,revision:1,changes:[{name:owner,role:'editor'},{name:'复核员',role:'reviewer'}]});
   }
   else if(cmd.kind==='plan')await send(admin,{...cmd,plan:{...cmd.plan,owner:'负责人'}});
   else if(cmd.kind==='approve')await send(peer,cmd);
   else if(cmd.kind==='task')await send(admin,{...cmd,owner:'负责人'});
   else await send(admin,cmd);
  }
  await send(peer,j,403);await send(admin,j);await send(peer,a,403);
  await send(exec,invalid,400);await send(exec,a);await send(exec,a,400);
  await send(admin,{kind:'submit',id,comment:'已检查两轮'});
  const approve={kind:'approve',id,comment:'已独立检查'};
  await send(exec,approve,403);await send(admin,approve,400);await send(peer,approve);
  const before=await call('read',peer,{pid});await close();await open();
  const sid=(await call('login','',{name:'复核员',password})).sid;
  const after=await call('read',sid,{pid});assert.deepEqual(before,after);
  const restored=after.events.reduce((p,e)=>C.apply(p,e.a,{...e,users:['负责人',owner,'复核员'],team:true}),C.blank());
  assert.equal(C.statuses(restored)[id].label,'已复核');
  assert.equal(C.get(restored,id).orders.at(-1).receipt.user,owner);
  console.log('PASS: SQLite team API, dispatch, executor upload, damaged CSV rejected server-side, independent third reviewer, database reopen');
 }finally{
  if(server?.listening)await close();
  for(const f of ['relay.sqlite','relay.sqlite-shm','relay.sqlite-wal'])if(fs.existsSync(path.join(dir,f)))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir);
 }
}
team().catch(e=>{console.error(e);process.exitCode=1});
