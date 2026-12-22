'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),https=require('node:https'),net=require('node:net'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync,fork}=require('node:child_process'),S=require('../study'),B=require('../snapshot.cjs'),run=require('../server.cjs'),W=require('../worker.cjs'),R=require('../runtime-node.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'relay-enterprise-')),p=f=>path.join(root,f),read=f=>fs.readFileSync(p(f));
const openssl=process.env.RELAY_OPENSSL||'openssl';
const ssl=(...args)=>execFileSync(openssl,args,{cwd:root,stdio:'pipe',windowsHide:true});
function issue(name,server=false){
 ssl('req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',name+'.key','-out',name+'.csr','-subj','/CN='+name);
 fs.writeFileSync(p(name+'.ext'),'extendedKeyUsage='+(server?'serverAuth\nsubjectAltName=IP:127.0.0.1':'clientAuth')+'\n');
 ssl('x509','-req','-in',name+'.csr','-CA','ca.crt','-CAkey','ca.key','-CAcreateserial','-days','1','-out',name+'.crt','-extfile',name+'.ext');
 return new crypto.X509Certificate(read(name+'.crt')).fingerprint256.replaceAll(':','')
}
let server,port,url,time=Date.now(),cfg,br,primary,modelHost,live;
let badChoice=false;
const stop=async()=>{https.globalAgent.destroy();if(server?.listening)await new Promise(ok=>{server.close(ok);server.closeAllConnections()})};
const boot=async dir=>{await new Promise((ok,no)=>{server=run({port,dir,enterprise:cfg,endpoint:live?.endpoint,model:live?.name,queueOptions:{now:()=>time},onReady:ok});server.once('error',no)})};
const pid='chipA';
function ask(op,subject,data={},expected=200,cert='gateway'){
 return new Promise((ok,no)=>{
  const req=https.request(url+(op==='ready'?'/ready':'/api'),{method:op==='ready'?'GET':'POST',ca:read('ca.crt'),cert:read(cert+'.crt'),key:read(cert+'.key'),headers:{'Content-Type':'application/json','x-relay-issuer':'test-idp','x-relay-subject':subject},signal:AbortSignal.timeout(30000)},res=>{
   let s='';res.on('data',x=>s+=x);res.on('end',()=>{try{assert.equal(res.statusCode,expected,op+' '+s.slice(0,115));ok(JSON.parse(s))}catch(e){no(e)}})
  });req.on('error',e=>no(Error(op+' '+e.message)));req.end(op==='ready'?'':JSON.stringify({op,pid,version:1,...data}))
 })
}
async function main(){
 ssl('req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout','ca.key','-out','ca.crt','-subj','/CN=relay-test-ca','-days','1','-addext','basicConstraints=critical,CA:TRUE');
 port=await new Promise(ok=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>ok(n))})});
 url='https://127.0.0.1:'+port;
 issue('service',true);
 const tls=n=>({url,cert:p(n+'.crt'),key:p(n+'.key'),ca:p('ca.crt')});
 cfg={...tls('service'),origin:url,issuer:'test-idp',gateways:[issue('gateway')],people:{dev:'设计',lead:'负责人',review:'复核'},workers:{[issue('sim1')]:{name:'sim1',projects:[pid]},[issue('sim2')]:{name:'sim2',projects:[pid]},[issue('other')]:{name:'other',projects:['teamB']}}};
 const a=W.transport(tls('sim1')),b=W.transport(tls('sim2')),other=W.transport(tls('other'));
 if(process.argv.includes('--live'))live=await require('../local-model.cjs').launch();
 else{
  modelHost=require('node:http').createServer(async(req,res)=>{
   const chunks=[];for await(const b of req)chunks.push(b);
   const message=JSON.parse(Buffer.concat(chunks));
   assert(!message.messages[0].content.includes('PULSE'));
   const choice=badChoice?-1:message.response_format.json_schema.schema.properties.choice.enum[0];
   res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({choice})}}]}))
  });
  await new Promise(ok=>modelHost.listen(0,'127.0.0.1',ok));
  live={name:'fixture',endpoint:'http://127.0.0.1:'+modelHost.address().port+'/v1/chat/completions'}
 }
 await boot(p('working'));assert((await ask('info','dev')).federated);
 await ask('info','unknown',{},403);await ask('register','dev',{},403);
 await ask('info','lead',{},403,'sim1');
 await ask('apply','lead',{a:{kind:'create',pid,name:'实测',goal:'后台仿真'},version:0});
 assert.equal((await ask('portfolio','lead')).projects.find(x=>x.pid===pid).requireProducts,true);
 await ask('grant','lead',{revision:1,changes:[{name:'设计',role:'editor'},{name:'复核',role:'reviewer'}]});
 const submit={plan:{...require('../examples/study-rc.json'),rounds:2},request:crypto.randomUUID()};
 await ask('runSubmit','review',submit,403);
 const {id}=await ask('runSubmit','dev',submit);
 assert.equal((await ask('runSubmit','dev',submit)).id,id);
 assert.deepEqual(await other({op:'claim'}),{});
 console.log('gateway authenticated');const tasks=await Promise.all([a({op:'claim'}),b({op:'claim'})]);assert.equal(tasks.filter(x=>x.id).length,1);
 const ix=tasks.findIndex(x=>x.id),first=tasks[ix],call=[a,b][ix],second=[b,a][ix],signal=new AbortController().signal;
 const logs=[await R.simulate(first.decks[0],signal)];
 const result={op:'result',id,ticket:first.ticket,attempt:first.attempt,logs};
 assert(!(await call(result)).complete);assert((await call(result)).replayed);await assert.rejects(call({...result,logs:['changed']}),/409/);
 console.log('first sample committed');const old=await call({op:'next',id,attempt:first.attempt});
 await stop();await boot(p('working'));time+=361000;
 assert.equal((await ask('runList','dev')).items[0].state,'interrupted');
 await ask('runResume','dev',{id,reason:'节点停机，恢复剩余工况'});
 console.log('resume accepted');assert(await W.once(second,signal));await assert.rejects(call({...result,ticket:old.ticket}),/409/);
 console.log('worker finished');const detail=await ask('runInspect','review',{id});assert.equal(detail.state,'done');
 const v=await S.review(detail.record,pid+'@1');assert.equal(v.best.option,1);
 assert.equal(detail.events.filter(e=>e.event==='sample').length,4);
 const task2=await ask('runSubmit','dev',{...submit,request:crypto.randomUUID()});
 const loan=await a({op:'claim'});assert.equal(loan.id,task2.id);
 await ask('grant','lead',{revision:2,changes:[{name:'设计',role:'viewer'}]});
 await assert.rejects(a({op:'next',id:loan.id,attempt:loan.attempt}),/409/);
 assert.equal((await ask('runList','lead')).items[0].state,'stale');
 const started=Date.now(),latency=[];
 for(let i=0;i<8;i++)await Promise.all(Array.from({length:12},async()=>{const t=Date.now();await ask('runList','review');latency.push(Date.now()-t)}));
 console.log('96 reads, concurrency 12, elapsed ms',Date.now()-started,'p95 ms',latency.sort((a,b)=>a-b)[91]);
 const backup=await B.snapshot(p('working'),p('snapshot'));assert.equal(backup.counts.jobs,2);assert.equal(backup.counts.samples,4);
 await B.snapshot(p('snapshot'),p('restored'),true);
 await stop();await boot(p('restored'));
 assert.deepEqual(await ask('runInspect','lead',{id}),detail);
 assert.equal((await ask('ready','lead')).queue.done,1);
 if(process.argv.includes('--cluster')){
  await stop();fs.writeFileSync(p('cfg.json'),JSON.stringify(cfg));
  primary=fork(path.resolve(__dirname,'../cluster.cjs'),[],{silent:true,windowsHide:true,env:{...process.env,RELAY_PORT:String(port),RELAY_ENTERPRISE:p('cfg.json'),RELAY_DATA:p('restored'),RELAY_REPLICAS:'2'}});
  const replicas=new Set();let clusterOutput='';
  primary.stdout.on('data',s=>{clusterOutput+=s;for(const m of clusterOutput.matchAll(/replica-ready (\d+)\b/g))replicas.add(+m[1])});
  primary.stderr.on('data',s=>{if(!String(s).includes('replica-replacing'))console.error(String(s).slice(0,180))});
  const until=async f=>{const end=Date.now()+60000;while(!f()){if(primary.exitCode!==null||Date.now()>end)throw Error('Cluster timeout');await new Promise(ok=>setTimeout(ok,200))}};
  await until(()=>replicas.size>=2);
  const submit2={...submit,request:crypto.randomUUID()};
  const pending=await ask('runSubmit','lead',submit2);
  console.log('second job queued');const race=await Promise.all([a({op:'claim'}),b({op:'claim'})]);assert.equal(race.filter(x=>x.id).length,1);
  const ticket=race.find(x=>x.id),peer=race[0].id?a:b;assert.equal(ticket.id,pending.id);
  const accepted={op:'result',id:ticket.id,attempt:ticket.attempt,ticket:ticket.ticket,logs:[await R.simulate(ticket.decks[0],signal)]};
  console.log('claimed',ticket.attempt);await peer(accepted);
  const victim=[...replicas][0];
  assert(Number.isSafeInteger(victim)&&victim>0);
  process.kill(victim,'SIGTERM');
  await until(()=>replicas.size>=3);
  console.log('replica replaced');assert((await peer(accepted)).replayed);
  assert.equal((await ask('runInspect','lead',{id:ticket.id})).events.filter(e=>e.event==='sample').length,1);
  await ask('runCancel','lead',{id:ticket.id,reason:'恢复演练完毕'});
  await assert.rejects(peer({op:'next',id:ticket.id,attempt:ticket.attempt}),/409/);
  console.log('PASS multi-process replacement, retained journal, acknowledged retry and cancellation');
  if(process.argv.includes('--browser')){
   const {chromium}=require('playwright-core');
   br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
   const ctx=await br.newContext({ignoreHTTPSErrors:true,clientCertificates:[{origin:url,cert:read('gateway.crt'),key:read('gateway.key')}],extraHTTPHeaders:{'x-relay-issuer':cfg.issuer,'x-relay-subject':'lead'}});
   const page=await ctx.newPage();page.setDefaultTimeout(45000);const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url+'/design');await page.click('[data-act=study]');await page.click('#stQueue summary');
   await page.waitForSelector('#stJobs button');
   await page.click('#stForm summary');await page.fill('[data-field="rounds"]','1');await page.click('#stCheck');
   await page.click('#stSubmit');await page.waitForFunction(()=>document.querySelector('#stJobs').textContent.includes('等待节点'));
   await page.close();
   assert(await W.once(b,signal));
   const next=await ctx.newPage();next.setDefaultTimeout(30000);await next.goto(url+'/design');await next.click('[data-act=study]');await next.click('#stQueue summary');
   await next.locator('#stJobs button').first().click();await next.waitForFunction(()=>document.querySelector('#stState')?.textContent.includes('2/2'));
   assert.match(await next.innerText('#stState'),/没有满足/);
   assert.deepEqual(errors,[]);
   await br.close();br=null;
   console.log('PASS enterprise UI: closed tab, executed and reopened diagnostic result')
  }
 }
 if(!process.argv.includes('--cluster')){
  const ai={...submit,mode:'ai',request:crypto.randomUUID()};
  await ask('runSubmit','lead',ai,400);
  const auto=await ask('runSubmit','lead',{...ai,confirm:true});
  if(modelHost){
   badChoice=true;await assert.rejects(W.once(a,signal),/502/);
   const partial=await ask('runInspect','lead',{id:auto.id});
   assert.equal(partial.state,'failed');assert.equal(partial.record.rounds.length,1);badChoice=false;
   await ask('runResume','lead',{id:auto.id,reason:'模型恢复后继续'})
  }
  assert(await W.once(b,signal));
  const aiResult=await ask('runInspect','lead',{id:auto.id});
  assert.equal(aiResult.state,'done');assert.equal(aiResult.record.rounds[1].via,'model');
  assert.equal(aiResult.events.filter(e=>e.event==='choice').length,1);
  assert.equal((await S.review(aiResult.record,pid+'@1')).done.length,2);
  console.log('PASS background AI',live.name,aiResult.record.rounds[1].option);
  if(process.argv.includes('--model-archive')){
   const save={kind:'study',jobId:auto.id,record:aiResult.record,confirm:true,reason:'核实后台选点回执'};
   const archived=await ask('apply','lead',{a:save});
   assert.deepEqual(archived.entry.a.modelReceipts,[false,true]);
   const portfolio=await ask('portfolio','lead');
   assert.equal(require('../hub').aggregate(portfolio.projects.map(p=>p.hub),true).model.length,1);
   console.log('PASS verified backend queue model receipt');return
  }
  const cmd={kind:'study',jobId:id,record:detail.record,executedBy:'invalid',confirm:true,reason:'核实执行来源'};
  await ask('apply','lead',{a:{...cmd,jobId:crypto.randomUUID()}},409);
  assert.equal((await ask('apply','lead',{a:cmd})).entry.a.executedBy,'设计');
  await ask('apply','lead',{version:2,a:{kind:'submit',id:'M1',comment:'核对原始测量'}});
  await ask('grant','lead',{revision:3,changes:[{name:'设计',role:'reviewer'}]});
  const approval={version:3,a:{kind:'approve',id:'M1',comment:'独立复核'}};
  await ask('apply','dev',approval,400);
  await ask('apply','review',approval);
  assert.equal((await B.audit(p('restored/relay.sqlite'))).studies,1);
  console.log('PASS bound worker origin and independent review')
 }
 console.log('PASS gateway, TLS 1.3, 3 workers, project scope, 4 live analyses, interruption, restart, idempotency, revocation and recovery')
}
main().catch(e=>{console.error(e.message,e.stack?.split('\n').slice(1,4));process.exitCode=1}).finally(async()=>{
 if(br)await br.close();
 if(modelHost){modelHost.close();modelHost.closeAllConnections()}
 live?.close?.();
 if(primary&&primary.exitCode===null){
  https.globalAgent.destroy();
  await new Promise(ok=>{primary.once('exit',ok);if(primary.connected)primary.send('shutdown')})
 }
 await stop();
 for(const name of ['working','snapshot','restored']){
  const d=p(name);if(!fs.existsSync(d))continue;
  for(const n of fs.readdirSync(d)){const f=path.join(d,n);if(fs.lstatSync(f).isFile())fs.unlinkSync(f)}
  fs.rmdirSync(d)
 }
 for(const n of fs.readdirSync(root))if(fs.lstatSync(p(n)).isFile())fs.unlinkSync(p(n));
 fs.rmdirSync(root)
})
