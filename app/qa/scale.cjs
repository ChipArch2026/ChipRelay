'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),https=require('node:https'),net=require('node:net'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync,fork}=require('node:child_process'),S=require('../study'),B=require('../snapshot.cjs'),W=require('../worker.cjs'),R=require('../runtime-node.cjs');
const openssl=process.env.RELAY_OPENSSL||'openssl';
const ssl=(...args)=>execFileSync(openssl,args,{cwd:root,stdio:'pipe',windowsHide:true});
function issue(name,server=false){
 ssl('req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',name+'.key','-out',name+'.csr','-subj','/CN='+name);
 fs.writeFileSync(p(name+'.ext'),'extendedKeyUsage='+(server?'serverAuth\nsubjectAltName=IP:127.0.0.1':'clientAuth')+'\n');
 ssl('x509','-req','-in',name+'.csr','-CA','ca.crt','-CAkey','ca.key','-CAcreateserial','-days','1','-out',name+'.crt','-extfile',name+'.ext');
 return new crypto.X509Certificate(read(name+'.crt')).fingerprint256.replaceAll(':','')
}
const {performance}=require('node:perf_hooks'),{DatabaseSync}=require('node:sqlite'),E=require('../circuit-policy');
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
const opts=new Map();
for(let i=2;i<process.argv.length;i+=2){
 const key=process.argv[i],value=process.argv[i+1];
 assert(['--seconds','--out','--profile','--interval','--transport'].includes(key)&&!opts.has(key)&&value?.trim()&&!value.startsWith('--'),'用法: node qa/scale.cjs [--seconds 480] [--out 新目录] [--profile shift] [--interval 秒] [--transport compare]');
 opts.set(key,value)
}
const arg=(key,fallback)=>opts.get(key)??fallback;
const seconds=Number(arg('--seconds',480));
assert(Number.isInteger(seconds)&&seconds>=0&&seconds<=82800,'--seconds 0..82800');
const profile=arg('--profile','base'),shift=profile==='shift',intervalMs=Number(arg('--interval',4))*1000;
assert(['base','shift'].includes(profile)&&Number.isInteger(intervalMs)&&intervalMs>=1000&&intervalMs<=30000,'Invalid profile or interval');
const compareTransport=opts.has('--transport');
assert(!compareTransport||arg('--transport')==='compare','--transport compare');
const probes={before:crypto.randomUUID(),after:crypto.randomUUID()};
const out=path.resolve(arg('--out',path.join(process.cwd(),'scale-'+Date.now())));fs.mkdirSync(path.dirname(out),{recursive:true});
fs.mkdirSync(out);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'relay-scale-')),p=f=>path.join(root,f),read=f=>fs.readFileSync(p(f));
const dest=n=>path.join(out,n),runId=crypto.randomUUID(),uid=i=>'u'+String(i).padStart(3,'0');
const people=Object.fromEntries(Array.from({length:100},(_,i)=>[uid(i),uid(i)]));
const teams=Array.from({length:10},(_,i)=>({pid:'IC'+String(i+1).padStart(2,'0'),i,owner:uid(i*10),engineer:uid(i*10+1),reviewer:uid(i*10+6),version:0,rev:0,acl:1,writes:0,tasks:0,flags:new Set()}));
const agg={format:'chiprelay-enterprise-run/1',runId,version:require('../package.json').version,started:new Date().toISOString(),plannedSeconds:seconds,subjects:100,projects:10,replicas:2,profile,intervalMs,mode:seconds>=400?'sustained':'smoke',platform:process.platform,node:process.version,cpuSlots:os.availableParallelism(),startFreeMiB:Math.round(os.freemem()/1048576),timeline:[],checks:{},status:'running'};
agg.connectionPolicy={clientIdleMs:24000,serverIdleMs:45000,unexpectedRetries:0};
const timings=[],agents=new Map(),allSubjects=new Set(),expected=new Map(),replicas=new Set(),alive=new Set();
let url,port,primary,client,phase='setup',peak=0,active=0,broken=0;
function dump(){
 const next=dest('acceptance.tmp');
 fs.writeFileSync(next,JSON.stringify(agg,null,2));
 fs.renameSync(next,dest('acceptance.json'))
}
const quant=(list,k)=>list.length?list[Math.ceil(list.length*k)-1]:null;
function summary(rows){
 const a=rows.filter(x=>x.status===200).map(x=>x.ms).sort((a,b)=>a-b);
 return {requests:rows.length,ok:a.length,denied:rows.filter(x=>x.status===403).length,conflicts:rows.filter(x=>x.status===409).length,
   limited:rows.filter(x=>x.status===429).length,p50:quant(a,.50),p95:quant(a,.95),p99:quant(a,.99),max:a.at(-1)??null}
}
const request=(subject,op,data={},expectedStatus=200)=>new Promise((resolve,reject)=>{
 if(!agents.has(subject))agents.set(subject,new https.Agent({...client,keepAlive:true,timeout:agg.connectionPolicy.clientIdleMs,agentKeepAliveTimeoutBuffer:5000,maxSockets:3,maxFreeSockets:2}));
 active++;peak=Math.max(peak,active);
 const start=performance.now(),label=phase;let settled=false;
 const stop=()=>{if(settled)return false;settled=true;active--;return true};
 let handshakeMs;
 const req=https.request(url+'/api',{agent:agents.get(subject),method:'POST',headers:{'Content-Type':'application/json','x-relay-issuer':'scale-local','x-relay-subject':subject},signal:AbortSignal.timeout(30000)},res=>{
  let text='';res.setEncoding('utf8');res.on('data',s=>text+=s);res.on('error',failed);res.on('end',()=>{
   if(!stop())return;
   try{
    const status=res.statusCode,ms=Math.round((performance.now()-start)*10)/10;
    timings.push({phase:label,op,ms,status,reused:!!req.reusedSocket,handshakeMs});allSubjects.add(subject);
    const obj=JSON.parse(text);
    assert([].concat(expectedStatus).includes(status),op+' '+subject+' '+status+' '+(obj.error||'unexpected result'));
    resolve({data:obj,status})
   }catch(e){reject(e)}
  })
 });
 req.on('socket',s=>s.connecting&&s.once('secureConnect',()=>{handshakeMs=+(performance.now()-start).toFixed(1);if(s.getProtocol()!=='TLSv1.3')req.destroy(Error('TLS version mismatch'))}));
 function failed(e){
  if(!stop())return;
  broken++;
  if(label!=='inflight'||!Object.values(probes).includes(data.request)){
   agg.firstTransportFailure??={phase:label,wave:agg.timeline.length+1,op,code:e.code||e.name,reused:!!req.reusedSocket,elapsedMs:Math.round(performance.now()-start)}
  }
  reject(Error(op+' transport '+e.message))
 }
 req.on('error',failed);
 req.end(JSON.stringify({op,...data}))
});
const api=async(...args)=>(await request(...args)).data;
const stamp=t=>[t.pid,t.version,t.acl,t.rev];
const packet=(t,u,action)=>({pid:t.pid,request:crypto.randomUUID(),requester:u,action,stamps:[stamp(t)]});
const manage=async(t,u,a)=>{
 const body=packet(t,u,a),reply=await api(u,'manage',body);
 assert.equal(reply.replayed,false);assert.equal(reply.request,body.request);
 t.rev++;t.writes++;expected.set(body.request,[u,t.pid,t.rev]);return body
};
const apply=async(t,u,a)=>{const x=await api(u,'apply',{pid:t.pid,version:t.version,a});assert.equal(x.entry.user,u);t.version++};
const grant=async(t,changes)=>{const a=await api(t.owner,'grant',{pid:t.pid,revision:t.acl,changes});assert.equal(a.revision,++t.acl)};
async function provision(t){
 const {pid,i,owner,engineer,reviewer}=t;
 await apply(t,owner,{kind:'create',pid,name:'设计项目 '+pid,goal:'时钟唤醒及复位验证'});
 await grant(t,Array.from({length:9},(_,j)=>({name:uid(i*10+j+1),role:j<5?'editor':j<7?'reviewer':'viewer'})));
 const plan={name:'唤醒控制',owner:engineer,basis:'WAKE-R1',deps:[],cases:['Nom','Cold'],metrics:[{key:'lock',op:'<=',limit:32,unit:'cyc'},{key:'width',op:'>=',limit:4,unit:'ns'}]};
 const proposed=await Promise.all([owner,engineer].map(who=>request(who,'apply',{pid,version:t.version,a:{kind:'plan',plan}},[200,409])));
 assert.deepEqual(proposed.map(r=>r.status).sort(),[200,409]);t.version++;
 await manage(t,owner,{kind:'profile',lead:owner,stage:3,team:'T'+i,line:'低功耗时钟',scope:'唤醒与复位',due:'2027-06-30'});
 await manage(t,owner,{kind:'ip',mid:'M1',name:'CLKGEN',path:'TOP/CLK',version:'2.3',process:'40LP',source:'REF'+i,maturity:'试用'});
 const fields=Object.fromEntries(Object.keys(E.fields).map(k=>[k,'baseline-'+k]));
 await manage(t,engineer,{kind:'contract',mid:'M1',reason:'首版',fields});
 await manage(t,reviewer,{kind:'contractDecision',mid:'M1',approve:true,reason:'基准核对'});
 const binding=pid+'.M1.v1',csv='绑定版本,工况,指标,单位,实测,执行状态,来源\n'+['Nom,lock,cyc,22','Cold,lock,cyc,30','Nom,width,ns,5','Cold,width,ns,4'].map((x,j)=>binding+','+x+',OK,'+pid+'-L'+j).join('\n');
 await apply(t,engineer,{kind:'run',id:'M1',csv,binding,file:'measure.csv',revision:'R1'});
 await apply(t,engineer,{kind:'submit',id:'M1',comment:'首轮验证'});await apply(t,reviewer,{kind:'approve',id:'M1',comment:'独立复核'});
 const submit={src:pid,mid:'M1',key:'lock',action:'submit',stamps:[stamp(t)],confidence:'hypothesis',note:{title:'时钟唤醒 '+pid,observed:'低温余量收窄',cause:'负载影响待查',remedy:'补充时序检查',scope:'本版',exclude:'异步模式',method:'逐工况复核'}};
 const card=(await api(engineer,'knowledge',submit)).event;
 await api(reviewer,'knowledge',{action:'review',card:card.id,approve:true,reason:'仅限本版',stamps:submit.stamps});
 const first=packet(t,owner,task(t,1)),second=packet(t,owner,{...task(t,1),name:'备用方案'});
 const results=await Promise.all([first,second].map(x=>request(owner,'manage',x,[200,409])));
 assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
 const won=results.findIndex(x=>x.status===200),ok=won?second:first;
 assert.equal(results[won].data.request,ok.request);t.rev++;t.writes++;expected.set(ok.request,[owner,pid,t.rev]);t.work='T'+t.rev;
 await api(owner,'manage',{...ok,action:{...ok.action,resource:'其他资源'}},409);
 const retries=await Promise.all([api(owner,'manage',ok),api(owner,'manage',ok)]);
 assert(retries.every(x=>x.replayed&&x.request===ok.request));t.saved=ok;
 await manage(t,engineer,{kind:'deliver',id:t.work,reason:'首轮测量'});
 await manage(t,reviewer,{kind:'accept',id:t.work,approve:true,reason:'复核交付件'});t.tasks=1;
 const proof=await api(owner,'portfolio');assert.deepEqual(stamp(t),require('../reuse').stamp(proof.projects[0]));
 assert.equal(proof.projects[0].mods[0].code,'done')
}
const shiftQA=shift?require('./shift.cjs')({api,manage,teams,grant,packet,expected,agg,replicas,alive,until,probes,p,task,resetConnections:()=>{for(const a of agents.values())a.destroy();agents.clear()}}):null;
function task(t,n){return {kind:'task',name:'验证交付 '+n,start:'2027-01-01',end:'2027-01-03',percent:5,owner:uid(t.i*10+1+(n-1)%5),resource:'bench-'+t.i,deliverable:'唤醒与时序核对 '+n}}
async function workload(t,cycle){
 const k=cycle%3,n=t.tasks+1,a=task(t,n),u=k===0?t.owner:k===1?a.owner:uid(t.i*10+6+(n%2));
 const act=k===0?a:k===1?{kind:'deliver',id:t.work,reason:'测量对应版本 '+n}:{kind:'accept',id:t.work,approve:true,reason:'核对通过 '+n};
 const idx=Number(u.slice(1))%10;
 await Promise.all(Array.from({length:10},async(_,j)=>{
  const who=uid(t.i*10+j);
  if(j===idx){
   const body=await manage(t,who,act);
   if(k===0)t.work='T'+t.rev;
   if(k===2)t.tasks++;
   if(cycle%6===0){const replay=await api(who,'manage',body);assert(replay.replayed);t.retries=(t.retries||0)+1}
   return
  }
  if(shift&&who===shiftQA.boss){shiftQA.checkScope(await api(who,'oversight'));return}
  const op=['portfolio','read','permissions','access','circuitDetail','knowledge','memory','runList','list','portfolio'][(cycle+j)%10];
  const r=await api(who,op,{pid:t.pid,version:t.version,mid:'M1',action:'list'});
  if(op==='portfolio'){assert.equal(r.projects.length,1);assert.equal(r.projects[0].pid,t.pid);assert.equal(r.projects[0].mods[0].code,'done')}
  if(op==='list')assert.deepEqual(r.list.map(x=>x.pid),[t.pid]);
  if(op==='read'){assert.equal(r.events.length,t.version);assert.equal(r.events[0].a.pid,t.pid)}
  if(op==='permissions')assert.deepEqual(JSON.parse(r.permissions).map(x=>x.pid),[t.pid]);
  if(op==='knowledge')assert.deepEqual(r.cards.map(x=>x.src),[t.pid]);
  if(op==='circuitDetail')assert.equal(r.meta.valid,4);
  if(op==='access')assert.equal(r.revision,t.acl)
 }))
}
async function rotate(t){
 const user=uid(t.i*10+9),pid=t.pid;
 await grant(t,[{name:user,role:'none'}]);
 await Promise.all(['read','runList','circuitDetail','access'].map(op=>api(user,op,{pid,mid:'M1',version:t.version},403)));
 assert.deepEqual((await api(user,'portfolio')).projects,[]);assert.deepEqual((await api(user,'knowledge',{action:'list'})).cards,[]);
 await api(t.owner,'manage',t.saved,403);
 await grant(t,[{name:user,role:'viewer'}]);
 assert.equal((await api(user,'read',{pid})).role,'viewer');
 await api(user,'manage',packet(t,user,task(t,999)),403)
}

