(function(){
'use strict';
const P=Portfolio,offline=location.protocol==='file:',root=document.querySelector('#root'),box=document.querySelector('#box'),key='chiprelay.portfolio.product.1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let ps=[],selected='',tab='我的工作台',actor='',model='',admin=false,adminSSO=false,formAction,stamp='',locked=false,timeout,search='',line='',serial=0;
const roleNames={owner:'负责人',editor:'设计成员',reviewer:'独立复核',viewer:'只读',legacy:'协作成员'};
const roles=[{name:'周宁',role:'owner'},{name:'林清',role:'editor'},{name:'唐言',role:'reviewer'},{name:'徐晴',role:'viewer'}];
const nav=['电路验收','首页','项目计划','设计架构','IP 资产','变更评审','资源排期','阶段质量','管理助手','决策记录','复用评估',...(offline?['历史仿真']:[])];
const codes=['M2 12h5l3-9 4 18 3-9h5','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z','M3 6h18v15H3z M3 11h18M8 3v6M16 3v6','M9 2h6v6H9zM3 16h6v6H3zM15 16h6v6h-6zM12 8v4M6 16v-4h12v4','M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3','M5 5v8q0 4 5 4h8M15 13l4 4-4 4M19 9H8m4-4L8 9l4 4','M3 21v-8h4v8H3zm7 0V4h4v17h-4zm7 0V9h4v12h-4z','M12 2l8 4v7q-1 5-8 9-7-4-8-9V6z M8 12l3 3 5-6','M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2ZM3 2v5M.5 4.5h5','M4 5h16v16H4zM8 10h8m-8 5h6'];
codes.push('M4 3h10v12H4z M10 19v2h10V9h-2 M7 7h4M7 10h4','M3 12a9 9 0 1 0 3-6M3 3v6h6M12 7v5l3 2');
nav.unshift(nav.splice(10,1)[0]);codes.unshift(codes.splice(10,1)[0]);
let lens=0,metric=0;
if(!offline){nav.unshift('AI 设计驾驶舱');codes.unshift('M3 3h8v8H3z M14 3h7v5h-7z M3 14h8v7H3z M14 11h7v10h-7z')}
nav.splice(offline?2:3,0,'SOS 版本库');codes.splice(offline?2:3,0,'M6 3v12m12-6v1a6 6 0 0 1-6 6H9M3 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0');
const budgetPos=nav.indexOf('设计架构')+1;
nav.splice(budgetPos,0,'芯片预算');codes.splice(budgetPos,0,'M3 21h18M5 17v-5h3v5zM11 17V4h3v13zM17 17V8h3v9zM3 2h18');
nav.splice(budgetPos+1,0,'接口协同');codes.splice(budgetPos+1,0,'M2 6h6v12H2z M16 6h6v12h-6z M8 9h8m-8 6h8M13 6l3 3-3 3M11 12l-3 3 3 3');
nav.splice(offline?0:1,0,'AI 技术评审');codes.splice(offline?0:1,0,'M4 3h13v6M4 3v18h8M7 7h7M7 11h4M7 15h2 M19 15a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M18 18l4 4');
nav.splice(offline?1:2,0,'工程证据');codes.splice(offline?1:2,0,'M4 3h16v18H4z M8 7h8M8 11h8M8 15l2 2 5-4');
nav.splice(offline?2:3,0,'设计知识库');codes.splice(offline?2:3,0,'M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3z M12 6v15 M6 9h3 M15 9h3 M6 13h3 M15 13h3');
nav.splice(offline?2:3,0,'硅后验证');codes.splice(offline?2:3,0,'M4 4h16v16H4z M8 1v3m8-3v3M8 20v3m8-3v3M1 8h3m-3 8h3M20 8h3m-3 8h3M6 13h3l2-5 3 8 2-4h2');
nav.push('产品规格');codes.push('M4 4h16v16H4z M7 12l3 3 7-7');
const multi='跨项目调度';
nav.splice(offline?0:1,0,multi);codes.splice(offline?0:1,0,'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 17h7 M17 14v7');
let fromOverview=false;
const initial=decodeURIComponent(location.hash.slice(1));if(offline&&nav.includes(initial))tab=initial;
if(!offline&&/^sos-[\w-]{1,48}$/.test(initial)){selected=initial.slice(4);tab='SOS 版本库'}
if(initial==='oversight')tab=multi;
const adcTitle='两代采集芯片演练';
let inCase=offline&&initial==='adc';
if(inCase)tab=adcTitle;
if(initial==='projects')tab='设计项目';
if(initial==='assistant')tab='AI 设计助手';
if(initial==='skills'||initial==='knowledge')tab='设计知识库';
if(initial==='budget-demo'&&offline)tab='芯片预算';
if(!offline&&/^budget-[\w-]{1,48}$/.test(initial)){selected=initial.slice(7);tab='芯片预算'}
if(offline&&initial==='interface-demo')tab='接口协同';
if(!offline&&/^interface-[\w-]{1,48}$/.test(initial)){selected=initial.slice(10);tab='接口协同'}
if(offline&&initial==='review-demo')tab='AI 技术评审';
if(!offline&&/^review-[\w-]{1,48}$/.test(initial)){selected=initial.slice(7);tab='AI 技术评审'}
if(offline&&initial==='capture-demo')tab='工程证据';
if(!offline&&/^capture-[\w-]{1,48}$/.test(initial)){selected=initial.slice(8);tab='工程证据'}
if(offline&&initial==='knowledge-demo')tab='设计知识库';
if(!offline&&/^knowledge-[\w-]{1,48}$/.test(initial)){selected=initial.slice(10);tab='设计知识库'}
if(offline&&initial==='silicon-demo')tab='硅后验证';
if(!offline&&/^silicon-[\w-]{1,48}$/.test(initial)){selected=initial.slice(8);tab='硅后验证'}
const icon=i=>`<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${codes[i]}"/></svg>`;
const button=(action,title,v='',cls='')=>`<button class="${cls}" data-a="${action}" data-v="${esc(v)}">${esc(title)}</button>`;
const tag=(t,kind='')=>`<span class="tag ${kind}">${esc(t)}</span>`,small=t=>`<small>${esc(t)}</small>`,blank=t=>`<p class="blank">${esc(t)}</p>`;
const row=(a,b)=>`<div class="row"><div>${a}</div><div>${b}</div></div>`;
const card=(t,action,html)=>`<section><div class="cap"><h2>${esc(t)}</h2><div>${action}</div></div>${html}</section>`;
const table=(head,rows)=>rows.length?`<div class="scroll"><table><thead><tr>${head.map(t=>'<th>'+esc(t)+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:blank('暂无记录');
const date=P.today,plus=n=>P.add(date(),n),cur=()=>ps.find(p=>p.pid===selected),token=p=>[p.pid,p.version,p.revision,p.state.rev],edit=p=>P.editable(p.role),own=p=>p.role==='owner',review=p=>P.reviewable(p.role);
const teamUsers=p=>p.members.filter(m=>P.editable(m.role)).map(m=>m.name);
function toast(msg){const n=document.querySelector('#toast');n.textContent=msg;n.hidden=false;clearTimeout(timeout);timeout=setTimeout(()=>n.hidden=true,4100)}
function fail(e){if(box.open)box.querySelector('[role=alert]').textContent=e.message;else toast(e.message)}
const local=(name,pid)=>({name,pid,role:'owner',members:roles,mods:[],version:1,revision:1,goal:'芯片研发计划',state:P.blank()});
function demo(){
 const data=ADCExercise.products;
 return data.map(([name,line,team,stage,d,path,scope],i)=>{
  const p=local(name,'DEMO'+i),put=a=>p.state=P.apply(p.state,a,{...p,actor:'周宁',time:new Date().toISOString()});
  p.goal=scope;
  p.mods=[{id:'M1',name:path,owner:'林清',v:1,code:'done',label:'已复核',deps:[],basis:'示例接口约束',metrics:['锁定周期 ≤ 32']},{id:'M2',name:'芯片顶层',owner:'周宁',v:1,code:i===0?'pending':'done',label:i===0?'待复核':'已复核',deps:['M1'],basis:'唤醒顺序和状态采样',metrics:['系统唤醒 ≤ 120 μs']}];
  put({kind:'profile',line,team,lead:'周宁',stage,due:plus(d),scope});
  put({kind:'ip',mid:'M1',name:'CLKGEN',process:'40 nm LP',version:i>=3?'2.2':'2.3',source:'企业公共 IP 库 / 时钟组 / 交付清单',path:'TOP / '+path+' / U_CLK',maturity:'硅验证'});
  if(i<3)put({kind:'issue',id:'ECO-024',name:'CLKGEN',process:'40 nm LP',from:'2.3',to:'2.4',reason:'修复深睡唤醒时锁定标志提前有效的问题，需核对上下游采样时序。',tests:'唤醒时序回归\n顶层时序复核',allowHold:true,due:plus(3)});
  if(i===0||i===2)put({kind:'task',name:i?'传感器低功耗唤醒回归':'二代采集时钟复验',owner:'林清',resource:'无',percent:i?60:80,start:plus(1),end:plus(i?6:3),deliverable:'回归报告与缺陷清单'});
  RelayDrill.seed(p,i);return i===0?ProductUI.seed(p,plus(d),local):p
 })
}
function persist(next){
 const old=localStorage.getItem(key);
 if((old?JSON.parse(old).stamp:'')!==stamp)throw Error('另一页已修改，请先刷新');
 const k=crypto.randomUUID();localStorage.setItem(key,JSON.stringify({stamp:k,ps:next}));stamp=k;ps=next;
}
async function api(op,data={}){
 const managed=op==='manage',readOnly=['oversight','oversightHistory','permissions','portfolio','access','read','list','circuitDetail','runList','memory'].includes(op);
 const body=JSON.stringify({op,...data,...(managed?{request:crypto.randomUUID(),requester:actor}:{})});
 const sid=sessionStorage.getItem('relay')||'';
 for(let attempt=0;;attempt++){
  let r,obj;
  try{
   r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body});
   obj=await r.json()
  }catch(err){
   if((!managed&&!readOnly)||attempt||sid!==(sessionStorage.getItem('relay')||'')||r&&!r.ok)throw Error(managed?'未能确认写入结果，请刷新后核对管理记录。':'无法连接服务，请刷新重试');
   continue
  }
  if(!r.ok){if(r.status===401){sessionStorage.removeItem('relay');location.replace('/design#login')}throw Error(obj.error)}
  return obj
 }
}
async function refresh(){
 sos.reset();const id=++serial;
 oversight.clear();
 if(!offline&&tab===multi){
  ps=[];root.textContent='正在核对跨项目权限…';
  const d=await api('oversight');if(id!==serial)return;
  actor=d.actor;admin=d.admin;oversight.set(d);render();return
 }
 if(offline){
  actor=actor||'周宁';const stored=JSON.parse(localStorage.getItem(key)||'null');
  if(!stored)persist(demo());else{ps=stored.ps;stamp=stored.stamp}
  ps.forEach(p=>p.role=roles.find(r=>r.name===actor).role)
  if(tab===multi)oversight.set(RelayOversight.build(ps,actor))
 }else{
  const v=await api('portfolio');if(id!==serial)return;ps=v.projects;actor=v.actor;admin=v.admin;model=v.model;
 }
 if(!cur())selected=ps[0]?.pid||'';
 if(line&&!ps.some(x=>x.state.profile?.line===line))line='';
 render()
}
async function save(a,p=cur()){
 if(a.kind==='ip'&&a.mid==='ALL')delete a.mid;
 const targets=a.kind==='issue'?ps.filter(x=>edit(x)&&x.state.ips.some(i=>P.match(i,a))):[p];
 if(!targets.length)throw Error('没有可写的匹配项目');
 if(offline){
  if(a.kind==='issue')a.id='ECO-'+crypto.randomUUID().slice(0,8).toUpperCase();
  const next=ps.map(x=>targets.includes(x)?{...x,state:P.apply(x.state,a,{...x,actor,time:new Date().toISOString()})}:x);next.filter(x=>targets.some(t=>x.pid===t.pid)).forEach(RelayDrill.sync);persist(next);
 }else await api('manage',{pid:p.pid,stamps:targets.map(token),action:a});
 box.close();box.replaceChildren();formAction=null;
 if(!offline)root.innerHTML='<p role="status">变更已保存，正在刷新项目…</p>';
 try{await refresh()}
 catch(err){
  if(offline)throw err;
  ps=[];silicon.clear();knowledge.clear();
  root.innerHTML='<p role="alert">变更已保存，未能刷新项目。请重新加载核对结果，无需重复提交。</p><button type="button" class="prime">重新加载</button>';
  root.querySelector('button').onclick=()=>location.reload();
  return
 }
 toast('已保存 · '+targets.length+' 个项目')
}
const options=(list,v)=>list.map(o=>{const [k,t]=Array.isArray(o)?o:[o,o];return `<option value="${esc(k)}" ${String(v)===String(k)?'selected':''}>${esc(t)}</option>`}).join('');
const field=(label,k,v='',type='text',extra='')=>`<label>${esc(label)}<input name="${k}" required type="${type}" value="${esc(v)}" ${extra}></label>`;
const area=(label,k,v='')=>`<label>${esc(label)}<textarea name="${k}" required rows="3">${esc(v)}</textarea></label>`;
const select=(label,k,items,v)=>`<label>${esc(label)}<select name="${k}" required>${options(items,v)}</select></label>`;
function modal(title,html,go,fn){
 formAction=fn;box.innerHTML=`<form><div class="cap"><h2>${esc(title)}</h2><button type="button" data-a="close" aria-label="关闭">×</button></div><div class="form">${html}<div role="alert"></div></div><footer><button type="button" data-a="close">${go?'取消':'关闭'}</button>${go?`<button class="prime">${esc(go)}</button>`:''}</footer></form>`;
 if(!box.open)box.showModal();box.querySelector('.form').scrollTop=0
}
function stage(p){const s=p.state,l=P.stageLabel(s,p);return tag(l,l==='阶段通过'?'ok':l==='待处理'||l==='需重审'?'warn':'blue')}
function projects(list){
 return table(['芯片项目 / 产品线','里程碑','计划日期','未结变更','阶段状态'],list.map(p=>{const s=p.state,m=s.profile;return [button('pick',p.name,p.pid,'link')+small(m?.line||'未登记'),esc(P.stages[m?.stage]||'—')+small(m?.lead||''),esc(m?.due||'—'),String(P.pending(s).length),stage(p)]}))
}
const goto=(label,t)=>button('nav',label,t,'link');
function statistics(){
 const x=P.insights(ps.filter(p=>(!line||p.state.profile?.line===line)&&[p.name,p.state.profile?.lead,p.state.profile?.team].join(' ').toLowerCase().includes(search.toLowerCase()))),a=x.ai;
 const findings=x.repeated.map(i=>[esc(i.label),String(i.projects.length),String(i.failures),esc(i.projects.join('、'))]);
 const lab=card('AI 选点与实测结果',tag('已归档通用实验','blue'),a.rounds?
  table(['选点方式','已完成轮次','执行工况数','满足门限及目标的轮次','达标且获推荐'],Object.entries(x.via).map(([via,k])=>[
    ({baseline:'初始方案',rules:'规则选点',model:'已核验模型选点',unverified:'模型来源待核验'})[via],k.rounds,k.samples,k.ok,k.chosen]))+
   '<div class="pad">'+small('按归档记录统计，模型来源由本服务选点回执核对。推荐不等于工程采纳。任务、难度和预算可能不同，不能据此推断效率提升。')+'</div>':
   blank('暂无归档通用实验。'+(offline?'离线演练不生成 AI 成绩。':'在工程工作区归档通用实验后查看。')));
 return lab+card('跨项目重复超限',tag('按同一指标、单位及限值归类'),findings.length?table(['验收项','涉及项目','超限读数','涉及项目名称'],findings)+small('仅供排查，工况可能不同，不能据此推断共同根因。'):blank('当前筛选范围内，未发现两个项目同时超限的相同判据。'))
}
function dashboard(){
 const filtered=ps.filter(p=>(!line||p.state.profile?.line===line)&&[p.name,p.state.profile?.lead,p.state.profile?.team].join(' ').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>(a.state.profile?.due||'9999').localeCompare(b.state.profile?.due||'9999'));
 const scoped=filtered.slice().sort((a,b)=>Number(b.pid===selected)-Number(a.pid===selected));
 const changes=filtered.flatMap(p=>P.pending(p.state)),conf=P.conflicts(filtered),soon=filtered.filter(p=>p.state.profile?.due<=plus(7)&&P.stageLabel(p.state,p)!=='阶段通过');
 const metrics=[['在管项目',filtered.length,'项目计划'],['7 天内到期或超期',soon.length,'阶段质量'],['未关闭的变更项',changes.length,'变更评审'],['资源冲突时段',conf.length,'资源排期']];
 const focus=filtered.flatMap(p=>P.pending(p.state).map(c=>({p,c}))).sort((a,b)=>a.c.due.localeCompare(b.c.due));
 const lines=[...new Set(ps.map(p=>p.state.profile?.line).filter(Boolean))];
 return `<div class="filters"><select aria-label="产品线" id="line">${options([['','全部产品线'],...lines],line)}</select><input aria-label="检索项目" id="query" placeholder="项目、团队或负责人" value="${esc(search)}">${button('search','查找')}${line||search?button('clear','清除'):''}</div>
 <div class="metrics">${metrics.map(([t,n,v],i)=>`<button data-a="nav" data-v="${v}">${esc(t)}<b class="${i&&n?'yellow':''}">${n}</b><span>↗</span></button>`).join('')}</div>
 ${tech.overview(scoped)}${links.overview(scoped)}${budget.overview(scoped)}<div class="grid"><div>${card('项目交付计划',goto('查看全部','项目计划'),projects(filtered))}
 ${card('共用资源',goto('协调排期','资源排期'),conf.length?conf.map(c=>row('<b>'+esc(c.key)+'</b>'+small(c.date+' 至 '+c.end+' · '+c.list.map(w=>w.project).join('、')),tag(c.sum+'%','warn'))).join(''):blank('当前筛选范围内没有超配'))}</div>
 <div>${card('变更处置',goto('进入评审','变更评审'),focus.length?focus.slice(0,6).map(({p,c})=>row(button('eco',c.id+' · '+p.name,p.pid,'link')+small(c.name+' '+c.from+' → '+c.to+' · '+c.owner+' / '+c.due),tag(P.status(c),'warn'))).join(''):blank('暂无待处理变更'))}
 ${card('本周需要关注',goto('周会清单','管理助手'),soon.map(p=>row(button('quality',p.name,p.pid,'link')+small(P.stages[p.state.profile.stage]+' · '+p.state.profile.due),stage(p))).join('')||blank('未来七天没有待审里程碑'))}</div></div>`
}
function trace(mid,key,point){tab='电路验收';circuit.focus(mid,key,point);render();window.scrollTo(0,0)}
const reuse=window.reusePane({projects:()=>ps,cur,offline,actor:()=>actor,esc,tag,small,card,table,row,button,blank,options,modal,select,area,api,persist,refresh,render,toast,go:trace,chooseProject:id=>{selected=id}});
async function drillRun(id,kind,reason){
 const p=cur(),next=RelayDrill.run(p,id,kind,actor,reason);
 persist(ps.map(x=>x===p?next:x));box.close();await refresh();toast('演练已保存 · '+next.mods.find(m=>m.id===id).label)
}
const circuit=window.circuitPane({drillRun,history:()=>tab==='历史仿真',esc,tag,small,button,card,row,table,blank,api,modal,field,area,select,options,save,offline,cur,render,actor:()=>actor,edit,review,notify:fail});
function budgetDemo(){
 let sample=ps.find(p=>p.pid==='BUDGET_RC');
 if(!sample){sample=ChipBudgetView.demo(local('独立训练 · 功耗与噪声','BUDGET_RC'),plus(21));persist([...ps,sample])}
 selected=sample.pid;tab='芯片预算';return refresh()
}
function loadLinkDemo(){
 let sample=ps.find(p=>p.pid==='LINK_RC');
 if(!sample){sample=RelayInterfaceView.demo(local('独立训练 · 采样接口','LINK_RC'),plus(14));persist([...ps,sample])}
 selected=sample.pid;tab='接口协同';return refresh()
}
const links=RelayInterfaceView.create({cur,actor:()=>actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,save,render,trace,loadLinkDemo,open:pid=>{if(pid&&ps.some(p=>p.pid===pid))selected=pid;tab='接口协同';render();window.scrollTo(0,0)}});
const budget=ChipBudgetView.create({cur,actor:()=>actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,save,render,trace,budgetDemo,open:pid=>{if(pid&&ps.some(p=>p.pid===pid))selected=pid;tab='芯片预算';render();window.scrollTo(0,0)}});
function loadReviewDemo(){
 let sample=ps.find(p=>p.pid==='REVIEW_RC');
 if(!sample){sample=TechReviewView.demo(local('独立训练 · 技术评审（1 MS/s）','REVIEW_RC'),plus(10));persist([...ps,sample])}
 selected=sample.pid;tab='AI 技术评审';return refresh()
}
const tech=TechReviewView.create({cur,actor:()=>actor,model:()=>model,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,save,render,trace,loadReviewDemo,api,token,plus,toast,
 jump:(dest,id)=>{if(dest==='budget')return budget.action('budget-select',id);if(dest==='link')return links.action('if-pick',id);
 if(dest==='review'&&ps.some(p=>p.pid===id))selected=id;
 tab=({product:'产品规格',review:'AI 技术评审',change:'变更评审',report:'阶段质量',module:'设计架构',budgetPage:'芯片预算',interfacePage:'接口协同'})[dest];render();window.scrollTo(0,0)}});
const intake=EvidenceView.create({cur,actor:()=>actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,save,render,trace,api,token,toast,refresh,open:()=>{if(box.open)box.close();tab='工程证据';render();window.scrollTo(0,0)}});
const silicon=SiliconView.create({cur,actor:()=>actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,api,token,toast,refresh});
const knowledge=KnowledgeView.create({cur,projects:()=>ps,actor:()=>actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,api,token,toast,refresh});
const sos=window.sosPane({cur,api,esc,tag,row,small,table,card,button,modal,area,box,edit,offline,render,refresh,toast,P});
const oversight=OversightView.create({esc,small,blank,tag,button,card,modal,api,offline,projects:()=>ps,roles:roleNames,actor:()=>actor,render,box,refresh,
 async open(row,next,action,id){
  const user=actor;selected=row.pid;tab=next;fromOverview=true;
  if(next==='电路验收')circuit.focus('');
  const request=serial+1;
  await refresh();if(serial!==request)return;
  window.scrollTo(0,0);
  const p=cur();
  if(user!==actor||!p||p.pid!==row.pid||p.revision!==row.revision||p.role!==row.role){
   tab=multi;fromOverview=false;await refresh();throw Error('权限已变化，已更新可见项目')
  }
  if(action==='batch'){
   if(p.version!==row.version||p.state.rev!==row.seq||!ProductReview.backlog(p.state,p).some(t=>t.id===id&&!t.job))throw Error('补测要求或排期已更新，请核对当前清单');
   return product.action('pr-plan',id)
  }
  if(action){
   if(p.version!==row.version||p.state.rev!==row.seq||!p.state.work.some(w=>w.id===id&&!w.closed)){
    tab=multi;fromOverview=false;await refresh();throw Error('交付或版本已变化，请核对最新排期')
   }
   return runAction(action,id)
  }
 }
});
const skills=SkillView.create({initial,esc,button,modal,area,field,select,options,box,small,tag,offline,actor:()=>actor,projects:()=>ps,api,toast,refresh,render,model:()=>model,navigate:t=>runAction('nav',t)});
const product=ProductUI.create({esc,button,small,tag,card,table,modal,select,field,area,box,save,projects:()=>ps,actor:()=>actor,cur,run:runAction,trace,plus,offline});
const desk=RelayDesk.create({product,skills,esc,button,options,actor:()=>actor,admin:()=>admin,model:()=>model,offline,projects:()=>ps,current:cur,roles,nav,icon:n=>icon(nav.indexOf(n)),api,render,run:runAction,
 previewable:p=>tech.canPreview(p),
 preview(){
  if(!cur()||!tech.canPreview(cur()))throw Error('请先核对项目权限与评审状态');
  tab='AI 技术评审';fromOverview=false;render();window.scrollTo(0,0);
  return tech.action('tr-preview','')
 },
 async work(pid,id,asReviewer){
  const previous=ps.find(q=>q.pid===pid),identity=actor,request=serial+1;
  if(!previous)return refresh();
  await refresh();
  if(request!==serial||actor!==identity)return;
  const p=ps.find(q=>q.pid===pid),w=p?.state.work.find(t=>t.id===id&&!t.closed);
  if(!w||p.role!==previous.role||JSON.stringify(token(p))!==JSON.stringify(token(previous)))throw Error('项目权限、交付或版本已变化，已刷新工作台');
  if(asReviewer?(!w.ready||!review(p)||[w.owner,w.submitter].includes(actor)):(w.ready||!edit(p)||w.owner!==actor))throw Error('这项交付当前不能由你处理');
  selected=pid;
  if(asReviewer)return runAction('accept',id);
  return modal('我的交付 · '+w.name,row(esc(p.name),esc(w.end+' 到期'))+'<p>'+esc(w.deliverable)+'</p>'+area('交付物版本、证据来源与说明','reason'),'提交独立复核',d=>save({...d,kind:'deliver',id},p))
 },
 go(t,pid,mid,key,point){
  fromOverview=false;sos.reset();selected=pid;tab=t;
  if(t==='电路验收')circuit.focus(mid,key,point);
  render();window.scrollTo(0,0)
 }
});
function content(p){
 if(tab==='产品规格')return product.pane(p);
 if(offline&&tab===adcTitle)return ADCExercise.render(ps,esc,button);
 const brief=desk.content(tab,p);if(brief!==undefined)return brief;
 if(tab===multi)return oversight.pane();
 if(tab==='硅后验证')return silicon.pane(p);
 if(tab==='设计知识库')return skills.pane(p,()=>knowledge.pane(p));
 if(tab==='工程证据')return intake.pane(p);
 if(p&&tab==='AI 技术评审')return tech.pane(p);
 if(p&&tab==='接口协同')return links.pane(p);
 if(p&&tab==='芯片预算')return budget.pane(p);
 if(p&&tab==='SOS 版本库')return sos.pane();
 if(tab==='AI 设计驾驶舱')return RelayHub.view(ps.map(x=>x.hub),true,lens,metric);
 if(tab==='复用评估')return reuse.pane();
 if(tab==='电路验收'||tab==='历史仿真')return circuit.pane();
 if(tab==='首页')return dashboard()+statistics();
 if(tab==='管理助手'){
  const risks=P.brief(ps);
  return card('周会风险清单',button('export','导出纪要')+(model?button('advice','预览本机 AI 请求','','prime'):''),'<div class="pad">'+small('按可见项目的计划、变更和资源占用计算。'+(model?'本机模型 '+model:'当前使用规则汇总。'))+risks.map((t,i)=>row(esc(t),tag(String(i+1)))).join('')+(risks.length?'':blank('暂无风险提示'))+'</div>')
 }
 if(!p)return card('创建首个芯片项目',button('create','新建项目','','prime'),blank('先创建项目，再登记里程碑、IP 和交付件。'));
 const s=p.state,m=s.profile,can=own(p),open=P.pending(s);
 const projectCard=card(p.name,can?button('profile',m?'调整计划':'登记计划','','prime'):'',`<div class="pad">${esc(p.goal)}${m?row('<b>'+esc(m.team+' / '+m.lead)+'</b>'+small(m.scope),stage(p))+`<div class="track">${P.stages.map((t,i)=>`<span class="${i===m.stage?'now':''}">${t}</span>`).join('')}</div>${small('当前里程碑计划完成日 '+m.due+'　·　工程 V'+p.version+'　·　IP 基线 R'+s.baseline)}`:blank('请由负责人登记研发计划。')}</div>`);
 if(tab==='项目计划')return projectCard+card('产品与项目',button('create','新建项目'),projects(ps));
 if(tab==='设计架构')return projectCard+links.summary(p)+budget.summary(p)+card('设计模块与接口',offline?'':button('design','打开工程工作区'),table(['模块','责任人','直接上游','指标与依据','进度'],p.mods.map(a=>[esc(a.name)+small('V'+a.v),esc(a.owner),esc(a.deps.map(id=>p.mods.find(x=>x.id===id)?.name||id).join('、')||'—'),esc(a.metrics.join(' · '))+small(a.basis),tag(a.label,a.code==='done'?'ok':'warn')])) )+card('IP 层次引用','',s.ips.map(i=>row(esc(i.path),esc(i.name+' '+i.version))).join('')||blank('尚未登记层次引用'));
 if(tab==='IP 资产'){
  const all=ps.flatMap(x=>x.state.ips.map((i,k)=>[x,i,k]));
  return card('IP 引用清单',can&&m?button('ip','登记引用至 '+p.name,'','prime'):'',table(['IP / 工艺','版本','项目 / 层次','成熟度 / 交付来源','引用项目数',''],all.map(([x,i,k])=>[esc(i.name)+small(i.process),esc(i.version),button('pick',x.name,x.pid,'link')+small(i.path),esc(i.maturity)+small(i.source),String(ps.filter(y=>y.state.ips.some(z=>P.match(z,{...i,from:i.version}))).length),edit(x)?button('issue','发起变更',x.pid+':'+k):'只读'])))+card(p.name+' · 基线历史','',s.history.slice().reverse().map(h=>`<details><summary>R${h.baseline}　${esc(h.message)}　${esc(h.actor)}</summary>${h.ips.map(i=>row(esc(i.path),esc(i.name+' '+i.version))).join('')}</details>`).join('')||blank('暂无基线'))
 }
 if(tab==='变更评审'){
  const all=ps.flatMap(x=>x.state.changes.map(c=>[x,c]));
  return card('跨项目变更',goto('从 IP 资产发起','IP 资产'),table(['变更编号','项目','IP 版本','处置人','截止日','状态'],all.map(([x,c])=>[esc(c.id),button('eco',x.name,x.pid,'link'),esc(c.name+' '+c.from+' → '+c.to),esc(c.owner),esc(c.due),tag(P.status(c),c.closed?'ok':'warn')])))+
  (s.changes.slice().reverse().map(c=>{
   const independent=review(p)&&![c.owner,c.by,c.creator,c.submitter].includes(actor);
   const acts=c.closed?'':c.ready?independent?button('review','复核变更',c.id,'prime'):tag('等待独立复核','blue'):(can?button('decide',c.plan?'修改方案':'选择方案',c.id):'')+(c.plan&&edit(p)&&(actor===c.owner||can)?button('proof','提交证据',c.id,'prime'):'');
   return card(c.id+' · '+p.name,acts+(c.affected?.length?button('r-trace','查看复验范围',c.affected[0]):''),`<div class="pad"><b>${esc(c.name+' '+c.from+' → '+c.to+' / '+c.process)}</b>${small(c.paths.join('、'))}${small(c.affected?'需复验模块 '+c.affected.map(id=>p.mods.find(m=>m.id===id)?.name||id).join('、'):'')}<p>${esc(c.reason)}</p>${tag(P.status(c),c.closed?'ok':'warn')} ${esc(c.basis||'')} ${small(c.returned||c.decision||'')}${c.ready&&(p.version!==c.version||s.baseline!==c.baseline)?tag('提交后工程已更新，请退回','warn'):''}${P.checks(c).map((k,i)=>row(esc(k),esc(c.evidence[i]||'待提交'))).join('')}</div>`)
  }).join('')||blank('所选项目暂无变更记录'))
 }
 if(tab==='资源排期'){
  const conf=P.conflicts(ps);
  return card('跨项目负荷',tag('按日汇总'),conf.map(c=>row('<b>'+esc(c.key)+'　'+c.sum+'%</b>'+small(c.date+' 至 '+c.end),c.list.map(w=>button('schedule',w.project+' / '+w.percent+'%',w.pid,'link')).join(''))).join('')||blank('当前可见范围未发现超配'))+
  card('团队与共享资源',m&&can?button('task','安排任务至 '+p.name,'','prime'):'',table(['项目 / 交付件','人员 / 资源','时间 / 负荷','状态','操作'],ps.flatMap(x=>x.state.work.map(w=>[button('schedule',x.name,x.pid,'link')+small(w.name+' · '+w.deliverable)+(w.productRefs?small(w.id+' · '+w.productRefs.map(t=>t.spec+' / '+t.condition).join('、'))+small(w.closed?w.batchSummary:ProductReview.status(x.state,x,w).summary):''),esc(w.owner)+small(w.resource),esc(w.start+' — '+w.end)+small(w.percent+'%'),tag(w.closed?'已验收':w.ready?'待复核':'进行中',w.closed?'ok':'blue')+small(w.reason||''),x!==p?button('schedule','选择项目',x.pid):w.closed?'':w.ready?(review(x)&&![w.owner,w.submitter].includes(actor)?button('accept','验收',w.id):'待独立验收'):(can?button('task','调整',w.id):'')+(can||actor===w.owner&&edit(x)?button('deliver','提交',w.id):'')]))))
 }
 if(tab==='阶段质量'){
  const g=s.gate,b=P.blockers(s,p),valid=P.gateValid(s,p)&&!b.length;
  return projectCard+tech.summary(p)+links.summary(p)+budget.summary(p)+circuit.reports(p)+card('阶段评审',!m?'':valid?g.approved?(can&&m.stage<6?button('advance','进入下一阶段','','prime'):tag('本阶段已批准','ok')):review(p)&&g.actor!==actor?button('reviewStage','独立复核','','prime'):tag('等待独立复核','blue'):can&&!b.length?button('submitStage','提交阶段评审','','prime'):'',`<div class="pad">${b.map(t=>row(esc(t),tag('阻塞','warn'))).join('')||'已满足当前管理检查项'}${g?row('提审人 '+esc(g.actor)+' / V'+g.version+' / R'+g.baseline+small(g.proof),esc(g.reason||'')):''}${small('集成验证与流片评审要求全部工程模块通过复核。阶段批准仅是管理记录，不替代工艺签核。')}</div>`)+card('各项目检查结果','',ps.map(x=>row(button('quality',x.name,x.pid,'link')+small(P.blockers(x.state,x).join(' · ')),stage(x))).join(''))
 }
 return card(p.name+' · 管理历史',button('export','导出全部可见纪要'),s.audit.slice().reverse().map(a=>row(esc(a.message)+small(a.actor+' · '+new Date(a.time).toLocaleString('zh-CN')),tag('V'+a.version+' / R'+a.baseline))).join('')||blank('暂无决策'))
}
function render(){
 silicon.clear();knowledge.clear();reuse.clear();desk.cycle();skills.cycle();
 const p=cur(),home=tab===desk.HOME,area=[desk.HOME,desk.PROJECTS,desk.PROJECT,desk.AI].includes(tab);
 const context=![adcTitle,multi,'AI 设计驾驶舱','首页','管理助手','历史仿真',desk.HOME,desk.PROJECTS].includes(tab);
 const pick=context&&p&&!(offline&&(['工程证据','硅后验证'].includes(tab)||tab===desk.KNOW&&!skills.active()))?`<select aria-label="当前芯片" id="pid">${options(ps.map(x=>[x.pid,x.name]),selected)}</select>`:'';
 const utility=button('refresh','刷新')+(offline?button('hub','设计驾驶舱')+button('reset','重置示例'):button('design','工程工作区')+(admin?button('invite','邀请成员'):'')+(!adminSSO?button('logout','退出'):''));
 const caption=home||tab===desk.AI?'':offline&&tab==='历史仿真'?'SKY130A · 同版前后仿对照 · 随包数据复算':offline&&tab==='硅后验证'?'构造样片演练 · 刷新浏览器恢复初始状态':offline&&tab===desk.KNOW&&!skills.active()?'双项目演练 · 数据仅在当前页面有效':offline&&tab==='工程证据'?'IC251 · 历史原始日志':context&&p?roleNames[p.role]+' · 工程 V'+p.version+' / IP 基线 R'+p.state.baseline:'';
 const controls=(offline&&tab!==adcTitle&&(inCase||tab===desk.PROJECTS)?button('adc-home',inCase?'返回换代演练':'两代采集芯片演练','','link'):'')+(fromOverview&&tab!==multi?button('nav','返回跨项目调度',multi,'link'):'')+pick+
  (tab==='电路验收'&&p?.mods.length?button('desk-current','辅助分析'):'')+
  ((tab==='首页'||tab==='AI 设计驾驶舱'||(tab==='电路验收'&&!offline))?button('create','＋ 新建项目','','prime'):'')+
  (home||tab===desk.KNOW||tab===desk.AI?'':desk.tools());
 root.innerHTML=`<aside><div class="brand"><svg width="33" height="33" viewBox="0 0 36 36"><rect width="36" height="36" rx="9" fill="#8be1bd"/><path d="M8 16L14 10H26L20 16H8ZM10 26L16 20H28L22 26H10ZM8 16V23L14 17V10ZM22 26V19L28 13V20Z" fill="#103c34"/></svg>ChipRelay<span class="dw-badge">${offline?'离线演练':'团队空间'}</span></div>${desk.renderNav(tab)}<div class="bottom">${small(offline?'离线演练 · 本机保存':'仅显示已授权的项目')}${small('芯构　/　1.2.0')}</div></aside>
 <main>${desk.header(tab,utility)}<article class="${area?'dw-page':''}"><div class="title"><div><h1>${desk.label(tab)}</h1>${caption?small(caption):''}</div>${controls?'<div class="dw-ctrl">'+controls+'</div>':''}</div>${content(p)}</article></main>`
}
function runAction(a,v){
 if(a.startsWith('pr-'))return product.action(a,v);
 if(offline&&a==='adc-home'){
  inCase=true;fromOverview=false;tab=adcTitle;window.scrollTo(0,0);return refresh()
 }
 if(offline&&a==='adc-step'){
  if(tab!==adcTitle)throw Error('请从换代演练进入');
  inCase=true;fromOverview=false;desk.reset();window.scrollTo(0,0);
  selected=['硅后验证','Skill'].includes(v)?'DEMO1':'DEMO0';
  if(['芯片预算','接口协同','AI 技术评审','产品规格'].includes(v))return runAction('nav',v);
  if(v==='Skill'||v==='设计知识库')return skills.action(v==='Skill'?'sk-manage':'sk-knowledge');
  if(v==='AI 设计助手')return desk.action('desk-open',JSON.stringify([v,selected,'M1']));
  return runAction('nav',v)
 }
 if(a.startsWith('sk-'))return skills.action(a,v);
 if(a==='desk-current')return desk.action('desk-open',JSON.stringify([desk.AI,selected,document.querySelector('#c-mid')?.value||'']));
 if(a==='desk-nav')inCase=false;
 if(a.startsWith('desk-'))return desk.action(a,v);
 if(a==='close')oversight.cancel();
 if(a.startsWith('ov-'))return oversight.action(a.slice(3),v);
 if(a.startsWith('si-'))return silicon.action(a,v);
 if(a.startsWith('kb-'))return knowledge.action(a,v);
 if(a.startsWith('ev-'))return intake.action(a,v);
 if(a.startsWith('tr-'))return tech.action(a,v);
 if(a.startsWith('if-'))return links.action(a,v);
 if(a.startsWith('budget-'))return budget.action(a,v);
 if(a.startsWith('sos-'))return sos.action(a,v);
 if(a.startsWith('r-'))return reuse.action(a,v);
 if(['previewCSV','drillLoad','drillReview','side','point','metric','download','find','freeze','decidePlan','reportFile','upload','judge'].includes(a))return circuit.action(a,v);
 const p=cur(),s=p?.state,m=s?.profile,c=s?.changes.find(x=>x.id===v),w=s?.work.find(x=>x.id===v);
 const submit=(title,body,go,extra={},kind=a)=>modal(title,body,go,d=>save({...d,...extra,kind,id:v},p));
 const owner=(val,name='owner')=>select('负责人',name,teamUsers(p),val);
 if(a==='hub'){location.href='ChipRelay.html#hub';return}
 if(a==='nav'){sos.reset();const compact=tab===multi;tab=v;fromOverview=false;if(compact||v===multi){if(v==='电路验收'||v==='历史仿真')circuit.focus('');window.scrollTo(0,0);return refresh()}if(tab==='电路验收'||tab==='历史仿真')circuit.focus('')}
 else if(['pick','quality','eco','schedule'].includes(a)){selected=v;tab=({pick:'项目计划',quality:'阶段质量',eco:'变更评审',schedule:'资源排期'})[a]}
 else if(a==='clear'){line='';search=''}
 else if(a==='search')search=document.querySelector('#query').value.trim();
 else if(a==='refresh')return refresh();
 else if(a==='design'){location.href='/design'+(p?'#project-'+p.pid:'');return}
 else if(a==='close')return box.close();
 else if(a==='logout')return api('logout').then(()=>{sessionStorage.removeItem('relay');location.replace('/design#login')});
 else if(a==='invite')return api('invite').then(data=>modal('邀请团队成员',`<p>15 分钟内有效，注册后从工程工作区分配项目权限。</p><b>${esc(data.code)}</b>`));
 else if(a==='reset')return modal('重置本机演示','清除本版的离线演练修改及新增本地项目，恢复五款演练产品。不会更改团队服务和旧版数据。','重置',async()=>{silicon.reset();knowledge.reset();skills.reset();actor='周宁';persist(demo());tab=desk.HOME;desk.reset();box.close();await refresh()});
 else if(a==='create')return modal('新建芯片项目',field('项目名称','name')+area('产品定位与设计目标','goal'),'创建并登记',async d=>{
  const pid='P'+crypto.randomUUID().replaceAll('-','').slice(0,16);
  if(offline){if(actor!=='周宁')throw Error('请切换到示例负责人');persist([...ps,{...local(d.name,pid),goal:d.goal}])}
  else await api('apply',{pid,version:0,a:{...d,kind:'create',pid}});
  selected=pid;tab='项目计划';box.close();await refresh();runAction('profile','')
 });
 else if(a==='profile')return submit('研发计划',field('产品线','line',m?.line)+field('责任团队','team',m?.team)+owner(m?.lead,'lead')+(m?'':select('当前阶段','stage',P.stages.map((n,i)=>[i,n]),0))+field('计划完成日','due',m?.due||plus(30),'date')+area('本阶段范围及交付要求','scope',m?.scope)+(m?area('调整原因','reason'):''),'保存计划');
 else if(a==='ip')return submit('登记 IP 引用',field('IP 名称','name')+field('工艺分支','process')+field('版本','version')+field('设计层次 / 实例路径','path')+select('关联模块（未映射时全项目复验）','mid',[['ALL','全项目'],...p.mods.map(x=>[x.id,x.name])],'ALL')+select('成熟度','maturity',['开发中','已验证','硅验证','已量产'])+field('交付清单或来源编号','source'),'登记基线');
 else if(a==='issue'){
  const [id,n]=v.split(':'),i=ps.find(x=>x.pid===id).state.ips[n],data={name:i.name,process:i.process,from:i.version};
  const hits=ps.filter(x=>x.state.ips.some(y=>P.match(y,data)));
  return modal('发布跨项目变更',`<b>${esc(i.name+' / '+i.process+' / '+i.version)}</b>`+hits.map(x=>row(esc(x.name),tag(edit(x)?'将创建处置单':'只读，需通知负责人',edit(x)?'ok':'warn'))).join('')+small('仅包含本账号可见的匹配引用。确认后同时写入全部可编辑项目。')+field('目标版本','to')+area('变更原因与接口影响','reason')+area('升级后必验项，每行一项','tests')+field('反馈截止日','due',plus(5),'date')+select('是否允许申请保留旧版','hold',[['no','必须升级'],['yes','可凭证据申请例外']]),'确认发起',async d=>{await save({...data,...d,kind:'issue',allowHold:d.hold==='yes'});selected=id;tab='变更评审';render()})
 }
 else if(a==='decide')return submit('选择处置方案',select('处置方式','plan',[['up','升级至 '+c.to],...(c.allowHold?[['hold','保留 '+c.from+' 并提交例外依据']]:[])],c.plan)+owner(c.owner)+field('完成期限','due',c.due,'date')+area('处置理由与风险范围','reason',c.basis),'保存方案');
 else if(a==='proof')return modal('提交补验证据',small('逐项填写可复核的文件编号、报告版本或归档路径。')+P.checks(c).map((k,i)=>field(k,'p'+i)).join(''),'提交独立复核',d=>save({kind:a,id:v,proofs:Object.values(d)}));
 else if(['review','accept','reviewStage'].includes(a))return modal('独立复核',`<p>${esc(c?c.basis:w?p.name+' · '+w.name:s.gate.proof)}</p>`+(c?P.checks(c).map((k,i)=>row(esc(k),esc(c.evidence[i]))).join(''):w?small(w.proof)+(w.productRefs?small(w.batchSummary)+small(w.productRefs.map(t=>t.spec+' · '+t.condition).join('、')):'')+(w.version!==p.version||w.baseline!==s.baseline?'<p class="ov-hot">交付依据为 V'+w.version+' / R'+w.baseline+'，工程已更新至 V'+p.version+' / R'+s.baseline+'。请退回补充新版证据。</p>':''):'')+select('决定','decision',w&&(w.version!==p.version||w.baseline!==s.baseline)?[['return','退回补充']]:[['return','退回补充'],['pass','批准']])+area('复核理由','reason'),'确认决定',d=>save({kind:a,id:v,reason:d.reason,approve:d.decision==='pass'}));
 else if(a==='task')return submit('安排交付任务',field('任务','name',w?.name)+owner(w?.owner)+field('共享资源或专用席位编号，没有请填无','resource',w?.resource||'无')+field('人员与资源日占用百分比','percent',w?.percent||50,'number','min="1" max="100"')+field('开始日','start',w?.start||date(),'date')+field('结束日','end',w?.end||m.due,'date')+area('交付件及完成标准','deliverable',w?.deliverable),'保存安排');
 else if(['deliver','submitStage'].includes(a))return submit('提交验收',area('交付物版本、证据来源与说明','reason'),'提交复核');
 else if(a==='advance')return submit('下一阶段 · '+P.stages[m.stage+1],field('下一里程碑日期','due',plus(30),'date'),'进入下一阶段');
 else if(a==='export'){
  const report=JSON.stringify({at:new Date().toISOString(),scope:'当前用户可见项目',risks:P.brief(ps),projects:ps.map(({name,pid,version,state})=>({name,pid,version,state}))},null,2);
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([report],{type:'application/json'}));link.download='ChipRelay-研发纪要-'+date()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);return
 }
 else if(a==='advice'){
  const scope=ps.filter(edit),summary=JSON.stringify({stamps:scope.map(token),risks:P.brief(scope)});
  return modal('核对发送至本机模型的内容',small('只汇总有设计权限的项目，建议不会写入决定。')+'<pre>'+esc(summary)+'</pre>','发送至本机',async()=>{const r=await api('portfolioAdvice',{summary,confirm:true});if(box.open)modal('AI 周会建议','<pre>'+esc(r.s)+'</pre>')})
 }
 render();window.scrollTo(0,0)
}
document.addEventListener('click',e=>{
 const h=e.target.closest('[data-hub]');if(!h||locked)return;
 const [a,id,mid,round]=h.dataset.hub.split(':');
 if(a==='metric'||a==='role'){if(a==='metric')metric=+id;else lens=+id;render();return}
 const view={sos:'SOS 版本库',eco:'变更评审',manage:'首页',reuse:'复用评估',circuit:'电路验收'}[a];
 if(view){runAction('nav',view);return}
 const pid=id||selected;
 if(!ps.some(x=>x.pid===pid)){toast('请先创建或选择授权项目');return}
 location.href='/design#project-'+pid+':'+a+(mid?':'+mid:'')+(round?':'+round:'')
});
document.addEventListener('click',e=>{
 for(const panel of root.querySelectorAll('.dw-account[open],.dw-tools[open]'))if(!panel.contains(e.target)||e.target.closest('button'))panel.open=false;
 const b=e.target.closest('[data-a]');if(!b||locked)return;e.preventDefault();Promise.resolve().then(()=>runAction(b.dataset.a,b.dataset.v||'')).catch(fail)});
root.onchange=e=>{const k=e.target.id;if(k==='sk-choice')return skills.choose(e.target.value);if(k.startsWith('dw-'))return desk.change(k,e.target.value);if(k.startsWith('ov-'))return oversight.change(k,e.target.value);if(k.startsWith('r-'))return reuse.change(k,e.target.value);if(k.startsWith('c-'))return circuit.change(k,e.target.value);if(k==='pid'){desk.reset();sos.reset();selected=e.target.value;circuit.focus('')}else if(k==='actor'){desk.reset();actor=e.target.value;return refresh().catch(fail)}else if(k==='line')line=e.target.value;else return;render()};
root.onkeydown=e=>{if(e.key==='Escape'){for(const d of root.querySelectorAll('.dw-account[open],.dw-tools[open]')){d.open=false;d.querySelector('summary').focus()}}if(e.key==='Enter'&&e.target.id==='query')runAction('search')};
box.addEventListener('cancel',()=>oversight.cancel());
box.onsubmit=async e=>{e.preventDefault();if(locked)return;locked=true;try{await formAction(Object.fromEntries(new FormData(e.target)))}catch(err){fail(err)}finally{locked=false}};
async function init(){
 if(!offline){const info=await api('info');adminSSO=info.federated;
 if(!adminSSO&&!sessionStorage.getItem('relay')){location.replace('/design#login');return}}
 await refresh();
 if(offline&&initial==='budget-demo')await budgetDemo();
 if(offline&&initial==='interface-demo')await loadLinkDemo();
 if(offline&&initial==='review-demo')await loadReviewDemo();
 if(!offline){
  const check=async()=>{if(document.hidden||locked)return;try{
   const id=serial,r=await api('permissions');
   if(id!==serial)return;
   if((r.name&&r.name!==actor)||r.permissions!==(tab===multi?oversight.permissions():JSON.stringify(ps.map(({pid,role,revision})=>({pid,role,revision}))))){
    desk.reset();silicon.clear();knowledge.clear();box.close();box.replaceChildren();formAction=null;root.innerHTML='';await refresh()
   }else await skills.verify()
  }catch(err){oversight.clear();ps=[];serial++;silicon.clear();knowledge.clear();sos.reset();box.close();box.replaceChildren();formAction=null;root.textContent='无法核对项目访问权限，请刷新后重试。';fail(err)}};
  setInterval(check,8000);window.addEventListener('focus',check)
 }
}
init().catch(e=>{root.textContent='无法打开研发管理。'+e.message});
})();
