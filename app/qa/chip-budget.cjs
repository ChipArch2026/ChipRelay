'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const B=require('../chip-budget'),E=require('../circuit-policy'),P=require('../portfolio'),start=require('../server.cjs'),snap=require('../snapshot.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'chip-budget-')),password=randomUUID(),pid='budgetqa';
let server,url;
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,[a,b]);
async function ask(sid,op,data={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...data})});
 const x=await r.json();assert.equal(r.status,status,op+' '+(data.action?.kind||data.a?.kind||'')+' '+(x.error||''));return x
}
async function main(){
 near(B.convert(500,'µW','mW'),.5);near(B.convert(1000,'μm^2','mm²'),.001);near(B.convert(100,'ppm','%'),.01);
 near(B.combine('rss',[3,4]),5);near(B.combine('max',[4,7]),7);
 assert.throws(()=>B.convert(1,'mA','mW'));assert.throws(()=>B.convert(1,'dB','dB'));
 for(const mode of Object.keys(B.modes))near(B.combine(mode,B.propose(mode,10,[3,4])),9.5);
 assert(!B.exceeds(.1+.2,.3));assert(B.exceeds(.3000000001,.3));
 const setup=await new Promise(ok=>{server=start({port:0,dir:tmp,onReady:x=>{url=x.url;ok(x.setup)}})});
 const reg=async(name,code)=>(await ask('','register',{name,code,password})).sid;
 const lead=await reg('lead',setup),invite=async n=>reg(n,(await ask(lead,'invite')).code);
 const eng=await invite('design'),rev=await invite('review'),view=await invite('viewer'),other=await invite('other');
 const read=async(u=lead)=>(await ask(u,'portfolio')).projects.find(p=>p.pid===pid);
 const apply=async(u,a)=>ask(u,'apply',{pid,version:(await read(u))?.version||0,a});
 const stamp=p=>[[pid,p.version,p.revision,p.state.rev]];
 const save=async(u,action,status=200,stamps)=>ask(u,'manage',{pid,action,stamps:stamps||stamp(await read(u))},status);
 await apply(lead,{kind:'create',pid,name:'BUDGET',goal:'整片预算联测'});
 await ask(lead,'grant',{pid,revision:1,changes:[{name:'design',role:'editor'},{name:'review',role:'reviewer'},{name:'viewer',role:'viewer'}]});
 assert.equal(await read(other),undefined);
 const units=['mW','uW','mW'];
 for(const [i,name] of ['AFE','CORE','CTRL'].entries())await apply(lead,{kind:'plan',plan:{name,owner:'design',basis:'稳态均值',deps:i===1?['M1']:[],cases:i===1?['SS','TT']:['TT','SS'],metrics:[{key:'power',unit:units[i],op:'<=',limit:[4,6000,2][i]},{key:'noise',unit:'uV',op:'<=',limit:10}]}});
 await save(lead,{kind:'profile',stage:3,line:'SOC',lead:'lead',scope:'集成',team:'设计',due:'2027-01-01'});
 await save(lead,{kind:'ip',mid:'M1',name:'AFE',version:'A1',process:'65',path:'TOP/I1',maturity:'评审',source:'清单'});
 const parts=[3.5,4.5,1.5].map((cap,i)=>({mid:'M'+(i+1),key:'power',cap}));
 const plan={name:'稳态功耗',limit:10,unit:'mW',mode:'sum',source:'SPEC §2',conditions:'1.8 V / 稳态 10 μs',rationale:'独立电源支路，各计一次',parts};
 const original=await read();assert.deepEqual(B.blockers(original.state,original),[]);assert(original.mods.every(m=>!m.budgetRows&&!m.budgetSource));
 const rss={...plan,mode:'rss',unit:'uV',parts:parts.map(x=>({...x,key:'noise'}))};
 assert.throws(()=>B.normalize(rss,original),/独立性/);B.normalize({...rss,independent:true},original);
 const mismatched=structuredClone(original);mismatched.mods[1].caseNames.pop();assert.throws(()=>B.normalize(plan,mismatched),/工况/);
 const post={kind:'budgetPlan',plan,reason:'初始分配'},decision={kind:'budgetDecision',id:'B001',revision:1,approve:true,reason:'检查分配'};
 await save(eng,post,403);await save(view,post,403);await save(lead,{...post,plan:{...plan,unit:'mA'}},400);
 await save(lead,{...post,plan:{...plan,parts:[parts[0],parts[0]]}},400);
 await save(lead,{...post,plan:{...plan,limit:9}});
 await save(lead,decision,403);await save(view,decision,403);await save(rev,decision,409);
 await save(rev,{...decision,approve:false});await save(lead,{...post,id:'B001',revision:1});
 await save(rev,decision,409);await save(rev,{...decision,revision:2},409,stamp(original));
 await save(rev,{...decision,revision:2});
 const get=p=>B.evaluate(p.state,p,p.state.chipBudgets[0]);assert.equal(get(await read()).headroom,null);
 async function verify(i,values,freeze=true){
  const id='M'+(i+1);
  if(freeze){
   await save(eng,{kind:'contract',mid:id,fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA-'+k])),reason:'冻结测量条件'});
   await save(rev,{kind:'contractDecision',mid:id,approve:true,reason:'逐项确认'})
  }
  const project=await read(),binding=project.mods[i].electrical.binding,run='run-'+project.version+'/';
  const csv=['绑定版本,工况,指标,单位,实测,执行状态,来源',...['TT','SS'].flatMap((c,j)=>[[binding,c,'power',units[i],values[j],'OK',run+id+'/'+c],[binding,c,'noise','uV',2,'OK',run+id+'/n'+c]].map(r=>r.join(',')))].join('\n');
  await apply(eng,{kind:'run',id,csv,file:'run.csv',revision:'R1',binding});
  await apply(eng,{kind:'submit',id,comment:'提交'});await apply(rev,{kind:'approve',id,comment:'通过'})
 }
 await verify(0,[3.5,3.4]);await verify(1,[3900,5400]);await verify(2,[1.5,1.4]);
 const over=await read();assert(over.mods.every(m=>m.code==='done'&&m.budgetRows.length===2&&!m.budgetSource));
 near(get(over).worst.value,10.2);near(get(over).headroom,-.2);assert.equal(get(over).worst.name,'SS');
 assert.match(P.brief([over]).join(' '),/整片超限/);
 const submit={kind:'submitStage',reason:'集成验证'};
 const reports=async()=>{for(const category of E.stages(3)){
  const content=Buffer.from('QA '+category).toString('base64');
  await save(eng,{kind:'evidence',category,filename:category+'.txt',reason:'集成',result:'完整',content});
  const digest=(await read()).state.signoffs[category].digest;
  await save(rev,{kind:'evidenceDecision',approve:true,category,digest,reason:'已核对'})
 }};
 await reports();await save(lead,submit,409);
 for(const bad of [{status:'STOP'},{source:''},{value:-1},{error:'单位不符'},{value:null}]){
  const x=structuredClone(over);Object.assign(x.mods[0].budgetRows[0],bad);assert.equal(get(x).headroom,null);assert.equal(get(x).pass,false)
 }
 const invalid=structuredClone(over);invalid.mods[0].electrical.fingerprint='new';assert(get(invalid).planIssues>0);
 const dup=structuredClone(over);dup.mods[1].budgetRows.push(dup.mods[1].budgetRows[0]);assert.equal(get(dup).complete,false);
 await verify(1,[3900,4300],false);const good=await read();assert(get(good).pass);near(get(good).worst.value,9.1);
 await reports();await save(lead,submit);await save(rev,{kind:'reviewStage',approve:true,reason:'整片通过'});
 assert.equal(P.stageLabel((await read()).state,await read()),'阶段通过');
 const revised=structuredClone(plan);revised.parts[0].cap=3.6;
 await save(lead,{...post,plan:revised,id:'B001',revision:2,reason:'前端留量调整'});
 assert.equal((await read()).state.gate,null);await save(rev,{...decision,revision:3});
 const after=await read();assert.deepEqual(Object.keys(after.state.budgetAfter),['M1','M2']);assert.equal(get(after).parts[2].missing,0);
 assert.equal(get(after).headroom,null);assert(E.outdated(after.state,after.mods[1]));assert(!E.outdated(after.state,after.mods[2]));
 assert.deepEqual(B.change(B.latest(after.state.chipBudgets[0]),{...B.latest(after.state.chipBudgets[0]).plan,limit:12},after.mods),['M1','M2','M3']);
 // Two approved reallocations can occur between engineering journal writes.
 const frozen=structuredClone(after),q4=structuredClone(revised);q4.parts[0].cap=3.55;
 const local=(a,actor,role)=>frozen.state=P.apply(frozen.state,a,{...frozen,actor,role,time:new Date().toISOString()});
 local({kind:'contract',mid:'M1',fields:frozen.state.contracts.M1.fields,reason:'再次冻结'},'design','editor');
 local({kind:'contractDecision',mid:'M1',approve:true,reason:'确认'},'review','reviewer');
 assert.equal(E.outdated(frozen.state,frozen.mods[0]),false);
 local({...post,id:'B001',revision:3,plan:q4},'lead','owner');
 local({...decision,revision:4},'review','reviewer');
 assert.equal(E.outdated(frozen.state,frozen.mods[0]),true);assert(!E.outdated(frozen.state,frozen.mods[2]));
 await save(lead,submit,409);await verify(0,[3.5,3.4]);await verify(1,[3900,4300]);
 await reports();await save(lead,submit);assert(get(await read()).pass);
 const backup=path.join(tmp,'backup');await snap.snapshot(tmp,backup);await snap.verify(backup);
 const file=path.join(backup,'relay.sqlite'),db=new DatabaseSync(file);
 db.prepare("UPDATE management SET data=json_set(data,'$.chipBudgets[0].versions[0].plan.limit',999) WHERE pid=?").run(pid);db.close();
 await assert.rejects(snap.audit(file),/预算分配或审批摘要不符/);
 console.log('PASS chip budget | HTTP + SQLite | permissions, units, cases, RSS, optimistic lock, stage block / pass / reopen, selective requalification, backup tamper')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{recursive:true,force:true})});
