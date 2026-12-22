'use strict';
const {hash,randomUUID}=require('node:crypto'),K=require('./knowledge'),P=require('./portfolio');
const digest=(prev,data)=>hash('sha256',prev+'\n'+data);
module.exports=function(db,acl,board){
 db.exec("CREATE TABLE IF NOT EXISTS knowledge_events(seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, src TEXT NOT NULL, dst TEXT, data TEXT NOT NULL, digest TEXT NOT NULL); CREATE INDEX IF NOT EXISTS knowledge_acl ON knowledge_events(src,dst)");
 const append=db.prepare('INSERT INTO knowledge_events(id,src,dst,data,digest) VALUES(?,?,?,?,?)');
 const tail=db.prepare('SELECT digest FROM knowledge_events ORDER BY seq DESC LIMIT 1');
 const visible=db.prepare('SELECT k.data FROM knowledge_events k JOIN project_members a ON a.pid=k.src AND a.name=? LEFT JOIN project_members b ON b.pid=k.dst AND b.name=? WHERE k.dst IS NULL OR b.pid IS NOT NULL ORDER BY k.seq');
 return function(actor,d){
  const read=['list','compare'].includes(d.action);
  db.exec(read?'BEGIN':'BEGIN IMMEDIATE');
  try{
   const slots=new Map(acl.visible(actor).map(v=>[v.pid,v])),cache=new Map();
   function get(pid){
    P.check(slots.has(pid),'需要相关项目的访问权限',403);
    if(!cache.has(pid))cache.set(pid,board.load(slots.get(pid),actor));
    return cache.get(pid)
   }
   const events=visible.all(actor,actor).map(r=>JSON.parse(r.data));
   const detail=(p,m)=>board.detail(actor,{pid:p.pid,version:p.version,mid:m.id});
   const result=K.apply({events,get,actor,detail,at:new Date().toISOString(),uuid:randomUUID},d);
   if(result.event){
    if(result.event.kind==='submit'){
     const submitted=result.event,prior=events.find(r=>r.id===submitted.card)?.source?.silicon?.campaign;
     const id=d.silicon||prior;
     if(id)submitted.source.silicon=require('./silicon-service.cjs').reference(db,get(submitted.src),id,submitted.source)
    }
    const e=result.event,data=JSON.stringify(e);
    append.run(e.id,e.src,e.dst||null,data,digest(tail.get()?.digest||'',data))
   }
   db.exec('COMMIT');return result
  }catch(err){db.exec('ROLLBACK');throw err}
 }
};
// Snapshot integrity and referential checks. No assumptions about the current ACL of a former reviewer.
module.exports.audit=function(db,users,projects,check){
 let prev='',count=0;
 const cards=new Map(),latest=new Map(),released=new Map(),retired=new Set(),trials=new Map();
 for(const row of db.prepare('SELECT * FROM knowledge_events ORDER BY seq').iterate()){
  const e=JSON.parse(row.data),x=cards.get(e.card),t=trials.get(e.trial);
  const valid=(s,p)=>s?.pid===p&&projects.has(p)&&s.engineering>0&&s.engineering<=projects.get(p)&&s.mid&&s.key;
  const reviewed=s=>s?.runHash&&s.worst&&Number.isFinite(s.worst.margin)&&s.worst.margin>=0&&s.reviewBy!==s.runBy&&s.reviewBy!==s.owner&&[s.runBy,s.reviewBy].every(a=>users.includes(a));
  check(row.seq===++count&&row.digest===digest(prev,row.data)&&e.id===row.id&&e.src===row.src&&row.dst===(e.dst||null)&&users.includes(e.actor)&&Number.isFinite(Date.parse(e.at)),'知识事件摘要、顺序或成员异常');
  prev=row.digest;
  if(e.kind==='submit'){
   check(!e.dst&&valid(e.source,e.src)&&reviewed(e.source)&&K.note(e.note)&&(!e.source.fix||e.source.fix.by!==e.source.fix.closedBy),'知识来源异常');
   check(x?x.src===e.src&&x.root===e.root&&latest.get(e.root)===x.id&&e.rev===x.rev+1&&x.source.mid===e.source.mid&&x.source.key===e.source.key&&!retired.has(e.root):!e.card&&e.root===e.id&&e.rev===1,'知识修订链异常');
   if(e.source.silicon)require('./silicon-service.cjs').checkReference(db,e,check);
   cards.set(e.id,e);latest.set(e.root,e.id);continue
  }
  check(x&&x.src===e.src&&e.reason,'缺失知识来源或意见');
  if(e.kind==='review'){
   check(!e.dst&&!x.decision&&!retired.has(x.root)&&latest.get(x.root)===x.id&&typeof e.approve==='boolean'&&![x.actor,x.source.owner,x.source.runBy,x.source.fix?.by].includes(e.actor),'知识审核身份或版本异常');
   x.decision=e;if(e.approve)released.set(x.root,x.id)
  }else if(e.kind==='withdraw'){
   check(!e.dst&&!retired.has(x.root)&&latest.get(x.root)===x.id,'知识撤回版本异常');retired.add(x.root)
  }else if(e.kind==='trial'){
   check(!retired.has(x.root)&&released.get(x.root)===x.id&&e.dst!==e.src&&valid(e.target,e.dst)&&e.target.key===x.source.key&&e.target.unit===x.source.unit&&e.rows.length===e.target.cases.length,'知识跨项目引用异常');
   trials.set(e.id,e)
  }else if(e.kind==='retire'){
   check(t&&!t.retired&&t.card===x.id&&t.dst===e.dst,'知识停止沿用记录异常');t.retired=true
  }else{
   check(e.kind==='feedback'&&t&&!t.done&&!t.retired&&t.card===x.id&&e.dst===t.dst&&valid(e.evidence,e.dst)&&e.evidence.mid===t.target.mid&&['verified','counter','decline'].includes(e.outcome),'知识试用反馈归属异常');
   if(e.outcome==='verified')check(!retired.has(x.root)&&released.get(x.root)===x.id&&reviewed(e.evidence)&&e.evidence.measurement>t.target.engineering&&![x.source.runHash,t.target.runHash].includes(e.evidence.runHash),'知识试用缺新复验');
   t.done=true
  }
 }
 return count
};
