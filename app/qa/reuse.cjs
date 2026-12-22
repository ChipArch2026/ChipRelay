'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const R=require('../reuse'),E=require('../circuit-policy'),Q=require('../circuit.cjs'),{preflight}=require('../audit-export.cjs'),start=require('../server.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'relay-reuse-'));
let server,url;
async function ask(sid,op,args={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...args})});
 const x=await r.json();assert.equal(r.status,status,op+' '+(x.error||''));return x
}
async function main(){
 const input=Q.example(),raw=fs.readFileSync(path.join(__dirname,'../examples/full/checks.csv'),'utf8');
 const check=preflight(input,raw);
 assert.equal(check.total,1890);assert.equal(check.valid,1890);assert.equal(check.failed,101);
 assert.throws(()=>preflight(input,raw.replace(input.plan.origin,'0'.repeat(64))),/摘要/);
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
   await apply(design,2,{kind:'run',id:'M1',csv,file:'run.csv',revision:'R1',binding:'base.M1.v1'});
   await apply(design,3,{kind:'submit',id:'M1',comment:'提交'});await apply(rev,4,{kind:'approve',id:'M1',comment:'核对'})
  }
 }
 const pair=['base','M1','next','M1'],p=await get('base'),q=await get('next');
 let stamps=[R.stamp(p),R.stamp(q)];
 const evalPair=(user,action='compare',data={},status=200)=>ask(user,'reuse',{action,pair,stamps,...data},status);
 const sample=structuredClone(p);
 sample.mods[0].electrical.totals[0].failed=1;
 const other=structuredClone(sample);other.pid='other';
 const insights=require('../portfolio').insights;
 assert.equal(insights([sample,other]).repeated[0].failures,2);
 other.mods[0].electrical.stale=true;assert.equal(insights([sample,other]).repeated.length,0);
 const before=await evalPair(lead);
 if(process.env.CR_TEST_BROWSER==='1'){
  const browser=await require('playwright-core').chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
   const page=await browser.newPage(),faults=[];
   page.setDefaultTimeout(8000);page.on('pageerror',e=>faults.push(e.message));
   await page.addInitScript(sid=>sessionStorage.setItem('relay',sid),lead);
   await page.goto(url);await page.locator('nav [data-v="复用评估"]').click();
   await page.locator('#pid').selectOption('next');await page.locator('.r-counters b').first().waitFor();
   assert.deepEqual(await page.locator('.r-counters b').allInnerTexts(),['2','1','2','0','1']);
   await page.locator('[data-a=r-trace]').click();await page.locator('#pid').selectOption('base');
   await page.locator('[data-a=previewCSV]').click();
   await page.locator('dialog [name=csv]').setInputFiles({name:'check.csv',mimeType:'text/csv',buffer:Buffer.from(csv.replace(',ns,',',s,'))});
   await page.locator('dialog footer .prime').click();
   await page.locator('dialog').getByText('单位不符',{exact:true}).waitFor();
   assert.deepEqual(faults,[]);console.log('PASS: authenticated web comparison and CSV preview, isolated team');
  }finally{await browser.close()}
 }
 assert.deepEqual(before.report.counts,{cite:2,recalc:1,test:2,lack:0,fail:1});
 assert.equal(before.report.rows[1].margin,-2);
 const peek=(user,csv,status)=>ask(user,'previewCSV',{pid:'base',mid:'M1',version:5,csv},status);
 assert.equal((await peek(lead,csv)).pass,4);
 assert.equal((await peek(lead,csv.replace(',ns,',',s,'))).valid,3);
 assert.equal((await peek(lead,csv.split('\n').slice(0,-1).join('\n'))).valid,3);
 await peek(lead,csv.replace('v1','v0'),400);await peek(only,csv,403);
 await evalPair(only,'compare',{},403);await evalPair(view,'submit',{reason:'只读'},403);
 const orig=await ask(lead,'circuitDetail',{pid:'base',mid:'M1',version:5});
 const cur=await ask(lead,'circuitDetail',{pid:'next',mid:'M1',version:2});
 for(const [mutation,kind] of [
  [(p,q)=>q.state.contracts.M1.fields.window='不同采样','lack'],
  [(p,q)=>q.state.contracts.M1.fields.netlist='新版本','test'],
  [(p,q)=>q.state.ips[0].version='2.4','test'],
  [(p,q)=>q.state.contracts.M1.fields.coverage='范围不明','lack'],
  [(p,q)=>p.state.requireAfter=5,'lack'],
  [(p,q)=>delete p.state.ips[0].mid,'lack'],
  [(p,q,d)=>d.plan.metrics[0].unit='sec','lack'],
  [(p,q,d)=>d.rows[0].source='','lack']
 ]){
  const [a,b,d]=structuredClone([p,q,orig]);mutation(a,b,d);
  assert.equal(R.compare(a,a.mods[0],d,b,b.mods[0],cur).rows[0].kind,kind)
 }
 const created=await evalPair(lead,'submit',{reason:'补测 FF',counts:{cite:100}});
 const id=created.records[0].id;assert.equal(created.records[0].counts.cite,2);
 const inbox=async sid=>(await ask(sid,'reuse',{action:'inbox'})).items;
 assert.equal((await inbox(rev))[0].id,id);assert.deepEqual(await inbox(only),[]);
 await evalPair(lead,'submit',{reason:'重复'},409);
 const decision={id,approve:true,reason:'同意补测范围'};
 await evalPair(lead,'review',decision,403);await evalPair(view,'review',decision,403);
 await evalPair(rev,'review',decision);await evalPair(rev,'review',decision,409);
 assert.deepEqual(await inbox(rev),[]);
 assert.deepEqual(await get('next'),q);
 await evalPair(lead,'submit',{reason:'再讨论'});
 await manage('base',lead,{kind:'contract',mid:'M1',fields:{...fields,stimulus:'新激励'},reason:'变更激励'});
 await evalPair(rev,'review',decision,409);await evalPair(lead,'compare',{},409);
 stamps[0]=R.stamp(await get('base'));
 const after=await evalPair(lead);
 assert.deepEqual(await inbox(rev),[]);
 assert(after.records.every(x=>!R.current(after.report,x)));
 assert.equal(after.report.counts.cite,0);
 assert(!(JSON.stringify(await get('next',only))).includes('补测 FF'));
 await ask(lead,'grant',{pid:'base',revision:stamps[0][2],changes:[{name:'rev',role:'none'}]});
 await evalPair(rev,'compare',{},403);
 const snap=require('../snapshot.cjs'),dest=path.join(tmp,'copy'),saved=await snap.snapshot(tmp,dest);
 assert.equal(saved.counts.reuseReviews,2);await snap.verify(dest);
 console.log('PASS: cross-project comparison, baseline and unit checks, read-only CSV replay, ACL, revoked access, review isolation, stale reports and snapshot')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server){await new Promise(ok=>{server.close(ok);server.closeAllConnections()})}fs.rmSync(tmp,{recursive:true,force:true})});
