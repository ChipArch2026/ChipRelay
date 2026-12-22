'use strict';
// A restore is a new execution generation. Never assume pre-failure agents stopped.
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const B=require('../snapshot.cjs');
async function restore(snapshot,directory){
 const start=Date.now();
 const meta=await B.verify(snapshot);
 if(fs.existsSync(directory))throw Error('恢复目录必须是新目录');
 const tmp=path.resolve(directory)+'.preparing';
 await B.snapshot(snapshot,tmp,true);
 const file=path.join(tmp,'relay.sqlite'),db=new DatabaseSync(file);
 let frozen=0;
 try{
  db.exec('BEGIN IMMEDIATE');
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='federated'").get())throw Error('只接受企业空间快照');
  const active=db.prepare("SELECT id,progress FROM runs WHERE state IN ('ready','leased')").all();
  const stop=db.prepare("UPDATE runs SET state='interrupted',owner='',expiry=0,attempt=attempt+1,updated=?,error=? WHERE id=?");
  const log=db.prepare("INSERT INTO run_events(id,at,actor,event,progress,reason) VALUES(?,?,'recovery','interrupted',?,?)");
  const now=Date.now(),reason='数据恢复后需核查原执行节点和工况，再手动续跑';
  for(const row of active){stop.run(now,reason,row.id);log.run(row.id,now,row.progress,reason)}
  frozen=active.length;
  db.exec('COMMIT;PRAGMA wal_checkpoint(TRUNCATE)')
 }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}finally{db.close()}
 const counts=await B.audit(file);
 if(JSON.stringify(counts)!==JSON.stringify(meta.counts))throw Error('恢复计数发生变化');
 const report={source:meta.sha256,snapshotUTC:meta.created,restoredUTC:new Date().toISOString(),counts,held:frozen,elapsedMs:Date.now()-start};
 fs.writeFileSync(path.join(tmp,'recovery.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
 if(fs.existsSync(directory))throw Error('目标目录已存在，停止切换');
 fs.renameSync(tmp,directory);
 return report
}
module.exports=restore;
if(require.main===module){
 const [source,target]=process.argv.slice(2);
 if(!source||!target)throw Error('node operations/restore.cjs <snapshot-directory> <new-directory>');
 restore(source,target).then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.message);process.exitCode=1})
}
