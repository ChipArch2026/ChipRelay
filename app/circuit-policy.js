'use strict';
(function(root,make){if(typeof module==='object'&&module.exports)module.exports=make();else root.CircuitPolicy=make()})(globalThis,function(){
 const fields={spec:'规格文件与条款',netlist:'电路网表版本',models:'工艺、模型与依赖版本',bench:'测试台与工具版本',stimulus:'工作模式、激励与负载',window:'观测点、测量窗口与判定方法',coverage:'PVT、样本或适用范围',criterion:'覆盖充分性与未决项处理'};
 const labels={identity:'原理图与仿真网表一致性',pre:'前仿覆盖',post:'寄生提取与后仿',physical:'DRC、LVS 与 ERC',variation:'失配与统计验证',reliability:'可靠性与电源完整性',interface:'顶层接口、时序与启动'};
 const stages=stage=>stage===4?Object.keys(labels):stage===3?['identity','pre','interface']:[];
 function impacts(mods,roots){
  const ids=new Set(roots);
  if(!roots.length||roots.some(id=>!mods.some(m=>m.id===id)))return mods.map(m=>m.id);
  for(let i=0;i<mods.length;i++)for(const m of mods)if(m.deps.some(d=>ids.has(d)))ids.add(m.id);
  return [...ids]
 }
 const bound=(s,m)=>Math.max(s.requireAfter||0,s.circuitAfter?.[m.id]||0,s.budgetAfter?.[m.id]||0,s.interfaceAfter?.[m.id]||0);
 function outdated(s,m){
  const a=s.contracts?.[m.id];
  return !a||(a.interfaceEpoch||0)!==(s.interfaceEpoch?.[m.id]||0)||(a.budgetEpoch||0)!==(s.budgetEpoch?.[m.id]||0)||a.fingerprint!==m.electrical?.fingerprint||a.after!==bound(s,m)
 }
 function captureGap(s,m,p){
  const v=s.collectors?.[m.id]?.at(-1);
  if(!v)return '';
  const b=v.spec.binding,t=m.electrical;
  if(!t||outdated(s,m)||!s.contracts?.[m.id]?.approved||b[2]!==t.fingerprint||b[3]!==t.binding||b[4]!==s.contracts[m.id].revision||b[5]!==s.baseline||p&&b[6]!== (p.sos?.digest||''))return '采集方案已失效';
  if(!v.approved)return v.returned?'采集方案已退回':'采集方案待独立复核';
  return t.intake?.ticket===v.ticket?'':'缺本版原始日志采集记录'
 }
 function defects(s,m,stage){
  const t=m.electrical,a=s.contracts?.[m.id],out=[];
  if(!t)return ['尚无工程验收数据'];
  if(outdated(s,m))out.push(a?'验收计划失效':'未冻结验收计划');
  else if(!a.approved)out.push(a.returned?'计划被退回':'计划待独立复核');
  if(stage>=3){
   const cg=captureGap(s,m);if(cg)out.push(cg);
   if(a?.approved&&m.measurement<=a.engineeringVersion)out.push('缺少计划批准后的新测量');
   if(t.stale)out.push('上游或规格版本已变更');
   if(t.total!==t.valid)out.push((t.total-t.valid)+' 项证据不完整');
   if(t.failed)out.push(t.failed+' 项超限');
   if(!t.total||t.pass!==t.total&&!out.length)out.push('判据未全部通过');
   if(m.code!=='done')out.push('工程复核未完成');
   if(m.measurement<=bound(s,m))out.push(s.interfaceAfter?.[m.id]===bound(s,m)?'接口变更后需复验':s.budgetAfter?.[m.id]===bound(s,m)?'预算变更后需复验':'IP 变更后需复验');
  }
  return out
 }
 function current(item,s,x){return !!item&&item.version===x.version&&item.baseline===s.baseline&&item.contractRev===(s.contractRev||0)}
 function gaps(s,x){
  const stage=s.profile?.stage;
  if(!(stage>=2&&stage<=4))return [];
  const r=[];
  if(!x.mods.length)r.push('缺少电路设计模块');
  for(const m of x.mods){
   const list=defects(s,m,stage),cg=captureGap(s,m,x);if(cg&&stage>=3&&!list.includes(cg))list.push(cg);
   if(list.length)r.push((m.name||m.id)+' · '+list.join('，'));
  }
  for(const k of stages(stage)){
   const it=s.signoffs?.[k];
   if(!current(it,s,x)||!it.approved)r.push(labels[k]+' · '+(it&&!current(it,s,x)?'版本已过期':'缺独立批准'))
  }
  return r
 }
 return {captureGap,fields,labels,stages,impacts,bound,outdated,defects,current,gaps}
});
