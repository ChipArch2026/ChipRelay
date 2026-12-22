'use strict';
const P=require('./portfolio'),C=require('./core'),{randomUUID}=require('node:crypto');
module.exports=function createPortfolio(db,acl,journal,idle=()=>{},flags=()=>undefined,requireProducts=false){
 db.exec('CREATE TABLE IF NOT EXISTS management(pid TEXT PRIMARY KEY,rev INTEGER NOT NULL,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS management_events(pid TEXT,seq INTEGER,actor TEXT,at TEXT,action TEXT,PRIMARY KEY(pid,seq));');
 const circuit=require('./circuit.cjs');
 db.exec('CREATE TABLE IF NOT EXISTS circuit_files(pid TEXT, digest TEXT, content BLOB NOT NULL, PRIMARY KEY(pid,digest))');
 const viewStmt=db.prepare('SELECT data FROM management WHERE pid=?');
 const versionStmt=db.prepare('SELECT max(n) ver FROM journal WHERE pid=?');
 const summaries=new Map();
 function load(project,actor){
  const {pid,role,revision}=project;
  const version=versionStmt.get(pid).ver,record=viewStmt.get(pid);
  let d=summaries.get(pid);
  if(!d||d.version!==version){
   const users=db.prepare('SELECT name FROM users').all().map(u=>u.name);
   const p=C.replay(journal(pid),users);
   const s=C.statuses(p);
   const matrices=new Map(p.mods.map(m=>[m.id,circuit.matrix(p,m)]));
   d={...(p.sos?{sos:{seq:p.sos.seq,digest:p.sos.digest,project:p.sos.project,server:p.sos.server}}:{}),hub:require('./hub').summary(C,p),name:p.name,goal:p.goal,version,mods:p.mods.map(m=>({id:m.id,name:m.plan.name,owner:m.plan.owner,electrical:matrices.get(m.id).meta,metricDefs:m.plan.metrics.map(({key,op,unit,limit})=>({key,op,unit,limit})),caseNames:m.plan.cases,budgetSource:matrices.get(m.id).rows,roundStats:m.study?.roundStats,deps:m.plan.deps,v:m.v,measurement:C.last(m)?.measured??C.last(m)?.seq??0,code:s[m.id].code,label:s[m.id].label,metrics:m.plan.metrics.map(k=>k.key+' '+k.op+' '+k.limit+' '+k.unit),basis:m.plan.basis}))};
   summaries.set(pid,d)
  }
  const state=record?JSON.parse(record.data):P.blank(),selected=new Map();
  for(const b of state.chipBudgets||[])for(const part of b.versions.at(-1).plan.parts){
   if(!selected.has(part.mid))selected.set(part.mid,new Set());
   selected.get(part.mid).add(part.key)
  }
  const mapped=new Map(),I=require('./interface');
  for(const b of I.list(state)){
   const q=I.latest(b).plan;
   for(const [k,[,side]] of Object.entries(I.measure))if(q.keys[k]){
    if(!mapped.has(q[side]))mapped.set(q[side],new Set());
    mapped.get(q[side]).add(q.keys[k])
   }
  }
  const mods=d.mods.map(({budgetSource,...m})=>{
   const productKeys=new Set((state.products||[]).flatMap(x=>[x.versions.at(-1).plan,P.product.effective(x),x.versions.find(v=>v.approved)?.plan].filter(Boolean)).filter(x=>x.mid===m.id).map(x=>x.key));
   if(productKeys.size)m.productRows=budgetSource.filter(r=>productKeys.has(r.key));
   const chosen=mapped.get(m.id);
   if(chosen)m.interfaceRows=budgetSource.filter(r=>chosen.has(r.key)).map(({case:c,key,value,error,status,source})=>({case:c,key,value,error,status,source}));
   const keys=selected.get(m.id);
   return keys?{...m,budgetRows:budgetSource.filter(r=>keys.has(r.key)).map(({case:c,key,value,error,status,source})=>({case:c,key,value,error,status,source}))}:m
  });
  const batches=db.prepare('SELECT seq,mid,batch,actor FROM intake_runs WHERE pid=? ORDER BY seq DESC').all(pid);
  return {pid,role,revision,requireProducts,...d,mods,batches,sosFlags:flags(pid),hub:{...d.hub,refs:d.hub.refs.filter(r=>acl.role(r.pid,actor))},members:acl.roster(pid),state}
 }
 const execute=require('./management-receipts.cjs').create(db,acl);
 const all=actor=>{
  const items=acl.visible(actor).map(p=>load(p,actor));
  const hubs=require('./hub').scope(items.map(p=>p.hub));
  return items.map((p,i)=>({...p,hub:hubs[i]}))
 };
 const stamp=p=>[p.pid,p.version,p.revision,p.state.rev];
 function batch(actor,body){
  const a=body.action;
  P.check(a&&typeof a.kind==='string','请选择管理操作');
  const visible=acl.visible(actor);
  let targets;
  if(a.kind==='issue'){
   targets=visible.filter(p=>P.editable(p.role)).map(p=>load(p,actor)).filter(p=>p.state.ips.some(i=>P.match(i,a)));
   P.check(targets.length,'没有可写的匹配项目',409);
   a.id='ECO-'+randomUUID().slice(0,8).toUpperCase()
  }else{
   const project=visible.find(p=>p.pid===body.pid);
   P.check(project,'无项目权限',403);
   targets=[load(project,actor)]
  }
  P.check(JSON.stringify(body.stamps)===JSON.stringify(targets.map(stamp)),'项目范围、基线或权限已变化，请刷新后重新确认',409);
  const time=new Date().toISOString();
  for(const p of targets){
   idle(p.pid);
   let artifact;
   if(a.kind==='evidence'){
    P.check(acl.canEdit(p.role),'无设计权限',403);
    P.check(typeof a.content==='string'&&a.content.length<=11200000,'报告不能超过 8 MB');
    const buf=Buffer.from(a.content,'base64');
    P.check(buf.length&&buf.length<=8388608&&buf.toString('base64')===a.content,'证据为空或体积超限');
    P.check(typeof a.filename==='string'&&/^[^\\/\x00-\x1f]{1,140}\.(pdf|txt|csv|json|log|rpt)$/i.test(a.filename),'请选择 PDF、文本或结构化报告');
    const digest=circuit.digest(buf);
    db.prepare('INSERT OR IGNORE INTO circuit_files VALUES(?,?,?)').run(p.pid,digest,buf);
    artifact={digest,bytes:buf.length,name:a.filename};
    delete a.content;
    a.attachment=artifact
   }
   if(a.kind==='evidenceDecision'){
    const item=p.state.signoffs?.[a.category];
    const file=item&&db.prepare('SELECT content FROM circuit_files WHERE pid=? AND digest=?').get(p.pid,item.digest);
    P.check(file&&circuit.digest(file.content)===item.digest,'归档报告缺失或摘要不一致',409)
   }
   let techAdvice=null;
   if(a.kind==='techPublish'&&a.receipt){
    P.check(typeof a.receipt==='string'&&p.role==='owner','无权采纳评审建议',403);
    const saved=db.prepare('SELECT * FROM tech_drafts WHERE receipt=? AND pid=? AND actor=?').get(a.receipt,p.pid,actor);
    P.check(saved&&saved.expires>Date.now()&&saved.stamp===JSON.stringify(stamp(p)),'模型回执无效、已使用或已过期，请重新预览',409);
    techAdvice=JSON.parse(saved.payload);
    const M=require('./tech-model.cjs'),T=require('./tech-review');
    P.check(techAdvice.input===M.digest(M.request(T.scan(p.state,p))),'评审依据或版本已变更，须重新预览',409);
    db.prepare('DELETE FROM tech_drafts WHERE receipt=?').run(a.receipt)
   }
   let intakePlan,intakeTicket;
   if(a.kind==='capturePlan'){
    const lib=require('./intake-lib.cjs'),m=p.mods.find(x=>x.id===a.mid);
    P.check(m&&p.state.contracts?.[m.id]?.approved,'请先独立批准验收计划',409);
    const plan=detail(actor,{pid:p.pid,mid:m.id,version:p.version}).plan;
    intakePlan=lib.validate(a.spec,lib.template(p.state,p,m,plan))
   }
   if(a.kind==='captureDecision'&&a.approve)intakeTicket=circuit.digest(randomUUID());
   const next=P.apply(p.state,a,{...p,actor,time,artifact,techAdvice,intakePlan,intakeTicket});
   if(['capturePlan','captureDecision'].includes(a.kind)){
    delete a.intakeWitness;
    a.intakeWitness=circuit.digest(JSON.stringify([p.pid,next.rev,actor,time,a,next.collectors]))
   }
   if(require('./tech-review').kinds.includes(a.kind)){
    delete a.receipt;delete a.techWitness;
    next.techDigest=circuit.digest(JSON.stringify([p.state.techDigest||'',p.pid,next.rev,actor,time,a]));
    a.techWitness=circuit.digest(JSON.stringify([next.techDigest,next.techReviews,next.techJobs]))
   }
   if(['interfacePlan','interfaceAck','interfaceDecision','interfaceVerify'].includes(a.kind)){
    if(a.kind==='interfaceVerify'){
     const f=db.prepare('SELECT content FROM circuit_files WHERE pid=? AND digest=?').get(p.pid,a.digest);
     P.check(f&&circuit.digest(f.content)===a.digest,'报告文件缺失或摘要不符',409)
    }
    delete a.interfaceWitness;
    const prev=p.state.interfaceDigest||'';
    next.interfaceDigest=circuit.digest(JSON.stringify([prev,p.pid,next.rev,actor,time,a]));
    a.interfaceWitness=circuit.digest(JSON.stringify([next.interfaceDigest,next.interfaces,next.interfaceAfter||{},next.interfaceEpoch||{}]))
   }
   if(['productPlan','productDecision'].includes(a.kind)){
    delete a.productWitness;
    a.productWitness=circuit.digest(JSON.stringify([p.pid,next.rev,actor,time,a,next.products]))
   }
   if(['budgetPlan','budgetDecision'].includes(a.kind)){
    delete a.budgetWitness;
    a.budgetWitness=circuit.digest(JSON.stringify([p.pid,next.rev,actor,time,a,next.chipBudgets,next.budgetAfter||{},next.budgetEpoch||{}]))
   }
   if((a.kind==='task'||a.kind==='deliver'||a.kind==='accept')&&next.work.some(w=>w.productRefs)){
    delete a.scheduleWitness;
    a.scheduleWitness=circuit.digest(JSON.stringify([p.pid,next.rev,actor,time,a,next.work.filter(w=>w.productRefs)]))
   }
   db.prepare('INSERT INTO management VALUES (?,?,?) ON CONFLICT(pid) DO UPDATE SET rev=excluded.rev,data=excluded.data').run(p.pid,next.rev,JSON.stringify(next));
   db.prepare('INSERT INTO management_events VALUES (?,?,?,?,?)').run(p.pid,next.rev,actor,time,JSON.stringify(a))
  }
  return {id:a.id,count:targets.length}
 }
 const oversight=require('./oversight');
 function compact(op,actor,body){
  const scope=acl.visible(actor);
  if(op==='oversight'){
   // Derive all role-specific actions and capacity conflicts from this caller's snapshot.
   const summary=oversight.build(scope.map(x=>load(x,actor)),actor);
   return {...summary,permissions:JSON.stringify(scope),admin:!!db.prepare('SELECT admin FROM users WHERE name=?').get(actor)?.admin}
  }
  const item=scope.find(x=>x.pid===body.pid);
  P.check(item&&item.revision===body.revision,'授权范围已变化，请刷新调度页',403);
  const record=viewStmt.get(item.pid);
  const state=record?JSON.parse(record.data):P.blank();
  P.check(body.seq===state.rev,'管理记录已变化，请刷新调度页',409);
  return oversight.history({pid:item.pid,revision:item.revision,state},body.before,body.size)
 }
 function atomic(op,actor,body){
  db.exec(op==='manage'?'BEGIN IMMEDIATE':'BEGIN');
  try{
   const result=op==='manage'?execute(actor,body,()=>batch(actor,body)):op==='portfolio'?all(actor):compact(op,actor,body);
   db.exec('COMMIT');return result
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function detail(actor,body){
  const id=body.pid;
  P.check(typeof id==='string'&&acl.role(id,actor),'无项目权限',403);
  if(body.op==='circuitFile'){
   const file=db.prepare('SELECT content FROM circuit_files WHERE pid=? AND digest=?').get(id,body.digest);
   P.check(file&&circuit.digest(file.content)===body.digest,'未找到有效报告',409);
   return {content:Buffer.from(file.content).toString('base64')}
  }
  const users=db.prepare('SELECT name FROM users').all().map(u=>u.name);
  const p=C.replay(journal(id),users);
  P.check(body.version===p.version,'工程已更新，请刷新',409);
  return circuit.matrix(p,C.get(p,body.mid))
 }
 return {atomic,stamp,detail,load,reuse:require('./reuse-service.cjs')(db,acl,load,detail)}
};
