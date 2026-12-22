'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const T=require('../tech-review'),I=require('../interface'),B=require('../chip-budget'),E=require('../circuit-policy'),P=require('../portfolio'),start=require('../server.cjs'),snap=require('../snapshot.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'link-')),password=randomUUID(),pid='reviewqa';
let server,url;
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,[a,b]);
async function ask(sid,op,data={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...data})});
 const x=await r.json();assert.equal(r.status,status,op+' '+(data.action?.kind||data.a?.kind||'')+' '+(x.error||''));return x
}
let modelServer,calls=0,beforeReply=null,mode='ok',runtime;
async function main(){
 modelServer=require('node:http').createServer(async(req,res)=>{
  let body='';for await(const buf of req)body+=buf;
  const data=JSON.parse(body);calls++;
  assert(!/PRIVATE_|CONFIDENTIAL|reviewqa|SENSE_|敏感|采样稳态/.test(body));
  const facts=JSON.parse(data.messages[1].content).evidence;
  assert(facts.length<=6&&facts[0].ref==='E01');
  if(beforeReply){const fn=beforeReply;beforeReply=null;await fn()}
  const a={focus:mode==='wrong'?'E99':mode==='low'?'E02':'E01',why:mode==='fake'?'已通过芯片验收':mode==='lie'?'支路超额为零':'影响范围',check:mode==='unsafe'?'改变功耗的读数':'对照复验'};
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({choices:[{message:{content:mode==='bad'?'broken':JSON.stringify(a)}}]}))
 });
 await new Promise(ok=>modelServer.listen(0,'127.0.0.1',ok));
 runtime={name:'QA-loopback',endpoint:'http://127.0.0.1:'+modelServer.address().port+'/v1/chat/completions'};
 const setup=await new Promise(ok=>{server=start({port:0,dir:tmp,model:runtime.name,endpoint:runtime.endpoint,onReady:x=>{url=x.url;ok(x.setup)}})});
 const reg=async(name,code)=>(await ask('','register',{name,code,password})).sid;
 const lead=await reg('lead',setup),invite=async n=>reg(n,(await ask(lead,'invite')).code);
 const rx=await invite('receive'),eng=await invite('design'),rev=await invite('review'),view=await invite('viewer'),other=await invite('other');
 const read=async(u=lead)=>(await ask(u,'portfolio')).projects.find(p=>p.pid===pid);
 const apply=async(u,a)=>ask(u,'apply',{pid,version:(await read(u))?.version||0,a});
 const stamp=p=>[[pid,p.version,p.revision,p.state.rev]];
 const save=async(u,action,status=200,stamps)=>ask(u,'manage',{pid,action,stamps:stamps||stamp(await read(u))},status);
 await apply(lead,{kind:'create',pid,name:'PRIVATE_CIRCUIT',goal:'内部项目目标'});
 await ask(lead,'grant',{pid,revision:1,changes:[{name:'design',role:'editor'},{name:'receive',role:'editor'},{name:'review',role:'reviewer'},{name:'viewer',role:'viewer'}]});
 assert.equal(await read(other),undefined);
 const plan={name:'SENSE_PRIVATE',owner:'design',basis:'敏感内部设计信息',deps:[],cases:['TT','SS'],metrics:[{key:'power',unit:'mW',op:'<=',limit:6}]};
 await apply(lead,{kind:'plan',plan});
 await save(lead,{kind:'profile',stage:3,line:'SOC',lead:'lead',scope:'验证',team:'设计',due:'2027-01-01'});
 await save(lead,{kind:'ip',mid:'M1',name:'DRV',version:'A1',process:'65',path:'TOP/I1',maturity:'评审',source:'清单'});
 await save(eng,{kind:'contract',mid:'M1',fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA-'+k])),reason:'冻结测量条件'});
 await save(rev,{kind:'contractDecision',mid:'M1',approve:true,reason:'逐项确认'});
 async function run(value){
  const m=(await read()).mods[0],binding=m.electrical.binding;
  const csv=['绑定版本,工况,指标,单位,实测,执行状态,来源',...[['TT',4.2],['SS',value]].map(([c,x])=>[binding,c,'power','mW',x,'OK','PRIVATE_LOG/'+value+'/'+c].join(','))].join('\n');
  await apply(eng,{kind:'run',id:'M1',csv,file:'run.csv',revision:'R1',binding});
  await apply(eng,{kind:'submit',id:'M1',comment:'提交'});await apply(rev,{kind:'approve',id:'M1',comment:'工程读数独立复核'})
 }
 await run(5.4);
 const budget={name:'CONFIDENTIAL_PWR',limit:5,unit:'mW',mode:'sum',source:'PRIVATE_SPEC',conditions:'采样稳态',rationale:'独立支路',parts:[{mid:'M1',key:'power',cap:4.8}]};
 await save(lead,{kind:'budgetPlan',plan:budget,reason:'冻结限制'});
 await save(rev,{kind:'budgetDecision',id:'B001',revision:1,approve:true,reason:'逐项核对'});
 const initial=await read(),facts=T.scan(initial.state,initial);
 const base={pid,stamp:stamp(initial)[0]},preview=await ask(lead,'techPreview',base);
 const req={...base,binding:preview.binding,confirm:true};
 assert(!/PRIVATE_|CONFIDENTIAL|reviewqa|SENSE_|敏感|采样稳态/.test(JSON.stringify(preview.input)));
 assert.equal(facts[0].level,0);assert.equal(facts[0].type,'budget');
 const reports=async()=>{for(const category of E.stages(3)){
  const content=Buffer.from('QA '+category).toString('base64');
  await save(eng,{kind:'evidence',category,filename:category+'.txt',reason:'集成',result:'完整',content});
  const digest=(await read()).state.signoffs[category].digest;
  await save(rev,{kind:'evidenceDecision',approve:true,category,digest,reason:'已核对'})
 }};
 assert.equal(calls,0);assert.equal(facts[0].evidence.支路超额,.6);assert.match(T.explain(facts[0],'影响范围'),/支路超额 0.6 mW，超过整片预留 0.2 mW/);
 for(const member of [rev,eng,view,other])await ask(member,'techPreview',base,403);
 await ask(lead,'techAdvice',{...req,confirm:false},409);
 await ask(lead,'techAdvice',{...req,binding:'fake'},409);assert.equal(calls,0);
 for(mode of ['wrong','low','fake','bad','unsafe','lie'])await ask(lead,'techAdvice',req,502);
 mode='ok';const first=await ask(lead,'techAdvice',req);
 const publish={kind:'techPublish',reason:'首轮技术评审',receipt:first.receipt};
 await save(view,publish,403);await save(lead,{...publish,receipt:'missing'},409);
 beforeReply=async()=>save(lead,{kind:'profile',line:'SOC',lead:'lead',scope:'采样复验',team:'设计',due:'2027-01-01',reason:'修订项目范围'});
 await ask(lead,'techAdvice',req,409);await save(lead,publish,409);
 const next={pid,stamp:stamp(await read())[0]},prompt=await ask(lead,'techPreview',next);
 const fresh=await ask(lead,'techAdvice',{...next,binding:prompt.binding,confirm:true});
 if(process.env.CR_REVIEW_UI==='1')await require('./tech-team-ui.cjs')({url,pid,lead,model:runtime.name,dir:process.env.CR_QA||tmp});
 else await save(lead,{...publish,receipt:fresh.receipt,ai:{model:'fake'},techAdvice:{model:'fake'},items:[]});
 let p=await read();assert.equal(p.state.techReviews[0].ai.model,runtime.name);assert.equal(p.state.techReviews[0].items[0].source.case,'SS');
 assert.equal(p.state.techReviews[0].items[0].owner,'design');assert.equal(p.state.techReviews[0].items[0].source.measured,5.4);
 await save(lead,{...publish,receipt:fresh.receipt},409);
 const approve={kind:'techDecision',id:'TR001',approve:true,reason:'核实风险范围'};
 await save(lead,approve,403);await save(rev,approve,409);await save(eng,approve,403);
 const assign={kind:'techAssign',report:'TR001',ref:'E01',due:'2027-02-01',owner:'design',reason:'核对功耗超额支路'};
 await save(lead,{...assign,ref:'E99'},409);await save(lead,{...assign,owner:'viewer'},400);await save(lead,{...assign,due:'2027-02-31'},400);
 await save(eng,assign,403);await save(lead,assign);await save(lead,assign,409);await save(rev,approve);
 const proof={kind:'techProof',id:'FIX001',source:'R2 / SS / log 11',reason:'复测后核对整片限值'},close={kind:'techClose',id:'FIX001',approve:true,reason:'独立确认'};
 await save(eng,proof,409);await save(rx,proof,403);
 p=await read();assert.match(P.brief([p]).join(' '),/FIX001/);assert.match(P.blockers(p.state,p).join(' '),/整改未关闭/);
 await run(4.7);p=await read();assert(!T.current(p.state,p,p.state.techReviews[0]));assert(!T.scan(p.state,p).some(x=>x.type==='budget'));
 await save(eng,proof);await save(eng,close,403);await save(rev,{...close,approve:false});await save(eng,proof);
 await reports();await save(rev,close,409);await save(eng,proof);await save(rev,close);
 const submit={kind:'submitStage',reason:'集成验收'};
 await save(lead,submit,409);
 await save(lead,{kind:'techPublish',reason:'复验后复审',ai:{model:'fake'}});
 p=await read();const second=p.state.techReviews.at(-1);
 assert.equal(second.ai,null);assert(second.disappeared.some(x=>x.key==='budget:B001'));
 await save(rev,{...approve,id:'TR002',approve:false});await save(lead,submit,409);
 await save(lead,{kind:'techPublish',reason:'按退回意见重新提交'});await save(rev,{...approve,id:'TR003'});await save(lead,submit);
 await save(rev,{kind:'reviewStage',approve:true,reason:'核对完成'});assert.equal(P.stageLabel((await read()).state,await read()),'阶段通过');
 await run(5.2);p=await read();assert.equal(T.scan(p.state,p).find(x=>x.type==='budget').trend,'再次出现');
 const backup=path.join(tmp,'backup');await snap.snapshot(tmp,backup);await snap.verify(backup);
 const file=path.join(backup,'relay.sqlite'),db=new DatabaseSync(file);
 db.prepare("UPDATE management SET data=json_set(data,'$.techReviews[0].items[0].level',2) WHERE pid=?").run(pid);db.close();
 await assert.rejects(snap.audit(file),/技术评审或整改摘要不符/);
 console.log('PASS review | source facts, privacy, preview, invalid model output, model race, receipt, assignment, stale proof, independent closure, stage, recurrence, snapshot')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server)await new Promise(ok=>server.close(ok));if(modelServer)await new Promise(ok=>modelServer.close(ok));fs.rmSync(tmp,{recursive:true,force:true})});
