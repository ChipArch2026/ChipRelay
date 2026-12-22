'use strict';
// A change of perspective only reorders visible work. Project permissions come from the current account.
(function(global){
const HOME='我的工作台',PROJECTS='设计项目',KNOW='设计知识库',AI='AI 设计助手',PROJECT='项目概览';
const roles=['公司负责人','项目负责人','电路工程师','验证工程师'];
const persona={周宁:1,林清:2,唐言:3,徐晴:0};
function suggested(ps,user,admin,offline){
 if(offline)return persona[user]??1;
 if(admin&&ps.length>1&&ps.some(p=>p.role==='owner'))return 0;
 if(ps.some(p=>p.role==='owner'))return 1;
 if(ps.some(p=>p.role==='editor'||p.role==='legacy'))return 2;
 return ps.some(p=>p.role==='reviewer')?3:0
}
function create(ctx){
 const {esc:e,button:b,options,api,offline,actor,projects,current,icon,go,run}=ctx;
 const P=global.Portfolio,E=global.CircuitPolicy;
 let perspective=null,moduleId='',mode='异常定位',owner='',batch=0;
 const primary=[HOME,PROJECTS,KNOW,AI],label=n=>n===KNOW?'企业知识库':n==='首页'?'研发总览':n;
 const targets=['首页','项目计划','设计知识库','AI 技术评审'];
 const open=(title,tab,p,m,style='link',key='',point='')=>b('desk-open',title,JSON.stringify([tab,p?.pid||'',m?.id||'',key,point]),style);
 const note=t=>' <span class="dw-note">'+e(t)+'</span>';
 const small=t=>'<small>'+e(t)+'</small>';
 const format=v=>Number.isFinite(v)?String(+v.toPrecision(6)):'—';
 const choice=(id,name,list,selected)=>`<select id="${id}" aria-label="${name}">${options(list,selected)}</select>`;
 const status=(t,warn=false)=>`<span class="dw-status${warn?' warn':''}">${e(t)}</span>`;
 const frame=(title,tool,body)=>`<section class="dw-block"><div class="dw-cap"><h2>${e(title)}</h2>${tool}</div>${body}</section>`;
 const item=(title,body,action)=>`<div class="dw-row"><div><b>${e(title)}</b>${small(body)}</div><div>${action}</div></div>`;
 const list=(entries,none,limit=3)=>entries.length?entries.slice(0,limit).join('')+(entries.length>limit?' <details class="dw-more"><summary>其余 '+(entries.length-limit)+' 项</summary>'+entries.slice(limit).join('')+'</details>':''):'<p class="dw-quiet">'+e(none)+'</p>';
 function role(){return perspective??suggested(projects(),actor(),ctx.admin(),offline)}
 function moduleInfo(p,m){
  const t=m.electrical||{},a=p.state.contracts?.[m.id],old=!!(t.stale||m.code==='stale'||a&&E.outdated(p.state,m)||m.measurement>0&&m.measurement<=E.bound(p.state,m));
  const eligible=!!(a?.approved&&!old&&m.measurement>a.engineeringVersion&&t.run);
  const total=t.total||0,valid=eligible?t.valid||0:0,failed=eligible?t.failed||0:0;
  const pending=eligible&&total>0&&valid===total&&!failed&&t.pass===total&&m.code==='pending';
  const independent=pending&&P.reviewable(p.role)&&![m.owner,t.runBy].includes(actor());
  const complete=!!(eligible&&total&&t.pass===total&&m.code==='done');
  const issue=old?'版本已变更':!a?'未登记验收计划':!a.approved?(a.returned?'计划已退回':'计划待复核'):!eligible?'待补本版测量':failed?failed+' 项超限':valid<total?(total-valid)+' 项缺测':m.label||'待核对';
  const score=failed?6:old?5:independent?4:!eligible||valid<total?3:!complete?2:0;
  return {p,m,t,total,valid,failed,eligible,old,complete,issue,pending,independent,score}
 }
 const rows=ps=>ps.flatMap(p=>p.mods.map(m=>moduleInfo(p,m))).sort((a,b)=>b.score-a.score);
 const renderNav=tab=>`<nav class="dw-nav" aria-label="主导航">${primary.map((n,i)=>{
  const active=(primary.includes(tab)?tab:PROJECTS)===n;
  return `<button data-a="desk-nav" data-v="${n}" class="${active?'sel':''}" ${active?'aria-current="page"':''}>${icon(targets[i])}<span>${label(n)}</span></button>`
 }).join('')}</nav>`;
 function tools(){
  const groups=[
   ['电路设计',['产品规格','设计架构','芯片预算','接口协同','IP 资产','SOS 版本库']],
   ['验证与评审',['电路验收','工程证据','AI 技术评审','硅后验证','历史仿真']],
   ['项目管理',['项目计划','资源排期','变更评审','阶段质量','决策记录']],
   ['跨项目',['跨项目调度','复用评估','首页','管理助手','AI 设计驾驶舱']]
  ];
  return '<details class="dw-tools"><summary>项目工具</summary><nav aria-label="项目工具">'+groups.map(([t,ns])=>'<div><b>'+t+'</b>'+ns.filter(n=>ctx.nav.includes(n)).map(n=>b('nav',label(n),n)).join('')+'</div>').join('')+'</nav></details>'
 }
 function header(tab,utility){
  const names=ctx.roles.map(r=>[r.name,r.name+' · '+roles[persona[r.name]]+(r.role==='viewer'?'（只读）':'')]);
  const who=offline?choice('actor','切换演练角色',names,actor()):e(actor())+(tab===HOME?choice('dw-role','调整工作台视角',roles.map((r,i)=>[i,r+'视角']),role()):'');
  return `<header class="dw-head"><span>${offline?'离线演练 · 示例数据':'企业空间 · 仅限已授权项目'}</span><div>${who}<details class="dw-account"><summary>选项</summary><div>${utility}</div></details></div></header>`
 }
 function cycle(){batch++;if(owner!==actor()){perspective=null;moduleId='';owner=actor()}}
 function schedule(p){return p.state.profile?.due||'日期待定'}
 function projectRow(p){
  const ms=rows([p]),closed=ms.filter(i=>i.complete).length,n=p.state.profile;
  const gaps=P.blockers(p.state,p),stage=P.stages[n?.stage]||'待登记计划';
  return `<div class="dw-project"><div><b>${e(p.name)}</b>${small((n?.line||'未分配产品线')+' · '+(n?.lead||'负责人待定'))}</div><div><span>${e(stage)}</span>${small('计划 '+schedule(p))}</div><div>${ms.length?'<progress value="'+closed+'" max="'+ms.length+'" aria-label="已复核模块"></progress>'+small(closed+' / '+ms.length+' 个模块已复核'):small('尚未分配模块')}</div><div>${status(gaps.length?gaps.length+' 项阻塞':P.stageLabel(p.state,p),!!gaps.length)}</div>${open('打开项目',PROJECT,p)}</div>`
 }
 const ordered=ps=>ps.slice().sort((a,z)=>(a.state.profile?.due||'9999').localeCompare(z.state.profile?.due||'9999')||a.pid.localeCompare(z.pid));
 function projectsPane(){
  const ps=ordered(projects());
  return frame('可见项目 · '+ps.length,(!offline||actor()==='周宁')?b('create','新建项目','','prime'):'',list(ps.map(projectRow),'还没有可查看的项目。',8))+
   '<div class="dw-foot">'+open('跨项目调度','跨项目调度')+open('复用评估','复用评估')+open('研发总览','首页')+'</div>'
 }
 function detailRow(i,lead=false,skill=false){
  const {p,m}=i;
  return item(m.name,(lead?(m.owner||'待分配')+' · ':p.name+' · ')+i.issue,'<span class="sk-links">'+open(i.failed?'查看超限':'查看指标','电路验收',p,m)+(skill?open('模块 Skill',AI,p,m):'')+'</span>')
 }
 function projectPane(p){
  if(!p)return empty();
  const ms=rows([p]),gaps=P.blockers(p.state,p),n=p.state.profile,s=n?P.stages[n.stage]:'待排期';
  return `<div class="dw-context"><b>${e(p.name)}</b>${note(s+' · '+(n?.lead||'未登记负责人')+' · '+schedule(p))}</div>`+
   '<div class="dw-cols">'+frame('模块分工与验证',open('设计架构','设计架构',p),list(ms.map(i=>detailRow(i,true,true)),'尚未添加模块。',6))+
   frame('技术风险',open('阶段检查','阶段质量',p),list(gaps.map(t=>'<p class="dw-gap">'+e(t)+'</p>'),'当前阶段暂无阻塞项。'))+'</div>'+
   frame('项目流程','',`<div class="dw-flows">${[['准备设计',['产品规格','项目计划','资源排期','设计架构','芯片预算','接口协同']],['管理版本',['IP 资产','SOS 版本库','变更评审','复用评估']],['验证与交付',['电路验收','工程证据','AI 技术评审','硅后验证','阶段质量','决策记录']]].map(([k,items])=>'<div><h3>'+k+'</h3>'+items.map(t=>open(t,t,p)).join('')+'</div>').join('')}</div>`)
 }
 function empty(){
  return `<section class="dw-empty"><h2>从第一个设计项目开始</h2><p>已有工程可以请项目负责人授权。新项目先登记设计目标和负责人，再分配模块。</p>${!offline||actor()==='周宁'?b('create','新建项目','','prime'):open('查看设计项目',PROJECTS)}</section>`
 }
 function focus(k,title,desc,action,side=''){
  return `<section class="dw-focus"><div><span class="dw-kicker">${e(k)}</span><h2>${e(title)}</h2><p>${e(desc)}</p><div class="dw-actions">${action}</div></div>${side}</section>`
 }
 const fact=(value,unit,text)=>`<div class="dw-fact"><div><strong>${e(value)}</strong> ${e(unit)}</div>${small(text)}</div>`;
 function workButton(w,title,style='link'){if(w.product)return open(w.review?'审核规格':'查看规格','产品规格',{pid:w.pid},null,style);return b('desk-task',title,JSON.stringify([w.pid,w.id,w.review]),style)}
 function taskRows(work,ps){
  return work.map(w=>{
   const p=ps.find(q=>q.pid===w.pid);
   return item(w.name,p.name+' · '+w.end+' 到期'+(w.stale?' · 版本已变化':''),workButton(w,w.review?(w.stale?'核对变更':'复核交付'):'查看任务'))
  })
 }
 function home(){
  const ps=ordered(projects()),r=role(),user=actor();
  if(!ps.length)return empty();
  const own=ps.filter(p=>p.role==='owner'),scope=r===1&&own.length?own:ps;
  const board=global.RelayOversight.build(scope,user),all=rows(scope),mine=all.filter(i=>i.m.owner===user);
  const myWork=board.work.filter(w=>w.mine),reviews=board.work.filter(w=>w.review);
  const electrical=r===2?mine:all;
  const first=electrical[0],p=first?.p||scope[0];
  const gaps=P.blockers(p.state,p);
  const summary=(title,items,none)=>frame(title,'',list(items,none));
  if(r===0){
   const conflict=board.clashes[0],risks=board.rows.filter(v=>v.gapCount||v.late);
   const active=board.work.length;
   const target=scope.find(v=>v.pid===risks[0]?.pid)||p;
   const risk=conflict?focus('优先协调 · 跨项目排期',conflict.key.replace(/^(人员|资源) · /,'')+' 的排期超出 '+(conflict.sum-100)+'%',conflict.date+' 至 '+conflict.end+'，'+conflict.jobs.map(w=>scope.find(q=>q.pid===w.pid).name+' 占 '+w.percent+'%').join('，')+'。',open('查看冲突排期','跨项目调度',null,null,'prime'),fact(conflict.sum,'%','重叠时段合计占用')):
    focus('优先关注 · 里程碑',risks.length?target.name+' 有待处理的风险':'检查近期项目进度',risks[0]?.gaps[0]||'核对近期到期的项目与交付任务。',open('查看项目',PROJECT,target,null,'prime'),fact(active,'项','交付与规格待办'));
   return risk+ctx.product.next(scope,r,user)+frame('项目进度',open('全部项目','设计项目'),list(scope.map(projectRow),'暂无项目。'))+
    summary('风险与资源投入 · '+active+' 项待办',risks.map(v=>item(v.name,v.gaps[0]||v.late+' 项逾期',open('查看风险','阶段质量',scope.find(x=>x.pid===v.pid)))),'当前可见项目没有阶段阻塞或逾期。')
  }
  let lead='';
  if(first&&first.score){
   const {m,failed,old,eligible,issue,independent,valid,total}=first;
   const task=failed?'复查超限指标':old?'核对版本变化':independent?'复核测量结果':!eligible?'核对验收依据':'检查验证进度';
   const desc=(r===1?'模块负责人 '+(m.owner||'待分配')+'。':'')+issue+'，'+(failed?'先核对最差工况的读数与限值。':old?'旧读数不计入本版验收。':independent?'逐项核对工况与判据后再做决定。':(m.basis||'请核对当前工况、测量和计划版本。'));
   lead=focus(p.name+'  /  '+m.name,task,desc,open(failed?'查看超限读数':'查看验收依据','电路验收',p,m,'prime')+open('辅助分析',AI,p,m),fact(r===3?valid:failed||valid,' / '+total,r===3?'有效读数 / 计划读数':failed?'超限读数 / 计划读数':'有效读数 / 计划读数'))
  }else if((r===3?reviews:myWork).length){
   const w=(r===3?reviews:myWork)[0],q=scope.find(x=>x.pid===w.pid);
   lead=focus('优先处理 · '+q.name,w.name,w.stale?'交付依据已变化，请先核对版本。':w.end+(w.product?' 到期，核对产品规格与必测工况。':' 到期，核对交付要求和证据。'),workButton(w,r===3?'查看待复核交付':'打开任务','prime'))
  }else{
   lead=focus(p.name,r===1&&gaps.length?'查看当前阶段的阻塞项':first?'本轮没有待处理的模块异常':'查看项目分工',r===1&&gaps.length?gaps[0]:first?'可继续查看最近的验收记录与项目进度。':'当前没有分配给你的模块，先确认项目分工和计划。',open('查看项目',PROJECT,p,null,'prime'))
  }
  if(first?.failed&&r!==2)evidence(first,false,true);
  lead+=ctx.product.next(scope,r,user);
  if(r===1)return lead+'<div class="dw-cols">'+frame(p.name+' · 模块分工',open('项目概览',PROJECT,p),list(rows([p]).map(i=>detailRow(i,true)),'尚未添加模块。'))+
   frame('技术风险与进度',open('阶段检查','阶段质量',p),item(P.stages[p.state.profile?.stage]||'计划待定','计划完成 '+schedule(p),status(gaps.length+' 项阻塞',!!gaps.length))+list(gaps.map(t=>'<p class="dw-gap">'+e(t)+'</p>'),'当前阶段没有阻塞项。',2))+'</div>';
  if(r===3){
   const coverage=all.reduce((v,i)=>[v[0]+i.valid,v[1]+i.total],[0,0]);
   return lead+'<div class="dw-cols">'+summary('覆盖与异常',[
    item('有效读数覆盖',coverage[1]?'按工况与指标逐项计数，含超限值':'尚未登记判据',status(coverage.join(' / '))),
    ...all.filter(i=>i.failed||i.valid<i.total).map(i=>detailRow(i))],'没有缺测和超限。')+
    summary('待我复核',[...taskRows(reviews,scope),...all.filter(i=>i.independent).map(i=>detailRow(i))],'暂无可由你独立复核的交付或测量。')+'</div>'
  }
  return lead+'<div class="dw-cols">'+summary('我的设计任务',[...taskRows(myWork,scope),...mine.filter(i=>i.score).map(i=>detailRow(i))],'暂无待处理的设计任务。')+
   frame('指标与仿真结果',first?open('查看明细','电路验收',p,first.m):'',first?evidence(first,false):'<p class="dw-quiet">分配模块后显示对应的指标与读数。</p>')+'</div>'
 }
 function evidence(i,assistant,headlineOnly=false){
  const {p,m,eligible}=i,revision=batch,requester=actor(),tab=mode;
  const read=()=>offline?global.RelayDrill.detail(p,m):api('circuitDetail',{pid:p.pid,mid:m.id,version:p.version});
  const explain=text=>'<p class="dw-gap">'+e(text)+'</p>';
  if(!eligible)return explain(i.issue+'。'+(i.old?'先确认当前工程、接口与 IP 基线，更新验收计划后再复验。':'请先核对验收计划的判据与工况，再补齐本版测量。'))+list((m.metrics||[]).map(t=>explain(t)),'暂无冻结指标。',2)+open('查看验收计划','电路验收',p,m);
  queueMicrotask(async()=>{
   const host=headlineOnly?document.querySelector('.dw-focus'):document.getElementById('dw-readings');
   if(!host||revision!==batch)return;
   const present=()=>host.isConnected&&revision===batch&&requester===actor()&&projects().includes(p);
   try{
    const data=await read();if(!present())return;
    if(data.meta.stale||data.meta.fingerprint!==i.t.fingerprint||data.meta.run!==i.t.run||data.meta.binding!==i.t.binding)throw Error('changed');
    const stats=data.plan.metrics.map(k=>{
     const rs=data.rows.filter(row=>row.key===k.key);
     const missing=rs.filter(v=>!Number.isFinite(v.margin)||!Number.isFinite(v.value));
     const worst=rs.filter(v=>Number.isFinite(v.margin)&&Number.isFinite(v.value)).sort((a,b)=>a.margin-b.margin)[0];
     return {k,worst,missing,limit:k.op.replace('<=','≤').replace('>=','≥')+' '+format(k.limit)+' '+k.unit}
    }).sort((a,b)=>Number(b.worst?.margin<0)-Number(a.worst?.margin<0)||b.missing.length-a.missing.length);
    const visible=stats.map(({k,worst:w,missing,limit})=>item(k.key+' '+limit,w?w.case+' · '+format(w.value)+' '+k.unit:'暂无有效读数',open(w?.margin<0?'超限 '+format(-w.margin)+' '+k.unit:missing.length?missing.length+' 项缺测':'查看读数','电路验收',p,m,'link'+(w?.margin<0?' dw-bad':''),k.key,w?.margin<0?w.case:missing[0]?.case||w?.case||'')));
    const chosen=stats[0],bad=stats.filter(x=>x.worst?.margin<0),lost=stats.reduce((n,x)=>n+x.missing.length,0);
    const danger=stats.find(x=>x.worst?.margin<0);
    if(!assistant&&danger){
     const focus=document.querySelector('.dw-focus'),{k,worst,limit}=danger;
     if(focus){
      focus.querySelector('.dw-kicker').textContent=p.name+'  /  '+m.name;
      focus.querySelector('h2').textContent='复查'+k.key;
      if(role()!==3)focus.querySelector('.dw-fact').outerHTML=fact(format(-worst.margin),k.unit,'超出限值');
      focus.querySelector('p').textContent=(role()===1?'负责人 '+m.owner+'。':'')+worst.case+' 下测得 '+format(worst.value)+' '+k.unit+'，要求 '+limit+'。';
      focus.querySelector('.prime').dataset.v=JSON.stringify(['电路验收',p.pid,m.id,k.key,worst.case])
     }
    }
    if(headlineOnly)return;
    let response='';
    if(assistant&&chosen){
     const {k,worst:w,limit}=chosen;
     const finding=bad.length?k.key+' 在 '+w.case+' 下为 '+format(w.value)+' '+k.unit+'，要求 '+limit+'，超出 '+format(-w.margin)+' '+k.unit+'。':lost?'有 '+lost+' 项读数缺失或无效，无法据此判断全部达标。':'现有读数均满足已登记限值，仍需核对覆盖范围和复核状态。';
     const action=bad.length?'保持网表和测试平台版本不变，复查 '+w.case+' 的输入条件、测量窗口与原始波形。'+(data.rows.some(x=>x.key===k.key&&Number.isFinite(x.margin)&&x.margin>=0)?'对比同一指标的达标工况。':'当前没有该指标的达标工况可供对照。'):lost?'先补齐缺失工况的原始记录，检查单位和采样窗口。':'对照本版计划，核对边界工况及上游模块的工程版本。';
     const deps=(m.deps||[]).map(id=>p.mods.find(x=>x.id===id)?.name).filter(Boolean);
     const steps=tab==='复验清单'?[action,'保留工程 V'+p.version+'、IP 基线 R'+p.state.baseline+' 与本版测量出处。'+(deps.length?'核对上游 '+deps.join('、')+' 的版本。':''),'复验后比较同一指标、同一工况的新旧读数，再交由独立成员复核。']:tab==='评审要点'?[m.name+' · '+i.issue+'。'+finding,'有效读数 '+i.valid+' / '+i.total+'，超限 '+i.failed+' 项。'+(lost?'仍有 '+lost+' 项待补。':''),'负责人 '+(m.owner||'待分配')+'。核对原始日志、模型与激励版本，并记录复核依据。']:[finding,action];
     response=`<div class="dw-advice"><h3>${e(tab)}</h3><ol>${steps.map(s=>'<li>'+e(s)+'</li>').join('')}</ol></div>`
    }
    host.innerHTML=response+list(visible,'本版没有可显示的读数。',3);
   }catch(err){if(!headlineOnly&&present())host.innerHTML=explain('未能核对本版读数。请刷新项目后重试。')+b('refresh','刷新项目')}
  });
  return '<div id="dw-readings" aria-live="polite"><p class="dw-quiet">正在核对本版读数…</p></div>'
 }
 function assistant(p){
  if(!p)return empty();
  const ms=rows([p]),i=ms.find(x=>x.m.id===moduleId)||ms[0];
  if(!i)return frame('选择一个设计模块','',item('当前项目没有模块','请先确认项目分工与验收指标。',open('查看项目',PROJECT,p)));
  moduleId=i.m.id;
  const canPreview=ctx.previewable(p);
  const tabs=['异常定位','复验清单','评审要点'].map(t=>'<button data-a="desk-mode" data-v="'+t+'" aria-pressed="'+(mode===t)+'">'+t+'</button>').join('');
  return `<div class="dw-context">${choice('dw-module','分析模块',ms.map(x=>[x.m.id,x.m.name]),moduleId)}${note('工程 V'+p.version+' · IP 基线 R'+p.state.baseline+' · '+i.issue)}</div>`+
   ctx.skills.mount(p,i)+`<div class="dw-assist"><section class="dw-analysis"><div class="dw-tabs">${tabs}</div><p class="dw-source">工程规则分析 · 仅使用当前模块的计划和读数，未调用模型</p>${evidence(i,true)}</section>`+
   frame('接下来', '',`<div class="dw-next">${open('核对测量明细','电路验收',p,i.m,'prime')}${canPreview?b('desk-preview','预览项目 AI 请求'):''}${open('打开技术评审','AI 技术评审',p)}${small(offline?'离线演练只使用示例数据。':ctx.model()?(canPreview?'项目级模型评审使用本项目最多六项匿名风险摘要。预览后需另行确认发送。':'可在技术评审内核对项目级风险和既有建议。项目级模型评审由符合条件的项目负责人发起。'):'当前未连接模型。可通过技术评审核对项目风险并分派整改。')}</div>`)+'</div>'
 }
 function change(k,v){
  if(k==='dw-role'){perspective=Number(v);moduleId=''}
  if(k==='dw-module')moduleId=v;
  ctx.render()
 }
 function action(a,v){
  if(a==='desk-preview')return ctx.preview();
  if(a==='desk-task')return ctx.work(...JSON.parse(v));
  if(a==='desk-mode'){mode=v;return ctx.render()}
  if(a==='desk-nav'){
   if(v===AI&&document.getElementById('c-mid'))moduleId=document.getElementById('c-mid').value;
   if(v===AI&&ctx.current()&&moduleId&&!ctx.current().mods.some(m=>m.id===moduleId))moduleId='';
   if(v!==AI)moduleId='';
   mode='异常定位';return run('nav',v)
  }
  if(a==='desk-open'){
   const [t,pid,mid,key,point]=JSON.parse(v);
   if(!pid)return run('nav',t);
   const p=projects().find(x=>x.pid===pid);
   if(!p||mid&&!p.mods.some(m=>m.id===mid))throw Error('可见项目已变化，请刷新');
   moduleId=mid;mode='异常定位';return go(t,pid,mid,key,point)
  }
 }
 function content(tab,p){
  if(tab===HOME)return home();
  if(tab===PROJECTS)return projectsPane();
  if(tab===PROJECT)return ctx.product.summary(p)+projectPane(p);
  if(tab===AI){const html=assistant(p);return ctx.product.focus(p,moduleId)+html}
 }
 return {HOME,PROJECTS,PROJECT,AI,KNOW,header,tools,renderNav,content,action,change,cycle,label,open,reset(){moduleId='';mode='异常定位';perspective=null;batch++}}
}
global.RelayDesk={create,suggested};
})(globalThis);
