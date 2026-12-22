'use strict';
const C=require('../core'),E=require('../circuit-policy'),P=require('../portfolio'),Q=require('../circuit.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),start=require('../server.cjs'),{randomUUID}=require('node:crypto');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'circuit-qa-')),password=randomUUID();
const fixture=Q.example();assert.equal(fixture.rows.filter(x=>x.case.startsWith('pre ')&&x.error).length,53);
const p={id:'qa',mods:[]},m={id:'M1',v:1,runs:[],plan:{name:'AMP',owner:'eng',basis:'阶跃与负载',deps:[],metrics:[{key:'error',unit:'%',op:'<=',limit:0.1}],cases:['SS','TT']}};
p.mods.push(m);
const csv='绑定版本,工况,指标,单位,实测,执行状态,来源\nqa.M1.v1,SS,error,%,0.1,OK,run1\nqa.M1.v1,TT,error,%,0.06,OK,run2';
function meta(csv){m.runs=[{...C.grade(p,m,csv),csv,seq:3}];return Q.matrix(p,m).meta}
assert.equal(meta(csv).pass,2);assert.equal(meta(csv.replace('0.1,','0.10000000001,')).failed,1);
for(const edit of [csv.split('\n').slice(0,-1).join('\n'),csv+'\n'+csv.split('\n')[1],csv.replace('run1',''),csv.replace('0.1','NaN'),csv.replace(',%,',',mV,'),csv.replace(',OK,',',STOP,')])assert.equal(meta(edit).valid,1);
assert.throws(()=>meta(csv.replace('qa.M1.v1','qa.M1.v0')));
m.plan.origin='1'.repeat(64);
const ext='轮次,工况,指标,实测,条件,限值,计划摘要\nA,TT,error,0.02,<=,0.1,'+m.plan.origin;
m.runs=[{...C.grade(p,m,ext,'A'),csv:ext,seq:3}];assert.equal(Q.matrix(p,m).meta.valid,0);
delete m.plan.origin;
const mods=[{id:'a',deps:[]},{id:'b',deps:['a']},{id:'c',deps:[]},{id:'d',deps:['b']}];
assert.deepEqual(E.impacts(mods,['a']),['a','b','d']);assert.equal(E.impacts(mods,['unknown']).length,4);
let server,url;
async function ask(sid,op,data={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...data})});
 const x=await r.json();assert.equal(r.status,status,op+' '+(x.error||''));return x
}
async function main(){
 const setup=await new Promise(ok=>{server=start({port:0,dir:tmp,onReady:x=>{url=x.url;ok(x.setup)}})});
 const reg=async(name,code)=>(await ask('','register',{name,code,password})).sid;
 const lead=await reg('lead',setup),eng=await reg('eng',(await ask(lead,'invite')).code),rev=await reg('rev',(await ask(lead,'invite')).code),other=await reg('outsider',(await ask(lead,'invite')).code);
 const pid='qa',read=async u=>(await ask(u,'portfolio')).projects[0];
 const apply=async(u,version,a)=>ask(u,'apply',{pid,version,a});
 const save=async(u,action,status=200)=>{const p=await read(u);return ask(u,'manage',{pid,action,stamps:[[pid,p.version,p.revision,p.state.rev]]},status)};
 await apply(lead,0,{kind:'create',pid,name:'AMP',goal:'验收'});
 await ask(lead,'grant',{pid,revision:1,changes:[{name:'eng',role:'editor'},{name:'rev',role:'reviewer'}]});
 await apply(lead,1,{kind:'plan',plan:m.plan});
 await save(lead,{kind:'profile',stage:3,line:'AFE',lead:'lead',scope:'集成',team:'设计',due:'2027-01-01'});
 await save(lead,{kind:'ip',mid:'M1',name:'BIAS',version:'B1',process:'65',path:'TOP/I1',maturity:'评审',source:'清单'});
 const submit={kind:'submitStage',reason:'整体验收'};
 await save(lead,submit,409);
 const contract={kind:'contract',mid:'M1',fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA-'+k])),reason:'冻结验证计划'};
 await save(eng,contract);
 const approvePlan={kind:'contractDecision',mid:'M1',approve:true,reason:'核对完整'};
 await save(eng,approvePlan,403);await save(rev,approvePlan);
 await apply(eng,2,{kind:'run',id:'M1',csv,file:'run.csv',revision:'R1',binding:'qa.M1.v1'});
 await apply(eng,3,{kind:'submit',id:'M1',comment:'通过'});await apply(rev,4,{kind:'approve',id:'M1',comment:'核验'});
 const one=await ask(lead,'circuitDetail',{pid,mid:'M1',version:5});assert.equal(one.meta.passed,2);
 await ask(other,'circuitDetail',{pid,mid:'M1',version:5},403);await ask(lead,'circuitDetail',{pid,mid:'M1',version:4},409);
 await save(lead,submit,409);
 for(const category of E.stages(3)){
  const content=Buffer.from('QA simulated report '+category).toString('base64');
  const upload={kind:'evidence',category,filename:category+'.txt',reason:'集成',result:'完整',content};
  await save(eng,{...upload,content:''},400);
  await save(eng,upload);
  const digest=(await read(rev)).state.signoffs[category].digest;
  const d={kind:'evidenceDecision',approve:true,category,digest,reason:'已核对'};
  await ask(other,'circuitFile',{pid,digest},403);
  assert.equal((await ask(rev,'circuitFile',{pid,digest})).content,content);
  await save(eng,d,403);await save(rev,{...d,digest:'wrong'},409);await save(rev,d)
 }
 await save(lead,submit);await save(rev,{kind:'reviewStage',approve:true,reason:'材料一致'});
 await save(lead,{kind:'advance',due:'2027-02-03'});await save(lead,submit,409);
 const next=await read(lead);assert.equal(P.blockers(next.state,next).filter(v=>v.includes('缺独立批准')).length,4);
 await apply(eng,5,{kind:'note',id:'M1',rule:'记录更新',scope:'适用范围'});
 const latest=await read(lead);assert.equal(E.current(latest.state.signoffs.pre,latest.state,latest),false);
 const snap=require('../snapshot.cjs'),backup=path.join(tmp,'copy');const receipt=await snap.snapshot(tmp,backup);assert.equal(receipt.counts.circuitEvidence,3);await snap.verify(backup);
 console.log('PASS: full dataset, missing, duplicate, invalid, unit, stale, execution, source, selective impact, review, attachments, snapshot, stage gates')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{recursive:true,force:true})});
