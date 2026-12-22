'use strict';
const {hash}=require('node:crypto'),{isDeepStrictEqual:same}=require('node:util');
const I=require('./intake');
const check=I.requireOK,sha=b=>hash('sha256',b),digest=x=>sha(JSON.stringify(x));
const pathOK=x=>typeof x==='string'&&x.length<=160&&/^[\p{L}\p{N}_. -]+(?:\/[\p{L}\p{N}_. -]+)*$/u.test(x)&&x.split('/').every(y=>y.trim()===y&&!y.startsWith('.')&&!y.endsWith('.')&&!/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(y));
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const idOK=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(s);
function template(s,p,m,plan){
 return {format:'chiprelay-inputs/1',binding:I.sig(s,p,m),contract:s.contracts[m.id].fields,mode:'ngspice',stage:'pre',tool:'',design:['design/netlist.sp'],models:['models/active.lib'],physical:[],
  jobs:plan.cases.map((name,i)=>({name,bench:'bench/case-'+(i+1)+'.cir',log:'logs/case-'+(i+1)+'.log'})),
  metrics:plan.metrics.map((k,i)=>({...k,alias:/^[A-Za-z_][A-Za-z0-9_.]*$/.test(k.key)?k.key:'m'+(i+1),rawUnit:({ms:'s',us:'s','µs':'s','μs':'s',ns:'s',ps:'s',fs:'s',mV:'V',uV:'V','µV':'V',mA:'A',uA:'A','µA':'A',mW:'W',uW:'W','µW':'W',pF:'F',fF:'F',MHz:'Hz',GHz:'Hz',kHz:'Hz'})[k.unit]||k.unit}))}
}
function paths(spec){
 check(Array.isArray(spec.design)&&spec.design.length&&Array.isArray(spec.models)&&Array.isArray(spec.physical)&&Array.isArray(spec.jobs)&&spec.jobs.length&&spec.jobs.length<=4096,'缺少网表、模型声明或工况清单');
 check(spec.stage==='pre'&&!spec.physical.length||spec.stage==='post'&&new Set(spec.physical).size>=3&&spec.corner?.trim(),'后仿须列出版图、提取规则、提取网表及寄生角');
 check(spec.models.length||typeof spec.noModels==='string'&&spec.noModels.trim(),'无外部模型时请注明 noModels 依据');
 const a=[...spec.design,...spec.models,...spec.physical,...spec.jobs.map(j=>j.bench)],logs=spec.jobs.map(j=>j.log);
 check(a.length<=6000&&[...a,...logs].every(pathOK),'仅支持工作目录内规范相对路径');
 const n=new Set(a),all=[...n,...logs];check(new Set(all.map(k=>k.toLowerCase())).size===all.length,'日志路径重复或与输入路径冲突');
 return [...n].sort()
}
function validate(spec,base){
 check(spec?.format==='chiprelay-inputs/1'&&['json','ngspice'].includes(spec.mode)&&typeof spec.tool==='string'&&spec.tool.trim()&&spec.tool.length<=150,'请注明仿真器版本及采集格式');
 check(Buffer.byteLength(JSON.stringify(spec))<=4000000,'采集方案过大');
 const list=paths(spec);
 check(list.length===Object.keys(spec.inputs||{}).length&&list.every(n=>hex(spec.inputs[n])),'输入清单缺少有效文件摘要');
 check(new Set(spec.jobs.map(j=>j.name)).size===spec.jobs.length&&spec.jobs.every(j=>j.name&&j.name.length<=90),'工况缺失或重复');
 check(Array.isArray(spec.metrics)&&spec.metrics.length&&spec.metrics.length<=40&&spec.jobs.length*spec.metrics.length<=50000,'采集矩阵大小无效');
 const used=new Set();
 for(const k of spec.metrics){
  check(typeof k.alias==='string'&&/^[a-z_][\w.]{0,62}$/i.test(k.alias)&&!used.has(k.alias.toLowerCase()),'测量名无效或重复');used.add(k.alias.toLowerCase());
  check(typeof k.rawUnit==='string'&&k.rawUnit.trim()&&k.rawUnit.length<=24&&typeof k.unit==='string'&&Number.isFinite(k.limit)&&['<=','>='].includes(k.op),'单位或限值无效');I.factor(k.rawUnit,k.unit)
 }
 if(base){
  check(same(spec.binding,base.binding)&&same(spec.contract,base.contract),'设计、基线或验收计划已变化',409);
  check(same(base.jobs.map(x=>x.name),spec.jobs.map(x=>x.name))&&same(base.metrics.map(({alias,rawUnit,...x})=>x),spec.metrics.map(({alias,rawUnit,...x})=>x)),'工况、指标或限值偏离冻结计划',409)
 }
 return {spec,hash:digest(spec)}
}
function analyze(v,b){
 check(v?.approved&&v.hash===digest(v.spec)&&hex(v.ticket),'采集方案未批准或摘要失效',409);
 check(b?.format==='chiprelay-output/1'&&idOK(b.run)&&b.ticket===v.ticket&&b.plan===v.hash&&same(b.inputs,v.spec.inputs),'采集批次、方案或输入指纹不符',409);
 check(Array.isArray(b.records)&&b.records.length<=v.spec.jobs.length,'工况数量异常');
 const jobs=new Map(v.spec.jobs.map(j=>[j.name,j])),seen=new Set(),rows=new Map();
 let bytes=0;
 for(const r of b.records){
  const j=jobs.get(r.case);
  check(j&&!rows.has(j.name)&&j.log===r.log&&r.run===b.run&&r.ticket===v.ticket,'工况重复、错配或混用批次',409);
  check(Number.isSafeInteger(r.exit)&&typeof r.data==='string'&&hex(r.hash),'缺执行状态或日志摘要');
  const buf=Buffer.from(r.data,'base64');bytes+=buf.length;
  check(buf.length>0&&buf.length<=8000000&&bytes<=24000000&&buf.toString('base64')===r.data&&sha(buf)===r.hash,'原始日志为空、超限或摘要不符',409);
  check(!seen.has(r.hash),'不同工况重复使用相同原始日志',409);seen.add(r.hash);
  rows.set(j.name,{hash:r.hash,exit:r.exit,text:new TextDecoder('utf-8',{fatal:true}).decode(buf)})
 }
 return I.evaluate(v.spec,b.run,rows,v.ticket)
}
function csv(v,result){
 const q=x=>'"'+String(x).replaceAll('"','""')+'"';
 return [['绑定版本','工况','指标','单位','实测','执行状态','来源'],...result.rows.map(r=>[v.spec.binding[3],r.case,r.key,r.unit,r.value,'OK','采集 '+result.run+' / '+r.hash+' #'+r.line])].map(r=>r.map(q).join(',')).join('\r\n')
}
function action(v,b,r){
 check(r.complete,'证据不完整，不能写入工程',409);
 const intake={plan:v.hash,rev:v.rev,run:b.run,digest:digest(b),ticket:v.ticket};
 return {kind:'run',id:v.spec.binding[1],binding:v.spec.binding[3],file:'原始日志 · '+b.run,revision:'采集 F'+v.rev+' · '+v.spec.tool.slice(0,105)+' · C'+v.spec.binding[4],csv:csv(v,r),intake}
}
function audit(db,pid,n,a,actor){
 const row=db.prepare('SELECT * FROM intake_runs WHERE pid=? AND seq=?').get(pid,n);
 check(row&&row.actor===actor&&row.mid===a.id,'采集归属或执行人不一致');
 const s=JSON.parse(db.prepare('SELECT data FROM management WHERE pid=?').get(pid).data);
 const v=I.versions(s,a.id).find(z=>z.ticket===a.intake.ticket);
 const b=JSON.parse(row.raw),r=analyze(v,b);
 check(row.batch===b.run&&same(a,action(v,b,r)),'归档读数与原始证据不符');
 return b
}
module.exports={validate,template,sha,digest,paths,analyze,action,audit,idOK};
