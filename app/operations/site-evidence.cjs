'use strict';
// Offline completeness check. It cannot validate the truth of the site declarations.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const version=require('../package.json').version;
const scopes=['identity','access','design','sos','eda','model','load','restore'];
const digest=buf=>createHash('sha256').update(buf).digest('hex');
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_.@-]{2,100}$/.test(x)&&!['sample','demo','tbd','example','unknown','none','placeholder'].includes(x.toLowerCase());
const finite=x=>Number.isFinite(x)&&x>=0;
function verify(input,now=Date.now()){
 const issues=[],fail=t=>issues.push(t);
 const filename=fs.realpathSync(input),dir=path.dirname(filename);
 const bytes=fs.readFileSync(filename),data=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('清单格式无效');
 if(data.schema!=='chiprelay-site/1'||data.version!==version||data.environment!=='customer-site'||data.simulated!==false||!id(data.site)||!id(data.project))fail('版本、部署环境、试点标识或真实环境声明不完整');
 const people=['sponsor','lead','designer','verifier'].map(k=>data.roles?.[k]);
 if(!people.every(id)||new Set(people.map(p=>String(p).toLowerCase())).size!==4)fail('需要四个不同的岗位账号代号');
 const targets=data.targets??{},actual=data.actual??{};
 for(const k of ['rtoMinutes','rpoMinutes','p95Ms','hours','users','projects']){
  const t=targets[k],v=actual[k],min=['users','projects','hours'].includes(k);
  if(!finite(t)||!finite(v)||((min||k==='p95Ms')&&(!t||!v))||(['users','projects'].includes(k)&&(!Number.isInteger(t)||!Number.isInteger(v)))||(min?v<t:v>t))fail(k+' 缺少实测值或未达到客户目标')
 }
 if(!id(actual.sourceHost)||!id(actual.restoreHost)||actual.sourceHost.toLowerCase()===actual.restoreHost.toLowerCase()||actual.restoredDigestMatches!==true)fail('缺异机恢复或恢复核对结果');
 const used=new Set(),files=new Set(),rows=data.evidence;
 if(!Array.isArray(rows)||rows.length!==scopes.length)fail('八类证据应各提供一次');
 const date=t=>typeof t==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(t)&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString().slice(0,10)===t.slice(0,10);
 for(const k of scopes){
  const entries=Array.isArray(rows)?rows.filter(r=>r?.scope===k):[],r=entries[0];
  if(entries.length!==1){fail(k+' 缺失或重复');continue}
  if(!id(r.by)||!id(r.reviewedBy)||!people.includes(r.by)||!people.includes(r.reviewedBy)||r.by===r.reviewedBy||r.pass!==true||r.simulated!==false||r.site!==data.site||r.project!==data.project||r.version!==version)fail(k+' 缺少独立复核、范围不一致或结果不合格');
  if(!date(r.at)||!date(r.expires)||Date.parse(r.at)>now||Date.parse(r.expires)<=now)fail(k+' 时间无效、尚未执行或证据已过期');
  try{
   if(typeof r.file!=='string'||!r.file.startsWith('evidence/')||/[\\:\x00-\x1f]/.test(r.file))throw Error();
   let file=dir;
   for(const part of r.file.split('/')){
    if(!part||part==='.'||part==='..'||/[ .]$/.test(part))throw Error();
    file=path.join(file,part);
    if(fs.lstatSync(file).isSymbolicLink())throw Error()
   }
   const absolute=fs.realpathSync(file),rel=path.relative(dir,absolute),info=fs.statSync(absolute);
   if(!rel.startsWith('evidence'+path.sep)||!info.isFile()||!info.size||info.size>67108864||files.has(absolute))throw Error();
   const h=digest(fs.readFileSync(absolute));
   if(h!==r.sha256||used.has(h))throw Error();
   files.add(absolute);used.add(h)
  }catch{fail(k+' 文件缺失、越界、重复或摘要不匹配')}
 }
 return {schema:'chiprelay-site-review/1',version,checkedAt:new Date(now).toISOString(),inputDigest:digest(bytes),scopeCount:scopes.length,checkedFiles:used.size,complete:!issues.length,issues,notice:'仅核对现场声明和材料完整性。真实性、客户阈值和生产放行须由企业验收人确认。'}
}
if(require.main===module){
 try{
  const args=process.argv.slice(2);
  if(![1,2].includes(args.length))throw Error();
  const result=verify(args[0]),json=JSON.stringify(result,null,2)+'\n';
  if(args[1])fs.writeFileSync(args[1],json,{flag:'wx'});
  process.stdout.write(json);if(!result.complete)process.exitCode=2
 }catch{console.error('无法读取现场清单或写入新报告。用法 node operations/site-evidence.cjs 现场清单.json [新报告.json]');process.exitCode=1}
}
module.exports={verify,scopes};
