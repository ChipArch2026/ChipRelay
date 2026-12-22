'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const T=require('../tech-review'),I=require('../interface'),B=require('../chip-budget'),E=require('../circuit-policy'),P=require('../portfolio'),start=require('../server.cjs'),snap=require('../snapshot.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'capture-')),password=randomUUID(),pid='intakeQA';
let server,url;
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,[a,b]);
async function ask(sid,op,data={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...data})});
 const x=await r.json();assert.equal(r.status,status,op+' '+(data.action?.kind||data.a?.kind||'')+' '+(x.error||''));return x
}
const L=require('../intake-lib.cjs'),A=require('../intake'),pack=require('../evidence-pack.cjs');
const {spawnSync}=require('node:child_process');
const source=path.resolve(__dirname,'../examples/ic251-rc');
const cli=(args,want=0)=>{const p=spawnSync(process.execPath,[path.resolve(__dirname,'../evidence-pack.cjs'),...args],{cwd:tmp,encoding:'utf8',windowsHide:true});assert.equal(p.status,want,p.stderr||p.stdout)};
const json=f=>JSON.parse(fs.readFileSync(path.join(tmp,f),'utf8'));
const put=(f,o)=>fs.writeFileSync(path.join(tmp,f),JSON.stringify(o));
async function main(){
 const setup=await new Promise(ok=>{server=start({port:0,dir:tmp,onReady:x=>{url=x.url;ok(x.setup)}})});
 const reg=async(name,code)=>(await ask('','register',{name,code,password})).sid;
 const lead=await reg('lead',setup),invite=async n=>reg(n,(await ask(lead,'invite')).code);
 const rx=await invite('receive'),eng=await invite('design'),rev=await invite('review'),view=await invite('viewer'),other=await invite('other');
 const read=async(u=lead)=>(await ask(u,'portfolio')).projects.find(p=>p.pid===pid);
 const apply=async(u,a)=>ask(u,'apply',{pid,version:(await read(u))?.version||0,a});
 const stamp=p=>[[pid,p.version,p.revision,p.state.rev]];
 const save=async(u,action,status=200,stamps)=>ask(u,'manage',{pid,action,stamps:stamps||stamp(await read(u))},status);
 await apply(lead,{kind:'create',pid,name:'衡川 · 输入通道',goal:'原始日志关联'});
 await ask(lead,'grant',{pid,revision:1,changes:[{name:'design',role:'editor'},{name:'receive',role:'editor'},{name:'review',role:'reviewer'},{name:'viewer',role:'viewer'}]});
 assert.equal(await read(other),undefined);
 const plan={name:'RC 前端',owner:'design',basis:'历史数据回放',deps:[],cases:['C80','C100','C120'],metrics:[{key:'滤波延时',unit:'ns',op:'<=',limit:3},{key:'接收延时',unit:'ns',op:'<=',limit:4.5},{key:'参考延时',unit:'ns',op:'<=',limit:1}]};
 await apply(lead,{kind:'plan',plan});
 await save(lead,{kind:'profile',stage:3,line:'SOC',lead:'lead',scope:'验证',team:'设计',due:'2027-01-01'});
 await save(lead,{kind:'ip',mid:'M1',name:'DRV',version:'A1',process:'65',path:'TOP/I1',maturity:'评审',source:'清单'});
 await save(eng,{kind:'contract',mid:'M1',fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA-'+k])),reason:'冻结测量条件'});
 await save(rev,{kind:'contractDecision',mid:'M1',approve:true,reason:'逐项确认'});
 const mid='M1',base=async()=>({pid,mid,stamp:stamp(await read())[0]});
 const call=async(u,op,x={},status=200)=>ask(u,'capture'+op,{...await base(),...x},status);
 for(const member of [view,rev,other,rx])await call(member,'Template',{},403);
 const template=await call(eng,'Template');
 const root=path.join(tmp,'work');fs.cpSync(path.join(source,'seed-r2'),root,{recursive:true});
 const s={...template,tool:'ngspice · 历史记录回放',models:[],noModels:'线性无源器件和受控源，不使用外部模型',design:['design/filter.inc','design/receiver.inc','design/reference.inc'],
  jobs:plan.cases.map(name=>({name,bench:'bench/'+name+'.cir',log:name+'.log'})),metrics:template.metrics.map((k,i)=>({...k,alias:'td'+(i+1),rawUnit:'s'}))};
 assert.throws(()=>pack.prepare({...s,design:['../fake']},root));assert.throws(()=>pack.prepare({...s,stage:'post'},root));
 put('template.json',s);cli(['prepare','template.json','work','frozen.json']);
 const spec=json('frozen.json'),freeze={kind:'capturePlan',mid,spec,reason:'核对网表、三个工况与测试台'};
 await save(view,freeze,403);await save(eng,{...freeze,spec:{...spec,metrics:spec.metrics.slice(1)}},409);
 await save(eng,freeze);
 const get=async()=>A.latest((await read()).state,mid);
 const approve={kind:'captureDecision',mid,hash:(await get()).hash,rev:1,approve:true,reason:'独立确认文件和单位'};
 await save(eng,approve,403);await save(rev,{...approve,approve:false});await save(eng,freeze);
 await save(rev,approve,409);await save(rev,{...approve,rev:2});
 const v=await get();put('approved.json',v);assert.match(v.ticket,/^[a-f0-9]{64}$/);
 let p=await read();assert.match(P.blockers(p.state,p).join(' '),/缺本版原始日志/);
 cli(['begin','approved.json','work','session','IC251_R2']);
 for(const [i,j] of spec.jobs.entries()){
  fs.copyFileSync(path.join(source,'measurements/r2',j.log),path.join(root,j.log));
  cli(['finish','approved.json','work','session',String(i+1),'0'])
 }
 cli(['collect','approved.json','work','session','batch.json']);
 const bundle=json('batch.json');
 assert.throws(()=>pack.begin(v,root,'stale'),/须为空/);
 fs.appendFileSync(path.join(root,'C80.log'),' ');
 cli(['collect','approved.json','work','session','tamper.json'],1);
 fs.copyFileSync(path.join(source,'measurements/r2/C80.log'),path.join(root,'C80.log'));
 fs.appendFileSync(path.join(root,'design/filter.inc'),' ');
 assert.throws(()=>pack.collect(v,root,json('session/start.json'),new Map()),/冻结版本/);
 const preview=async(b,status=200)=>call(eng,'Preview',{bundle:b},status);
 const {id,result:r}=await preview(bundle);
 assert.deepEqual([r.executed,r.valid,r.pass,r.failed],[3,9,9,0]);near(r.worst[0].value,2.495325);near(r.worst[0].margin,.504675);
 assert.equal(r.worst[1].case,'C120');assert.equal(r.worst[2].alias,'td3');
 const send={id,bundle,confirm:true};
 await call(rev,'Commit',send,403);await call(lead,'Commit',send,409);await call(eng,'Commit',{...send,confirm:false},409);
 const bad=fn=>{const b=structuredClone(bundle);fn(b);return b};
 await preview(bad(b=>b.records[1]=b.records[0]),409);await preview(bad(b=>b.records[0].data='WA=='),409);
 await preview(bad(b=>b.records[2].run='another'),409);await preview(bad(b=>b.inputs['design/filter.inc']='0'.repeat(64)),409);
 const partial=bad(b=>b.records.pop());const q=await preview(partial);assert(!q.result.complete&&q.result.valid===6);await call(eng,'Commit',{bundle:partial,id:q.id,confirm:true},409);
 const fail=await preview(bad(b=>b.records[0].exit=1));assert.equal(fail.result.executed,2);
 const mutate=fn=>bad(b=>{const x=b.records[0],buf=Buffer.from(fn(Buffer.from(x.data,'base64').toString()));x.data=buf.toString('base64');x.hash=L.sha(buf)});
 for(const fn of [x=>x.replace('td1 ','wrong '),x=>x.replace(/td1.*/,m=>m+'\n'+m),x=>x.replace(/td1\s*=\s*\S+/,'td1 = NaN'),x=>x+'\nFatal error: aborted'])assert(!(await preview(mutate(fn))).result.complete);
 const over=mutate(x=>x.replace(/td1\s*=\s*\S+/,'td1 = 4.5e-9')),overView=await preview(over);
 assert.equal(overView.result.failed,1);assert(overView.result.complete);
 const js={...spec,mode:'json',jobs:spec.jobs.slice(0,1)};
 const forJSON=(unit,run='R1')=>A.evaluate(js,'R1',new Map([['C80',{exit:0,text:JSON.stringify({status:'OK',case:'C80',ticket:v.ticket,run,readings:spec.metrics.map(k=>({name:k.alias,value:1e-10,unit}))})}]]),v.ticket);
 assert.equal(forJSON('s').pass,3);assert.equal(forJSON('ns').valid,0);assert.equal(forJSON('s','R2').executed,0);
 const stale=await base();
 await save(lead,{kind:'profile',line:'SOC',lead:'lead',scope:'集成测试',team:'设计',due:'2027-01-01',reason:'同步项目边界'});
 await call(eng,'Commit',{...send,...stale},409);
 await ask(eng,'apply',{pid,version:(await read()).version,a:L.action(v,bundle,r)},403);
 if(process.env.CR_INTAKE_UI==='1')await require('./intake-ui.cjs').team({url,pid,eng,tmp});
 else await call(eng,'Commit',{...send,id:(await preview(bundle)).id});
 p=await read();const m=p.mods[0],seq=m.electrical.run;
 assert.equal(m.electrical.intake.digest,L.digest(bundle));assert.equal(m.electrical.pass,9);assert.equal(p.batches.length,1);
 await preview(bundle,409);await preview(bad(b=>{b.run='renamed';for(const x of b.records)x.run='renamed'}),409);
 const archive=await call(rev,'Archive',{seq});assert.deepEqual(archive.bundle,bundle);
 await call(other,'Archive',{seq},403);
 await apply(eng,{kind:'submit',id:mid,comment:'提交测量'});await apply(rev,{kind:'approve',id:mid,comment:'独立核对原始文件'});
 await save(eng,{kind:'evidence',category:'pre',filename:'pre.txt',reason:'本版全矩阵',result:'覆盖三工况',content:Buffer.from('test').toString('base64')});
 p=await read();assert.equal(p.state.signoffs.pre.captured[0].digest,L.digest(bundle));assert.equal(E.captureGap(p.state,p.mods[0],p),'');
 const second=structuredClone(over);second.run='QA_LIMIT';
 for(const x of second.records){
  x.run=second.run;const buf=Buffer.from(Buffer.from(x.data,'base64').toString()+'\nQA second run '+x.case+'\n');
  x.hash=L.sha(buf);x.data=buf.toString('base64')
 }
 const q2=await preview(second);await call(eng,'Commit',{bundle:second,confirm:true,id:q2.id});
 p=await read();assert.equal(p.mods[0].electrical.failed,1);const risk=T.scan(p.state,p).find(x=>x.type==='circuit');
 assert.equal(risk.level,0);assert.equal(risk.source.capture.run,'QA_LIMIT');
 const prev=p.state.contracts.M1;
 await save(eng,{kind:'contract',mid,fields:{...prev.fields,bench:'新测试台'},reason:'改版'});await save(rev,{kind:'contractDecision',mid,approve:true,reason:'核对改版'});
 await ask(eng,'apply',{pid,version:(await read()).version,a:{kind:'submit',id:mid,comment:'尝试使用旧版'}},409);
 await preview(bundle,409);p=await read();assert.match(E.captureGap(p.state,p.mods[0],p),/失效/);assert.equal((await call(view,'Archive',{seq})).result.pass,9);
 const bak=path.join(tmp,'backup');await snap.snapshot(tmp,bak);assert.equal((await snap.verify(bak)).counts.intakeFiles,6);
 const file=path.join(bak,'relay.sqlite'),db=new DatabaseSync(file);
 db.exec("UPDATE intake_runs SET raw=json_set(raw,'$.records[1].data','YQ==')");db.close();await assert.rejects(snap.audit(file),/摘要不符/);
 console.log('PASS intake | CLI + HTTP + SQLite | six identities, freeze, independent approval, 3 cases, 9 values, unit conversion, JSON, missing, duplicate, failures, replay, version race, archive, signoff and tamper audit')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{force:true,recursive:true})})
