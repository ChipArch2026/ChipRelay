'use strict';
// Deterministic experiment contract shared by the offline client and team service.
const RelayStudy=(()=>{
 const M=typeof module==='undefined'?RelayMeasure:require('./measure.js');
 const need=(v,m)=>{if(!v)throw Error(m)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const finite=Number.isFinite,object=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
 function fields(o,names){
  need(object(o)&&Object.keys(o).every(k=>names.split(' ').includes(k)),'字段不匹配，请从模板开始')
 }
 const key=k=>typeof k==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(k)&&!(k in Object.prototype)&&k!=='label';
 const id=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),n=>n.toString(16).padStart(2,'0')).join('');
 function expand(axes,max){
  need(object(axes)&&Object.keys(axes).length<=12,'变量或工况轴超过 12 个');
  let all=[{}];
  for(const [k,a] of Object.entries(axes)){
   need(key(k)&&k!=='relay_value'&&Array.isArray(a)&&a.length&&a.every(finite)&&a.length===new Set(a).size,'参数名或数值无效、为空或重复 '+k);
   need(all.length*a.length<=max,'组合数超限，最多 '+max);
   all=all.flatMap(row=>a.map(v=>({...row,[k]:v})))
  }
  return all
 }
 const label=o=>Object.entries(o).map(([k,v])=>k+'='+v).join(' ')||'nominal';
 const better=(m,v,b)=>(m.op==='>='?1:-1)*(v-b);
 function compile(plan){
  fields(plan,'format name revision variables conditions analyses metrics objective rounds');
  need(plan.format==='relay-study/1'&&[plan.name,plan.revision].every(n=>typeof n==='string'&&n.trim()&&n.length<=36&&!/[\r\n\0]/.test(n)),'请填写实验名、设计版本和正确的格式');
  const options=expand(plan.variables,1024),cases=expand(plan.conditions,4096);
  need(Number.isInteger(plan.rounds)&&plan.rounds>0&&plan.rounds<=Math.min(64,options.length),'轮数应为 1–64 且不超过候选数');
  need(Array.isArray(plan.analyses)&&plan.analyses.length&&plan.analyses.length<=6&&Array.isArray(plan.metrics)&&plan.metrics.length&&plan.metrics.length<=32,'需要 1–6 个分析和 1–32 项指标');
  need(cases.length*plan.rounds*plan.analyses.length<=20000&&cases.length*plan.metrics.length<=50000,'计划过大，请按阶段拆分');
  const vars=[...Object.keys(plan.variables),...Object.keys(plan.conditions)],names=new Set(),unique=new Set();
  need(new Set(vars.map(k=>k.toLowerCase())).size===vars.length,'工况与设计变量重名');
  for(const a of plan.analyses){
   fields(a,'net analysis measures');need([a.net,a.analysis,a.measures].every(v=>typeof v==='string'&&v.trim()&&v.length<100000&&!/[\x00\x60;$]/.test(v)),'请检查网表、分析和测量语句');
   const probe=M.deck(a,{...options[0],...cases[0]});
   for(const n of probe.names){need(!names.has(n)&&!vars.includes(n)&&n!=='relay_value','测量字段冲突 '+n);names.add(n)}
  }
  for(const k of vars)need(plan.analyses.some(a=>a.net.includes('{{'+k+'}}')||a.analysis.includes('{{'+k+'}}')),'未使用的变量 '+k);
  for(const m of plan.metrics){
   fields(m,'key formula unit op limit target');
   need(key(m.key)&&!unique.has(m.key)&&['>=','<='].includes(m.op)&&finite(m.limit)&&typeof m.unit==='string'&&m.unit.trim()&&!/^[\s]*[=+@-]|[\r\n\0]/.test(m.unit)&&m.unit.length<=20&&typeof m.formula==='string'&&m.formula.length<=300,'指标标识、单位或门限不正确');
   if('target'in m)need(finite(m.target)&&better(m,m.target,m.limit)>=0,'优化目标不能比硬门限宽松');
   need(!/[\r\n]/.test(m.formula)&&(m.formula.match(/[A-Za-z]\w*/g)||[]).some(k=>names.has(k)),'公式必须引用实际测量值 '+m.key);unique.add(m.key);
   try{M.assignments('relay_value = '+m.formula,Object.fromEntries([...names,...vars].map(n=>[n,1.233])))}catch(e){if(!e.message.includes('非有限'))throw e}
  }
  need(unique.has(plan.objective),'优先指标不在规格中');
  return {plan,cases,options,total:cases.length*plan.analyses.length,engine:'ngspice-46-wasm/relay-study-1'}
 }
 function decks(c,option,i){
  const args={...c.options[option],...c.cases[i]};
  return c.plan.analyses.map(a=>M.deck(a,args))
 }
 function measure(c,option,i,logs){
  const ds=decks(c,option,i),scope={...c.options[option],...c.cases[i]};
  need(Array.isArray(logs)&&logs.length===ds.length,'分析数量与计划不符');
  ds.forEach((d,j)=>{
   need(typeof logs[j]==='string'&&logs[j].length<=120000,'日志缺失或过大');
   Object.assign(scope,M.extract(logs[j],d.names))
  });
  return c.plan.metrics.map(m=>M.assignments('relay_value = '+m.formula,scope).relay_value)
 }
 function grade(metrics,cases,rows,objective){
  need(rows.length===cases.length&&rows.every(r=>r.length===metrics.length&&r.every(finite)),'未完成全部测量');
  const worst=metrics.map((m,j)=>{
   let index=0,failed=0,missed=0;
   for(const [i,r]of rows.entries()){
    if(better(m,r[j],rows[index][j])<0)index=i;
    if(better(m,r[j],m.limit)<0)failed++;
    if('target'in m&&better(m,r[j],m.target)<0)missed++
   }
   const value=rows[index][j],margin=better(m,value,m.limit);
   need(finite(margin),'指标超出数值范围');
   return {...m,value,index,case:label(cases[index]),margin,failed,missed}
  });
  const failures=worst.reduce((n,x)=>n+x.failed,0),misses=worst.reduce((n,x)=>n+x.missed,0);
  const passed=rows.filter(row=>metrics.every((m,i)=>better(m,row[i],m.limit)>=0)).length;
  const primary=worst.find(w=>w.key===objective);
  need(primary,'未知目标');
  const score=better(primary,primary.value,primary.limit);
  return {worst,failures,misses,passed,score,ok:!failures&&!misses}
 }
 const rank=(a,b)=>a.failures-b.failures||a.misses-b.misses||b.score-a.score||a.option-b.option;
 function shortlist(c,done){
  const left=c.options.map((v,i)=>i).filter(i=>!done.some(r=>r.option===i));
  if(!done.length)return [0];
  const best=done.slice().sort(rank)[0].option;
  const dist=(a,b)=>Object.keys(c.plan.variables).reduce((n,k)=>{
   const v=c.plan.variables[k];return n+Math.abs(v.indexOf(c.options[a][k])-v.indexOf(c.options[b][k]))/v.length
  },0);
  const near=left.slice().sort((a,b)=>dist(a,best)-dist(b,best));
  const far=left.slice().sort((a,b)=>dist(b,best)-dist(a,best));
  return [...new Set([near[0],far[0],...near].filter(i=>i!=null))].slice(0,8)
 }
 function prompt(c,done,allowed){
  return '只返回 JSON {"choice":整数编号}。从 candidates 选择下一次实验，先满足所有硬门限和额外目标，再改善 priority 的最差值。禁止生成测量值。\\n'+JSON.stringify({priority:c.plan.objective,history:done.slice(-4).map(r=>({settings:c.options[r.option],passed:r.passed,worst:r.worst.map(({formula,...m})=>m)})),candidates:allowed.map(i=>({choice:i,settings:c.options[i]}))})
 }
 async function create(plan,binding){
  const c=compile(plan);return {format:'relay-record/1',plan,binding,digest:await id([binding,plan,c.engine]),rounds:[]}
 }
 async function append(c,record,r,logs){
  const index=r.samples.length;need(index<c.cases.length,'本轮已结束');
  const values=measure(c,r.option,index,logs);
  const hash=await id([record.digest,r.option,index,logs]);
  r.samples.push({index,logs,hash});return values
 }
 async function review(record,binding){
  need(typeof binding==='string'&&/^[\w-]{1,48}@\d+$/.test(binding),'需要明确的项目和版本');
  fields(record,'format plan binding digest rounds');
  need(record?.format==='relay-record/1'&&record.binding===binding,'实验属于不同的项目版本');
  const c=compile(record.plan);
  need(record.digest===await id([binding,c.plan,c.engine]),'计划或环境已变更');
  need(Array.isArray(record.rounds)&&record.rounds.length<=c.plan.rounds,'实验轮次不符');
  const done=[];let partial=null;
  for(const [j,r]of record.rounds.entries()){
   fields(r,r.via==='model'?'option via samples model basis':'option via samples');
   const options=shortlist(c,done);
   need(!partial&&options.includes(r.option)&&Array.isArray(r.samples)&&r.samples.length<=c.cases.length,'轮次重复、选点越界或上一轮不完整');
   if(j===0)need(r.via==='baseline','基线异常');
   else if(r.via==='rules')need(r.option===options[0],'规则选择不匹配');
   else need(r.via==='model'&&typeof r.model==='string'&&r.model.length>0&&r.basis===await id(prompt(c,done,options)),'模型依据不符');
   const rows=[];
   for(const [i,s]of r.samples.entries()){
    fields(s,'index hash logs');
    need(s.index===i&&s.hash===await id([record.digest,r.option,i,s.logs]),'日志或工况摘要已变更');
    rows.push(measure(c,r.option,i,s.logs))
   }
   if(rows.length<c.cases.length){partial=r;continue}
   done.push({option:r.option,via:r.via,rows,...grade(c.plan.metrics,c.cases,rows,c.plan.objective)})
  }
  const finished=done.length===c.plan.rounds;
  return {c,done,partial,finished,best:finished?done.filter(x=>x.ok).sort(rank)[0]:null}
 }
 async function run(record,{simulate,choose,signal,save=async()=>{},tick=()=>{}}){
  const {c,done}=await review(record,record.binding);
  while(done.length<c.plan.rounds){
   signal.throwIfAborted();
   const options=shortlist(c,done);
   let r=record.rounds[done.length];
   if(!r){
    const decision=done.length&&choose?await choose(prompt(c,done,options),options):null;
    signal.throwIfAborted();
    if(decision)need(options.includes(decision.choice)&&typeof decision.model==='string'&&decision.model,'模型未选择有效编号');
    r={option:decision?decision.choice:options[0],via:decision?'model':done.length?'rules':'baseline',samples:[]};
    if(decision)Object.assign(r,{model:decision.model,basis:await id(prompt(c,done,options))});
    record.rounds.push(r);await save(record)
   }
   for(let i=r.samples.length;i<c.cases.length;i++){
    const logs=[];
    for(const [n,d]of decks(c,r.option,i).entries()){
     signal.throwIfAborted();tick(done.length,i,n);logs.push(await simulate(d.text,signal))
    }
    signal.throwIfAborted();await append(c,record,r,logs);await save(record)
   }
   const rows=r.samples.map((s,i)=>measure(c,r.option,i,s.logs));
   done.push({option:r.option,via:r.via,rows,...grade(c.plan.metrics,c.cases,rows,c.plan.objective)})
  }
  return review(record,record.binding)
 }
 function simulate(deck,signal){
  signal.throwIfAborted();
  const bytes=fflate.gunzipSync(Uint8Array.from(atob(RelayEngine.worker),x=>x.charCodeAt(0)));
  const url=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
  return new Promise((resolve,reject)=>{
   const worker=new Worker(url);let closed=false;
   const cancel=()=>finish(Error('已停止，保留完整工况'));
   const timeout=setTimeout(()=>finish(Error('单次仿真超过 45 秒')),45000);
   function finish(err,value){
    if(closed)return;closed=true;clearTimeout(timeout);signal.removeEventListener('abort',cancel);
    worker.terminate();URL.revokeObjectURL(url);if(err)reject(err);else resolve(value)
   }
   signal.addEventListener('abort',cancel,{once:true});
   worker.onerror=e=>finish(Error(e.message||'仿真器启动失败'));
   worker.onmessage=({data})=>data.error?finish(Error(data.error)):finish(null,data.log);
   worker.postMessage(deck)
  })
 }
 // Rebuild the design matrix directly from every measured log on journal replay.
 function matrix(record,binding){
  const c=compile(record.plan),p=c.plan;
  need(record.format==='relay-record/1'&&record.binding===binding&&/^[a-f0-9]{64}$/.test(record.digest)&&record.rounds.length===p.rounds,'需要本版的完整实验');
  const hash=typeof module==='undefined'?null:value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
  if(hash)need(record.digest===hash([binding,c.plan,c.engine]),'存档计划摘要不符');
  const done=[];
  for(const [n,r]of record.rounds.entries()){
   const choices=shortlist(c,done);
   need(choices.includes(r.option)&&r.samples.length===c.cases.length,'计划中有缺测或重复轮次');
   need(n===0?r.via==='baseline':r.via==='model'||(r.via==='rules'&&r.option===choices[0]),'候选与选点规则不符');
   if(hash&&r.via==='model')need(r.basis===hash(prompt(c,done,choices))&&typeof r.model==='string'&&r.model,'选点依据不符');
   const rows=r.samples.map((s,i)=>{
    need(s.index===i&&(!hash||s.hash===hash([record.digest,r.option,i,s.logs])),'日志或工况顺序不符');
    return measure(c,r.option,i,s.logs)
   });
   done.push({option:r.option,rows,...grade(p.metrics,c.cases,rows,p.objective)})
  }
  const best=done.filter(r=>r.ok).sort(rank)[0],selected=best||done.slice().sort(rank)[0];
  return {c,done,selected,eligible:!!best}
 }
 return {matrix,compile,expand,grade,rank,shortlist,prompt,create,review,run,simulate,label,id,decks,measure,need}
})();
if(typeof module!=='undefined')module.exports=RelayStudy;
