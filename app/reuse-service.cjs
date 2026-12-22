'use strict';
const R=require('./reuse'),P=require('./portfolio'),{randomUUID}=require('node:crypto');
module.exports=function(db,acl,load,detail){
 db.exec('CREATE TABLE IF NOT EXISTS reuse_reviews(id TEXT PRIMARY KEY, src TEXT NOT NULL, sm TEXT NOT NULL, dst TEXT NOT NULL, dm TEXT NOT NULL, data TEXT NOT NULL); CREATE INDEX IF NOT EXISTS reuse_pairs ON reuse_reviews(src,sm,dst,dm)');
 const list=db.prepare('SELECT data FROM reuse_reviews WHERE src=? AND sm=? AND dst=? AND dm=? ORDER BY rowid DESC LIMIT 30');
 const insert=db.prepare('INSERT INTO reuse_reviews VALUES(?,?,?,?,?,?)');
 const update=db.prepare('UPDATE reuse_reviews SET data=? WHERE id=?');
 // Both ACLs are checked inside the same transaction on every read and write.
 // Never copy a source excerpt into the receiving project's public journal.
 return function reuse(actor,body){
  const {pair,stamps,action}=body;
  if(action==='inbox'){
   db.exec('BEGIN');
   try{
    const projects=new Map(acl.visible(actor).map(p=>[p.pid,p]));
    const seen=new Map(),items=[];
    function token(id){
     if(!seen.has(id))seen.set(id,R.stamp(load(projects.get(id),actor)));
     return seen.get(id)
    }
    for(const entry of db.prepare("SELECT src,dst,data FROM reuse_reviews WHERE json_extract(data,'$.reviewer') IS NULL ORDER BY rowid DESC").iterate()){
     if(!projects.has(entry.src)||!projects.has(entry.dst))continue;
     const item=JSON.parse(entry.data);
     if(R.same(item.stamps,[token(entry.src),token(entry.dst)]))items.push({id:item.id,pair:item.pair,author:item.author,at:item.at})
    }
    db.exec('COMMIT');return {items}
   }catch(err){db.exec('ROLLBACK');throw err}
  }
  P.check(Array.isArray(pair)&&pair.length===4&&pair.every(x=>typeof x==='string'&&x.length<=48),'请选择来源与目标模块');
  P.check(['compare','submit','review'].includes(action),'评估操作无效');
  db.exec(action==='compare'?'BEGIN':'BEGIN IMMEDIATE');
  try{
   const visible=acl.visible(actor);
   function find(pid,mid){
    const entry=visible.find(v=>v.pid===pid);
    P.check(entry,'需要两个项目的访问权限',403);
    const p=load(entry,actor),m=p.mods.find(m=>m.id===mid);
    P.check(m,'模块已变化，请刷新',409);
    return [p,m]
   }
   const [p,m]=find(pair[0],pair[1]),[q,n]=find(pair[2],pair[3]);
   P.check(R.same(stamps,[R.stamp(p),R.stamp(q)]),'工程、基线或权限已变化，请刷新',409);
   const read=(x,y)=>detail(actor,{pid:x.pid,version:x.version,mid:y.id});
   const report=R.compare(p,m,read(p,m),q,n,read(q,n));
   const records=list.all(...pair).map(x=>JSON.parse(x.data));
   const pending=records.find(x=>!x.reviewer&&R.current(report,x));
   const at=new Date().toISOString();
   if(action==='submit'){
    P.check(P.editable(q.role),'需要目标项目设计权限',403);
    P.check(!pending,'本版已有待复核评估',409);
    const item=R.request(report,actor,body.reason,randomUUID(),at);
    insert.run(item.id,...pair,JSON.stringify(item));records.unshift(item)
   }
   if(action==='review'){
    P.check(P.reviewable(q.role),'需要目标项目复核权限',403);
    P.check(pending&&pending.id===body.id,'评估已过期或已复核',409);
    const item=R.decide(report,pending,actor,body.approve,body.reason,at);
    update.run(JSON.stringify(item),item.id);records[records.indexOf(pending)]=item
   }
   db.exec('COMMIT');return {report,records}
  }catch(err){db.exec('ROLLBACK');throw err}
 }
};
