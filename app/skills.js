'use strict';
(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./portfolio'),require('./circuit-policy'));
 else root.RelaySkills=make(root.Portfolio,root.CircuitPolicy)
})(globalThis,function(P,E){
 const check=P.check,edit=P.editable,types={limit:'超限与裕量',coverage:'测量覆盖',review:'复核清单'};
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const txt=(s,n)=>{check(typeof s==='string'&&s.trim()&&s.length<=n&&!s.includes('\0'),'请检查必填内容，最多 '+n+' 字');return s.trim()};
 const spec=v=>({name:txt(v?.name,72),description:txt(v.description,260),body:txt(v.body,16000),type:(check(Object.hasOwn(types,v.type),'请选择核查方式'),v.type),match:v.match?txt(v.match,60):''});
 const stamp=p=>[p.pid,p.version,p.revision,p.state.rev];
 const scope=(p,m)=>[m.id,m.v,m.electrical?.fingerprint||'',p.state.baseline,p.state.contracts?.[m.id]?.revision||0,E.bound(p.state,m),p.sos?.digest||'',m.electrical?.binding||'',p.state.interfaceEpoch?.[m.id]||0,p.state.budgetEpoch?.[m.id]||0];
 const pair=(pid,mid)=>JSON.stringify([pid,mid]);
 function parse(s){
  check(typeof s==='string'&&s.length<=18000,'说明文件过长');
  s=s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  const front=s.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if(s.startsWith('---\n'))check(front,'文件头未正确结束');
  const head=front?.[1]||'',body=txt(s.slice(front?.[0].length||0),16000);
  const prop=k=>{
   const lines=head.split('\n'),i=lines.findIndex(l=>l.startsWith(k+':'));if(i<0)return '';
   let v=lines[i].slice(k.length+1).trim();
   if(/^[|>][-+]?$/.test(v)){const part=[];for(const l of lines.slice(i+1)){if(/^\S/.test(l))break;part.push(l.trim())}v=part.join(' ')}
   return v.replace(/^(['"])(.*)\1$/,'$2').trim()
  };
  return {name:prop('name')||body.match(/^#\s+(.+)$/m)?.[1]||'',description:prop('description'),body}
 }
 function index(events,idx={cards:new Map(),heads:new Map(),pins:new Map(),runs:new Map()}){
  const {cards,heads,pins,runs}=idx;
  idx.feedback??=new Map();idx.byRun??=new Map();idx.byVersion??=new Map();
  for(const e of events){
   const v=cards.get(e.version);
   if(e.kind==='submit'){
    cards.set(e.id,{...e,grants:new Map()});heads.set(e.root,e.id)
   }else if(e.kind==='review')v.review=e;
   else if(e.kind==='publish')v.publish=e;
   else if(e.kind==='retire')v.retire=e;
   else if(e.kind==='share')v.grants.set(e.target,e);
   else if(e.kind==='bind'||e.kind==='unbind')pins.set(pair(e.pid,e.mid),e);
   else if(e.kind==='run'){
    idx.byRun.set(e.id,e);if(!idx.byVersion.has(e.version))idx.byVersion.set(e.version,[]);
    idx.byVersion.get(e.version).push(e);
    const key=pair(e.pid,e.mid);if(!runs.has(key))runs.set(key,[]);runs.get(key).push(e)
   }
   else if(e.kind==='feedback')idx.feedback.set(e.run,e);
   else check(false,'无效的 Skill 事件')
  }
  return idx
 }
 const available=(v,pid)=>!!(v?.publish&&!v.retire&&(v.pid===pid||v.grants.get(pid)?.enable));
 const access=(v,pid)=>v.pid===pid?v.publish?.id:v.grants.get(pid)?.id;
 const status=v=>v.retire?'已停用':v.publish?'已发布':!v.review?'待审核':v.review.approve?'待发布':'已退回';
 function matches(v,m){
  const f=v.spec.match.toLowerCase();if(!f)return true;
  return [m.name,m.basis,...(m.metrics||[])].some(x=>String(x||'').toLowerCase().includes(f))
 }
 function score(v,m){
  const t=m.electrical||{},k=v.spec.type;
  return (v.spec.match?1:0)+(k==='limit'&&t.failed?6:k==='coverage'&&(!t.total||t.valid<t.total||t.stale)?5:k==='review'&&m.code==='pending'?4:0)
 }
 function report(p,m,v,d){
  const a=p.state.contracts?.[m.id],t=d.meta;
  check(a?.approved&&!E.outdated(p.state,m)&&m.measurement>a.engineeringVersion&&m.measurement>E.bound(p.state,m)&&t.run&&!t.stale,'缺少当前已批准计划下的有效数据，请先到电路验收核对版本并补测',409);
  check(t.fingerprint===m.electrical.fingerprint&&t.run===m.electrical.run&&t.binding===m.electrical.binding,'工程读数已变化',409);
  const type=v.spec.type,results=[],limits=new Map(d.plan.metrics.map(k=>[k.key,k]));
  let failed=0,missing=0;
  for(const x of d.rows){
   const k=limits.get(x.key);check(k,'原始指标缺失',409);
   const miss=!Number.isFinite(x.value)||!Number.isFinite(x.margin);
   const kind=miss?'无效或缺测':x.margin<0?'超限':'达标';
   if(miss)missing++;else if(x.margin<0)failed++;
   results.push({row:x.id||'',source:x.source||'',metric:k.key,condition:x.case,unit:k.unit,limit:k.op+' '+k.limit,value:miss?null:x.value,margin:miss?null:+x.margin.toPrecision(8),kind})
  }
  check(results.length>0&&results.length===t.total&&t.failed===failed&&t.valid===t.total-missing,'计划与读数数量不符',409);
  const order=type==='limit'?['超限','无效或缺测','达标']:['无效或缺测','超限','达标'];
  const relevant=x=>Number(!!v.spec.match&&x.metric.toLowerCase().includes(v.spec.match.toLowerCase()));
  results.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||relevant(b)-relevant(a)||a.metric.localeCompare(b.metric)||(a.margin??0)-(b.margin??0));
  const focus=results.slice(0,8).map((x,i)=>({ref:'E'+(i+1),...x}));
  const next=type==='coverage'?(missing?'补齐缺失或无效的读数，核对单位和工况标签。':'计划内的读数齐全，仍需检查超限项。'):type==='review'?[missing?'先补齐缺测工况。':'',failed?'复核超限原因及处置。':'','比对规格与原始读数，确认版本，再由独立成员复核。'].join(''):failed?'保持网表与测量口径一致，复验超限工况并对照裕量。':missing?'存在缺测或无效读数，请补齐后再判定裕量。':'核对最小裕量、模型版本和覆盖边界。';
  return {type,engineering:p.version,baseline:p.state.baseline,plan:a.revision,measurement:m.measurement,run:t.run,revision:t.revision||'',binding:t.binding,fingerprint:t.fingerprint,runHash:t.runHash||'',total:t.total,valid:t.total-missing,missing,failed,focus,next}
 }
 const outcomes={solved:'复测确认有效',useful:'有帮助，待复测',miss:'未解决',wrong:'建议有误'};
 function stats(ctx,p,idx,v){
  const used=new Set(),modules=new Set(),scopes=new Map();
  const r={runs:0,projects:0,modules:0,solved:0,useful:0,miss:0,wrong:0,reviewed:0};
  for(const run of idx.byVersion?.get(v.id)||[]){
   if(!ctx.visible.has(run.pid)||!available(v,run.pid)||run.access!==access(v,run.pid))continue;
   if(v.pid!==p.pid&&run.pid!==p.pid)continue;
   used.add(run.pid);modules.add(pair(run.pid,run.mid));r.runs++;
   const f=idx.feedback?.get(run.id);
   if(f){r.reviewed++;r[f.outcome]++;if(run.pid===p.pid){
    const key=f.process+' / '+f.topology;
    if(!scopes.has(key))scopes.set(key,{name:key,count:0,solved:0,wrong:0,miss:0});
    const a=scopes.get(key);a.count++;if(f.outcome!=='useful')a[f.outcome]++
   }}
  }
  r.projects=used.size;r.modules=modules.size;r.scopes=[...scopes.values()];return r
 }
 function view(ctx,p,idx,m){
  const {cards,heads,pins,runs}=idx,editor=edit(p.role),lead=p.role==='owner',review=P.reviewable(p.role);
  const library=[];
  for(const v of cards.values()){
   const local=v.pid===p.pid,active=available(v,p.pid);
   if(!active&&!(local&&(editor||review)))continue;
   if(m&&(!active||!matches(v,m)))continue;
   const x={id:v.id,root:v.root,rev:v.rev,spec:v.spec,local,state:status(v),active,at:v.at};
   if(local)Object.assign(x,{fromRun:v.fromRun,author:v.actor,reviewer:v.review?.actor,reason:v.review?.reason,publisher:v.publish?.actor,stopped:v.retire?.reason,latest:heads.get(v.root)===v.id,
    canReview:review&&!v.review&&ctx.actor!==v.actor,canPublish:lead&&!!v.review?.approve&&!v.publish,canStop:lead&&active,
    grants:lead?[...v.grants].filter(([,g])=>g.enable).map(([pid,g])=>({pid:ctx.visible.has(pid)?pid:null,grant:g.id})):[]});
   x.usage=stats(ctx,p,idx,v);if(m)x.score=score(v,m);
   library.push(x)
  }
  library.sort((a,b)=>(b.score||0)-(a.score||0)||b.at.localeCompare(a.at)||b.rev-a.rev);
  const data={library,editor,lead,stamp:stamp(p)};
  if(!m)return data;
  const pin=pins.get(pair(p.pid,m.id)),v=cards.get(pin?.version);
  const bound=pin?.kind==='bind',allowed=bound&&available(v,p.pid);
  data.pin=bound?{id:pin.id,version:allowed?v.id:null,rev:allowed?v.rev:null,valid:!!allowed&&pin.access===access(v,p.pid)&&eq(pin.scope,scope(p,m)),by:pin.actor}:null;
  data.last=pin?.id||'';
  data.history=(runs.get(pair(p.pid,m.id))||[]).slice().reverse().map(r=>{
   const c=cards.get(r.version),current=bound&&pin.id===r.pin&&data.pin.valid&&r.result.engineering===p.version&&r.result.baseline===p.state.baseline&&r.result.measurement===m.measurement&&r.result.run===m.electrical?.run&&!m.electrical.stale&&!E.outdated(p.state,m);
   const meta={id:r.id,at:r.at,actor:r.actor,current:!!current,mode:r.mode};
   if(c?.pid!==p.pid&&(!available(c,p.pid)||r.access!==access(c,p.pid)))return {...meta,hidden:true};
   const f=idx.feedback?.get(r.id);
   const feedback=f?{outcome:f.outcome,reason:f.reason,process:f.process,topology:f.topology,actor:f.actor,at:f.at,reference:f.reference}:null;
   return {...meta,feedback,canRate:!f&&available(c,p.pid)&&review&&ctx.actor!==r.actor&&ctx.actor!==m.owner,canDraft:!!f&&f.outcome==='solved'&&editor&&available(c,p.pid),name:c.spec.name,rev:c.rev,version:c.id,result:r.result,model:r.model,advice:r.advice}
  });
  return data
 }
 function apply(ctx,d){
  const {actor,events,at,id}=ctx,p=ctx.get(d.pid),idx=ctx.idx||index(events),{cards,heads,pins}=idx;
  const m=d.mid?p.mods.find(m=>m.id===d.mid):null;
  if(d.mid)check(m,'模块不存在',409);
  if(d.action==='list')return view(ctx,p,idx,m);
  check(eq(d.stamp,stamp(p)),'项目、权限或交付版本已变化，请刷新',409);
  const owner=p.role==='owner',editor=edit(p.role),v=cards.get(d.version),e={id,kind:d.action,pid:p.pid,actor,at,stamp:stamp(p)};
  const permit=ok=>check(ok,'当前项目未授权此操作',403);
  if(d.action==='feedback'){
   const r=idx.byRun?.get(d.run);
   permit(m&&r&&r.pid===p.pid&&r.mid===m.id&&r.version===v?.id&&available(v,p.pid)&&r.access===access(v,p.pid));
   permit(P.reviewable(p.role)&&actor!==r.actor&&actor!==m.owner);
   check(!idx.feedback.has(r.id),'本次执行已经评价',409);
   check(Object.hasOwn(outcomes,d.outcome),'请选择复核结果');
   if(d.outcome==='solved'){
    const a=p.state.contracts?.[m.id],t=m.electrical;
    check(a?.approved&&t?.total>0&&!E.defects(p.state,m,3).length&&m.measurement>r.result.measurement&&t.run!==r.result.run,'需完成后续本版复测并独立复核后才能确认有效',409)
   }
   return {event:{...e,mid:m.id,version:v.id,run:r.id,access:r.access,outcome:d.outcome,process:txt(d.process,90),topology:txt(d.topology,100),reason:txt(d.reason,500),reference:txt(d.reference,300),measurement:m.measurement||0,reviewRun:m.electrical?.run||null}}
  }
  if(d.action==='submit'){
   permit(editor);
   if(d.fromRun){
    const r=idx.byRun?.get(d.fromRun),card=cards.get(r?.version);
    permit(m&&r&&r.mid===m.id&&r.pid===p.pid&&available(card,p.pid)&&access(card,p.pid)===r.access&&idx.feedback.get(r.id)?.outcome==='solved');
    check(!v,'经验提炼必须作为新的候选方法提交');e.fromRun=r.id
   }
   if(d.version){
    permit(v&&v.pid===p.pid);
    check(heads.get(v.root)===v.id&&v.review&&(!v.review.approve||v.publish),'仅可从最新的已发布、已退回或已停用版本修订',409)
   }
   return {event:{...e,spec:spec(d.spec),root:v?.root||id,rev:(v?.rev||0)+1,parent:v?.id||''}}
  }
  if(['review','publish','share','retire'].includes(d.action)){
   permit(v&&v.pid===p.pid);e.version=v.id;
   if(d.action==='review'){
    permit(P.reviewable(p.role)&&actor!==v.actor);
    check(!v.review&&typeof d.approve==='boolean','该版本已审核或决定无效',409);
    return {event:{...e,approve:d.approve,reason:txt(d.reason,500)}}
   }
   permit(owner);
   if(d.action==='publish'){
    check(v.review?.approve&&!v.publish,'请先通过独立审核，已发布版本不能重复发布',409);
    return {event:e}
   }
   check(available(v,p.pid),'此版本尚未发布或已停用',409);
   if(d.action==='retire')return {event:{...e,reason:txt(d.reason,500)}};
   const target=d.enable?ctx.get(d.target).pid:[...v.grants].find(([,g])=>g.id===d.grant&&g.enable)?.[0];
   check(typeof d.enable==='boolean'&&target&&target!==p.pid&&!!v.grants.get(target)?.enable!==d.enable,'授权状态已变化',409);
   return {event:{...e,target,enable:d.enable}}
  }
  permit(editor);check(m,'请选择任务模块');
  const pin=pins.get(pair(p.pid,m.id));e.mid=m.id;
  check((pin?.id||'')===d.last,'绑定已变化，请刷新后再试',409);
  if(d.action==='unbind'){
   check(pin?.kind==='bind','此模块没有绑定',409);return {event:{...e,previous:pin.id}}
  }
  if(d.action==='bind'){
   permit(available(v,p.pid));check(matches(v,m),'Skill 的适用范围与当前模块不匹配',409);
   check(pin?.version!==v.id||pin.access!==access(v,p.pid)||!eq(pin.scope,scope(p,m)),'本模块已绑定该版本',409);
   return {event:{...e,version:v.id,access:access(v,p.pid),scope:scope(p,m),previous:pin?.id||''}}
  }
  check(['run','preview'].includes(d.action),'不支持的 Skill 操作');
  permit(pin?.kind==='bind'&&v&&pin.version===v.id&&available(v,p.pid)&&access(v,p.pid)===pin.access);
  check(eq(pin.scope,scope(p,m))&&matches(v,m),'模块计划或基线已变化，请核对后重新绑定',409);
  const result=report(p,m,v,ctx.detail(p,m));
  if(d.action==='preview')return {result,spec:v.spec,access:pin.access};
  check(d.mode==='rule'||d.mode==='model'&&ctx.advice&&ctx.model,'调用方式无效');
  return {event:{...e,pin:pin.id,access:pin.access,version:v.id,result,mode:d.mode,...(d.mode==='model'?{model:ctx.model,advice:ctx.advice,input:ctx.input}:{})}}
 }
 return {parse,types,outcomes,spec,apply,index,stamp,available,access,scope,pair,eq}
});
