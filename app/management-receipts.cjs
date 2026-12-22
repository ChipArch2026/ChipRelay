'use strict';
// Called inside the same BEGIN IMMEDIATE as the management write. Never persist a second copy of evidence or credentials.
const {hash}=require('node:crypto'),{check}=require('./portfolio');
const sha=x=>hash('sha256',JSON.stringify(x));
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const event=(db,pid,seq)=>db.prepare('SELECT actor,at,action FROM management_events WHERE pid=? AND seq=?').get(pid,seq);
function create(db,acl){
 db.exec('CREATE TABLE IF NOT EXISTS management_receipts(actor TEXT NOT NULL,request TEXT NOT NULL,fingerprint TEXT NOT NULL,links TEXT NOT NULL,result TEXT NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(actor,request))');
 const get=db.prepare('SELECT * FROM management_receipts WHERE actor=? AND request=?');
 const put=db.prepare('INSERT INTO management_receipts VALUES(?,?,?,?,?,?)');
 return function execute(actor,body,write){
  if(body.request===undefined)return write();
  const {request,pid,action,stamps}=body;
  check(typeof request==='string'&&uuid.test(request)&&Array.isArray(stamps)&&stamps.length>0,'管理请求编号或版本无效');
  check(body.requester===actor,'身份已改变，请重新打开项目',403);
  const fingerprint=sha([pid,stamps,action]),prior=get.get(actor,request);
  if(prior){
   check(prior.digest===sha([actor,request,prior.fingerprint,prior.links,prior.result]),'写入回执不完整',409);
   const visible=new Map(acl.visible(actor).map(x=>[x.pid,x.revision]));
   check(JSON.parse(prior.links).every(x=>visible.get(x.pid)===x.acl),'项目权限已变化，请刷新核对记录',403);
   check(fingerprint===prior.fingerprint,'同一管理请求的内容已变化，请重新核对',409);
   return {...JSON.parse(prior.result),request,replayed:true}
  }
  const result=write();
  const links=JSON.stringify(stamps.map(([pid,,revision,rev])=>{
   const seq=rev+1,r=event(db,pid,seq);
   check(r&&r.actor===actor,'管理操作缺少对应事件',409);
   return {pid,seq,acl:revision,hash:sha(r)}
  }));
  const saved=JSON.stringify(result);
  put.run(actor,request,fingerprint,links,saved,sha([actor,request,fingerprint,links,saved]));
  return {...result,request,replayed:false}
 }
}
function audit(db,users,projects,assert){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='management_receipts'").get())return 0;
 let n=0;const used=new Set();
 for(const r of db.prepare('SELECT * FROM management_receipts').iterate()){
  const {actor,request,fingerprint,links,result,digest}=r;
  assert(users.includes(actor)&&uuid.test(request)&&digest===sha([actor,request,fingerprint,links,result]),'管理回执摘要或身份异常');
  const targets=JSON.parse(links),v=JSON.parse(result);
  assert(targets.length>0&&targets.length===v.count,'管理回执项目数不符');
  for(const t of targets){
   const key=JSON.stringify([t.pid,t.seq]),record=event(db,t.pid,t.seq);
   assert(!used.has(key)&&projects.has(t.pid)&&record?.actor===actor&&sha(record)===t.hash&&db.prepare('SELECT 1 FROM access_log WHERE pid=? AND rev=?').get(t.pid,t.acl),'管理回执指向错误事件或权限版本');
   used.add(key)
  }
  n++
 }
 return n
}
module.exports={create,audit};