async function until(fn){
 const end=Date.now()+60000;
 while(!fn()){if(primary.exitCode!==null||Date.now()>end)throw Error('Isolated cluster did not start');await wait(100)}
}
async function start(){
 ssl('req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout','ca.key','-out','ca.crt','-subj','/CN=relay-test-ca','-days','1','-addext','basicConstraints=critical,CA:TRUE');
 port=await new Promise(ok=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>ok(n))})});
 url='https://127.0.0.1:'+port;
 issue('service',true);
 const tls=n=>({url,cert:p(n+'.crt'),key:p(n+'.key'),ca:p('ca.crt')});
 const cfg={...tls('service'),origin:url,issuer:'scale-local',gateways:[issue('gateway')],people,workers:{[issue('sim1')]:{name:'sim1',projects:['IC01']},[issue('sim2')]:{name:'sim2',projects:['IC01']}}};
 client={ca:read('ca.crt'),cert:read('gateway.crt'),key:read('gateway.key'),minVersion:'TLSv1.3',rejectUnauthorized:true};
 fs.writeFileSync(p('cfg.json'),JSON.stringify(cfg),{mode:0o600});
 const env={...process.env,RELAY_PORT:String(port),RELAY_ENTERPRISE:p('cfg.json'),RELAY_DATA:p('working'),RELAY_REPLICAS:'2',RELAY_ENDPOINT:'',RELAY_MODEL:'',RELAY_SOS_CONFIG:''};
 if(shift)fs.writeFileSync(p('shift-fixture.json'),JSON.stringify(probes),{flag:'wx'});
 primary=fork(path.resolve(__dirname,shift?'shift-replica.cjs':'../cluster.cjs'),[],{silent:true,windowsHide:true,env});
 let output='';
 primary.stdout.on('data',buf=>{output+=buf;for(const match of output.matchAll(/replica-ready (\d+)\b/g)){
  const n=Number(match[1]);if(!replicas.has(n)){replicas.add(n);alive.add(n)}
 }});
 primary.stderr.on('data',buf=>{if(!String(buf).includes('replica-replacing'))console.error(String(buf).slice(0,120))});
 await until(()=>replicas.size===2);
 return [W.transport(tls('sim1')),W.transport(tls('sim2'))]
}
const runPlan={...require('../examples/study-rc.json'),rounds:2};
async function job(workers){
 const t=teams[0],{pid,engineer,version}=t,submit={pid,version,plan:runPlan,request:crypto.randomUUID()};
 const result=await Promise.all([api(engineer,'runSubmit',submit),api(engineer,'runSubmit',submit)]);
 const {id}=result[0];assert.equal(id,result[1].id);
 const claims=await Promise.all(workers.map(x=>x({op:'claim'})));
 assert.equal(claims.filter(v=>v.id).length,1);
 const i=claims.findIndex(x=>x.id),ticket=claims[i];assert.equal(ticket.id,id);
 const call=workers[i],next=workers[1-i],logs=[];
 for(const deck of ticket.decks)logs.push(await R.simulate(deck,new AbortController().signal));
 const receipt={op:'result',id,ticket:ticket.ticket,attempt:ticket.attempt,logs};
 assert(!(await call(receipt)).complete);
 const start=performance.now();assert((await call(receipt)).replayed);
 agg.checks.claim={jobs:1,claimants:2,holders:1,initialSamples:1,requestDeduplicated:true,replayedOnce:true};
 return {id,pid,start,next,call,receipt}
}
async function recover(j){
 const {id,pid,call,next,receipt}=j,t=teams[0];
 const check=()=>api(t.reviewer,'runInspect',{pid,id});
 const before=await check();assert.equal(before.state,'interrupted');
 const marked=performance.now();
 await api(t.engineer,'runResume',{pid,id,reason:'确认原执行节点已停止，续跑剩余工况'});
 assert(await W.once(next,new AbortController().signal));
 await assert.rejects(call(receipt),/409/);
 const detail=await check();assert.equal(detail.state,'done');const v=await S.review(detail.record,pid+'@'+t.version);
 assert(v.finished);assert.equal(detail.events.filter(e=>e.event==='sample').length,4);
 assert.equal(detail.events.filter(e=>e.event==='interrupted').length,1);
 agg.checks.recovery={naturalLease:true,detectedAfterSec:Math.round((marked-j.start)/1000),resumeMs:Math.round(performance.now()-marked),samples:4,lateRejected:true};
 console.log('PASS natural lease, resumed by second node, four distinct samples')
}
async function replaceReplica(){
 for(const a of agents.values())a.destroy();agents.clear();
 const victim=[...alive][0],t=performance.now();assert(Number.isSafeInteger(victim)&&victim>0&&replicas.has(victim));
 // Only the child just announced by this temporary, private cluster is stopped.
 process.kill(victim,'SIGTERM');alive.delete(victim);
 await until(()=>replicas.size===3);
 const proof=await api(teams[0].owner,'manage',teams[0].saved);
 assert(proof.replayed);
 agg.checks.replacement={replicas:2,replacementReadyMs:Math.round(performance.now()-t),replay:true};
 console.log('PASS isolated replica replaced, prior receipt replayed')
}
async function verify(){
 const totals=teams.reduce((n,t)=>n+t.rev,0);
 assert.equal(expected.size,totals);
 for(const t of teams){
  const r=await api(t.owner,'portfolio'),q=r.projects.find(x=>x.pid===t.pid);
  assert.equal(q.state.rev,t.rev);assert.equal(q.state.work.length,t.tasks);
  assert(q.state.work.every(w=>w.closed&&w.reviewer!==w.submitter&&w.owner===w.submitter));
  assert.equal(q.state.audit.length,t.rev);assert.equal(q.revision,t.acl);
  assert.equal((await api(t.reviewer,'read',{pid:t.pid})).events.length,t.version)
 }
 const now=performance.now(),backup=await B.snapshot(p('working'),p('backup'));
 await B.verify(p('backup'));
 const restored=await B.snapshot(p('backup'),p('recovered'),true);
 assert.deepEqual(restored.counts,backup.counts);assert.equal(restored.sha256,backup.sha256);
 const db=new DatabaseSync(p('recovered/relay.sqlite'),{readOnly:true});
 try{
  const found=db.prepare('SELECT actor,request,links FROM management_receipts').all();
  assert.equal(found.length,totals);
  for(const r of found){const [x]=JSON.parse(r.links);assert.deepEqual([r.actor,x.pid,x.seq],expected.get(r.request));expected.delete(r.request)}
  assert.equal(expected.size,0);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,100);
  assert.equal(db.prepare('SELECT count(*) n FROM project_members').get().n,shift?108:100);
  assert.equal(db.prepare('SELECT count(*) n FROM management_events').get().n,totals);
  assert.equal(db.prepare('SELECT count(*) n FROM journal').get().n,50)
 }finally{db.close()}
 agg.checks.restore={elapsedMs:Math.round(performance.now()-now),hash:restored.sha256,counts:backup.counts,receiptsMatched:totals,missing:0,closed:teams.reduce((n,t)=>n+t.tasks,0)};
}
async function compareConnections(){
 // The same user, data and read-only API. Pair three fresh pools with their immediate repeat.
 const pairs=[];
 for(let i=0;i<3;i++){
  for(const a of agents.values())a.destroy();agents.clear();
  const pair={};
  for(const kind of ['cold','warm']){
   phase='network-'+kind;
   const first=timings.length;
   await Promise.all(Object.keys(people).map(user=>api(user,'permissions')));
   const rows=timings.slice(first),hand=rows.map(x=>x.handshakeMs).filter(Number.isFinite).sort((a,b)=>a-b);
   assert.equal(rows.length,100);assert(rows.every(x=>x.status===200));
   pair[kind]={...summary(rows),reused:rows.filter(x=>x.reused).length,handshakes:hand.length,handshakeP95:quant(hand,.95)}
  }
  assert.equal(pair.cold.handshakes,100);
  pairs.push(pair)
 }
 agg.checks.transportPairs=pairs;
 console.log('PASS cold/warm connection pairs',JSON.stringify(pairs.map(x=>[x.cold.p95,x.warm.p95,x.warm.reused])));
 phase='setup'
}
async function main(){
 console.log('Isolated enterprise workload',seconds,'seconds');dump();
 const workers=await start();
 await Promise.all(teams.map(provision));assert.equal(allSubjects.size>=30,true);
 agg.checks.collisions={engineeringPairs:10,engineeringWritten:10,engineeringConflicts:10,pairs:10,written:10,conflict:10,replays:20,changedPayloadRejected:10};
 await Promise.all(teams.flatMap(t=>Array.from({length:10},(_,k)=>api(uid(t.i*10+k),'read',{pid:teams[(t.i+1)%10].pid},403))));
 assert.equal(allSubjects.size,100);agg.checks.outOfScope=100;
 if(shift){
  phase='inflight';await shiftQA.setup();assert.equal(broken,2);agg.injectedDisconnects=broken;broken=0;phase='setup'
 }
 if(compareTransport)await compareConnections();
 const j=await job(workers);
 const startTime=performance.now();let cycle=0,switched=shift,rotated=false,recovered=false;
 console.log('PASS 100 subjects / 10 projects, 10 same-revision races, first sample durable');
 while(cycle<3||cycle%3||performance.now()-startTime<seconds*1000){
  const now=performance.now(),elapsed=(now-startTime)/1000;
  if(!switched&&cycle>=1&&elapsed>=seconds*.18){
   phase='replacement';await replaceReplica();switched=true
  }
  if(!rotated&&cycle>=2&&elapsed>=seconds*.36){
   phase='revocation';await Promise.all(teams.map(rotate));rotated=true;agg.checks.revocation={subjects:10,deniedReads:40,hiddenLists:20,oldReceiptsBlocked:10,restoredViews:10,viewerWritesBlocked:10};
   console.log('PASS project scope removed, verified and restored')
  }
  if(seconds>=400&&!recovered&&performance.now()-j.start>=362000){
   phase='recovery';await recover(j);recovered=true
  }
  phase='mixed';
  const offset=timings.length,began=performance.now();
  const spot=cycle===6?B.snapshot(p('working'),p('online')):null;
  await Promise.all(teams.map(t=>workload(t,cycle)));
  if(spot){
   const snap=await spot;await B.verify(p('online'));assert.equal(snap.counts.projects,10);
   assert.equal(snap.counts.managementEvents,snap.counts.managementReceipts);
   agg.checks.online={events:snap.counts.managementEvents,receipts:snap.counts.managementReceipts,samples:snap.counts.samples}
  }
  const rows=timings.slice(offset);
  if(shift&&cycle%3===2){
   phase='sample';const d=await api(shiftQA.boss,'oversight');shiftQA.checkScope(d);
   assert(!d.work.length);
   assert.equal(d.rows.reduce((n,t)=>n+t.closed,0),teams.slice(0,9).reduce((n,t)=>n+t.tasks,0));
   phase='mixed'
  }
  assert.equal(rows.length,cycle%6?100:110);
  agg.timeline.push({reused:rows.filter(x=>x.reused).length,handshakes:rows.filter(x=>Number.isFinite(x.handshakeMs)).length,wave:cycle+1,sec:Math.round((began-startTime)/1000),durationMs:Math.round(performance.now()-began),clientMiB:Math.round(process.memoryUsage().rss/1048576),dbKiB:Math.round(fs.statSync(p('working/relay.sqlite')).size/1024),walKiB:Math.round((fs.statSync(p('working/relay.sqlite-wal'),{throwIfNoEntry:false})?.size||0)/1024),freeMiB:Math.round(os.freemem()/1048576),writes:10,...summary(rows)});
  cycle++;
  if(cycle%10===0||cycle===1){console.log('wave',cycle,'elapsed',Math.round(elapsed),'s',timings.length,'requests');dump()}
  if(seconds&&performance.now()-startTime<seconds*1000)await wait(Math.max(0,Math.min(intervalMs-(performance.now()-now),seconds*1000-(performance.now()-startTime))))
 }
 agg.measuredSeconds=Math.round((performance.now()-startTime)/1000);
 if(!switched)await replaceReplica();if(!rotated){await Promise.all(teams.map(rotate));agg.checks.revocation={subjects:10}}
 if(seconds>=400){assert(recovered);assert(agg.checks.online)}
 if(!recovered){
  phase='smoke';await api(teams[0].owner,'runCancel',{id:j.id,pid:j.pid,reason:'短测结束，不模拟实际超时'});agg.checks.recovery={naturalLease:false,samples:1}
 }
 phase='verify';if(shift)await shiftQA.history();await verify();
 agg.finished=new Date().toISOString();agg.peakClientRequests=peak;agg.transportErrors=broken;
 const mixed=timings.filter(x=>x.phase==='mixed');agg.mixed=summary(mixed);agg.mixed.reused=mixed.filter(x=>x.reused).length;agg.mixed.handshakes=mixed.filter(x=>Number.isFinite(x.handshakeMs)).length;agg.total=summary(timings);
 agg.endFreeMiB=Math.round(os.freemem()/1048576);
 agg.operations=[...new Set(mixed.map(x=>x.op))].map(op=>({op,...summary(mixed.filter(x=>x.op===op))}));
 agg.teamSummary=teams.map(t=>({project:t.pid,engineering:t.version,management:t.rev,closed:t.tasks,acl:t.acl,replays:t.retries||0}));
 assert.equal(agg.mixed.requests,agg.mixed.ok);assert.equal(broken,0);
 if(shift){
  const batches=agg.timeline,delays=batches.slice(1).map((r,i)=>r.sec-batches[i].sec);
  const slice=Math.min(30,Math.max(1,Math.floor(cycle/3)));
  const block=a=>({waves:a.length,medianWaveP95:quant(a.map(x=>x.p95).sort((a,b)=>a-b),.5),maxWaveP95:Math.max(...a.map(x=>x.p95)),dbKiB:a.at(-1).dbKiB,clientMiB:a.at(-1).clientMiB});
  agg.checks.duration={first:block(batches.slice(0,slice)),last:block(batches.slice(-slice)),maxGapSec:Math.max(...delays),minHostFreeMiB:Math.min(...batches.map(x=>x.freeMiB))};
  if(seconds>=28800)assert(agg.measuredSeconds>=seconds&&cycle>=Math.floor(seconds*1000/intervalMs*.95)&&agg.checks.duration.maxGapSec<=120,'Long-run continuity check failed')
 }
 agg.status='passed';dump();
 console.log('PASS mixed enterprise workload',JSON.stringify({elapsed:agg.measuredSeconds,waves:cycle,requests:agg.total.requests,ok:agg.mixed.ok,p95:agg.mixed.p95,receipts:agg.checks.restore.receiptsMatched}));
 require('./scale-report.cjs')(agg,dest('acceptance.html'))
}
main().catch(e=>{agg.failedPhase=phase;agg.transportErrors=broken;agg.status='failed';agg.error=String(e.message).slice(0,220);dump();console.error(e.stack?.slice(0,950));process.exitCode=1}).finally(async()=>{
 for(const a of agents.values())a.destroy();https.globalAgent.destroy();
 if(primary&&primary.exitCode===null&&primary.connected)await new Promise(ok=>{primary.once('exit',ok);primary.send('shutdown')});
 const target=fs.realpathSync(root);
 if(path.dirname(target)===fs.realpathSync(os.tmpdir())&&path.basename(target).startsWith('relay-scale-'))fs.rmSync(target,{recursive:true,force:true,maxRetries:5,retryDelay:300})
});
