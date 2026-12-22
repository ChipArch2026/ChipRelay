'use strict';
// Project membership is independent of the design journal. Replays retain historical authority.
const K=require('./memory');
const canEdit=r=>['owner','editor','legacy'].includes(r);
const canReview=r=>['owner','reviewer','legacy'].includes(r);
module.exports=function access(db,allowed){
 db.exec('BEGIN IMMEDIATE');
 try{
  db.exec("CREATE TABLE IF NOT EXISTS project_members(pid TEXT, name TEXT, role TEXT NOT NULL, PRIMARY KEY(pid,name));"+
   "CREATE TABLE IF NOT EXISTS access_log(pid TEXT,rev INTEGER,actor TEXT,time TEXT,detail TEXT,PRIMARY KEY(pid,rev));"+
   "CREATE INDEX IF NOT EXISTS visible_projects ON project_members(name,pid)");
  // One snapshot per pre-0.4 project. New signups and restarts never extend that snapshot.
  const old=db.prepare('SELECT pid,entry FROM journal WHERE n=1 AND NOT EXISTS(SELECT 1 FROM access_log WHERE access_log.pid=journal.pid)').all();
  for(const {pid,entry} of old){
   const owner=JSON.parse(entry).user;
   if(!db.prepare('SELECT 1 FROM users WHERE name=?').get(owner))throw Error('旧项目创建人不存在，请检查团队备份');
   db.prepare("INSERT INTO project_members SELECT ?,name,CASE WHEN name=? THEN 'owner' ELSE 'legacy' END FROM users").run(pid,owner);
   db.prepare("INSERT INTO access_log VALUES(?,1,?,?,?)").run(pid,owner,new Date().toISOString(),JSON.stringify({type:'migration'}));
  }
  db.exec('COMMIT');
 }catch(err){db.exec('ROLLBACK');throw err}
 const byMember=db.prepare('SELECT role FROM project_members WHERE pid=? AND name=?'),byProject=db.prepare("SELECT name,role FROM project_members WHERE pid=? ORDER BY role='owner' DESC,name");
 const byActor=db.prepare('SELECT m.pid,m.role,(SELECT max(rev) FROM access_log a WHERE a.pid=m.pid) AS revision FROM project_members m WHERE m.name=? ORDER BY m.pid');
 const role=(pid,name)=>byMember.get(pid,name)?.role;
 const roster=pid=>byProject.all(pid);
 const visible=name=>byActor.all(name);
 const record=(pid,rev,actor,detail)=>db.prepare('INSERT INTO access_log VALUES(?,?,?,?,?)').run(pid,rev,actor,new Date().toISOString(),JSON.stringify(detail));
 function create(pid,name){
  db.prepare("INSERT INTO project_members VALUES(?,?,'owner')").run(pid,name);
  record(pid,1,name,{type:'create'});
 }
 function view(pid,name){
  const own=role(pid,name);
  allowed(own,'项目不存在或已无访问权限');
  const changes=db.prepare('SELECT * FROM access_log WHERE pid=? ORDER BY rev DESC LIMIT 30').all(pid);
  return {role:own,revision:changes[0].rev,members:roster(pid),
   ...(own==='owner'?{history:changes.map(x=>({...x,detail:JSON.parse(x.detail)})),directory:db.prepare('SELECT name FROM users ORDER BY name').all().map(u=>u.name)}:{})};
 }
 function grant(pid,name,rev,changes){
  db.exec('BEGIN IMMEDIATE');
  try{
   allowed(role(pid,name)==='owner','仅项目负责人可调整权限');
   const v=view(pid,name);allowed(v.revision===rev,'项目成员已变化，请重新打开权限设置',409);
   allowed(Array.isArray(changes)&&changes.length&&changes.length<=500,'请选择需要调整的成员',400);
   const edits=[],seen=new Set();
   for(const row of changes){
    const target=row?.name,next=row?.role;
    allowed(v.directory.includes(target)&&target!==name&&!seen.has(target)&&['editor','reviewer','viewer','none'].includes(next),'成员或角色无效，项目负责人不能移除或降级',400);
    seen.add(target);
    const prev=role(pid,target)||'none';if(prev===next)continue;
    if(next==='none')db.prepare('DELETE FROM project_members WHERE pid=? AND name=?').run(pid,target);
    else db.prepare('INSERT INTO project_members VALUES(?,?,?) ON CONFLICT(pid,name) DO UPDATE SET role=excluded.role').run(pid,target,next);
    edits.push({name:target,from:prev,to:next});
   }
   allowed(edits.length,'权限没有变化',400);
   record(pid,rev+1,name,{type:'grant',edits});
   const updated=view(pid,name);db.exec('COMMIT');return updated;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function authorize(pid,name,a){
  const r=role(pid,name);
  allowed(r,'项目不存在或已无访问权限');
  if(['approve','reject'].includes(a?.kind))allowed(canReview(r),'需要项目复核权限');
  else allowed(canEdit(r),'需要项目设计权限');
  const assigned=a?.kind==='plan'?a.plan?.owner:['task','dispatch','experiment','batch'].includes(a?.kind)?a.owner:null;
  if(assigned!=null)allowed(typeof assigned==='string'&&canEdit(role(pid,assigned.trim())),'只能指派给本项目有设计权限的成员',400);
  return r==='owner';
 }
 // Make a replayable per-reader copy. No hidden ids, excerpts or links in archives.
 function projectEvents(entries,name){
  const good=new Set(visible(name).map(x=>x.pid));
  for(const entry of entries){
   const a=entry.a;
   if(!a.history?.length)continue;
   const visible=a.history.filter(h=>good.has(h.pid));
   if(a.history.length===visible.length)continue;
   entry.hiddenSources=a.history.length-visible.length;
   if(a.kind==='cite'){entry.a={kind:'cite',hidden:true};continue}
   const answer=a.kind==='outline'?a.draft:a.ai;
   answer.binding=K.binding(answer.binding.split('|')[0],visible);
   answer.memoryRefs=(answer.memoryRefs||[]).filter(key=>visible.some(h=>h.key===key));
   a.history=visible;
  }
  return entries;
 }
 return {role,roster,visible,create,view,grant,authorize,projectEvents,canEdit};
};
