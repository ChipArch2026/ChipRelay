'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const S=require('../study'),C=require('../core'),start=require('../server.cjs'),B=require('../snapshot.cjs');
const rc=require('./study-rc-run.json'),amp=require('./study-amp-run.json'),div=require('./study-divider-run.json');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'chiprelay-run-')),source=path.join(root,'working'),dest=path.join(root,'backup'),copy=path.join(root,'restore');
const decks=new Map(),compiled=S.compile(rc.plan);
for(const r of rc.rounds)for(const s of r.samples)decks.set(S.decks(compiled,r.option,s.index)[0].text,s.logs[0]);
let runs=0;
async function simulate(text){runs++;assert(decks.has(text));return decks.get(text)}
const signal=new AbortController().signal;
let srv,wrong=false,seen='';
const mock=http.createServer(async(req,res)=>{
 const data=[];for await(const part of req)data.push(part);
 const body=JSON.parse(Buffer.concat(data));seen=body.messages[0].content;
 const choice=wrong?-1:body.response_format.json_schema.schema.properties.choice.enum[0];
 res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({choice})}}]}))
});
const boot=dir=>new Promise(resolve=>{const server=start({dir,port:0,model:'test-local',endpoint:'http://127.0.0.1:'+mock.address().port+'/v1/chat/completions',onReady:info=>resolve({server,...info})})});
const close=server=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});
const pid='demoQ',version=1,password=crypto.randomUUID();
async function request(op,sid,values={},status=200){
 const r=await fetch(srv.url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,pid,version,...values})});
 const result=await r.json();assert.equal(r.status,status,op+' '+JSON.stringify(result).slice(0,180));return result
}
async function check(){
 for(const [r,n,best] of [[rc,10,3],[div,12,1],[amp,81,0]]){
  const report=await S.review(r,r.binding);assert.equal(report.best.option,best);
  assert.equal(report.done.reduce((a,b)=>a+b.rows.length,0),n);
  assert.equal(S.matrix(r,r.binding).selected.option,best)
 }
 const raw=fs.readFileSync(path.join(__dirname,'../examples/paired/checks.csv'),'utf8'),rounds=C.rounds(raw);
 const draft=C.chipDraft(raw,rounds[0]),loaded={plan:{...draft,deps:[]},v:1,id:'M1'};
 assert.equal(draft.cases.length,30);assert.deepEqual(rounds.map(r=>C.grade({id:'paired',mods:[loaded]},loaded,raw,r).pass),[202,206,179]);
 const base=await S.create(rc.plan,pid+'@1'),ctrl=new AbortController();
 await assert.rejects(S.run(base,{simulate,signal:ctrl.signal,save:async r=>{if(r.rounds[0]?.samples.length===2)ctrl.abort()}}),/abort/i);
 assert.equal(runs,2);assert(!(await S.review(base,base.binding)).best);
 for(const change of [x=>x.plan.revision='new',x=>x.rounds[0].samples[0].logs[0]+=' ',x=>x.rounds[0].samples[1]=x.rounds[0].samples[0],x=>x.rounds.push(x.rounds[0])]){
  const bad=structuredClone(base);change(bad);await assert.rejects(S.review(bad,base.binding))
 }
 await assert.rejects(S.review(base,pid+'@2'));
 await assert.rejects(S.run(structuredClone(base),{simulate,signal,choose:async()=>({choice:999,model:'fixture'})}));
 const spec={...rc.plan,rounds:1,metrics:[{...rc.plan.metrics[0],limit:0.1,target:0.99}]};
 const fail=await S.create(spec,pid+'@1');
 const bad=await S.run(fail,{simulate,signal});assert.equal(bad.done[0].passed,2);assert(!bad.best&&bad.finished);
 const make={kind:'create',pid,name:'团队实验',goal:'角色隔离、恢复与复核'};
 const p=C.apply(C.blank(),make,{user:'A',time:'t'});
 const archive=record=>({kind:'study',record,reason:'复核最差负载',confirm:true});
 const diag=C.apply(structuredClone(p),archive(fail),{user:'A',time:'t'});
 assert.equal(diag.mods[0].runs[0].pass,0);assert.throws(()=>C.apply(diag,{kind:'submit',id:'M1',comment:'失败样本'},{user:'A',time:'t'}));
 const modulePlan={name:'matrix',owner:'A',basis:'135 x 7',deps:[],cases:Array.from({length:135},(_,i)=>'C'+i),metrics:amp.plan.metrics};
 const matrix=C.apply(structuredClone(p),{kind:'plan',plan:modulePlan},{user:'A',time:'t'}),m=matrix.mods[0];
 const csv=C.template(matrix,m,m.plan.metrics.flatMap(k=>m.plan.cases.map(()=>k.limit)));
 assert.equal(C.grade(matrix,m,csv).pass,945);
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));srv=await boot(source);
 const register=async(name,code)=>(await request('register','',{name,code,password})).sid;
 const login=async name=>(await request('login','',{name,password})).sid;
 const a=await register('A',srv.setup),b=await register('B',(await request('invite',a)).code),c=await register('C',(await request('invite',a)).code);
 await request('apply',a,{version:0,a:make});
 await request('grant',a,{revision:1,changes:[{name:'B',role:'editor'},{name:'C',role:'reviewer'}]});
 const first={record:base,revision:0};
 await request('studySave',c,first,403);await request('studyDraft',c,{},403);
 await request('studySave',a,first);await request('studySave',a,first,409);
 await request('apply',a,{a:archive(base)},409);
 assert.equal((await request('studyDraft',b)).revision,0);
 const share={revision:1,digest:base.digest,recipient:'B'};
 await request('studyShare',a,{...share,recipient:'C'},403);
 assert((await request('studyShare',a,share)).created);assert(!(await request('studyShare',a,share)).created);
 const {items}=await request('studyInbox',b);assert.equal(items.length,1);
 const id=items[0].id;await request('studyPickup',a,{id},403);
 await close(srv.server);srv=await boot(source);
 const editor=await login('B'),owner=await login('A'),reviewer=await login('C');
 assert.deepEqual((await request('studyDraft',owner)).record,base);
 const {record}=await request('studyPickup',editor,{id});assert.deepEqual(record,base);
 const ask={record,confirm:true};
 await request('studyChoose',reviewer,ask,403);await request('studyChoose',editor,{record},400);
 wrong=true;await request('studyChoose',editor,ask,502);wrong=false;
 runs=0;
 const result=await S.run(record,{simulate,signal,choose:()=>request('studyChoose',editor,ask)});
 assert.equal(runs,8);assert.equal(result.best.option,3);assert(!seen.includes('PULSE')&&!seen.includes('No. of Data Rows'));
 const tampered=structuredClone(record);tampered.rounds[1].basis='0'.repeat(64);
 await request('apply',editor,{a:archive(tampered)},400);
 await request('studySave',editor,{record,revision:0});
 await request('apply',editor,{a:archive(record)});
 const projectStats=(await request('portfolio',reviewer)).projects;
 const stats=require('../portfolio').insights(projectStats);
 assert.equal(stats.ai.rounds,record.rounds.length);
 assert.equal(stats.via.model.rounds,record.rounds.filter(r=>r.via==='model').length);
 assert.equal(stats.ai.samples,record.rounds.reduce((n,r)=>n+r.samples.length,0));
 assert.equal(stats.ai.chosen,1);
 await request('studySave',owner,{record,revision:1},409);
 await request('studyPickup',editor,{id},409);
 await request('apply',editor,{version:2,a:{kind:'submit',id:'M1',comment:'已核对'}}); 
 const approve={version:3,a:{kind:'approve',id:'M1',comment:'独立复核'}};
 await request('apply',editor,approve,403);await request('apply',reviewer,approve);
 const journal=await request('read',reviewer);
 assert.equal(journal.events.length,4);
 const snap=await B.snapshot(source,dest);
 assert.deepEqual(snap.counts,{projects:1,events:4,studies:1,drafts:1,handoffs:1});
 await B.verify(dest);await assert.rejects(B.snapshot(dest,source,true),/EEXIST/);
 await B.snapshot(dest,copy,true);
 await close(srv.server);srv=await boot(copy);
 assert.deepEqual(await request('read',await login('C')),journal);
 fs.appendFileSync(path.join(dest,'relay.sqlite'),'x');await assert.rejects(B.verify(dest),/摘要/);
 console.log('PASS 103 cases, 945 cells, target guard, restart, permission, handoff, 2+8 resume, model stub, approval, WAL snapshot + verified restore')
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 if(srv?.server.listening)await close(srv.server);if(mock.listening)await close(mock);
 for(const d of [source,dest,copy]){
  if(!fs.existsSync(d))continue;
  for(const file of ['relay.sqlite','relay.sqlite-wal','relay.sqlite-shm','snapshot.json','restored.json','snapshot.partial','snapshot.partial-wal','snapshot.partial-shm']){
   const f=path.join(d,file);if(fs.existsSync(f))fs.unlinkSync(f)
  }
  fs.rmdirSync(d)
 }
 fs.rmdirSync(root)
})
