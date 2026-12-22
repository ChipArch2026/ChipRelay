'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const R=require('../reuse'),E=require('../circuit-policy'),Q=require('../circuit.cjs'),{preflight}=require('../audit-export.cjs'),start=require('../server.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'relay-knowledge-'));
let server,url;
async function ask(sid,op,args={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...args})});
 const x=await r.json();assert.equal(r.status,status,op+' '+(args.action?.kind||args.action||'')+' '+(x.error||''));return x
}
async function main(){
 const setup=await new Promise(ok=>{server=start({dir:tmp,port:0,onReady:data=>{url=data.url;ok(data.setup)}})});
 const pass=randomUUID(),join=async(name,code)=>(await ask('','register',{name,password:pass,code})).sid;
 const lead=await join('lead',setup),invite=async name=>join(name,(await ask(lead,'invite')).code);
 const design=await invite('design'),rev=await invite('rev'),only=await invite('only'),view=await invite('view');
 const get=async(pid,u=lead)=>(await ask(u,'portfolio')).projects.find(x=>x.pid===pid);
 const manage=async(pid,user,action)=>ask(user,'manage',{pid,action,stamps:[R.stamp(await get(pid,user))]});
 const fields=Object.fromEntries(Object.keys(E.fields).map(k=>[k,'f-'+k]));
 let csv;
 for(const pid of ['base','next']){
  const apply=(u,version,a)=>ask(u,'apply',{pid,version,a});
  await apply(lead,0,{kind:'create',pid,name:'项目'+pid,goal:'回放'});
  await ask(lead,'grant',{pid,revision:1,changes:[{name:'design',role:'editor'},{name:'rev',role:'reviewer'},{name:'view',role:'viewer'},...(pid==='next'?[{name:'only',role:'editor'}]:[])]});
  const isBase=pid==='base',plan={name:'IP',owner:'design',basis:'wake',deps:[],cases:isBase?['TT','SS']:['TT','SS','FF'],metrics:[{key:'lock',op:'<=',limit:isBase?32:28,unit:'cyc'},{key:'width',op:'>=',limit:4,unit:'ns'}]};
  await apply(lead,1,{kind:'plan',plan});
  await manage(pid,lead,{kind:'profile',line:'AFE',team:'MS',lead:'lead',stage:3,scope:'核对',due:'2027-01-01'});
  await manage(pid,lead,{kind:'ip',mid:'M1',name:'CLKGEN',process:'40LP',version:'2.3',source:'清单',path:'U0',maturity:'试用'});
  await manage(pid,design,{kind:'contract',mid:'M1',reason:'首版',fields});
  await manage(pid,rev,{kind:'contractDecision',mid:'M1',approve:true,reason:'核实'});
  if(isBase){
   csv='绑定版本,工况,指标,单位,实测,执行状态,来源\nbase.M1.v1,TT,lock,cyc,22,OK,a\nbase.M1.v1,SS,lock,cyc,30,OK,b\nbase.M1.v1,TT,width,ns,5,OK,c\nbase.M1.v1,SS,width,ns,4,OK,d';
   await apply(design,2,{kind:'run',id:'M1',csv:csv.replace('cyc,30','cyc,36'),file:'slow.csv',revision:'R0',binding:'base.M1.v1'});
   await manage(pid,lead,{kind:'techPublish',reason:'慢角异常'});
   const r=(await get(pid)).state.techReviews.at(-1),ref=r.items.find(x=>x.type==='circuit').ref;
   await manage(pid,lead,{kind:'techAssign',report:r.id,ref,owner:'design',reason:'锁定超时',due:'2027-01-02'});
   await apply(design,3,{kind:'run',id:'M1',csv,file:'run.csv',revision:'R1',binding:'base.M1.v1'});
   await apply(design,4,{kind:'submit',id:'M1',comment:'提交'});await apply(rev,5,{kind:'approve',id:'M1',comment:'核对'});
   await manage(pid,design,{kind:'techProof',id:'FIX001',source:'run.csv / SS',reason:'调整稳定计数'});
   await manage(pid,rev,{kind:'techClose',id:'FIX001',approve:true,reason:'复算 SS 已满足 32 周期'})
  }
 }
 const note={title:'唤醒稳定窗口 <clock>',observed:'SS 36 周期超时',cause:'复位释放与计数使能错位',remedy:'重新定义计数起点',scope:'CLKGEN 40LP',exclude:'异步唤醒',method:'逐角复核边沿和周期数'};
 const call=async(u,action,data={},code=200)=>ask(u,'knowledge',{action,stamps:[R.stamp(await get('base')),R.stamp(await get('next'))],...data},code);
 const list=async u=>(await ask(u,'knowledge',{action:'list'})).cards;
 const input={src:'base',mid:'M1',key:'lock',fix:'FIX001',confidence:'confirmed',note,source:{runHash:'fake'}};
 const reject={reason:'缺条件',approve:false},ok={reason:'核对工况与复验方法',approve:true};
 await call(view,'submit',input,403);await call(only,'submit',input,403);
 await call(design,'submit',{...input,key:'width'},409);
 await call(design,'submit',{...input,fix:''},400);
 await call(design,'submit',{...input,src:'next',stamps:[R.stamp(await get('next'))]},409);
 const first=(await call(lead,'submit',input)).event;
 assert.equal(first.source.fix.id,'FIX001');assert.match(first.source.fix.detail,/36/);
 assert.equal(first.source.worst.value,30);assert.equal(first.source.worst.margin,2);
 assert.notEqual(first.source.runHash,'fake');
 await call(lead,'review',{card:first.id,...ok},403);
 await call(rev,'review',{card:first.id,...reject});
 const x=(await call(design,'submit',{...input,card:first.id})).event;
 assert.equal(x.rev,2);const pair={card:x.id,dst:'next',dm:'M1'};
 await call(lead,'compare',pair,409);
 await call(rev,'review',{...pair,...ok});await call(rev,'review',{...pair,...ok},409);
 assert.deepEqual(await list(only),[]);await call(only,'compare',pair,403);
 const {report}=await call(view,'compare',pair);
 assert.deepEqual(report.rows.map(x=>x.kind),['recalc','fail','test']);assert.equal(report.rows[1].margin,-2);
 assert.equal((await list(lead))[0].status,'已发布');
 if(process.env.CR_KNOWLEDGE_UI==='1')await require('./knowledge-ui.cjs').team({url,lead,rev,only});
 const trial={...pair,reason:'按三角复验'};
 await call(view,'trial',trial,403);
 const results=await Promise.all([1,2].map(async()=>{const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+design},body:JSON.stringify({op:'knowledge',action:'trial',...trial,stamps:[R.stamp(await get('base')),R.stamp(await get('next'))]})});return r.status}));
 assert.deepEqual(results.sort(),[200,409]);
 const tr=(await list(lead))[0].uses[0],fb={card:x.id,trial:tr.id,outcome:'verified',reason:'满足新限值'};
 await call(design,'feedback',fb,409);await call(only,'feedback',fb,403);
 const nextcsv=csv.replaceAll('base.M1','next.M1').replace('cyc,30','cyc,27')+'\nnext.M1.v1,FF,lock,cyc,20,OK,e\nnext.M1.v1,FF,width,ns,4,OK,f';
 const apply=(u,version,a)=>ask(u,'apply',{pid:'next',version,a});
 await apply(design,2,{kind:'run',id:'M1',csv:nextcsv,file:'next.csv',revision:'R1',binding:'next.M1.v1'});
 await call(design,'feedback',fb,409);
 await apply(design,3,{kind:'submit',id:'M1',comment:'提交'});await apply(rev,4,{kind:'approve',id:'M1',comment:'独立复核'});
 await call(design,'feedback',fb);
 let cards=await list(lead);assert.equal(cards[0].uses[0].status,'复验通过');assert.equal(cards[0].uses[0].result.evidence.worst.margin,1);
 await call(design,'feedback',fb,409);
 const another=(await call(design,'trial',trial)).event;
 await call(design,'feedback',{...fb,trial:another.id},409);
 await call(design,'feedback',{...fb,trial:another.id,outcome:'counter',reason:'独立的反例说明'});
 assert.equal((await list(lead))[0].uses[1].status,'反例');
 assert(!JSON.stringify(await get('next',only)).includes('独立的反例说明'));
 const work=async u=>(await ask(u,'knowledge',{action:'list'})).followups;
 assert.equal((await work(lead))[0].status,'反例');assert.deepEqual(await work(only),[]);
 const retire={card:x.id,trial:another.id,reason:'停止使用并交由负责人修订'};
 await call(design,'retire',retire,403);await call(lead,'retire',retire);await call(lead,'retire',retire,409);
 assert.deepEqual(await work(lead),[]);assert.equal((await list(lead))[0].uses[1].status,'已停止沿用');
 const v3=(await call(design,'submit',{...input,card:x.id})).event;
 assert.equal((await list(lead))[1].status,'已发布');
 await call(rev,'review',{card:v3.id,...ok});await call(design,'compare',pair,409);
 assert.equal((await list(lead))[1].uses[0].status,'需复查');
 assert.equal((await work(lead))[0].owner,'design');assert.equal((await work(lead))[0].sourceStatus,'已换版');
 const p=await get('base');
 await manage('base',lead,{kind:'contract',mid:'M1',fields:{...fields,window:'修改观测窗口'},reason:'新测量方法'});
 assert.equal((await list(lead))[0].status,'待复验');
 await call(lead,'compare',{...pair,card:v3.id},409);
 await call(lead,'withdraw',{card:v3.id,stamps:[R.stamp(p)],reason:'旧调用'},409);
 await call(design,'withdraw',{card:v3.id,reason:'撤回'},403);
 await call(lead,'withdraw',{card:v3.id,reason:'停止使用此版'});
 assert((await list(lead)).every(x=>x.status==='已撤回'));
 await ask(lead,'grant',{pid:'next',revision:(await get('next')).revision,changes:[{name:'rev',role:'none'}]});
 assert((await list(rev)).every(x=>!x.uses.length));
 await ask(lead,'grant',{pid:'base',revision:(await get('base')).revision,changes:[{name:'rev',role:'none'}]});assert.deepEqual(await list(rev),[]);
 const snap=require('../snapshot.cjs'),dest=path.join(tmp,'copy'),saved=await snap.snapshot(tmp,dest);
 assert.equal(saved.counts.knowledgeEvents,12);await snap.verify(dest);
 const restored=path.join(tmp,'restored');await snap.snapshot(dest,restored,true);
 await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 await new Promise(ok=>{server=start({dir:restored,port:0,onReady:data=>{url=data.url;ok()}})});
 const fresh=(await ask('','login',{name:'lead',password:pass})).sid;
 assert.equal((await list(fresh))[1].uses[0].status,'需复查');
 const file=path.join(dest,'relay.sqlite'),db=new (require('node:sqlite').DatabaseSync)(file);
 db.exec("UPDATE knowledge_events SET data=json_set(data,'$.actor','design') WHERE seq=2");db.close();
 await assert.rejects(snap.audit(file),/知识事件/);
 console.log('PASS knowledge: FIX001 36 -> 30, limit 32 -> 28, -2 cyc and missing FF, independent target 27 (+1), 5 accounts, racing trials, owner follow-ups and retirement, counterexample, revisions, withdrawal, revoked ACLs, restore, tamper rejection')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server){await new Promise(ok=>{server.close(ok);server.closeAllConnections()})}fs.rmSync(tmp,{recursive:true,force:true})});
