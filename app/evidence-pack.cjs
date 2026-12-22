'use strict';
// Post-processing hooks only. No shell execution, remote access or directory traversal.
const fs=require('node:fs'),path=require('node:path'),{isDeepStrictEqual:same}=require('node:util');
const L=require('./intake-lib.cjs'),I=require('./intake'),check=I.requireOK;
function read(root,name,max=64000000){
 const base=fs.realpathSync(root),file=path.resolve(base,name);
 check(file.startsWith(base+path.sep)||path.dirname(file)===base,'路径超出工作目录');
 let p=base;
 for(const part of name.split('/')){
  p=path.join(p,part);check(!fs.lstatSync(p).isSymbolicLink(),'不能采集链接文件');
 }
 check(fs.realpathSync(file)===file,'请核对文件路径和大小写');
 const st=fs.statSync(file);
 check(st.isFile()&&st.size>0&&st.size<=max,'文件非普通文件、为空或超过上限');
 const data=fs.readFileSync(file);
 check(data.length===st.size&&fs.statSync(file).mtimeMs===st.mtimeMs,'采集期间文件发生变化');
 return data
}
function fingerprint(spec,root){
 return Object.fromEntries(L.paths(spec).map(n=>[n,L.sha(read(root,n))]))
}
function prepare(template,root){
 return L.validate({...template,inputs:fingerprint(template,root)}).spec
}
function ensure(v,root){
 check(v?.approved&&v.hash===L.validate(v.spec).hash&&/^[a-f0-9]{64}$/.test(v.ticket),'请使用独立批准后下载的采集单');
 check(same(v.spec.inputs,fingerprint(v.spec,root)),'网表、模型、版图或测试台与冻结版本不一致')
}
function begin(v,root,run){
 ensure(v,root);check(L.idOK(run),'批次标识只允许字母、数字、短横线和下划线，最多 64 字');
 for(const j of v.spec.jobs)check(!fs.existsSync(path.resolve(root,j.log)),'运行前日志目录须为空，请保留历史数据并使用新工作目录');
 return {format:'chiprelay-start/1',plan:v.hash,ticket:v.ticket,run,inputs:v.spec.inputs}
}
function verifyStart(v,root,t){
 ensure(v,root);
 check(t.format==='chiprelay-start/1'&&t.plan===v.hash&&t.ticket===v.ticket&&L.idOK(t.run)&&same(t.inputs,v.spec.inputs),'运行起点与采集单不匹配')
}
function finish(v,root,t,n,exit){
 verifyStart(v,root,t);
 const j=v.spec.jobs[Number(n)-1];check(j&&/^[1-9]\d*$/.test(String(n))&&/^-?\d+$/.test(String(exit))&&Number.isSafeInteger(Number(exit)),'请填从 1 开始的工况序号及真实退出码');
 const buf=read(root,j.log,8000000);
 return {run:t.run,ticket:v.ticket,case:j.name,exit:Number(exit),log:j.log,hash:L.sha(buf)}
}
function collect(v,root,t,receipts){
 verifyStart(v,root,t);
 const records=[];let total=0;
 for(const j of v.spec.jobs){
  const entry=receipts.get(j.name);if(!entry)continue;
  check(entry.log===j.log&&entry.case===j.name&&entry.ticket===v.ticket&&entry.run===t.run,'结束记录工况或批次错配');
  const data=read(root,j.log,8000000);total+=data.length;
  check(total<=24000000&&entry.hash===L.sha(data),'日志已更改或累计超过 24 MB');
  records.push({...entry,data:data.toString('base64')})
 }
 check(records.length===receipts.size,'包含计划外的工况');
 const b={format:'chiprelay-output/1',run:t.run,ticket:t.ticket,plan:v.hash,inputs:t.inputs,records};
 return {bundle:b,result:L.analyze(v,b)}
}
function main([cmd,file,root,dir,x,y]){
 const json=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\ufeff/,''));
 const out=(f,o)=>fs.writeFileSync(f,JSON.stringify(o,null,2)+'\n',{flag:'wx',mode:0o600});
 const v=json(file);
 if(cmd==='prepare'){out(dir,prepare(v,root));return}
 if(cmd==='begin'){
  const t=begin(v,root,x);fs.mkdirSync(dir,{mode:0o700});out(path.join(dir,'start.json'),t);return
 }
 const t=json(path.join(dir,'start.json'));
 if(cmd==='finish'){const r=finish(v,root,t,x,y);out(path.join(dir,'case-'+x+'.json'),r);return}
 check(cmd==='collect','支持 prepare、begin、finish、collect');
 const receipts=new Map();
 for(const name of fs.readdirSync(dir)){
  if(name==='start.json')continue;
  const index=name.match(/^case-([1-9]\d*)\.json$/);
  check(index,'批次记录目录存在多余文件');
  const r=JSON.parse(read(dir,name,20000).toString('utf8'));
  check(!receipts.has(r.case)&&v.spec.jobs[+index[1]-1]?.name===r.case,'工况记录重复或错配');receipts.set(r.case,r)
 }
 const {bundle,result:r}=collect(v,root,t,receipts);
 out(x,bundle);
 console.log(JSON.stringify({run:r.run,executed:r.executed,cases:r.cases.length,expected:r.total,valid:r.valid,pass:r.pass,failed:r.failed,complete:r.complete,worst:r.worst},null,2));
 if(!r.complete)process.exitCode=2;else if(r.failed)process.exitCode=3
}
module.exports={prepare,begin,finish,collect};
if(require.main===module)try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
