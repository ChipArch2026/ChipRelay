'use strict';
// ChipSkills 1.0 file exchange. Only data is read, including in the team service.
const RelayBridge=(()=>{
 const node=typeof module!=='undefined',M=node?require('./measure.js'):RelayMeasure;
 const zip=node?require('./fflate.js'):fflate;
 const need=(v,msg)=>{if(!v)throw Error(msg)};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const units={gain_db:'dB',ugbw_mhz:'MHz',pm_deg:'°',overshoot_pct:'%',window_err_pct:'%',power_uw:'µW',bias_err_mv:'mV'};
 const safe=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=90&&!s.includes('\0');
 function inspect(w){
  need(w?.format==='chipskills/1'&&safe(w.title)&&typeof w.description==='string'&&typeof w.version==='string'&&Array.isArray(w.nodes)&&Array.isArray(w.edges)&&w.nodes.length<=100&&JSON.stringify(w).length<=500000,'请选择 ChipSkills 1.0 工作流 JSON（最多 50 万字符）');
  need(!w.relay,'请选择原始工作流，不能用已下发的任务再次派发');
  const byId=new Map(w.nodes.map(n=>[n.id,n])),path=[];
  let n=w.nodes.find(x=>x.type==='input');
  need(n&&byId.size===w.nodes.length&&w.edges.length===w.nodes.length-1,'仅支持单路输入到报告的对照工作流');
  while(n){
   need(!path.includes(n)&&/^[a-zA-Z]\w{0,47}$/.test(n.id)&&n.config&&safe(n.name),'请检查节点名称、编号或环路');
   path.push(n);
   if(n.type==='report')break;
   const edges=w.edges.filter(e=>e.from===n.id&&e.port==='next');
   need(edges.length===1,'请使用线性对照工作流');
   n=byId.get(edges[0].to);
  }
  need(n?.type==='report'&&path.length===w.nodes.length&&path.slice(1,-1).every(n=>['bench','skill'].includes(n.type)),'请选择由输入、可选 Skill、对照实验和报告组成的工作流');
  const input=M.rowsFrom(path[0].config.rows);
  need(input.length===1,'每轮仅支持一组设计输入');
  const rounds=path.filter(n=>n.type==='bench');
  need(rounds.length===2&&!rounds[0].config.source&&rounds[1].config.source===rounds[0].id&&rounds[0].name!==rounds[1].name,'需一轮基线和一轮共用计划的复测，两轮名称应不同');
  const [{plan,cases,rules},second]=rounds.map(n=>M.read(w,n,M));
  need(cases.every(c=>safe(c.label))&&cases.length*rules.length<=800&&new Set(rules.map(r=>r.name)).size===rules.length,'工况名请去掉首尾空格，指标仅支持单侧门限，每轮最多 800 项');
  const count=cases.length*plan.analyses.length*2;
  need(count<=250&&second.source.id===rounds[0].id,'每个工作流最多 250 次分析');
  return {path,rounds,plan,cases,rules,count};
 }
 async function draft(w){
  const {plan,cases,rules,count}=inspect(w);
  const data=new TextEncoder().encode(JSON.stringify(plan));
  const origin=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
  return {origin,cases:cases.map(x=>x.label),metrics:rules.map(x=>({key:x.name,op:x.op,limit:x.bound,unit:Object.hasOwn(units,x.name)?units[x.name]:''})),count};
 }
 function match(spec,w,origin){
  const form=inspect(w),{plan,cases,rules}=form;
  need(spec.origin&&origin===spec.origin,'计划摘要不同。请从原工作流读取规格，核对后冻结新版本。');
  if(node)need(require('node:crypto').hash('sha256',JSON.stringify(plan))===origin,'工作流与冻结的计划摘要不符');
  need(cases.length===spec.cases.length&&cases.every(t=>spec.cases.includes(t.label))&&rules.length===spec.metrics.length,'工况或指标数量与规格不符');
  for(const rule of rules){
   const k=spec.metrics.find(x=>x.key===rule.name);
   need(k&&k.op===rule.op&&k.limit===rule.bound,'冻结门限不符 · '+rule.name);
   need(!Object.hasOwn(units,k.key)||units[k.key]===k.unit,'单位不符 · '+k.key+' 需使用 '+units[k.key]);
  }
  return form;
 }
 function outbound(job){
  const {n,uid,binding,owner,revision,body,origin,flow}=job;
  return {...flow,title:'[Relay #'+n+'] '+flow.title,
   description:'ChipRelay #'+n+' · '+revision+' · '+owner+'\n'+body+'\n\n'+flow.description,
   relay:{format:'chiprelay-order/1',uid,n,binding,revision,origin}};
 }
 function decode(data){
  need(typeof data==='string'&&data.length<=4000000,'记录包超过 3 MB');
  const raw=Uint8Array.from(atob(data),x=>x.charCodeAt(0));
  need(raw.length>20&&raw.length<=3000000,'请选择完整的 ChipSkills 导出记录 ZIP（最多 3 MB）');
  return raw;
 }
 function unpack(data){
  const seen=new Set(),raw=decode(data);let size=0,files;
  try{
   files=zip.unzipSync(raw,{filter:e=>{
    need(!seen.has(e.name)&&seen.size<650&&(size+=e.originalSize)<=16000000&&e.originalSize<=12000000,'文件重复或解压后超过限制');
    seen.add(e.name);
    return /^(record\.json|workflow\.json|checks\.csv|raw\/[1-9]\d{0,2}\.(cir|log))$/.test(e.name);
   }});
  }catch{throw Error('无法读取 ZIP，文件损坏、条目重复或展开后超过 16 MB')}
  const read=n=>{
   need(Object.hasOwn(files,n),'记录包缺少 '+n);
   return new TextDecoder('utf-8',{fatal:true}).decode(files[n]);
  };
  const record=JSON.parse(read('record.json')),csv=read('checks.csv');
  need(same(record.flow,JSON.parse(read('workflow.json'))),'记录与工作流文件不一致');
  need(record.partial===false&&!record.error&&Array.isArray(record.raw)&&record.raw.length<=250&&record.raw.length>0,'运行中断或缺少原始记录，请完整执行后再导出');
  need(Object.keys(files).length===3+record.raw.length*2,'原始网表或日志数量不符');
  record.raw.forEach((v,i)=>{
   const base='raw/'+(i+1);
   need(v.input===read(base+'.cir')&&v.log===read(base+'.log'),base+' 的网表或日志与记录不一致');
  });
  return {record,csv};
 }
 function verify(spec,job,data,parse){
  const {record:r,csv}=unpack(data),{cases,rounds,plan,rules,count,path}=match(spec,job.flow,job.origin);
  need(r.flow?.relay?.uid===job.uid&&same(r.flow,outbound(job)),'工作流或派单编号不符，请运行本次下载的 JSON');
  need(r.raw.length===count&&r.experiments?.length===2&&r.results?.length===1&&same(r.results[0].experiments,r.experiments),'缺少完整的两轮实验或最终报告与实验记录不一致');
  need(r.trace?.length===path.length&&path.every((n,i)=>r.trace[i].id===n.id&&r.trace[i].step===i+1&&r.trace[i].state==='done'),'流程节点未全部执行完成');
  const rows=parse(csv);
  need(rows.length===rules.length*cases.length*2,'检查表缺测、重复或多出计划外记录');
  let trial=0,idx=0;
  const summary=rounds.map((n,i)=>{
   const e=r.experiments[i],step=path.indexOf(n)+1;
   need(e.node===n.id&&e.planId===rounds[0].id&&e.planHash===job.origin&&e.name===n.name&&e.expected===cases.length&&e.tests?.length===cases.length&&e.checks===rules.length,'轮次、计划或覆盖范围不一致');
   const bind=JSON.parse(n.config.bind),params=e.params,fields=r.trace[step-1].before;
   need(fields?.length===1&&Object.keys(params).length===Object.keys(plan.domain).length&&Object.entries(plan.domain).every(([k,vs])=>vs.includes(params[k])&&fields[0][bind[k]]===params[k]),'设计参数与输入或允许范围不一致');
   if(i&&plan.singleChange)need(Object.keys(params).filter(k=>r.experiments[0].params[k]!==params[k]).length===1,'复测未遵循单变量变更要求');
   let passed=0;
   cases.forEach(({label,params:conditions},j)=>{
    const t=e.tests[j],data={},sources=[];
    need(t.label===label&&same(t.conditions,conditions)&&t.checks?.length===rules.length,'工况、输入条件或指标数量不符 · '+label);
    for(const a of plan.analyses){
     const deck=M.deck(a,{...conditions,...params}),rec=r.raw[trial++];
     sources.push(trial);
     need(rec.trial===trial&&rec.engine==='ngspice'&&rec.node===n.id&&rec.label===label&&rec.step===step&&rec.input===deck.text,'网表或运行编号不符 · raw/'+trial+'.cir');
     const v=M.extract(rec.log,deck.names);
     need(same(v,rec.measures)&&Object.keys(v).every(k=>!Object.hasOwn(data,k)),'原始日志与测量不符或重名 · raw/'+trial+'.log');
     Object.assign(data,v);
    }
    if(plan.formulas.trim())Object.assign(data,M.assignments(plan.formulas,{...params,...conditions,...data}));
    need(same(t.sources,sources)&&same(data,t.data),'日志索引或复算结果不符 · '+label);
    let ok=true;
    rules.forEach(({name,op,bound},k)=>{
     const v=data[name],delta=(v-bound)*(op==='>='?1:-1),c=t.checks[k],x=rows[idx++];
     need(Number.isFinite(v)&&Number.isFinite(delta)&&c.name===name&&c.label===label&&c.op===op&&c.bound===bound&&c.value===v&&c.delta===delta,'逐项复算不符 · '+label+' / '+name);
     need(x['轮次']===n.name&&x['工况']===label&&x['指标']===name&&x['条件']===op&&x['限值']===String(bound)&&x['实测']===String(v)&&x['裕量']===String(delta)&&x['结论']===(delta>=0?'通过':'未过')&&x['日志']===sources.join(' / ')&&x['计划摘要']===job.origin,'checks.csv 与原始证据不符 · '+label+' / '+name);
     if(delta<0)ok=false;
    });
    need(t.verdict===ok,'工况判定不符 · '+label);
    if(ok)passed++;
   });
   need(e.passed===passed,'工况统计不符');
   return {round:n.name,params};
  });
  return {summary,csv,count,runAt:String(r.time||'').slice(0,80)};
 }
 return {inspect,draft,match,outbound,decode,unpack,verify};
})();
if(typeof module!=='undefined')module.exports=RelayBridge;
