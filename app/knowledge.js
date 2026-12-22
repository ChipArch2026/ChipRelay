'use strict';
// A reviewed engineering note is never a measurement in the target project.
(function(g,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./portfolio'),require('./circuit-policy'),require('./reuse'),require('./tech-review'));
 else g.DesignKnowledge=make(g.Portfolio,g.CircuitPolicy,g.RelayReuse,g.TechReview);
})(globalThis,function(P,E,R,T){
 const {check}=P;
 const labels={title:'经验标题',observed:'失效现象与发现过程',cause:'机理分析或待验证假设',remedy:'实施的整改措施',scope:'适用条件',exclude:'禁用条件与风险',method:'复验方法与通过判据'};
 const text=(v,n=800)=>{check(typeof v==='string'&&v.trim()&&v.length<=n,'请填写完整内容，最多 '+n+' 字');return v.trim()};
 const note=d=>Object.fromEntries(Object.keys(labels).map(k=>[k,text(d?.[k],k==='title'?100:800)]));
 const writer=(p,m,a)=>p.role==='owner'||p.role==='editor'&&a===m.owner;
 const judge=(p,m,x,a)=>['owner','reviewer'].includes(p.role)&&![m.owner,x.actor,x.source.owner,x.source.runBy,x.source.fix?.by].includes(a);
 function binding(p,m,key){
  const s=p.state,t=m.electrical,c=s.contracts?.[m.id],metric=t?.totals.find(v=>v.key===key);
  return {pid:p.pid,mid:m.id,module:m.name,owner:m.owner,version:m.v,baseline:s.baseline,sos:p.sos?.digest||'',binding:t?.binding,fingerprint:t?.fingerprint,
   contract:c?.revision,approved:!!c?.approved&&!E.outdated(s,m),fields:c?.fields,collector:s.collectors?.[m.id]?.at(-1)?.ticket||'',
   ips:s.ips.map(i=>[i.name,i.version,i.process,i.mid]),key,unit:metric?.unit,op:metric?.op,limit:metric?.limit,cases:m.caseNames}
 }
 function evidence(p,m,key){
  const t=m.electrical,v=t?.totals.find(x=>x.key===key);
  return {...binding(p,m,key),name:p.name,engineering:p.version,run:t?.run,runBy:t?.runBy,reviewBy:t?.reviewBy,measurement:m.measurement,runHash:t?.runHash,
   revision:t?.revision,ticket:t?.intake?.ticket||'',worst:v?.worst,passed:v?.pass,expected:v?.expected}
 }
 function gaps(p,m,key){
  const t=m.electrical,v=t?.totals.find(x=>x.key===key);
  return [...new Set([...E.defects(p.state,m,3),E.captureGap(p.state,m,p),
   !v?.worst?.source&&'缺少指标原始读数',(!t?.runHash||!t.run||t.runBinding!==t.binding)&&'缺少对应版本的测量记录',
   (!t?.reviewBy||[t.runBy,m.owner].includes(t.reviewBy))&&'缺少独立工程复核',
   P.pending(p.state).some(c=>p.state.ips.some(i=>P.match(i,c)))&&'关联 IP 变更待关闭'].filter(Boolean))]
 }
 function fixes(p,m,key){
  const s=p.state;if(!T.jobs(s).length)return [];
  const risks=T.scan(s,p);
  return T.jobs(s).flatMap(j=>{
   const item=T.plans(s).find(r=>r.id===j.report)?.items.find(i=>i.ref===j.ref&&i.key===j.key),z=item?.source,last=j.events?.at(-1);
   if(!j.closed||!j.proof||last?.kind!=='复核关闭'||last.actor===j.proof.actor||!z||z.mid!==m.id||z.metric!==key||
    risks.some(x=>x.key===j.key)||T.jobs(s).some(x=>x.key===j.key&&!x.closed))return [];
   return [{id:j.id,report:j.report,ref:j.ref,title:j.title,detail:item.detail,original:z,proof:j.proof.source,reason:j.proof.reason,by:j.proof.actor,closedBy:last.actor,closedAt:last.time,decision:last.reason}]
  })
 }
 function issues(p,m,e){
  if(!m)return ['模块已移除'];
  const v=evidence(p,m,e.key),out=gaps(p,m,e.key),bound=binding(p,m,e.key);
  if(!R.same(bound,Object.fromEntries(Object.keys(bound).map(k=>[k,e[k]]))))out.push('设计版本、基线或验收条件已变化');
  if(['run','measurement','runHash','reviewBy','runBy','ticket','revision'].some(k=>v[k]!==e[k]))out.push('原测量或复核记录已更新');
  if(e.fix&&!fixes(p,m,e.key).some(f=>R.same(f,e.fix)))out.push('原整改已变化或问题再次出现');
  return out
 }
 // Lists are projected after filtering BOTH project permissions. Never expose a hidden target's counts.
 function project(events,get,actor){
  const cards=new Map(),latest=new Map(),released=new Map(),withdrawn=new Map(),trials=new Map();
  for(const e of events){
   if(e.kind==='submit'){
    cards.set(e.id,{...e,uses:[]});latest.set(e.root,e.id);continue
   }
   const x=cards.get(e.card);check(x,'知识版本引用无效',409);
   if(e.kind==='review'){x.decision=e;if(e.approve)released.set(x.root,x.id)}
   if(e.kind==='withdraw')withdrawn.set(x.root,e);
   if(e.kind==='trial'){const u={...e};x.uses.push(u);trials.set(e.id,u)}
   if(e.kind==='retire'){const u=trials.get(e.trial);check(u,'试用记录不存在',409);u.retirement=e}
   if(e.kind==='feedback'){const u=trials.get(e.trial);check(u,'试用记录不存在',409);u.result=e}
  }
  for(const x of cards.values()){
   const p=get(x.src),m=p.mods.find(m=>m.id===x.source.mid);
   x.problems=issues(p,m,x.source);x.withdrawal=withdrawn.get(x.root);
   x.latest=latest.get(x.root)===x.id;
   x.status=x.withdrawal?'已撤回':!x.decision?(x.problems.length?'待修订':'待审核'):!x.decision.approve?'已退回':released.get(x.root)!==x.id?'已换版':x.problems.length?'待复验':'已发布';
   x.canReview=x.latest&&!!m&&judge(p,m,x,actor)&&['待审核','待修订'].includes(x.status);
   x.canRevise=!!m&&x.latest&&!x.withdrawal&&writer(p,m,actor)&&(!!x.decision||!!x.problems.length);
   x.canWithdraw=p.role==='owner'&&!x.withdrawal&&x.latest;
   for(const u of x.uses){
    const q=get(u.dst),n=q.mods.find(m=>m.id===u.target.mid),r=u.result;
    u.problems=x.status==='已发布'?[]:['来源'+x.status];
    if(!n||!R.same(binding(q,n,x.source.key),u.bound))u.problems.push('目标验收条件已变化');
    if(r?.outcome==='verified')u.problems.push(...issues(q,n,r.evidence));
    u.status=r?.outcome==='counter'?'反例':r?.outcome==='decline'?'未采用':u.problems.length?'需复查':r?'复验通过':'试用中';
    u.canRetire=!u.retirement&&q.role==='owner'&&['需复查','反例'].includes(u.status);
    if(u.retirement)u.status='已停止沿用';
    u.canRespond=!!n&&!r&&!u.retirement&&writer(q,n,actor);
    u.ready=u.canRespond&&!u.problems.length&&!gaps(q,n,x.source.key).length&&n.measurement>u.target.engineering&&
      n.electrical.runHash!==u.target.runHash&&n.electrical.runHash!==x.source.runHash;
   }
  }
  return [...cards.values()].reverse()
 }
 function followups(cards,get){
  // Preserve the recorded assignee for traceability, but route work to the current module owner.
  const rows=[];
  for(const x of cards)for(const u of x.uses){
   if(!['需复查','试用中','反例'].includes(u.status))continue;
   const p=get(u.dst),m=p.mods.find(y=>y.id===u.target.mid);
   rows.push({card:x.id,rev:x.rev,title:x.note.title,source:x.src,sourceModule:x.source.mid,metric:x.source.key,status:u.status,
    sourceStatus:x.status,trial:u.id,registered:u.at,project:p.name,pid:p.pid,mid:u.target.mid,module:m?.name||u.target.module,
    recordedOwner:u.target.owner,owner:m?.owner||p.state.profile?.lead||'待指派',reason:u.problems.join('，')||u.result?.reason||u.reason,
    action:u.status==='反例'?'核对反例条件并反馈来源负责人':u.status==='需复查'?'暂停沿用，按现行版本重新评估':u.ready?'核对新证据并登记反馈':'按目标计划测量并独立复核'})
  }
  return rows.sort((a,b)=>a.owner.localeCompare(b.owner,'zh-CN')||a.pid.localeCompare(b.pid))
 }
 function apply({get,detail,events,actor,uuid,at},d){
  const cards=project(events,get,actor),action=d.action;
  if(action==='list')return {cards,followups:followups(cards,get)};
  const auth=c=>check(c,'没有该操作所需的项目权限或独立身份',403);
  const current=(ok,msg='版本或状态已变化，请刷新后重试')=>check(ok,msg,409);
  const x=cards.find(x=>x.id===d.card);
  if(action!=='submit'||d.card)auth(x);
  const p=get(x?x.src:d.src),mid=x?x.source.mid:d.mid,key=x?x.source.key:d.key,m=p.mods.find(y=>y.id===mid);
  current(m&&R.same(R.stamp(p),d.stamps?.[0]));
  const id=uuid(),e={kind:action,id,actor,at,src:p.pid,card:x?.id};
  if(action==='submit'){
   auth(writer(p,m,actor));current(!x||x.canRevise);
   const why=gaps(p,m,key);current(!why.length,why.join('，'));
   const source=evidence(p,m,key);
   if(d.fix){source.fix=fixes(p,m,key).find(z=>z.id===d.fix);current(source.fix,'请选择当前模块和指标对应的已关闭整改')}
   check(['hypothesis','confirmed'].includes(d.confidence),'请区分假设与工程结论');
   if(d.confidence==='confirmed')check(source.fix,'确认的失效机理须关联已关闭的整改及复验依据');
   return {event:{...e,root:x?.root||id,rev:(x?.rev||0)+1,source,note:note(d.note),confidence:d.confidence}}
  }
  const reason=()=>text(d.reason,500);
  if(action==='withdraw'){
   auth(p.role==='owner');current(x.canWithdraw);return {event:{...e,reason:reason()}}
  }
  if(action==='review'){
   auth(judge(p,m,x,actor));current(x.latest&&x.canReview&&(!d.approve||!x.problems.length));
   check(typeof d.approve==='boolean','请明确审核结论');
   return {event:{...e,approve:d.approve,reason:reason()}}
  }
  check(['compare','trial','feedback','retire'].includes(action),'未知知识操作');
  const u=x.uses.find(t=>t.id===d.trial);
  const responding=['feedback','retire'].includes(action);if(responding)auth(u);
  const q=get(responding?u.dst:d.dst),n=q.mods.find(y=>y.id===(responding?u.target.mid:d.dm));
  current(n&&R.same(R.stamp(q),d.stamps?.[1]));check(q.pid!==p.pid,'请选择其他项目');
  e.dst=q.pid;
  if(action==='retire'){
   auth(q.role==='owner');current(u.canRetire);return {event:{...e,trial:u.id,reason:reason()}}
  }
  if(action==='feedback'){
   auth(writer(q,n,actor));current(!u.result&&!u.retirement);
   check(['verified','counter','decline'].includes(d.outcome),'请选择反馈类型');
   if(d.outcome==='verified')current(u.ready,'需保持两端证据有效，试用后在目标项目重新测量并独立复核');
   return {event:{...e,trial:u.id,reason:reason(),outcome:d.outcome,evidence:evidence(q,n,key)}}
  }
  current(x.status==='已发布','请选用已审核且仍有效的版本');
  const b=binding(q,n,key);check(b.unit&&x.source.unit===b.unit,'目标缺少同名同单位指标');
  const compare=R.compare(p,m,detail(p,m),q,n,detail(q,n));
  const rows=compare.rows.filter(z=>z.key===key);
  const report={format:'chiprelay-knowledge/1',id:x.id,rev:x.rev,title:x.note.title,author:x.actor,review:x.decision,conditions:x.note,confidence:x.confidence,
   source:x.source,target:compare.target,checks:compare.checks.filter(c=>c.changed),warnings:compare.warnings,rows,note:compare.note};
  if(action==='compare')return {report,canTrial:writer(q,n,actor)&&b.approved&&!x.uses.some(v=>v.dst===q.pid&&v.target.mid===n.id&&!v.result&&!v.retirement)};
  auth(writer(q,n,actor));current(b.approved,'请先批准目标验收计划');
  current(!x.uses.some(v=>v.dst===q.pid&&v.target.mid===n.id&&!v.result&&!v.retirement),'本模块已有未结束的试用');
  return {event:{...e,bound:b,target:evidence(q,n,key),reason:reason(),checks:report.checks,warnings:report.warnings,rows}}
 }
 return {apply,project,fixes,labels,note,writer,gaps,evidence,issues}
});
