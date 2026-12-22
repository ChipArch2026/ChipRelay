'use strict';
const {randomUUID,hash}=require('node:crypto'),P=require('./portfolio'),R=require('./reuse'),S=require('./silicon');
const sha=v=>hash('sha256',v),link=(prev,data)=>sha(prev+'\n'+data);
function read(db,pid,campaign){
 const rows=campaign?db.prepare('SELECT data FROM silicon_events WHERE pid=? AND campaign=? ORDER BY seq').all(pid,campaign):
  db.prepare("SELECT json_remove(data,'$.raw') AS data FROM silicon_events WHERE pid=? ORDER BY seq").all(pid);
 return rows.map(r=>JSON.parse(r.data))
}
module.exports=function(db,acl,board){
 db.exec('CREATE TABLE IF NOT EXISTS silicon_events(seq INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE,pid TEXT NOT NULL,campaign TEXT NOT NULL,data TEXT NOT NULL,digest TEXT NOT NULL); CREATE INDEX IF NOT EXISTS silicon_lookup ON silicon_events(pid,campaign,seq)');
 const add=db.prepare('INSERT INTO silicon_events(id,pid,campaign,data,digest) VALUES(?,?,?,?,?)');
 const tail=db.prepare('SELECT digest FROM silicon_events ORDER BY seq DESC LIMIT 1');
 return function(actor,d){
  const readonly=['list','preview','archive'].includes(d.action);
  db.exec(readonly?'BEGIN':'BEGIN IMMEDIATE');
  try{
   const slot=acl.visible(actor).find(p=>p.pid===d.pid);P.check(slot,'无项目权限',403);
   const p=board.load(slot,actor),detail=(p,m)=>board.detail(actor,{pid:p.pid,mid:m.id,version:p.version});
   const campaign=['list','plan'].includes(d.action)?null:d.campaign;
   if(!['list','plan'].includes(d.action))P.check(typeof campaign==='string'&&campaign.length===36,'请选择本项目硅后计划');
   const events=read(db,p.pid,campaign);
   const res=S.operate({actor,p,detail,events,uuid:randomUUID,at:new Date().toISOString(),hash:sha},d);
   if(res.event){
    const e=res.event,data=JSON.stringify(e);
    add.run(e.id,e.pid,e.campaign,data,link(tail.get()?.digest||'',data));delete e.raw
   }
   db.exec('COMMIT');return res
  }catch(e){db.exec('ROLLBACK');throw e}
 }
};
module.exports.reference=function(db,p,id,source){
 P.check(typeof id==='string'&&id.length===36,'请核对硅后引用');
 const c=S.fold(read(db,p.pid,id))[0];
 P.check(c&&!S.stale(c,p).length&&c.plan.source.mid===source.mid&&c.plan.source.key===source.key&&c.plan.source.runHash===source.runHash,'硅后引用与当前工程不一致',409);
 return S.ref(c)
};
module.exports.checkReference=function(db,e,check){
 const z=e.source.silicon;if(!z)return;
 const c=S.fold(read(db,e.src,z.campaign))[0];
 check(c&&R.same(z,S.ref(c))&&e.source.mid===z.mid&&e.source.key===z.key&&c.plan.source.runHash===e.source.runHash,'硅后知识来源不一致')
};
module.exports.audit=function(db,users,projects,check){
 const seen=new Map();let prev='',n=0;
 for(const row of db.prepare('SELECT * FROM silicon_events ORDER BY seq').iterate()){
  const e=JSON.parse(row.data);
  check(row.seq===++n&&link(prev,row.data)===row.digest&&e.id===row.id&&e.pid===row.pid&&row.campaign===e.campaign&&projects.has(e.pid)&&users.includes(e.actor)&&Number.isFinite(Date.parse(e.at)),'硅后事件顺序、成员或摘要异常');
  prev=row.digest;
  if(e.kind==='plan'){
   const a=e.plan,s=a.source;
   check(a.id===e.campaign&&e.id===e.campaign&&s.pid===e.pid&&s.engineering<=projects.get(e.pid)&&s.engineering>0&&s.runHash&&s.reviewBy!==s.runBy&&users.includes(s.reviewBy)&&users.includes(s.runBy)&&s.worst&&s.worst.margin>=0&&a.tolerance>=0&&a.uncertainty>=0&&a.conditions.length&&a.devices.length,'硅后冻结基准异常');
   seen.set(e.id,[e]);continue
  }
  const list=seen.get(e.campaign);check(list&&list[0].pid===e.pid,'硅后批次归属异常');
  const c=S.fold(list)[0];
  const roles=e.kind==='approve'||e.kind==='close'?['reviewer']:['owner'];
  check(roles.some(role=>S.rights({role},c,e.actor)[e.kind]===true)&&e.reason,'硅后操作顺序或审批人异常');
  if(e.kind==='approve'||e.kind==='close')check(typeof e.accept==='boolean','硅后审批决定不完整');
  if(e.kind==='address')check(e.proof&&e.cause&&e.category,'缺少整改依据');
  if(e.kind==='run'){
   const r=S.evaluate(c.plan,e.raw);
   check(sha(e.raw)===e.hash&&r.run===e.run&&!c.rounds.some(x=>x.run===r.run||x.hash===e.hash)&&R.same([r.stats,r.min,r.max,r.groups],[e.stats,e.min,e.max,e.groups]),'硅后原始测量复算不符')
  }
  list.push(e)
 }
 return n
};
