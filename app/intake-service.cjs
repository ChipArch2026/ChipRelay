'use strict';
const I=require('./intake'),L=require('./intake-lib.cjs'),C=require('./core');
const check=I.requireOK;
function open(db,board,acl,journal,guard,queue){
 db.exec('CREATE TABLE IF NOT EXISTS intake_runs(pid TEXT,mid TEXT,seq INTEGER,batch TEXT,actor TEXT,raw TEXT,PRIMARY KEY(pid,seq),UNIQUE(pid,mid,batch));CREATE TABLE IF NOT EXISTS intake_sources(pid TEXT,mid TEXT,hash TEXT,seq INTEGER,PRIMARY KEY(pid,mid,hash))');
 return async function intake(body,actor,again,users){
  const {pid,mid,op}=body,write=op==='captureCommit';
  if(write){check(acl.canEdit(acl.role(pid,actor)),'需要设计权限',403);await guard.guard(pid,again)}
  db.exec(write?'BEGIN IMMEDIATE':'BEGIN');
  try{
   again();
   const slot=acl.visible(actor).find(a=>a.pid===pid);
   check(slot,'无项目访问权限',403);
   const p=board.load(slot,actor),s=p.state,m=p.mods.find(x=>x.id===mid),v=I.latest(s,mid);
   check(m,'未找到模块');
   check(JSON.stringify(board.stamp(p))===JSON.stringify(body.stamp),'项目版本或权限已变更，请刷新',409);
   if(op==='captureArchive'){
    const entry=JSON.parse(db.prepare('SELECT entry FROM journal WHERE pid=? AND n=?').get(pid,body.seq)?.entry||'null');
    check(entry?.a.intake&&entry.a.id===mid,'未找到该批次',409);
    const b=L.audit(db,pid,body.seq,entry.a,entry.user);
    const plan=I.versions(s,mid).find(q=>q.ticket===b.ticket);
    db.exec('COMMIT');return {plan,bundle:b,result:L.analyze(plan,b)}
   }
   check(I.edit({...p,actor},m),'仅模块责任人或项目负责人可采集',403);
   const events=journal(pid),design=events.reduce((a,e)=>C.apply(a,e.a,{...e,team:true,users}),C.blank()),unit=C.get(design,mid);
   const base=L.template(s,p,m,unit.plan);
   check(I.current(s,p,m,{spec:base}),'请先独立批准当前模块的验收计划',409);
   if(op==='captureTemplate'){db.exec('COMMIT');return base}
   check(I.current(s,p,m,v)&&v.approved,'当前工程没有已批准的采集方案',409);
   const b=body.bundle,result=L.analyze(v,b);
   check(!db.prepare('SELECT 1 FROM intake_runs WHERE pid=? AND mid=? AND batch=?').get(pid,mid,b.run),'该批次已归档，不能重复导入',409);
   const used=db.prepare('SELECT 1 FROM intake_sources WHERE pid=? AND mid=? AND hash=?');
   for(const x of b.records)check(!used.get(pid,mid,x.hash),'日志已在本模块使用，不能重贴批次标签',409);
   const id=L.digest([actor,body.stamp,v.hash,b]);
   if(!write){db.exec('COMMIT');return {result,id}}
   check(body.confirm===true&&body.id===id,'请重新核对预览再确认写入',409);
   guard.idle(pid);
   const a=L.action(v,b,result),admin=acl.authorize(pid,actor,a);
   const entry={a,user:actor,admin,time:new Date().toISOString()},seq=p.version+1;
   C.apply(design,a,{...entry,team:true,users});
   db.prepare('INSERT INTO journal VALUES(?,?,?)').run(pid,seq,JSON.stringify(entry));
   db.prepare('INSERT INTO intake_runs VALUES(?,?,?,?,?,?)').run(pid,mid,seq,b.run,actor,JSON.stringify(b));
   const put=db.prepare('INSERT INTO intake_sources VALUES(?,?,?,?)');
   for(const x of b.records)put.run(pid,mid,x.hash,seq);
   db.prepare('DELETE FROM study_picks WHERE pid=? AND version<=?').run(pid,p.version);
   if(queue)queue.reconcile();
   db.exec('COMMIT');return {seq,intake:a.intake}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
}
module.exports=open;
