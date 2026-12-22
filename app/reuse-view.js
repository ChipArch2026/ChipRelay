'use strict';
window.reusePane=function(kit){
 const {projects,cur,offline,actor,esc,tag,small,card,table,row,button,blank,options,modal,select,area,api,persist,refresh,render,toast,go,chooseProject}=kit;
 let inbox=[];
 const R=RelayReuse,P=Portfolio,E=CircuitPolicy,D=RelayDrill;
 let source='',sm='',dm='',scope='',filter='',page=0,view,serial=0;
 const pick=(id,label,items,v)=>'<label>'+esc(label)+'<select id="r-'+id+'">'+options(items,v)+'</select></label>';
 const short=n=>Number.isFinite(n)?Number(n.toPrecision(6)):'—';
 const limit=x=>x?x.op.replace('>=','≥').replace('<=','≤')+' '+x.limit+' '+x.unit:'—';
 const moduleOptions=p=>p.mods.filter(m=>m.electrical).map(m=>[m.id,m.name]);
 const chip=x=>esc(x.project)+' / '+esc(x.module)+small('工程 V'+x.stamp[1]+' · 基线 R'+x.baseline+' · 计划 '+(x.contract?'C'+x.contract:'待提交')+' · '+x.owner);
 const actions=()=>button('r-json','导出评估单')+button('r-csv','下载待办 CSV','','prime');
 function clear(){view=null;serial++}
 function pane(){
  clear();
  const q=cur(),ps=projects(),others=ps.filter(p=>p!==q&&moduleOptions(p).length);
  if(!q||!moduleOptions(q).length||!others.length)return card('跨项目复用评估',offline?'':button('design','工程工作区'),blank('请选择已有工程模块的目标项目。至少需要两个有权访问且已设立模块的项目。'));
  if(scope!==q.pid){scope=q.pid;dm='';sm='';source='';filter='';page=0}
  const n=q.mods.find(x=>x.id===dm&&x.electrical)||q.mods.find(x=>x.electrical);dm=n.id;
  const similar=p=>p.mods.find(m=>m.electrical&&m.name===n.name);
  const related=p=>p.state.ips.some(i=>q.state.ips.some(j=>i.name===j.name&&i.process===j.process&&i.version===j.version));
  const p=others.find(x=>x.pid===source)||others.find(x=>related(x)&&similar(x))||others.find(related)||others.find(similar)||others[0];source=p.pid;
  const m=p.mods.find(x=>x.id===sm&&x.electrical)||similar(p)||p.mods.find(x=>x.electrical);sm=m.id;
  const body='<div class="r-picks">'+pick('source','来源项目',others.map(x=>[x.pid,x.name]),source)+pick('sm','历史模块',moduleOptions(p),sm)+
   '<div class="r-arrow">→</div>'+pick('dm','目标模块 · '+q.name,moduleOptions(q),dm)+'</div>';
  const ticket=serial;
  queueMicrotask(()=>{if(ticket===serial&&document.querySelector('#r-result'))load(p,m,q,n,ticket)});
  return card('这份报告，能沿用到哪里？',tag(offline?'时钟 IP 演练 · 虚构数据':'仅限已授权项目','blue')+'　'+button('r-inbox','待复核清单'),body)+
   '<div id="r-result" aria-live="polite">按目标验收计划逐项核对…</div>'
 }
 async function load(p,m,q,n,ticket){
  const target=document.querySelector('#r-result'),pair=[p.pid,m.id,q.pid,n.id],stamps=[R.stamp(p),R.stamp(q)];
  try{
   const data=offline?{report:R.compare(p,m,D.detail(p,m),q,n,D.detail(q,n)),records:(q.reuse||[]).filter(x=>R.same(x.pair,pair)).slice(0,30)}:
    await api('reuse',{action:'compare',pair,stamps});
   if(ticket!==serial||!target.isConnected)return;
   view={...data,pair,stamps};draw();
  }catch(e){if(ticket===serial&&target.isConnected)target.textContent=e.message}
 }
 function draw(){
  if(!view)return;
  const {report:r,records}=view,{source:s,target:t,counts}=r,q=cur();
  const list=r.rows.filter(x=>!filter||x.kind===filter);
  page=Math.max(0,Math.min(page,Math.ceil(list.length/40)-1));
  const pending=records.find(x=>!x.reviewer&&R.current(r,x));
  const canReview=pending&&P.reviewable(q.role)&&![pending.author,s.owner,t.owner,s.runBy,t.runBy].includes(actor());
  const reviewBtn=pending?(canReview?button('r-review','独立复核建议',pending.id,'prime'):tag('待独立复核','blue')):
    P.editable(q.role)?button('r-submit','提交复用评估','','prime'):'';
  const cards=Object.entries(R.kinds).map(([k,name])=>'<button data-a="r-filter" data-v="'+k+'" aria-pressed="'+(filter===k)+'"><span>'+name+'</span><b>'+counts[k]+'</b></button>').join('');
  const changed=r.checks.filter(x=>x.changed);
  const attention=counts.lack+counts.test+counts.fail;
  const hero='<section class="r-summary"><div class="r-route"><div>'+chip(s)+'</div><span>→</span><div>'+chip(t)+'</div></div>'+
   '<div class="r-counters">'+cards+'</div><div class="r-advice"><strong>'+attention+' 项需补测、查证或处理超限</strong>　'+esc(t.owner)+' 负责目标模块。'+
   '点击数字筛选，复用建议不计入交付通过数。'+r.warnings.map(w=>'<div class="r-alert">'+esc(w)+'</div>').join('')+'</div></section>';
  const compact=(x)=>x.value==null?'—':short(x.value)+' '+(x.previous?.unit||'');
  const human=x=>tag(R.kinds[x.kind],x.kind==='cite'?'ok':x.kind==='recalc'?'blue':'warn');
  const rows=list.slice(page*40,page*40+40);
  const listBar=(filter?button('r-filter','显示全部'):'')+(page?button('r-page','上一页',page-1):'')+((page+1)*40<list.length?button('r-page','下一页',page+1):'');
  const tableHtml=rows.length?table(['工况 / 指标','原始读数 / 原限值','目标限值 / 裕量','建议','理由与来源'],rows.map(x=>[
   '<b>'+esc(x.case)+'</b>'+small(x.key),esc(compact(x))+small(limit(x.previous)),esc(limit(x))+small(x.margin===null?'未比较':'裕量 '+short(x.margin)+' '+x.unit),
   human(x),esc(x.reason)+small([x.evidence,x.source].filter(Boolean).join(' / '))])):blank('这一类没有检查项');
  const summary='逐项核对 · '+(R.kinds[filter]||'全部')+' '+list.length+' 项'+(list.length>40?' / 第 '+(page+1)+' 页':'');
  const evidence=card('两份计划的差异 · '+changed.length+' 项',button('r-trace','追踪目标电路',t.mid),
   '<details><summary>展开验收条件、工程版本与证据来源</summary>'+table(['检查内容','历史项目','目标项目'],[
    ...r.checks.map(c=>[esc(c.label)+(c.changed?' '+tag('不同','warn'):''),esc(c.from||'未登记'),esc(c.to||'未登记')]),
    ...[['binding','工程绑定'],['revision','测量版本'],['runHash','结果文件摘要'],['source','原始来源'],['reviewBy','工程复核人']].map(([id,label])=>[label,esc(s[id]||'—'),esc(t[id]||'—')])
   ])+'</details>');
  const decisions=card('复用意见与独立复核',reviewBtn,'<div class="pad">'+small(r.note)+records.map(x=>row(
    '<b>'+esc(x.author)+'</b>　'+esc(x.note)+small(new Date(x.at).toLocaleString('zh-CN')+' / 来源 V'+x.stamps[0][1]+' → 目标 V'+x.stamps[1][1])+
    (x.reviewer?small(x.reviewer+' · '+(x.approved?'认同建议':'退回')+' · '+x.reason):''),
    tag(!R.current(r,x)?'旧版已失效':!x.reviewer?'待复核':x.approved?'建议已确认':'已退回',R.current(r,x)&&x.approved?'ok':'warn'))).join('')+'</div>');
  document.querySelector('#r-result').innerHTML=hero+card(summary,actions(),'<div class="r-table">'+tableHtml+'</div>'+(listBar?'<div class="r-pages">'+listBar+'</div>':''))+evidence+decisions
 }
 async function commit(v,action,extra){
  if(view!==v)throw Error('页面数据已变化，请刷新');
  if(offline){
   const q=cur(),r=v.report,now=new Date().toISOString();
   const next=structuredClone(q);next.reuse??=[];
   if(action==='submit'){
    if(!P.editable(q.role)||v.records.some(x=>!x.reviewer&&R.current(r,x)))throw Error('已提交或无权限');
    next.reuse.unshift(R.request(r,actor(),extra.reason,crypto.randomUUID(),now))
   }else{
    const i=next.reuse.findIndex(x=>x.id===extra.id);
    if(!P.reviewable(q.role)||i<0)throw Error('无待复核记录或无权限');
    next.reuse[i]=R.decide(r,next.reuse[i],actor(),extra.approve,extra.reason,now)
   }
   persist(projects().map(p=>p===q?next:p))
  }else await api('reuse',{pair:v.pair,stamps:v.stamps,action,...extra});
  document.querySelector('#box').close();await refresh();toast('已记录意见，工程验收状态保持不变')
 }
 function download(name,content,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
 }
 function change(id,val){
  if(id==='r-source'){source=val;sm=''}else if(id==='r-sm')sm=val;else if(id==='r-dm'){dm=val;sm=''}
  filter='';page=0;render()
 }
 async function action(a,v){
  if(a==='r-inbox'){
   const ticket=serial,ps=projects(),find=id=>ps.find(p=>p.pid===id);
   const items=offline?ps.flatMap(p=>p.reuse||[]).filter(x=>!x.reviewer&&R.same(x.stamps,[R.stamp(find(x.pair[0])),R.stamp(find(x.pair[2]))])):(await api('reuse',{action:'inbox'})).items;
   if(ticket!==serial)return;
   inbox=items.filter(x=>find(x.pair[0])&&find(x.pair[2]));
   const label=(pid,id)=>find(pid).name+' / '+(find(pid).mods.find(m=>m.id===id)?.name||id);
   return modal('待复核的评估 · '+inbox.length,small('仅列出仍有双方访问权限、版本未变的记录。打开后核对来源和目标，再由独立成员复核。')+
    (inbox.map(({pair:[a,b,c,d],author,at},i)=>row(esc(label(a,b))+' → '+esc(label(c,d))+small(author+' · '+new Date(at).toLocaleString('zh-CN')),button('r-open','查看评估',i))).join('')||blank('暂无待复核的评估')))
  }
  if(a==='r-open'){
   const data=inbox[Number(v)];if(!data)return;
   [source,sm,scope,dm]=data.pair;page=0;filter='';document.querySelector('#box').close();chooseProject(scope);render();window.scrollTo(0,0);return
  }
  if(a==='r-trace')return go(v);
  if(!view)return;
  const state=view,r=state.report;
  if(a==='r-filter'){filter=filter===v?'':v;page=0;return draw()}
  if(a==='r-page'){page=Number(v);return draw()}
  if(a==='r-submit'||a==='r-review'){
   const review=a==='r-review';
   const current=state.records.find(x=>x.id===v);
   return modal(review?'独立复核建议':'提交复用评估',small(r.note)+row(esc(r.source.module)+' → '+esc(r.target.module),esc(r.target.owner))+
    (review?row(esc(current.author),esc(current.note))+select('复核决定','decision',[['reject','退回补充'],['yes','确认建议，不批准交付']]):'')+
    area('适用边界、补测范围和处理依据','reason'),'记录意见',d=>commit(state,review?'review':'submit',{id:v,approve:d.decision==='yes',reason:d.reason}))
  }
  if(!offline){
   const latest=await api('reuse',{action:'compare',pair:state.pair,stamps:state.stamps});
   if(state!==view||!R.same(latest.records,state.records))throw Error('评估记录已变化，请刷新')
  }
  const prefix='ChipRelay-'+(offline?'演练-':'')+r.target.pid+'-'+r.target.mid;
  if(a==='r-json')return download(prefix+'-复用评估.json',JSON.stringify({exportedAt:new Date().toISOString(),mode:offline?'虚构演练':'工程评估',...r,records:state.records.map(x=>({...x,current:R.current(r,x)}))},null,2),'application/json');
  if(a==='r-csv'){
   const list=r.rows.filter(x=>x.kind!=='cite');
   if(!list.length)return toast('没有补测、复算或查证事项，请核对候选原件');
   const csv=[['来源项目','来源模块','来源绑定','目标项目','目标模块','目标基线','负责人','工况','指标','目标判据','处理建议','原因','历史证据','状态提示'],...list.map(x=>[r.source.project,r.source.module,r.source.binding,r.target.project,r.target.module,'R'+r.target.baseline,r.target.owner,x.case,x.key,limit(x),R.kinds[x.kind],x.reason,x.source,r.warnings.join('，')])];
   const quote=x=>'"'+String(x??'').replace(/^(\s*[=+@-])/,"'$1").replaceAll('"','""')+'"';
   return download(prefix+'-复用待办.csv','\ufeff'+csv.map(line=>line.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8')
  }
 }
 return {clear,pane,action,change}
};
