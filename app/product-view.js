'use strict';
(function(g){
 const R=g.ProductReview,P=g.Portfolio,E=g.CircuitPolicy;
 // Only the example seed reads the reference templates. Runtime records are owned by DEMO0.
 function seed(p,due,local){
  const put=(a,actor='周宁',role='owner')=>p.state=P.apply(p.state,a,{...p,role,actor,time:new Date().toISOString()});
  const review=a=>put(a,'唐言','reviewer');
  const power=g.ChipBudgetView.demo(local('支路模板','POWER'),due);
  const link=g.RelayInterfaceView.demo(local('接口模板','LINK'),due);
  for(const [template,n] of [[power,2],[link,5]]){
   const id=k=>'M'+(Number(k.slice(1))+n);
   for(const m of template.mods){
    m.id=id(m.id);m.deps=m.deps.map(id);m.plan.deps=m.deps;
    m.electrical={fingerprint:p.pid+'-'+m.id+'-v1',cases:m.plan.cases.length,total:m.plan.cases.length*m.plan.metrics.length};
    m.measurement=0;p.mods.push(m);
    put({kind:'contract',mid:m.id,fields:m.sampleContract,reason:'同一版采集芯片的模块测量定义'},m.owner,m.owner==='周宁'?'owner':'editor');
    review({kind:'contractDecision',mid:m.id,approve:true,reason:'核对量纲、PVT 与测试条件'})
   }
  }
  p.version++;
  for(const m of p.mods.slice(2)){
   g.RelayDrill.measure(p,m,'ok',m.owner);m.code='done';m.label='已复核';m.electrical.reviewBy='唐言'
  }
  for(const b of power.state.chipBudgets){
   const q=g.ChipBudget.latest(b).plan;
   put({kind:'budgetPlan',plan:{...q,parts:q.parts.map(x=>({...x,mid:'M'+(+x.mid.slice(1)+2)}))},reason:'使用本项目已冻结的支路读数'});
   review({kind:'budgetDecision',id:b.id,revision:1,approve:true,reason:'分配额已核对，实测另行判断'})
  }
  put({kind:'interfacePlan',plan:{...g.RelayInterface.latest(link.state.interfaces[0]).plan,tx:'M6',rx:'M7'},reason:'登记控制域到采样开关的接口边界'});
  for(const [mid,key,name,limit,extra] of [
   ['M1','锁定周期','唤醒锁定时序',28,['SS / 125°C / 50 fF','SS / 125°C / 80 fF']],
   ['M1','最窄高脉宽','锁定后最小高脉宽',4,['SS / 125°C / 50 fF','SS / 125°C / 80 fF']],
   ['M2','唤醒延时','顶层唤醒延时',120,['SS / 125°C / 50 fF']],
   ...p.mods.slice(2,5).map((m,i)=>[m.id,'平均功耗',m.name+'功耗边界',[4,6000,2][i],['SS · 125 °C · 1.62 V']])
  ]){
   const m=p.mods.find(x=>x.id===mid);
   put({kind:'productPlan',mid,key,name,limit,op:key==='最窄高脉宽'?'>=':'<=',conditions:[...m.plan.cases,...extra],stage:3,due,source:'工业采集产品规格 V2 · '+(mid==='M1'?'§3.1':mid==='M2'?'§3.2':'§4.1')+' / 演练',reason:'产品要求扩展到 125 °C，原计划不自动增加读数'});
   review({kind:'productDecision',id:p.state.products.at(-1).id,revision:1,approve:true,reason:'已确认必要工况。产品要求与工程结果分别判断。'})
  }
  return p
 }
 function create(c){
  const {esc:e,button:b,small,tag,card,table,modal,select,field,area,box,save,projects,actor,cur,run,trace,plus,offline}=c;
  const go=(title,tab,cl='link')=>b('nav',title,tab,cl);
  const route=(p,mid,title,cl='link')=>b('desk-open',title,JSON.stringify(['AI 设计助手',p.pid,mid]),cl);
  function impact(p,mid){
   const m=p.mods.find(x=>x.id===mid);if(!m)return '';
   const downstream=E.impacts(p.mods,[mid]).slice(1).map(id=>p.mods.find(x=>x.id===id)?.name).filter(Boolean);
   const products=new Set();
   for(const ip of p.state.ips.filter(x=>x.mid===mid))for(const other of projects()){
    if(other.pid!==p.pid&&other.state.ips.some(x=>P.match(x,{...ip,from:ip.version})))products.add(other.name)
   }
   return [downstream.length?'下游需核对 · '+downstream.join('、'):'',products.size?'同版 IP 的其他可见项目 · '+[...products].join('、'):''].filter(Boolean).map(s=>small(s)).join('')
  }

  function lookback(p,a){
   const m=p.mods.find(m=>m.id===a.mid);if(!m)return '';
   const q=R.evaluate(p.state,p).find(v=>v.id===a.id)?.q;
   if(!q)return '';
   const rows=[],shared=p.state.ips.filter(ip=>ip.mid===m.id);
   for(const z of projects()){
    if(z.pid===p.pid)continue;
    for(const ip of z.state.ips.filter(x=>shared.some(y=>P.match(x,{...y,from:y.version})))){
     const peer=z.mods.find(x=>x.id===ip.mid),k=R.picks(peer).find(k=>k.key===q.key&&k.unit===q.unit&&k.op===q.op);
     if(!peer||!k||peer.code!=='done'||E.defects(z.state,peer,3).length||E.captureGap(z.state,peer,z))continue;
     const same=(peer.productRows||peer.rows||[]).filter(r=>r.key===q.key&&r.status==='OK'&&r.source&&Number.isFinite(r.value)&&R.caseKey(r.case)===R.caseKey(a.point));
     if(same.length===1)rows.push(z.name+' · '+ip.name+' '+ip.version+' · '+same[0].case+' · '+same[0].value+' '+q.unit+'，当时限值 '+k.op+' '+k.limit+' '+q.unit+' · '+same[0].source)
    }
   }
   return rows.length?'<details class="pr-context"><summary>同版 IP 历史参考 · '+rows.length+'</summary>'+rows.slice(0,4).map(t=>small(t)).join('')+small('工况同名仍需复核激励、模型与测量窗口，历史结果不计入本版。')+'</details>':''
  }
  function impactPlan(p,a){
   if(!a.mid)return '';
   const m=p.mods.find(m=>m.id===a.mid);if(!m)return '';
   const related=R.backlog(p.state,p).filter(t=>t.mid===a.mid),ids=new Set(related.map(t=>t.job).filter(Boolean));
   const due=related[0]?.due,plans=p.state.work.filter(w=>ids.has(w.id));
   const downstream=p.mods.filter(y=>E.impacts(p.mods,[a.mid]).includes(y.id)&&y.id!==a.mid);
   const witness=downstream.map(y=>y.name+'（'+(y.owner||'待分派')+'）').join('、');
   const milestone=p.state.profile?.due,late=plans.filter(w=>milestone&&w.end>milestone);
   const conflicts=P.conflicts(projects()).filter(r=>r.list.some(x=>x.pid===p.pid&&ids.has(x.id)));
   const dates=[due&&('最早期限 '+due+(due<plus(0)?' · 已逾期':'')),milestone&&'里程碑 '+milestone,late.length?'有 '+late.length+' 个批次晚于里程碑':due&&milestone&&due>milestone?'复验期限晚于里程碑':'',conflicts.length?'有 '+conflicts.length+' 段资源超配':''].filter(Boolean);
   return '<div class="pr-plan">'+small('优先联系 '+(m.owner||'项目负责人')+' · '+related.filter(t=>t.condition&&!t.job).length+' 项待排期'+(plans.length?' · 已安排 '+plans.map(y=>y.id+' / '+y.owner).join('、'):''))+(witness?small('复验后通知 '+witness):'')+small(dates.join('　'))+lookback(p,a)+'</div>'
  }
  function diffText(d){
   return d.notes.length?'<div class="pr-diff">'+(d.restricted?'<b>批准前须核对范围变化</b>':'<b>必要工况变更</b>')+d.notes.map(n=>small(n)).join('')+'</div>':''
  }
  function baselinePanel(p){
   const r=R.baseline(p.state,p);
   if(!r.required)return '';
   return '<details class="pr-base"'+(r.changes?' open':'')+'><summary>首版要求对照　'+r.measured+' / '+r.required+' 有本版读数　·　'+r.met+' 项满足原限值'+(r.changes?'　·　'+r.changes+' 条范围调整':'')+'</summary>'+
    small('按每条规格首次批准的范围核对。现行批准版本移除 '+r.removed+' 项工况。范围缩减、放宽限值或延后检查不计作补测完成。')+
    r.history.map(x=>'<p>'+e(x.id+' V'+x.revision+' · '+x.changes.join('，'))+small(x.disposition+' · 批准人 '+x.by+' · '+x.approval+(x.expires?' · '+x.expires+' 前复核':''))+'</p>').join('')+'</details>'
  }
  function schedule(p,id){
   if(p.role!=='owner')throw Error('仅项目负责人可安排复测');
   const pending=R.backlog(p.state,p).filter(t=>t.condition&&!t.job),first=pending.find(t=>t.id===id);
   if(!first)throw Error('任务已更新，请重新选择');
   const same=pending.filter(t=>t.mid===first.mid),m=p.mods.find(z=>z.id===first.mid);
   const people=p.members.filter(t=>P.editable(t.role)).map(t=>t.name);
   const due=first.due<plus(0)?plus(0):first.due;
   const fields=same.map(t=>'<label class="pr-pick"><input type="checkbox" name="batch_'+e(t.id)+'" value="yes" '+(t.id===id?'checked':'')+'><span>'+e(t.specs.join('/')+' · '+t.metric+' / '+t.condition)+small(t.due+' 前 · '+t.reason)+'</span></label>').join('');
   const context=small('同一模块可以合并复验，只占用一次人力和资源。原规格期限单独保留。');
   modal('安排复测 · '+(m?.name||first.mid),context+'<fieldset class="pr-group"><legend>选择本批次的工况</legend>'+fields+'</fieldset>'+
    select('复测负责人','owner',people,first.owner)+field('共享资源或席位，没有请填无','resource','无')+
    field('人员与资源日占用百分比','percent',25,'number','min="1" max="100"')+field('开始日','start',plus(0),'date')+field('计划交付日','end',due,'date')+
    '<div class="pr-load" role="status"></div>'+area('交付依据','deliverable','提交本版原始读数和报告，确认本批次的模块判据及产品要求并完成独立复核。'),'确认排期',d=>{
     const batch=same.filter(t=>d['batch_'+t.id]==='yes').map(t=>t.id);
     return save({kind:'task',productTasks:batch,name:('复测 · '+(m?.name||first.mid)+' · '+batch.length+' 项').slice(0,94),owner:d.owner,resource:d.resource,percent:Number(d.percent),start:d.start,end:d.end,deliverable:d.deliverable},p)
    })
   const form=box.querySelector('form'),indicator=box.querySelector('.pr-load');
   form.oninput=()=>{
    const d=Object.fromEntries(new FormData(form)),batch=same.filter(t=>d['batch_'+t.id]==='yes');
    if(!d.start||!d.end||!batch.length||d.start>d.end){indicator.textContent='请选择工况并检查日期';return}
    const pending={id:'PREVIEW',owner:d.owner,resource:d.resource?.trim()||'无',start:d.start,end:d.end,percent:Number(d.percent)};
    const clashes=P.conflicts(projects().map(x=>x.pid===p.pid?{...x,state:{...x.state,work:[...x.state.work,pending]}}:x)).filter(r=>r.list.some(w=>w.pid===p.pid&&w.id==='PREVIEW'));
    const due=batch.map(t=>t.due).sort()[0];
    indicator.textContent='已选 '+batch.length+' 项 · 首个期限 '+due+(d.end>due?' · 计划晚于要求':'')+(d.end>p.state.profile.due?' · 晚于项目里程碑':'')+(clashes.length?' · '+clashes.map(c=>c.key+' 合计 '+c.sum+'%').join('、'):' · 当前可见范围无超配');
    indicator.classList.toggle('pr-warn',clashes.length>0||d.end>due||d.end>p.state.profile.due)
   };form.oninput()
  }
  function summary(p){
   if(!p)return '';
   const items=R.evaluate(p.state,p);if(!items.length)return p.requireProducts&&p.mods.some(m=>m.electrical)?'<div class="pr-summary"><div><b>还没有登记产品规格</b>'+small('企业项目从集成验证开始要求登记，流片评审时核对全部规格。')+'</div>'+go('查看产品规格','产品规格')+'</div>':'';
   const n=items.reduce((a,t)=>a+t.missing,0),f=items.reduce((a,t)=>a+t.failed,0);
   return '<div class="pr-summary"><div><b>产品规格　'+items.filter(t=>t.passed).length+' / '+items.length+' 已满足</b>'+small('必要工况缺 '+n+' 项，超限 '+f+' 项。工程计划内覆盖单独统计。')+'</div>'+go('查看规格与补测','产品规格')+'</div>'
  }
  function focus(p,mid){
   if(!p)return '';
   const items=R.advice(p.state,p).filter(a=>!mid||a.mid===mid);
   if(!items.length)return '';
   const a=items[0];
   const todo=a.mid&&p.role==='owner'?R.backlog(p.state,p).find(x=>x.mid===a.mid&&x.condition&&!x.job&&x.specs.includes(a.id)):null;
   const assign=todo?b('pr-plan','安排复测',todo.id,'prime'):'';
   return '<div class="pr-advice"><div><span class="pr-k">复验建议　/　项目规则</span><h3>'+e(a.title)+'</h3><p>'+e(a.detail)+'。'+e(a.next)+'。</p>'+small('依据 '+a.id+' · '+a.source)+(a.mid?'<details class="pr-context"><summary>查看影响范围与复验排期</summary>'+impact(p,a.mid)+impactPlan(p,a)+'</details>':'')+'</div><div class="pr-actions">'+assign+go(a.tab?'查支路':'查产品规格',a.tab||'产品规格')+'</div></div>'
  }
  function pane(p){
   if(!p)return '<p>请先创建或选择项目。</p>';
   const s=p.state,items=R.evaluate(s,p),work=R.backlog(s,p),all=items.flatMap(v=>v.rows);
   const metric=(n,k)=>'<div><strong>'+e(n)+'</strong><span>'+e(k)+'</span></div>';
   const total=all.length,gaps=all.filter(r=>r.value===undefined).length,failed=all.filter(r=>r.productFail).length;
   const head='<div class="pr-head"><div><small>'+e(p.name)+'　/　产品目标</small><h2>'+(items.length?gaps?'还缺 '+gaps+' 项必要读数':failed?'有 '+failed+' 项超限':items.some(i=>i.hold)?'有临时决定待复核':work.length?(all.some(r=>r.moduleFail)?'产品读数达标，模块仍需整改':'等待独立复核'):items.some(i=>i.diff.restricted)?'满足变更后的要求':'已登记要求均已满足':'从一条产品规格开始')+'</h2><p>先明确产品要求，再检查工程计划、有效测量和独立复核。这里只统计已登记范围。</p></div><div class="pr-numbers">'+metric((total-gaps)+' / '+total,'必要读数覆盖')+metric(failed,'产品超限')+metric(items.filter(i=>i.passed).length+' / '+items.length,'满足的规格')+'</div></div>';
   const buttons=(p.role==='owner'?b('pr-edit','登记规格','','prime'):'')+b('pr-export','导出核对表')+go('阶段检查','阶段质量');
   const detail=v=>{
    const item=R.list(s).find(i=>i.id===v.id),current=R.last(item),q=v.q;
    const allowed=P.reviewable(p.role)&&![v.author,v.owner].includes(actor())&&!v.approved&&!current.returned;
    return '<details class="pr-line"><summary>'+e(v.id+'　'+q.name+'　'+q.op+' '+q.limit+' '+q.unit)+'　'+tag(v.passed?v.outcome:v.label,v.passed?'ok':'warn')+'</summary><div class="pad">'+small(v.module+' / '+q.key+' · '+q.source+' · 从'+P.stages[p.requireProducts?Math.min(4,q.stage):q.stage]+'起检查 · '+q.due+' 到期')+
     impact(p,q.mid)+table(['必要工况','本版读数','产品裕量','模块裕量','依据'],v.rows.map(r=>[e(r.case)+(r.engineeringCase&&r.engineeringCase!==r.case?small('计划名称 '+r.engineeringCase):''),r.value===undefined?'—':e(r.value+' '+q.unit),r.value===undefined?tag(r.problem,'warn'):tag((r.productFail?'超限 ':'满足 ')+Number(r.margin.toPrecision(6))+' '+q.unit,r.productFail?'warn':'ok'),r.value===undefined?'—':tag((r.moduleFail?'超限 ':'满足 ')+Number(r.moduleMargin.toPrecision(6))+' '+q.unit,r.moduleFail?'warn':'ok')+small(r.moduleOp+' '+r.moduleLimit+' '+q.unit),e(r.source||'待补')]))+
     (v.hold?'<div class="pr-diff"><b>'+e(v.label)+'</b>'+small('沿用原判据，暂不放行。'+current.expires+' 前复核。'+current.conditions)+small('依据 '+current.changeRef)+'</div>':'')+(v.approved?'':diffText(v.revisionChange))+(v.defects.length?small('工程状态 · '+v.defects.join('、')):'')+'<div class="pr-actions">'+(allowed?b('pr-review','审核规格',v.id,'prime'):'')+(p.role==='owner'?b('pr-edit','修订',v.id):'')+(p.mods.some(m=>m.id===q.mid)?route(p,q.mid,'打开模块助手'):'')+'</div>'+
     '<details><summary>规格修订与审核记录 · '+item.versions.length+'</summary>'+item.versions.slice().reverse().map(t=>'<p>'+e('V'+t.revision+' · '+t.plan.source+' · '+t.plan.key+' '+t.plan.op+' '+t.plan.limit+' '+t.plan.unit+' · '+t.author+' · '+t.reason)+small(t.plan.conditions.join('、'))+(t.changeRef?small((R.dispositions[t.disposition]||'变更')+' · '+t.changeRef+(t.expires?' · '+t.expires+' · '+t.conditions:'')):'')+small(t.reviewer?t.reviewer+' · '+(t.approved?'批准':'退回')+' · '+t.decision:'待审核')+'</p>').join('')+'</details></div></details>'
   };
   const tasks=work.map(t=>{
    const job=s.work.find(w=>w.id===t.job),over=t.due<plus(0);
    const control=job?go('查看排期','资源排期'):p.role==='owner'&&t.condition?b('pr-plan','安排复测',t.id,'link'):'';
    return [e(t.specs.join(' / ')+' · '+t.metric)+small(t.condition||t.reason),e(job?.owner||t.owner)+small(t.due+(over?' · 已逾期':'')),tag(job?'已排期 · '+job.id:t.reason,job&&!over?'ok':'warn')+small(job?job.start+' — '+job.end+' · '+job.percent+'%':t.action),'<div class="pr-actions">'+b('pr-task',t.reason==='未列入工程计划'?'核对计划':'查看依据',t.id,'link')+control+'</div>']
   });
   const batches=s.work.filter(w=>w.productRefs?.length);
   const history=batches.length?'<details class="pr-base"><summary>复测批次与交付记录 · '+batches.length+'</summary>'+batches.slice().reverse().map(w=>'<p>'+e(w.id+' · '+w.owner+' · '+w.start+' — '+w.end+' · '+(w.closed?'已关闭':w.ready?'待独立验收':'已排期'))+small(w.productRefs.map(x=>x.spec+' / '+x.condition).join('、'))+small(w.closed?w.batchSummary:R.status(s,p,w).summary)+(w.proof?small('交付依据 '+w.proof):'')+(w.reason?small('复核 '+w.reviewer+' · '+w.reason):'')+'</p>').join('')+go('查看交付和复核','资源排期')+'</details>':'';
   return head+baselinePanel(p)+history+card('规格与证据',buttons,items.map(detail).join('')||'<p class="pad">由项目负责人选择模块和指标，填入产品限值与全部必要工况。独立审核后才能用于验收。</p>')+
    card('补测与复核任务 · '+work.length,go('技术评审与分派','AI 技术评审'),small('按当前证据生成，记录缺失或变更后重新出现。仅已满足的要求退出清单。')+(tasks.length?table(['规格与工况','负责 / 期限','下一步',''],tasks):'<p class="pad">暂无已登记的补测任务。</p>'))+focus(p)
  }
  function action(a,id){
   const p=cur(),s=p.state,item=R.list(s).find(i=>i.id===id),v=item&&R.last(item),q=v?.plan;
   if(a==='pr-export'){
    const data={product:p.name,project:p.pid,engineering:p.version,baseline:s.baseline,revision:s.rev,time:new Date().toISOString(),offline,requirements:R.evaluate(s,p),tasks:R.tasks(s,p),original:R.baseline(s,p),queue:R.backlog(s,p),batches:s.work.filter(w=>w.productRefs?.length),advice:R.advice(s,p),history:R.list(s)};
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),link=document.createElement('a');
    link.href=url;link.download='产品规格与补测-V'+p.version+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);return
   }
   if(a==='pr-plan')return schedule(p,id);
   if(a==='pr-task'){
    const t=R.tasks(s,p).find(t=>t.id===id);if(!t)throw Error('任务已变化，请刷新');
    const m=p.mods.find(x=>x.id===t.mid);
    return modal(t.spec+' · '+t.action,'<p>'+e(t.metric+' · '+t.condition+' · '+t.reason)+'</p>'+small('依据 · '+t.source)+small('责任 · '+t.owner+' / '+t.due)+impact(p,t.mid)+(t.reason==='未列入工程计划'?'<p>在工程工作区为对应模块增加该工况，重新冻结计划并独立审批，提交新测量。旧报告不会自动填补该项。</p>':'')+(offline?small('演练不会代替工程测量或生成缺失的高温读数。'):'')+(m?'<div class="pr-actions">'+b('pr-trace','查看电路验收',id,'prime')+(!offline?b('pr-engineer','打开工程工作区'):'')+'</div>':''))
   }
   if(a==='pr-engineer'){box.close();return run('design','')}
   if(a==='pr-trace'){box.close();const t=R.tasks(s,p).find(t=>t.id===id),m=p.mods.find(x=>x.id===t.mid);return trace(t.mid,t.metric,R.names(m).includes(t.engineeringCase)?t.engineeringCase:'')}
   if(a==='pr-review'){
    modal('审核产品要求 · '+v.plan.name,'<p>'+e(q.source+' · '+q.key+' '+q.op+' '+q.limit+' '+q.unit)+'</p>'+small(q.conditions.join('、'))+diffText(R.delta(item))+(R.delta(item).restricted?'<label class="pr-pick"><input type="checkbox" name="confirmChange" value="yes"><span>批准时确认范围变更，未补的读数不算实测完成</span></label><label>变更批准记录编号（批准时必填）<input name="changeRef" maxlength="240"></label><label>处理方式（批准时必选）<select name="disposition"><option value="">请选择</option><option value="permanent">正式规格变更</option><option value="waiver">有条件豁免</option><option value="temporary">暂时接受风险</option></select></label><div id="pr-hold" hidden><p>保留原工程判据，临时决定不会解除阶段拦截。</p><label>复核期限<input name="expires" type="date"></label><label>适用条件、风险和复验安排<textarea name="safeguards" rows="3" maxlength="500"></textarea></label></div>':'')+select('决定','decision',[['return','退回修订'],['yes','批准规格']])+area('审核依据','reason'),'提交决定',d=>save({kind:'productDecision',id,revision:v.revision,approve:d.decision==='yes',reason:d.reason,confirmChange:d.confirmChange==='yes',changeRef:d.changeRef||'',disposition:d.disposition,expires:d.expires,safeguards:d.safeguards},p));
    const disposition=box.querySelector('[name=disposition]');
    if(disposition)disposition.onchange=()=>{box.querySelector('#pr-hold').hidden=!['temporary','waiver'].includes(disposition.value)};
    return
   }
   if(a==='pr-edit'){
    const all=p.mods.flatMap(m=>R.picks(m).map(k=>({m,k})));
    if(!all.length)throw Error('请先建立带有测量指标的电路模块');
    const i=Math.max(0,all.findIndex(({m,k})=>m.id===q?.mid&&k.key===q.key)),{m,k}=all[i];
    modal(q?'修订产品要求':'登记产品要求',field('规格名称','name',q?.name||'')+field('规格文件版本与条款','source',q?.source||'')+select('电路模块 / 指标及单位','pair',all.map(({m,k},j)=>[j,m.name+' / '+k.key+' ('+k.unit+')']),i)+select('方向','op',[['<=','不高于'],['>=','不低于']],q?.op||k.op)+field('产品限值','limit',q?.limit??k.limit,'number','step="any"')+area('必要工况，每行一项。请补入计划尚未列出的条件','conditions',q?.conditions.join('\n')||R.names(m).join('\n'))+select('从哪个阶段开始拦截','stage',P.stages.map((name,j)=>[j,name]).slice(2,p.requireProducts?5:7),p.requireProducts?Math.min(4,q?.stage||3):q?.stage||3)+field('补测期限','due',q?.due||p.state.profile?.due||plus(7),'date')+area('变更依据','reason')+'<div id="pr-diff" aria-live="polite"></div>','提交独立审核',d=>{
     const {m,k}=all[Number(d.pair)];
     return save({kind:'productPlan',id,revision:v?.revision,name:d.name,source:d.source,mid:m.id,key:k.key,op:d.op,limit:String(d.limit).trim()?Number(d.limit):NaN,conditions:d.conditions.split(/\r?\n/).map(z=>z.trim()).filter(Boolean),due:d.due,stage:Number(d.stage),reason:d.reason},p)
    });
    const f=box.querySelector('form').elements;
    const host=box.querySelector('#pr-diff');
    function preview(){
     const {m,k}=all[Number(f.pair.value)],conditions=f.conditions.value.split(/\r?\n/).map(z=>z.trim()).filter(Boolean);
     const q2={mid:m.id,key:k.key,unit:k.unit,op:f.op.value,stage:Number(f.stage.value),limit:Number(f.limit.value),conditions};
     const keys=R.conditions(m),missing=conditions.filter(t=>!keys.has(R.caseKey(t))),ambiguous=conditions.filter(t=>keys.get(R.caseKey(t))===null);
     host.innerHTML=(item?diffText(R.change(item.versions.findLast(x=>x.approved&&!R.interim(x))?.plan,q2)):'')+
      small('已有计划匹配 '+(conditions.length-missing.length-ambiguous.length)+' 项 · 待新增 '+missing.length+' 项 · 匹配歧义 '+ambiguous.length+' 项')
    }
    box.querySelector('form').oninput=preview;preview();
    f.pair.onchange=()=>{const {m,k}=all[Number(f.pair.value)];f.limit.value=k.limit;f.op.value=k.op;f.conditions.value=R.names(m).join('\n');preview()};return
   }
  }
  function next(ps,role,user){
   const groups=ps.map(p=>({p,items:R.evaluate(p.state,p).filter(v=>!v.passed&&(role!==2||v.owner===user))})).filter(x=>x.items.length);
   if(!groups.length)return '';
   const {p,items}=groups[0],n=items.reduce((a,v)=>a+v.missing,0),f=items.reduce((a,v)=>a+v.failed,0);
   const v=items.find(t=>t.failed)||items[0],point=v.rows.find(x=>x.problem&&x.value!==undefined)||v.rows.find(x=>x.problem);
   const top=[groups.length+' 个项目有未满足的产品规格',p.name+' · '+items.length+' 项产品规格待处理',v.module+' · '+v.q.key,p.name+' · 必要工况缺 '+n+' 项'][role];
   const detail=role===0?'优先核对 '+p.name+'，共 '+items.length+' 项待处理':role===1?v.q.name+' · '+v.owner+' · '+v.q.due+' 前核对':role===2?(point?point.case+' · '+point.problem:v.label):'产品要求另计，超限 '+f+' 项。先核对必测工况和工程计划。';
   return '<div class="pr-summary"><div><b>'+e(top)+'</b>'+small(detail)+'</div>'+b('desk-open',role===3?'核对覆盖':'查看产品规格',JSON.stringify(['产品规格',p.pid,'']),'link')+'</div>'
  }
  return {pane,action,summary,focus,next}
 }
 g.ProductUI={create,seed}
})(globalThis);
