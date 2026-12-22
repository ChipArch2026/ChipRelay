'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const S=require('../silicon'),R=require('../reuse'),E=require('../circuit-policy'),start=require('../server.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'relay-silicon-'));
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
 const pid='base',call=(u,action,data={},code=200)=>ask(u,'silicon',{pid,action,...data},code);
 const list=async(u=lead)=>(await call(u,'list')).cases;
 const p=await get(pid),stamp=R.stamp(p);
 const input={stamp,mid:'M1',key:'lock',spin:'A0',lot:'L17',program:'AT-4',station:'ATE-01',calibration:'CAL-111',method:'从使能到稳定锁定',mapping:'按电压温度映射，不推定工艺角',tolerance:'2',uncertainty:'1',
  dies:[{wafer:'W1',die:'01'},{wafer:'W2',die:'01'}],conditions:[{name:'1.8 V, 25 C',ref:'TT'},{name:'1.62 V, 85 C',ref:'SS'}]};
 await call(only,'list',{},403);await call(view,'plan',input,403);
 await call(design,'plan',{...input,dies:[input.dies[0],input.dies[0]]},400);
 await call(design,'plan',{...input,tolerance:'-1'},400);await call(design,'plan',{...input,uncertainty:'NaN'},400);
 await call(design,'plan',{...input,conditions:[{name:'25 C',ref:'FF'}]},400);
 await call(lead,'plan',{...input,stamp:[]},409);
 const e=(await call(lead,'plan',{...input,source:{runHash:'forged'}})).event,plan=e.plan;
 assert.equal(plan.source.runHash,p.mods[0].electrical.runHash);
 assert.deepEqual(plan.conditions.map(x=>x.simulation),[22,30]);
 const campaign=e.id,ctx=rev=>({campaign,stamp,rev}),approve={...ctx(1),accept:true,reason:'冻结参考条件'};
 await call(lead,'approve',approve,403);await call(rev,'approve',approve);
 await call(rev,'approve',approve,409);await call(lead,'plan',input,409);
 const build=(rn,vs,trace=rn)=>[S.header,...S.expected(plan).map((y,i)=>[...y.fields,rn,vs[i],'OK',trace+'/d'+i])];
 const bad=build('R1',['25','34','21','32']),raw=S.encode(bad);
 const good=S.encode(build('R2',['23','31','21','30']));
 const pre=(raw,status=200,n=2)=>call(design,'preview',{...ctx(n),raw},status);
 const check=await pre(raw),a=check.report;
 assert.deepEqual(a.cells.map(x=>x.kind),['drift','fail','pass','guard']);
 assert.deepEqual(a.stats,{expected:4,records:4,executed:4,valid:4,failed:1,guard:1,drift:2,affected:2,open:3});
 assert.equal(a.min.margin,-2);assert.equal(a.max.delta,4);assert.equal(a.groups[0].bias,1);
 assert.equal(S.calc('0.3',0.2,0.4,'<=',0.1,0.1).kind,'pass');
 assert.equal(S.calc('3.999',4,4,'>=',1,0).kind,'fail');
 assert.equal(S.calc('4',4,4,'>=',0,0).kind,'pass');
 assert.equal(S.calc('-1.5',-1,-2,'>=',0.4,0.2).kind,'drift');
 for(const col of [0,1,2,3,4,5,6,7,8,9,10,11,12]){
  const z=structuredClone(bad);z[1][col]='other';await pre(S.encode(z),400)
 }
 for(const val of ['','NaN','-Infinity','0x12','1e900','1e-501',' ']){
  const z=structuredClone(bad);z[1][13]=val;
  assert.equal((await pre(S.encode(z))).report.cells[0].kind,'invalid')
 }
 const broken=structuredClone(bad);broken.pop();broken.push(broken[1]);broken[2][14]='FAIL';broken[3][15]='';
 const faults=(await pre(S.encode(broken))).report;assert.deepEqual(faults.cells.map(x=>x.kind),['duplicate','error','invalid','missing']);assert.equal(faults.stats.valid,0);
 assert.equal((await list())[0].rounds.length,0);
 const post={...ctx(2),raw,hash:check.hash,reason:'初测',stats:{open:0}};
 await call(design,'run',{...post,raw:good},409);await call(view,'run',post,403);
 if(process.env.CR_SILICON_UI==='1')await require('./silicon-ui.cjs').team({url,design,view,only,raw});
 const statuses=await Promise.all([1,2].map(async()=>{const res=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+design},body:JSON.stringify({pid,op:'silicon',action:'run',...post})});return res.status}));
 assert.deepEqual(statuses.sort(),[200,409]);
 const initial=(await list())[0];assert.equal(initial.status,'待整改');assert.equal(initial.rounds[0].stats.open,3);assert(!JSON.stringify(initial).includes('实测值'));
 const knowledge={src:pid,mid:'M1',key:'lock',silicon:campaign,note,confidence:'hypothesis',stamps:[stamp]};
 await ask(design,'knowledge',{action:'submit',...knowledge},409);
 await call(rev,'close',{...ctx(3),accept:true,reason:'绕过整改'},403);
 const address={...ctx(3),category:'测试系统',cause:'夹具延迟待查',proof:'bench17',reason:'检查接触并全量复测'};
 await call(view,'address',address,403);await call(design,'address',address);
 await pre(raw,409,4);await pre(S.encode(build('R3',['23','31','21','30'],'R1')),409,4);
 const next=await pre(good,200,4);assert.equal(next.report.stats.open,0);
 assert.deepEqual(next.changes.counts,{resolved:3,persistent:0,added:0,stable:1});
 const changed=await pre(S.encode(build('R4',['25','31','35','30'])),200,4);
 assert.deepEqual(changed.changes.counts,{resolved:2,persistent:1,added:1,stable:0});
 await call(design,'run',{...ctx(4),raw:good,hash:next.hash,reason:'复测完整'});
 const close={...ctx(5),accept:true,reason:'核对复测原始文件与条件'};
 await call(lead,'close',close,403);await call(rev,'close',close);
 const original=await call(view,'archive',{...ctx(6),round:initial.rounds[0].id});assert.equal(original.raw,raw);assert.equal(original.report.stats.open,3);
 const card=(await ask(design,'knowledge',{action:'submit',...knowledge})).event;
 assert.equal(card.source.silicon.run,'R2');assert.equal(card.source.silicon.first.open,3);
 await ask(rev,'knowledge',{action:'review',card:card.id,stamps:[stamp],approve:true,reason:'核对了两轮实测'});
 await ask(design,'knowledge',{action:'submit',...knowledge,key:'width'},409);
 assert.deepEqual(await get(pid),p);
 const t=(await call(design,'plan',{...input,lot:'L19'})).event;
 const d=rev=>({...ctx(rev),campaign:t.id});
 await call(rev,'approve',{...approve,...d(1)});
 const bRaw=S.encode([S.header,...S.expected(t.plan).map((y,i)=>[...y.fields,'L19-1',[22,30,23,29][i],'OK','bench19/'+i])]);
 const b=(await call(design,'preview',{...d(2),raw:bRaw}));
 await call(design,'run',{...d(2),raw:bRaw,hash:b.hash,reason:'另一批测试'});
 await call(rev,'close',{...close,...d(3)});
 const all=await list(),matched=S.comparison(all[0],all);assert.equal(matched.length,1);
 assert.equal(matched[0].lot,'L17');assert.equal(matched[0].groups[1].bias,0.5);
 const other=structuredClone(all[1]);other.plan.program='AT-5';assert.deepEqual(S.comparison(all[0],[other]),[]);
 const alt=(await call(design,'plan',{...input,lot:'L18'})).event;
 await call(rev,'approve',{...approve,campaign:alt.id,accept:false});assert.equal((await list())[0].status,'已退回');
 await manage(pid,lead,{kind:'contract',mid:'M1',reason:'变更',fields:{...fields,window:'新判定窗口'}});
 const old=(await list()).find(x=>x.id===campaign);assert(old.stale.length);
 await call(view,'archive',{...ctx(6),round:initial.rounds[0].id},409);
 const stamp2=R.stamp(await get(pid));
 assert.equal((await call(view,'archive',{...ctx(6),stamp:stamp2,round:initial.rounds[0].id})).report.min.value,34);
 assert.equal((await ask(lead,'knowledge',{action:'list'})).cards[0].status,'待复验');
 await ask(lead,'grant',{pid,revision:stamp2[2],changes:[{name:'view',role:'none'}]});await call(view,'list',{},403);
 const snap=require('../snapshot.cjs'),dest=path.join(tmp,'copy'),saved=await snap.snapshot(tmp,dest);
 assert.equal(saved.counts.siliconEvents,12);await snap.verify(dest);
 const restored=path.join(tmp,'restored');await snap.snapshot(dest,restored,true);
 await new Promise(ok=>{server.close(ok);server.closeAllConnections()});
 await new Promise(ok=>{server=start({dir:restored,port:0,onReady:data=>{url=data.url;ok()}})});
 const fresh=(await ask('','login',{name:'lead',password:pass})).sid;
 assert.equal((await list(fresh))[1].status,'已复核');
 const file=path.join(dest,'relay.sqlite'),db=new (require('node:sqlite').DatabaseSync)(file);
 db.exec("UPDATE silicon_events SET data=json_set(data,'$.stats.open',0) WHERE seq=3");db.close();
 await assert.rejects(snap.audit(file),/硅后事件/);
 console.log('PASS silicon | identities 5, cross-lot means, paired retest transitions, frozen simulation, lot/wafer/die identity, both limits, uncertainty, drift, faults, racing imports, independent retest, knowledge link, stale history, revoke, backup and tamper audit')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server){await new Promise(ok=>{server.close(ok);server.closeAllConnections()})}fs.rmSync(tmp,{recursive:true,force:true})});
