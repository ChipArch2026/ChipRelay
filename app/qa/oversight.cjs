'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto'),start=require('../server.cjs'),P=require('../portfolio'),O=require('../oversight'),B=require('../snapshot.cjs');
async function fixture(test,extra={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'relay-oversight-'));
 const password=randomUUID(),sessions=new Map();
 let server,url;
 const open=()=>new Promise(ok=>{server=start({...extra,dir:root,port:0,sosConfig:null,onReady:d=>{url=d.url;ok(d.setup)}})});
 const close=()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 const api=async(user,op,extra={},code=200)=>{
  const r=await fetch(url+'/api',{method:'POST',headers:{Authorization:'Bearer '+(sessions.get(user)||''),'Content-Type':'application/json'},body:JSON.stringify({op,...extra})});
  const d=await r.json();assert.equal(r.status,code,op+' '+code+' '+(d.error||''));return d
 };
 const boss='项目总监',lead='芯片主管',designer='时钟设计',reviewer='验证负责人';
 const create=async name=>sessions.set(name,(await api('','register',{name,password,code:name===boss?await open():(await api(boss,'invite')).code})).sid);
 const state={},manage=async(p,user,action,code=200)=>{
  const t=state[p];
  const d=await api(user,'manage',{pid:p,requester:user,request:randomUUID(),action,stamps:[[p,t.version,t.acl,t.rev]]},code);
  if(code===200)t.rev++;
  return d
 };
 const apply=async(pid,user,a)=>{const t=state[pid];await api(user,'apply',{pid,version:t.version,a});t.version++};
 const grant=async(pid,changes)=>{const t=state[pid];t.acl=(await api(t.owner,'grant',{pid,revision:t.acl,changes})).revision};
 const plan=n=>({name:'低功耗唤醒',owner:designer,basis:'时钟边界 R'+n,deps:[],cases:['Nom','Cold'],metrics:[{key:'lock',op:'<=',limit:32,unit:'cyc'}]});
 try{
  for(const name of [boss,lead,designer,reviewer])await create(name);
  for(const [i,pid] of ['A','B','C','D'].entries()){
   const owner=i?lead:boss,t=state[pid]={pid,version:0,acl:1,rev:0,owner};
   await apply(pid,owner,{kind:'create',pid,name:['采集一代','采集二代','传感项目','隐匿工程 D4'][i],goal:'芯片唤醒设计'});
   const changes=[{name:designer,role:'editor'},{name:reviewer,role:'reviewer'}];
   if(i===1||i===2)changes.push({name:boss,role:i===1?'reviewer':'viewer'});
   await grant(pid,changes);
   await apply(pid,designer,{kind:'plan',plan:plan(1)});
   const profile={kind:'profile',line:i%2?'工业控制':'低功耗系统',stage:3,lead:owner,team:'时钟组',scope:'启停与低功耗唤醒',due:P.add(P.today(),7)};
   await manage(pid,owner,profile);
   if(!i)for(let k=1;k<=23;k++)await manage(pid,owner,{...profile,due:P.add(P.today(),7+k),reason:'设计排程 '+k});
   await manage(pid,owner,{kind:'task',name:['接口时序复验','复位脉宽复核','全温唤醒检查','隐匿交付'][i],owner:designer,resource:i===2?'无':'验证席位 01',start:P.add(P.today(),-4),end:P.add(P.today(),-1),percent:i===2?10:60,deliverable:'角点报告及版本'});
   t.task='T'+t.rev;
   if(i)await manage(pid,designer,{kind:'deliver',id:t.task,reason:'对照波形和验证记录'})
  }
  await test({url,api,boss,lead,designer,reviewer,state,manage,apply,plan,grant,root,sessions,
   restart:async()=>{await close();await open();for(const name of sessions.keys())sessions.set(name,(await api('','login',{name,password})).sid)}
  })
 }finally{if(server?.listening)await close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5})}
}
async function run(q){
 const {api,boss,lead,designer,reviewer,state,manage,apply,plan,grant,restart,root}=q;
 const view=()=>api(boss,'oversight'),read=(r,before=0,size=10,code=200)=>api(boss,'oversightHistory',{pid:r.pid,revision:r.revision,seq:r.seq,before,size},code);
 const a=await view(),row=(data,id)=>data.rows.find(x=>x.pid===id);
 assert.deepEqual(a.rows.map(x=>x.pid).sort(),['A','B','C']);
 assert.deepEqual(a.work.filter(x=>x.review).map(x=>x.pid),['B']);
 assert(a.work.every(x=>x.late)&&!JSON.stringify(a).includes('隐匿'));
 assert.deepEqual(a.clashes.map(x=>x.sum).sort(),[120,130]);
 assert.deepEqual(a.rows,O.build((await api(boss,'portfolio')).projects,boss).rows);
 const orig=row(a,'A'),orders=[];let before=0;
 do{const d=await read(orig,before);orders.push(...d.items.map(x=>x.seq));before=d.before}while(before);
 assert.deepEqual(orders,Array.from({length:orig.seq},(_,i)=>orig.seq-i));
 await read(orig,0,51,400);await read(orig,-1,5,400);await read({pid:'D',revision:2,seq:3},0,10,403);
 const verdict={kind:'accept',approve:true,reason:'核对本版结果'};
 await manage('C',boss,{...verdict,id:state.C.task},403);
 await manage('A',designer,{kind:'deliver',id:state.A.task,reason:'测试记录'});
 await read(orig,0,10,409);await manage('A',designer,{...verdict,id:state.A.task},403);
 await apply('B',designer,{kind:'plan',id:'M1',plan:plan(2),reason:'接口边界更新'});
 assert((await view()).work.some(w=>w.pid==='B'&&w.stale&&w.review));
 await manage('B',boss,{...verdict,id:state.B.task},409);
 await manage('B',boss,{...verdict,id:state.B.task,approve:false});
 await manage('B',designer,{kind:'deliver',id:state.B.task,reason:'补齐新版本'});
 await manage('B',boss,{...verdict,id:state.B.task});
 const old=row(await view(),'C');
 await grant('C',[{name:boss,role:'none'}]);await read(old,0,10,403);
 const revoked=await view();assert(!JSON.stringify(revoked).includes('传感项目')&&!revoked.clashes.length);
 await grant('C',[{name:boss,role:'viewer'}]);await read(old,0,10,403);
 const rounds=Number(process.env.RELAY_QA_ROUNDS||4);
 assert(Number.isInteger(rounds)&&rounds>0&&rounds<=100);
 const samples=[],C=require('../core'),users=[boss,lead,designer,reviewer];
 for(const pid of ['A','B','C']){
  const started=performance.now(),v=pid==='B'?2:1;
  for(let n=1;n<=rounds;n++){
   const binding=pid+'.M1.v'+v,csv='绑定版本,工况,指标,单位,实测,执行状态,来源\n'+['Nom','Cold'].map((c,j)=>binding+','+c+',lock,cyc,'+(20+j+n%9)+',OK,design-'+pid+'-'+n+'-'+j).join('\n');
   await apply(pid,designer,{kind:'run',id:'M1',csv,binding,file:'wake-'+n+'.csv',revision:'R'+n});
   await apply(pid,designer,{kind:'submit',id:'M1',comment:'时钟复核 R'+n});
   await apply(pid,reviewer,{kind:'approve',id:'M1',comment:'独立核对 '+n})
  }
  const ms=Math.round(performance.now()-started),events=(await api(boss,'read',{pid})).events;
  const frozen=JSON.stringify(events),t=performance.now();
  const ref=events.reduce((p,e)=>C.apply(p,e.a,{...e,team:true,users}),C.blank());
  const mid=performance.now(),copy=C.replay(events,users),end=performance.now();
  assert.deepEqual(copy,ref);assert.equal(JSON.stringify(events),frozen);
  assert.throws(()=>C.replay([...events,{...events.at(-1),a:{kind:'unknown'}}],users));
  assert.deepEqual(C.replay(events,users),ref);
  samples.push({pid,rounds,ms,version:state[pid].version,referenceMs:+(mid-t).toFixed(2),replayMs:+(end-mid).toFixed(2)})
 }
 const check=async()=>{
  const small=await view(),full=await api(boss,'portfolio');
  assert.deepEqual(small.rows,O.build(full.projects,boss).rows);
  assert(full.projects.every(p=>p.mods[0].code==='done'&&p.version===state[p.pid].version));
  assert(!JSON.stringify(small).includes('design-A-'));
  return small
 };
 const snap=await check();await restart();assert.deepEqual((await check()).rows,snap.rows);
 const backup=await B.snapshot(root,path.join(root,'copy'));await B.verify(path.join(root,'copy'));
 assert.equal(backup.counts.events,Object.values(state).reduce((sum,t)=>sum+t.version,0));
 const summary={roundsPerProject:rounds,measuredRows:rounds*6,independentChecks:rounds*3,engineering:backup.counts.events,samples};
 if(process.env.RELAY_GROWTH_FILE)fs.writeFileSync(process.env.RELAY_GROWTH_FILE,JSON.stringify(summary,null,2),{flag:'wx'});
 console.log('PASS oversight | mixed roles, concealed project, overload, stale approval, cursor, ACL, restart and backup',JSON.stringify(summary))
}
module.exports={fixture,run};
if(require.main===module)fixture(run).catch(e=>{console.error(e);process.exitCode=1});
