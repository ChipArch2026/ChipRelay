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
async function main(){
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
 const answer=await ask(lead,'techAdvice',req);
 assert.equal(answer.advice.focus,'E01');assert.equal(answer.model,runtime.name);
 if(process.env.CR_REVIEW_UI==='1')await require('./tech-team-ui.cjs')({url,pid,lead,model:runtime.name,dir:process.env.CR_QA||tmp});
 else await save(lead,{kind:'techPublish',reason:'本机模型隔离验收',receipt:answer.receipt});
 const report=(await read()).state.techReviews.at(-1);assert.equal(report.ai.input,answer.input);assert.equal(report.ai.advice.focus,report.items[0].ref);
 const describe=(list,a)=>{const x=list.find(z=>z.ref===a.focus);return {explanation:T.explain(x,a.why),method:T.method(x,a.check)}};
 const record={...describe(facts,report.ai.advice),...report.ai,evidence:T.packet(facts)};
 if(process.env.CR_QA)fs.writeFileSync(path.join(process.env.CR_QA,'tech-live.json'),JSON.stringify(record,null,2));
 console.log('PASS local inference via authenticated preview and receipt',JSON.stringify(record));
 Object.assign(globalThis,{Portfolio:P,TechReview:T,RelayInterface:I,ChipBudget:B,CircuitPolicy:E,RelayDrill:require('../drill')});
 require('../interface-view');require('../tech-view');
 const members=[{name:'周宁',role:'owner'},{name:'林清',role:'editor'},{name:'唐言',role:'reviewer'},{name:'徐晴',role:'viewer'}];
 const sample=TechReviewView.demo({pid:'REVIEW_RC',name:'14 位高精度数据采集芯片 · 技术评审',role:'owner',state:P.blank(),members,mods:[],version:1,revision:1},'2027-02-05');
 const findings=T.scan(sample.state,sample),example=await require('../tech-model.cjs').ask(runtime.endpoint,runtime.name,findings);
 const result={...example,...describe(findings,example.advice),evidence:T.packet(findings)};
 if(process.env.CR_QA)fs.writeFileSync(path.join(process.env.CR_QA,'review-demo.json'),JSON.stringify(result,null,2));
 console.log('PASS local multi-risk replay',JSON.stringify(result))
}
let runtime;
(async()=>{runtime=await require('../local-model.cjs').launch();await main()})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{runtime?.close();if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{force:true,recursive:true})});
