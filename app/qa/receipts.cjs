'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const start=require('../server.cjs'),P=require('../portfolio');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-receipt-')),pass=randomUUID();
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
 const packet=async(u,action,pid='A',request=randomUUID())=>{
  const ps=await list(u);return {pid,request,requester:'负责人',stamps:ps.filter(x=>action.kind==='issue'?['A','B'].includes(x.pid):x.pid===pid).map(stamp),action}
 };
 const issue={kind:'issue',name:'CLK',process:'40LP',from:'2.3',to:'2.4',tests:'唤醒复验',allowHold:true,due:'2027-01-28',reason:'核对变更'};
 const data=await packet(boss,issue);
 const results=await Promise.all(Array.from({length:8},()=>api(boss,'manage',data)));
 assert.equal(new Set(results.map(x=>x.id)).size,1);assert.equal(results.filter(x=>x.replayed).length,7);
 assert.equal(results[0].count,2);assert.deepEqual((await list(boss)).map(x=>x.state.changes.length),[1,1,0]);
 await api(boss,'manage',{...data,action:{...issue,to:'2.5'}},409);
 await api(engineer,'manage',data,403);
 await api(boss,'manage',{...data,request:'bad'},400);
 await api(boss,'manage',{...data,request:randomUUID()},409);
 const task=await packet(boss,{kind:'task',name:'电路检查',start:'2027-01-01',end:'2027-01-03',percent:20,resource:'验证席位',owner:'验证',deliverable:'复测报告'});
 const pending=await api(boss,'manage',task);assert.equal(pending.replayed,false);
 await close();await open();
 const again=(await api('','login',{name:'负责人',password:pass})).sid;
 assert.equal((await api(again,'manage',task)).replayed,true);
 assert.equal((await list(again))[0].state.work.length,1);
 await api(again,'grant',{pid:'B',revision:2,changes:[{name:'复核',role:'none'}]});
 await api(again,'manage',data,403);
 const snap=require('../snapshot.cjs'),save=path.join(dir,'copy'),v=await snap.snapshot(dir,save);
 assert.equal(v.counts.managementReceipts,2);await snap.verify(save);
 const f=path.join(save,'relay.sqlite'),db=new(require('node:sqlite').DatabaseSync)(f);
 db.exec("UPDATE management_receipts SET result='{}'");db.close();
 await assert.rejects(snap.audit(f),/回执/);
 console.log('PASS management receipts | 8 concurrent submissions, 2 projects, conflict, actor, ACL revision, restart, snapshot, tamper')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server?.listening)await close();fs.rmSync(dir,{recursive:true,force:true})});
