'use strict';
(function(global){
const S=global.RelaySkills,store='chiprelay.skill.product.1';
function create(c){
 const {esc:e,button:b,modal,area,field,select,options,box,small,tag,offline,actor,projects,api,toast,refresh,render}=c;
 let managing=c.initial==='skills',cycle=0,live=null,busy=false,choice='';
 const name=v=>v.spec.name+' · V'+v.rev;
 const limit=x=>x.limit.replace('<=','≤').replace('>=','≥')+' '+x.unit;
 const reading=x=>x.value==null?x.kind:'读数 '+x.value+' '+x.unit+'，要求 '+limit(x)+'，裕量 '+x.margin+' '+x.unit;
 const when=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
 const hint=t=>'<p class="sk-note">'+e(t)+'</p>';
 const pre=t=>'<pre class="sk-copy">'+e(t)+'</pre>';
 const go=(a,t,v='',cls='')=>b('sk-'+a,t,v,cls);
 const jump=(t,p,m)=>b('desk-open',t,JSON.stringify(['电路验收',p.pid,m.id]),'link');
 const methods=Object.entries(S.types);
 function local(d){
  const visible=new Map(projects().map(p=>[p.pid,p])),get=id=>{const p=visible.get(id);if(!p)throw Error('项目不可用');return p};
  const raw=localStorage.getItem(store),events=JSON.parse(raw||'[]');
  function act(data,user=actor(),role){
   const r=S.apply({visible,events,actor:user,id:crypto.randomUUID(),at:new Date().toISOString(),get:id=>role?{...get(id),role}:get(id),detail:RelayDrill.detail},data);
   if(r.event)events.push(r.event);return r
  }
  if(!raw&&visible.has('DEMO0')){
   const p=get('DEMO0'),base={pid:p.pid,stamp:S.stamp(p)};
   for(const spec of [
    {name:'工况覆盖核对',type:'coverage',description:'逐项对照验收计划，标出缺测或无效的读数。',body:'按工况和指标逐项核对。区分缺少原始数据、量纲不符和真实超限，列出需补测的组合。'},
    {name:'时钟锁定裕量复查',type:'limit',match:'锁定周期',description:'找出锁定周期超限的工况，核对实测值与限值。',body:'先核对锁定判据、参考时钟与计数窗口。保持网表、负载和测量窗口一致，比较不同角点的锁定标志和参考时钟边沿。检查启动时间与计数起点。不要直接修改规格。'}
   ]){
    const version=act({...base,action:'submit',spec},'林清','editor').event.id;
    act({...base,action:'review',version,approve:true,reason:'已核对演练判据和复验范围。'},'唐言','reviewer');
    act({...base,action:'publish',version},'周宁','owner')
   }
  }
  if(!raw&&visible.has('DEMO1')&&visible.has('DEMO0')){
   const source=get('DEMO1'),base={pid:source.pid,stamp:S.stamp(source)};
   const spec={name:'一代采集 · 唤醒时钟复查',type:'limit',match:'锁定周期',description:'先核对计数起点，再按二代要求复算，不复制旧结论。',body:'第一代采集芯片曾发生深睡唤醒计数使能晚启动。锁定参考时钟为 20 MHz，核对唤醒有效沿与起算边沿，保留稳定判据。固定激励和负载，复核 85 °C、50 fF 原始波形。分别核对 80 fF 负载和 125 °C 覆盖。历史读数不代替新增工况。'};
   const version=act({...base,action:'submit',spec},'林清','editor').event.id;
   act({...base,action:'review',version,approve:true,reason:'只共享方法，产品限值及工况由目标项目重新核定。'},'唐言','reviewer');
   act({...base,action:'publish',version},'周宁','owner');
   act({...base,action:'share',version,target:'DEMO0',enable:true},'周宁','owner')
  }
  const r=act(d);if(!raw||r.event)localStorage.setItem(store,JSON.stringify(events));return r
 }
 const send=async d=>offline?local(d):api('skills',d);
 function usage(v){
  const r=v.usage;
  if(!r)return '';
  return '<div class="pr-count">可见范围 · 执行 '+r.runs+' 次，涉及 '+r.projects+' 个项目 / '+r.modules+' 个模块。独立评价 '+r.reviewed+' 次，复测确认 '+r.solved+'，待复测 '+r.useful+'，未解决 '+r.miss+'，建议有误 '+r.wrong+'。'+(v.fromRun?small('源自复测记录 '+v.fromRun):'')+
   (r.scopes.length?'<details><summary>本项目工艺与拓扑反馈</summary>'+r.scopes.map(s=>small(s.name+' · '+s.count+' 条，复测确认 '+s.solved+'，未解决 '+s.miss+'，错误 '+s.wrong)).join('')+'</details>':'')+'</div>'
 }
 function library(q){
  const {p,data}=q,items=data.library;
  const card=v=>{
   const modify=v.local&&data.editor&&v.latest&&['已发布','已退回','已停用'].includes(v.state);
   const primary=v.canReview?go('review','审核',v.id,'prime'):v.canPublish?go('publish','发布',v.id,'prime'):v.canStop?go('share','项目授权',v.id):'';
   return `<div class="sk-line"><div class="sk-info"><div class="sk-label"><strong>${e(name(v))}</strong>${tag(v.state,v.active?'ok':'warn')}</div><p>${e(v.spec.description)}</p>${small((v.local?'本项目':'其他项目授权')+' · '+S.types[v.spec.type]+(v.spec.match?' · 匹配「'+v.spec.match+'」':' · 全部模块')+(v.author?' · '+v.author+' 提交':''))}${usage(v)}</div><div class="sk-actions">${primary}${go('detail','查看说明',v.id,'link')}${modify?go('edit','修订',v.id,'link'):''}${v.canStop?go('stop','停用',v.id,'link'):''}</div></div>`
  };
  const current=items.filter(v=>!v.local||v.latest||v.active),prior=items.filter(v=>!current.includes(v));
  return `<section class="sk-panel"><div class="sk-header"><div><h2>${e(p.name)} · Skill 管理</h2>${hint(offline?'演练使用虚构项目。切换右上角成员，体验提交、审核和发布。':'先提交设计方法，由另一人审核。负责人发布后，成员才能在模块中使用。')}</div><div class="sk-actions">${data.editor?go('edit','导入或新建 Skill','','prime'):''}${go('assistant','去设计助手')}</div></div>${current.map(card).join('')||hint('当前项目暂无可用 Skill。可由设计成员提交，或请其他项目负责人授权。')}${prior.length?'<details><summary>历史版本（'+prior.length+'）</summary>'+prior.map(card).join('')+'</details>':''}</section>`
 }
 function excerpt(r){
  const a=r.result,x=a.focus.find(x=>x.ref===r.advice?.focus)||a.focus[0];
  return `<div class="sk-res">${tag(r.mode==='model'?'模型建议 · 待验证':'规则核查 · 未调用模型','blue')}<strong>${e(S.types[a.type]+'　有效 '+a.valid+' / '+a.total+'　超限 '+a.failed+'　缺测或无效 '+a.missing)}</strong><p>${e('证据 '+x.ref+' · '+x.metric+' · '+x.condition+' · '+reading(x))}</p>${hint(r.advice?'待验证假设　'+r.advice.hypothesis:a.next)}${r.advice?hint('复验建议　'+r.advice.nextCheck):''}</div>`
 }
 function task(q){
  const {data,p,m,info}=q,{pin,editor,history}=data;
  const list=data.library,rec=list[0],chosen=list.find(v=>v.id===choice)||list.find(v=>v.id===pin?.version)||rec;
  choice=chosen?.id||'';
  const bound=pin?.valid&&pin.version===choice,latest=history.find(r=>r.current&&!r.hidden&&r.version===choice);
  const recent=chosen&&history.find(h=>h.version===chosen.id&&!h.hidden&&h.feedback);
  const experience=recent?'<div class="pr-history">'+tag('本模块上次评价 · '+S.outcomes[recent.feedback.outcome],recent.feedback.outcome==='solved'?'ok':'warn')+small(recent.feedback.process+' / '+recent.feedback.topology+' · '+recent.feedback.reason)+small('依据 '+recent.feedback.reference+'，使用前核对本版差异。')+'</div>':'';
  const reason=chosen===rec&&chosen?(chosen.spec.type==='limit'&&info.failed?'本版有 '+info.failed+' 项超限':chosen.spec.type==='coverage'&&info.valid<info.total?'本版有未覆盖的读数':chosen.spec.match?'匹配「'+chosen.spec.match+'」':'适用于当前模块'):'';
  const status=pin?.valid?'已绑定 '+name(list.find(x=>x.id===pin.version))+' · '+pin.by:pin?'原绑定已失效，请重新选择版本。':'尚未绑定';
  const steps=editor&&chosen?(bound?(info.eligible?go('run','运行规则核查','','prime')+(!offline&&c.model()?go('preview','预览模型分析'):''):jump('核对验收计划与读数',p,m)):go('bind',pin?'重新绑定':'绑定此版本',choice,'prime')):'';
  return `<section class="sk-panel sk-task"><div class="sk-header"><div><h2>模块 Skill</h2>${small(status)}</div><div class="sk-actions">${history.length?go('history','执行记录（'+history.length+'）','','link'):''}${go('manage','Skill 管理','','link')}</div></div>
   ${chosen?`<div class="sk-line"><div class="sk-info"><div class="sk-label">${reason?tag(((chosen.usage?.wrong||chosen.usage?.miss)?'有反例 · ':'推荐 · ')+reason,(chosen.usage?.wrong||chosen.usage?.miss)?'warn':'ok'):''}<select id="sk-choice" aria-label="选择 Skill 版本">${options(list.map(v=>[v.id,name(v)+(v.local?'':' · 已授权')]),choice)}</select></div><p>${e(chosen.spec.description)}</p>${small(!editor?'当前身份可查看方法和记录。':!bound?'绑定后仅在此模块使用选定版本。':!info.eligible?'需要当前计划下的有效测量。':offline?'使用演练读数，不连接模型。':c.model()?'模型分析需预览并确认发送。':'当前未配置本机模型。')}</div><div class="sk-actions">${steps}${go('detail','查看说明',choice,'link')}</div></div>`:hint('当前模块暂无匹配的已发布版本。可到 Skill 管理查看适用范围或申请授权。')}
   ${experience}${bound&&latest?excerpt(latest):''}${pin&&editor?'<div class="sk-foot">'+go('unbind','解除绑定','','link')+'</div>':''}</section>`
 }
 function present(q){return q===live&&q.seq===cycle&&q.user===actor()&&q.node?.isConnected}
 function paint(q){if(present(q))q.node.innerHTML=q.m?task(q):library(q)}
 async function load(q){
  const turn=q.turn=(q.turn||0)+1;
  const data=await send({action:'list',pid:q.p.pid,mid:q.m?.id});
  if(!present(q)||turn!==q.turn)return;
  if(!S.eq(data.stamp,S.stamp(q.p)))throw Error('项目已变化，请刷新后核对。');
  if(q.data&&S.eq(q.data,data))return;
  if(q.data&&box.open&&q.dialog===box.querySelector('form')&&!q.dialog.querySelector('#sk-file')){
   box.close();box.replaceChildren();toast('Skill 或授权已更新，请重新核对。')
  }
  q.data=data;paint(q)
 }
 function failure(q,err){
  if(!present(q))return;
  if(box.open&&q.dialog===box.querySelector('form')){box.close();box.replaceChildren()}
  q.data=null;q.node.innerHTML=hint(err.message)+b('refresh','刷新项目')
 }
 function mount(p,info){
  if(!p)return hint('请先选择有权限的设计项目。');
  const q=live={seq:cycle,p,user:actor(),m:info?.m,info};choice='';
  queueMicrotask(()=>{if(live!==q)return;q.node=document.getElementById('sk-host');load(q).catch(err=>failure(q,err))});
  return '<div id="sk-host" aria-live="polite">'+hint('正在核对可用版本…')+'</div>'
 }
 function pane(p,old){
  return '<div class="sk-tabs">'+['设计经验','Skill 管理'].map((t,i)=>'<button data-a="sk-'+(i?'manage':'knowledge')+'" aria-pressed="'+(managing===!!i)+'">'+t+'</button>').join('')+'</div>'+(managing?mount(p):old())
 }
 function describe(v){
  return '<strong>'+e(name(v))+'</strong>'+hint(v.spec.description)+small(S.types[v.spec.type]+' · '+(v.spec.match?'匹配「'+v.spec.match+'」':'全部模块')+' · '+v.state)+pre(v.spec.body)+
   (v.author?hint('提交人　'+v.author+'　'+when(v.at)):'')+(v.reviewer?hint('审核人　'+v.reviewer+'　'+v.reason):'')+(v.publisher?hint('发布人　'+v.publisher):'')+(v.stopped?hint('停用原因　'+v.stopped):'')+small('版本编号 '+v.id)
 }
 function historyItem(r){
  const summary=when(r.at)+' · '+r.actor+' · '+(r.hidden?'授权已收回':r.name+' V'+r.rev+' · '+(r.current?'本版':'历史')+' · '+(r.mode==='model'?'模型':'规则'));
  if(r.hidden)return hint(summary);
  const a=r.result;
  return '<details class="sk-hist"><summary>'+e(summary)+'</summary>'+excerpt(r)+
   (r.feedback?'<div class="pr-history"><b>'+e(S.outcomes[r.feedback.outcome])+'</b>'+small(r.feedback.process+' / '+r.feedback.topology+' · '+r.feedback.actor)+hint(r.feedback.reason)+small('复核依据 · '+r.feedback.reference)+'</div>':'')+
   (r.canRate?go('rate','评价本次方法',r.id):'')+(r.canDraft?go('draft','提炼为候选 Skill',r.id):'')+
   hint('工程 V'+a.engineering+' · IP 基线 R'+a.baseline+' · 计划 R'+a.plan+' · 测量 #'+a.run+' '+a.revision+(r.model?' · 模型 '+r.model:''))+
   small('关键读数（最多 8 条）')+a.focus.map(x=>'<p>'+e('证据 '+x.ref+'　'+x.metric+' / '+x.condition+'　'+reading(x))+small([x.row?'原始行 '+x.row:'',x.source?'来源 '+x.source:''].filter(Boolean).join(' · '))+'</p>').join('')+'<details><summary>查看版本和记录编号</summary>'+small('版本编号 '+r.version)+small('记录编号 '+r.id)+small('测量绑定 '+a.binding)+'</details></details>'
 }
 async function action(a,id){
  if(a==='sk-knowledge'||a==='sk-manage'){managing=a==='sk-manage';return c.navigate('设计知识库')}
  if(a==='sk-assistant')return c.navigate('AI 设计助手');
  const q=live;if(!q||!present(q)||!q.data||busy)return;
  const {p,m,data}=q,v=data.library.find(x=>x.id===(id||choice));
  const base={pid:p.pid,mid:m?.id,stamp:data.stamp,last:data.last,version:v?.id};
  function dialog(title,body,ok,fn){
   modal(title,'<div class="sk-dialog">'+body+'</div>',ok,fn);q.dialog=box.querySelector('form')
  }
  async function save(action,fields={},msg='已保存'){
   if(!present(q)||busy)throw Error('页面已变化，请刷新。');
   busy=true;
   try{
    await send({...base,...fields,action,request:crypto.randomUUID()});
    if(!present(q))return;
    if(box.open)box.close();box.replaceChildren();
    await load(q).catch(err=>failure(q,err));toast(msg)
   }finally{busy=false}
  }
  if(a==='sk-rate'||a==='sk-draft'){
   const r=data.history.find(x=>x.id===id&&!x.hidden);
   if(!r)throw Error('记录已变化，请刷新');
   if(a==='sk-rate')return dialog('独立评价 · '+r.name,hint('对照执行记录和后续证据。确认有效需要新的已复核测量；评价不替代工程验收。')+select('复核结论','outcome',Object.entries(S.outcomes),'useful')+field('适用工艺','process')+field('电路拓扑或工作模式','topology')+field('报告或波形编号','reference')+area('结论、反例或限制','reason'),'保存评价',d=>save('feedback',{...d,run:r.id,version:r.version},'独立评价已记录'));
   const f=r.feedback;
   return dialog('提炼为新方法',hint('从复测反馈起草。检查适用范围并清除敏感信息，另行审核发布。')+field('名称','name',r.name.slice(0,55)+' · 复测经验')+field('适用范围','description',f.process+' / '+f.topology)+select('核查方式','type',methods,r.result.type)+area('方法、验证条件与限制','body','适用范围：'+f.process+' / '+f.topology+'\n已复核结论：'+f.reason+'\n复验步骤：'+r.result.next),'提交独立审核',d=>save('submit',{fromRun:r.id,version:'',spec:S.spec({...d,match:r.result.focus[0].metric.slice(0,60)})},'已提交候选方法'));
  }
  if(a==='sk-detail')return dialog('Skill 使用说明',describe(v));
  if(a==='sk-history')return dialog(m.name+' · 执行记录',hint('“本版”表示版本和读数仍匹配。所有结果只供复核，不写入验收结论。')+data.history.map(historyItem).join(''));
  if(a==='sk-edit'){
   const s=v?.spec||{};
   dialog(v?'修订为 V'+(v.rev+1):'提交设计 Skill','<label>从 SKILL.md 填入内容<input type="file" id="sk-file" accept=".md,text/markdown"></label>'+small('可直接填写。只读取 UTF-8 说明，不会运行脚本。请先移除敏感路径和凭据。')+
    field('方法名称','name',s.name||'','text','maxlength="72"')+field('用途','description',s.description||'','text','maxlength="260"')+
    select('规则核查方式','type',methods,s.type||'limit')+'<label>匹配模块名、依据或指标（可选）<input name="match" maxlength="60" placeholder="留空适用于所有模块" value="'+e(s.match)+'"></label>'+
    area('操作说明','body',s.body)+small('规则核查只使用上面选择的内置方法。模型分析才会发送操作说明。'),'提交审核',d=>save('submit',{spec:S.spec(d)},'已提交，等待另一位成员审核'));
   const form=q.dialog,upload=form.querySelector('#sk-file'),err=form.querySelector('[role=alert]');
   upload.onchange=async()=>{
    const file=upload.files[0];if(!file)return;
    try{
     if(!/\.md$/i.test(file.name)||file.size>65536)throw Error('请选择不超过 64 KB 的 Markdown 说明。');
     const parsed=S.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
     if(form!==q.dialog||upload.files[0]!==file)return;
     for(const [k,value] of Object.entries(parsed))form.elements.namedItem(k).value=value;
     err.textContent=''
    }catch(ex){err.textContent=ex.message}
   };return
  }
  if(a==='sk-review')return dialog('独立审核',describe(v)+select('审核决定','decision',[['','请选择'],['yes','同意发布'],['no','退回修订']],'')+area('审核依据','reason'),'记录审核',d=>save('review',{approve:d.decision==='yes',reason:d.reason}));
  if(a==='sk-publish')return dialog('发布到本项目',describe(v)+hint('其他项目需要单独授权。已绑定的模块保留原版本。'),'确认发布',()=>save('publish',{},'已发布到本项目'));
  if(a==='sk-stop')return dialog('停用 '+name(v),hint('本项目和获授权项目都将停止使用该版本，原绑定随即失效。')+area('停用原因','reason'),'确认停用',d=>save('retire',d));
  if(a==='sk-share'){
   const ids=projects().filter(x=>x.pid!==p.pid&&!v.grants.some(g=>g.pid===x.pid));
   const choices=[['','请选择操作'],...v.grants.map(g=>['-'+g.grant,'收回 · '+(projects().find(x=>x.pid===g.pid)?.name||'已不可见项目 '+g.grant.slice(0,8))]),...ids.map(x=>['+'+x.pid,'授权 · '+x.name])];
   return dialog('项目授权 · '+name(v),hint('仅共享这个版本的说明和规则。目标项目所有成员可读，设计成员能绑定和调用。不会共享源工程或测量记录。')+hint('已授权 '+v.grants.length+' 个项目')+(choices.length>1?select('目标项目','target',choices,''):hint('没有其他可授权的项目。')),choices.length>1?'确认变更':'',d=>save('share',d.target[0]==='+'?{enable:true,target:d.target.slice(1)}:{enable:false,grant:d.target.slice(1)}))
  }
  if(a==='sk-bind')return dialog('绑定到 '+m.name,describe(v)+hint(p.name+' · 工程 V'+p.version+' · IP 基线 R'+p.state.baseline+'。新版本发布后不会自动替换。'+(data.pin?'本次将替换原绑定。':'')),'确认绑定',()=>save('bind',{},'已绑定 '+name(v)));
  if(a==='sk-unbind')return dialog('解除本模块绑定',hint('保留执行历史，后续调用需要重新绑定。'),'解除绑定',()=>save('unbind',{},'已解除绑定'));
  if(a==='sk-run')return save('run',{mode:'rule'},'规则核查已记录，未调用模型');
  if(a==='sk-preview'){
   const preview=await send({...base,action:'preview'});
   if(!present(q)||choice!==v.id||box.open||q.data!==data)return;
   return dialog('确认发送到本机模型',hint(preview.model+' · '+name(v)+'。以下为完整消息及输出格式。请检查操作说明、指标和工况中是否含敏感信息。')+pre(JSON.stringify(preview.input,null,2)),'确认发送',()=>save('run',{mode:'model',confirm:true,binding:preview.binding},'已记录模型建议，请核对证据'))
  }
 }
 return {pane,action,mount,active:()=>managing,cycle(){live=null;cycle++},reset(){managing=false;localStorage.removeItem(store)},
  choose(id){if(live?.data){choice=id;paint(live)}},
  async verify(){const q=live;if(q?.data&&!busy&&present(q))try{await load(q)}catch(err){failure(q,err)}}
 }
}
global.SkillView={create}
})(globalThis);
