'use strict';
(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./circuit-policy'));
 else root.ChipBudget=make(root.CircuitPolicy)
})(globalThis,function(E){
 const modes={sum:'同工况求和',rss:'独立噪声平方和开方',max:'并行路径最大值'};
 const families={
  power:{W:1,mW:1e-3,uW:1e-6,nW:1e-9,pW:1e-12},
  voltage:{V:1,mV:1e-3,uV:1e-6,nV:1e-9},
  current:{A:1,mA:1e-3,uA:1e-6,nA:1e-9,pA:1e-12},
  time:{s:1,ms:1e-3,us:1e-6,ns:1e-9,ps:1e-12,fs:1e-15},
  area:{'mm²':1,'um²':1e-6},ratio:{'%':1,ppm:1e-4}
 };
 const canon=u=>String(u).trim().replace(/[μµ]/g,'u').replace(/m(?:\^?2)$/,'m²');
 const family=u=>Object.keys(families).find(k=>Object.hasOwn(families[k],canon(u)));
 function check(ok,msg,status=400){if(!ok)throw Object.assign(new Error(msg),{status})}
 function text(v,n=160){check(typeof v==='string'&&v.trim()&&v.length<=n,'请填完整预算信息，单项最多 '+n+' 字');return v.trim()}
 function positive(v){
  check((typeof v==='number'||typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim()))&&Number.isFinite(+v)&&+v>0&&+v<=1e100,'上限和分配额须为有限正数');
  return +v
 }
 function convert(v,from,to){
  const d=family(from);check(d&&d===family(to)&&Number.isFinite(v),'单位不兼容或读数无效');
  const f=families[d],y=v*(f[canon(from)]/f[canon(to)]);
  check(Number.isFinite(y)&&(!v||y!==0),'换算超出可表示范围');return y
 }
 function combine(mode,a){
  check(a.length&&Object.hasOwn(modes,mode),'请选择有效的汇总方式');
  const value=mode==='rss'?Math.hypot(...a):mode==='max'?Math.max(...a):a.reduce((v,n)=>v+n,0);
  check(Number.isFinite(value),'汇总值超出范围');return value
 }
 const exceeds=(x,y)=>x>y&&x-y>Number.EPSILON*16*Math.max(Math.abs(x),Math.abs(y));
 const latest=b=>b.versions.at(-1);
 const metrics=m=>m?.plan?.metrics||m?.electrical?.totals||[];
 const cases=m=>m?.plan?.cases||m?.caseNames||[];
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function normalize(a,p){
  check(a&&typeof a==='object','请填写预算方案');
  const unit=text(a.unit,16),mode=a.mode,d=family(unit);
  check(d&&typeof mode==='string'&&Object.hasOwn(modes,mode),'请选择受支持的单位和汇总规则');
  check(mode!=='rss'||['voltage','current','ratio'].includes(d),'平方和开方仅适用于不相关的电压、电流或误差分量');
  const limit=positive(a.limit),name=text(a.name,60),source=text(a.source,260),conditions=text(a.conditions,500);
  const rationale=text(a.rationale,500);
  check(mode!=='rss'||a.independent===true,'采用平方和开方前，请确认独立性、带宽与折算参考点');
  check(Array.isArray(a.parts)&&a.parts.length>0&&a.parts.length<=128,'请分配 1 至 128 个模块');
  const used=new Set();let scope;
  const parts=a.parts.map(x=>{
   const m=p.mods.find(m=>m.id===x?.mid),k=metrics(m).find(k=>k.key===x?.key);
   check(m&&k&&!used.has(m.id)&&m.electrical?.fingerprint,'模块或指标不存在，或模块被重复计入');
   used.add(m.id);
   check(k.op==='<='&&Number.isFinite(k.limit)&&k.limit>=0,'只接受非负上限指标，请先定义功耗、幅值或耗时上限');
   check(family(k.unit)===d,m.name+' 的指标单位与顶层单位不兼容');
   const names=[...cases(m)].sort();
   check(names.length&&new Set(names).size===names.length&&(!scope||same(names,scope)),'参与模块的工况集合必须完全一致，请先统一测试计划');
   scope=names;
   return {mid:m.id,key:k.key,unit:k.unit,cap:positive(x.cap),fingerprint:m.electrical.fingerprint}
  }).sort((a,b)=>a.mid.localeCompare(b.mid,'en'));
  return {name,unit,limit,mode,source,conditions,rationale,independent:mode==='rss',scope,parts}
 }
 function change(previous,plan,mods){
  if(!previous)return [];
  const old=previous.plan;
  const all=[...new Set([...old.parts,...plan.parts].map(x=>x.mid))];
  const global=['limit','unit','mode','conditions','scope','rationale','independent'].some(k=>!same(old[k],plan[k]));
  const roots=global?all:all.filter(id=>!same(old.parts.find(x=>x.mid===id),plan.parts.find(x=>x.mid===id)));
  return roots.length?E.impacts(mods,roots):[]
 }
 function current(plan,p){
  return plan.parts.every(x=>{
   const m=p.mods.find(m=>m.id===x.mid);
   return m?.electrical?.fingerprint===x.fingerprint&&same([...cases(m)].sort(),plan.scope)&&metrics(m).some(k=>k.key===x.key&&k.unit===x.unit&&k.op==='<=')
  })
 }
 function apply(s,a,p){
  const {actor,time,role,version}=p,book=s.chipBudgets??=[],reason=text(a.reason,500);
  const b=book.find(x=>x.id===a.id),prev=b&&latest(b);
  if(a.kind==='budgetPlan'){
   check(role==='owner','仅项目负责人可提交预算',403);
   check(s.profile,'请先登记项目计划');
   check(a.id?b&&a.revision===prev.rev:book.length<48,'预算已变化或数量已达上限',409);
   const plan=normalize(a.plan,p);
   check(!book.some(x=>x!==b&&latest(x).plan.name===plan.name),'顶层指标名称重复');
   check(!prev||prev.returned||!same(prev.plan,plan),'预算没有变化');
   const entry=b||{id:'B'+String(book.length+1).padStart(3,'0'),versions:[]};
   if(!b)book.push(entry);
   const accepted=[...entry.versions].reverse().find(x=>x.approved);
   const affected=change(accepted,plan,p.mods);
   entry.versions.push({rev:entry.versions.length+1,plan,author:actor,time,version,reason,affected});
   return entry.id+' · '+plan.name+' V'+entry.versions.length+' 提交预算 · '+reason
  }
  check(b&&prev.rev===a.revision&&!prev.approved&&!prev.returned,'请刷新后核对待审版本',409);
  check(['reviewer','owner'].includes(role)&&actor!==prev.author,'预算须由其他具备复核权限的成员复核',403);
  check(typeof a.approve==='boolean','请选择批准或退回');
  if(a.approve){
   check(current(prev.plan,p),'工程规格已变化，请修订预算',409);
   const {mode,parts,limit}=prev.plan;
   check(!exceeds(combine(mode,parts.map(x=>x.cap)),limit),'分配额超出芯片上限，不能批准',409);
   const accepted=[...b.versions].reverse().find(x=>x.approved);
   prev.affected=change(accepted,prev.plan,p.mods);
   for(const mid of prev.affected){
    (s.budgetAfter??={})[mid]=version;
    (s.budgetEpoch??={})[mid]=s.rev+1
   }
   s.contractRev=(s.contractRev||0)+1
  }
  Object.assign(prev,{approved:a.approve,returned:!a.approve,reviewer:actor,at:time,decision:reason,decisionVersion:version});
  return b.id+' · '+prev.plan.name+' V'+prev.rev+(a.approve?' 批准':' 退回')+' · '+reason+(a.approve&&prev.affected.length?' · 复验 '+prev.affected.join('、'):'')
 }
 function evaluate(s,p,b){
  const v=latest(b),q=v.plan,allocated=combine(q.mode,q.parts.map(x=>x.cap)),gaps=[];
  if(!current(q,p))gaps.push('规格或工况已变化，请修订预算');
  if(exceeds(allocated,q.limit))gaps.push('分配总额超限');
  if(!v.approved)gaps.push(v.returned?'已退回修改':'待独立复核');
  const planIssues=gaps.length;
  const parts=q.parts.map(x=>{
   const m=p.mods.find(y=>y.id===x.mid),t=m?.electrical;
   const label=m?.name||x.mid,rows=new Map();
   const stale=!t||t.stale||t.fingerprint!==x.fingerprint||!Number.isSafeInteger(m.measurement)||m.measurement<=E.bound(s,m)||
     m.measurement<=(s.contracts?.[x.mid]?.engineeringVersion||0);
   if(!stale)for(const r of m.budgetRows||m.rows||[])if(r.key===x.key)rows.set(r.case,rows.has(r.case)?null:r);
   const values=q.scope.map(c=>{
    const r=rows.get(c);
    if(stale||!r||r.status!=='OK'||!r.source||r.error&&r.error!=='超限'||!Number.isFinite(r.value)||r.value<0)
     return {case:c,value:null,problem:stale?'待本版复验':r?.error||'缺有效的非负读数'};
    let y;try{y=convert(r.value,x.unit,q.unit)}catch{return {case:c,value:null,problem:'数值换算无效'}}
    return {case:c,value:y,raw:r.value,source:r.source,over:exceeds(y,x.cap),problem:r.error||''}
   });
   const missing=values.filter(y=>y.value===null).length;
   const peak=values.reduce((a,y)=>y.value!==null&&(!a||y.value>a.value)?y:a,null);
   if(missing)gaps.push(label+' · '+missing+' 项缺测或需复验');
   if(peak?.over)gaps.push(label+' · 超分配 '+fmt(peak.value-x.cap)+' '+q.unit);
   if(m&&E.defects(s,m,3).length)gaps.push(label+' · 工程验收未完成');
   return {...x,label,owner:m?.owner,runHash:t?.runHash,revision:t?.revision,measurement:m?.measurement,values,missing,peak}
  });
  const results=q.scope.map((name,i)=>{
   const readings=parts.map(x=>x.values[i].value);
   let value=null;
   if(!readings.includes(null))try{value=combine(q.mode,readings)}catch{gaps.push(name+' · 汇总值超出范围')}
   return {name,value,over:value!==null&&exceeds(value,q.limit)}
  });
  const worst=results.reduce((a,r)=>r.value!==null&&(!a||r.value>a.value)?r:a,null);
  if(worst?.over)gaps.push('整片超限 '+fmt(worst.value-q.limit)+' '+q.unit+' · '+worst.name);
  const complete=results.every(r=>r.value!==null);
  return {id:b.id,allocated,parts,results,worst,complete,headroom:complete?q.limit-worst.value:null,gaps,planIssues,pass:!gaps.length}
 }
 function blockers(s,p){
  const stage=s.profile?.stage;
  if(!(stage>=1))return [];
  return (s.chipBudgets||[]).flatMap(b=>{
   const a=evaluate(s,p,b),items=stage>=3?a.gaps:a.gaps.slice(0,a.planIssues);
   return items.length?[b.id+' '+latest(b).plan.name+' · '+items.join('，')]:[]
  })
 }
 function propose(mode,limit,weights){
  check(weights.length&&weights.every(x=>Number.isFinite(x)&&x>0),'先选择具有正上限的模块指标');
  const total=combine(mode,weights),cap=positive(limit)*.95;
  return weights.map(x=>positive(Number((cap*(x/total)).toPrecision(10))))
 }
 function fmt(n){return Number.isFinite(n)?String(Number(n.toPrecision(7))):'—'}
 return {apply,blockers,evaluate,normalize,change,latest,modes,metrics,cases,convert,family,combine,fmt,propose,exceeds}
});
