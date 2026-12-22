'use strict';
// The evaluator runs against server-owned project data in both stage checks and task decisions.
(function(g,f){
 if(typeof module==='object'&&module.exports)module.exports=f(require('./circuit-policy'),require('./chip-budget'));
 else g.ProductReview=f(g.CircuitPolicy,g.ChipBudget)
})(globalThis,function(E,B){
 const check=(v,msg,status=400)=>{if(!v)throw Object.assign(Error(msg),{status})};
 const text=(v,max=120)=>{check(typeof v==='string'&&v.trim()&&v.trim().length<=max,'请核对必填内容与长度');return v.trim()};
 const list=s=>s.products||[],last=a=>a.versions.at(-1);
 const picks=m=>m?.plan?.metrics||m?.metricDefs||[];
 const names=m=>m?.plan?.cases||m?.caseNames||[];
 const match=(m,key)=>picks(m).find(k=>k.key===key);

 // Preserve mode, voltage, load, process and every other part of the engineering name.
 // Only normalize the temperature notation. Never pick one of multiple matching cases.
 const caseKey=c=>c.trim().replace(/(\d)[ \t\u00a0\u202f]*(?:°[ \t\u00a0\u202f]*C|℃)(?![a-zA-Z])/g,'$1°C');
 function conditions(m){
  const known=new Map();
  for(const c of names(m)){
   const key=caseKey(c);
   known.set(key,known.has(key)?null:c)
  }
  return known
 }
 function change(before,q){
  if(!before)return {removed:[],added:[],notes:[],restricted:false};
  const a=new Set(before.conditions.map(caseKey)),b=new Set(q.conditions.map(caseKey));
  const removed=before.conditions.filter(c=>!b.has(caseKey(c))),added=q.conditions.filter(c=>!a.has(caseKey(c)));
  const notes=[];
  if(removed.length)notes.push('移除 '+removed.join('、'));
  if(before.mid!==q.mid||before.key!==q.key||before.unit!==q.unit)notes.push('测量对象从 '+before.mid+' / '+before.key+' '+before.unit+' 改为 '+q.mid+' / '+q.key+' '+q.unit);
  if(q.op!==before.op||q.op==='<='&&q.limit>before.limit||q.op==='>='&&q.limit<before.limit)notes.push('变更方向或放宽限值 '+before.op+' '+before.limit+' → '+q.op+' '+q.limit);
  if(q.stage>before.stage)notes.push('推迟检查阶段 '+before.stage+' → '+q.stage);
  const restricted=notes.length>0;
  if(added.length)notes.push('增加 '+added.join('、'));
  return {removed,added,notes,restricted}
 }
 const dispositions={permanent:'正式规格变更',waiver:'有条件豁免',temporary:'暂时接受风险'};
 const interim=v=>v?.disposition==='waiver'||v?.disposition==='temporary';
 function previous(item,v=last(item)){return item.versions.findLast(x=>x.approved&&!interim(x)&&x.revision<v.revision)}
 function effective(item){const v=last(item);return interim(v)?previous(item,v)?.plan||v.plan:v.plan}
 function delta(item,v=last(item)){return change(previous(item,v)?.plan,v.plan)}
 function baseline(s,p){
  let required=0,measured=0,met=0,removed=0,changes=0;
  const history=[];
  for(const item of list(s)){
   const first=item.versions.find(v=>v.approved),latest=item.versions.findLast(v=>v.approved&&!interim(v));
   if(!first)continue;
   const v=inspect(s,p,{id:item.id,versions:[first]});
   required+=v.rows.length;measured+=v.rows.length-v.missing;met+=v.rows.length-v.missing-v.failed;
   const diff=change(first.plan,latest.plan);
   removed+=diff.removed.length;
   if(diff.restricted)changes++;
   for(const rev of item.versions.filter(x=>x.approved&&x!==first)){
    const c=delta(item,rev);
    if(c.restricted)history.push({id:item.id,revision:rev.revision,changes:c.notes,disposition:dispositions[rev.disposition]||'历史范围变更',expires:rev.expires,by:rev.reviewer,approval:rev.changeRef||rev.decision,time:rev.decidedAt})
   }
  }
  return {required,measured,met,removed,changes,history}
 }
 function plan(a,p){
  const m=p.mods.find(x=>x.id===a.mid),k=match(m,a.key);
  check(m&&m.electrical&&k,'请选择当前电路模块及对应指标');
  check(['<=','>='].includes(a.op)&&Number.isFinite(a.limit),'请使用有限数值和有效的规格方向');
  check(Array.isArray(a.conditions)&&a.conditions.length>0&&a.conditions.length<=200,'每项规格须登记 1 至 200 个必要工况');
  const cases=a.conditions.map(c=>text(c,240));
  check(new Set(cases.map(caseKey)).size===cases.length,'工况不能重复，温度单位的空格差异视为同一工况');
  check(typeof a.due==='string'&&/^\d{4}-\d\d-\d\d$/.test(a.due)&&Number.isFinite(Date.parse(a.due))&&new Date(a.due).toISOString().slice(0,10)===a.due,'请填写有效的补测期限');
  check(Number.isInteger(a.stage)&&a.stage>=2&&a.stage<=(p.requireProducts?4:6),'请选择检查阶段，企业项目最迟从流片评审开始检查');
  return {name:text(a.name),source:text(a.source,300),mid:m.id,key:k.key,unit:k.unit,op:a.op,limit:a.limit,conditions:cases,stage:a.stage,due:a.due}
 }
 function inspect(s,p,item){
  const v=last(item),q=effective(item),m=p.mods.find(m=>m.id===q.mid),k=match(m,q.key),a=s.contracts?.[q.mid],t=m?.electrical;
  const valid=!!(t&&a?.approved&&!E.outdated(s,m)&&!t.stale&&m.measurement>a.engineeringVersion&&m.measurement>E.bound(s,m)&&t.run&&(!t.runBinding||t.runBinding===t.binding)&&!E.captureGap(s,m,p));
  const data=new Map(),known=conditions(m),declared=new Set();
  for(const r of m?.productRows||m?.rows||[])if(r.key===q.key)data.set(r.case,data.has(r.case)?null:r);
  const rows=q.conditions.map(c=>{
   const key=caseKey(c),mapped=known.get(key),r=data.get(mapped);
   const ambiguous=mapped===null||declared.has(key);declared.add(key);
   const cross={case:c,engineeringCase:mapped??null,caseId:JSON.stringify([q.mid,key])};
   const problem=!m?'模块已移除':!k||k.unit!==q.unit?'指标或单位已变化':ambiguous?'工况映射不唯一':!known.has(key)?'未列入工程计划':!valid?'待本版复验':!r||r.status!=='OK'||!r.source||!Number.isFinite(r.value)||r.error&&r.error!=='超限'?'缺有效读数':'';
   if(problem)return {...cross,problem};
   const margin=(r.value-q.limit)*(q.op==='>='?1:-1);
   const moduleMargin=(r.value-k.limit)*(k.op==='>='?1:-1);
   const productFail=margin<0,moduleFail=moduleMargin<0||r.error==='超限';
   return {...cross,value:r.value,source:r.source,ref:r.id||'',margin,moduleMargin,moduleLimit:k.limit,moduleOp:k.op,productFail,moduleFail,problem:productFail?(moduleFail?'产品与模块均超限':'产品规格超限'):moduleFail?'模块限值超限':''}
  });
  const missing=rows.filter(r=>r.value===undefined).length,failed=rows.filter(r=>r.productFail).length,moduleFailed=rows.filter(r=>r.moduleFail).length;
  const original=item.versions.find(x=>x.approved),diff=change(original?.plan,q),revisionChange=delta(item);
  const defects=m?E.defects(s,m,3):['模块已移除'];
  const hold=interim(v),expired=hold&&v.expires<new Date(Date.now()+28800000).toISOString().slice(0,10);
  const label=hold?(dispositions[v.disposition]+(expired?'已到期':' · 待解除')):!v.approved?(v.returned?'已退回':'待独立审核'):failed?'产品超限':missing?'待补测':moduleFailed?'产品达标 · 模块超限':defects.length?'待工程复核':diff.restricted?'变更后满足':'已满足';
  const passed=label==='已满足'||label==='变更后满足',active=(s.profile?.stage??0)>=q.stage||!!p.requireProducts&&s.profile?.stage>=4;
  const outcome=hold?label:!passed?label:diff.restricted?'按变更范围满足':v.approvalFailed&&m.measurement>v.approvalMeasurement?'整改复测达标':'实测达标';
  return {id:item.id,revision:v.revision,q,label,hold,expired,outcome,rows,missing,failed,moduleFailed,defects,diff,revisionChange,productMet:!!v.approved&&!failed&&!missing,passed,active,owner:m?.owner||'未分派',module:m?.name||q.mid,measurement:m?.measurement||0,approved:!!v.approved,reviewer:v.reviewer,author:v.author}
 }
 function evaluate(s,p){return list(s).map(x=>inspect(s,p,x))}
 function blockers(s,p){
  if(p.requireProducts&&(s.profile?.stage??0)>=3&&p.mods.some(m=>m.electrical)&&!list(s).length)return ['请登记并独立审核产品规格后再提审'];
  if(p.requireProducts&&s.profile?.stage===3&&p.mods.some(m=>m.electrical)&&!list(s).some(item=>last(item).plan.stage<=3))return ['缺少在集成验证阶段适用的产品规格'];
  return evaluate(s,p).filter(x=>!x.passed&&(x.active||!x.approved||x.hold)).map(x=>x.id+' '+x.q.name+' · '+x.label+(x.missing?'（缺 '+x.missing+' 项）':x.failed?'（超限 '+x.failed+' 项）':''))
 }
 function apply(s,a,p){
  const items=s.products??=[],user=p.actor,why=text(a.reason,500);
  let item=items.find(x=>x.id===a.id);
  if(a.kind==='productPlan'){
   check(p.role==='owner','仅项目负责人可发布或修订产品要求',403);
   check(s.profile,'请先登记项目计划');
   const q=plan(a,p);
   check(!items.some(x=>x!==item&&last(x).plan.name===q.name),'本项目已有同名规格');
   if(!a.id){check(items.length<200,'本项目已达到产品规格上限');item={id:'PR'+String(items.length+1).padStart(3,'0'),versions:[]};items.push(item)}
   else{check(item&&last(item).revision===a.revision,'规格版本已变化',409);check(last(item).returned||interim(last(item))||JSON.stringify(last(item).plan)!==JSON.stringify(q),'没有规格变化')}
   const revision=item.versions.length+1;
   item.versions.push({plan:q,revision,author:user,time:p.time,reason:why,approved:false,baseline:s.baseline});
   return item.id+' V'+revision+' · '+q.name+' · 提交产品规格 · '+why
  }
  check(item&&last(item).revision===a.revision,'规格版本已变化',409);
  const v=last(item),q=v.plan,m=p.mods.find(x=>x.id===q.mid);
  check(!v.approved&&!v.returned&&typeof a.approve==='boolean','该版本已处理或决定无效',409);
  check(['owner','reviewer'].includes(p.role)&&![v.author,m?.owner].includes(user),'请由独立成员审核产品规格',403);
  if(a.approve)check(match(m,q.key)?.unit===q.unit,'工程指标或单位已变更，需重新映射',409);
  if(a.approve&&delta(item).restricted){
   check(a.confirmChange===true,'请明确确认变更范围和影响，不能按实测关闭');
   v.changeRef=text(a.changeRef,240);
   check(typeof a.disposition==='string'&&Object.hasOwn(dispositions,a.disposition),'请明确变更处理方式');
   v.disposition=a.disposition;
   if(interim(v)){
    const now=new Date(Date.now()+28800000).toISOString().slice(0,10);
    check(typeof a.expires==='string'&&/^\d{4}-\d\d-\d\d$/.test(a.expires)&&Number.isFinite(Date.parse(a.expires))&&new Date(a.expires).toISOString().slice(0,10)===a.expires&&a.expires>=now,'请填写有效的风险复核期限');
    v.expires=a.expires;v.conditions=text(a.safeguards,500)
   }
  }
  if(a.approve){v.approvalMeasurement=m?.measurement||0;v.approvalFailed=inspect(s,p,item).failed>0}
  Object.assign(v,{reviewer:user,approved:a.approve,returned:!a.approve,decision:why,decidedAt:p.time});
  return item.id+' V'+v.revision+(a.approve?' · 批准':' · 退回')+' · '+why
 }
 function tasks(s,p){
  return evaluate(s,p).filter(v=>!v.passed).flatMap(v=>{
   const errors=v.rows.filter(r=>r.problem),review=!v.approved;
   return (review||!errors.length?[null]:errors).map(r=>({
    id:v.id+'-V'+v.revision+'-'+(r?v.rows.indexOf(r)+1:0),spec:v.id,owner:review?(v.label==='已退回'?v.author:'独立审核人'):r?v.owner:v.hold?v.author:'独立复核人',
    mid:v.q.mid,metric:v.q.key,condition:r?.case||'',engineeringCase:r?.engineeringCase||'',revision:v.revision,due:v.hold?[v.q.due,last(list(s).find(x=>x.id===v.id)).expires].sort()[0]:v.q.due,reason:r?.problem||v.label,source:r?.source||v.q.source,
    active:v.active||review||v.hold,measurement:v.measurement,action:review?v.label:!r&&v.hold?'提交修订，独立审核后解除风险':!r?'复核工程记录':r.problem==='工况映射不唯一'?'核对工况名称，消除歧义':r.problem==='未列入工程计划'?'扩充计划后复验':r.value===undefined?'补测并提交原始记录':'核对超限与原始波形'
   }))
  })
 }

 // One physical reading may support several requirements. Schedule it once.
 const taskKey=t=>t.condition?JSON.stringify([t.mid,t.metric,caseKey(t.condition)]):t.id;
 function backlog(s,p){
  const grouped=new Map(),links=new Map();
  for(const w of s.work||[])if(!w.closed)for(const x of w.productRefs||[])links.set(x.id,w);
  for(const t of tasks(s,p)){
   const k=taskKey(t),old=grouped.get(k);
   const g=old||{...t,ids:[],specs:[],items:[],job:null};
   g.ids.push(t.id);g.specs.push(t.spec);g.items.push(t);if(t.due<g.due)g.due=t.due;
   if(links.has(t.id))g.job=links.get(t.id).id;
   if(!t.condition&&t.reason==='待工程复核'){
    const assigned=(s.work||[]).find(w=>!w.closed&&w.productRefs?.some(ref=>ref.id.startsWith(t.spec+'-V'+t.revision+'-')));
    if(assigned)g.job=assigned.id
   }

   grouped.set(k,g)
  }
  return [...grouped.values()].sort((x,y)=>x.due.localeCompare(y.due)||x.id.localeCompare(y.id))
 }
 function refsFor(s,p,ids){
  check(Array.isArray(ids)&&ids.length&&ids.length<=200&&new Set(ids).size===ids.length,'选择 1 至 200 项不同的补测任务');
  const pool=backlog(s,p),picked=ids.map(id=>pool.find(t=>t.id===id));
  check(picked.every(t=>t&&t.condition&&!t.job),'任务已有排期或测量、规格已变化，请刷新',409);
  check(picked.every(t=>t.mid===picked[0].mid),'同一复测批次只能安排一个模块');
  return picked.flatMap(t=>t.items.map(x=>({id:x.id,key:taskKey(x),spec:x.spec,mid:x.mid,metric:x.metric,condition:x.condition,due:x.due})))
 }
 function status(s,p,w){
  if(!w.productRefs?.length)return null;
  const req=new Map(evaluate(s,p).map(v=>[v.id,v]));
  let outstanding=0,changed=0;
  for(const x of w.productRefs){
   const v=req.get(x.spec);
   if(!v||!v.approved||v.hold){outstanding++;continue}
   const r=v.rows.find(z=>z.case===x.condition);
   if(!x.id.startsWith(x.spec+'-V'+v.revision+'-')){changed++;continue}
   if(!r||r.problem||v.defects.length)outstanding++
  }
  return {outstanding,changed,summary:outstanding?'仍有 '+outstanding+' 项待复验或工程复核':changed?'规格版本已变更 · '+changed+' 项按变更结案，原任务未计入实测':'本批实测与工程复核已完成'}
 }
 function advice(s,p){
  const out=[];
  for(const v of evaluate(s,p)){
   const n=v.rows.find(r=>r.productFail)||v.rows.find(r=>r.moduleFail)||v.rows.find(r=>r.problem);
   if(v.passed)continue;
   const affected=E.impacts(p.mods,[v.q.mid]).filter(mid=>mid!==v.q.mid).map(mid=>p.mods.find(m=>m.id===mid)?.name).filter(Boolean);
   out.push({id:v.id,mid:v.q.mid,key:v.q.key,point:n?.case||'',owner:v.owner,rank:v.active?0:1,
    title:v.module+' · '+v.q.name,detail:(n?n.case+' · '+n.problem+(n.value!==undefined?'，实测 '+n.value+' '+v.q.unit+'，产品要求 '+v.q.op+' '+v.q.limit+' '+v.q.unit+'，产品裕量 '+B.fmt(n.margin)+' '+v.q.unit+'，模块要求 '+n.moduleOp+' '+n.moduleLimit+' '+v.q.unit+'，模块裕量 '+B.fmt(n.moduleMargin)+' '+v.q.unit:''):v.label),
    source:n?.source||v.q.source,next:v.hold?'保留原判据，提交风险处置结果并独立复核':!v.approved?'先完成规格独立审核':n?.value!==undefined?'保留激励与测量口径，比较同版达标工况，复核原始记录':n?.problem==='工况映射不唯一'?'先排除同名工况，核对电压、负载和模式':n?.problem==='未列入工程计划'?'将缺项加入工程计划，批准后按同一版本补测':v.missing?'核对测试版本与来源，补交有效读数':'交由独立成员复核',affected})
  }
  for(const b of s.chipBudgets||[]){
   const r=B.evaluate(s,p,b),q=b.versions.at(-1).plan;
   if(!r.pass)out.push({id:b.id,title:q.name,rank:0,detail:(r.complete?'最坏工况 '+r.worst.name+'，'+B.fmt(r.worst.value)+' '+q.unit+'。':'')+r.gaps[0],next:'核对同工况支路读数与分配额',source:q.source,affected:[],tab:'芯片预算'})
  }
  return out.sort((a,b)=>a.rank-b.rank||b.affected.length-a.affected.length||a.id.localeCompare(b.id))
 }
 return {plan,inspect,evaluate,apply,blockers,advice,tasks,picks,names,list,last,caseKey,conditions,delta,change,baseline,backlog,refsFor,status,effective,interim,dispositions}
});
