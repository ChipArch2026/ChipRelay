'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const start=require('../server.cjs'),P=require('../portfolio');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-mgmt-')),pass=randomUUID();
let server,url;
const open=()=>new Promise(ok=>{server=start({port:0,dir,onReady:d=>{url=d.url;ok(d.setup)}})});
const close=()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()});
async function api(sid,op,body={},expected=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...body})});
 const data=await r.json();assert.equal(r.status,expected,op+' '+(data.error||''));return data
}
async function main(){
 const setup=await open(),join=async(name,code)=>(await api('','register',{name,password:pass,code})).sid;
 let boss=await join('负责人',setup);
 const add=async name=>join(name,(await api(boss,'invite')).code);
 const engineer=await add('验证'),reviewer=await add('复核'),reader=await add('只读');
 const list=async u=>(await api(u,'portfolio')).projects,stamp=p=>[p.pid,p.version,p.revision,p.state.rev];
 const change=async(u,pid,action,code=200)=>api(u,'manage',{pid,action,stamps:(await list(u)).filter(x=>x.pid===pid).map(stamp)},code);
 const profile={kind:'profile',lead:'负责人',stage:1,team:'SoC',line:'车载',scope:'时钟方案',due:'2027-02-03'};
 const ip={kind:'ip',name:'CLK',path:'TOP/CLK',version:'2.3',process:'40LP',source:'REF1',maturity:'量产'};
 for(const pid of ['A','B','C']){
  await api(boss,'apply',{pid,version:0,a:{kind:'create',pid,name:'项目'+pid,goal:'低功耗设计'}});
  await api(boss,'grant',{pid,revision:1,changes:[{name:'验证',role:'editor'},{name:'复核',role:'reviewer'},...(pid==='A'?[{name:'只读',role:'viewer'}]:[])]});
  await change(boss,pid,profile);await change(boss,pid,{...ip,process:pid==='C'?'65LP':'40LP'});
 }
 assert.equal((await list(reader)).length,1);await change(reader,'A',profile,403);
 const issue={kind:'issue',name:'CLK',process:'40LP',from:'2.3',to:'2.4',tests:'唤醒回归',allowHold:true,due:'2027-01-28',reason:'修复唤醒时序'};
 const stamps=(await list(boss)).slice(0,2).map(stamp);
 await api(boss,'manage',{action:issue,stamps:stamps.slice(0,1)},409);
 assert((await list(boss)).every(x=>!x.state.changes.length));
 const {id,count}=await api(boss,'manage',{action:issue,stamps});assert.equal(count,2);
 await change(boss,'A',{kind:'submitStage',reason:'资料齐备'},409);
 const decide={kind:'decide',id,owner:'验证',due:'2027-01-31',reason:'按缺陷范围处理',plan:'up'};
 await change(boss,'A',decide);await change(boss,'B',{...decide,plan:'hold'});
 await change(engineer,'A',{kind:'proof',id,proofs:['报告']},400);
 const proof={kind:'proof',id,proofs:['交付清单','唤醒回归报告']},review={kind:'review',id,approve:true,reason:'与本版一致'};
 await change(engineer,'A',proof);await change(boss,'A',review,403);await change(engineer,'A',review,403);
 await change(reviewer,'A',{...review,approve:false});await change(reviewer,'A',review,400);
 await change(engineer,'A',proof);await change(reviewer,'A',review);
 await change(engineer,'B',{...proof,proofs:['冻结配置','不可达依据']});await change(reviewer,'B',review);
 let ps=await list(boss);
 assert.deepEqual(ps.map(x=>x.state.ips[0].version),['2.4','2.3','2.3']);assert.equal(ps[0].state.history[0].ips[0].version,'2.3');
 const task={kind:'task',name:'排期',owner:'验证',resource:'EDA-1',start:'2027-01-03',end:'2027-01-05',percent:70,deliverable:'清单'};
 await change(boss,'A',task);await change(boss,'B',task);ps=await list(boss);
 assert.equal(P.conflicts(ps).length,2);assert.equal(P.conflicts(await list(reader)).length,0);
 await change(boss,'B',{...task,id:ps[1].state.work[0].id,start:'2027-01-06',end:'2027-01-07'});assert.equal(P.conflicts(await list(boss)).length,0);
 const job=ps[0].state.work[0].id;
 await change(engineer,'A',{kind:'deliver',id:job,reason:'报告-1'});await change(reviewer,'A',{kind:'accept',id:job,approve:true,reason:'已核对'});
 await change(boss,'A',{kind:'submitStage',reason:'评审附件-1'});await change(reviewer,'A',{kind:'reviewStage',approve:true,reason:'已核对'});
 await change(boss,'A',{kind:'advance',due:'2027-03-08'});
 await api(boss,'grant',{pid:'A',revision:2,changes:[{name:'只读',role:'none'}]});
 assert.deepEqual(await list(reader),[]);
 const snap=require('../snapshot.cjs'),backup=path.join(dir,'backup'),copy=path.join(dir,'restored');
 const saved=await snap.snapshot(dir,backup);
 assert(saved.counts.managementEvents>0);
 await snap.snapshot(backup,copy,true);
 assert.deepEqual(await snap.audit(path.join(copy,'relay.sqlite')),saved.counts);
 const frozen=structuredClone((await list(boss))[0].state);frozen.profile.stage=3;
 assert(P.blockers(frozen,{mods:[{code:'done',measurement:1}]}).some(t=>t.includes('复验')));
 assert(!P.blockers(frozen,{mods:[{code:'done',measurement:2}]}).some(t=>t.includes('IP 升级后')));
 assert(P.blockers(frozen,{mods:[{code:'done',measurement:2}]}).some(t=>t.includes('验收数据')));
 await close();await open();boss=(await api('','login',{name:'负责人',password:pass})).sid;
 ps=await list(boss);assert.equal(ps[0].state.profile.stage,2);assert.equal(ps[1].state.changes[0].closed,true);
 assert.equal(ps[0].version,1);assert.equal(ps[0].state.audit.length,ps[0].state.rev);
 console.log('PASS: management, project isolation, ECO atomicity, independent review, exception, load, stage, persistence')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server?.listening)await close();fs.rmSync(dir,{recursive:true,force:true})});
