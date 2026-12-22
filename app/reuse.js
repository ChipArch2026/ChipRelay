'use strict';
// Reuse is advisory. A candidate is never a measurement in the receiving project.
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./circuit-policy'),require('./portfolio'));
 else root.RelayReuse=factory(root.CircuitPolicy,root.Portfolio);
})(globalThis,function(E,P){
 const kinds={cite:'可引用候选',recalc:'可复算',test:'待补测',lack:'证据不足',fail:'新限值超限'};
 const fields={netlist:'电路网表',models:'工艺及模型',bench:'测试台及工具',stimulus:'激励及负载设置',window:'观测点与测量方法',coverage:'覆盖范围',spec:'规格出处',criterion:'覆盖说明'};
 const stamp=p=>[p.pid,p.version,p.revision,p.state.rev];
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const key=(c,k)=>JSON.stringify([c,k]);
 function links(p,m){
  const deps=new Set([m.id]);
  for(let n=0;n<p.mods.length;n++)for(const x of p.mods)if(deps.has(x.id))for(const d of x.deps)deps.add(d);
  const ips=p.state.ips.filter(i=>!i.mid||deps.has(i.mid)||!p.mods.some(x=>x.id===i.mid));
  return {ips:ips.map(i=>[i.name,i.process,i.version]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),
   unknown:ips.some(i=>!i.mid||!p.mods.some(x=>x.id===i.mid)),
   changes:P.pending(p.state).filter(c=>ips.some(i=>P.match(i,c))).map(c=>c.id)}
 }
 function context(p,m,detail){
  const a=p.state.contracts?.[m.id],meta=detail.meta;
  return {pid:p.pid,project:p.name,mid:m.id,module:m.name,owner:m.owner,stamp:stamp(p),baseline:p.state.baseline,version:m.v,
   contract:a?.revision,approved:!!a?.approved&&!E.outdated(p.state,m),fields:a?.fields||{},fingerprint:meta.fingerprint,
   binding:meta.binding,run:meta.run,runHash:meta.runHash,revision:meta.revision,runBy:meta.runBy,reviewBy:meta.reviewBy,source:meta.source,
   basis:detail.plan.basis,origin:detail.plan.origin||'',...links(p,m)}
 }
 function compare(p,m,old,q,n,now){
  P.check(p.pid!==q.pid,'请选两个不同的项目');
  const source=context(p,m,old),target=context(q,n,now);
  const checks=Object.entries(fields).map(([id,label])=>({id,label,from:source.fields[id]||'',to:target.fields[id]||''}));
  for(const [id,label] of [['ips','关联 IP 基线'],['basis','测试依据'],['origin','外部计划摘要']]){
   const f=x=>id==='ips'?x.ips.map(i=>i.join(' / ')).join('；'):x[id];
   checks.push({id,label,from:f(source),to:f(target)})
  }
  const fmt=k=>k.key+' '+k.op+' '+k.limit+' '+k.unit;
  const details=d=>[d.plan.cases.join('、'),d.plan.metrics.map(fmt).join('、')];
  const prev=details(old),next=details(now);
  for(const [i,label] of ['工况清单','指标与限值'].entries())checks.push({id:'list'+i,label,from:prev[i],to:next[i]});
  for(const c of checks)c.changed=c.id==='ips'?!same(source.ips,target.ips):c.from!==c.to;
  const changed=checks.filter(c=>c.changed),different=changed.filter(c=>!['spec','criterion','coverage','window','list0','list1'].includes(c.id));
  const uncertain=[];
  if(!source.ips.length||!target.ips.length)uncertain.push('缺少关联 IP 基线');
  if(!source.approved)uncertain.push('来源验收计划未批准或已失效');
  if(!target.approved)uncertain.push('目标验收计划未批准或已失效');
  if(source.unknown||target.unknown)uncertain.push('IP 到模块的映射不完整');
  if(E.defects(p.state,m,3).length)uncertain.push('来源模块尚未完成有效复核');
  if(old.meta.stale||!old.meta.run||old.meta.runBinding!==old.meta.binding)uncertain.push('来源运行与现版不一致');
  if(Object.keys(fields).some(k=>!source.fields[k]||!target.fields[k]))uncertain.push('验收条件记录不全');
  const oldValues=new Map(old.rows.map(r=>[key(r.case,r.key),r])),criteria=new Map(old.plan.metrics.map(k=>[k.key,k]));
  const rows=[],counts=Object.fromEntries(Object.keys(kinds).map(k=>[k,0]));
  const changedMethod=changed.some(c=>c.id==='window');
  const changedCoverage=changed.some(c=>c.id==='coverage');
  for(const metric of now.plan.metrics)for(const name of now.plan.cases){
   const prev=criteria.get(metric.key),r=oldValues.get(key(name,metric.key));
   const result={case:name,key:metric.key,unit:metric.unit,op:metric.op,limit:metric.limit,previous:prev||null,
    evidence:r?.id||'',source:r?.source||'',value:r?.value??null,margin:null};
   const mark=(kind,reason)=>{result.kind=kind;result.reason=reason};
   if(!prev||!r)mark('test',!prev?'新增指标，来源没有该测量':'来源未覆盖此工况');
   else if(prev.unit!==metric.unit)mark('lack','单位不一致，禁止直接比较');
   else if(different.length)mark('test',different.map(x=>x.label).join('、')+'有变化，按新条件复验');
   else if(uncertain.length)mark('lack',uncertain.join('，'));
   else if(r.error||r.status!=='OK'||!r.source||!Number.isFinite(r.value))mark('lack',r.error||'缺有效读数、执行状态或来源');
   else if(changedMethod)mark('lack','观测点或测量方法不同，先核对原波形能否复算');
   else if(changedCoverage)mark('lack','覆盖说明变化，先核对同名工况的实际条件');
   else{
    const margin=(metric.op==='>='?1:-1)*(r.value-metric.limit);
    if(!Number.isFinite(margin))mark('lack','裕量计算无效');
    else{
     result.margin=margin;
     if(margin<0)mark('fail','原读数不满足目标限值，需工程评估');
     else if(prev.op!==metric.op||prev.limit!==metric.limit)mark('recalc','原读数按新限值重判，待复核');
     else mark('cite','已登记的条件一致，核对原始证据后再引用')
    }
   }
   counts[result.kind]++;rows.push(result)
  }
  const open=[...new Set([...source.changes,...target.changes])];
  const warnings=[...uncertain];
  if(open.length)warnings.push('关联变更 '+open.join('、')+' 尚未关闭，以下为当前基线的预评估，禁止据此放行');
  if(changed.some(c=>['spec','criterion'].includes(c.id)))warnings.push('规格出处或覆盖说明有变化，请逐条核对适用范围');
  return {format:'chiprelay-reuse/1',source,target,checks,warnings,counts,rows,
   note:'仅供工程评审。不会写入目标读数、替代复验或批准交付。按已登记的工况和指标精确匹配，未解析自然语言或波形。'}
 }
 function identify(r){return [r.source.pid,r.source.mid,r.target.pid,r.target.mid]}
 function current(r,record){return same(identify(r),record.pair)&&same([r.source.stamp,r.target.stamp],record.stamps)}
 function request(r,actor,note,id,at){
  P.check(typeof note==='string'&&note.trim()&&note.length<=500,'请填写 1 至 500 字评估意见');
  return {id,at,author:actor,note:note.trim(),pair:identify(r),stamps:[r.source.stamp,r.target.stamp],owner:r.target.owner,counts:r.counts}
 }
 function decide(r,record,actor,approve,reason,at){
  P.check(record&&current(r,record)&&!record.reviewer,'评估已经处理或基线发生变化，请重新评估',409);
  P.check(![record.author,r.target.owner,r.source.owner,r.source.runBy,r.target.runBy].includes(actor),'请由未参与提交和设计的成员独立复核',403);
  P.check(typeof approve==='boolean'&&typeof reason==='string'&&reason.trim()&&reason.length<=500,'请填写决定及复核理由');
  return {...record,reviewer:actor,approved:approve,reason:reason.trim(),reviewedAt:at}
 }
 return {compare,stamp,kinds,request,decide,current,identify,same}
});
