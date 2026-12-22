'use strict';
// One durable job per frozen experiment. Workers receive only the next case.
const S=require('./study'),{randomUUID,hash}=require('node:crypto');
const pin=require('./runtime-node.cjs').expected;
const digest=x=>hash('sha256',JSON.stringify(x));
const count=r=>r.rounds.reduce((n,x)=>n+x.samples.length,0);
function createQueue(db,acl,allowed,config={}){
 const {now=Date.now,leaseMs=360000,limit=4,perUser=2}=config;
 db.exec("CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,pid TEXT,actor TEXT,version INTEGER,request TEXT,state TEXT,progress INTEGER,total INTEGER,attempt INTEGER,owner TEXT,expiry INTEGER,record TEXT,updated INTEGER,error TEXT,UNIQUE(pid,actor,request));"+
 "CREATE INDEX IF NOT EXISTS runs_state ON runs(state,updated);CREATE TABLE IF NOT EXISTS run_events(n INTEGER PRIMARY KEY,id TEXT,at INTEGER,actor TEXT,event TEXT,progress INTEGER,reason TEXT);"+
 "CREATE INDEX IF NOT EXISTS run_history ON run_events(id,n);CREATE TABLE IF NOT EXISTS run_ack(ticket TEXT PRIMARY KEY,id TEXT,attempt INTEGER,node TEXT,body TEXT,complete INTEGER)");
 db.exec("CREATE TABLE IF NOT EXISTS run_models(id TEXT PRIMARY KEY,model TEXT NOT NULL);CREATE TABLE IF NOT EXISTS run_picks(id TEXT,round INTEGER,basis TEXT,choice INTEGER,model TEXT,PRIMARY KEY(id,round))");
 const modelFor=id=>db.prepare('SELECT model FROM run_models WHERE id=?').get(id)?.model||'';
 const one=id=>db.prepare('SELECT * FROM runs WHERE id=?').get(id);
 const ver=pid=>db.prepare('SELECT max(n) AS n FROM journal WHERE pid=?').get(pid).n;
 const log=(r,actor,event,reason='')=>db.prepare('INSERT INTO run_events(id,at,actor,event,progress,reason) VALUES(?,?,?,?,?,?)').run(r.id,now(),actor,event,r.progress,reason);
 const active=r=>(!config.enabled||config.enabled.has(r.actor))&&ver(r.pid)===r.version&&acl.canEdit(acl.role(r.pid,r.actor));
 function tx(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const value=fn();db.exec('COMMIT');return value}catch(err){db.exec('ROLLBACK');throw err}
 }
 function change(r,actor,state,reason=''){
  db.prepare("UPDATE runs SET state=?,owner='',expiry=0,updated=?,error=? WHERE id=?").run(state,now(),reason,r.id);
  log(r,actor,state,reason)
 }
 function reconcile(){
  const live=db.prepare("SELECT id,pid,actor,version,progress,state,expiry,owner FROM runs WHERE state IN ('ready','leased')").all();
  for(const r of live){
   if(!active(r))change(r,'service','stale','项目版本或执行人权限已改变');
   else if(r.state==='leased'&&r.expiry<=now())change(r,'service','interrupted','节点失联，请核查后恢复')
  }
 }
 async function user(body,actor,check){
  const {op,pid,id,version}=body;
  allowed(acl.role(pid,actor));
  if(op==='runSubmit'){
   allowed(acl.canEdit(acl.role(pid,actor)));
   const c=S.compile(body.plan);
   const useModel=body.mode==='ai';
   allowed(!useModel||(config.endpoint&&config.model&&body.confirm===true),'后台 AI 选点需要已配置的本机模型和明确确认',400);
   allowed(c.total*c.plan.rounds<=2048&&JSON.stringify(body.plan).length<=300000,'后台实验每批最多 2048 次分析，单计划不超过 300 KB',400);
   allowed(typeof body.request==='string'&&/^[a-f0-9-]{36}$/.test(body.request),'缺少请求编号',400);
   const r=await S.create(body.plan,pid+'@'+version);check();
   return tx(()=>{
    allowed(acl.canEdit(acl.role(pid,actor))&&version===ver(pid),'项目版本或权限已改变',409);
    const prev=db.prepare('SELECT id,record FROM runs WHERE pid=? AND actor=? AND request=?').get(pid,actor,body.request);
    if(prev){allowed(modelFor(prev.id)===(useModel?config.model:'')&&JSON.parse(prev.record).digest===r.digest,'同一请求的计划已变更',409);return {id:prev.id}}
    reconcile();
    allowed(db.prepare("SELECT count(*) n FROM runs WHERE actor=? AND state IN ('ready','leased')").get(actor).n<perUser,'个人活动实验已达限额',429);
    allowed(db.prepare("SELECT count(*) n FROM runs WHERE state IN ('ready','leased')").get().n<limit,'系统实验队列已满',429);
    const id=randomUUID();
    db.prepare("INSERT INTO runs VALUES (?,?,?,?,?,'ready',0,?,0,'',0,?,?,'')").run(id,pid,actor,version,body.request,c.cases.length*c.plan.rounds,JSON.stringify(r),now());
    if(useModel)db.prepare('INSERT INTO run_models VALUES(?,?)').run(id,config.model);
    log({id,progress:0},actor,'ready');return {id}
   })
  }
  return tx(()=>{
   reconcile();
   const role=acl.role(pid,actor);allowed(role);
   if(op==='runList')return {items:db.prepare("SELECT id,actor,version,state,progress,total,attempt,updated,error,(SELECT model FROM run_models m WHERE m.id=runs.id) model,json_extract(record,'$.plan.name') name FROM runs WHERE pid=? ORDER BY rowid DESC LIMIT 100").all(pid)};
   const r=one(id);allowed(r&&r.pid===pid);
   if(op==='runInspect')return {record:JSON.parse(r.record),state:r.state,events:db.prepare('SELECT at,actor,event,progress,reason FROM run_events WHERE id=? ORDER BY n').all(id)};
   allowed(role==='owner'||r.actor===actor&&acl.canEdit(role));
   allowed(typeof body.reason==='string'&&body.reason.trim()&&body.reason.length<=300,'请输入操作原因',400);
   if(op==='runCancel'){
    allowed(['ready','leased','interrupted','failed'].includes(r.state),'实验已结束',409);change(r,actor,'cancelled',body.reason)
   }else{
    allowed(op==='runResume'&&['interrupted','failed'].includes(r.state)&&active(r),'此任务无法恢复',409);
    allowed(db.prepare("SELECT count(*) n FROM runs WHERE state IN ('ready','leased')").get().n<limit&&db.prepare("SELECT count(*) n FROM runs WHERE actor=? AND state IN ('ready','leased')").get(r.actor).n<perUser,'活动实验已达限额',429);
    change(r,actor,'ready',body.reason)
   }
   return {id}
  })
 }
 function validate(r,node,a){
  allowed(r&&node.projects.includes(r.pid)&&r.owner===node.name&&r.state==='leased'&&r.attempt===a.attempt&&r.expiry>now()&&active(r),'执行权已变更',409)
 }
 async function worker(a,node){
  allowed(a.engine===pin,'执行节点运行库不匹配',409);
  if(a.op==='claim'){
   const r=tx(()=>{
    reconcile();
    const row=db.prepare("SELECT id,pid FROM runs WHERE state='ready' ORDER BY updated,rowid").all().find(x=>node.projects.includes(x.pid));
    if(!row)return null;
    db.prepare("UPDATE runs SET state='leased',attempt=attempt+1,owner=?,expiry=?,updated=?,error='' WHERE id=?").run(node.name,now()+leaseMs,now(),row.id);
    const r=one(row.id);log(r,node.name,'leased');return r
   });
   if(!r)return {};
   a={op:'next',id:r.id,attempt:r.attempt}
  }
  const r=one(a.id);
  if(a.op==='result'){
   const prior=db.prepare('SELECT * FROM run_ack WHERE ticket=?').get(a.ticket);
   if(prior){
    allowed(r&&prior.id===r.id&&node.projects.includes(r.pid)&&prior.node===node.name&&prior.attempt===a.attempt&&r.attempt===a.attempt&&['done','leased'].includes(r.state)&&prior.body===digest(a.logs),'工况回执已失效',409);
    return {complete:!!prior.complete,replayed:true}
   }
  }
  validate(r,node,a);
  const rec=JSON.parse(r.record),binding=r.pid+'@'+r.version;
  if(a.op==='fail')return tx(()=>{
   validate(one(a.id),node,a);change(r,node.name,'failed','执行节点报告分析异常');return {}
  });
  const view=await S.review(rec,binding),{c,done}=view;
  const model=modelFor(r.id);
  let pick;
  if(model&&!view.partial&&done.length){
   const existing=()=>db.prepare('SELECT choice,model,basis FROM run_picks WHERE id=? AND round=?').get(r.id,done.length);
   pick=existing();
   if(!pick){
    allowed(a.op==='next','缺少此前的模型选点',409);
    const check=()=>{const row=one(a.id);validate(row,node,a);allowed(row.progress===r.progress,'工况进度已变化',409)};
    try{
     allowed(model===config.model&&config.endpoint,'模型配置变化',409);
     const answer=await require('./study-api.cjs').choose({record:rec,pid:r.pid,version:r.version,model,endpoint:config.endpoint,allowed,check});
     pick=tx(()=>{
      check();
      if(existing())return existing();
      db.prepare('INSERT INTO run_picks VALUES(?,?,?,?,?)').run(r.id,done.length,answer.basis,answer.choice,model);
      log(r,'service','choice',model+' / '+answer.choice+' / '+answer.basis);return answer
     })
    }catch(e){
     tx(()=>{check();if(!existing())change(r,'service','failed','模型未返回有效选点，请核对模型后恢复')});
     allowed(false,'后台选点失败，已保留实测进度',502)
    }
   }
  }
  const option=view.partial?.option??pick?.choice??S.shortlist(c,done)[0],index=view.partial?.samples.length||0;
  const decks=S.decks(c,option,index).map(d=>d.text),ticket=digest([r.id,r.attempt,r.progress,rec.digest,decks]);
  allowed(!view.finished&&['next','result'].includes(a.op),'无效工作请求',400);
  if(a.op==='result'){
   allowed(ticket===a.ticket,'任务进度不一致',409);
   let round=view.partial;
   if(!round){round={option,...(pick?{via:'model',basis:pick.basis,model:pick.model}:{via:done.length?'rules':'baseline'}),samples:[]};rec.rounds.push(round)}
   S.measure(c,option,index,a.logs);
   const sample={index,logs:a.logs,hash:await S.id([rec.digest,option,index,a.logs])};
   round.samples.push(sample);
   const text=JSON.stringify(rec);
   allowed(Buffer.byteLength(text)<48000000,'单任务原始证据超过 48 MB',413);
   const complete=r.progress+1===r.total;
   if(complete)allowed((await S.review(rec,binding)).finished,'缺少完整证据',409);
   return tx(()=>{
    const latest=one(a.id);validate(latest,node,a);allowed(latest.progress===r.progress,'该工况已回传',409);
    db.prepare('UPDATE runs SET record=?,progress=progress+1,updated=?,expiry=? WHERE id=?').run(text,now(),now()+leaseMs,r.id);
    const current=one(r.id);log(current,node.name,'sample',sample.hash);
    db.prepare('INSERT INTO run_ack VALUES(?,?,?,?,?,?)').run(ticket,r.id,r.attempt,node.name,digest(a.logs),Number(complete));
    if(complete)change(current,node.name,'done');
    return {complete}
   })
  }
  return tx(()=>{
   const latest=one(a.id);validate(latest,node,a);allowed(latest.progress===r.progress,'进度已变化',409);
   db.prepare('UPDATE runs SET expiry=? WHERE id=?').run(now()+leaseMs,r.id);
   return {id:r.id,attempt:r.attempt,ticket,decks}
  })
 }
 function stats(){
  return tx(()=>{reconcile();return Object.fromEntries(db.prepare('SELECT state,count(*) count FROM runs GROUP BY state').all().map(x=>[x.state,x.count]))})
 }
 return {user,worker,stats,reconcile,tx}
}
module.exports={createQueue,count}
