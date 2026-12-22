'use strict';
// Both entry points use the same counters. Only compact, ACL-scoped rows leave the team service.
const RelayHub=(()=>{
 function summary(C,p){
  const state=C.statuses(p);
  const modules=p.mods.map(m=>{
   const s=m.study,r=C.last(m),st=state[m.id];
   const current=!!s&&r?.seq===s.seq&&!st.stale&&m.v===1;
   const valid=current&&st.code==='done'&&m.review?.run===r.seq;
   const adopted=valid&&s.choice?.action==='adopt'&&m.review.seq===s.choice.review;
   return {mid:m.id,title:m.plan.name,owner:m.plan.owner,label:st.label,risk:st.code!=='done',reason:st.reason,
    aiTasks:m.tasks.filter(t=>t.ai).map(t=>t.n),changed:!!s&&!current,
    rows:(s?.roundStats||[]).map((x,j)=>({...x,round:j+1,adopted:!!adopted&&x.chosen,reviewed:!!valid&&x.chosen,decision:x.chosen&&s.choice?s.choice.action:'',why:x.chosen?s.choice?.reason||'':''}))}
  });
  return {pid:p.id,name:p.name,version:p.version,modules,refs:(p.citations||[]).flatMap(c=>c.items.filter(x=>x.pid!==p.id).map(x=>({pid:x.pid,key:x.key,seq:c.seq,kind:c.kind})))}
 }
 function scope(records){
  const visible=new Set(records.map(p=>p.pid));
  return records.map(p=>({...p,refs:p.refs.filter(x=>visible.has(x.pid))}))
 }
 function aggregate(projects,team){
  const all=scope(projects),modules=all.flatMap(p=>p.modules.map(m=>({...m,pid:p.pid,project:p.name,version:p.version})));
  const rows=modules.flatMap(m=>m.rows.map(r=>({...r,pid:m.pid,mid:m.mid,project:m.project,title:m.title,version:m.version,changed:m.changed})));
  const attributed=rows.filter(r=>r.via==='model'),model=attributed.filter(r=>!team||r.receipt);
  const reuse=all.flatMap(to=>to.refs.map(r=>({...r,to:to.name,target:to.pid,from:all.find(p=>p.pid===r.pid).name})));
  return {all,modules,rows,model,unverified:attributed.length-model.length,reuse,risks:modules.filter(m=>m.risk),
   count:[new Set(model.map(r=>r.pid)).size,model.length,model.filter(r=>r.ok).length,model.filter(r=>r.chosen).length,model.filter(r=>r.reviewed).length,model.filter(r=>r.adopted).length]}
 }
 const esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const b=(v,t,cls='')=>'<button type="button" class="'+cls+'" data-hub="'+esc(v)+'">'+esc(t)+'</button>';
 const row=(p,body,cta)=>'<div class="hrow"><div>'+body+'</div>'+b((p.round?'round:':'module:')+p.pid+':'+p.mid+(p.round?':'+p.round:''),cta,'hlink')+'</div>';
 const empty=t=>'<p class="hempty">'+t+'</p>';
 const tag=(t,cls='')=>'<span class="htag '+cls+'">'+esc(t)+'</span>';
 const roles=['研发负责人','项目负责人','设计工程师','验证工程师'];
 function view(records,team,role=0,focus=0){
  const d=aggregate(records,team),labels=['模型参与项目','模型建议','仿真达标','获推荐','当前已复核','工程采纳'];
  if(!team){labels[4]='当前已自检';labels[5]='本地采纳'}
  const route=[
   ['查看 AI 设计成效','按项目回查候选、复核与采纳依据','notes','查看经验库'],
   ['追踪项目交付','查看责任人、未关闭变更与阶段阻塞','manage','查看研发总览'],
   ['开展设计实验','设定变量与约束，逐轮对照原始仿真结果','study','打开通用实验'],
   ['复核电路结果','核对工况覆盖和超限项，重新检查失效证据',team?'circuit':'history',team?'进入电路验收':'查看后仿归档']
  ][role];
  const proof=d.model.filter(r=>[true,true,r.ok,r.chosen,r.reviewed,r.adopted][focus]);
  const risks=d.risks.map(m=>row(m,'<strong>'+esc(m.title)+'</strong> '+tag(m.label,'warn')+'<small>'+esc(m.project+' · '+m.owner+' · '+m.reason)+'</small>','查看模块')).join('');
  const archive=proof.map(r=>row(r,'<strong>R'+r.round+'　'+esc(r.setting)+'</strong> '+tag(!r.ok?'未达标':r.adopted?'已采纳':r.decision==='decline'?'未采纳':r.reviewed?(team?'已复核':'已自检'):r.chosen?'推荐':'已达标',r.ok?'':'warn')+(r.changed?tag('历史版本','warn'):'')+'<small>'+esc(r.project+' · '+r.title+' · '+r.model+' · '+r.passed+'/'+r.samples+' 工况满足硬门限')+'</small><div class="hwhy">'+esc(r.why||r.reason)+'</div>','核对依据')).join('');
  const uses=d.reuse.map(x=>'<div class="hrow"><div><strong>'+esc(x.from)+' → '+esc(x.to)+'</strong><small>'+esc(x.key+' · 目标记录 #'+x.seq)+'</small></div>'+b('notes:'+x.target+':'+x.seq,'查看引用','hlink')+'</div>').join('');
  const riskPanel='<section class="hpanel"><h3>待处理模块 <i>'+d.risks.length+'</i></h3>'+(risks||empty('当前范围内没有待处理模块。'))+'</section>';
  const decisions='<section class="hpanel"><h3>'+labels[focus]+' · 逐轮依据</h3>'+(archive||empty('此口径暂无记录。'))+'</section>';
  const experience='<section class="hpanel"><h3>跨项目引用 <i>'+d.reuse.length+'</i></h3>'+(uses||empty('新项目引用历史依据后，在此显示来源与去向。'))+'</section>';
  return '<div class="rhub"><div class="hroles">'+roles.map((n,j)=>b('role:'+j,n,role===j?'on':'')).join('')+'</div>'+
   '<div class="hhero"><div><small>'+(team?'授权范围':'本机工作区 · 含教学项目')+'　/　'+d.all.length+' 个项目　·　'+d.modules.length+' 个模块</small><h2>'+route[0]+'</h2><p>'+route[1]+'</p></div><div class="hbtns">'+b(route[2],route[3],'primary')+(team?b('work','工程工作区'):b('example','回放模型实验'))+'</div></div>'+
   '<div class="hstats">'+labels.map((l,j)=>'<button type="button" data-hub="metric:'+j+'" class="'+(j===focus?'on':'')+'"><span>'+l+'</span><b>'+d.count[j]+'</b></button>').join('')+'</div>'+
   '<p class="hnote">'+(team?'统计本服务有选点回执的归档通用实验。另有 '+d.unverified+' 条模型来源待核验。':'按本地归档标注统计，含模型教学实测。自检不代表独立复核。')+' 前四项按归档历史统计，后两项仅计当前有效版本。切换视角不改变权限。</p>'+
   '<div class="hnav">'+b('manage','研发总览')+b('eco','变更评审')+b('reuse','复用评估')+b('circuit','电路验收')+(team?b('sos','SOS 版本库'):'')+b('notes','经验库与引用')+b('ai','AI 设计助手')+(team?'':b('history','历史仿真'))+'</div>'+
   '<div class="hcols"><div>'+(role===1||role===3?riskPanel:decisions)+'</div><div>'+(role===1||role===3?decisions:riskPanel)+experience+'</div></div></div>'
 }
 function decision(m,state,editable){
  const s=m.study;if(!s)return '';
  const valid=m.runs.at(-1)?.seq===s.seq&&!state.stale&&m.v===1;
  const d=s.choice,approved=state.code==='done'&&valid;
  const outdated=!valid||d?.action==='adopt'&&(!approved||d.review!==m.review?.seq);
  return '<div class="hdecision"><div class="hrow"><div><strong>实验取舍　'+esc(s.eligible?'推荐 R'+s.round:'暂无达标候选')+'</strong> '+tag(outdated?'原记录需重查':d?(d.action==='adopt'?'已采纳':'未采纳'):'未做工程决定',outdated?'warn':'')+'<small>'+esc((d?d.user+' · '+d.reason:s.reason)+(approved?' · '+(m.review.team?'复核':'自检')+'人 '+m.review.user+' · '+m.review.comment:''))+'</small></div><div class="hbtns">'+b('record:'+s.seq,'原始记录')+(editable&&!d&&valid?b('decide:'+m.id,approved?'记录工程决定':'记录不采纳原因'):'')+'</div></div>'+
   '<details '+(s.roundStats.length<=6?'open':'')+'><summary>候选对照与未入选原因</summary>'+s.roundStats.map((r,j)=>'<div class="hrow"><div><strong>R'+(j+1)+'　'+esc(r.setting)+'</strong> '+tag(({model:'模型',rules:'规则',baseline:'基线'})[r.via])+'<small>'+esc(r.result+' · '+r.reason)+'</small></div>'+tag(r.chosen?'推荐':r.ok?'达标':'未达标',r.ok?'':'warn')+'</div>').join('')+'</details></div>'
 }
 return {summary,aggregate,scope,view,decision}
})();
if(typeof module!=='undefined')module.exports=RelayHub;
