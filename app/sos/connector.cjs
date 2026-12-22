'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{createHash}=require('node:crypto');
const C=require('../core'),P=require('../portfolio'),E=require('../circuit-policy');
const sha=b=>createHash('sha256').update(b).digest('hex');
const check=P.check;
function readConfig(config){
 if(!config)return {projects:{}};
 if(typeof config==='string')config=JSON.parse(fs.readFileSync(config,'utf8').replace(/^\uFEFF/,''));
 check(config&&typeof config.projects==='object'&&config.projects&&!Array.isArray(config.projects),'SOS 配置缺少 projects');
 for(const [pid,b] of Object.entries(config.projects)){
  check(/^[\w-]{1,48}$/.test(pid)&&b.owner&&b.project&&b.server&&b.root&&Array.isArray(b.objects)&&b.objects.length&&b.objects.every(r=>/^M[1-9]\d*$/.test(r.mid)&&typeof r.path==='string'),'SOS 项目绑定不完整');
  check(!b.receiptPath||b.receiptPath.endsWith('.chiprelay.json')&&b.dedicated===true,'启用回写需要独立工作区和专用回执文件');
 }
 return config
}
function wslPath(p){
 if(p.startsWith('/'))return p;
 check(/^[a-z]:[\\/]/i.test(p),'请将连接器放在 WSL 可访问的本地盘');
 return '/mnt/'+p[0].toLowerCase()+p.slice(2).replaceAll('\\','/')
}
function invoke(config,profile,request){
 const agent=path.join(__dirname,'agent.py'),mode=config.transport||'local';
 check(mode==='local'||mode==='wsl','仅支持本地 Linux 或 WSL');
 const wsl=mode==='wsl';if(wsl)check(/^[a-z0-9_.-]+$/i.test(config.distribution),'WSL 名称无效');
 const executable=wsl?path.join(process.env.SystemRoot||'C:\\Windows','System32','wsl.exe'):(config.python||'python3');
 const args=wsl?['--distribution',config.distribution,'--exec','/usr/bin/python3',wslPath(agent)]:[agent];
 return new Promise((ok,no)=>{
  let done=false,total=0,parts=[];
  const child=spawn(executable,args,{shell:false,windowsHide:true,stdio:['pipe','pipe','ignore']});
  const finish=(msg,result)=>{if(done)return;done=true;clearTimeout(timer);if(msg)no(Object.assign(Error(msg),{status:503}));else ok(result)};
  const timer=setTimeout(()=>{child.kill();finish('SOS 查询超时。回写若中断，请先核对 SOS 历史。')},Math.min(600000,Math.max(5000,Number(config.timeoutMs)||120000)));
  child.stdout.on('data',s=>{total+=s.length;if(total>16*1024*1024){child.kill();finish('SOS 返回内容超过限制')}else parts.push(s)});
  child.on('error',()=>finish('无法启动 SOS 主机连接器'));child.stdin.on('error',()=>finish('SOS 主机通信中断'));
  child.on('close',(code,signal)=>{
   if(done)return;
   const operation={publish:'签入',receipt:'回执核对',inspect:'修订核对',export:'导出',health:'诊断'}[request.op]||'查询';
   const fail=reason=>finish('SOS '+operation+' · '+reason+(request.op==='publish'?'。请先只读核对回执，勿重复签入':''));
   if(signal)return fail('连接器被系统中止 ('+signal+')');
   if(code!==0)return fail('连接器异常退出 ('+code+')');
   if(!total)return fail('连接器未返回内容');
   let data;
   try{data=JSON.parse(Buffer.concat(parts).toString('utf8'))}
   catch{return fail('连接器响应格式不完整')}
   if(data?.ok===true&&data.result&&typeof data.result==='object')return finish(null,data.result);
   fail(typeof data?.error==='string'?data.error.slice(0,165):'连接器响应缺少必要字段')
  });
  child.stdin.end(JSON.stringify({...request,profile}))
 })
}
function identity(r){return {mid:r.mid,path:r.path,item:r.item,rso:r.rso,rev:r.rev,revId:r.revId,sha256:r.sha256}}
function basis(v){return {server:v.server,project:v.project,...(v.repoId?{repoId:v.repoId}:{}),rows:v.rows.map(identity)}}
function fingerprint(v){
 const b=basis(v);b.rows.sort((a,c)=>a.path<c.path?-1:a.path>c.path?1:0);
 return sha(JSON.stringify(b))
}
function delta(p,v){
 const prev=p.sos,old=prev?.rows||[],files=new Set([...old,...v.rows].map(x=>x.path)),mids=new Set(),diff=[];
 const moved=prev&&(prev.server!==v.server||prev.project!==v.project||prev.repoId!==v.repoId);
 for(const f of files){
  const a=old.find(r=>r.path===f),b=v.rows.find(r=>r.path===f);
  if(!moved&&a&&b&&JSON.stringify(identity(a))===JSON.stringify(identity(b)))continue;
  if(a)mids.add(a.mid);if(b)mids.add(b.mid);
  diff.push({path:f,before:a?.rev||'',after:b?.rev||'',mid:b?.mid||a.mid,previous:a?.mid||''})
 }
 const impacted=mids.size?E.impacts(p.mods.map(m=>({id:m.id,deps:m.plan.deps})),[...mids]):[];
 return {diff,impacted}
}
function connect({db,acl,journal,board,config}){
 const opts=readConfig(config);
 db.exec('CREATE TABLE IF NOT EXISTS sos_publications(pid TEXT,hash TEXT,actor TEXT,at TEXT,state TEXT,revision TEXT,PRIMARY KEY(pid,hash))');
 db.exec('CREATE TABLE IF NOT EXISTS sos_receipt_content(pid TEXT,hash TEXT,receipt TEXT NOT NULL,PRIMARY KEY(pid,hash))');
 const audit=require('./receipts.cjs').receipts(db);
 const stmt=db.prepare('SELECT a.*,b.receipt FROM sos_publications a LEFT JOIN sos_receipt_content b USING(pid,hash) WHERE a.pid=? ORDER BY a.at DESC LIMIT 30');
 db.exec("CREATE INDEX IF NOT EXISTS sos_bindings ON journal(pid) WHERE json_extract(entry,'$.a.kind')='sosSync'");
 const has=db.prepare("SELECT 1 FROM journal WHERE pid=? AND json_extract(entry,'$.a.kind')='sosSync' LIMIT 1");
 const configured=pid=>Object.hasOwn(opts.projects,pid);
 const bound=pid=>configured(pid)||!!has.get(pid);
 function profile(pid){
  check(configured(pid),'SOS 工作区未配置或原绑定已离线，不能确认基线',503);
  const b=opts.projects[pid];check(acl.role(pid,b.owner)==='owner','SOS 绑定与项目负责人不一致',403);return b
 }
 const state=pid=>{const users=db.prepare('SELECT name FROM users').all().map(r=>r.name);
  return journal(pid).reduce((p,e)=>C.apply(p,e.a,{...e,users,team:true}),C.blank())};
 const unchanged=(pid,p)=>check(db.prepare('SELECT max(n) v FROM journal WHERE pid=?').get(pid).v===p.version,'项目已更新，请刷新后重试',409);
 const flags=pid=>({configured:configured(pid),bound:bound(pid),download:opts.projects[pid]?.allowDownload===true,publish:!!opts.projects[pid]?.receiptPath});
 const active=new Set();
 async function call(pid,job){
  const b=profile(pid);
  check(!active.has(pid)&&active.size<4,'SOS 工作区忙，请稍后刷新',409);active.add(pid);
  try{return await invoke(opts,b,job)}finally{active.delete(pid)}
 }
 async function inspect(pid,p,again){
  const b=profile(pid);
  check(b.objects.every(x=>p.mods.some(m=>m.id===x.mid)),'SOS 对象绑定的模块不存在，请检查项目映射',409);
  const v=await call(pid,{op:'inspect'});again();unchanged(pid,p);
  check(v.server===b.server&&v.project===b.project&&Array.isArray(v.rows)&&v.rows.length===b.objects.length&&v.rows.every((r,i)=>r.path===b.objects[i].path&&r.mid===b.objects[i].mid),'SOS 返回与配置不符',409);
  const clean=v.rows.every(r=>r.clean&&r.flags.slice(1)==='------'&&/^[a-f0-9]{64}$/.test(r.sha256));
  const id=clean?fingerprint(v):'';
  return {...v,clean,digest:id,...delta(p,v)}
 }
 async function guard(pid,again){
  if(!bound(pid))return;
  const p=state(pid);check(p.sos,'请先在 SOS 版本库核对并绑定本项目的设计基线',409);
  const v=await inspect(pid,p,again);
  check(v.clean&&v.digest===p.sos.digest,'SOS 版本、锁或工作区状态已变化，请先同步并复验',409)
 }
 function idle(pid){
  const job=db.prepare("SELECT 1 FROM sos_publications WHERE pid=? AND state='sending' AND at>=?").get(pid,new Date(Date.now()-900000).toISOString());
  check(!job,'SOS 回写进行中，请等待核验。若服务异常中断，请先核对回执。',409)
 }
 async function action(who,body,again,save){
  const {op,pid}=body,role=acl.role(pid,who.name);
  check(role,'无项目权限',403);
  const p=state(pid),b=configured(pid)?opts.projects[pid]:null;
  const info=()=>({flags:flags(pid),version:p.version,current:p.sos||null,log:p.log.filter(x=>x.kind==='sosSync').slice(-30).reverse(),publications:stmt.all(pid)});
  if(op==='sosInfo')return info();
  check(b,'未配置 SOS 项目，需由管理员在服务主机绑定工作区',503);
  profile(pid);check(body.version===p.version,'项目版本已更新',409);
  if(op==='sosHealth'){
    const health=await call(pid,{op:'health'});again();unchanged(pid,p);
    check(health.server===b.server&&health.project===b.project,'SOS 诊断对象不一致',409);
    return {...info(),health}
   }
   if(op==='sosInspect')return {...info(),live:await inspect(pid,p,again)};
  if(op==='sosExport'){
   check(b.allowDownload===true&&['owner','editor'].includes(role),'未授权导出设计对象',403);
   check(b.objects.some(x=>x.path===body.path)&&typeof body.rev==='string'&&/^\d+(\.\d+)*$/.test(body.rev),'对象或修订号无效');
   const out=await call(pid,{op:'export',path:body.path,rev:body.rev});again();unchanged(pid,p);
   check(out.path===body.path&&out.rev===body.rev&&out.item===body.item&&sha(Buffer.from(out.data,'base64'))===out.sha256,'导出摘要与修订不符',409);
   return out
  }
  check(role==='owner','仅项目负责人可确认 SOS 基线和回写',403);
  if(op==='sosReconcile'){
   check(b.receiptPath&&b.dedicated===true,'未开放专用回执核对',403);
   check(typeof body.hash==='string'&&/^[a-f0-9]{64}$/.test(body.hash)&&db.prepare('SELECT 1 FROM sos_publications WHERE pid=? AND hash=?').get(pid,body.hash),'请选择本项目的回执',409);
   idle(pid);
   const live=await call(pid,{op:'receipt'});
   db.exec('BEGIN IMMEDIATE');
   try{
    again();unchanged(pid,p);idle(pid);
    check(acl.role(pid,who.name)==='owner','需要项目负责人权限',403);
    const reconciled=audit.settle(pid,body.hash,live);
    db.exec('COMMIT');
    return {...info(),reconciled}
   }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}
  }
  check(body.confirm===true,'需要明确确认');
  if(op==='sosSync'){
   const live=await inspect(pid,p,again);
   check(live.clean&&live.digest===body.digest,'预览已变化、存在锁定或本地改动，请重新核对',409);
   if(live.digest===p.sos?.digest)return {same:true,version:p.version};
   check(live.impacted.length>0,'无有效变更范围',409);
   const baseline={...basis(live),client:live.version,digest:live.digest};
   return save({kind:'sosSync',baseline,reason:body.reason,impacted:live.impacted})
  }
  check(op==='sosPublish'&&b.receiptPath&&b.dedicated===true,'未开放回执写入',403);
  await guard(pid,again);
  idle(pid);
  const origin=await call(pid,{op:'receipt'});
  let hash,receipt,attempt;
   db.exec('BEGIN IMMEDIATE');
   try{
   again();unchanged(pid,p);idle(pid);
   check(acl.role(pid,who.name)==='owner','需要项目负责人权限',403);
   const project=board.load(acl.visible(who.name).find(r=>r.pid===pid),who.name),s=project.state;
  check(s.gate?.approved&&P.gateValid(s,project)&&!P.blockers(s,project).length&&body.management===s.rev&&body.digest===p.sos.digest,'需要当前基线有效且已独立批准的阶段评审',409);
  const record={format:'chiprelay-sos-receipt/1',pid,engineering:p.version,management:s.rev,stage:s.profile.stage,baseline:p.sos.digest,reviewer:s.gate.reviewer,at:s.gate.at,results:project.mods.map(m=>({id:m.id,run:m.electrical?.runHash||'',status:m.code}))};
  receipt=JSON.stringify(record,null,2)+'\n';hash=sha(receipt);
  const prior=db.prepare('SELECT * FROM sos_publications WHERE pid=? AND hash=?').get(pid,hash);
  check(!body.retryHash||body.retryHash===hash,'审批或基线已改变，请重新核对',409);
  if(prior){
   const reconciled=audit.settle(pid,hash,origin);
   if(reconciled.status==='matched'){
    db.exec('COMMIT');return {...reconciled,same:true}
   }
   check(body.retryHash===hash,'上次回写尚未确认。请先只读核对，再确认重试',409)
  }else{
   check(!body.retryHash,'无法重试不存在的回执',409);
   audit.pin(pid,hash,origin)
  }
  const at=attempt=new Date().toISOString();
  const result=db.prepare("INSERT INTO sos_publications VALUES(?,?,?,?,'sending','') ON CONFLICT(pid,hash) DO UPDATE SET state='sending',actor=excluded.actor,at=excluded.at WHERE state='unknown' OR (state='sending' AND at<?)").run(pid,hash,who.name,at,new Date(Date.now()-900000).toISOString());
  check(result.changes===1,'回写状态已变化，请刷新',409);
   db.prepare('INSERT OR IGNORE INTO sos_receipt_content VALUES(?,?,?)').run(pid,hash,receipt);
   check(db.prepare('SELECT receipt FROM sos_receipt_content WHERE pid=? AND hash=?').get(pid,hash).receipt===receipt,'历史回执与审批摘要不一致',409);
   db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
  try{
   const output=await call(pid,{op:'publish',expected:p.sos.rows,receipt,origin});
   check(audit.compare(pid,hash,output).status==='matched','回执签入未能核对',409);
   const saved=db.prepare("UPDATE sos_publications SET state='verified',revision=? WHERE pid=? AND hash=? AND state='sending' AND at=?").run(output.rev,pid,hash,attempt);
   check(saved.changes===1,'回执状态已改变，请核对现场',409);
   again();return {revision:output.rev,hash}
  }catch(e){
   db.prepare("UPDATE sos_publications SET state='unknown' WHERE pid=? AND hash=? AND state='sending' AND at=?").run(pid,hash,attempt);
   throw e
  }
 }
 return {guard,flags,bound,action,idle}
}
module.exports={connect,invoke,readConfig,fingerprint,delta};
if(require.main===module){
 (async()=>{
  const [file,pid,op='version']=process.argv.slice(2);
  check(file&&['version','inspect','health'].includes(op),'用法 node sos/connector.cjs <配置文件> <项目编号> version|health|inspect');
  const cfg=readConfig(file);check(Object.hasOwn(cfg.projects,pid),'未指定已绑定的项目');
  const r=await invoke(cfg,cfg.projects[pid],{op});console.log(JSON.stringify(r,null,2));
  if(op==='inspect'&&!r.rows.every(x=>x.clean))process.exitCode=2;
   if(op==='health'&&(r.repository!=='verified'||r.workarea!=='located'))process.exitCode=3
 })().catch(e=>{console.error(e.message);process.exitCode=1})
}
