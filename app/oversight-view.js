'use strict';
window.OversightView={create(ctx){
 const {esc,small,blank,tag,button,card,modal,api,offline,projects,roles,actor,render,open,box}=ctx;
 let data=null,filter='all',line='',owner='',page=0,serial=0,history=null;
 const totals=(xs,k)=>xs.reduce((n,x)=>n+Number(x[k]),0);
 const get=id=>data?.rows.find(r=>r.pid===id);
 const link=(a,label,id,cls='link')=>button('ov-'+a,label,id,cls);
 const choose=(id,title,values,v)=>'<select id="ov-'+id+'" aria-label="'+title+'"><option value="">'+title+'</option>'+[...new Set(values.filter(Boolean))].sort().map(n=>'<option value="'+esc(n)+'" '+(v===n?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>';
 function clear(){serial++;data=null;history=null}
 function set(next){
  clear();data=next;page=0;
  if(!data.rows.some(r=>r.line===line))line='';
  if(!data.rows.some(r=>r.lead===owner))owner=''
 }
 function scoped(){
  const entries=data.rows.filter(r=>(!line||r.line===line)&&(!owner||r.lead===owner));
  const ids=new Set(entries.map(x=>x.pid)),list=data.work.filter(w=>ids.has(w.pid));
  const conflicts=data.clashes.filter(c=>c.jobs.some(x=>ids.has(x.pid)));
  return {entries,list,conflicts}
 }
 function pane(){
  if(!data)return blank('正在核对项目权限…');
  if(!data.rows.length)return card('当前没有可见项目',button('nav','查看项目计划','项目计划'),blank('加入项目或新建项目后，这里会显示可处理的交付与里程碑。'));
  const {entries,list,conflicts}=scoped();
  const mode=[['all','可见项目',entries.length],['review','待我复核',totals(entries,'review')],['late','逾期未结',totals(entries,'late')],['clashes','跨项目超配',conflicts.length]];
  const cards=mode.map(([id,title,n])=>'<button data-a="ov-filter" data-v="'+id+'" aria-pressed="'+(filter===id)+'">'+title+'<b>'+n+'</b><span>↗</span></button>').join('');
  const ps=entries.filter(r=>filter==='all'||(filter==='clashes'?r.collisions:r[filter]));
  const rows=ps.slice(page*8,page*8+8).map(r=>{
   const lead=esc(r.lead||'未登记'),hint=r.gaps.join(' · ')+(r.gapCount>r.gaps.length?' 等 '+r.gapCount+' 项':'');
   return '<div class="ov-project"><div class="ov-pair"><div>'+link('plan',r.name,r.pid,'ov-name')+small((r.line||'未分产品线')+' / '+(r.team||'未分组')+' · '+roles[r.role])+'</div><div>'+tag(r.stage,r.stage==='阶段通过'?'ok':r.gapCount?'warn':'blue')+small(r.milestone)+'</div></div>'+
    '<div class="ov-pair ov-due"><div>负责人　'+lead+'</div><div class="'+(r.dueSoon?'ov-hot':'')+'">'+esc(r.due||'未排期')+(r.dueSoon?(r.due<data.date?' 已超期':' 临近'):'')+'</div></div>'+
    '<div class="ov-reason">'+esc(hint||'当前阶段无阻塞项')+'</div>'+
    '<div class="ov-numbers">'+link('work','已排期 '+(r.open-r.pendingTests-r.pendingSpecs),r.pid)+(r.pendingTests+r.pendingSpecs?link('spec','规格待办 '+(r.pendingTests+r.pendingSpecs),r.pid):'')+link('change','未结变更 '+r.changes,r.pid)+link('circuit','电路验收',r.pid)+link('quality','阶段检查',r.pid)+link('history','记录 '+r.seq,r.pid)+'</div></div>'
  }).join('');
  const controls=(page?link('page','上一页',page-1):'')+tag(ps.length+' 个项目')+((page+1)*8<ps.length?link('page','下一页',page+1):'');
  const shown=list.filter(w=>filter==='review'?w.review:filter==='late'?w.late:filter==='clashes'?conflicts.some(c=>c.jobs.some(j=>j.pid===w.pid&&j.id===w.id)):true);
  const job=w=>{
   if(w.product)return '<div class="ov-job"><div class="ov-pair"><b>'+esc(w.name)+'</b>'+tag((w.late?'已逾期 · ':'')+w.status,w.late?'warn':'blue')+'</div>'+small(get(w.pid).name+' / '+w.owner+' · '+w.end)+'<div class="ov-next">'+(w.status==='待排期'&&get(w.pid).role==='owner'?link('batch','安排补测',JSON.stringify([w.pid,w.id]),'link'):link('spec','查看规格',w.pid,'link'))+'</div></div>';
   const r=get(w.pid),action=w.review?'accept':w.mine?'deliver':!w.ready&&r.role==='owner'?'task':'work';
   const title=w.review?(w.stale?'核对版本':'去复核'):w.mine?'交付':action==='task'?'调整排期':'查看排期';
   return '<div class="ov-job"><div class="ov-pair"><b>'+esc(w.name)+'</b>'+tag(w.stale?'版本变化':w.ready?(w.late?'已提交 · 逾期':'已提交'):w.late?'已逾期':'待交付',w.stale||w.late?'warn':'blue')+'</div>'+small(r.name+' / '+w.owner+' · '+w.end+(w.batch?' · 复测批次 '+w.id+' / '+w.batch+' 项要求':''))+'<div class="ov-next">'+link(action,title,action==='work'?w.pid:JSON.stringify([w.pid,w.id]),w.review||w.mine?'prime':'link')+'</div></div>'
  };
  const renderList=(xs,draw,none)=>xs.length?xs.slice(0,6).map(draw).join('')+(xs.length>6?'<details><summary>查看其余 '+(xs.length-6)+' 项</summary>'+xs.slice(6).map(draw).join('')+'</details>':''):blank(none);
  const clashes=renderList(conflicts,c=>'<div class="ov-job"><div class="ov-pair"><b>'+esc(c.key)+'</b>'+tag(c.sum+'% · 超出 '+(c.sum-100)+'%','warn')+'</div>'+small(c.date+' 至 '+c.end)+
   '<div class="ov-bar" aria-hidden="true">'+c.jobs.map(j=>'<i style="flex:'+Number(j.percent)+'"></i>').join('')+'</div>'+
   c.jobs.map(j=>'<div class="ov-pair">'+link('work',get(j.pid).name+' · '+j.name,j.pid)+'<b>'+j.percent+'%</b></div>').join('')+'</div>','当前范围内没有跨项目超配');
  const right=card(filter==='review'?'我可以独立复核的交付':filter==='late'?'逾期交付与补测':'交付队列与规格待办',tag(shown.length+' 项'),renderList(shown,job,'当前筛选下没有待处理交付'));
  const conflictBox=card('人员与资源冲突',tag(conflicts.length+' 段'),clashes);
  return '<div class="ov"><div class="ov-toolbar"><div>'+choose('line','全部产品线',data.rows.map(x=>x.line),line)+choose('lead','全部负责人',data.rows.map(x=>x.lead),owner)+link('reset','清除筛选','')+'</div>'+small(data.date+' · 按当前账号的项目权限计算')+'</div>'+
   '<div class="metrics">'+cards+'</div><div class="ov-grid"><div>'+card('项目与阶段阻塞',controls,rows||blank('没有符合条件的项目'))+'</div><div>'+(filter==='clashes'?conflictBox+right:right+conflictBox)+'</div></div>'+
   small('仅统计已授权项目。超配按同一人员或资源在重叠日期的排期占比相加，保留与筛选范围内项目发生冲突的其他可见项目。')+'</div>'
 }
 async function read(r,trail){
  const token=++serial,before=trail.at(-1)||0;
  const result=offline?RelayOversight.history(projects().find(x=>x.pid===r.pid),before,20):await api('oversightHistory',{pid:r.pid,seq:r.seq,revision:r.revision,before,size:20});
  if(token!==serial||!data||get(r.pid)!==r)return;
  history={r,trail,before:result.before};
  const list=result.items.map(e=>'<div class="ov-event"><b>#'+e.seq+'　'+esc(e.actor)+'</b>'+small(new Date(e.time).toLocaleString('zh-CN')+' · V'+e.version+' / R'+e.baseline)+'<p>'+esc(e.message)+'</p></div>').join('');
  modal(r.name+' · 管理记录','<div class="ov-pair">'+(trail.length?link('newer','较新记录',''):'')+tag('第 '+(trail.length+1)+' 页 · 共 '+r.seq+' 条')+(result.before?link('older','较早记录',''):'')+'</div>'+(list||blank('暂无记录')))
 }
 function change(k,v){if(k==='ov-line')line=v;else if(k==='ov-lead')owner=v;page=0;render()}
 async function action(a,v){
  if(!data)return;
  if(a==='filter'){filter=v;page=0}
  else if(a==='reset'){filter='all';line=owner='';page=0}
  else if(a==='page')page=Number(v);
  else if(a==='history'||a==='older'||a==='newer'){
   const r=a==='history'?get(v):history.r;
   try{await read(r,a==='history'?[]:a==='older'?[...history.trail,history.before]:history.trail.slice(0,-1))}
   catch(e){if(get(r.pid)===r){box.close();await ctx.refresh();throw e}}
   return
  }else{
   let id=v,task;
   if(['accept','deliver','task','batch'].includes(a))[id,task]=JSON.parse(v);
   const r=get(id);if(!r)return;
   return open(r,({batch:'产品规格',spec:'产品规格',plan:'项目计划',circuit:'电路验收',quality:'阶段质量',change:'变更评审'})[a]||'资源排期',task&&a,task)
  }
  render()
 }
 return {pane,action,set,clear,change,cancel:()=>{serial++},permissions:()=>data?.permissions}
}};
