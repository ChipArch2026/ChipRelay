'use strict';
// Reconciliation is read-only in SOS. A successful match updates only the local journal.
const {createHash}=require('node:crypto'),{check}=require('../portfolio');
const sha=s=>createHash('sha256').update(s).digest('hex');
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validRev=x=>typeof x==='string'&&/^\d+(?:\.\d+)*$/.test(x);
function valid(a){
 return a&&validHash(a.target)&&validHash(a.sha256)&&validRev(a.rev)&&
  typeof a.item==='string'&&/^\d+$/.test(a.item)&&typeof a.revId==='string'&&/^\d+$/.test(a.revId)&&typeof a.rso==='string'
}
const sameObject=(a,b)=>a.target===b.target&&a.item===b.item&&a.rso===b.rso;
const identical=(a,b)=>sameObject(a,b)&&a.rev===b.rev&&a.revId===b.revId&&a.sha256===b.sha256;
const seal=(pid,hash,raw)=>sha(JSON.stringify([pid,hash,raw]));
function receipts(db){
 db.exec('CREATE TABLE IF NOT EXISTS sos_receipt_origins(pid TEXT NOT NULL, hash TEXT NOT NULL, raw TEXT NOT NULL, seal TEXT NOT NULL, PRIMARY KEY(pid,hash))');
 const publication=db.prepare('SELECT p.*,c.receipt FROM sos_publications p JOIN sos_receipt_content c USING(pid,hash) WHERE p.pid=? AND p.hash=?');
 const getOrigin=db.prepare('SELECT raw,seal FROM sos_receipt_origins WHERE pid=? AND hash=?');
 function pin(pid,hash,a){
  check(valid(a),'回执来源不完整，未签出',409);
  const raw=JSON.stringify(a);
  db.prepare('INSERT INTO sos_receipt_origins VALUES(?,?,?,?)').run(pid,hash,raw,seal(pid,hash,raw))
 }
 function compare(pid,hash,live){
  check(validHash(hash)&&valid(live),'SOS 回执身份不完整',409);
  const record=publication.get(pid,hash),origin=getOrigin.get(pid,hash);
  check(record&&sha(record.receipt)===hash&&JSON.parse(record.receipt).pid===pid,'回执不存在或摘要不符',409);
  check(origin&&seal(pid,hash,origin.raw)===origin.seal,'缺少可信的签入前记录，请由管理员核对历史',409);
  const before=JSON.parse(origin.raw);
  check(valid(before)&&sameObject(before,live),'回执所属工程、受控对象或 RSO 已改变，停止回写',409);
  if(live.sha256===hash){
   check(record.state!=='verified'||live.rev===record.revision,'当前回执修订与归档不同，请核对 SOS 历史',409);
   check(identical(before,live)||(live.rev!==before.rev&&live.revId!==before.revId),'签入修订身份异常',409);
   return {status:'matched',revision:live.rev,hash}
  }
  check(record.state!=='verified'&&identical(before,live),'回执已被其他修订替换，停止回写，请核对 SOS 历史',409);
  return {status:'unchanged',revision:live.rev,hash}
 }
 function settle(pid,hash,live){
  const result=compare(pid,hash,live);
  if(result.status==='matched'){
   const row=publication.get(pid,hash);
   if(row.state!=='verified'){
    const updated=db.prepare("UPDATE sos_publications SET state='verified',revision=? WHERE pid=? AND hash=? AND state=? AND at=?").run(live.rev,pid,hash,row.state,row.at);
    check(updated.changes===1,'回执状态已变化，请刷新',409)
   }
  }
  return result
 }
 return {pin,compare,settle}
}
module.exports={receipts,valid,seal};
