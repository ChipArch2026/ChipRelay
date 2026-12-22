'use strict';
(function(root){
 const B=root.ChipBudget;
 function demo(p,due){
  const P=root.Portfolio;
  const put=(a,actor='周宁',role='owner')=>p.state=P.apply(p.state,a,{...p,actor,role,time:new Date().toISOString()});
  const review=a=>put(a,'唐言','reviewer');
  const cases=['TT · 25 °C · 1.80 V','SS · 85 °C · 1.62 V','FF · −40 °C · 1.98 V'];
  const data=[
   ['模拟前端','mW',4,[2.8,3.5,3.4],[4.2,5.5,4.9]],
   ['转换核心','µW',6000,[4100,4000,5400],[3,3.5,3.8]],
   ['数字控制','mW',2,[1.2,1.5,1.4],null]
  ];
  p.drill=true;p.goal='按同一工作模式核对整片功耗和输入参考噪声';
  p.mods=data.map(([name,unit,limit,power,noise],i)=>{
   const id='M'+(i+1),owner='林清',basis='各支路独立测功，统一折算输入参考噪声',deps=i===1?['M1']:[];
   const metrics=[{key:'平均功耗',unit,op:'<=',limit},...(noise?[{key:'输入参考噪声',unit:'µV',op:'<=',limit:i===0?6:4}]:[])];
   const sampleContract={spec:'14 位采集 演练规范 §4.'+(i+1),netlist:name+' / R1',models:'演练模型 P1',bench:'稳态采样 TB-02',stimulus:'连续采样 2 MS/s，输出负载 2 pF',
    window:'稳定后 100 至 200 μs 取独立支路平均功耗。模拟噪声按 10 Hz 至 100 kHz 积分，折算至系统输入端。',
    coverage:'三个指定工况。虚构数据，仅供工作流演练。',criterion:'各工况均须满足模块规格，整片预算单独核对'};
   return {id,v:1,name,owner,basis,deps,plan:{name,owner,basis,deps,cases,metrics},sampleContract,
    sampleValues:{平均功耗:power,输入参考噪声:noise},...(i===1?{corrected:{平均功耗:[4000,4100,4100]}}:{}),
    electrical:{fingerprint:p.pid+'-'+id+'-v1',cases:cases.length,total:metrics.length*cases.length},metrics:metrics.map(x=>x.key+' ≤ '+x.limit+' '+x.unit)}
  });
  put({kind:'profile',stage:3,line:'工业测量',team:'混合信号组',lead:'周宁',scope:p.goal,due});
  put({kind:'ip',mid:'M1',name:'AFE',process:'演练工艺',version:'1.0',source:'14 位采集 设计清单',path:'TOP / AFE',maturity:'评审'});
  for(const m of p.mods){
   put({kind:'contract',mid:m.id,fields:m.sampleContract,reason:'冻结测量窗口与独立支路'},'林清','editor');
   review({kind:'contractDecision',mid:m.id,approve:true,reason:'演练计划与工况已核对'})
  }
  p.version=2;
  for(const m of p.mods){root.RelayDrill.measure(p,m,'ok','林清');m.code='done';m.label='已复核';m.electrical.reviewBy='唐言'}
  for(const [i,caps] of [[3.5,4.5,1.5],[6,4]].entries()){
   const plan={name:i?'输入参考噪声':'整片平均功耗',limit:i?8:10,unit:i?'µV':'mW',mode:i?'rss':'sum',source:'14 位采集 产品规格书 · §'+(i?'3.2':'3.1')+'（演练）',
    conditions:i?'10 Hz 至 100 kHz 积分，统一折算至系统输入端，单位为 µV RMS。':'连续采样 2 MS/s，负载 2 pF，稳态 100 至 200 µs 取平均。',
    rationale:i?'样本假设两路热噪声不相关，忽略公共电源和时钟耦合。仅用于演示。':'三个供电支路互不重叠，已包含偏置与控制开销。预留 0.5 mW 集成余量。',
    independent:!!i,parts:caps.map((cap,j)=>({mid:'M'+(j+1),key:i?'输入参考噪声':'平均功耗',cap}))};
   put({kind:'budgetPlan',plan,reason:'初版指标分解，关联已复核模块'});
   review({kind:'budgetDecision',id:p.state.chipBudgets[i].id,revision:1,approve:true,reason:'分配与边界已核对，工程结果另行验收'})
  }
  return p
 }
 function create(kit){
  const {cur,actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,save,render,trace,budgetDemo}=kit;
  let focus='',point='',which='',suggest;
  const fmt=B.fmt,books=p=>p.state.chipBudgets||[],selected=p=>books(p).find(x=>x.id===focus)||books(p)[0];
  const short=(n,u)=>n==null?'—':fmt(n)+' '+u;
  const status=v=>v.approved?'分配已批准':v.returned?'已退回':'待独立复核';
  const impacted=(p,v)=>v.affected.map(id=>p.mods.find(m=>m.id===id)?.name||id).join('、');
  const nameOf=(p,id)=>p.mods.find(m=>m.id===id)?.name||id;
  const stamp=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
  const chip=(s,cl='')=>'<span class="cb-num '+cl+'">'+esc(s)+'</span>';
  function overview(projects){
   const items=projects.flatMap(p=>books(p).map(b=>({p,b,v:B.latest(b),r:B.evaluate(p.state,p,b)})));
   if(!items.length)return '';
   const alerts=items.filter(x=>!x.r.pass).sort((a,b)=>Number(!!b.r.worst?.over)-Number(!!a.r.worst?.over));
   return card('芯片预算风险',tag(alerts.length+' / '+items.length+' 项待处理',alerts.length?'warn':'ok'),
    alerts.length?table(['项目 / 负责人','顶层指标','已测最高值 / 上限','待处理事项'],alerts.map(({p,b,v,r})=>[
     esc(p.name)+small(p.state.profile?.lead),button('budget-jump',v.plan.name,JSON.stringify([p.pid,b.id]),'link'),
     esc(short(r.worst?.value,v.plan.unit)+' / '+short(v.plan.limit,v.plan.unit))+small(r.worst?.name||'工况未齐'),esc(r.gaps.join(' · '))])):blank('已登记的芯片预算均通过核对'))
  }
  function summary(p){
   const list=books(p);
   if(!list.length)return '';
   return card('芯片预算',button('nav','查看预算','芯片预算','link'),list.map(b=>{
    const v=B.latest(b),r=B.evaluate(p.state,p,b);
    return row(button('budget-select',v.plan.name,b.id,'link')+small(r.gaps.join(' · ')||'模块与整片预算均通过'),tag(short(r.worst?.value,v.plan.unit)+' / '+short(v.plan.limit,v.plan.unit),r.pass?'ok':'warn'))
   }).join(''))
  }
  function pane(p){
   const list=books(p),b=selected(p),own=p.role==='owner',can=p.state.profile&&p.mods.some(m=>B.metrics(m).some(k=>k.op==='<='&&k.limit>=0&&B.family(k.unit)));
   const add=own&&can?button('budget-new','＋ 新建预算','','prime'):'';
   const sample=offline&&p.pid!=='BUDGET_RC'?button('budget-demo','切换到独立预算演练'):'';
   if(!b)return card('分解芯片级指标',sample+add,'<div class="pad cb-empty"><b>先确定整片上限，再把额度分配给各个设计模块。</b><p>从工程验收计划中选取同一组工况，按工况核对功耗、面积、延时或独立噪声。预算变更会列出需要重新验证的下游电路。</p>'+
    (!p.state.profile?button('nav','登记项目计划','项目计划'):!can?small('先在工程工作区设置使用支持单位的非负上限指标。')+(offline?'':button('design','打开工程工作区')):!own?small('等待项目负责人提交第一版方案。'):small('可从模块指标上限生成初始分配建议，复核前允许调整。'))+'</div>');
   const v=B.latest(b),q=v.plan,u=q.unit,r=B.evaluate(p.state,p,b),worst=r.worst;
   const ident=[p.pid,b.id,v.rev].join('/');
   if(ident!==which){which=ident;point=''}
   const active=r.results.find(x=>x.name===point)||worst||r.results[0];
   const canReview=!v.approved&&!v.returned&&v.author!==actor()&&['owner','reviewer'].includes(p.role);
   const top='<div class="cb-tools"><div>'+list.map(x=>button('budget-select',B.latest(x).plan.name,x.id,x===b?'chosen':'')).join('')+'</div><div>'+sample+button('budget-export','导出核对表')+add+'</div></div>';
   const head=(v.approved?tag(status(v),'ok'):tag(status(v),'warn'))+' '+(canReview?button('budget-review','独立复核',b.id,'prime'):'')+(own?button('budget-edit','修订预算',b.id):'');
   const stat=(name,val,detail,danger)=>'<div><span>'+esc(name)+'</span><b class="'+(danger?'cb-bad':'')+'">'+esc(fmt(val))+' <em>'+esc(u)+'</em></b>'+small(detail)+'</div>';
   const kpis='<div class="cb-kpis">'+stat('芯片上限',q.limit,q.source)+stat('已分配',r.allocated,'预留 '+short(q.limit-r.allocated,u),B.exceeds(r.allocated,q.limit))+
     stat(r.complete?'最坏工况汇总':'已测工况最高值',worst?.value,worst?.name||'尚无完整工况',worst?.over)+
     stat('整片裕量',r.headroom,r.complete?(worst.over?'整片超限':'距规格上限'):'工况未齐，暂不判定',worst?.over)+'</div>';
   const notes='<div class="cb-note '+(r.pass?'cb-pass':'')+'"><div><b>'+(r.pass?'预算核对通过':!v.approved?status(v):worst?.over?'整片超限':!r.complete?'等待复验或补测':'预算待处理')+'</b>　'+esc(r.gaps.join('　·　')||'全部工况满足分配额和芯片上限，工程复核已完成。')+'</div>'+button('nav','查看阶段质量','阶段质量','link')+'</div>';
   const plan=card(q.name+'　/　'+b.id+' · V'+v.rev,head,kpis+notes);
   const sel=r.results.indexOf(active);
   const detail=table(['模块 / 负责人','工程指标上限','分配额','本工况读数','额度使用率','距分配额','证据'],r.parts.map(x=>{
    const m=p.mods.find(m=>m.id===x.mid),k=B.metrics(m).find(k=>k.key===x.key),y=x.values[sel];
    const ratio=y.value===null?null:100*y.value/x.cap;
    return ['<b>'+esc(x.label)+'</b>'+small((x.owner||'—')+' · '+(m?.label||'缺少工程')),esc(k?'≤ '+short(k.limit,k.unit):'—')+small(x.key),chip(short(x.cap,u)),
     chip(short(y.value,u),y.over?'cb-bad':'')+small(y.value==null?y.problem:(x.unit===u?'':short(y.raw,x.unit))),
     ratio==null?'—':'<div class="cb-meter"><i class="'+(y.over?'over':'')+'" style="width:'+Math.min(100,ratio)+'%"></i></div>'+small((Number.isFinite(ratio)?Number(ratio.toFixed(1))+'%':'超出范围')),
     y.value==null?tag('缺证据','warn'):tag((y.over?'超出 ':'剩余 ')+short(Math.abs(x.cap-y.value),u),y.over?'warn':'ok'),m?button('budget-trace','查读数 ↗',x.mid,'link'):'—']
   }));
   const pages=Math.ceil(r.results.length/40),page=Math.floor(sel/40),base=page*40;
   const pager=pages>1?'<div class="cb-points">'+(page?button('budget-case','上一页',r.results[base-40].name):'')+small('第 '+(page+1)+' / '+pages+' 页')+(page+1<pages?button('budget-case','下一页',r.results[base+40].name):'')+(worst?button('budget-case','定位最坏工况',worst.name):'')+'</div>':'';
   const choices=r.results.length<=6?r.results:r.results.slice(Math.max(0,sel-2),sel+3);
   const compare=card('模块分配与读数',tag(B.modes[q.mode],'blue'),'<div class="cb-points">'+choices.map(x=>button('budget-case',x.name+(x===worst?' · 最坏':''),x.name,x===active?'chosen':'')).join('')+'</div><div class="cb-modules">'+detail+'</div>');
   const matrix=pager+table(['工况',...r.parts.map(x=>x.label),'整片汇总 / '+u,'整片裕量 / '+u],r.results.slice(base,base+40).map((x,i)=>[
    button('budget-case',x.name,x.name,x===active?'chosen':'link'),...r.parts.map(a=>{const y=a.values[base+i];return chip(fmt(y.value),y.over?'cb-bad':'')}),
    chip(fmt(x.value),x.over?'cb-bad':''),x.value===null?tag('待补齐','warn'):tag(fmt(q.limit-x.value),x.over?'warn':'ok')]));
   const guide=['BUDGET_RC','DEMO0'].includes(p.pid)&&offline?'<details class="cb-help"><summary>演练说明 · 如何让转换核心重新达标</summary><p>以上为虚构数据。以周宁或林清身份进入转换核心的读数页，选择「载入演练回归」中的「改版后复测」。切换到唐言复核本轮读数，再返回芯片预算。核对最坏工况是否改变。</p></details>':'';
   const scope=card('逐工况核对',tag(r.results.filter(x=>x.value!==null).length+' / '+r.results.length+' 工况完整'),matrix+'<div class="cb-foot">'+esc('表内统一使用 '+u+'。每个工况分别汇总，缺测不计作零。红色数字表示超过对应额度。')+'</div>'+guide);
   const history=card('预算依据与修订记录',tag('工程 V'+p.version+' · 基线 R'+p.state.baseline),'<div class="pad cb-basis">'+row('来源与测量条件',esc(q.source)+small(q.conditions))+row('分配依据',esc(q.rationale))+'</div>'+
    [...b.versions].reverse().map((z,i)=>'<details'+(i?'':' open')+'><summary>V'+z.rev+'　'+esc(status(z)+'　'+z.author+' · '+stamp(z.time)+'　'+z.reason)+'</summary>'+
     row(esc(z.plan.name+' ≤ '+short(z.plan.limit,z.plan.unit)+' · '+B.modes[z.plan.mode]),esc(z.plan.parts.map(x=>nameOf(p,x.mid)+' '+short(x.cap,z.plan.unit)).join('　')))+
     (i?row(esc(z.plan.source),esc(z.plan.conditions)+small(z.plan.rationale)):'')+
     row(z.approved?'本版复验范围':z.returned?'退回时预计范围':'批准后复验范围',esc(impacted(p,z)||'无新增复验项'))+
     (z.reviewer?row(esc(z.reviewer+' · '+stamp(z.at)),esc(z.decision)):'')+'</details>').join(''));
   return '<div class="cb-page">'+top+plan+compare+scope+history+'</div>'
 }
 function edit(p,b){
  const v=b&&B.latest(b),q=v?.plan||{},mods=p.mods.filter(m=>B.metrics(m).some(k=>k.op==='<='&&k.limit>=0&&B.family(k.unit)));
  const metrics=m=>B.metrics(m).filter(k=>k.op==='<='&&k.limit>=0&&B.family(k.unit));
  const formRows=mods.map((m,i)=>{
   const part=q.parts?.find(x=>x.mid===m.id);
   return '<div class="cb-edit"><label>'+esc(m.name)+'<select name="key'+i+'">'+options([['','不参与'],...metrics(m).map(k=>[k.key,k.key+' ≤ '+short(k.limit,k.unit)])],part?.key||'')+'</select></label><label>分配额<input type="number" step="any" min="0" name="cap'+i+'" value="'+esc(part?.cap)+'"></label></div>'
  }).join('');
  function read(d){
   return {name:d.name,source:d.source,conditions:d.conditions,rationale:d.rationale,limit:d.limit,unit:d.unit,mode:d.mode,independent:d.independent==='yes',
    parts:mods.flatMap((m,i)=>d['key'+i]?[{mid:m.id,key:d['key'+i],cap:d['cap'+i]}]:[])}
  }
  const first=metrics(mods[0])[0];
  modal(b?'修订预算 · '+b.id+' V'+(v.rev+1):'分解芯片级指标',
   field('指标名称','name',q.name||'','text','maxlength="60"')+
   '<div class="cb-edit">'+field('芯片上限','limit',q.limit||'','number','step="any" min="0"')+field('统一单位','unit',q.unit||first.unit,'text','maxlength="16"')+'</div>'+
   select('同一工况下的汇总方式','mode',Object.entries(B.modes),q.mode||'sum')+
   '<label class="cb-check"><input type="checkbox" name="independent" value="yes" '+(q.independent?'checked':'')+'>已确认分量不相关，带宽与折算参考点一致</label>'+
   field('来源文件、版本与条款','source',q.source||'')+
   area('工况、激励与测量窗口','conditions',q.conditions||'')+
   '<b>模块额度</b>'+small('分配额使用芯片统一单位。仅列出可换算的非负上限指标。各模块工况名称须一致。')+formRows+
   '<button type="button" data-a="budget-auto">按模块上限分配，预留 5%</button><div class="cb-preview" aria-live="polite"></div>'+
   area('分配依据与适用范围，统计合成须注明独立性依据','rationale',q.rationale||'')+
   area('本次提交原因','reason'), '提交独立复核',async d=>{
    const plan=read(d);B.normalize(plan,p);
    focus=b?.id||'B'+String(books(p).length+1).padStart(3,'0');
    await save({kind:'budgetPlan',id:b?.id,revision:v?.rev,reason:d.reason,plan},p)
   });
  const form=box.querySelector('form'),preview=form.querySelector('.cb-preview');
  function calc(auto=false){
   const d=Object.fromEntries(new FormData(form)),plan=read(d);
   form.querySelector('.cb-check').hidden=d.mode!=='rss';
   mods.forEach((m,i)=>{const cap=form.elements['cap'+i];cap.disabled=!d['key'+i];cap.required=!cap.disabled});
   try{
    if(auto){
     const w=mods.flatMap((m,i)=>{
      const k=metrics(m).find(k=>k.key===d['key'+i]);return k?[B.convert(k.limit,k.unit,d.unit)]:[]
     });
     const caps=B.propose(d.mode,d.limit,w);
     let j=0;mods.forEach((m,i)=>{if(d['key'+i])form.elements['cap'+i].value=caps[j++]});
     return calc()
    }
    if(!plan.parts.length){preview.textContent='请选择参与分配的模块指标。';return}
    const normalized=B.normalize({...plan,name:d.name||'预览',source:d.source||'预览',conditions:d.conditions||'预览',rationale:d.rationale||'预览'},p);
    const allocated=B.combine(d.mode,normalized.parts.map(x=>x.cap)),over=B.exceeds(allocated,+d.limit);
    const prev=b&&[...b.versions].reverse().find(x=>x.approved);
    const impact=B.change(prev,normalized,p.mods).map(id=>nameOf(p,id));
    preview.textContent='合计 '+short(allocated,d.unit)+'　'+(over?'超出 ':'预留 ')+short(Math.abs(d.limit-allocated),d.unit)+(over?'，超配方案无法批准。':'。')+(impact.length?' 批准后复验 '+impact.join('、'):'')
   }catch(e){preview.textContent=e.message}
  }
  form.oninput=()=>calc();suggest=()=>calc(true);calc()
 }
 function action(a,id){
  const p=cur(),b=selected(p);
  if(a==='budget-demo')return budgetDemo();
  if(a==='budget-select'){focus=id;point='';return kit.open()}
  if(a==='budget-case'){point=id;return render()}
  if(a==='budget-jump'){const [pid,bid]=JSON.parse(id);focus=bid;point='';return kit.open(pid)}
  if(a==='budget-trace'){
   const q=B.latest(b).plan,selectedCase=q.scope.includes(point)?point:B.evaluate(p.state,p,b).worst?.name||q.scope[0];
   return trace(id,q.parts.find(x=>x.mid===id)?.key,selectedCase)
  }
  if(a==='budget-auto')return suggest();
  if(a==='budget-new'||a==='budget-edit')return edit(p,a==='budget-new'?null:b);
  if(!b)return;
  const v=B.latest(b),r=B.evaluate(p.state,p,b);
  if(a==='budget-review')return modal('独立复核 · '+b.id+' V'+v.rev,
   '<b>'+esc(v.plan.name+'　'+short(r.allocated,v.plan.unit)+' / '+short(v.plan.limit,v.plan.unit))+'</b>'+
   small(v.plan.source+' · '+v.plan.conditions)+small(v.plan.rationale)+
   row('批准后需复验',esc(impacted(p,v)||'无新增复验项'))+small('批准仅确认分配方案，工程读数仍须逐项达标。')+
   select('决定','choice',[['return','退回修订'],['approve','批准分配']])+area('复核意见','reason'),'记录决定',
   d=>save({kind:'budgetDecision',id:b.id,revision:v.rev,approve:d.choice==='approve',reason:d.reason},p));
  if(a==='budget-export'){
   const report={format:'chiprelay-chip-budget/1',offline,at:new Date().toISOString(),project:{pid:p.pid,name:p.name,version:p.version,baseline:p.state.baseline,management:p.state.rev},budget:b,evaluation:r};
   const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));link.download=p.pid+'-'+b.id+'-V'+v.rev+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
  }
 }
 return {pane,summary,overview,action}
 }
 root.ChipBudgetView={create,demo}
})(globalThis);
