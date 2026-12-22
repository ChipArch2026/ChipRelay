'use strict';
// Replays the four published choices through a deterministic localhost fixture. No real inference in CI.
const assert=require('node:assert/strict'),os=require('node:os'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const H=require('../hub'),S=require('../study'),K=require('../memory'),C=require('../core'),rc=require('../examples/rc-live.json'),proof=require('../examples/rc-proof.json');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-hub-')),pid='RelayRC',target='Design2',password=crypto.randomUUID();
let index=0,server,url,browser;
const mock=http.createServer(async(req,res)=>{for await(const _ of req){}const choice=proof.choices[index++].choice;res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({choice})}}]}))});
async function api(op,sid,props={},expected=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,pid,version:1,...props})});
 const result=await r.json();assert.equal(r.status,expected,op+' '+JSON.stringify(result).slice(0,160));return result
}
const apply=(sid,version,a,status=200,id=pid)=>api('apply',sid,{pid:id,version,a},status);
const state=async(sid,id=pid)=>(await api('read',sid,{pid:id})).events.reduce((p,e)=>C.apply(p,e.a,{...e,team:true,users:['A','B','C']}),C.blank());
const summary=async sid=>H.aggregate((await api('portfolio',sid)).projects.map(x=>x.hub),true);
const project=(id)=>({kind:'create',pid:id,name:id,goal:'RC 驱动 200 nF 负载验证'});
const archive={kind:'study',record:rc,reason:'核对最差负载建立电压与峰值电流',confirm:true,modelReceipts:rc.rounds.map(()=>true)};
async function run(){
 const report=await S.review(rc,pid+'@1');assert.equal(report.best.option,3);assert.equal(report.done.length,5);
 for(const [i,round] of rc.rounds.entries()){
  if(i)for(const key of ['basis','model','choice'])assert.equal(key==='choice'?round.option:round[key],proof.choices[i-1][key]);
  const r=rc.plan.variables.r_ohm[round.option];assert.equal(round.samples.length,2);
  for(const sample of round.samples){
   const nf=rc.plan.conditions.c_nf[sample.index],log=sample.logs[0];
   assert(Math.abs(+log.match(/v100\s+=\s+(\S+)/i)[1]-(1-Math.exp(-100e-6/(r*nf*1e-9))))<0.00001);
   // 1 ns linear rise. Current peaks at the end of the ramp, not at the ideal step.
   const tau=r*nf*1e-9,rise=1e-9,peak=1000/r*(-Math.expm1(-rise/tau))*tau/rise;
   assert(Math.abs(-1000*Number(log.match(/idrive_min\s+=\s+(\S+)/i)[1])-peak)<0.00001)
  }
 }
 await new Promise(ok=>mock.listen(0,'127.0.0.1',ok));
 const info=await new Promise(ok=>{server=require('../server.cjs')({dir,port:0,endpoint:'http://127.0.0.1:'+mock.address().port+'/v1/chat/completions',model:proof.model,onReady:ok})});url=info.url;
 const register=async(name,code)=>(await api('register','',{name,password,code})).sid;
 const a=await register('A',info.setup),b=await register('B',(await api('invite',a)).code),c=await register('C',(await api('invite',a)).code);
 await apply(a,0,project(pid));await api('grant',a,{revision:1,changes:[{name:'B',role:'reviewer'},{name:'C',role:'viewer'}]});
 for(let i=1;i<5;i++){
  const r=await api('studyChoose',a,{confirm:true,record:{...rc,rounds:rc.rounds.slice(0,i)}});assert.equal(r.choice,rc.rounds[i].option);assert.equal(r.basis,rc.rounds[i].basis)
 }
 await apply(a,1,archive);const choose={kind:'studyChoice',action:'adopt',id:'M1',round:2,digest:rc.digest,review:0,reason:'仅限原规格'};
 await apply(a,2,choose,400);await apply(c,2,choose,403);assert.deepEqual((await summary(b)).count,[1,4,3,1,0,0]);
 await apply(a,2,{kind:'submit',id:'M1',comment:'已检查原始回放'});const review={kind:'approve',id:'M1',comment:'独立复核测试'};
 await apply(a,3,review,400);await apply(b,3,review);assert.deepEqual((await summary(a)).count,[1,4,3,1,1,0]);
 choose.review=4;await apply(b,4,choose,403);await apply(a,4,choose);await apply(a,5,choose,400);assert.deepEqual((await summary(b)).count,[1,4,3,1,1,1]);
 if(process.env.RELAY_HUB_BROWSER){
  browser=await require('playwright-core').chromium.launch({headless:true,executablePath:process.env.RELAY_HUB_BROWSER});
  const page=await browser.newPage();page.setDefaultTimeout(6000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(sid=>sessionStorage.setItem('relay',sid),c);await page.goto(url);await page.waitForSelector('.hstats');
  assert.deepEqual((await page.locator('.hstats b').allTextContents()).map(Number),[1,4,3,1,1,1]);
  await page.click('[data-hub="role:2"]');await page.locator('[data-hub="round:RelayRC:M1:3"]').click();await page.waitForSelector('#stDetail');assert.match(await page.innerText('#stDetail'),/4.5454/);
  await page.click('[data-act=cancel]');await page.waitForSelector('.hdecision');
  assert.equal(await page.locator('[data-act=edit]').count(),0);assert.deepEqual(errors,[]);await browser.close();browser=null
 }
 await apply(b,0,project(target),200,target);
 const item=K.excerpt((await api('memory',b,{pid:target})).cards.find(x=>x.kind==='study'));
 const cite={kind:'cite',draft:{memoryRefs:[item.key]},history:[item],reason:'复验本项目 200 nF 负载'};
 await apply(b,1,cite,200,target);await apply(b,2,cite,400,target);assert.equal((await summary(b)).reuse.length,1);assert.equal((await summary(a)).reuse.length,0);
 assert.equal((await api('memory',b,{pid:target})).cards.find(x=>x.key===item.key).uses.length,1);
 await api('grant',a,{revision:2,changes:[{name:'B',role:'none'}]});await api('read',b,{},403);
 const hidden=await api('read',b,{pid:target});assert(!JSON.stringify(hidden).includes(pid));assert.equal(hidden.events[1].hiddenSources,1);
 assert.equal((await state(b,target)).version,2);assert.equal((await summary(b)).reuse.length,0);
 assert.equal((await api('memory',b,{pid:target})).cards.length,0);await apply(b,2,cite,403,target);
 const old=(await state(a)).mods[0];await apply(a,5,{kind:'plan',id:'M1',plan:{...old.plan,basis:'新规格，必须重新验证'},reason:'修改测试条件'});
 assert.deepEqual((await summary(a)).count,[1,4,3,1,0,0]);assert((await api('memory',a)).cards.find(x=>x.kind==='study').obsolete);
 const off='Standalone';await apply(a,0,project(off),200,off);
 const imported=await S.create(rc.plan,off+'@1');
 const historic=await S.run(imported,{simulate:async text=>{for(const round of rc.rounds)for(const s of round.samples)if(S.decks(report.c,round.option,s.index)[0].text===text)return s.logs[0];throw Error('missing log')},signal:new AbortController().signal,choose:async()=>({choice:rc.rounds[imported.rounds.length].option,model:proof.model})});
 assert(historic.finished);await apply(a,1,{...archive,record:imported},200,off);
 const totals=await summary(a);assert.equal(totals.unverified,4);assert.equal(totals.model.length,4);
 const stats=require('../portfolio').insights((await api('portfolio',a)).projects);
 assert.equal(stats.via.model.rounds,4);assert.equal(stats.via.unverified.rounds,4);
 console.log('PASS 10 analytic RC checks, model provenance replay, unverified import, review separation, adoption, revision, ACL, citation redaction'+(process.env.RELAY_HUB_BROWSER?', live team dashboard':''))
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 if(browser)await browser.close();for(const s of [server,mock])if(s?.listening)await new Promise(ok=>{s.close(ok);s.closeAllConnections()});
 for(const n of ['relay.sqlite','relay.sqlite-wal','relay.sqlite-shm'])if(fs.existsSync(path.join(dir,n)))fs.unlinkSync(path.join(dir,n));fs.rmdirSync(dir)
});
