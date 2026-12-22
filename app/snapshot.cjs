'use strict';
// Local administration only. SQLite's snapshot API captures committed WAL pages.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync,backup}=require('node:sqlite');
const C=require('./core'),S=require('./study.js');
const database=dir=>path.join(dir,'relay.sqlite');
const check=(x,msg)=>{if(!x)throw Error(msg)};
async function digest(file){
 const hash=crypto.createHash('sha256');
 for await(const chunk of fs.createReadStream(file))hash.update(chunk);
 return hash.digest('hex')
}
async function audit(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  check(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok','SQLite 完整性异常');
  const users=db.prepare('SELECT name FROM users').all().map(r=>r.name);
  const projects=new Map(),stats={projects:0,events:0,studies:0,drafts:0,handoffs:0};
  for(const {pid} of db.prepare('SELECT DISTINCT pid FROM journal').all()){
   const members=db.prepare('SELECT name,role FROM project_members WHERE pid=?').all(pid);
   check(members.filter(m=>m.role==='owner').length===1&&members.every(m=>users.includes(m.name)&&['owner','editor','viewer','reviewer','legacy'].includes(m.role)),'成员或负责人异常');
   const access=db.prepare('SELECT rev,actor,detail FROM access_log WHERE pid=? ORDER BY rev').all(pid);
   check(access.length&&access.every((a,i)=>a.rev===i+1&&users.includes(a.actor)&&JSON.parse(a.detail)),'权限变更记录不连续');
   let p=C.blank();
   for(const row of db.prepare('SELECT n,entry FROM journal WHERE pid=? ORDER BY n').iterate(pid)){
    const e=JSON.parse(row.entry);
    check(row.n===p.version+1&&users.includes(e.user),'项目日志不连续或操作者不存在');
    if(e.a.intake){
     const b=require('./intake-lib.cjs').audit(db,pid,row.n,e.a,e.user);
     const find=db.prepare('SELECT seq FROM intake_sources WHERE pid=? AND mid=? AND hash=?');
     check(b.records.every(r=>find.get(pid,e.a.id,r.hash)?.seq===row.n),'采集记录索引与日志不一致');
     stats.intakeRuns=(stats.intakeRuns||0)+1;stats.intakeFiles=(stats.intakeFiles||0)+b.records.length
    }
    if(e.a.kind==='sosSync'){
     const service=require('./sos/connector.cjs'),b=e.a.baseline;
     check(e.admin===true&&service.fingerprint(b)===b.digest&&JSON.stringify(service.delta(p,b).impacted)===JSON.stringify(e.a.impacted),'SOS 修订摘要或复验范围不一致')
    }
    if(e.a.kind==='study'){
     check((await S.review(e.a.record,pid+'@'+p.version)).finished,'归档缺少工况');stats.studies++;
     if(e.a.jobId){
      const job=db.prepare("SELECT actor,record FROM runs WHERE id=? AND pid=? AND version=? AND state='done'").get(e.a.jobId,pid,p.version);
      check(job&&job.actor===e.a.executedBy&&job.record===JSON.stringify(e.a.record),'归档执行来源不一致')
     }
    }
    p=C.apply(p,e.a,{...e,team:true,users});check(p.id===pid,'项目编号不符');stats.events++
   }
   projects.set(pid,p.version);stats.projects++
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sos_publications'").get()){
   if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sos_receipt_origins'").get()){
    const {valid,seal}=require('./sos/receipts.cjs');
    for(const x of db.prepare('SELECT * FROM sos_receipt_origins').iterate()){
     check(db.prepare('SELECT 1 FROM sos_publications WHERE pid=? AND hash=?').get(x.pid,x.hash)&&
      seal(x.pid,x.hash,x.raw)===x.seal&&valid(JSON.parse(x.raw)),'SOS 回执来源异常')
    }
   }
   const hasReceipts=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sos_receipt_content'").get();
   for(const x of db.prepare('SELECT * FROM sos_publications').iterate()){
    check(hasReceipts,'SOS 回执正文表缺失');
    const raw=db.prepare('SELECT receipt FROM sos_receipt_content WHERE pid=? AND hash=?').get(x.pid,x.hash)?.receipt;
    check(raw&&crypto.createHash('sha256').update(raw).digest('hex')===x.hash,'SOS 回执摘要不符');
    const r=JSON.parse(raw);
    check(r.format==='chiprelay-sos-receipt/1'&&r.pid===x.pid&&r.engineering<=projects.get(x.pid)&&users.includes(r.reviewer)&&r.reviewer!==x.actor,'SOS 回执项目或评审信息不符');
    const source=db.prepare("SELECT json_extract(entry,'$.a.baseline.digest') digest FROM journal WHERE pid=? AND n<=? AND json_extract(entry,'$.a.kind')='sosSync' ORDER BY n DESC LIMIT 1").get(x.pid,r.engineering);
    const decision=db.prepare("SELECT 1 FROM management_events WHERE pid=? AND seq<=? AND actor=? AND at=? AND json_extract(action,'$.kind')='reviewStage' AND json_extract(action,'$.approve')=1").get(x.pid,r.management,r.reviewer,r.at);
    check(source?.digest===r.baseline&&decision,'SOS 回执缺少对应基线或独立审批');
    check(projects.has(x.pid)&&users.includes(x.actor)&&/^[a-f0-9]{64}$/.test(x.hash)&&['unknown','sending','verified'].includes(x.state)&&
     (x.state==='verified'?/^\d+(?:\.\d+)*$/.test(x.revision):x.revision===''),'SOS 回执记录异常')
   }
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='intake_runs'").get()){
   check(db.prepare('SELECT count(*) AS n FROM intake_runs').get().n===(stats.intakeRuns||0)&&db.prepare('SELECT count(*) AS n FROM intake_sources').get().n===(stats.intakeFiles||0),'存在未关联采集记录')
  }
  for(const table of ['study_checkpoint','study_handoffs']){
   if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table))continue;
   for(const r of db.prepare('SELECT * FROM '+table).iterate()){
    check(projects.has(r.pid)&&r.version>0&&r.version<=projects.get(r.pid)&&r.revision>0,'进度归属错误');
    check(table==='study_checkpoint'?users.includes(r.actor):users.includes(r.sender)&&users.includes(r.recipient),'进度成员异常');
    await S.review(JSON.parse(r.record),r.pid+'@'+r.version);
    stats[table==='study_checkpoint'?'drafts':'handoffs']++
   }
  }
  if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='runs'").get()){
   stats.jobs=0;stats.samples=0;
   for(const job of db.prepare('SELECT * FROM runs').iterate()){
    const record=JSON.parse(job.record),review=await S.review(record,job.pid+'@'+job.version);
    const samples=record.rounds.flatMap(r=>r.samples);
    const log=db.prepare("SELECT progress,reason FROM run_events WHERE id=? AND event='sample' ORDER BY n").all(job.id);
    check(users.includes(job.actor)&&projects.has(job.pid)&&projects.get(job.pid)>=job.version&&job.version>0,'任务与项目不一致');
    check(job.total===review.c.cases.length*review.c.plan.rounds&&job.progress===samples.length&&review.finished===(job.state==='done'),'后台任务状态不符');
    check(samples.length===log.length&&samples.every((s,i)=>log[i].progress===i+1&&log[i].reason===s.hash),'执行记录与进度不符');
    stats.jobs++;stats.samples+=samples.length
   }
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='management'").get()){
   const count=db.prepare('SELECT count(*) n FROM management_events').get().n;
   let seen=0;
   for(const item of db.prepare('SELECT pid,rev,data FROM management').iterate()){
    const state=JSON.parse(item.data);
    check(projects.has(item.pid)&&item.rev===state.rev&&state.audit.length===item.rev,'管理记录与项目不一致');
    const rows=db.prepare('SELECT * FROM management_events WHERE pid=? ORDER BY seq').all(item.pid);
    check(rows.length===item.rev&&rows.every((row,i)=>row.seq===i+1&&row.actor===state.audit[i].actor&&users.includes(row.actor)&&row.at===state.audit[i].time&&JSON.parse(row.action).kind),'管理事件不完整');
    const linkUpdates=rows.filter(r=>['task','deliver','accept'].includes(JSON.parse(r.action).kind));
    if(state.work?.some(w=>w.productRefs)||linkUpdates.some(r=>JSON.parse(r.action).scheduleWitness)){
     const e=linkUpdates.at(-1);check(e,'复测排期缺少记录');
     const a=JSON.parse(e.action),sig=a.scheduleWitness;delete a.scheduleWitness;
     check(sig===crypto.hash('sha256',JSON.stringify([item.pid,e.seq,e.actor,e.at,a,state.work.filter(w=>w.productRefs)])),'复测排期核对失败')
    }
    const productEvents=rows.filter(x=>['productPlan','productDecision'].includes(JSON.parse(x.action).kind));
    if(productEvents.length||state.products){
     const e=productEvents.at(-1);check(e,'产品要求记录缺失');
     const a=JSON.parse(e.action),sig=a.productWitness;delete a.productWitness;
     check(sig===crypto.hash('sha256',JSON.stringify([item.pid,e.seq,e.actor,e.at,a,state.products])),'产品规格与审核记录不一致');
     for(const spec of state.products)for(const [index,v] of spec.versions.entries())check(v.revision===index+1&&users.includes(v.author)&&(!v.approved||v.reviewer!==v.author&&users.includes(v.reviewer)),'产品规格修订异常')
    }
    const cap=rows.filter(r=>['capturePlan','captureDecision'].includes(JSON.parse(r.action).kind));
    if(cap.length||state.collectors){
     const z=cap.at(-1);check(z,'采集事件缺失');const a=JSON.parse(z.action),h=a.intakeWitness;delete a.intakeWitness;
     check(h===crypto.hash('sha256',JSON.stringify([item.pid,z.seq,z.actor,z.at,a,state.collectors])),'采集方案或审批摘要不一致');
     for(const list of Object.values(state.collectors))for(const v of list)check(require('./intake-lib.cjs').validate(v.spec).hash===v.hash&&(!v.approved||v.decision.actor!==v.actor&&users.includes(v.decision.actor)),'采集方案复核异常')
    }
    for(const report of Object.values(state.signoffs||{}))for(const x of report.captured||[]){
     const e=db.prepare('SELECT entry FROM journal WHERE pid=? AND n=?').get(item.pid,x.seq);
     check(e&&JSON.stringify({mid:JSON.parse(e.entry).a.id,...JSON.parse(e.entry).a.intake,seq:x.seq})===JSON.stringify(x)&&x.seq<=report.version,'签核报告引用的采集记录不符')
    }
    const T=require('./tech-review'),tEvents=rows.filter(r=>T.kinds.includes(JSON.parse(r.action).kind));
    if(tEvents.length||state.techReviews||state.techJobs||state.techDigest){
     check(tEvents.length&&Array.isArray(state.techReviews)&&Array.isArray(state.techJobs),'技术评审事件缺失');
     let d='',w;
     for(const e of tEvents){
      const a=JSON.parse(e.action);w=a.techWitness;delete a.techWitness;
      d=crypto.hash('sha256',JSON.stringify([d,item.pid,e.seq,e.actor,e.at,a]))
     }
     check(d===state.techDigest&&w===crypto.hash('sha256',JSON.stringify([d,state.techReviews,state.techJobs])),'技术评审或整改摘要不符');
     for(const r of state.techReviews){
      check(users.includes(r.actor)&&(!r.approved||users.includes(r.decision.actor)&&r.decision.actor!==r.actor),'技术评审复核身份异常');
      if(r.ai){T.validate(r.ai.advice,r.items);const M=require('./tech-model.cjs');check(r.ai.input===M.digest(M.request(r.items)),'技术评审模型输入不符')}
     }
     for(const j of state.techJobs){
      check(state.techReviews.some(r=>r.id===j.report&&r.items.some(x=>x.ref===j.ref&&x.key===j.key)),'整改来源缺失');
      if(j.closed)check(j.proof&&j.proof.actor!==j.events.at(-1).actor,'复验须由其他成员确认')
     }
    }
    const interfaceEvents=rows.filter(r=>['interfacePlan','interfaceAck','interfaceDecision','interfaceVerify'].includes(JSON.parse(r.action).kind));
    if(interfaceEvents.length||state.interfaces||state.interfaceEpoch||state.interfaceAfter||state.interfaceDigest){
     check(interfaceEvents.length&&Array.isArray(state.interfaces),'接口事件缺失');
     let d='',w;
     for(const e of interfaceEvents){
      const a=JSON.parse(e.action);w=a.interfaceWitness;delete a.interfaceWitness;
      d=crypto.hash('sha256',JSON.stringify([d,item.pid,e.seq,e.actor,e.at,a]))
     }
     check(d===state.interfaceDigest&&w===crypto.hash('sha256',JSON.stringify([d,state.interfaces,state.interfaceAfter||{},state.interfaceEpoch||{}])),'接口方案或确认记录摘要不符');
     for(const b of state.interfaces)for(const [i,v] of b.versions.entries()){
      const q=v.plan;
      check(v.rev===i+1&&users.includes(v.author)&&v.version<=projects.get(item.pid)&&q.txOwner!==q.rxOwner,'接口历史或责任人异常');
      if(v.approved)check(v.acks.tx?.actor===q.txOwner&&v.acks.rx?.actor===q.rxOwner&&v.acks.tx.accept&&v.acks.rx.accept&&users.includes(v.reviewer)&&![v.author,q.txOwner,q.rxOwner].includes(v.reviewer),'接口审批不独立')
     }
    }
    const budgetEvents=rows.filter(r=>['budgetPlan','budgetDecision'].includes(JSON.parse(r.action).kind));
    if(budgetEvents.length||state.chipBudgets?.length||state.budgetAfter||state.budgetEpoch){
     check(budgetEvents.length&&Array.isArray(state.chipBudgets),'预算记录缺失');
     const e=budgetEvents.at(-1),a=JSON.parse(e.action),expected=a.budgetWitness;
     delete a.budgetWitness;
     check(expected===crypto.hash('sha256',JSON.stringify([item.pid,e.seq,e.actor,e.at,a,state.chipBudgets,state.budgetAfter||{},state.budgetEpoch||{}])),'预算分配或审批摘要不符');
     for(const b of state.chipBudgets)for(const [i,v] of b.versions.entries()){
      check(v.rev===i+1&&users.includes(v.author)&&v.version<=projects.get(item.pid)&&(!v.approved||users.includes(v.reviewer)&&v.author!==v.reviewer),'预算历史或审批身份异常')
     }
    }
    check(state.history.length===state.baseline&&state.history.every((h,i)=>h.baseline===i+1&&h.version<=projects.get(item.pid)),'IP 基线历史不完整');
    seen+=rows.length
   }
   if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='circuit_files'").get()){
    const stmt=db.prepare('SELECT content FROM circuit_files WHERE pid=? AND digest=?');
    let files=0;
    for(const r of db.prepare("SELECT pid,action FROM management_events WHERE json_extract(action,'$.kind')='evidence'").iterate()){
     const info=JSON.parse(r.action).attachment,file=stmt.get(r.pid,info.digest);
     check(file&&file.content.length===info.bytes&&crypto.hash('sha256',file.content)===info.digest,'电路验收附件不一致');files++
    }
    if(files)stats.circuitEvidence=files
   }
   check(count===seen,'存在未关联管理事件');if(seen)stats.managementEvents=seen
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='silicon_events'").get()){
   const n=require('./silicon-service.cjs').audit(db,users,projects,check);if(n)stats.siliconEvents=n
  }
  const skillTables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('skill_head','skill_events')").all();
  if(skillTables.length){
   check(skillTables.length===2,'Skill 记录表或摘要表缺失');
   const n=require('./skills-service.cjs').audit(db,users,projects,check);if(n)stats.skillEvents=n
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='knowledge_events'").get()){
   const n=require('./knowledge-service.cjs').audit(db,users,projects,check);if(n)stats.knowledgeEvents=n
  }
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reuse_reviews'").get()){
   let count=0;
   for(const row of db.prepare('SELECT * FROM reuse_reviews').iterate()){
    const item=JSON.parse(row.data);
    check(item.id===row.id&&JSON.stringify(item.pair)===JSON.stringify([row.src,row.sm,row.dst,row.dm])&&row.src!==row.dst,'复用评估归属异常');
    check(users.includes(item.author)&&(!item.reviewer||users.includes(item.reviewer)&&item.reviewer!==item.author&&typeof item.approved==='boolean'),'复用评估成员异常');
    check([row.src,row.dst].every((id,i)=>item.stamps[i][0]===id&&item.stamps[i][1]>0&&item.stamps[i][1]<=projects.get(id)),'复用评估版本异常');
    count++
   }
   if(count)stats.reuseReviews=count
  }
  const receipts=require('./management-receipts.cjs').audit(db,users,projects,check);if(receipts)stats.managementReceipts=receipts;
  return stats
 }finally{db.close()}
}
async function verify(dir){
 const meta=JSON.parse(fs.readFileSync(path.join(dir,'snapshot.json'),'utf8'));
 check(meta.format==='chiprelay-backup/1'&&meta.sha256===await digest(database(dir)),'备份摘要不符');
 const stats=await audit(database(dir));
 check(JSON.stringify(stats)===JSON.stringify(meta.counts),'备份计数不一致');
 return meta
}
async function snapshot(from,to,restore=false){
 const source=database(from);
 check(fs.statSync(source).isFile(),'未找到团队数据库');
 const meta=restore?await verify(from):null;
 fs.mkdirSync(to,{mode:0o700});
 const copy=path.join(to,'snapshot.partial');
 const db=new DatabaseSync(source,{readOnly:true});
 try{await backup(db,copy)}finally{db.close()}
 const counts=await audit(copy);
 if(restore)check(JSON.stringify(counts)===JSON.stringify(meta.counts)&&meta.sha256===await digest(source),'恢复期间源备份已变更');
 const receipt={format:'chiprelay-backup/1',created:new Date().toISOString(),counts,sha256:await digest(copy)};
 fs.renameSync(copy,database(to));
 fs.writeFileSync(path.join(to,restore?'restored.json':'snapshot.json'),JSON.stringify(receipt,null,2),{flag:'wx',mode:0o600});
 return receipt
}
module.exports={snapshot,verify,audit};
if(require.main===module){
 const [op,from,to]=process.argv.slice(2);
 if(!from||!(op==='verify'&&!to||['backup','restore'].includes(op)&&to))throw Error('node snapshot.cjs backup|restore <来源目录> <新目录> 或 verify <备份目录>');
 (op==='verify'?verify(from):snapshot(from,to,op==='restore')).then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e.message);process.exitCode=1})
}
