'use strict';
window.KnowledgeView={create(ui){
 const {actor,cur,projects,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,api,token,toast,refresh}=ui;
 const K=DesignKnowledge,R=RelayReuse;
 let demo,followups=[],ps=[],cards=[],focus='',query='',filter='all',epoch=0,report=null,host,chosen,sourceId='',targets=[];
 const all=()=>offline?demo.projects(actor()):projects(),find=id=>ps.find(p=>p.pid===id);
 const invoke=d=>offline?Promise.resolve(demo.ask(actor(),d)):api('knowledge',d);
 const time=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
 const mark=(t)=>tag(t,['已发布','复验通过'].includes(t)?'ok':['待审核','试用中'].includes(t)?'blue':'warn');
 const fmt=n=>Number.isFinite(n)?String(+n.toPrecision(6)):'—';
 const signed=n=>(n>0?'+':'')+fmt(n);
 const clear=()=>{epoch++;host=null;followups=[];ps=[];cards=[];chosen=null;targets=[];report=null};
 const reset=()=>{clear();demo=null;focus='';sourceId='';filter='all';query=''};
 const inline=(a,t,v='',cls='')=>button('kb-'+a,t,v,cls);
 const dateLine=e=>e.actor+' · '+time(e.at);
 const fact=(name,value)=>'<div><small>'+esc(name)+'</small><b>'+esc(value)+'</b></div>';
 const line=(label,t)=>'<div class="kb-line"><b>'+esc(label)+'</b><span>'+esc(t)+'</span></div>';
 const warn=t=>'<div class="kb-warn">'+esc(t)+'</div>';
 const digest=s=>s.runHash&&s.runHash.length>24?s.runHash.slice(0,12)+'…':s.runHash;
 const allowed=()=>host&&host.isConnected;
 function pane(p){
  if(!p&&!offline)return blank('请先建立或加入项目。');
  if(offline&&!demo)demo=KnowledgeDemo();
  ps=all();sourceId=offline?(sourceId||ps[0].pid):p.pid;
  const id=epoch;
  Promise.resolve().then(async()=>{
   if(id!==epoch)return;
   host=document.querySelector('.kb-page');if(!allowed())return;
   try{
    const response=await invoke({action:'list'});if(id!==epoch||!allowed())return;
    cards=response.cards;followups=response.followups;paint()
   }catch(err){if(id===epoch&&allowed())host.textContent='无法读取知识库。'+err.message}
  });
  return '<div class="kb-page" aria-live="polite">正在核对项目权限与来源证据…</div>'
 }
 function paint(){
  if(!allowed())return;
  const p=find(sourceId);
  const available=cards.filter(x=>x.status==='已发布'),todo=cards.filter(x=>x.status==='待审核');
  const uses=cards.flatMap(x=>x.uses),attention=x=>x.uses.some(u=>['反例','需复查'].includes(u.status))||['待复验','待修订'].includes(x.status);
  const groups=[['all','全部版本',cards],['live','已发布',available],['review','待审核',todo],['use','有试用记录',cards.filter(x=>x.uses.length)],['attention','需关注',cards.filter(attention)]];
  const terms=query.trim().toLowerCase().split(/\s+/);
  const list=groups.find(g=>g[0]===filter)[2].filter(x=>{
   const hay=JSON.stringify([x.note,x.source,x.actor,x.status,x.decision,x.uses]).toLowerCase();return terms.every(t=>hay.includes(t))
  });
  chosen=list.find(x=>x.id===focus)||list.find(x=>x.status==='已发布')||list[0];
  focus=chosen?.id||'';
  const can=p.mods.some(m=>K.writer(p,m,actor()));
  const add=can?inline('new','＋ 提交经验','','prime'):'';
  host.innerHTML=`<div class="kb-tools"><form id="kb-search"><input id="kb-query" aria-label="检索经验" placeholder="搜失效现象、模块、工艺、指标或整改编号" value="${esc(query)}"><button>检索</button></form>${query?inline('clear','清除'):''}${inline('work','复查清单 · '+followups.length)}${add}${offline?inline('reset','重演'):''}</div>
   <div class="kb-tabs">${groups.map(([id,title,items])=>inline('filter',title+'  '+items.length,id,filter===id?'chosen':'')).join('')}</div>
   <div class="kb-grid"><div class="kb-rail"><div class="kb-legend">${esc(offline?'演练项目':'可见项目')} · ${uses.filter(u=>u.status==='复验通过').length} 次复验通过</div>
   ${list.map(x=>`<button type="button" data-a="kb-show" data-v="${esc(x.id)}" aria-pressed="${x===chosen}"><span>${mark(x.status)} V${x.rev}</span><strong>${esc(x.note.title)}</strong>${small(x.source.name+' / '+x.source.key)}${x.uses.length?small('试用 '+x.uses.length+' 次 · '+x.uses.map(u=>u.status).join('、')):''}</button>`).join('')||blank('没有符合条件的记录')}
   <div class="kb-tip">${esc(offline?'演练使用虚构项目。可切换右上角角色，刷新页面恢复初始数据。':'仅显示有权访问的来源。试用记录需要同时拥有两个项目的权限。')}</div></div>
   <div class="kb-body">${chosen?detail(chosen):card('从已复核的电路指标开始','',`<div class="pad">${esc(query||filter!=='all'?'尝试清除筛选或更换关键词。':'选择来源项目，完成验收计划、测量和独立复核后，由模块负责人或项目负责人提交经验。')}${small('当前来源 · '+p.name)}${p.mods.map(m=>{const k=m.electrical?.totals?.[0]?.key;return row(esc(m.name),esc((k?K.gaps(p,m,k):['无指标']).join('，')||'可提交'))}).join('')}</div>`)}</div></div>`;
  host.querySelector('#kb-search').onsubmit=e=>{e.preventDefault();query=host.querySelector('#kb-query').value;report=null;paint()};
  if(chosen&&report)showReport()
 }
 function detail(x){
  const s=x.source,w=s.worst,n=x.note,f=s.fix,decision=x.decision;
  const actions=[x.canReview&&!x.problems.length?inline('approve','审核发布','','prime'):'',x.canReview?inline('return','退回修改'):'',x.canRevise?inline('revise','修订'):'',x.canWithdraw?inline('withdraw','撤回'):''].join('');
  const history=cards.filter(y=>y.root===x.root).map(y=>inline('show','V'+y.rev+' · '+y.status,y.id,y===x?'chosen':''));
  const z=s.silicon;
  const silicon=z?'<div class="kb-evidence"><strong>硅后复验 · '+esc(z.spin+' / '+z.lot)+'</strong>'+line('计划号',z.campaign)+line('关联运行',z.run+' · '+z.count+' 个有效测点')+line('首轮异常',z.first.open+' 个测点')+line('整改与复核',(z.action||'首轮通过')+' · '+z.reviewer+' · '+z.decision)+line('测量摘要',z.hash)+'</div>':'';
  const fix=f?`<div class="kb-evidence"><strong>${esc(f.report+' / '+f.ref+' → '+f.id+'　'+f.title)}</strong>${line('原问题',f.detail)}${line('整改复验',f.reason+' · '+f.proof)}${line('关闭人',f.closedBy+' · '+f.decision)}</div>`:'';
  const stats=fact('最小裕量工况',w.case)+fact('来源实测',fmt(w.value)+' '+s.unit)+fact('来源限值',s.op+' '+s.limit+' '+s.unit)+fact('最小裕量',signed(w.margin)+' '+s.unit);
  const body=`<section class="kb-story"><div class="kb-head">${x.status==='已发布'?inline('jump','查看目标复算 ↓','','kb-jump'):''}<div>${mark(x.status)}　${esc(s.name+' / '+s.module+'　·　V'+x.rev)}</div><h2>${esc(n.title)}</h2><div>${esc(s.key+'　·　'+s.passed+' / '+s.expected+' 工况满足来源要求')}</div><div class="kb-numbers">${stats}</div></div>
   ${x.problems.length?warn(x.problems.join('，')+'。历史读数仅供追溯。'):''}
   ${x.withdrawal?warn('已撤回整个条目 · '+dateLine(x.withdrawal)+' · '+x.withdrawal.reason):''}
   <div class="kb-copy">${line('失效现象',n.observed)}${line(x.confidence==='confirmed'?'机理结论¹':'机理假设',n.cause)}${line('整改措施',n.remedy)}${line('适用条件',n.scope)}${line('禁用条件',n.exclude)}${line('复验方法',n.method)}${x.confidence==='confirmed'?small('¹ 工程人员依据整改记录作出的判断，平台核对关联关系与数据。'):''}</div>
   ${silicon}${fix}<details class="kb-origin"><summary>来源与复核凭据　${esc(digest(s))}</summary>${line('来源',s.pid+' / '+s.mid+' · 工程 V'+s.engineering+' · 基线 R'+s.baseline+' · 验收计划 V'+s.contract)}
    ${line('原始读数',w.source+' · '+s.revision)}${line('运行摘要',s.runHash)}${line('工程复核',s.runBy+' 执行 / '+s.reviewBy+' 复核')}${s.sos?line('SOS 基线',s.sos):''}${s.ticket?line('采集记录',s.ticket):''}
    ${Object.entries(s.fields||{}).map(([k,v])=>line(CircuitPolicy.fields[k]||k,v)).join('')}</details>
   <div class="kb-by">${small('提交 · '+dateLine(x))}${decision?small((decision.approve?'发布':'退回')+' · '+dateLine(decision)+' · '+decision.reason):small('等待其他具备审核权限的成员处理。')}<div>${actions}</div></div>
   ${history.length>1?'<div class="kb-versions">'+history.join('')+'</div>':''}</section>`;
  return body+useLog(x)+(x.status==='已发布'?match(x):'')+(offline?'<div class="kb-foot">'+inline('change','模拟来源计划变更')+small('限演练。改动后查看“需关注”，检查受影响的试用记录。')+'</div>':'')
 }
 function useLog(x){
  if(!x.uses.length)return '';
  return card('采用与复验记录','',x.uses.slice().reverse().map(u=>{
   const r=u.result,v=r?.evidence,t=u.target;
   const verdict=r?line(({counter:'反例',decline:'未采用',verified:'复验通过'})[r.outcome],dateLine(r)+' · '+r.reason):'';
   return `<div class="kb-use"><strong>${esc(t.name+' / '+t.module+' · '+t.owner)}</strong>　${mark(u.status)}
   ${small(dateLine(u)+' · '+u.reason)}${u.problems.length?warn(u.problems.join('，')):''}
   ${verdict}${u.retirement?line('停止沿用',dateLine(u.retirement)+' · '+u.retirement.reason):''}${u.canRetire?inline('retire','停止沿用并留档',u.id):''}${v?.worst?line('目标读数',v.worst.case+' · '+fmt(v.worst.value)+' '+v.unit+' · 裕量 '+signed(v.worst.margin)+' '+v.unit+' · '+(v.reviewBy||'未复核')):''}
   <details><summary>试用时的复验清单</summary>${summary(u)}${v?line('反馈证据',v.runHash||'无测量'):''}</details>
   ${u.canRespond?`<div class="kb-actions">${u.ready?inline('verified','登记复验通过',u.id,'prime'):offline&&!u.problems.length?inline('run','模拟目标测量与独立复核',u.id,'prime'):''}${inline('counter','登记反例',u.id)}${inline('decline','不采用',u.id)}</div>${u.ready?'':small('通过需试用后新测量、独立复核，并保持来源与目标条件有效。')}`:''}</div>`
  }).join(''))
 }
 function match(x){
  const s=x.source;
  targets=ps.flatMap(p=>p.pid===x.src?[]:p.mods.filter(m=>m.electrical?.totals.some(z=>z.key===s.key&&z.unit===s.unit)).map(m=>({p,m})));
  if(!targets.length)return card('跨项目复验','',blank('尚无可访问且同名同单位的目标指标。'));
  const i=targets.findIndex(z=>z.p.pid===(report?.target.pid||sourceId)&&(!report||z.m.id===report.target.mid));
  return card('按目标规格复算',inline('compare','生成复验清单','','prime'),`<div class="kb-match"><select aria-label="接收项目与模块" id="kb-target">${options(targets.map(({p,m},i)=>[i,p.name+' / '+m.name+' · '+m.owner]),Math.max(0,i))}</select>${small('先核对适用与禁用条件。复算不会修改目标测量或批准交付。')}</div><div id="kb-report"></div>`)
 }
 function summary(r){
  return (r.warnings||[]).map(warn).join('')+table(['工况','原读数','目标要求','复算裕量','判定'],r.rows.map(y=>[esc(y.case),esc(fmt(y.value)),esc(y.op+' '+y.limit+' '+y.unit),esc(signed(y.margin)),tag(R.kinds[y.kind],y.kind==='cite'?'ok':y.kind==='recalc'?'blue':'warn')+small(y.reason)]))+
   (r.checks.length?'<details><summary>条件差异 · '+r.checks.length+' 项</summary>'+r.checks.map(c=>line(c.label,c.from+' → '+c.to)).join('')+'</details>':'')
 }
 function showReport(){
  const node=host.querySelector('#kb-report');if(!node||chosen.id!==report.id)return;
  node.innerHTML=summary(report)+'<div class="kb-actions">'+inline('export','导出复验清单')+(report.canTrial?inline('trial','登记试用','','prime'):'')+'</div>'+small('试用需目标负责人操作、验收计划已批准，且该模块没有进行中的同版试用。');
 }
 function payload(x,p,q){return {card:x?.id,src:p.pid,stamps:[token(p),...(q?[token(q)]:[])]}}
 async function send(d){
  const id=epoch,res=await invoke(d);if(id!==epoch||!allowed())return;
  focus=res.event.kind==='submit'?res.event.id:res.event.card;query='';filter='all';box.close();await refresh();toast('已记录，原始工程数据保持不变')
 }
 function write(p,m,k,x){
  const g=K.gaps(p,m,k);if(g.length)throw Error(g.join('，'));
  const fs=K.fixes(p,m,k),d=payload(x,p),n=x?.note||{};
  modal(x?'修订经验 · 保留旧版':'提交设计经验',small(p.name+' / '+m.name+' · '+k)+select('关联已关闭整改','fix',[['none','仅引用已复核指标'],...fs.map(f=>[f.id,f.id+' · '+f.title])],x?.source.fix?.id||'none')+
   select('机理依据','confidence',[['hypothesis','待验证假设'],['confirmed','工程确认 · 需关联整改']],x?.confidence||'hypothesis')+
   Object.entries(K.labels).map(([key,label])=>key==='title'?field(label,key,n[key]||'','text','maxlength="100"'):area(label,key,n[key]||'')).join('')+small('每项最多 800 字。请勿填写其他项目的受限信息。'),'提交审核',
   ({fix,confidence,...note})=>send({...d,action:'submit',key:k,mid:m.id,fix:fix==='none'?'':fix,confidence,note}))
 }
 function download(data,name){
  const link=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download=name;link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
 }
 function action(a,v){
  const x=chosen,id=epoch;
  if(a==='kb-reset'){reset();return refresh()}
  if(!allowed())return;
  if(a==='kb-jump')return host.querySelector('.kb-body>section:last-of-type')?.scrollIntoView({block:'center'});
  if(a==='kb-work'){
   const info='当前可见范围内的试用、反例及待复查记录，按目标模块现任负责人排列。';
   return modal('跨项目复查清单',small(info)+(followups.map(z=>'<div class="kb-work">'+mark(z.status)+'　<strong>'+esc(z.owner+' / '+z.project+' / '+z.module)+'</strong>'+small(z.title+' · V'+z.rev+' · '+z.metric)+line('原因',z.reason)+line('下一步',z.action)+inline('inspect','查看来源与处置记录',z.card,'link')+'</div>').join('')||blank('没有需要追踪的试用或反例。')),followups.length?'导出清单':'',async()=>{
    const res=await invoke({action:'list'});if(id!==epoch||!allowed()||!box.open)return;
    download({format:'chiprelay-followup/1',generated:new Date().toISOString(),scope:info,items:res.followups},'ChipRelay-跨项目复查清单.json');box.close()
   })
  }
  if(a==='kb-inspect'){box.close();query='';filter='all';focus=v;report=null;paint();host.querySelector('.kb-use')?.scrollIntoView({block:'center'});return}
  if(a==='kb-change'||a==='kb-run'){
   if(!offline||!['周宁','林清'].includes(actor()))return toast('请切换至示例负责人或设计成员');
   if(a==='kb-run')demo.advance();else demo.change();return refresh()
  }
  if(['kb-filter','kb-show','kb-clear'].includes(a)){
   report=null;
   if(a==='kb-filter'){filter=v;focus=''}
   if(a==='kb-show')focus=v;
   if(a==='kb-clear'){query='';filter='all'}
   paint();return
  }
  if(a==='kb-new'){
   const p=find(sourceId),choices=p.mods.filter(m=>K.writer(p,m,actor())).flatMap(m=>(m.electrical?.totals||[]).map(k=>({m,k,g:K.gaps(p,m,k.key)})));
   const valid=choices.filter(c=>!c.g.length);
   return modal('选择已复核的来源指标',small('当前项目 · '+p.name)+(valid.length?select('来源模块与指标','index',valid.map(({m,k},i)=>[i,m.name+' / '+k.key+' · '+k.unit]),0):blank('本项目尚无可提交指标。'))+
    choices.filter(c=>c.g.length).map(({m,k,g})=>line(m.name+' / '+k.key,g.join('，'))).join(''),valid.length?'填写经验':'',d=>{const c=valid[Number(d.index)];write(p,c.m,c.k.key)})
  }
  if(!x)return;
  const p=find(x.src),d=payload(x,p);
  if(a==='kb-revise')return write(p,p.mods.find(m=>m.id===x.source.mid),x.source.key,x);
  const reason=(title,command,hint)=>modal(title,small(x.note.title+' · V'+x.rev)+area(hint+'（最多 500 字）','reason'),'确认'+title,({reason})=>send({...command,reason}));
  if(['kb-approve','kb-return'].includes(a))return reason(a==='kb-approve'?'审核发布':'退回修改',{...d,action:'review',approve:a==='kb-approve'},'对来源、机理和适用边界的意见');
  if(a==='kb-withdraw')return reason('撤回全部版本',{...d,action:'withdraw'},'撤回理由及已采用项目的处理建议');
  if(a==='kb-compare'){
   const t=host.querySelector('#kb-target'),{p:q,m}=targets[Number(t.value)],value=t.value;
   const data={...payload(x,p,q),dst:q.pid,dm:m.id,action:'compare'};
   return invoke(data).then(res=>{
    if(epoch!==id||!allowed()||!t.isConnected||value!==t.value)return;
    report={...res.report,canTrial:res.canTrial};showReport();host.querySelector('#kb-report').scrollIntoView({block:'nearest'})
   })
  }
  if(a==='kb-export'||a==='kb-trial'){
   const t=report?.target,q=t&&find(t.pid);
   if(!q||report.id!==x.id)throw Error('请重新生成复验清单');
   const data={...payload(x,p,q),dst:q.pid,dm:t.mid};
   if(a==='kb-trial')return reason('登记试用',{...data,action:'trial'},'在 '+q.name+' / '+t.module+' 的适用性判断与补验计划');
   return invoke({...data,action:'compare'}).then(res=>{
    if(id!==epoch||!allowed()||chosen!==x||report?.target!==t)return;
    download(res.report,'ChipRelay-复验清单-V'+x.rev+'.json')
   })
  }
  const u=x.uses.find(y=>y.id===v);
  if(u&&a==='kb-retire')return reason('停止沿用',{...payload(x,p,find(u.dst)),action:'retire',trial:v},'目标项目停止沿用的原因及后续处理');
  if(u)return reason(({verified:'登记复验通过',counter:'登记反例',decline:'结束试用'})[a.slice(3)],{...payload(x,p,find(u.dst)),action:'feedback',trial:v,outcome:a.slice(3)},'填写目标实测结论、反例条件或未采用原因')
 }
 document.addEventListener('change',e=>{if(e.target.id==='kb-target'&&allowed()){report=null;host.querySelector('#kb-report').replaceChildren()}});
 return {pane,action,clear,reset}
}};
