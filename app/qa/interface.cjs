'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const I=require('../interface'),B=require('../chip-budget'),E=require('../circuit-policy'),P=require('../portfolio'),start=require('../server.cjs'),snap=require('../snapshot.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'link-')),password=randomUUID(),pid='linkqa';
let server,url;
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,[a,b]);
async function ask(sid,op,data={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...data})});
 const x=await r.json();assert.equal(r.status,status,op+' '+(data.action?.kind||data.a?.kind||'')+' '+(x.error||''));return x
}
async function main(){
 const setup=await new Promise(ok=>{server=start({port:0,dir:tmp,onReady:x=>{url=x.url;ok(x.setup)}})});
 const reg=async(name,code)=>(await ask('','register',{name,code,password})).sid;
 const lead=await reg('lead',setup),invite=async n=>reg(n,(await ask(lead,'invite')).code);
 const rx=await invite('receive'),eng=await invite('design'),rev=await invite('review'),view=await invite('viewer'),other=await invite('other');
 const read=async(u=lead)=>(await ask(u,'portfolio')).projects.find(p=>p.pid===pid);
 const apply=async(u,a)=>ask(u,'apply',{pid,version:(await read(u))?.version||0,a});
 const stamp=p=>[[pid,p.version,p.revision,p.state.rev]];
 const save=async(u,action,status=200,stamps)=>ask(u,'manage',{pid,action,stamps:stamps||stamp(await read(u))},status);
 await apply(lead,{kind:'create',pid,name:'BUDGET',goal:'接口约束联测'});
 await ask(lead,'grant',{pid,revision:1,changes:[{name:'design',role:'editor'},{name:'receive',role:'editor'},{name:'review',role:'reviewer'},{name:'viewer',role:'viewer'}]});
 assert.equal(await read(other),undefined);
 const metrics=[
  [{key:'VOH',op:'>=',limit:900,unit:'mV'},{key:'VOL',op:'<=',limit:.18,unit:'V'}],
  [{key:'pw',op:'>=',limit:4000,unit:'ps'},{key:'act',op:'<=',limit:11,unit:'ns'}],
  [{key:'time',op:'<=',limit:20,unit:'ns'}],[{key:'time',op:'<=',limit:20,unit:'ns'}]
 ];
 for(let i=0;i<4;i++)await apply(lead,{kind:'plan',plan:{name:['DRV','SENSE','REPORT','OTHER'][i],owner:i===1?'receive':'design',basis:'QA',deps:[[],['M1'],['M2'],[]][i],cases:i===1?['SS','TT']:['TT','SS'],metrics:metrics[i]}});
 await save(lead,{kind:'profile',stage:3,line:'SOC',lead:'lead',scope:'集成',team:'设计',due:'2027-01-01'});
 await save(lead,{kind:'ip',mid:'M1',name:'DRV',version:'A1',process:'65',path:'TOP/I1',maturity:'评审',source:'清单'});
 const v={txMin:1.62,txMax:1.98,rxMin:1.08,rxMax:1.32,voh:1.02,vol:.12,vih:.88,vil:.3,loss:.04,peak:1.32,rating:1.4,drive:1.2,pin:.65,wire:.25,launch:2,cross:1.5,settle:4,limit:9,pulse:7,shrink:1.5,minimum:5,ready:12,release:14,backfeed:.3,leakLimit:.5};
 const q={name:'ENABLE',tx:'M1',rx:'M2',txOwner:'design',rxOwner:'receive',txDomain:'A',rxDomain:'D',txPort:'en_o',rxPort:'en_i',conditions:'QA steady',source:'QA SPEC 3.1',keys:{high:'VOH',low:'VOL',width:'pw',delay:'act'},states:Object.fromEntries(Object.keys(I.states).map(k=>[k,'QA '+k])),values:v};
 const base=await read();assert.deepEqual(I.blockers(base.state,base),[]);assert(base.mods.every(x=>!x.interfaceRows));
 const normalized=I.normalize(q,base);assert.equal(I.rules(normalized).length,13);assert.deepEqual(I.inspect(normalized,base).gaps,[]);
 for(const [k,value] of Object.entries({txMin:2,rxMax:.9,voh:.89,vol:.29,rating:1.1,drive:.8,limit:7,minimum:6,ready:15,leakLimit:.2,vil:.9,peak:.5})){
  assert(I.rules({...q,values:{...v,[k]:value}}).some(x=>x.state==='冲突'),k)
 }
 assert(I.inspect(I.normalize({...q,values:{...v,ready:''}},base),base).gaps.some(x=>x.includes('缺参数')));
 assert(I.inspect({...normalized,states:{...q.states,rxOff:''}},base).gaps.some(x=>x.includes('反灌')));
 assert.throws(()=>I.normalize({...q,values:{...v,limit:'Infinity'}},base));assert.throws(()=>I.normalize({...q,rx:'M4'},base));
 assert.throws(()=>I.normalize({...q,rxOwner:'design'},base));assert.throws(()=>I.normalize({...q,keys:{...q.keys,delay:'pw'}},base));
 const submit={kind:'submitStage',reason:'集成验证'},post={kind:'interfacePlan',plan:q,reason:'初始版'},id='IF001';
 const ack=(side,revision,accept=true)=>({kind:'interfaceAck',side,id,revision,accept,reason:'按本端规格确认'});
 const decision=(revision,approve=true)=>({kind:'interfaceDecision',id,revision,approve,reason:'独立核验'});
 const get=p=>I.evaluate(p.state,p,p.state.interfaces[0]);
 await save(eng,post,403);await save(view,post,403);
 await save(lead,{...post,plan:{...q,values:{...v,drive:.7,release:11}}});
 assert.match(P.brief([await read()]).join(' '),/负载余量/);
 await save(lead,ack('tx',1),403);await save(rx,ack('tx',1),403);await save(view,ack('rx',1),403);
 await save(eng,ack('tx',1));await save(eng,ack('tx',1),409);await save(rev,decision(1),409);
 await save(rx,ack('rx',1));await save(rev,decision(1),409);await save(rev,decision(1,false));
 await save(lead,{...post,id,revision:1});await save(eng,ack('tx',1),409);await save(rx,ack('rx',2,false));
 await save(lead,{...post,id,revision:2});await save(eng,ack('tx',3),409,stamp(base));
 await save(eng,ack('tx',3));await save(rx,ack('rx',3));await save(lead,decision(3),403);await save(view,decision(3),403);await save(rev,decision(3));
 let pending=await read();assert.equal(get(pending).missing,8);assert.equal(get(pending).planCount,0);
 assert.equal(I.blockers({...pending.state,profile:{stage:1}},pending).length,0);assert(!get(pending).pass);
 async function verify(i,values,freeze=true){
  const mid='M'+(i+1),user=i===1?rx:eng;
  if(freeze){
   await save(user,{kind:'contract',mid,fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA-'+k])),reason:'冻结测量条件'});
   await save(rev,{kind:'contractDecision',mid,approve:true,reason:'逐项确认'})
  }
  const project=await read(),binding=project.mods[i].electrical.binding,run='run-'+project.version+'/'+mid+'/';
  const csv=['绑定版本,工况,指标,单位,实测,执行状态,来源',...['TT','SS'].flatMap((c,j)=>metrics[i].map((m,t)=>[binding,c,m.key,m.unit,values[j][t],'OK',run+c+'/'+m.key].join(',')))].join('\n');
  await apply(user,{kind:'run',id:mid,csv,file:'run.csv',revision:'R1',binding});
  await apply(user,{kind:'submit',id:mid,comment:'提交'});await apply(rev,{kind:'approve',id:mid,comment:'通过'})
 }
 const reports=async()=>{for(const category of E.stages(3)){
  const content=Buffer.from('QA '+category).toString('base64');
  await save(eng,{kind:'evidence',category,filename:category+'.txt',reason:'集成',result:'完整',content});
  const digest=(await read()).state.signoffs[category].digest;
  await save(rev,{kind:'evidenceDecision',approve:true,category,digest,reason:'已核对'})
 }};
 const sender=[[1100,.1],[1050,.12]],receiver=[[5700,7],[5100,8.6]],otherVals=[[12],[13]];
 await verify(0,sender);await verify(1,[[5700,7],[4900,9.6]]);await verify(2,otherVals);await verify(3,otherVals);
 await reports();const over=await read();
 assert(over.mods.every(m=>m.code==='done'&&!m.budgetSource));assert.equal(get(over).failed,2);assert.equal(get(over).missing,0);
 assert.equal(get(over).cases[0].name,'SS');near(get(over).cases[0].values[0].value,1.05);assert(!over.mods[3].interfaceRows);
 assert.equal(P.blockers(over.state,over).length,1);await save(lead,submit,409);
 await verify(1,receiver,false);await verify(2,otherVals,false);await reports();
 const coverage=async revision=>({kind:'interfaceVerify',id,revision,digest:(await read()).state.signoffs.interface.digest,reason:'逐项核对报告',refs:{timing:'§4.1',power:'§4.2',fault:'§4.3',model:'§4.4'}});
 const proof=await coverage(3);
 assert(!get(await read()).covered);await save(lead,submit,409);
 await save(lead,proof,403);await save(rx,proof,403);await save(view,proof,403);await save(rev,{...proof,digest:'stale'},409);
 await save(rev,{...proof,refs:{...proof.refs,model:''}},400);await save(rev,proof);await save(rev,proof,409);
 await reports();assert(!get(await read()).covered);
 if(process.env.CR_VERIFY_UI==='1'){
  const browser=await require('playwright-core').chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
   const page=await browser.newPage({viewport:{width:1360,height:985}});page.setDefaultTimeout(12000);
   await page.addInitScript(s=>sessionStorage.setItem('relay',s),rev);
   await page.goto(url+'/#interface-'+pid);await page.click('[data-a=if-verify]');
   for(const [k,t] of Object.entries({...proof.refs,reason:proof.reason}))await page.fill('#box [name="'+k+'"]',t);
   await page.click('#box footer .prime');await page.getByText('本接口报告覆盖已核对',{exact:true}).waitFor();
   await page.screenshot({path:path.join(process.env.CR_QA||tmp,'link-team.png'),fullPage:true,style:'#toast{visibility:hidden}'});
   console.log('PASS authorised reviewer browser: mapped active report sections')
  }finally{await browser.close()}
 }else await save(rev,await coverage(3));
 const good=await read();assert(get(good).pass);near(get(good).cases[0].values[2].value,5.1);
 const invalid=structuredClone(good);invalid.mods[1].electrical.fingerprint='new';assert(get(invalid).stale);
 const caseGap=structuredClone(good);caseGap.mods[1].caseNames.pop();assert(get(caseGap).gaps.some(x=>x.includes('工况集合')));
 for(const bad of [{status:'STOP'},{source:''},{value:-1},{error:'单位不符'},{value:null}]){
  const x=structuredClone(good);Object.assign(x.mods[0].interfaceRows[0],bad);assert.equal(get(x).missing,1);assert.equal(get(x).pass,false)
 }
 const dup=structuredClone(good);dup.mods[0].interfaceRows.push(dup.mods[0].interfaceRows[0]);assert.equal(get(dup).missing,1);
 await save(lead,submit);await save(rev,{kind:'reviewStage',approve:true,reason:'核对报告及读数'});
 assert.equal(P.stageLabel((await read()).state,await read()),'阶段通过');
 const revised={...q,values:{...v,wire:.35}};
 await save(lead,{...post,plan:revised,id,revision:3});assert.equal((await read()).state.gate,null);
 await save(eng,ack('tx',4));await save(rx,ack('rx',4));await save(rev,decision(4));
 const after=await read();assert.deepEqual(Object.keys(after.state.interfaceAfter),['M1','M2','M3']);assert(!E.outdated(after.state,after.mods[3]));
 assert(get(after).missing===8&&!get(after).reportOK);await save(lead,submit,409);
 await verify(0,sender);await verify(1,receiver);await verify(2,otherVals);await reports();await save(rev,await coverage(4));await save(lead,submit);
 assert(get(await read()).pass);
 const backup=path.join(tmp,'backup');await snap.snapshot(tmp,backup);await snap.verify(backup);
 const file=path.join(backup,'relay.sqlite'),db=new DatabaseSync(file);
 db.prepare("UPDATE management SET data=json_set(data,'$.interfaces[0].versions[0].plan.values.drive',999) WHERE pid=?").run(pid);db.close();
 await assert.rejects(snap.audit(file),/接口方案或确认记录摘要不符/);
 console.log('PASS interfaces | 13 checks, 6 identities, HTTP + SQLite, joint confirmation, return, drift, evidence, approved report, requalification, backup audit')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{recursive:true,force:true})});
