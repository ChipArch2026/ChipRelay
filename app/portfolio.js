'use strict';
// One event per project per change. Team and local workspaces share the same rules.
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();else root.Portfolio=factory();
})(globalThis,function(){
 const E=typeof module==='object'?require('./circuit-policy'):globalThis.CircuitPolicy;
 const B=typeof module==='object'?require('./chip-budget'):globalThis.ChipBudget;
 const I=typeof module==='object'?require('./interface'):globalThis.RelayInterface;
 const T=typeof module==='object'?require('./tech-review'):globalThis.TechReview;
 const Product=typeof module==='object'?require('./product'):globalThis.ProductReview;
 const Intake=typeof module==='object'?require('./intake'):globalThis.EvidenceIntake;
 const stages=['立项','架构评审','设计冻结','集成验证','流片评审','样片验证','量产导入'];
 const editable=r=>['owner','editor','legacy'].includes(r);
 const reviewable=r=>['owner','reviewer','legacy'].includes(r);
 function check(ok,msg,status=400){if(!ok)throw Object.assign(new Error(msg),{status})}
 function str(v,max=96){check(typeof v==='string'&&v.trim()&&v.trim().length<=max,'请补齐必填内容，限制 '+max+' 字');return v.trim()}
 function day(s){check(/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s,'请填写有效日期');return s}
 const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
 const add=(s,n)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10);
 const blank=()=>({rev:0,baseline:0,profile:null,ips:[],changes:[],work:[],gate:null,history:[],audit:[]});
 const match=(ip,a)=>ip.name===a.name&&ip.process===a.process&&ip.version===a.from;
 const pending=s=>s.changes.filter(c=>!c.closed);
 const gateValid=(s,x)=>s.gate&&s.gate.version===x.version&&s.gate.baseline===s.baseline&&(!(s.profile?.stage>=2&&s.profile.stage<=4)||s.gate.circuitRules===1);
 function blockers(s,x){
  const r=[];
  if(x.sosFlags?.bound&&(!x.sos||!x.sosFlags.configured))r.push(x.sos?'SOS 工作区未连接':'待绑定 SOS 基线');
  if(!s.profile)r.push('待登记里程碑');
  if(!s.ips.length&&s.profile?.stage>=2)r.push('未登记设计基线');
  if(pending(s).length)r.push(pending(s).length+' 项变更未关闭');
  if(s.work.some(w=>!w.closed))r.push('尚有未结交付任务');
  if(s.profile?.stage>=3&&s.profile.stage<=4){
   if(!x.mods.length)r.push('缺少工程模块');
   else if(x.mods.some(m=>m.code!=='done'))r.push('工程模块尚未全部复核');
   else if(x.mods.some(m=>E.bound(s,m)>0&&(!m.measurement||m.measurement<=E.bound(s,m))))r.push(s.interfaceAfter?'接口或设计基线调整后尚未完成工程复验':s.budgetAfter?'设计基线或预算调整后尚未完成工程复验':'IP 升级后尚未完成本版工程复验');
  }
  return [...r,...Product.blockers(s,x),...E.gaps(s,x),...B.blockers(s,x),...I.blockers(s,x),...T.blockers(s,x)]
 }
 const stageLabel=(s,x)=>!s.profile?'待登记':s.gate&&(!gateValid(s,x)||blockers(s,x).length)?'需重审':blockers(s,x).length?'待处理':s.gate?.approved?'阶段通过':s.gate?'待复核':'待提审';
 const status=c=>c.closed?(c.plan==='up'?'已升级':'例外保留'):c.ready?'待复核':!c.plan?'待决策':c.returned?'已退回':'待补证据';
 function apply(before,a,x){
  const s=structuredClone(before),{actor,role,time,version}=x;
  check(a&&typeof a==='object','操作无效');
  const own=role==='owner',edit=editable(role),review=reviewable(role);
  const member=n=>{check(x.members.some(m=>m.name===n&&editable(m.role)),'请选择当前项目有设计权限的成员');return n};
  const permit=ok=>check(ok,'当前角色不能执行此操作',403);
  const detail=()=>str(a.reason,500);
  const independent=people=>permit(review&&!people.includes(actor));
  const c=s.changes.find(c=>c.id===a.id&&!c.closed);
  const w=s.work.find(w=>w.id===a.id&&!w.closed);
  const needChange=()=>check(c,'该变更已关闭或不存在',409);
  let message='',reset=true;
  const snapshot=()=>{s.baseline++;s.history.push({baseline:s.baseline,ips:structuredClone(s.ips),actor,time,version,message})};
  switch(a.kind){
   case 'productPlan':case 'productDecision':message=Product.apply(s,a,x);break
   case 'capturePlan':case 'captureDecision':message=Intake.apply(s,a,x);s.contractRev=(s.contractRev||0)+1;break
   case 'techPublish':case 'techDecision':case 'techAssign':case 'techProof':case 'techClose':message=T.apply(s,a,x);break
   case 'interfacePlan':case 'interfaceAck':case 'interfaceDecision':case 'interfaceVerify':message=I.apply(s,a,x);break
   case 'budgetPlan':case 'budgetDecision':message=B.apply(s,a,x);break
   case 'contract':{
    const m=x.mods.find(m=>m.id===a.mid);
    check(m?.electrical,'未找到本版工程模块');
    permit(own||edit&&actor===m.owner);
    const record={};
    for(const key of Object.keys(E.fields))record[key]=str(a.fields?.[key],500);
    const book=s.contracts??={},prev=book[m.id];
    check(!prev||prev.returned||E.outdated(s,m)||JSON.stringify(record)!==JSON.stringify(prev.fields),'计划没有变化');
    s.contractRev=(s.contractRev||0)+1;
    book[m.id]={fields:record,fingerprint:m.electrical.fingerprint,after:E.bound(s,m),interfaceEpoch:s.interfaceEpoch?.[m.id]||0,budgetEpoch:s.budgetEpoch?.[m.id]||0,author:actor,time,revision:s.contractRev,change:detail()};
    message=m.name+' · 提交验收计划 C'+s.contractRev+' · '+book[m.id].change;break
   }
   case 'contractDecision':{
    const m=x.mods.find(m=>m.id===a.mid),item=s.contracts?.[a.mid];
    check(m&&item&&!item.approved&&!item.returned&&!E.outdated(s,m),'计划已变化，请重新提交',409);
    independent([item.author,m.owner]);
    Object.assign(item,{approved:a.approve===true,returned:a.approve!==true,reviewer:actor,at:time,decision:detail(),engineeringVersion:version});
    message=m.name+' · 计划 C'+item.revision+(item.approved?' 已批准 · ':' 退回 · ')+item.decision;break
   }
   case 'evidence':{
    permit(edit);check(Object.hasOwn(E.labels,a.category),'未知签核项');
    const artifact=x.artifact;
    check(artifact&&artifact.bytes>0&&artifact.digest,'需要上传证据附件');
    const book=s.signoffs??={};
    const captured=x.mods.filter(m=>m.electrical?.intake&&!m.electrical.stale&&!E.captureGap(s,m,x)).map(m=>({mid:m.id,...m.electrical.intake,seq:m.electrical.run}));
    book[a.category]={...artifact,...(captured.length?{captured}:{}),submission:s.rev+1,author:actor,time,version,baseline:s.baseline,contractRev:s.contractRev||0,scope:detail(),result:str(a.result,200)};
    message=E.labels[a.category]+' · 收到报告 '+artifact.name+' · '+artifact.digest;break
   }
   case 'evidenceDecision':{
    const item=s.signoffs?.[a.category];
    check(item&&!item.approved&&!item.returned&&E.current(item,s,x),'报告已过期或已处理',409);
    independent([item.author]);
    check(a.digest===item.digest,'报告内容已变化',409);
    Object.assign(item,{approved:a.approve===true,returned:a.approve!==true,at:time,reviewer:actor,decision:detail()});
    message=E.labels[a.category]+(item.approved?' · 复核通过 · ':' · 退回 · ')+item.decision;break
   }
   case 'profile':{
    permit(own);
    const stage=s.profile?.stage??Number(a.stage);
    check(Number.isInteger(stage)&&stages[stage],'阶段无效');
    const from=s.profile;
    const profile={line:str(a.line),team:str(a.team),lead:member(a.lead),stage,due:day(a.due),scope:str(a.scope,360)};
    check(JSON.stringify(profile)!==JSON.stringify(from),'项目信息没有变化');
    message=(from?'调整计划 · '+from.due+' → '+profile.due+' · '+detail():'登记项目 · '+stages[stage]+' · '+profile.due)+' · '+profile.line+' / '+profile.team+' / '+profile.lead;
    s.profile=profile;break
   }
   case 'ip':{
    permit(own);check(s.profile,'先登记项目计划');
    const ip={name:str(a.name),process:str(a.process),version:str(a.version),path:str(a.path,180),maturity:str(a.maturity),source:str(a.source,300)};
    check(!s.ips.some(i=>i.path===ip.path),'该层次已绑定 IP，版本更新请走变更流程');
    check(!s.changes.some(c=>match(ip,c)),'该版已涉及本项目变更，请先核对现行版本');
    if(a.mid){check(x.mods.some(m=>m.id===a.mid),'模块无效');ip.mid=a.mid}
    s.ips.push(ip);message='登记 '+ip.path+' · '+ip.name+' '+ip.version;snapshot();break
   }
   case 'issue':{
    permit(edit);
    const name=str(a.name),process=str(a.process),from=str(a.from),to=str(a.to);
    const hits=s.ips.filter(i=>match(i,a));
    check(hits.length&&from!==to,'没有匹配的引用或版本相同');
    check(!pending(s).some(k=>k.name===name&&k.process===process&&k.from===from),'同一来源版本已有待处理变更',409);
    const id=str(a.id,48);check(!s.changes.some(k=>k.id===id),'变更编号重复',409);
    const reason=detail(),tests=[...new Set(str(a.tests,600).split(/\n/).map(v=>v.trim()).filter(Boolean))];
    check(tests.length>0&&tests.length<=20,'请填写 1 至 20 项补验要求');
    s.changes.push({id,name,process,from,to,reason,tests,allowHold:a.allowHold===true,paths:hits.map(i=>i.path),creator:actor,due:day(a.due),owner:s.profile.lead,evidence:[],created:time});
    message=id+' · '+name+' '+from+' → '+to+' · '+reason;break
   }
   case 'decide':{
    permit(own);needChange();
    check(!c.ready,'已提交复核，请等待退回');
    check(a.plan==='up'||a.plan==='hold'&&c.allowHold,'本变更不允许保留旧版');
    Object.assign(c,{plan:a.plan,by:actor,owner:member(a.owner),due:day(a.due),basis:detail(),evidence:[],returned:'',ready:false});
    message=c.id+' · '+(c.plan==='up'?'申请升级':'申请例外保留')+' · '+c.owner+' · '+c.due+' · '+c.basis;break
   }
   case 'proof':{
    needChange();permit(edit&&(actor===c.owner||own));
    check(c.plan&&!c.ready,'先选择方案或等待复核');
    const required=checks(c);
    check(Array.isArray(a.proofs)&&a.proofs.length===required.length,'补验材料不全');
    const proofs=a.proofs.map(t=>str(t,400));
    check(new Set(proofs).size===proofs.length,'请标明各项证据的具体位置或章节');
    Object.assign(c,{evidence:proofs,submitter:actor,ready:true,returned:'',version,baseline:s.baseline});
    message=c.id+' · 提交复核 · '+proofs.join(' / ');break
   }
   case 'review':{
    needChange();check(c.ready,'尚未提交完整证据');independent([c.creator,c.by,c.submitter,c.owner]);
    const reason=detail();
    if(a.approve===true){
     check(c.version===version&&c.baseline===s.baseline,'设计或基线已变更，请退回补证',409);
     check(c.paths.every(path=>s.ips.some(i=>i.path===path&&match(i,c))),'引用已变化',409);
     if(c.plan==='up'){
      for(const ip of s.ips.filter(i=>match(i,c))){ip.version=c.to;ip.source=c.evidence[0];ip.maturity='项目批准'}
     }
     Object.assign(c,{closed:true,reviewer:actor,decision:reason,closedAt:time,ready:false});
     message=c.id+' · '+status(c)+' · '+reason;
     if(c.plan==='up'){
      const roots=s.ips.filter(i=>c.paths.includes(i.path)).map(i=>i.mid);
      c.affected=E.impacts(x.mods,roots);
      if(!roots.length||roots.some(id=>!x.mods.some(m=>m.id===id)))s.requireAfter=version;
      else for(const mid of c.affected)(s.circuitAfter??={})[mid]=version;
      snapshot()
     }
    }else{
     c.ready=false;c.returned=reason;c.evidence=[];message=c.id+' · 退回补证 · '+reason;
    }break
   }
   case 'task':{
    permit(own);check(s.profile,'先登记项目计划');
    const start=day(a.start),end=day(a.end),percent=Number(a.percent);
    check(start<=end&&Number.isInteger(percent)&&percent>=1&&percent<=100,'请核对排期与占用比例（1–100）');
    check(!a.id||w,'任务不存在或已关闭');
    check(!w||!w.ready,'已送审，请先复核');
    const vals={name:str(a.name),owner:member(a.owner),start,end,percent,resource:str(a.resource),deliverable:str(a.deliverable,300)};
    if(a.productTasks!==undefined){
     check(!w,'请新建复测批次，不能覆盖已有交付');
     vals.productRefs=Product.refsFor(s,x,a.productTasks);
     vals.productVersion=version;vals.productBaseline=s.baseline
    }
    if(w)Object.assign(w,vals);else s.work.push({id:'T'+(s.rev+1),...vals});
    message=(w?'调整':'安排')+(vals.productRefs?'复测批次 · '+vals.productRefs.map(r=>r.id).join('、'):'')+' · '+vals.name+' · '+vals.owner+' · '+start+' 至 '+end+' · '+percent+'% · '+vals.resource;break
   }
   case 'deliver':{
    check(w&&!w.ready,'任务已完成或已在复核');permit(edit&&(w.owner===actor||own));
    const batch=Product.status(s,x,w);
    if(batch){check(!batch.outstanding,batch.summary,409);w.batchSummary=batch.summary;w.reviewedSpecs=w.productRefs.map(z=>Product.last(Product.list(s).find(t=>t.id===z.spec)).revision)}
    Object.assign(w,{ready:true,submitter:actor,proof:detail(),version,baseline:s.baseline});
    message=w.id+' · 提交交付件 · '+w.proof;break
   }
   case 'accept':{
    check(w?.ready,'交付件未提交');independent([w.owner,w.submitter]);
    if(a.approve===true)check(w.version===version&&w.baseline===s.baseline,'设计或基线已变化，请退回',409);
    if(a.approve===true&&w.productRefs){
     const batch=Product.status(s,x,w);
     check(!batch.outstanding&&w.productRefs.every((z,i)=>w.reviewedSpecs?.[i]===Product.last(Product.list(s).find(t=>t.id===z.spec)).revision),'规格或证据已变更，请退回重新核对',409)
    }
    Object.assign(w,{ready:false,closed:a.approve===true,reviewer:actor,reason:detail()});
    message=w.id+' · '+(w.closed?'验收通过':'退回')+' · '+w.reason;break
   }
   case 'submitStage':{
    permit(own);check(!gateValid(s,x)||!s.gate.circuitRules,'当前阶段已经提交');
    const gaps=blockers(s,x);check(!gaps.length,gaps.join('，'),409);
    s.gate={actor,version,baseline:s.baseline,proof:detail(),stage:s.profile.stage,time,circuitRules:1};
    reset=false;message=stages[s.profile.stage]+' · 提交阶段评审 · '+s.gate.proof;break
   }
   case 'reviewStage':{
    check(s.gate&&!s.gate.approved,'没有待评审的阶段');independent([s.gate.actor]);
    const reason=detail();
    if(a.approve===true){
     check(gateValid(s,x)&&!blockers(s,x).length,'计划或设计已变化，请重新提审',409);
     Object.assign(s.gate,{approved:true,reviewer:actor,reason,at:time});
     reset=false
    }
    message=stages[s.profile.stage]+(a.approve===true?' · 阶段通过 · ':' · 退回评审 · ')+reason;break
   }
   case 'advance':{
    permit(own);check(s.gate?.approved&&gateValid(s,x)&&!blockers(s,x).length,'当前阶段未通过或已失效',409);
    check(stages[s.profile.stage+1],'已到最后阶段');
    s.profile.stage++;s.profile.due=day(a.due);message='进入'+stages[s.profile.stage]+' · '+a.due;break
   }
   default:check(false,'不支持的管理操作')
  }
  if(!T.kinds.includes(a.kind)&&!['submitStage','reviewStage','advance','task','deliver','accept'].includes(a.kind))s.techEpoch=s.rev+1;
  if(reset&&s.gate){message+=' · 原阶段评审失效或已归档';s.gate=null}
  s.rev++;s.audit.push({seq:s.rev,time,actor,message,version,baseline:s.baseline});
  return s
 }
 function checks(c){return c.plan==='hold'?['保留旧版的适用条件与范围','缺陷不触发的验证依据及复查条件']:['新版 IP 交付清单及版本来源',...c.tests]}
 function conflicts(projects){
  const groups=new Map(),out=[];
  for(const p of projects)for(const w of p.state.work.filter(w=>!w.closed)){
   for(const key of ['人员 · '+w.owner,...(w.resource==='无'?[]:['资源 · '+w.resource])]){
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({...w,pid:p.pid,project:p.name})
   }
  }
  for(const [key,jobs] of groups){
   const dates=[...new Set(jobs.flatMap(j=>[j.start,add(j.end,1)]))].sort();
   for(const [i,date] of dates.entries()){
    const list=jobs.filter(j=>j.start<=date&&j.end>=date),sum=list.reduce((n,j)=>n+j.percent,0);
    if(sum>100)out.push({key,date,end:add(dates[i+1],-1),sum,list})
   }
  }
  return out
 }
 function brief(ps,date=today()){
  const items=[];
  for(const p of ps){
   const s=p.state,plan=s.profile;
   const note=t=>items.push(p.name+' · '+t);
   for(const t of Product.backlog(s,p))note(t.specs.join(' / ')+' · '+t.metric+' · '+(t.condition||t.reason)+' · '+t.owner+' / '+t.due+(t.due<date?' 已超期':'')+' · '+(t.job?'已关联 '+t.job:t.condition?'待排期':'待处理'));
   for(const gap of T.blockers(s,p))note(gap);
   for(const j of T.jobs(s))if(!j.closed)note(j.id+' '+j.title+' · '+j.owner+' / '+j.due+(j.due<date?' 已超期':''));
   for(const item of I.list(s)){
    const v=I.latest(item),r=I.evaluate(s,p,item),g=s.profile?.stage>=3?r.gaps:r.gaps.slice(0,r.planCount);
    if(g.length)note(item.id+' '+v.plan.name+' · '+v.plan.txOwner+' → '+v.plan.rxOwner+' · '+g.slice(0,5).join('，'))
   }
   for(const b of s.chipBudgets||[]){
    const v=B.latest(b),r=B.evaluate(s,p,b);
    if(r.gaps.length)note(b.id+' '+v.plan.name+' · '+r.gaps.slice(0,4).join('，')+(r.worst?' · 最坏已测工况 '+r.worst.name+' '+B.fmt(r.worst.value)+' / '+v.plan.limit+' '+v.plan.unit:''))
   }
   if(!plan){note('缺少里程碑与负责人');continue}
   for(const m of p.mods.filter(m=>m.electrical)){
    const t=m.electrical;
    if(t.failed||t.valid<t.total||t.stale)note(m.name+' · '+t.failed+' 项超限，'+(t.total-t.valid)+' 项证据不完整，负责人 '+m.owner);
   }
   if(stageLabel(s,p)!=='阶段通过'&&plan.due<=add(date,7))note(stages[plan.stage]+(plan.due<date?'已超期':'临近')+' '+plan.due+' / '+plan.lead+' / '+stageLabel(s,p));
   for(const c of pending(s))note(c.id+' '+c.name+' '+status(c)+' / '+c.owner+' / '+c.due+(c.due>plan.due?' 晚于里程碑':''));
   for(const w of s.work.filter(w=>!w.closed&&(w.end<date||w.end>plan.due)))note(w.name+' / '+w.owner+' / '+w.end+(w.end<date?' 已超期':' 晚于里程碑'));
   if(s.gate&&!gateValid(s,p))note('工程已更新，请重新发起阶段评审');
  }
  for(const c of conflicts(ps))items.push(c.key+' '+c.date+' 至 '+c.end+' 占用 '+c.sum+'% / '+c.list.map(w=>w.project+'·'+w.name).join('、'));
  return items
 }
 function insights(ps){
  const empty=()=>({rounds:0,samples:0,ok:0,chosen:0}),via={baseline:empty(),rules:empty(),model:empty(),unverified:empty()},ai=empty(),hits=new Map();
  for(const p of ps)for(const m of p.mods){
   for(const r of m.roundStats||[])if(Object.hasOwn(via,r.via))for(const out of [via[r.via==='model'&&r.receipt===false?'unverified':r.via],ai]){
    out.rounds++;out.samples+=r.samples;if(r.ok)out.ok++;if(r.chosen)out.chosen++
   }
   if(!m.electrical||m.electrical.stale||E.outdated(p.state,m)||!p.state.contracts[m.id].approved||m.measurement<=p.state.contracts[m.id].engineeringVersion)continue;
   for(const k of m.electrical.totals||[])if(k.failed){
    const id=JSON.stringify([k.key,k.op,k.limit,k.unit]);
    if(!hits.has(id))hits.set(id,{label:k.key+' '+k.op+' '+k.limit+' '+k.unit,by:new Map(),failures:0});
    const row=hits.get(id);row.by.set(p.pid,p.name);row.failures+=k.failed
   }
  }
  const repeated=[...hits.values()].filter(x=>x.by.size>1).map(x=>({label:x.label,projects:[...x.by.values()],failures:x.failures})).sort((a,b)=>b.projects.length-a.projects.length||b.failures-a.failures);
  return {via,ai,repeated}
 }
 return {product:Product,insights,stages,editable,reviewable,blank,apply,match,pending,status,stageLabel,gateValid,blockers,checks,conflicts,brief,today,add,check}
});
