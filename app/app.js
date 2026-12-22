'use strict';
(()=>{
const C=Relay,$=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],root=$('#app'),dlg=$('#modal'),team=location.protocol!=='file:';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// The complete distribution opens on the same home page as the team service.
if(!team&&!location.hash&&typeof BUDGET_LAB==='undefined'&&document.querySelector('meta[name="chiprelay-bundle"]')){location.replace('ChipRelay-研发管理.html');return}
const pathData={
 map:'M4 3h6v6H4z M14 15h6v6h-6z M4 15h6v6H4z M10 6h7v9 M7 9v6',
 list:'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
 ai:'M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2ZM4 2v5M1.5 4.5h5',
 history:'M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l3 2',
 book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
 inbox:'M3 3h18v17H3z M3 13h5l2 3h4l2-3h5 M9 8l2 2 4-4',
 down:'m7 10 5 5 5-5',arrow:'M4 12h16m-6-6 6 6-6 6',plus:'M12 5v14M5 12h14',close:'m6 6 12 12M18 6 6 18',
 share:'M12 15V3m-5 5 5-5 5 5M4 12v8h16v-8',download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0zM9 9a3 3 0 1 1 5 2l-2 2v1M12 17v.2',
 chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
 amp:'M5 3v18l16-9z M1 8h4m-4 8h4M8 8h3M9 6.5v3M8 15h3',
 wave:'M2 12h4l3-8 5 16 3-8h5',sample:'M2 16h5V7h5v9h5V7h5',folder:'M2 5h7l3 3h10v12H2z',
 check:'m5 12 4 4L19 6',edit:'m4 16 12-12 4 4-12 12H4zM13 7l4 4',refresh:'M20 11a8 8 0 1 0-2 7M20 4v7h-7',user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2q0-5 8-5t8 5v2',grid:'M3 4h18v16H3zM3 10h18M10 4v16',
};
const icon=(id,size=17)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${pathData[id]||pathData.chip}"/></svg>`;
const logo=`<div class="brand"><svg width="34" height="34" viewBox="0 0 36 36"><rect width="36" height="36" rx="10" fill="#086650"/><path d="M8 16L14 10H26L20 16H8ZM10 26L16 20H28L22 26H10Z" fill="#b5f0ce"/><path d="M8 16V23L14 17V10ZM22 26V19L28 13V20Z" fill="#fff"/></svg>ChipRelay</div>`;
const btn=(act,t,i='',cls='',v='')=>`<button type="button" class="${cls}" data-act="${act}" data-v="${esc(v)}">${i?icon(i):''}${esc(t)}</button>`;
const empty=t=>`<div class="emptyState">${esc(t)}</div>`;
const hint=t=>`<p class="hint">${esc(t)}</p>`;
const field=(label,k,val='',holder='',type='text')=>`<label>${esc(label)}<input name="${k}" type="${type}" placeholder="${esc(holder)}" value="${esc(val)}" autocomplete="off"></label>`;
const area=(label,k,val='',holder='',r=3)=>`<label>${esc(label)}<textarea name="${k}" rows="${r}" placeholder="${esc(holder)}">${esc(val)}</textarea></label>`;
const select=(label,k,opts,val)=>`<label>${esc(label)}<select name="${k}">${opts.map(([v,t])=>`<option value="${esc(v)}" ${v===val?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
const val=k=>dlg.querySelector('[name="'+k+'"]')?.value??'';
const check=(k,s)=>`<label class="check"><input type="checkbox" name="${k}">${esc(s)}</label>`;
let user='本地用户',admin=false,model='',users=[],session='',page='home',selected='',p=C.blank(),events=[],projects=[],states={},current='',workspace={projects:[]},inMemory=false;
let saveModal,ftimer,version=0,lock=false,tab='matrix',runNo=-1,graphMode=innerWidth<800,localDB='chiprelay.workspace.v1';
let federated=false,projectRole='',projectMembers=[],permissionStamp='',refreshing=false;
const roleText={owner:'项目负责人',editor:'设计成员',reviewer:'独立复核',viewer:'只读成员',legacy:'原有协作权限',none:'未加入'};
const editRole=r=>['owner','editor','legacy'].includes(r);
const writeAllowed=()=>!team||editRole(projectRole);
const reviewAllowed=()=>!team||['owner','reviewer','legacy'].includes(projectRole);
const eligible=()=>projectMembers.filter(x=>editRole(x.role)).map(x=>x.name);
const limitedNotice=()=>events.some(e=>e.hiddenSources)?hint('部分历史引用来自当前账号无权访问的项目，摘录已隐藏。'):'';
function clearProject(){
 dlg.close();dlg.innerHTML='';saveModal=null;events=[];library=[];picked=[];projects=[];states={};p=C.blank();
 selected='';current='';page='home';projectMembers=[];projectRole='';permissionStamp='';root.innerHTML='';
}
async function checkAccess(){
 if(!team||!session||!permissionStamp)return true;
 if(refreshing)return false;
 const old=permissionStamp,sid=session,id=current;
 const {permissions,name}=await api('permissions');
 if(federated&&name!==user){clearProject();await load();return false}
 if(sid!==session||current!==id||old!==permissionStamp||refreshing)return false;
 if(permissions===permissionStamp)return true;
 refreshing=true;
 try{
  clearProject();await load(id);tip('项目权限已更新，已重新读取可见记录。');
 }finally{refreshing=false}
 return false
}
function accessSummary(d){
 const count=d.members.filter(m=>editRole(m.role)).length;
 return `<div class="accessHead"><div class="line"><strong>${esc(p.name)}</strong><span class="badge ready">${roleText[d.role]}</span></div>
 <p>${d.members.length} 名成员　·　${count} 人可参与设计　·　权限版本 ${d.revision}</p></div>`
}
async function manageAccess(){
 const pid=current,d=await api('access',{pid});if(pid!==current)return;
 const owner=d.role==='owner',directory=owner?d.directory:d.members.map(x=>x.name);
 const rows=directory.map(name=>({name,role:d.members.find(m=>m.name===name)?.role||'none'}))
  .sort((a,b)=>Number(b.role==='owner')-Number(a.role==='owner')||Number(a.role==='none')-Number(b.role==='none'));
 const choices=[['none','未加入'],['editor','设计成员'],['reviewer','独立复核'],['viewer','只读成员']];
 const migrated=rows.some(x=>x.role==='legacy');
 const edits=()=>all('[data-grant]').map(el=>({name:el.dataset.grant,role:el.value,from:el.dataset.before})).filter(x=>x.from!==x.role);
 const history=(d.history||[]).map(item=>{
  const what=item.detail.type==='create'?'创建项目，仅创建人可见':item.detail.type==='migration'?'从旧版迁入原团队成员':item.detail.edits.map(x=>x.name+'　'+roleText[x.from]+' → '+roleText[x.to]).join('，');
  return `<article><div><b>${esc(what)}</b><p>V${item.rev} · ${esc(item.actor)} · ${when(item.time)}</p></div></article>`
 }).join('');
 const help=`<div class="roleGuide"><div><b>设计成员</b><p>维护负责的模块、执行验证、提交复核</p></div><div><b>独立复核</b><p>查看证据，批准或退回独立提交</p></div><div><b>只读成员</b><p>查看项目、原始证据及导出文件</p></div></div>`;
 dialog('项目成员与权限',accessSummary(d)+help+
  (migrated?hint('原有协作权限来自旧版。可逐人改为明确角色，或选择「未加入」移除。'):'')+
  (owner?`<div class="split"><h3>分配角色</h3><small>账号由团队管理员邀请注册</small></div>`:'<h3>项目成员</h3>')+
  `<div class="memberList">${rows.map(x=>`<div class="person"><div class="line"><b class="avatar">${esc([...x.name][0])}</b><strong>${esc(x.name)}${x.name===user?'（我）':''}</strong></div>
   ${owner&&x.role!=='owner'?`<select aria-label="${esc(x.name)}的项目角色" data-grant="${esc(x.name)}" data-before="${x.role}">${[...choices,...(x.role==='legacy'?[['legacy','原有协作权限']]:[])].map(([r,t])=>`<option value="${r}" ${r===x.role?'selected':''}>${t}</option>`).join('')}</select>`:`<span class="badge ready">${roleText[x.role]}</span>`}</div>`).join('')}</div>`+
  (owner?`<div id="delta"></div>${hint('成员可读取本项目全部历史记录和附件。移除成员后，已下载的文件仍由对方持有。')}<details><summary>权限变更记录 · 最近 30 次</summary>${history}</details>`:''),
  owner?'保存权限':'',async()=>{
    const changes=edits();C.ensure(changes.length,'请先调整成员角色');
    C.ensure(pid===current,'当前项目已切换，请重试');
    await api('grant',{pid,revision:d.revision,changes});dlg.close();await load(pid);tip('已更新 '+changes.length+' 名成员的项目权限')
  },true);
 if(owner)for(const el of all('[data-grant]'))el.onchange=()=>{
  const diffs=edits();
  $('#delta').innerHTML=diffs.map(x=>{
   const modules=p.mods.filter(m=>m.plan.owner===x.name||C.activeOrder(p,m)?.owner===x.name||m.tasks.some(t=>!t.resolution&&t.owner===x.name));
   return `<p>${esc(x.name)}　${roleText[x.from]} → ${roleText[x.role]}</p>${modules.length&&!editRole(x.role)?hint('待交接模块　'+modules.map(m=>m.plan.name).join('、')+'。调整权限后请由负责人接管或重新指派。'):''}`
  }).join('');
 }
}
const rid=()=>('P'+crypto.randomUUID().replaceAll('-','').slice(0,16));
function tip(s){const t=$('#toast');t.textContent=s;t.classList.add('on');clearTimeout(ftimer);ftimer=setTimeout(()=>t.classList.remove('on'),3600)}
function error(e){let msg=e.message||String(e);if(dlg.open&&$('#err')){$('#err').textContent=msg;$('#err').scrollIntoView({block:'nearest'})}else tip(msg)}
const when=s=>new Date(s).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const mod=()=>p.mods.find(m=>m.id===selected)||p.mods[0];
const ownerField=(v=user)=>team?select('负责人','owner',eligible().map(x=>[x,x]),v):field('负责人','owner',v);
function dialog(title,body,confirm,fn,wide=false){
 saveModal=fn;dlg.className=wide?'wide':'';
 dlg.innerHTML=`<div class="modalhead"><h2>${esc(title)}</h2><button data-act="cancel" aria-label="关闭">${icon('close',20)}</button></div><div class="body">${body}<div id="err" role="alert"></div></div><footer>${btn('cancel',confirm?'取消':'关闭')}${confirm?btn('ok',confirm,'','primary'):''}</footer>`;
 if(!dlg.open)dlg.showModal();dlg.querySelector('.body').scrollTop=0;
}
const dl=(name,value,type='application/json')=>{
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([value],{type}));
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
};
const upload=(accept,binary=false)=>new Promise((resolve,reject)=>{
 const el=document.createElement('input');el.type='file';el.accept=accept;
 el.oncancel=()=>resolve(null);
 el.onchange=async()=>{try{const f=el.files[0];if(!f)return resolve(null);C.ensure(f.size<=16000000,'文件超过 16 MB');if(binary){
   C.ensure(f.size<=3000000,'记录 ZIP 超过 3 MB');const arr=new Uint8Array(await f.arrayBuffer());let s='';
   for(let i=0;i<arr.length;i+=16384)s+=String.fromCharCode(...arr.subarray(i,i+16384));
   resolve({file:f.name,raw:btoa(s)})
  }else resolve({file:f.name,raw:await f.text()})}catch(e){reject(e)}};
 el.click()
});
async function api(op,body={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json',...(federated?{}:{Authorization:'Bearer '+session})},body:JSON.stringify({op,...body})});
 const j=await r.json();if(!r.ok){if(federated&&[401,403].includes(r.status)&&op==='permissions'){clearProject();root.textContent='企业访问权限已变化，请从统一入口重新进入。';session=''}else if(r.status===401){session='';sessionStorage.removeItem('relay');clearProject();login(false)}throw Error(j.error||'服务器没有接受操作')}return j;
}
function login(reg=false,setup=false){
 root.innerHTML=`<div class="login"><form>${logo}<h1>${setup?'初始化团队空间':reg?'加入设计团队':'登录团队空间'}</h1>${reg?field(setup?'终端显示的初始化码':'管理员发放的一次性邀请码','code'):''}${field('用户名','name')+field('密码','password','','至少 10 位','password')}<p id="loginerr"></p><button class="primary">${reg?'创建账号':'登录'}</button>${setup?'':btn(reg?'login':'register',reg?'已有账号，去登录':'使用邀请码注册','','flat')}${hint('本地团队服务 · 仅限本机访问')}</form></div>`;
 root.querySelector('form').onsubmit=async e=>{e.preventDefault();try{
 const obj=Object.fromEntries(new FormData(e.target));const j=await api(reg?'register':'login',obj);session=j.sid;sessionStorage.setItem('relay',session);if(location.hash==='#login'){location.replace('/');return}await load();
 }catch(err){$('#loginerr').textContent=err.message}}
}
let roleLens=0,metricLens=0;
function hubHome(){
 const data=workspace.projects.map(x=>RelayHub.summary(C,localSource(x.id)));
 return '<div class="split title"><div><h1>AI 设计驾驶舱</h1><p>ChipRelay 1.2.0 · 电路设计与工程复核</p></div><div class="actions">'+btn('study','通用实验','wave','tint')+btn('go','当前项目','folder','','home')+'</div></div>'+RelayHub.view(data,false,roleLens,metricLens);
}
function demoCase(){
 const z=globalThis.relayRC;if(!z)throw Error('缺少随包模型记录');
 const name='RC 驱动 · 模型实测',time=z.when,actor='芯构教学';
 return {id:'RelayRC',events:[{user:actor,time,a:{kind:'create',pid:'RelayRC',demo:true,name,goal:'在 100 / 200 nF 负载下，提高 100 µs 输出，峰值电流不超过 4.5 mA。'}},{user:actor,time,a:{kind:'study',confirm:true,record:z.record,reason:'教学实测。至少 0.6 V，峰值电流目标 4 mA。核对候选排序、最差工况与适用负载后，再做决定。'}}]};
}
async function openSample(){
 const sample=demoCase(),found=workspace.projects.find(x=>x.id===sample.id);
 if(!found){await RelayStudy.review(sample.events[1].a.record,'RelayRC@1');saveLocal({...workspace,stamp:rid(),projects:[...workspace.projects,sample]})}
 else C.ensure(found.events[1]?.a?.record?.digest===sample.events[1].a.record.digest&&JSON.stringify(found.events[1].a.record)===JSON.stringify(sample.events[1].a.record),'同编号已有其他项目，未覆盖。请从通用实验打开随包原始记录。');
 page='home';selected='M1';await load(sample.id);
}
async function openRound(mid,n){
 const s=C.get(p,mid).study;
 C.ensure(s&&Number.isSafeInteger(n)&&n>0&&n<=s.roundStats.length,'未找到此候选轮次');
 const rec=events[s.seq-1],i=events.filter(x=>x.a.kind==='study').indexOf(rec);
 C.ensure(i>=0,'找不到对应的原始档案');
 await act('study');
 const button=$('#stArchive [data-record="'+i+'"]');if(!button||!dlg.open)return;
 await button.onclick();
 const row=$('#stReport [data-round="'+(n-1)+'"]');if(!row||!dlg.open)return;
 row.click();$('#stDetail')?.scrollIntoView({block:'center'})
}
async function showReference(seq){
 if(!Number.isSafeInteger(seq))return;
 await refreshLibrary();
 const el=$('#cited details[data-citation="'+seq+'"]');if(!el)return;
 el.open=true;el.scrollIntoView({block:'center'})
}
async function hubClick(value){
 if(team&&!await checkAccess())return;
 const [a,id,mid,roundNumber]=value.split(':');
 if(a==='role'||a==='metric'){if(a==='role')roleLens=+id;else metricLens=+id;draw();return}
 if(a==='example'){await openSample();document.querySelector('.hdecision')?.scrollIntoView({block:'center'});return}
 if(a==='round'){
  page='home';selected=mid;await load(id);
  C.ensure(current===id&&mod()?.id===mid,'目标项目或模块已变化，请刷新');
  return openRound(mid,Number(roundNumber))
 }
 if(a==='module'){page='home';selected=mid;await load(id);document.querySelector('.details')?.scrollIntoView({block:'start'});return}
 if(a==='record'){
  const n=events.filter(x=>x.a.kind==='study').findIndex(x=>x===events[Number(id)-1]);
  C.ensure(n>=0,'找不到本轮实测记录');await act('study');$('#stArchive [data-record="'+n+'"]')?.click();return
 }
 if(a==='decide'){
  const x=C.get(p,id),s=x.study,choices=states[id].code==='done'?[['adopt','采纳推荐候选'],['decline','不采纳']]:[['decline','不采纳']];
  const review=x.review?.seq||0,round=s.round,digest=s.digest;
  dialog('工程决定 · '+x.plan.name,hint((team?'当前团队版本':'仅作本地演练')+' · '+(s.eligible?'R'+round+' '+s.roundStats[round-1].setting:'无达标候选')+'。采纳须先完成复核。此记录不改写电路文件。')+select('决定','choice',choices)+area('判断依据和适用范围','reason','','说明性能取舍、相关条件及需补测的内容'),'记录决定',()=>send({kind:'studyChoice',id,round,digest,review,reason:val('reason'),action:val('choice')}));return
 }
 if(a==='notes'||a==='ai'){if(id)await load(id);await act('go',a);if(a==='notes'&&mid)await showReference(Number(mid));return}
 if(a==='study')return act('study');
 const target={history:'历史仿真',eco:'变更评审',circuit:'电路验收',reuse:'复用评估',manage:'首页'}[a];
 if(target)location.href='ChipRelay-研发管理.html#'+encodeURIComponent(target)
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-hub]');if(b&&!lock)hubClick(b.dataset.hub).catch(error)});
function replay(es){
 let state=C.blank();
 for(const e of es)state=C.apply(state,e.a,{user:e.user,time:e.time,admin:!!e.admin,hiddenSources:e.hiddenSources,team,users});
 return state;
}
function saveLocal(next){
 const s=JSON.stringify(next);
 if(!inMemory){
  try{
    if((JSON.parse(localStorage.getItem(localDB)||'{}').stamp||'')!==(workspace.stamp||''))throw Error('其他标签页已有更新，请刷新页面后重试');
    localStorage.setItem(localDB,s);
  }catch(e){if(e.name==='QuotaExceededError')throw Error('浏览器空间不足，未保存。请先导出档案备份。');throw e}
 }
 workspace=next;
}
function localList(){projects=workspace.projects.map(e=>({pid:e.id,name:e.events[0].a.name,version:e.events.length}))}
async function load(id=current){
 if(team){
  const data=await api('list');user=data.name;admin=data.admin;users=data.users;model=data.model;projects=data.list;permissionStamp=data.permissions;
 }else{
  try{workspace=JSON.parse(localStorage.getItem(localDB)||'{"projects":[]}')}catch(e){inMemory=true;workspace={projects:[]}}
  if(!workspace.projects.length){
    const demo={stamp:rid(),current:'AFE05',projects:[{id:'AFE05',events:tutorial(C,SEED)}]};
    if(globalThis.relayRC){const sample=demoCase();await RelayStudy.review(sample.events[1].a.record,'RelayRC@1');demo.projects.push(sample)}
    try{saveLocal(demo)}catch{workspace=demo;inMemory=true}
  }
  localList();id=id||workspace.current;
 }
 current=projects.find(x=>x.pid===id)?.pid||projects[0]?.pid||'';
 if(team&&current){
  const result=await api('read',{pid:current});events=result.events;projectRole=result.role;projectMembers=result.members;permissionStamp=result.permissions;
 }else{
  events=!current?[]:workspace.projects.find(x=>x.id===current).events;
  projectRole='';projectMembers=[];
 }
 const reading=events;
 for(const [i,e] of reading.entries())if(e.a?.kind==='study')C.ensure((await RelayStudy.review(e.a.record,reading[0].a.pid+'@'+i)).finished,'归档实验不完整');
 if(reading!==events)return;
 p=replay(events);selected=p.mods.find(m=>m.id===selected)?.id||(p.demo?'M2':p.mods[0]?.id)||'';
 if(!current)page='home';tab='matrix';runNo=-1;draw();
}
async function send(a,checkpoint=false){
 const fresh=a.kind==='create',pid=fresh?a.pid:current;
 let entry={a,user,time:new Date().toISOString()},next;
 if(team){
  entry=(await api('apply',{a,pid,version:fresh?0:p.version})).entry;
  if(fresh){dlg.close();page='home';selected='';await load(pid);tip('已创建私有项目，点「成员权限」添加同事');return}if(a.kind==='study')page='home';
 }
 next=C.apply(fresh?C.blank():p,entry.a,{...entry,team,users});
 const updated=fresh?[entry]:[...events,entry];
 if(!team){
  K.verify(a.history,id=>K.catalog(C,localSource(id)));
  const lst=workspace.projects.slice(),idx=lst.findIndex(x=>x.id===pid);
  lst[idx<0?lst.length:idx]={id:pid,events:updated};
  saveLocal({stamp:rid(),current:pid,projects:lst});localList();
 }else if(fresh)projects.push({pid,name:next.name,version:1});
 if(fresh){page='home';selected=''}else if(a.kind==='study')page='home'
 p=next;current=pid;events=updated;if(a.kind==='plan'||a.kind==='study')selected=a.id||p.mods.at(-1).id;
 if(checkpoint){selected=a.id;page='home';tab='decision';runNo=-1;draw();return}
 tab='matrix';runNo=-1;dlg.close();draw();tip(p.log.at(-1).summary+' · 已保存')
}
const status=m=>`<span class="badge ${states[m.id].code}" title="${esc(states[m.id].reason)}">${esc(states[m.id].label)}</span>`;
const displayNames=Object.freeze({v100:'建立电压',ipeak_ma:'峰值供电电流',gain_db:'低频增益',ugbw_mhz:'交越频率',pm_deg:'相位裕度',overshoot_pct:'过冲',window_err_pct:'窗口误差',power_uw:'功耗',bias_err_mv:'偏置误差',error_pct:'窗口误差',offset_mv:'偏置误差'});
const displayKey=k=>Object.hasOwn(displayNames,k)?displayNames[k]:k;
const unit=k=>esc(k.unit),limit=k=>(k.op==='>='?'≥ ':'≤ ')+C.fmt(k.limit)+' '+unit(k);
const format=(v,sg=false)=>v===null?'—':(sg&&v>0?'+':'')+C.fmt(v);
const pickIcon=m=>p.demo?(['wave','amp','sample','chip'][Number(m.id.slice(1))-1]||'chip'):'chip';
const tabs=[...(!team?[['hub','设计驾驶舱','grid']]:[]),['home','项目总览','map'],['tasks','任务与复核','inbox'],['ai','AI 设计助手','ai'],['notes','经验库','book'],['log','变更记录','history']];
const B=RelayBridge;
const canPlan=m=>!team||projectRole==='owner'||(writeAllowed()&&user===m.plan.owner);
const jobKey=(m,j)=>m.id+':'+j.n;
const getJob=v=>{
 const [id,n]=v.split(':'),m=C.get(p,id),j=C.orders(m).find(x=>String(x.n)===n);
 C.ensure(j,'找不到验证单');return {m,j};
};
const jobData=j=>events[(j.receipt||j.result).seq-1].a.data;
const jobName=(m,j)=>'ChipRelay-'+p.id+'-'+m.id+'-V'+j.v+'-'+j.n;
const D=RelayDecision;
const isDecision=()=>page==='home'&&tab==='decision';
const withPicker=()=>page==='ai'||isDecision();
const proposals=[
 ['重载稳定性','cc_pf',3,'E9',64.8,'增大补偿电容，降低交越频率，预计 16 pF 下相位裕度继续增加。','检查所有负载下的交越频率和建立误差。需要重新验证下游采样窗口。'],
 ['复现超限','cc_pf',2,'E6',13.8,'回到旧版补偿值，检验此前的频率提升与重载相位裕度不足能否重现。','历史数据提示 16 pF 下相位裕度不足 60°。任一硬指标不通过就保留原设计。'],
 ['偏置与带宽','ib_ua',16,'E6',12.6,'固定管宽和补偿电容，增加偏置电流以提高跨导，观察重载交越频率。','重点检查静态功耗、低频增益与阶跃过冲。不得以增加系统功耗预算换取带宽。']
];
const paramLabel=k=>({__proto__:null,w_um:'输入管宽 (µm)',ib_ua:'偏置电流 (µA)',cc_pf:'补偿电容 (pF)',r_ohm:'电阻 (Ω)'})[k]||k;
const changeText=d=>Object.entries({[d.parameter]:d.value,...d.extra}).map(([k,v])=>paramLabel(k)+'　'+d.base[k]+' → '+v).join(' / ');
function jointInputs(plan,base,key,extra={}){
 if(plan.singleChange!==false)return '';
 const others=Object.keys(base).filter(k=>k!==key&&plan.domain[k].length>1);
 if(!others.length)return '';
 return `<details class="joint" ${Object.keys(extra).length?'open':''}><summary>同时调整其他参数</summary><div class="cols">${others.map(k=>select(paramLabel(k),'joint_'+k,plan.domain[k].map(v=>[v,v+(v===base[k]?' · 不改变':'')]),extra[k]??base[k])).join('')}</div></details>`
}
function jointInput(el,base){
 const extra={};for(const node of el.querySelectorAll('.joint select')){const k=node.name.slice(6);if(+node.value!==base[k])extra[k]=Number(node.value)}
 return Object.keys(extra).length?{extra}:{}
}
function trialStats(j){
 const d=j.decision,s=j.result?.score;
 const facts=[['原设计',format(d.before)],['事前预测',format(d.estimate)],['候选实测',s?format(s.measured):'—'],['实测 − 预测',s?format(s.error,true):'—']];
 return `<div class="trialStats">${facts.map(([k,v])=>`<div><small>${k}</small><strong>${esc(v)} <small>${esc(d.unit)}</small></strong></div>`).join('')}</div>`
}
function trialProof(v){
 const [id,n,cell]=v.split(':'),{m,j}=getJob(id+':'+n);
 const raw=B.unpack(jobData(j)).record.raw;
 const blocks=j.result.rounds.map(round=>{
  const x=round.cells.find(c=>c.id===cell);
  const files=x.source.split(' / ').map(s=>{
   const a=raw[Number(s)-1];
   return `<details><summary>raw/${esc(s)} · 网表与日志</summary><pre class="rawText">${esc(a.input+'\n'+a.log)}</pre></details>`
  }).join('');
  return `<section class="proofRound"><strong>${esc(round.round)}　${format(x.value)} ${unit(x)} · ${esc(x.error||'通过')}</strong>
   ${hint(Object.entries(round.params).map(([k,x])=>paramLabel(k)+' '+x).join('　'))}${files}</section>`
 }).join('');
 const x=j.result.rounds[1].cells.find(c=>c.id===cell);
 dialog('实验 #'+n+'　'+cell+' · '+displayKey(x.key),`<p>${esc(x.case)}　要求 ${limit(x)}　·　${esc(m.plan.name)} V${j.v}</p>${blocks}${btn('jobzip','下载完整原包','download','tint',jobKey(m,j))}`,null,null,true)
}
function changeTable(m,j,report){
 const [a,b]=j.result.rounds,d=j.decision;
 const rows=b.cells.map((x,i)=>({x,prior:a.cells[i]}));
 const rank=({x,prior})=>x.error?0:x.id===d.target?1:x.margin<prior.margin?2:x.margin>prior.margin?3:4;
 return `<div class="scroller"><table><thead><tr><th>指标与工况</th><th>验收要求</th><th>复跑基线</th><th>候选实测</th><th>裕量变化</th><th>结果</th></tr></thead><tbody>${rows.sort((u,v)=>rank(u)-rank(v)).map(({x,prior})=>`<tr><td>${esc(displayKey(x.key))} · ${esc(x.case)}</td><td>${limit(x)}</td><td>${format(prior.value)}</td><td><b>${report?format(x.value):btn('trialproof',format(x.value),'','reading',jobKey(m,j)+':'+x.id)}</b></td><td class="${x.margin<prior.margin?'loss':x.margin>prior.margin?'gain':''}">${format(x.margin-prior.margin,true)}</td><td class="${x.error?'loss':''}">${esc(x.error||'通过')}</td></tr>`).join('')}</tbody></table></div>`;
}
function trialResult(m,j,report=false){
 const d=j.decision,r=j.result,s=r?.score,v=jobKey(m,j),open=C.activeOrder(p,m)===j,closed=j.choice;
 const hard=s?.blocks.length,waiting=states[m.id].waiting;
 const may=canPlan(m),run=may||j.owner===user&&writeAllowed();
 const impacts=C.children(p,m.id).map(x=>x.plan.name);
 const k=s&&r.rounds[1].cells.filter(c=>c.error||s.worse.includes(c.id)).sort((a,b)=>Number(!!b.error)-Number(!!a.error)||Number(b.case===d.case)-Number(a.case===d.case))[0];
 const origin=k&&r.rounds[0].cells.find(c=>c.id===k.id);
 const repeat=closed?.action==='retain'&&may&&!C.activeOrder(p,m)&&j.binding===C.sig(p,m)&&j.base===m.runs.length;
 const buttons=report?'':`<div class="actions">
 ${!r&&open&&!j.group?(run?btn('localrun','本机运行 '+j.count+' 次分析','wave','primary',v)+btn('receive','回传 ZIP','folder','',v):'')+btn('jobfile','导出工作流','download','',v)+(may?btn('withdraw','撤回','','flat',v):''):''}
 ${r&&open&&may&&!j.group?(!hard&&!waiting.length?btn('adopt','采用候选','check','primary',v):'')+btn('retain','保留原设计','','',v):''}
 ${repeat?btn('retrial','按原方案复验','refresh','tint',v):''}${r?btn('jobzip','下载原始证据','download','flat',v):''}</div>`;
 return `<div class="trialCard"><div class="split"><div><small>实验 #${j.n}　·　基于 V${j.v} / R${j.base}　·　${esc(j.revision)}　·　${esc(j.owner)}</small>
 <h3>${esc(changeText(d))}</h3></div><span class="badge ${hard?'fail':closed?'done':'work'}">${esc(C.orderStatus(p,m,j))}</span></div>
 <p>${esc(d.hypothesis)}</p>${hint('关注　'+d.risk)}
 <div class="trialFocus">${esc(d.target+'　'+d.case+' · '+displayKey(d.key))}</div>${trialStats(j)}
 ${s?`<div class="verdict ${hard?'blocked':''}"><b>${hard?'暂不能采用 · '+esc(s.blocks.join('，')):'全部门限通过 · 目标改善'}</b>
 <p>基线 ${r.rounds[0].pass}/${r.rounds[0].total}　→　候选 ${r.rounds[1].pass}/${r.rounds[1].total}　·　${s.worse.length} 项裕量缩小　·　${j.count} 份日志已核对</p>
 ${k?`<p>${esc(k.case+' · '+displayKey(k.key))}　${format(origin.value)} → ${format(k.value)} ${unit(k)}　要求 ${limit(k)}</p>`:''}
 ${s.drift.length?hint('基线不一致的检查项　'+s.drift.join('、')):''}</div>`:''}
 ${r?`<details ${report?'open':''}><summary>逐项对照 · ${r.rounds[1].total} 项</summary>${report?'':hint('点击候选实测值，可同时核对基线和候选的网表与原始日志。')}${changeTable(m,j,report)}</details>`:''}
 ${j.group&&!closed?hint(j.cancel?'整批已撤回 · '+j.cancel.reason:'批量对照 #'+j.group+'　·　'+C.orderStatus(p,m,j)):closed?hint('决策人 '+closed.user+' · '+when(closed.time)+'　'+closed.reason):open?hint((waiting.length?'等待上游 '+waiting.join('、')+' 完成复核。':'')+'正式结果保持不变。'+(impacts.length?'采用后需重测 '+impacts.join('、')+'。':'')):hint('该实验已关闭或过期。')}
 ${buttons}</div>`
}
function trialComparison(m,report=false){
 const sets=new Map();
 for(const j of C.orders(m)){
  if(!j.result)continue;
  const key=j.binding+'.r'+j.base;
  if(!sets.has(key))sets.set(key,[]);
  sets.get(key).push(j);
 }
 return [...sets.values()].reverse().map((list,i)=>{
  const first=list[0],r=m.runs[first.base-1],cases=new Set(list.map(j=>j.decision.case));
  const targets=new Set(list.map(j=>j.decision.target)),failed=new Set(list.flatMap(j=>j.result.score.failures));
  const priority=c=>failed.has(c.id)?0:targets.has(c.id)?1:cases.has(c.case)&&c.key==='power_uw'?2:cases.has(c.case)?3:4;
  const cols=r.cells.map((c,k)=>({c,k})).sort((a,b)=>priority(a.c)-priority(b.c));
  const rows=[{run:r},...list.map(j=>({j,run:j.result.rounds[1]}))];
  const table=fields=>`<div class="scroller"><table><thead><tr><th>方案</th><th>通过项</th>${fields.map(({c})=>`<th>${esc(displayKey(c.key))}<small>${esc(c.case)} · ${unit(c)}</small></th>`).join('')}<th>决定</th></tr></thead><tbody>
   ${rows.map(({j,run})=>`<tr><td>${j?esc('#'+j.n+'　'+changeText(j.decision)):'原设计 R'+first.base}</td><td class="${run.pass!==run.total?'loss':''}">${run.pass}/${run.total}</td>
   ${fields.map(({c,k})=>{const x=run.cells[k];return `<td class="${x.error?'loss':''}">${format(x.value)}${j?`<small class="${x.margin<c.margin?'loss':x.margin>c.margin?'gain':''}">${x.error?'超限 · ':''}${format(x.value-c.value,true)}</small>`:''}</td>`}).join('')}
   <td>${j?esc(C.orderStatus(p,m,j)):'基线'}${j?.result.score.drift.length?'<small class="loss">基线偏移</small>':''}</td></tr>`).join('')}</tbody></table></div>`;
  const shown=cols.slice(0,Math.max(3,cols.filter(x=>priority(x.c)<=1).length));
  return `<details class="trialCompare" ${i===0||report?'open':''}><summary>方案对比　·　V${first.v} / R${first.base}　·　${list.length} 个实验</summary>
  ${hint('下方小字为候选减去原设计的读数差。红色表示裕量缩小，超限单独标出。')}
  ${table(shown)}${!report&&cols.length>shown.length?`<details><summary>查看其余 ${cols.length-shown.length} 项</summary>${table(cols.slice(shown.length))}</details>`:''}</details>`
 }).join('')
}
function trialList(m,jobs){
 if(!jobs.length)return '';
 return `<details class="trialHistory"><summary>历史实验 · ${jobs.length} 份记录</summary>${jobs.map(j=>trialResult(m,j)).join('')}</details>`
}
function decisionView(m){
 const active=C.activeOrder(p,m),jobs=C.orders(m).filter(j=>j.decision&&j!==active&&(!active?.group||j.group!==active.group)).reverse();
 let body='';
 if(active)body=active.group?batchView(m,active):active.decision?trialResult(m,active):jobCard(m,active);
 else try{
  const {base,r,plan,demo,count}=D.source(C,p,m);
  const can=canPlan(m);
  body=`<div class="split"><div><h3>下一轮设计实验</h3><p class="muted">以 R${m.runs.length} 为基线，${plan.singleChange===false?'可联合改变多个允许参数':'仅改变一个参数'}。两轮共 ${count} 次分析。</p></div>${can?`<div class="actions">${btn('manualtrial','自定义方案','plus','tint')+btn('newbatch','批量对照','grid','primary')}</div>`:''}</div>
  <div class="paramline">${Object.entries(base).map(([k,v])=>`<span>${esc(paramLabel(k))} <b>${v}</b></span>`).join('')}</div>
  ${demo&&can?`<h3>教学提案</h3>${hint('以下为预先写好的实验假设。点击后核对并冻结方案，仿真在点击运行后开始。')}
  <div class="presets">${proposals.map(([name,k,v,id,t],i)=>{const c=r.cells.find(x=>x.id===id);return `<button data-act="preset" data-v="${i}"><b>${name}　↗</b><span>${esc(paramLabel(k))}　${base[k]} → ${v}</span><small>${esc(displayKey(c.key))} 预计 ${t} ${unit(c)}</small></button>`}).join('')}</div>`:''}
  ${can?`<details class="trialAI" ${demo?'':'open'}><summary>请 AI 提出下一轮设计方案</summary>
  ${hint('请求包含项目目标、当前读数、上下游约束、历史尝试及已选摘录。先核对可分享的内容。')}
  ${check('askBatch','请求 2 至 6 个候选，共用当前基线并批量验证。')}${memoryBox()}<div class="cols"><div><h3>设计请求</h3><textarea readonly rows="11" id="prompt">${esc(D.prompt(C,p,m))}</textarea>
  <div class="actions">${btn('copy','复制给 AI','share')+btn('promptdl','下载请求','download','flat')+(model?btn('model','调用本机模型','ai','tint'):'')}</div></div>
  <div><h3>设计提案</h3><textarea rows="11" id="answer" placeholder="粘贴提案 JSON。程序核验绑定版本、引用编号、参数、预测和目标方向。"></textarea>
  <div class="actions">${btn('checktrial','核对提案','check','primary')}</div></div></div></details>`:hint('可由模块负责人或项目负责人冻结新方案。')}`
 }catch(e){
  body=`<h3>建立可复验的设计基线</h3>${hint(e.message)}${hint('用「编辑规格」读取原始对照工作流，确认单位与测试计划后下发验证单。完成首轮回传，即可开展下一轮实验。')}
  <div class="actions">${btn('tab','查看验证单','inbox','tint','orders')+btn('edit','编辑规格','edit')}</div>`
 }
 return `<div class="pad decision">${!active&&jobs.length?trialComparison(m):''}${batchHistory(m)}${body}${active?trialComparison(m):''}${trialList(m,jobs)}</div>`
}
async function importNative(x){
 C.ensure(!team,'请在单机版导入');
 const pid=rid(),entry=await (x.format==='chiprelay-vt/1'?RelayVT:RelayNative).project(C,x,pid,user);
 saveLocal({stamp:rid(),current:pid,projects:[...workspace.projects,entry]});
 dlg.close();page='home';selected='M1';await load(pid);tip('已新建本地项目 · '+x.history.length+' 轮，原项目保留')
}
function nativeLab(){
 C.ensure(!team,'原生任务仅在单机运行');
 dialog('原生优化 · Virtuoso 与 Spectre',`<div class="batchIntro"><b>八管放大器　·　3 轮实测　·　每轮 21 项</b><p>查看输入管宽度、偏置电流和补偿电容如何共同影响功耗、相位裕度与交越频率。随包数据来自教学模型。</p></div>
 <p><a href="原生优化实测.html" target="_blank" rel="noopener">查看三轮实测与选点依据 ↗</a></p>
 <h3>工艺与版图验证</h3><p><a href="工艺与版图验证.html" target="_blank" rel="noopener">查看 SKY130A 版图与前后仿 ↗</a>　逐工况对照补偿、寄生和器件失配。</p><h3>多工况验证</h3><p><a href="多工况验证.html" target="_blank" rel="noopener">打开 27 工况验证页 ↗</a>　可独立运行 ngspice、切换负载、检查最差读数。启动 start-native.cmd 后，可在 <a href="http://127.0.0.1:15736/feedback" target="_blank" rel="noopener">最差工况反馈页 ↗</a> 运行自动优化。</p>${btn('vtsample','导入随包多工况实测','grid','tint')}<h3>运行自己的任务</h3><p>完整解压后运行 <b>start-native.cmd</b>，再打开 <a href="http://127.0.0.1:15736/" target="_blank" rel="noopener">本机优化页面 ↗</a>。可读图、复制改参，或在兼容的放大器上多轮优化。需要本机 EDA 及许可。</p>
 <div class="actions">${btn('nativefile','导入优化或多工况 JSON','plus','tint')}</div>
 ${hint('用本机任务导出的 JSON 或下方随包记录新建独立项目。导入时检查结果摘要并重新计算各项门限。原始波形请在任务目录另行复核。')}`,'从随包实测创建项目',()=>importNative(NATIVE_SAMPLE))
}
function driveLab(){
 C.ensure(!team,'练习项目仅在单机工作区创建');
 dialog('预算选型练习',`<div class="batchIntro"><b>1 V 阶跃 · 100 nF / 200 nF</b><p>在 100 µs 时尽量提高输出电压，同时控制电压源提供的峰值电流。以下限值仅用于教学。</p></div>
 <p>模块要求　输出 ≥ 0.60 V，峰值电流 ≤ 4.5 mA。<br>本批分配　峰值电流 ≤ 3 mA。</p>
 <p>先用内置 ngspice 运行 1 kΩ 和 500 Ω 两轮基线。完成后在「设计决策 → 批量对照」核对预填的六个候选。</p>
 ${hint('创建独立的本地教学项目，保留已有项目。电流取 0 至 100 µs 内供电方向的峰值。')}
 <details><summary>查看计划、网表和测量定义</summary><pre class="rawText">${esc(JSON.stringify(B.inspect(DRIVE_FLOW).plan,null,2))}</pre></details>`,'建立练习项目',async()=>{
  const pid=rid(),draft=await B.draft(DRIVE_FLOW),log=[];
  let state=C.blank();
  const add=a=>{const e={user,time:new Date().toISOString(),a};state=C.apply(state,a,e);log.push(e)};
  add({kind:'create',pid,name:'RC 预算选型练习 · '+(workspace.projects.filter(x=>x.events[0].a.name.startsWith('RC 预算选型练习')).length+1),goal:'教学练习。在给定峰值电流预算下，提高 100 µs 时两档负载的最低输出电压。'});
  add({kind:'plan',plan:{...draft,name:'RC 驱动级',owner:user,basis:DRIVE_FLOW.description,deps:[],metrics:draft.metrics.map(x=>({...x,unit:x.key==='ipeak_ma'?'mA':'V'}))}});
  add({kind:'dispatch',id:'M1',binding:C.sig(state,state.mods[0]),owner:user,origin:draft.origin,flow:DRIVE_FLOW,confirm:true,uid:crypto.randomUUID().replaceAll('-',''),revision:'教学基线 · 1 kΩ → 500 Ω',body:'核对 100 µs 建立电压和供电峰值。'});
  saveLocal({stamp:rid(),current:pid,projects:[...workspace.projects,{id:pid,events:log}]});
  dlg.close();page='home';selected='M1';await load(pid);tab='decision';draw();tip('请点「本机运行」建立基线')
 })
}
const budgetLabel=g=>displayKey(g.key)+' '+(g.op==='>='?'≥ ':'≤ ')+g.bound+' '+g.unit;
function budgetValue(m,j,c,report){
 if(!c)return '<td>—</td>';
 const g=j.budget,mark=format(c.value)+' '+g.unit;
 return `<td data-label="${esc(displayKey(g.key))}" class="${c.pass?'':'loss'}">${report||!j.result?esc(mark):btn('trialproof',mark,'','reading',jobKey(m,j)+':'+c.id)}
 <small>${esc(c.case)} · ${c.pass?'余量 '+format(c.margin):'超出 '+format(-c.margin)}</small></td>`
}
function allocationPlot(m,jobs,bound){
 const g=jobs[0].budget,key=jobs[0].priority,base=m.runs[jobs[0].base-1];
 const {points,best,front}=D.frontier(jobs,bound),y0=D.worst(base,key),x0=D.auditBudget(base,g);
 const axis=(arr,a,b)=>{
  let lo=Math.min(...arr),hi=Math.max(...arr);if(lo===hi){lo-=Math.abs(lo)*0.1||1;hi+=Math.abs(hi)*0.1||1}
  const range=hi-lo;
  if(!Number.isFinite(range)||range<=0)return null;
  return v=>a+(b-a)*((v-lo)/range)
 };
 const x=axis([g.hard,g.bound,bound,x0.value,...points.map(t=>t.x.value)],77,607),y=axis([y0.value,...points.map(t=>t.y.value)],196,34);
 const name=n=>{const d=jobs.find(j=>j.n===n).decision;return d.extra?'联合 #'+n:paramLabel(d.parameter)+' '+d.value};
 const caption=best.length?best.map(t=>name(t.n)).join('、')+'　·　'+displayKey(key)+' '+format(best[0].y.value)+' '+y0.unit:'当前预算下没有合格候选';
 const summary=`<div class="allocResult"><b>${bound===g.bound?'冻结预算':'假设预算'}　${esc(budgetLabel({...g,bound}))}</b><p>${esc(caption)}</p><small>${points.filter(t=>t.ok).length} / ${jobs.length} 个候选满足条件 · ${front.length} 个帕累托最优候选</small></div>`;
 if(!x||!y)return summary;
 const bar=x(bound),lo=g.op==='<='?64:bar,hi=g.op==='<='?bar:624;
 const text=(cx,cy,s,anchor='middle',color='#536d68')=>`<text x="${cx}" y="${cy}" text-anchor="${anchor}" fill="${color}" font-size="12">${esc(s)}</text>`;
 const dot=(u,v,color,rad,title)=>`<circle cx="${u}" cy="${v}" r="${rad}" fill="${color}" stroke="#fff" stroke-width="1.6"><title>${esc(title)}</title></circle>`;
 const line=(x1,y1,x2,y2,c,d='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-dasharray="${d}"/>`;
 const ticks=(get,l,r,paint)=>{
  if(l===r)return paint(get(l),format(l));
  const raw=(r-l)/5,scale=10**Math.floor(Math.log10(raw));
  const step=scale*([1,2,2.5,5,10].find(t=>scale*t>=raw)||10);
  if(!Number.isFinite(step)||!step)return '';
  return Array.from({length:8},(_,i)=>(Math.ceil(l/step)+i)*step).filter(v=>v>=l&&v<=r).map(v=>paint(get(v),format(v))).join('')
 };
 const ys=points.map(t=>t.y.value).concat(y0.value),xs=points.map(t=>t.x.value).concat(x0.value,bound,g.hard,g.bound);
 return `${summary}<div class="plotScroll"><svg viewBox="0 0 660 257" width="100%" role="img" aria-label="最差工况下各候选的预算占用与优先指标">
 <rect x="${lo}" y="22" width="${hi-lo}" height="186" fill="#e6f5ee"/>
 ${text(64,14,displayKey(key)+' ('+y0.unit+')','start')}
 ${ticks(y,Math.min(...ys),Math.max(...ys),(cy,v)=>line(64,cy,624,cy,'#dce6e3')+text(58,cy+4,v,'end'))}
 ${ticks(x,Math.min(...xs),Math.max(...xs),(cx,v)=>text(cx,226,v))}
 ${line(64,208,624,208,'#9fb4ae')+line(bar,22,bar,208,'#087458','5 3')+text(340,249,displayKey(g.key)+' ('+g.unit+')')}
 ${dot(x(x0.value),y(y0.value),'#748782',5,'原设计')+text(x(x0.value)-8,y(y0.value)+4,'原设计','end')}
 ${points.map((t,i)=>{
  const color=t.blocked?'#b24b32':!t.ok?'#b27a21':front.includes(t)?'#076a55':'#637f9d',u=x(t.x.value),v=y(t.y.value);
  const title=name(t.n)+' · '+format(t.x.value)+' '+g.unit+' / '+format(t.y.value)+' '+y0.unit;
  return (best.includes(t)?`<circle cx="${u}" cy="${v}" r="10" fill="none" stroke="#076a55" stroke-width="1.6"/>`:'')+dot(u,v,color,6,title)+text(u,v+(i%2?21:-12),jobs[i].origin===DRIVE_HASH?jobs[i].decision.value+'Ω':'#'+t.n,'middle',color)
 }).join('')}</svg></div>
 <small>浅绿区符合试算预算。绿点为帕累托最优，蓝点为其他可行候选，金色超预算，红色未通过原检查或目标检验。圈出的候选在优先指标上领先。</small>`
}
function allocationPanel(m,jobs,report){
 const j=jobs[0],g=j.budget;
 if(!g)return '';
 const summary=`<p><b>本批预算　${esc(budgetLabel(g))}</b>　<span class="muted">模块门限 ${esc(budgetLabel({...g,bound:g.hard}))}</span></p>${hint('依据　'+g.reason)}`;
 if(jobs.some(x=>!x.result))return summary;
 return `<div class="allocation" data-key="${esc(jobKey(m,j))}">${summary}
 ${report?'':`<div class="allocationControls"><label>预算试算 (${unit(g)})<input aria-label="预算试算" type="number" step="any" name="probe" value="${g.bound}"></label>
 ${btn('probe','试算','','tint')+btn('hardprobe','只看原门限')+btn('resetprobe','恢复冻结值','','flat')}</div>
 ${hint('试算仅改变图中的筛选结果。下方表格和采用权限始终按冻结预算执行。')}`}
 <div class="allocPlot" aria-live="polite">${allocationPlot(m,jobs,g.bound)}</div>
 <details><summary>怎样理解最优候选</summary>${hint('分别取两个指标在全部工况下的最差值，最差工况可以不同。仅比较可行候选。如果没有其他候选在两项上都不差，且至少一项更好，该点就在帕累托前沿。原设计单独标出。比较只覆盖本批测试过的参数。')}</details></div>`
}
function probeBudget(el,key){
 const box=el.closest('.allocation'),{m,j}=getJob(box.dataset.key),input=box.querySelector('[name=probe]'),g=j.budget;
 if(key==='hardprobe')input.value=g.hard;
 if(key==='resetprobe')input.value=g.bound;
 const bound=input.valueAsNumber,plot=box.querySelector('.allocPlot');
 try{plot.innerHTML=allocationPlot(m,C.siblings(m,j),bound)}catch(e){plot.innerHTML=hint(e.message)}
}
function batchForm(m,a=null,history=[]){
 const {r,base,plan,demo,count}=D.source(C,p,m);
 const options=Object.entries(plan.domain).flatMap(([parameter,vs])=>vs.filter(v=>v!==base[parameter]).map(value=>({parameter,value})));
 C.ensure(options.length>=2,'当前计划不足两个不同的候选值，可改用单方案实验。');
 if(a)D.batch(C,p,m,a,history);
 const drive=DRIVE_HASH===m.plan.origin&&base.r_ohm===500&&r.cells[1]?.case==='C200'&&r.cells[1].key==='v100'&&r.cells[1].unit==='V'&&m.plan.metrics.some(x=>x.key==='ipeak_ma'&&x.unit==='mA');
 const initial=a?.proposals||(drive?[200,250,330,375,430,470].map(value=>({parameter:'r_ohm',value,target:'E2',estimate:+(1-Math.exp(-500/value)).toFixed(6),hypothesis:'按 1 V 阶跃和 200 nF 负载估算 100 µs 时的输出电压。',risk:'理想阶跃峰值电流约 '+format(1000/value)+' mA，需复查模块上限与本批预算。'})):demo?proposals.map(([,parameter,value,target,estimate,hypothesis,risk])=>({parameter,value,target,estimate,hypothesis,risk})):options.slice(0,2));
 const row=(q={})=>{
  const found=options.findIndex(x=>x.parameter===q.parameter&&x.value===q.value);
  return `<section class="batchEdit"><div class="split"><b>候选方案</b><button type="button" class="flat" data-drop>移除</button></div>
  <div class="batchFields">${select('参数变化','variant',options.map((x,i)=>[i,changeText({...x,base})]),found)}
  ${select('改善目标','goalId',r.cells.map(c=>[c.id,c.id+' · '+displayKey(c.key)+' / '+c.case+' · '+format(c.value)+' '+c.unit]),q.target)}
  ${field('预测值 · 原单位','forecast',q.estimate??'','','number')}</div>
  <div class="jointHost">${jointInputs(plan,base,q.parameter??options[0].parameter,q.extra)}</div><div class="cols">${area('实验假设','basisTrial',q.hypothesis||'','预期变化及依据',2)}${area('风险','riskTrial',q.risk||'','可能牺牲的指标',2)}</div></section>`
 };
 const keys=m.plan.metrics.map(x=>[x.key,displayKey(x.key)+' · '+limitText(x)]);
 function limitText(x){return (x.op==='>='?'≥ ':'≤ ')+format(x.limit)+' '+x.unit}
 dialog('批量对照 · '+m.plan.name,`<div class="batchIntro"><b>同一基线 R${m.runs.length}　·　${plan.singleChange===false?'可在每组展开联合参数':'每个方案仅改一项参数'}</b>
 ${hint((demo&&!a?'已填入三组教学假设。':'')+'可编辑 2 至 6 个候选。按所选指标在所有工况中的最小裕量比较，全部原门限仍然生效。')}</div>
 ${history.length?citePreview(a):''}
 <div class="batchFields">${field('批次名称','revision','R'+m.runs.length+' · '+(a?'AI 提案对照':demo?'重载性能取舍':'参数对照'))}
 ${select('优先比较指标','priority',keys,demo?'pm_deg':r.cells.find(c=>c.id===initial[0]?.target)?.key)}
 ${ownerField(m.plan.owner).replace('负责人','执行人')}</div>
 <div class="guardSetup"><b>系统预算 · 可选</b>
 ${hint('在原计划内为本批增加一项更严格的约束。按所有工况中的最差值检查，超出预算的候选无法采用。')}
 <div class="cols">${select('预算指标与原门限','guardKey',[['','不附加预算'],...keys],drive?'ipeak_ma':'')}
 ${field('批次限值 · 同方向、同单位','guardBound',drive?3:'','填写更严格的数值','number')}</div>
 ${field('预算依据','guardReason',drive?'教学假设 · 驱动级在本次系统分配中最多可提供 3 mA。':'','例如接口预算、功耗分配版本或复核要求')}</div>
 <div id="batchRows">${initial.map(row).join('')}</div>
 <div class="split"><button id="moreTrial" type="button" class="tint">＋ 添加候选</button><small id="batchCost"></small></div>
 <details><summary>核对本批共用的测试计划和网表</summary><pre class="rawText">${esc(JSON.stringify(plan,null,2))}</pre></details>
 ${check('verified','已核对候选、预测、风险与原始计划。完成整批对照后再决定是否采用。')}`,'冻结整批',async()=>{
  const proposals=all('#batchRows .batchEdit').map(el=>{
   const read=k=>el.querySelector('[name='+k+']').value.trim();
   C.ensure(read('forecast'),'请为每个候选填写预测值');
   return {...options[+read('variant')],...jointInput(el,base),target:read('goalId'),estimate:Number(read('forecast')),hypothesis:read('basisTrial'),risk:read('riskTrial')};
  });
  const ai={binding:a?.binding??D.token(C,p,m),...(history.length?{memoryRefs:a.memoryRefs}:{}),proposals};
  D.batch(C,p,m,ai,history);
  C.ensure($('[name=verified]').checked,'请核对后确认');
  const budget=val('guardKey')?{key:val('guardKey'),bound:$('[name=guardBound]').valueAsNumber,reason:val('guardReason')}:null;
  D.budget(m.plan,val('priority'),budget);
  await send({kind:'batch',id:m.id,ai,history,budget,owner:val('owner'),revision:val('revision'),priority:val('priority'),uids:proposals.map(()=>crypto.randomUUID().replaceAll('-','')),confirm:true});
  selected=m.id;tab='decision';draw()
 },true);
 const sync=()=>{
  const n=all('.batchEdit').length;
  $('#batchCost').textContent=n+' 个方案 · 共 '+n*count+' 次分析';
  $('#moreTrial').disabled=n>=Math.min(6,options.length);
  all('[data-drop]').forEach(b=>b.disabled=n<=2);
  $('[name=verified]').checked=false
 };
 const guardUpdate=()=>{
  const k=val('guardKey'),pl=m.plan.metrics.find(x=>x.key===k);
  $('[name=guardBound]').disabled=!k;$('[name=guardReason]').disabled=!k;
  if(k)$('[name=guardBound]').placeholder=(pl.op==='>='?'高于 ':'低于 ')+pl.limit+' '+pl.unit;
  $('[name=verified]').checked=false
 };
 $('[name=guardKey]').onchange=()=>{$('[name=guardBound]').value='';$('[name=guardReason]').value='';guardUpdate()};
 $('.guardSetup').oninput=guardUpdate;$('[name=priority]').onchange=guardUpdate;guardUpdate();
 const rows=$('#batchRows');
 rows.onclick=e=>{if(e.target.hasAttribute('data-drop')){e.target.closest('section').remove();sync()}};
 rows.oninput=sync;rows.onchange=e=>{if(e.target.name==='variant'){const host=e.target.closest('section').querySelector('.jointHost');host.innerHTML=jointInputs(plan,base,options[+e.target.value].parameter)}};
 $('#moreTrial').onclick=()=>{
  const used=all('#batchRows [name=variant]').map(x=>+x.value);
  rows.insertAdjacentHTML('beforeend',row(options.find((x,i)=>!used.includes(i))));sync();rows.lastElementChild.scrollIntoView({block:'nearest'})
 };
 sync()
}
function batchView(m,first,report=false){
 const jobs=C.siblings(m,first),key=first.priority,open=C.activeOrder(p,m),live=!report&&open?.group===first.group;
 const finished=jobs.filter(x=>x.result),ready=finished.length===jobs.length;
 const base=m.runs[first.base-1],old=D.worst(base,key),ranked=D.ranking(jobs,key),best=ranked[0]?.cell.margin;
 const available=live&&ready&&canPlan(m),waiting=states[m.id].waiting;
 const mayRun=live&&(canPlan(m)||open.owner===user&&writeAllowed());
 const pending=jobs.filter(x=>!x.result),cost=pending.reduce((s,j)=>s+j.count,0);
 const choice=jobs.find(j=>j.choice?.action==='adopt'),status=choice?'已采用 #'+choice.n:first.choice?'已保留原设计':first.cancel?'已撤回':C.orderStatus(p,m,first)==='版本过期'?'版本过期':ready?'待决策':'待运行';
 const label=displayKey(key),total=jobs.reduce((s,x)=>s+x.count,0);
 const top=ready&&ranked.length?ranked.filter(x=>x.cell.margin===best).map(x=>'#'+x.j.n).join('、'):'';
 const headline=ready?(top?top+' 的最差工况裕量在合格候选中最大'+(best<=old.margin?'，未超过原设计。':'。'):'没有满足全部条件的候选。'):'每个候选都从 R'+first.base+' 独立复验，整批完成后可作决定。';
 const row=j=>{
  const r=j.result,s=r?.score,c=r&&D.worst(r.rounds[1],key),d=j.decision,v=jobKey(m,j);
  const badge=!r?'待运行':s.blocks.length?'受限':ready&&c.margin===best?'裕量最大':'可比较';
  const metric=c?format(c.value)+' '+c.unit:'—';
  const change=c?format(c.margin-old.margin,true):'—';
  return `<tr><td><b>${esc(changeText(d))}</b><small>#${j.n}　${esc(displayKey(d.key)+' · '+d.case)}　预计 ${format(d.estimate)} ${unit(d)}</small></td>
  <td data-label="最差工况">${c&&!report?btn('trialproof',metric,'','reading',v+':'+c.id):esc(metric)}<small>${esc(c?.case||'')}</small></td>
  <td data-label="裕量变化 (${unit(old)})" class="${c&&c.margin<old.margin?'loss':c&&c.margin>old.margin?'gain':''}">${change}</td>
  ${first.budget?budgetValue(m,j,s?.allocation,report):''}<td data-label="通过项">${r?r.rounds[1].pass+'/'+r.rounds[1].total:'—'}<small>${s?s.worse.length+' 项裕量缩小':''}</small></td>
  <td>${s?.blocks.length?`<span class="loss">${esc(s.blocks.map(t=>j.budget&&t.startsWith('超出批次预算')?'超出预算 · '+s.allocation.case:t).join('，'))}</span>${s.failures.length?`<small class="loss">${esc(s.failures.slice(0,2).map(id=>{const x=r.rounds[1].cells.find(c=>c.id===id);return displayKey(x.key)+' · '+x.case+' '+format(x.value)+' '+x.unit}).join(' / '))}</small>`:''}`:`<span class="${ready&&c.margin===best?'gain':''}">${esc(badge)}</span>`}
  ${j.choice?`<small>${esc(C.orderStatus(p,m,j))}</small>`:j.cancel||status==='版本过期'?`<small>${esc(status)}</small>`:''}
  ${available&&!waiting.length&&!s.blocks.length?btn('adopt','采用 #'+j.n,'check','tint',v):''}</td></tr>`
 };
 return `<section class="batchBoard">
 <div class="split"><div><small>批量对照 #${first.group}　·　V${first.v} / R${first.base}　·　${esc(first.owner)}</small><h3>${esc(first.revision)}</h3></div><span class="badge ${ready?'done':'work'}">${esc(status)}</span></div>
 <div class="batchLead"><div><b>${esc(label)}　${limit(old)}</b><p>${esc(headline)}</p></div>
 <div><b>${finished.length} / ${jobs.length} 已复算</b><small>${total-cost} / ${total} 次分析</small></div></div>
 ${allocationPanel(m,jobs,report)}<div class="scroller"><table><thead><tr><th>设计方案</th><th>最差工况 · ${esc(label)}</th><th>裕量变化 (${unit(old)})</th>${first.budget?`<th>${esc(displayKey(first.budget.key))} (${unit(first.budget)})</th>`:''}<th>通过项</th><th>结论</th></tr></thead>
 <tbody><tr><td>原设计 R${first.base}</td><td data-label="最差工况">${format(old.value)} ${unit(old)}<small>${esc(old.case)}</small></td><td data-label="裕量变化">—</td>${first.budget?budgetValue(m,{...first,result:null},D.auditBudget(base,first.budget),true):''}<td data-label="通过项">${base.pass}/${base.total}</td><td>基线</td></tr>${jobs.map(row).join('')}</tbody></table></div>
 ${hint('按每个方案在所有工况中的最小裕量比较。裕量变化相对原设计，正值表示改善。'+(ready&&live&&waiting.length?'等待上游 '+waiting.join('、')+' 复核。':''))}
 ${first.choice?hint('决定 · '+first.choice.user+'　'+first.choice.reason):first.cancel?hint('撤回 · '+first.cancel.reason):''}
 ${live?`<div class="actions">${!ready?(mayRun?btn('runbatch',finished.length?'继续剩余 '+cost+' 次分析':'运行整批 · '+cost+' 次分析','wave','primary',jobKey(m,open))+btn('runone','只运行下一项','','',jobKey(m,open)):'')+(canPlan(m)?btn('cancelbatch','撤回整批','','flat',jobKey(m,open)):''):available?btn('retain','保留原设计','','',jobKey(m,open)):''}</div>
 <details class="batchMore"><summary>假设、风险与各方案原始证据</summary>${jobs.map(j=>trialResult(m,j)).join('')}</details>`:''}
 </section>`
}
function batchHistory(m,report=false){
 const groups=[...new Set(C.orders(m).map(j=>j.group).filter(Boolean))].reverse();
 return groups.filter(n=>report||n!==C.activeOrder(p,m)?.group).map(n=>{
  const j=C.orders(m).find(x=>x.group===n);
  const result=j.choice?.selected?'已采用 #'+j.choice.selected:C.orderStatus(p,m,j);
  return report?batchView(m,j,true):`<details class="batchPrevious"><summary>批量对照 #${n} · ${esc(j.revision)} · ${esc(result)}</summary>${batchView(m,j)}</details>`
 }).join('')
}
function runBatch(m,first,one){
 const rows=C.siblings(m,first).filter(j=>!j.result),list=one?rows.slice(0,1):rows;
 const count=list.reduce((s,x)=>s+x.count,0),ctrl=new AbortController(),pid=p.id;
 dialog('本机批量仿真',`<p>按顺序执行 ${list.length} 个候选，共 ${count} 次 ngspice 分析。每个方案复算后即保存。关闭可停止后续计算，当前未完成的方案下次从头运行。</p>
 <div id="runprogress">${btn('startbatch','开始仿真','wave','primary')}</div>`);
 const box=$('#runprogress'),alive=()=>pid===current&&dlg.open&&box.isConnected&&!ctrl.signal.aborted;
 const stop=()=>{if(!dlg.open||!box.isConnected){ctrl.abort();dlg.removeEventListener('close',stop)}};
 dlg.addEventListener('close',stop);
 $('[data-act=startbatch]').onclick=async()=>{
  let n=0;
  box.innerHTML='<progress value="0" max="'+count+'"></progress><p role="status"></p>';
  const status=box.querySelector('p'),bar=box.querySelector('progress');
  try{
   for(const ref of list){
    if(!alive()||!await checkAccess()||!alive())return;
    const mod=C.get(p,m.id),j=C.activeOrder(p,mod);
    C.ensure(j?.uid===ref.uid&&!j.result,'项目已更新，请刷新并核对待执行项');
    const data=await RelaySim.run(j,ctrl.signal,(i,total,label,name)=>{
     bar.value=n+i-1;status.textContent='#'+j.n+' · '+(n+i)+' / '+count+'　'+name+' · '+label
    });
    if(!alive()||!await checkAccess()||!alive())return;
    status.textContent='复算并保存 #'+j.n+' 的网表和日志…';
    await send({kind:'receive',id:m.id,n:j.n,file:jobName(m,j)+'.zip',data,confirm:true},true);
    n+=j.count;bar.value=n;
   }
   if(alive()){dlg.close();tip('已核验并保存 '+list.length+' 个方案，共 '+count+' 次分析')}
  }catch(e){if(alive()){status.textContent='已保存 '+n+' 次分析。其余方案尚未完成，请排查后继续。';error(e)}}
 }
}
function trialForm(m,a,source='外部提案',h=picked){
 if(a?.stop){dialog('建议暂停本轮实验',hint(String(a.stop).slice(0,1200)));return}
 const {decision:d,flow,count}=D.compile(C,p,m,a,h);
 const c=C.last(m).cells.find(x=>x.id===d.target);
 dialog(d.extra?'核对联合实验':'核对单变量实验',`<div class="notice"><div><b>${esc(changeText(d))}</b><p>${esc(d.case+' · '+displayKey(d.key)+'　'+format(d.before)+' → 预计 '+format(d.estimate)+' '+d.unit)}　门限 ${limit(c)}</p></div></div>
 <p>${esc(d.hypothesis)}</p>${hint('风险　'+d.risk)}
 ${h.length?citePreview(a):''}<div class="cols">${field('实验名称','revision',source+' · '+(d.extra?Object.entries({[d.parameter]:d.value,...d.extra}).map(([k,v])=>k+'='+v).join(' / ').slice(0,70):d.parameter+' = '+d.value))+ownerField(m.plan.owner).replace('负责人','执行人')}</div>
 <details><summary>核对固定条件、网表和提取方法</summary><pre class="rawText">${esc(JSON.stringify(B.inspect(flow).plan,null,2))}</pre></details>
 ${hint('沿用原测试计划，基线和候选共 '+count+' 次分析。冻结后可在本机运行或导出。')}
 ${check('verified','已核对参数、门限和固定条件，确认本轮所有变更与测试计划一致。')}`,'冻结实验',async()=>{
  C.ensure($('[name=verified]').checked,'请核对后确认');
  await send({kind:'experiment',id:m.id,uid:crypto.randomUUID().replaceAll('-',''),ai:a,history:h,owner:val('owner'),revision:val('revision'),confirm:true});
  tab='decision';draw()
 },true);
}
function manualTrial(m){
 const {r,base,plan}=D.source(C,p,m);
 const vars=Object.keys(base).filter(k=>plan.domain[k].length>1);
 C.ensure(vars.length,'计划没有可变参数');
 dialog('自定义实验 · '+m.plan.name,`<div class="cols">${select('改变参数','parameter',vars.map(k=>[k,k+' · 目前 '+base[k]]))}<div id="nextValues"></div></div>
 <div id="jointForm"></div>${select('希望改善的工况与指标','target',r.cells.map(c=>[c.id,c.id+'　'+c.case+' / '+displayKey(c.key)+'　当前 '+format(c.value)+' '+c.unit]))}
 ${field('预期读数 · 使用原单位','estimate','','填入一个数值','number')+area('实验假设','hypothesis','','预计如何改善目标，依据是什么？',2)+area('风险与否决条件','risk','','哪些指标可能退化？',2)}`,'核对方案',()=>{
  C.ensure(val('estimate').trim(),'请填写预测读数');
  trialForm(m,{binding:D.token(C,p,m),...jointInput(dlg,base),parameter:val('parameter'),value:Number(val('value')),target:val('target'),estimate:Number(val('estimate')),hypothesis:val('hypothesis'),risk:val('risk')},'人工提案',[])
 });
 const sync=()=>{const k=val('parameter');$('#jointForm').innerHTML=jointInputs(plan,base,k);$('#nextValues').innerHTML=select('候选值','value',plan.domain[k].filter(x=>x!==base[k]).map(x=>[x,x]))};
 $('[name=parameter]').onchange=sync;sync()
}
function finishTrial(m,j,action){
 const adopt=action==='adopt';
 dialog(adopt?'采用候选并重新提交复核':'保留原设计',(j.group?hint(adopt?'采用 #'+j.n+' · '+changeText(j.decision)+'。同批其他候选只保留实验记录。':'本批所有候选都将保留在历史中。'):'')+hint(adopt?'基线和候选将进入运行记录。现有复核重新打开，依赖本模块的下游需重测。':'保留原测量、复核和下游状态。候选、预测误差及日志仍可追溯。')+
 area('决策理由','reason','','说明本次性能取舍和适用范围',3)+(adopt?check('verified','已核对基线一致性、全部读数、风险及下游影响。'):''),'记录决定',async()=>{
  await send({kind:'decide',id:m.id,n:j.n,action,reason:val('reason'),confirm:!!$('[name=verified]')?.checked});
  selected=m.id;page='home';tab='decision';draw()
 });
}
function runDialog(m,j){
 C.ensure(C.activeOrder(p,m)===j&&!j.result,'请刷新实验状态');
 const ctrl=new AbortController(),pid=current;
 dialog('本机运行 · '+j.revision,`<div class="notice"><div><b>ngspice 46　·　${j.count} 次分析</b><p>使用内置浏览器仿真器，按冻结的工况依次生成网表、运行并复算。关闭本窗口可停止尚未完成的仿真。</p></div></div>
 ${hint(j.decision?'结果写入实验记录，正式版本等你决定。':'这张普通验证单会保存两轮结果并要求下游重测。')}
 <details><summary>查看测试计划</summary><pre class="rawText">${esc(JSON.stringify(B.inspect(j.flow).plan,null,2))}</pre></details>
 <div id="runprogress">${btn('startlocal','开始仿真','wave','primary')}</div>`);
 const box=$('#runprogress');
 const stop=()=>{if(!dlg.open||!box.isConnected){ctrl.abort();dlg.removeEventListener('close',stop)}};
 dlg.addEventListener('close',stop);
 $('#modal [data-act=startlocal]').onclick=async()=>{
  try{
   box.innerHTML='<progress max="'+j.count+'" value="0"></progress><p>准备本机仿真器…</p>';
   const data=await RelaySim.run(j,ctrl.signal,(i,total,label,name)=>{
    box.querySelector('progress').value=i-1;box.querySelector('p').textContent=i+' / '+total+'　'+name+' · '+label
   });
   ctrl.signal.throwIfAborted();
   if(pid!==current||!dlg.open||!box.isConnected||!await checkAccess()||ctrl.signal.aborted||!dlg.open||!box.isConnected)return;
   C.ensure(C.activeOrder(p,C.get(p,m.id))?.uid===j.uid,'项目已更新，未保存结果');
   box.innerHTML=hint('正在复算并保存两轮证据…');
   await send({kind:'receive',id:m.id,n:j.n,file:jobName(m,j)+'.zip',data,confirm:true});
   selected=m.id;page='home';tab=j.decision||j.origin===DRIVE_HASH?'decision':'orders';draw()
  }catch(e){if(!ctrl.signal.aborted){box.innerHTML=hint('本轮未完成。可关闭后重试，或导出工作流执行。');error(e)}}
 };
}
function jobCard(m,j){
 if(j.group&&C.activeOrder(p,m)?.group===j.group)return batchView(m,j);
 if(j.decision)return trialResult(m,j);
 const st=C.orderStatus(p,m,j),v=jobKey(m,j),open=st==='待回传',r=j.receipt;
 return `<div class="orderBox"><div class="split"><div><div class="line"><b>#${j.n}　${esc(m.plan.name)} · ${esc(j.revision)}</b><span class="badge ${open?'work':r?'ready':'stale'}">${st}</span></div>
 <p>${esc(j.body)}</p><small>${esc(j.user)} 下发给 ${esc(j.owner)}　·　V${j.v}　·　${when(j.time)}　·　${j.count} 次分析</small></div>
 <div class="actions">${open?btn('jobfile','下载工作流','download','',v)+(canPlan(m)||j.owner===user?(RelaySim.supported(j)?btn('localrun','本机运行','wave','primary',v):'')+btn('receive','回传 ZIP','folder','tint',v):'')+(canPlan(m)?btn('withdraw','撤回','','flat',v):''):r?btn('jobzip','原始 ZIP','download','',v)+btn('jobview','查看两轮','grid','tint',v):''}</div></div>
 ${r?`<div class="jobResult"><b>R${r.first} → R${r.first+1}　${r.passes.join(' / '+r.total+' → ')} / ${r.total} 项通过</b><span>${r.count} 份日志已复算 · ${esc(r.user)} 回传于 ${when(r.time)}</span></div>`:j.cancel?hint(j.cancel.user+' 撤回 · '+j.cancel.reason):open?hint('在 ChipSkills 中导入下载的 JSON，运行完整工作流，点「导出记录」，将 ZIP 原样带回。'):hint('规格或上游已变化，请重新核对后下发。')}
 <details><summary>${esc(j.flow.title)} · 查看绑定信息</summary>${hint(j.binding+'　/　'+j.uid)}${hint('计划 SHA-256　'+j.origin)}</details></div>`;
}
function jobPanel(m){
 const open=C.activeOrder(p,m),jobs=C.orders(m).filter(j=>!open?.group||j.group!==open.group||j===open).reverse();
 return `<div class="pad jobs"><div class="split"><div><h3>ChipSkills 验证单</h3><p class="muted">把冻结规格交给工程师执行，回传两轮读数、网表与日志。</p></div>
 ${!open&&canPlan(m)?btn('dispatch','下发验证单','plus','primary'):''}</div>
 ${jobs.map(j=>jobCard(m,j)).join('')||`<div class="jobSteps">${[['01','核对工作流','选择 ChipSkills 对照实验 JSON，匹配工况、门限和计划摘要。'],['02','执行两轮仿真','执行人下载专属 JSON，导入 ChipSkills 并运行，导出记录 ZIP。'],['03','回传与复核','核对网表，从日志复算每个指标，同时归档基线与复测。']].map(([n,t,d])=>`<div><small>${n}</small><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>`}
 ${!m.plan.origin?hint('本模块尚未绑定计划。请在「编辑规格」中选择「从工作流读取」，补齐单位并冻结。'):''}</div>`;
}
async function readWorkflow(){
 const f=await upload('.json');if(!f)return;
 const w=JSON.parse(f.raw.replace(/^\uFEFF/,''));
 return w.flow||w;
}
function dispatchForm(m){
 if(!m.plan.origin){
  dialog('先绑定 ChipSkills 计划',hint('使用工作流中的工况和指标起草规格，核对与原计划的差异、单位和影响范围后冻结。'),'编辑规格',()=>planForm(m));return
 }
 let src=null;
 const old=C.orders(m).findLast(j=>j.origin===m.plan.origin);
 dialog('下发验证单 · '+m.plan.name,`<div class="actions">${btn('chooseflow','选择工作流 JSON','folder','tint')+((p.demo&&m.id==='M2')?btn('exampleflow','使用教学工作流','','flat'):'')+(old?btn('reuseflow','沿用上次工作流','','flat'):'')}</div>
 <div id="flowStatus">${hint('选择 ChipSkills 1.0 导出的原始对照工作流。已下发的 JSON 只用于本次执行。')}</div>
 <div class="cols">${ownerField(m.plan.owner).replace('负责人','执行人')+field('设计与运行版本','revision','','如 AMP-C / run-03')}</div>
 ${area('验证要求','body',m.tasks.findLast(t=>!t.resolution)?.body||'','说明设计变更和需要重点核对的工况',2)}
 ${hint('工作流可能包含网表、模型、Skill 和附件。团队成员可读取工作流及回传包。下发后暂停本模块的普通导入与审批。')}
 ${check('verified','已核对规格、单位、测试台、设计版本及分享范围。')}`,'确认下发并下载',async()=>{
  C.ensure(src,'请先选择匹配的 ChipSkills 工作流');C.ensure($('[name=verified]').checked,'请核对后勾选确认');
  const a={kind:'dispatch',id:m.id,uid:crypto.randomUUID().replaceAll('-',''),binding:C.sig(p,m),owner:val('owner'),revision:val('revision'),body:val('body'),confirm:true,...src};
  await send(a);selected=m.id;page='home';tab='orders';draw();
  await act('jobfile',jobKey(mod(),C.orders(mod()).at(-1)))
 },true);
 async function choose(flow){
  if(!flow)return;
  src=null;$('#flowStatus').innerHTML='';$('#err').textContent='';$('[name=verified]').checked=false;
  const {origin}=await B.draft(flow),{plan,count}=B.match(m.plan,flow,origin);
  $('#flowStatus').innerHTML=`<div class="notice"><div><b>${esc(flow.title)} · 规格 V${m.v} 匹配</b><p>${plan.cases.length} 个工况 × ${plan.analyses.length} 种分析 × 2 轮，共 ${count} 次分析。每轮 ${m.plan.metrics.length*m.plan.cases.length} 项检查。</p>
  <small>${esc(m.plan.metrics.map(k=>k.key+' ('+k.unit+')').join(' · '))}</small></div></div>
  <details><summary>检查工况、网表、公式与门限</summary><pre class="rawText">${esc(JSON.stringify(plan,null,2))}</pre></details>`;
  src={flow,origin}
 }
 $('#modal [data-act=chooseflow]').onclick=()=>readWorkflow().then(choose).catch(error);
 const example=$('#modal [data-act=exampleflow]'),reuse=$('#modal [data-act=reuseflow]');
 if(example)example.onclick=()=>choose(TEACHING_FLOW).catch(error);
 if(reuse)reuse.onclick=()=>choose(old.flow).catch(error);
}
function receiveForm(m,j){
 let receipt=null;
 dialog('回传验证单 #'+j.n+' · '+m.plan.name,`<div class="split"><div><h3>${esc(j.revision)} · V${j.v}</h3>${hint(j.body)}</div>${btn('pickzip','选择记录 ZIP','folder','tint')}</div>
 <div id="zipstatus">${hint('请直接选择 ChipSkills「导出记录」生成的 ZIP，最大 3 MB。读取不会启动仿真。')}</div>
 ${hint(j.decision?'结果仅进入实验记录，采用候选后才更新正式设计。':'确认后两轮记录一并保存。旧记录保留，下游将需要复测。原包可能包含设计文件与 Skill 交接内容。')}
 ${check('verified','已确认本次运行的来源、版本与分享范围，保留两轮全部结果。')}`,'保存两轮结果',async()=>{
  C.ensure(receipt,'请先选择并核对有效的 ZIP');C.ensure($('[name=verified]').checked,'请核对结果后勾选确认');
  await send(receipt);selected=m.id;page='home';tab=j.decision?'decision':'orders';draw()
 },true);
 $('#modal [data-act=pickzip]').onclick=async()=>{
  try{
   const f=await upload('.zip',true);if(!f)return;
   receipt=null;$('#zipstatus').innerHTML='';$('#err').textContent='';$('[name=verified]').checked=false;
   const data=f.raw,{rounds,count,runAt}=C.receipt(p,m,j,data);
   $('#zipstatus').innerHTML=`<div class="notice"><div><b>${count} 份网表与日志已核对 · 两轮数据完整</b>${hint(f.file+' · 包内时间 '+runAt)}</div></div>
   <div class="roundCards">${rounds.map(r=>`<div><small>${esc(r.round)}</small><h2 class="${r.pass===r.total?'gain':'loss'}">${r.pass} / ${r.total} 项通过</h2>${hint(Object.entries(r.params).map(([k,v])=>k+' = '+v).join('　'))}</div>`).join('')}</div>
   ${rounds.map(r=>`<details><summary>${esc(r.round)} · 查看矩阵</summary>${matrix(m,r,true)}</details>`).join('')}
   ${rounds.flatMap(r=>r.cells.filter(c=>c.error).map(c=>`<p class="loss">${esc(r.round+' · '+c.case+' / '+displayKey(c.key)+'　'+format(c.value)+' '+c.unit+'　'+c.error)}</p>`)).join('')}`;
   receipt={kind:'receive',id:m.id,n:j.n,file:f.file,data,confirm:true}
  }catch(e){receipt=null;$('#zipstatus').innerHTML='';error(e)}
 }
}
function jobProof(m,r,c){
 if(!r.order)return '';
 const j=C.orders(m).find(t=>t.n===r.order);
 const raw=B.unpack(jobData(j)).record.raw;
 return `<h3>验证单 #${j.n} · 本轮原始证据</h3>${c.source.split(' / ').map(s=>{const v=raw[Number(s)-1];return `<details><summary>raw/${esc(s)} · 网表与日志</summary><pre class="rawText">${esc(v.input+'\n'+v.log)}</pre></details>`}).join('')}${btn('jobzip','下载本次原包','download','',jobKey(m,j))}`;
}
const K=RelayMemory;
let library=[],picked=[],maxCards=16;
function localSource(pid){
 const q=workspace.projects.find(x=>x.id===pid);return q?replay(q.events):null
}
async function sourceProject(pid){return team?replay((await api('read',{pid})).events):localSource(pid)}
const libraryData=async()=>team?(await api('memory',{pid:current})).cards:(()=>{const all=workspace.projects.map(x=>localSource(x.id));return K.usages(all.flatMap(x=>K.catalog(C,x)),all)})();
function citeStatus(x,records){
 const c=records.find(k=>k.key===x.key);
 if(!c)return records.some(k=>k.pid===x.pid)||projects.some(y=>y.pid===x.pid)?'来源已更新':'来源未载入';
 if(c.obsolete)return '来源已失效';
 return JSON.stringify(K.excerpt(c))===JSON.stringify(x)?'与来源一致':'来源已更新';
}
const citeLabel=x=>(x.demo?'教学 · ':'')+x.project+' / '+x.module+' · V'+x.v+' · R'+x.index+(x.follow?' → R'+x.follow.index:'');
function citePreview(a){
 const used=K.citations(a,picked);
 return picked.length?`<div class="citepreview"><b>本次引用　${used.length} 条</b>${used.map(x=>`<p>${esc(citeLabel(x))} · ${esc(x.status)}</p><small>${esc(x.key+'　'+x.rule)}</small>`).join('')||hint('回复未声明采用历史依据。')}${hint('请核对原文、适用边界和当前判据。编号校验无法判断推理是否正确。')}</div>`:'';
}
function citationsView(records,reportMode=false){
 if(!p.citations?.length)return limitedNotice();
 return limitedNotice()+`<div class="citepreview"><h3>本项目采用的历史依据</h3>${p.citations.slice().reverse().flatMap(c=>c.items.map(x=>{
  const now=citeStatus(x,records);
  return `<details data-citation="${c.seq}" ${reportMode?'open':''}><summary>${c.kind==='cite'?'跨项目参考':c.kind==='outline'?'模块规划':c.kind==='batch'?'批量对照':c.kind==='experiment'?'设计实验':'复测任务'} #${c.seq}　${esc(citeLabel(x))}　<span class="${now==='与来源一致'?'gain':'loss'}">${now}</span></summary>
  ${c.reason?hint("本项目引用理由与待复验条件 · "+c.reason):""}<p>${esc(x.rule)}</p><p>${esc(x.scope)}</p>${x.samples.map(t=>hint(K.factText(t))).join('')}${hint(x.key+' · 引用时 '+x.status+' · '+x.binding)}
  ${!reportMode&&now==='与来源一致'?btn('memproof','核对来源','grid','',x.key):''}</details>`
 })).join('')}${hint('保留采用时的摘录。来源变化后，请重新核对引用条件和设计结论。')}</div>`;
}
const memoryBox=()=>`<div id="memory" class="memory"><div class="split"><div><h3>${withPicker()?'相关历史依据':'跨项目检索'}</h3>
 <small>${withPicker()?'按模块、指标和工况匹配。仅将勾选的摘录加入请求。':'检索归档经验、异常工况和已完成复核的记录。'}</small></div>
 <div class="line"><b id="memCount"></b>${btn('reloadmem','刷新','refresh','flat')}</div></div>
 <div class="memTools"><input type="search" id="memSearch" placeholder="搜索项目、模块、测量项或关键词" aria-label="检索经验"><select id="memType" aria-label="记录类型"><option value="">全部类型</option><option value="study">实验取舍</option><option value="note">设计经验</option><option value="failure">异常记录</option><option value="review">复核记录</option></select>
 <select id="memRange" aria-label="检索范围"><option value="">${withPicker()?'相关推荐':'所有项目'}</option><option value="other">仅其他项目</option><option value="all">${withPicker()?'所有可用记录':'仅本项目'}</option><option value="peer">仅独立复核</option>${withPicker()?'':'<option value="stale">仅失效记录</option>'}</select></div>
 <div id="memPicked"></div><div id="matches">${hint('正在读取项目记录…')}</div><div id="cited"></div></div>`;
function memoryCard({x,reasons,changes},ai){
 const selected=picked.some(h=>h.key===x.key);
 const status=x.obsolete?'stale':x.status==='证据已复核'?'done':x.kind==='failure'?'work':'ready';
 const fd=x.follow,stat='R'+x.index+'　'+x.pass+'/'+x.total+(fd?'　→　R'+fd.index+'　'+fd.pass+'/'+fd.total:'');
 return `<div class="memRow ${selected?'memChosen':''}">
 <div class="memMain"><div class="line"><b class="memKind ${x.kind}">${K.title[x.kind]}</b><strong>${esc(x.module)}</strong><span class="badge ${status}">${esc(x.status)}</span>
 <small>${esc((x.demo?'教学 · ':'')+x.project+'　/　V'+x.v+'　/　'+stat)}</small></div>
 <p>${esc(x.rule)}</p>${!ai?`<small class="memScope">${esc(x.scope)}</small>`:''}
 ${!ai?hint('跨项目引用 '+(x.uses||[]).length+' 次'+((x.uses||[]).length?' · '+x.uses.map(u=>u.name+' #'+u.seq).join('、'):'')):''}
  ${!ai&&!x.obsolete&&x.pid!==current&&(!team||writeAllowed())&&!p.citations?.some(c=>c.kind==='cite'&&c.items.some(h=>h.key===x.key))?btn('cite','引用到本项目','book','tint',x.key):''}
  ${!x.obsolete&&x.pid!==current?hint(changes.length?'条件不同，需重新验证':reasons.length?'相关经验 · 核实适用条件后再引用':'仅供查阅，未发现明确匹配'):''}
  ${ai&&reasons.length?`<div class="matchreasons">${reasons.map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:''}
 ${changes.length?`<p class="loss">${esc(changes.slice(0,3).join(' · '))}</p>`:''}</div>
 <div class="actions">${btn('memproof','核对依据','grid','flat',x.key)}
 ${ai?`<label class="check"><input type="checkbox" data-memory="${esc(x.key)}" ${selected?'checked':''}>加入请求</label>`:btn('memmd','导出','download','',x.key)}</div></div>`;
}
function paintLibrary(){
 if(!$('#memory'))return;
 const ai=withPicker(),kind=$('#memType').value,scope=$('#memRange').value,q=$('#memSearch').value;
 const filtered=library.filter(x=>(!ai||!x.obsolete)&&(!kind||x.kind===kind)&&
  (scope==='peer'?x.status==='证据已复核':scope==='other'?x.pid!==current:scope==='all'&&!ai?x.pid===current:scope==='stale'?x.obsolete:true));
 const results=K.rank(filtered,p,mod(),q,ai&&!scope&&!q.trim());
 $('#memCount').textContent=ai?'已选 '+picked.length+' / 3':results.length+' 条记录';
 $('#memPicked').innerHTML=picked.map(x=>btn('unpick',x.module+' · R'+x.index+' ×','','tint',x.key)).join('');
 $('#matches').innerHTML=results.slice(0,maxCards).map(r=>memoryCard(r,ai)).join('')+(results.length>maxCards?btn('moremem','显示更多 · 余 '+(results.length-maxCards)+' 条','','flat'):'')||
 hint(ai?'暂无匹配的历史依据，可切换到「所有可用记录」或直接继续。':'没有匹配记录。模块完成复核或自检后可以归档经验。');
 $('#cited').innerHTML=ai?'':citationsView(library);
}
function updatePrompt(){
 const box=$('#prompt');if(!box)return;
 const m=mod();box.value=isDecision()?($('[name=askBatch]')?.checked?D.batchPrompt:D.prompt)(C,p,m,picked):m?C.reviewPrompt(p,m,picked):C.outlinePrompt(p,picked);
 if($('#answer').value.trim())tip('历史依据已变化，请更新回复及绑定编号');
}
async function refreshLibrary(){
 const box=$('#memory');if(!box)return;
 const cards=await libraryData();if(!box.isConnected)return;
 library=cards;
 const n=picked.length;picked=picked.filter(x=>citeStatus(x,library)==='与来源一致');
 if(n!==picked.length){updatePrompt();tip('已移除失效的历史依据，请重新核对请求')}
 paintLibrary()
}
async function checkPicked(){
 if(!picked.length)return;
 const records=await libraryData();
 if(!team&&!inMemory)C.ensure(JSON.parse(localStorage.getItem(localDB)||'{}').stamp===workspace.stamp,'其他标签页已有更新，请刷新后重试');
 K.verify(picked,id=>records.filter(x=>x.pid===id));
}
async function memoryProof(key,download=false){
 const prev=library.find(x=>x.key===key);C.ensure(prev,'请刷新经验库');
 const source=await sourceProject(prev.pid),item=K.catalog(C,source).find(k=>k.key===key);
 C.ensure(item&&JSON.stringify(item)===JSON.stringify((({uses,...card})=>card)(prev)),'来源已变化，请刷新经验库');
 const m=C.get(source,item.mid),runs=[m.runs[item.index-1]];
 if(item.follow)runs.push(m.runs[item.follow.index-1]);
 const review=item.review?'记录 #'+item.review.seq+' · '+item.review.user+' · '+item.review.comment:'该记录尚无通过的复核结论';
 if(download){
  const md=['# '+citeLabel(item),K.title[item.kind]+' · '+item.status,item.rule,'## 适用条件与测试依据',item.scope,'## 记录来源',key+' · '+item.binding,review,
   ...runs.flatMap(r=>['## '+r.revision,r.source+' · '+r.pass+'/'+r.total+' 项通过',...r.cells.map(c=>'- '+c.id+' · '+K.factText(c)+' · '+(c.error||'通过')+' · '+(c.source||'无来源'))])].join('\n\n');
  dl('ChipRelay-'+key+'.md',md,'text/markdown');return
 }
 dialog('历史依据 · '+item.module,`<div class="notice"><div><b>${esc(citeLabel(item))}</b><p>${esc(item.rule)}</p>${hint(item.scope)}</div></div>
 ${hint(item.status+' · '+review)}${hint(key+' · '+item.binding)}
 <h3>关键读数</h3>${item.samples.map(t=>`<p>${esc(t.id+' · '+K.factText(t))}</p>`).join('')}
 ${runs.map((r,i)=>`<details ${i===0?'open':''}><summary>R${i?item.follow.index:item.index} · ${esc(r.revision)} · ${r.pass}/${r.total} 项通过</summary>${hint(r.source+'　'+when(r.time))}${matrix(m,r,true)}</details>`).join('')}
 ${hint('历史测量不能替代当前项目验证。读数变化不能单独证明失效原因。')}
 <div class="actions">${btn('memmd','导出 Markdown','download','',key)+btn('memsource','打开来源项目','folder','',key)}</div>`,null,null,true);
}
function draw(){
 picked=[];library=[];maxCards=page==='ai'?3:16;
 states=C.statuses(p);const m=mod(),active=p.mods.filter(x=>C.activeOrder(p,x)).length+p.mods.filter(x=>states[x.id].code==='pending'&&!C.activeOrder(p,x)).length+p.mods.flatMap(x=>x.tasks.filter(t=>!t.resolution)).length;
 root.innerHTML=`<div class="layout"><aside>${logo}
 <button class="switch" data-act="projects"><span class="mark">${icon('folder')}</span><span>${esc(p.name||'选择项目')}</span>${icon('down')}</button>
 <div class="legend">工作空间</div><nav><button data-act="management">${icon('grid')}研发管理</button>${tabs.map(([id,t,i])=>`<button data-act="go" data-v="${id}" class="${id===page?'sel':''}">${icon(i,18)}${t}${id==='tasks'&&active?`<b>${active}</b>`:''}</button>`).join('')}</nav>
 <div class="legend mods">设计模块 ${p.id?btn('add','添加','plus','tiny'):''}</div>
 <div class="sidetree">${p.mods.map(x=>`<button data-act="focus" data-v="${x.id}" class="${x===m&&page==='home'?'current':''}"><i class="dot ${states[x.id].code}"></i><span>${esc(x.plan.name)}</span></button>`).join('')}</div>
 <div class="bottom">${btn('help','使用指南','help','flat')}${btn('account',team?user:'本地工作区','user','flat')}</div></aside>
 <div class="main"><header>${btn('projects','项目','folder','flat mobile')}<div class="trail">芯构工具箱<span>/</span><strong>${tabs.find(x=>x[0]===page)[1]}</strong></div>
 <div class="actions"><span class="saved">${icon('check',15)}${team?(projectRole?roleText[projectRole]:'团队空间')+' · '+esc(user):inMemory?'临时模式 · 请导出':'本地保存'}</span>${team&&current?btn('access','成员权限','user','tint'):''}${team?btn('refresh','刷新','refresh','flat'):''}${btn('create','新建项目','plus')}${p.id?btn('handoff','导出交接','share','primary'):''}</div></header>
 <main>${!p.id?onboard():page==='hub'?hubHome():page==='home'?home(m):other(m)}</main></div></div>`;
 if(team&&current){
  if(!writeAllowed()){
   for(const a of ['add','edit','task','close','receive','localrun','adopt','retain','manualtrial','checktrial','note','submit','import','dispatch','withdraw','model','outline','verifyai','sampleplan','sample'])all('button[data-act='+a+']').forEach(x=>x.remove());
   if($('#answer')){$('#answer').disabled=true;$('#answer').placeholder='当前角色可查看依据，需设计成员提交建议。'}
  }
  if(!reviewAllowed())all('[data-act=review]').forEach(x=>x.remove());
  if(m&&!canPlan(m))for(const a of ['edit','submit','import'])all('.details [data-act='+a+']').forEach(x=>x.remove());
  if(projectRole!=='owner')all('[data-act=close]').forEach(el=>{const [id,n]=el.dataset.v.split(':');if(C.get(p,id).tasks.find(x=>x.n===+n)?.owner!==user)el.remove()});
 }
 if($('#memory'))refreshLibrary().catch(error);
 if($('#startHints'))suggestAtStart($('#startHints')).catch(error);
}
function onboard(){return `<section class="welcome">${icon('map',40)}<h1>创建第一个设计项目</h1><p>定义验证目标，分配模块，接收结果并邀请同事独立复核。</p><div class="actions">${btn('create','新建项目','plus','primary')+btn('help','使用指南','help')+(team?btn('account','团队成员','user'):'')}</div></section>`}
function graph(){
 if(graphMode)return `<div class="graphlist">${p.mods.map(m=>`<button aria-pressed="${m===mod()}" data-act="focus" data-v="${m.id}">${icon(pickIcon(m))}<b>${esc(m.plan.name)}</b><span>上游　${esc(m.plan.deps.map(x=>C.get(p,x).plan.name).join('、')||'无')}</span>${status(m)}</button>`).join('')}</div>`;
 const layers=[],depth={};
 function d(m){return depth[m.id]??=(m.plan.deps.length?1+Math.max(...m.plan.deps.map(x=>d(C.get(p,x)))):0)}
 p.mods.forEach(m=>(layers[d(m)]??=[]).push(m));
 const h=Math.max(206,Math.max(...layers.map(x=>x.length))*94+26),w=Math.max(layers.length*223+(layers.length-1)*72+56,760);
 const coords={};layers.forEach((l,j)=>l.forEach((m,i)=>coords[m.id]=[layers.length===1?w/2:145+j*(w-290)/(layers.length-1),h/2+94*(i-(l.length-1)/2)]));
 let paths='';
 for(const m of p.mods)for(const dep of m.plan.deps){
 const [x0,y]=coords[dep],[x1,Y]=coords[m.id],x=x0+108,X=x1-109,mid=(x+X)/2;
 let line=`M${x} ${y} H${X}`;
 if(Y!==y){const s=Y>y?1:-1;line=`M${x} ${y} H${mid-10} Q${mid} ${y} ${mid} ${y+s*10} V${Y-s*10} Q${mid} ${Y} ${mid+10} ${Y} H${X}`}
 if(depth[m.id]-depth[dep]>1)line=`M${x} ${y}h18V7H${X-18}V${Y}H${X}`;
 const lit=mod()?.id===dep||m===mod();
 paths+=`<path d="${line}" stroke="${lit?'#188e74':'#9aaebb'}" stroke-width="1.65" fill="none" marker-end="url(#${lit?'arr2':'arr'})"/><circle cx="${x}" cy="${y}" r="3" fill="${lit?'#188e74':'#9aaebb'}"/>`
 }
 return `<div class="diagram"><div class="canvas" style="width:${w}px;height:${h}px"><svg class="wires" width="${w}" height="${h}"><defs>${['arr','arr2'].map((id,n)=>`<marker id="${id}" markerWidth="7" markerHeight="7" refX="5.7" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6Z" fill="${n?'#188e74':'#9aaebb'}"/></marker>`).join('')}</defs>${paths}</svg>
 ${p.mods.map(m=>`<button class="node ${m===mod()?'chosen':''}" style="left:${coords[m.id][0]}px;top:${coords[m.id][1]}px" data-act="focus" data-v="${m.id}" aria-pressed="${m===mod()}"><span class="glyph">${icon(pickIcon(m),20)}</span><div><b title="${esc(m.plan.name)}">${esc(m.plan.name)}</b><small>${esc(m.plan.owner)} · V${m.v}</small></div>${status(m)}</button>`).join('')}</div></div>`;
}

function matrix(m,r,staticMode=false){
 const pl=m.history[(r.v??m.v)-1].plan;
 return `<div class="scroller"><table><thead><tr><th>验证指标</th><th>验收要求</th>${pl.cases.map(c=>`<th>${esc(c)}</th>`).join('')}<th>最差裕量</th></tr></thead><tbody>${pl.metrics.map((k,i)=>{
 const row=r.cells.slice(i*pl.cases.length,(i+1)*pl.cases.length),worst=row.some(c=>c.margin===null)?null:Math.min(...row.map(c=>c.margin));
 return `<tr><td><b>${esc(displayKey(k.key))}</b></td><td>${limit(k)}</td>${row.map(c=>`<td><button title="${esc(c.id+' · '+(c.error||'通过')+' · '+c.source)}" class="reading ${c.error?'bad':''}" ${staticMode?'disabled':'data-act="cell" data-v="'+c.id+'"'}>${c.value==null?esc(c.error):format(c.value)}</button></td>`).join('')}<td class="${worst===null||worst<0?'loss':'gain'}">${format(worst,true)} ${unit(k)}</td></tr>`}).join('')}</tbody></table></div>`;
}
function reviewBtn(m){const s=states[m.id].code;
 if(C.activeOrder(p,m)?.decision)return page==='home'&&tab==='decision'?'':btn('openjob','查看设计实验','wave','primary',m.id);
 if(C.activeOrder(p,m))return btn('openjob','查看验证单','inbox','primary',m.id);
 return s==='pending'?btn('review',team?'复核提交':'查看与自检','check','primary',m.id):s==='ready'?btn('submit','提交复核','check','primary',m.id):s==='done'?btn('note','归档经验','book','primary',m.id):btn('import','导入结果','download','primary')
}
async function suggestAtStart(el){
 const records=await libraryData();if(!el.isConnected)return;
 const already=new Set((p.citations||[]).flatMap(c=>c.items.map(x=>x.key)));
 const hits=K.rank(records.filter(x=>x.pid!==current&&!already.has(x.key)),p,null,'',true).slice(0,3);
 if(!hits.length)return;
 library=records;
 el.innerHTML='<h3>推荐历史依据</h3>'+hint('依据项目目标中的指标与条件匹配。请核对差异，引用后仍需本项目复验。')+hits.map(x=>memoryCard(x,false)).join('');
 el.hidden=false
}
function home(m){
 const done=p.mods.filter(x=>states[x.id].code==='done').length;
 return `<div class="split title"><div><div class="line"><h1>${esc(p.name)}</h1>${p.demo?'<span class="demo">教学项目</span>':''}</div><p>${esc(p.goal)}</p>${team?'<a href="/#sos-'+esc(p.id)+'">SOS 版本库 · 核对工作区</a>':''}${p.sos?'<small>　归档基线 #'+p.sos.seq+' · '+esc(p.sos.server+'/'+p.sos.project)+' · '+esc(p.sos.digest.slice(0,12))+'</small>':''}</div><div class="actions">${btn('study','通用实验','wave','tint')+(!team?btn('native','原生优化','grid'):'')+btn('add','添加模块','plus')+btn('go','AI 设计助手','ai','tint','ai')}</div></div>
 ${!m?`<section id="startHints" class="panel" hidden></section><section class="welcome"><h2>从一份模块规格开始</h2><p>先定义工况、验收指标与责任人，再导入本项目的实测结果。也可以读取 ChipSkills 的 checks.csv 生成可编辑草案。</p>${btn('add','手动建立模块','plus')+' '+btn('go','让 AI 起草规划','ai','primary','ai')}</section>`:`<section class="panel architecture"><div class="split panelbar"><div class="line"><h3>模块依赖</h3><small>${done} / ${p.mods.length} 已${team?'复核':'自检'}</small></div><div class="line">${btn('toggle',graphMode?'依赖图':'列表',graphMode?'map':'list','flat')}</div></div>${graph()}</section>
 <section class="panel details"><div class="split modtop"><div><div class="line"><h2>${esc(m.plan.name)}</h2>${status(m)}</div><small>${esc(m.plan.owner)}　/　规格 V${m.v}　/　${esc(states[m.id].reason)}${m.sosSeq?`　/　SOS 变更 #${m.sosSeq}`:""}</small></div><div class="actions">
 ${btn('edit','编辑规格','edit')+(!C.activeOrder(p,m)&&['pending','ready','done'].includes(states[m.id].code)?btn('import','导入结果','download'):'')+reviewBtn(m)}</div></div>
 ${RelayHub.decision(m,states[m.id],canPlan(m))}<div class="tabrow">${[['matrix','验证矩阵'],['decision','设计决策'],['compare','版本对照'],['orders','ChipSkills 验证单'],['runs','运行记录'],['plan','规格与依赖'],['issue','复测任务']].map(([id,t])=>btn('tab',t,'',tab===id?'chosen':'',id)).join('')}</div>
 ${detail(m)}</section>${p.demo?hint('教学项目 · 前置放大器来自 ChipSkills 随包记录，其他模块为示意数据。联调结果需单独验证。'):''}`}`
}
function comparison(m){
 const cmp=C.compare(m,runNo<0?m.runs.length-1:runNo);
 if(!cmp||(runNo<0&&states[m.id].stale))return empty('需要同一规格、同一上游版本下的两轮结果。历史数据可从「运行记录」逐轮查看。');
 const {a,b,changes}=cmp;
 const cls=t=>['裕量缩小','新增超限'].includes(t)?'loss':['转为通过','裕量增加'].includes(t)?'gain':'muted';
 const count=s=>changes.filter(x=>x.direction===s).length;
 const rank=['新增超限','转为通过','裕量缩小','缺少有效值','裕量增加','不变'];
 return `<div class="pad"><div class="split"><b>${esc(a.revision)}　→　${esc(b.revision)}</b><div class="line"><span class="gain">${count('转为通过')} 项转为通过</span><span class="loss">${count('新增超限')} 项新增超限</span><span>${count('裕量缩小')} 项裕量缩小</span></div></div>
 ${hint((runNo<0?'依次比较最近两轮。':'验证单快照 · R'+runNo+' 与 R'+(runNo+1)+'，规格 V'+b.v+'。')+'差值为本轮减上轮，裕量的改善方向由指标上限或下限决定。点击实测值查看原始记录。')}</div>
 <div class="scroller"><table><thead><tr><th>验证指标</th><th>工况</th><th>上轮</th><th>本轮</th><th>差值</th><th>变化</th></tr></thead><tbody>
 ${changes.sort((a,b)=>rank.indexOf(a.direction)-rank.indexOf(b.direction)).map(c=>`<tr><td>${esc(displayKey(c.key))} · ${unit(c)}</td><td>${esc(c.case)}</td><td>${format(c.before)}</td><td>${btn('cell',format(c.value),'','reading',c.id)}</td><td>${format(c.delta,true)}</td><td class="${cls(c.direction)}">${esc(c.direction)}</td></tr>`).join('')}</tbody></table></div>`
}
function detail(m){
 if(tab==='decision')return decisionView(m);
 if(tab==='orders')return jobPanel(m);
 if(tab==='compare')return comparison(m);
 const r=runNo<0?C.last(m):m.runs[runNo];
 if(tab==='plan')return `<div class="pad"><p>${esc(m.plan.basis)}</p><p>直接上游　${esc(m.plan.deps.map(k=>C.get(p,k).plan.name).join('、')||'无')}</p><p>修改将影响　${esc(C.children(p,m.id).map(x=>x.plan.name).join('、')||'无下游模块')}</p>
 <div class="actions">${btn('template','结果模板','download')+btn('spec','导出规格','share')+btn('import','导入结果','plus')}</div>
 ${m.history.slice().reverse().map(h=>`<details><summary>V${m.history.indexOf(h)+1}　${esc(h.reason||'初始规格')} · ${esc(h.user)} / ${when(h.time)}</summary><p>${esc(h.plan.basis)}</p><p>${esc(h.plan.cases.join('、'))}</p>${h.plan.metrics.map(k=>`<p>${esc(k.key)}　${limit(k)}</p>`).join('')}${hint(h.plan.origin)}</details>`).join('')}</div>`;
 if(tab==='issue')return `<div class="pad">${btn('task','新建任务','plus','',m.id)}${taskRows([m])||empty('当前模块暂无任务')}</div>`;
 if(tab==='runs')return `<div class="pad">${m.runs.map((r,i)=>`<article><div><b>R${i+1}　${esc(r.revision)}</b><p>${esc(r.source)} · ${esc(r.round)} · ${esc(r.user)} · ${when(r.time)}</p><small>V${r.v} · ${r.pass}/${r.total} 项通过 · ${esc(r.binding)}</small></div><div class="actions">${btn('raw','原始 CSV','download','',i)+btn('runview','查看矩阵','grid','',i)}</div></article>`).reverse().join('')||empty('还没有验证记录')}</div>`;
 if(!r)return `<div class="pad">${hint('本版规格已冻结。按模板填写原始测量值，执行状态填 OK，并保留来源编号。')+btn('template','下载空白模板','download')}<p>${esc(m.plan.cases.join(' · '))}</p>${m.plan.metrics.map(k=>`<p>${esc(k.key)}　${limit(k)}</p>`).join('')}</div>`;
 const old=r!==C.last(m)||states[m.id].stale;
 return `<div class="split runbar"><div class="line"><b class="${old?'muted':r.pass===r.total?'gain':'loss'}">${old?'历史快照　':''}${r.pass} / ${r.total} 项通过</b><small>R${m.runs.indexOf(r)+1} · ${esc(r.revision)}</small></div><div class="line">${runNo!==-1?btn('tab','返回当前','arrow','flat','matrix'):btn('template','结果模板','download','flat')}${btn('task','分派任务','plus','flat',m.id)}</div></div>${matrix(m,r)}`;
}
function taskRows(ms){return ms.flatMap(m=>m.tasks.slice().reverse().map(t=>`<article><div><small>${esc(m.plan.name)} · #${t.n}　${esc(t.owner)}　${when(t.time)}　${t.ai?'AI 建议 · '+esc(t.ai.refs.join(', ')):''}</small><p><b>${esc(t.body)}</b></p>${t.ai?hint(t.ai.finding):''}${t.resolution?hint('已关闭 · '+t.closedBy+' · '+t.resolution):''}</div><div class="actions">${btn('focus','查看模块','','',m.id)}${t.resolution?'':btn('close','关闭任务','check','',m.id+':'+t.n)}</div></article>`)).join('')}
function other(m){
 const heading=tabs.find(x=>x[0]===page)[1];
 const head=`<div class="split title"><div><h1>${heading}</h1><p>${esc(p.name)} · 版本 ${p.version}</p></div>${btn('go','回到总览','map','','home')}</div>`;
 if(page==='log')return head+`<section class="panel pad">${p.log.slice().reverse().map(l=>`<article><span class="seq">${l.seq}</span><div><b>${esc(l.summary)}</b>　${esc(l.module)}<p>${esc(l.info)}</p><small>${esc(l.user)} · ${when(l.time)}</small></div></article>`).join('')}</section>`;
 if(page==='notes')return head+`<section class="panel pad">${memoryBox()}</section>`;
 if(page==='tasks')return head+`<section class="panel pad jobs"><h2>进行中的验证单与实验</h2>${p.mods.filter(x=>C.activeOrder(p,x)).map(x=>jobCard(x,C.activeOrder(p,x))).join('')||empty('到模块的「ChipSkills 验证单」下发工作流')}</section>`+`<section class="panel pad"><h2>等待复核</h2>${p.mods.filter(x=>states[x.id].code==='pending'&&!C.activeOrder(p,x)).map(x=>`<article><div><b>${esc(x.plan.name)}</b>　${esc(x.review.user)}<p>${esc(x.review.comment)}</p></div>${reviewBtn(x)}</article>`).join('')||empty('暂无待复核的提交')}</section><section class="panel pad"><h2>复测任务</h2>${taskRows(p.mods)||empty('暂无复测任务')}</section>`;
 if(!m)return head+`<section class="panel pad"><h2>从项目目标拆分模块</h2>
 <div class="notice">${icon('ai',22)}<div><b>${esc(p.goal)}</b><p>发送前请检查项目目标。AI 只起草方案。请在右侧修改 JSON，确认模块、上下游和验收条件后再建立规格。</p></div></div>
 ${memoryBox()}<div class="cols"><div><h3>1　规划请求</h3><textarea id="prompt" rows="13" readonly>${esc(C.outlinePrompt(p))}</textarea><div class="actions">${btn('copy','复制给 AI','share')+btn('promptdl','下载','','flat')+(model?btn('model','调用本机模型','ai','primary'):'')}</div></div>
 <div><h3>2　编辑规划</h3><textarea rows="13" id="answer" placeholder="粘贴助手返回的 JSON。这里也可以先载入教学格式示例。"></textarea><div class="actions">${btn('outline','预览规划','map','primary')+btn('sampleplan','载入教学示例','','flat')}</div></div></div>
 ${hint('先列出上游模块，后列出依赖方。新建后可逐个模块修改负责人。未经人工确认的指标不得用于项目验收。')}</section>`;
 const r=C.last(m),active=r&&!states[m.id].stale;
 return head+`<section class="panel pad"><div class="split"><div><h2>证据复核</h2><p>由 AI 找出异常或回归，经人工核对后生成复测任务。</p></div>${select('当前模块','aimod',p.mods.map(x=>[x.id,x.plan.name]),m.id)}</div>
 ${!active?empty('当前模块没有有效版本的测量记录，请先导入结果。'):`<div class="notice">${icon('ai',21)}<div><b>${model?'可连接本机模型 · '+esc(model):'与自己的 AI 助手交接'}</b><p>包含本模块的测试依据与数值，验证单还附两轮参数、变化和日志编号。发送前请核对数据授权。复制或调用由你发起，模型无法修改判定。</p></div></div>
 ${memoryBox()}<div class="cols"><div><h3>1　核对输入</h3><textarea readonly id="prompt" rows="12">${esc(C.reviewPrompt(p,m))}</textarea><div class="actions">${btn('copy','复制给 AI','share')+btn('promptdl','下载','','flat')+(model?btn('model','调用本机模型','ai','primary'):'')}</div></div>
 <div><h3>2　检查建议</h3><textarea id="answer" rows="12" placeholder="将 AI 返回的 JSON 粘贴到这里。系统会核对版本和每个证据编号。"></textarea><div class="actions">${btn('verifyai','检查并预览','check','primary')+btn('sample','填入规则示例','','flat')}</div></div></div>
 ${hint('「规则示例」仅按数据生成格式示例，不调用模型。验证引用后仍需人工确认判断是否正确。')}`}</section>`;
}

function metricLine(k={}){
 return `<div class="metric"><input aria-label="指标标识" placeholder="如 gain_db" value="${esc(k.key)}"><select aria-label="条件"><option value=">=">≥</option><option value="<=" ${k.op==='<='?'selected':''}>≤</option></select><input aria-label="限值" inputmode="decimal" placeholder="限值" value="${esc(k.limit)}"><input aria-label="单位" placeholder="单位" value="${esc(k.unit)}"><button data-act="remove" aria-label="移除此项">${icon('close')}</button></div>`;
}
function planForm(m){
 const spec=m?.plan||{cases:[],metrics:[{}],deps:[]};
 const affected=m?C.children(p,m.id):[];
 dialog(m?'变更模块规格':'添加设计模块',`<div class="cols">${field('模块名称','name',spec.name,'例如 前置放大器')+ownerField(spec.owner||user)}</div>
 ${area('设计与测试依据','basis',spec.basis,'设计阶段、网表版本、模型、测试台、测量定义与观察窗口')}
 <label>直接上游</label><div class="options">${p.mods.filter(x=>x!==m&&!affected.includes(x)).map(x=>`<label class="check"><input type="checkbox" name="dep" value="${x.id}" ${spec.deps.includes(x.id)?'checked':''}>${esc(x.plan.name)}</label>`).join('')||hint('无可选上游，作为独立输入模块。')}</div>
 <div class="split"><h3>验证计划</h3><div class="actions">${btn('flowdraft','从工作流读取','folder','tint')+btn('chipdraft','从 checks.csv 读取','download','flat')}</div></div>
 ${area('预期工况 · 每行一个','cases',spec.cases.join('\n'),'TT · 27 °C\nSS · 85 °C',2)}
 <div class="split"><label>指标、条件、限值与单位</label>${btn('plusmetric','增加指标','plus','flat')}</div>
 <div id="metrics">${spec.metrics.map(metricLine).join('')}</div>
 <details id="external" ${spec.origin?'open':''}><summary>ChipSkills 计划摘要（可选）</summary>${field('SHA-256','origin',spec.origin)}${hint('从文件提取的工况可能不完整。对照原计划补齐缺项，逐一确认单位、门限和技术依据。')}</details>
 ${m?area('变更理由','reason','','说明改动和需要重新验证的内容',2)+hint('保存会冻结新版本并保留历史数据。需重测：'+[m,...affected].map(x=>x.plan.name).join('、')):''}`,'冻结规格',async()=>{
 const specs={name:val('name'),owner:val('owner'),basis:val('basis'),origin:val('origin'),cases:val('cases').split('\n').map(x=>x.trim()).filter(Boolean),deps:all('[name=dep]:checked').map(x=>x.value),metrics:all('.metric').map(r=>{const [key,op,limit,unit]=[...r.querySelectorAll('input,select')].map(x=>x.value);return {key,op,limit,unit}})};
 const valid=C.plan(p,specs,m?.id);
 await send({kind:'plan',plan:valid,id:m?.id,reason:val('reason')})},true)
}
function importForm(m){
 let src=null;
 const dep=C.children(p,m.id);
 dialog('导入验证结果 · '+m.plan.name,`<div class="notice"><div><b>规格 V${m.v} · ${m.plan.cases.length*m.plan.metrics.length} 项预期检查</b><p>${esc(m.plan.basis)}</p></div></div><div class="actions">${btn('pickfile','选择 CSV','folder','tint')+btn('template','下载结果模板','download')+(p.demo&&m.id==='M2'?btn('samplecsv','载入随包示例','','flat'):'')}</div>
 ${hint('通用 CSV 需保留模板中的版本、工况、指标及单位，填写实测、执行状态 OK 和来源。checks.csv 按冻结的计划摘要核对。')}
 <div id="round"></div><div id="importSummary"></div>
 ${field('电路及运行版本','revision','','例如 amp-r4 / run-021')}
 ${check('confirm','已核对结果与本版网表、模型、测试台、测量方法及上游版本的对应关系。')}
 ${dep.length?hint('导入新一轮结果会使下游旧数据失效：'+dep.map(x=>x.plan.name).join('、')):''}`,'保存本轮结果',async()=>{
 C.ensure(src,'请先选择 CSV 文件');C.ensure($('[name=confirm]').checked,'请核对本次数据来源');
 await send({kind:'run',id:m.id,csv:src.raw,file:src.file,round:val('round'),revision:val('revision'),binding:C.sig(p,m),confirm:true})},true);
 const preview=()=>{
 $('#err').textContent='';$('#importSummary').innerHTML='';
 try{const r=C.grade(p,m,src.raw,val('round'));
 $('#importSummary').innerHTML=`<strong>${esc(src.file)}　${r.pass}/${r.total} 项通过</strong>`+matrix(m,r,true)+hint('异常或缺测会保留并阻止通过。'+(r.external?'此格式不含独立执行状态和单位，仅核对测量与判据。':''));
 }catch(e){error(e)}};
 async function read(sample){
  const f=sample?{raw:SEED,file:'checks.csv'}:await upload('.csv');if(!f)return;src=null;
  const rounds=C.rounds(f.raw);src=f;
  $('#round').innerHTML=rounds[0]?select('选择轮次','round',rounds.map(r=>[r,r]),rounds.at(-1)):'';
  if($('[name=round]'))$('[name=round]').onchange=preview;
  preview()
 }
 $('#modal [data-act=pickfile]').onclick=()=>read(false).catch(error);
 if($('#modal [data-act=samplecsv]'))$('#modal [data-act=samplecsv]').onclick=()=>read(true).catch(error);
}
function taskForm(m,ai){
 const r=C.last(m);
 dialog(ai?'核对证据并分派':'新建复测任务',`<h3>${esc(m.plan.name)} · V${m.v}</h3>
 ${ai?citePreview(ai)+`<p>${esc(ai.finding)}</p>${ai.refs.map(id=>{const c=r.cells.find(x=>x.id===id);return `<p class="notice">${esc(c.id+' · '+c.case+' / '+c.key+'　'+format(c.value)+' '+c.unit+'　'+(c.error||'通过'))}</p>`}).join('')}`:''}
 ${ownerField(m.plan.owner)+area('复测要求','body',ai?.action||'','写下要验证的假设、实验条件和验收方法',4)+hint('任务提交后需提供新一轮通过的结果才能关闭。当前复核将重新打开。')}`,'确认分派',()=>send({kind:'task',id:m.id,owner:val('owner'),body:val('body'),ai,...(ai&&picked.length?{history:picked}:{})}))
}
function cell(m,id){
 const r=runNo<0?C.last(m):m.runs[runNo],c=r.cells.find(x=>x.id===id);
 const rows=m.runs.filter(x=>x.binding===r.binding).map(x=>{const t=x.cells.find(y=>y.id===id);return `<article><div><b>${esc(x.revision)}</b><p>${esc(x.source)} · ${esc(t.source||'无读数来源')}</p></div><div><b>${format(t.value)} ${unit(t)}</b><p class="${t.error?'loss':'gain'}">${esc(t.error||'通过')} · 裕量 ${format(t.margin,true)}</p></div></article>`}).join('');
 dialog(displayKey(c.key)+' · '+c.case,`<div class="notice"><div><b>${id}　${esc(c.key)}　${limit(c)}</b><p>当前选中 R${m.runs.indexOf(r)+1} · ${format(c.value)} ${unit(c)} · ${esc(c.error||'通过')}</p></div></div><h3>同版结果对照</h3>${rows}${hint('绑定版本 '+r.binding)}${hint(m.history[r.v-1].plan.basis)}${jobProof(m,r,c)}${btn('raw','下载原始 CSV','download','',m.runs.indexOf(r))}`)
}
function report(records=[]){
 const data=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>项目交接 · ${esc(p.name)}</title><style>body{font:15px/1.7 system-ui,sans-serif;color:#1c3431;max-width:1100px;padding:32px;margin:auto;overflow-wrap:anywhere}article{border-top:2px solid #18836c;margin:28px 0}h1,h2{color:#075947}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:7px;border:1px solid #dce6e3}button{color:#23433c;background:none;border:0}.bad,.loss{color:#b52f26}tr{break-inside:avoid}.trialCard{padding:12px;border:1px solid #ccc;margin:10px 0}.trialStats{display:flex;gap:16px;flex-wrap:wrap;margin-block:12px}.trialStats strong{display:block}.scroller{overflow:auto}small{color:#5a706a}.trialCompare{padding:14px;background:#f5f9f7;margin:18px 0}.allocation{padding:12px;background:#f5faf7;margin-block:12px}.allocResult{margin-block:10px}.plotScroll{overflow:auto}.plotScroll svg{display:block;max-width:720px;min-width:520px;margin:auto}.batchBoard{border:1px solid #d5e3dc;margin-top:16px;padding:14px}.batchLead{background:#ecf6f1;padding:12px}.batchBoard small,.trialCompare small{display:block}.trialCompare td,.trialCompare th{white-space:nowrap}.gain{color:#096650}.verdict{color:#095c49}.blocked{color:#a0371b}summary{font-weight:bold;cursor:pointer}details{margin-block:10px}@media(max-width:620px){body{padding:12px}}@media print{.scroller{overflow:visible}table{font-size:10px}.trialCard{break-before:page}.trialCompare td,.trialCompare th{white-space:normal}}</style>
 <small>芯构 / ChipRelay　·　${team?'团队空间':'单机记录，仅供自检'}　·　${p.demo?'教学项目 · ':''}${new Date().toLocaleString('zh-CN')}</small><h1>${esc(p.name)}</h1><p>${esc(p.goal)}</p><p>按当前冻结计划复核，未覆盖项、模型准确性和整芯片签核需另行验证。</p>
 ${p.mods.map(m=>{const r=C.last(m),s=states[m.id];return `<article><h2>${esc(m.plan.name)} · V${m.v}　${esc(s.label)}</h2><p>负责人　${esc(m.plan.owner)}　上游　${esc(m.plan.deps.map(k=>C.get(p,k).plan.name).join(' / ')||'无')}</p><p>${esc(m.plan.basis)}</p><p>${esc(s.reason)}</p>${m.review?`<p>评审记录 · ${esc(m.review.user+' · '+m.review.comment)}</p>`:''}
 ${r&&!s.stale?`<p>${r.pass}/${r.total} 项通过 · ${esc(r.revision+' / '+r.source+' / '+r.round+' / '+r.binding)}</p>${matrix(m,r,true)}`:`<p>待验证　${esc(m.plan.cases.join('、'))}</p><p>${m.plan.metrics.map(k=>esc(k.key)+' '+limit(k)).join('，')}</p>`}
 ${batchHistory(m,true)}${trialComparison(m,true)}${C.orders(m).map(j=>j.decision?trialResult(m,j,true):`<p>验证单 #${j.n} · ${esc(C.orderStatus(p,m,j))} · ${esc(j.owner+' / '+j.revision+' / '+j.binding)} · ${esc(j.body)}${j.receipt?' · 已复算 '+j.count+' 份日志，逐轮通过 '+j.receipt.passes.map(x=>x+'/'+j.receipt.total).join(' → '):''}</p>`).join('')}
 ${m.tasks.map(t=>`<p>任务 #${t.n} · ${esc(t.owner)}　${esc(t.body)}　${esc(t.resolution||'尚未关闭')}</p>`).join('')}</article>`}).join('')}
 ${citationsView(records,true)}<h2>设计经验</h2>${p.notes.map(n=>`<p>${esc(n.scope+' · '+n.rule)}</p>`).join('')}<h2>变更记录</h2>${p.log.map(x=>`<p>#${x.seq}　${esc([when(x.time),x.user,x.module,x.summary,x.info].join(' · '))}</p>`).join('')}</html>`;
 dl('ChipRelay-'+current+'-交接报告.html',data,'text/html;charset=utf-8')
}
async function act(key,v){
 if(team&&session&&!['cancel','logout','login','register','refresh'].includes(key)&&!await checkAccess())return;
 if(team&&['dispatch','add','edit','task','verifyai','account'].includes(key)){
  const roster=await api('list');
  users=roster.users;
 }
 const m=mod(),target=()=>C.get(p,v);
 switch(key){
 case 'cite':{
   const card=library.find(x=>x.key===v),x=K.excerpt(card);
   dialog('引用历史依据',hint(citeLabel(x))+'<p>'+esc(x.rule)+'</p>'+hint('只记录引用，不会计入目标项目验收。')+area('引用理由与待复验条件','reason'),'登记参考',()=>send({kind:'cite',history:[x],draft:{memoryRefs:[x.key]},reason:val('reason')}));break}
  case 'moremem':maxCards+=16;paintLibrary();break;
 case 'reloadmem':await refreshLibrary();break;
 case 'unpick':picked=picked.filter(x=>x.key!==v);updatePrompt();paintLibrary();break;
 case 'memproof':case 'memmd':await memoryProof(v,key==='memmd');break;
 case 'memsource':{
  const x=library.find(k=>k.key===v);dlg.close();page='home';selected=x.mid;await load(x.pid);
  tab='matrix';runNo=x.index-1;draw();break}
 case 'access':await manageAccess();break;
 case 'preset':{
  const [name,parameter,value,target,estimate,hypothesis,risk]=proposals[+v];
  trialForm(m,{binding:D.token(C,p,m),parameter,value,target,estimate,hypothesis,risk},'教学 · '+name,[]);break}
 case 'trialproof':trialProof(v);break;
 case 'retrial':{
  const {m:x,j}=getJob(v),{parameter,value,target,estimate,hypothesis,risk,extra}=j.decision;
  C.ensure(j.base===x.runs.length&&j.binding===C.sig(p,x)&&!C.activeOrder(p,x),'请重新核对当前设计和待办实验');
  trialForm(x,{binding:D.token(C,p,x),parameter,value,...(extra?{extra}:{}),target,estimate,hypothesis,risk},'复验 #'+j.n,[]);break}
 case 'study':{
  const version=p.version,pid=current,who=user;
  const active=()=>p.id===pid&&p.version===version&&user===who&&dlg.open;
  dialog('通用实验','<div id="studyMount"></div>',null,null,true);
  await RelayStudyView({host:$('#studyMount'),dlg,esc,api,dl,team,model,version,pid,user,active,send,events,members:projectMembers,federated,
    mayEdit:!team||['owner','editor','legacy'].includes(projectRole)});
  break}
 case 'native':nativeLab();break;
 case 'vtsample':await importNative(VT_SAMPLE);break;
 case 'nativefile':{C.ensure(!team,'仅单机可导入原生记录');const f=await upload('.json');if(f)await importNative(JSON.parse(f.raw));break}
 case 'drive':driveLab();break;
 case 'newbatch':batchForm(m);break;
 case 'runbatch':case 'runone':{const {m:x,j}=getJob(v);runBatch(x,j,key==='runone');break}
 case 'cancelbatch':{
  const {m:x,j}=getJob(v);
  dialog('撤回批量对照 #'+j.group,hint('已保存的实验及日志将保留。该批次停止接收结果，不能再采用。正式设计不变。')+area('撤回原因','reason'),'撤回整批',async()=>{
   await send({kind:'withdraw',id:x.id,n:j.n,reason:val('reason')});selected=x.id;page='home';tab='decision';draw()
  });break}
 case 'manualtrial':manualTrial(m);break;
 case 'checktrial':{
  let proposal;try{proposal=JSON.parse($('#answer').value.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}$/,''))}catch{throw Error('请粘贴完整的提案 JSON')}
  await checkPicked();if(proposal?.proposals)batchForm(m,proposal,picked);else{C.ensure(proposal?.stop||!$('[name=askBatch]')?.checked,'请提供 proposals 数组，或取消批量请求后核对单个方案');trialForm(m,proposal)}break}
 case 'localrun':{const {m:x,j}=getJob(v);runDialog(x,j);break}
 case 'adopt':case 'retain':{const {m:x,j}=getJob(v);finishTrial(x,j,key);break}
 case 'licenses':dl('engine-notices.txt',RelayEngine.licenses,'text/plain');break;
 case 'go':page=v;tab='matrix';runNo=-1;draw();scrollTo(0,0);break;
 case 'openjob':page='home';selected=v;tab=C.activeOrder(p,mod())?.decision?'decision':'orders';runNo=-1;draw();$('.details')?.scrollIntoView({block:'start'});break;
 case 'tab':tab=v;runNo=-1;draw();break;
 case 'cancel':dlg.close();break;
 case 'ok':if(saveModal&&!lock){lock=true;try{await saveModal()}finally{lock=false}}break;
 case 'focus':dlg.close();selected=v;page='home';tab='matrix';runNo=-1;draw();if(innerWidth<800)$('.details')?.scrollIntoView({block:'start'});break;
 case 'toggle':graphMode=!graphMode;draw();break;
 case 'runview':runNo=Number(v);tab='matrix';draw();break;
 case 'cell':cell(m,v);break;
 case 'template':dl(m.id+'-V'+m.v+'-验证模板.csv','\ufeff'+C.template(p,m),'text/csv;charset=utf-8');break;
 case 'raw':dl(m.id+'-R'+(Number(v)+1)+'.csv',m.runs[Number(v)].csv,'text/csv;charset=utf-8');break;
 case 'spec':dl(m.id+'-V'+m.v+'.json',JSON.stringify({binding:C.sig(p,m),plan:m.plan},null,2));break;
 case 'help':dialog('使用指南',`<h3>系统预算</h3><p>在单机版的项目菜单打开「预算选型练习」。本批可指定一项比模块门限更严格的预算。图中试算不影响正式判定。</p><h3>批量对照</h3><p>在「设计决策」中点「批量对照」，选择优先指标并核对各项假设。可单独运行下一项或执行整批。每项保存后可继续，全部复算后由负责人选择合格候选或保留原设计。</p><h3>设计决策</h3><p>在前置放大器进入「设计决策」，选择教学假设，核对后冻结，点击「本机运行」。验明两轮记录后，再决定是否采用。对照实验由浏览器内的 ngspice 46 运行。</p>${btn('licenses','仿真组件许可','download','flat')}<h3>01　定义项目与依赖</h3><p>新项目可用 AI 设计助手起草完整模块规划，或逐个添加模块。上游表示本模块的验证依赖其版本。冻结规格后，变更会保留历史并要求相关模块重测。</p>
 <h3>02　下发验证单并回传</h3><p>在「ChipSkills 验证单」选择工作流，指定执行人并下载。用 ChipSkills 1.0 导入 JSON，运行后导出记录。回到验证单，选择 ZIP 并确认两轮结果。自己的项目可在添加模块时「从工作流读取」并冻结规格。</p><h3>也可手动导入</h3><p>下载 CSV 模板，每行填写实测值、执行状态 OK 和来源编号。计划外行会拒绝，缺测或异常不能通过。也可先从 ChipSkills 的 checks.csv 读入规格草案，核对工况后再选轮次导入。</p>
 <h3>03　让 AI 参与复核</h3><p>在 AI 设计助手里检查输入，复制给授权的助手，粘回 JSON。先核对引用，再决定是否分派任务。创建任务后需要新结果才能关闭。</p>
 <h3>04　跨项目经验</h3><p>在「经验库」检索工况、门限和异常，点「核对依据」查看矩阵。规划或复核时，在「相关历史依据」勾选需要的记录，核对适用条件后交给 AI。来源改版会提示重新核对。</p><h3>05　交接</h3><p>结果齐全并且上游已复核后提交。单机版只记录自检。团队模式需独立账号复核，管理员从左下角生成邀请码。交接报告可离线阅读和打印。</p>
 ${hint('数据仅在本地。单机版以浏览器存储为准，移动文件或更换浏览器后请用导出的项目档案恢复。请勿将敏感工程交给未获授权的服务。')}`);break;
 case 'create':dialog('新建项目',(team?hint('新项目仅你可见。创建后从「成员权限」分配项目角色。'):'')+field('项目名称','name','','如 低功耗传感器前端')+area('设计目标与验收范围','goal','','写清交付目标、适用边界及需要联合验证的内容',4),'创建项目',()=>send({kind:'create',pid:rid(),name:val('name'),goal:val('goal')}));break;
 case 'projects':dialog('切换项目',projects.map(x=>`<button class="project" data-act="switch" data-v="${esc(x.pid)}">${icon('folder')}${esc(x.name)}${team?' · '+roleText[x.role]:''}${x.pid===current?icon('check'):''}</button>`).join('')+`<div class="actions">${btn('create','新建项目','plus','primary')+(!team?btn('drive','预算选型练习','wave','tint')+btn('restore','打开项目档案','folder'):'')}</div>`);break;
 case 'switch':dlg.close();page='home';selected='';await load(v);break;
 case 'restore':{
  const f=await upload('.json');if(!f)return;
  const doc=JSON.parse(f.raw);C.ensure(!team&&doc.format==='chiprelay-1'&&Array.isArray(doc.events)&&doc.events.length<1501,'不是可读取的项目档案');
  for(const [i,e]of doc.events.entries())if(e.a?.kind==='study')C.ensure((await RelayStudy.review(e.a.record,doc.events[0].a.pid+'@'+i)).finished,'归档实验不完整');
  for(const e of doc.events)if(e.a.kind==='dispatch')C.ensure((await B.draft(e.a.flow)).origin===e.a.origin,'档案的工作流摘要不符');
  const state=replay(doc.events);const existing=workspace.projects.find(x=>x.id===state.id);
  C.ensure(state.id&&(!existing||(existing.id==='AFE05'&&JSON.stringify(existing.events)===JSON.stringify(tutorial(C,SEED)))),'同一项目已存在，不能覆盖。请在另一个浏览器工作区打开。');
  saveLocal({projects:[...workspace.projects.filter(x=>x.id!==state.id),{id:state.id,events:doc.events}],stamp:rid(),current:state.id});
  dlg.close();page='home';selected='';await load(state.id);break}
 case 'account':if(federated){dialog('企业账号','<p>'+esc(user)+' · 请在企业身份入口管理登录与退出。</p>');break}dialog(team?'团队成员':'单机工作区',team?`<p>${esc(user)} · ${admin?'管理员':'成员'}</p><p>邀请码用于注册团队账号。新成员需由各项目负责人单独授权。</p><p>团队账号　${users.length} 人</p><div id="invite"></div><div class="actions">${admin?btn('invite','生成一次性邀请码','plus'):''}${btn('logout','退出登录')}</div>`:`<p>此模式仅用于个人自检和离线交接。团队版可用独立账号登录、分派与复核。</p><p>请从完整工具包运行 node server.cjs，在同一台电脑用浏览器访问终端给出的地址。团队版与单机版分别保存数据。</p>${btn('projects','管理本地项目','folder')}`);break;
 case 'invite':{const j=await api('invite');$('#invite').innerHTML=field('15 分钟内有效，仅用一次','code',j.code);break}
 case 'logout':await api('logout');sessionStorage.removeItem('relay');session='';clearProject();login();break;
 case 'register':login(true);break;case 'login':login();break;
 case 'refresh':await load();tip('已刷新');break;
 case 'add':case 'edit':planForm(key==='add'?null:m);break;
 case 'plusmetric':$('#metrics').insertAdjacentHTML('beforeend',metricLine());break;
 case 'dispatch':dispatchForm(m);break;
 case 'jobfile':{
  const {m:x,j}=getJob(v);dl(jobName(x,j)+'.json',JSON.stringify(B.outbound(j),null,2));break}
 case 'jobzip':{
  const {m:x,j}=getJob(v);dl(jobName(x,j)+'.zip',B.decode(jobData(j)),'application/zip');break}
 case 'jobview':{
  const {m:x,j}=getJob(v);selected=x.id;page='home';tab='compare';runNo=j.receipt.first;draw();break}
 case 'receive':{const {m:x,j}=getJob(v);receiveForm(x,j);break}
 case 'withdraw':{
  const {m:x,j}=getJob(v);dialog('撤回验证单 #'+j.n,hint('撤回后，已下载的工作流将无法回传。')+area('撤回原因','reason'),'确认撤回',async()=>{await send({kind:'withdraw',id:x.id,n:j.n,reason:val('reason')});tab='orders';draw()});break}
 case 'flowdraft':{
  const w=await readWorkflow();if(!w)return;
  const d=await B.draft(w);
  $('[name=cases]').value=d.cases.join('\n');$('[name=origin]').value=d.origin;$('#external').open=true;
  if(!val('name'))$('[name=name]').value=w.title.slice(0,44);
  if(!val('basis'))$('[name=basis]').value=w.title+' · '+w.version+'\n'+w.description;
  $('#metrics').innerHTML=d.metrics.map(metricLine).join('');$('#err').textContent='已读取工作流。请对照设计要求确认工况和门限，补齐单位。';break}
 case 'chipdraft':{
  const f=await upload('.csv');if(!f)return;
  const rounds=C.rounds(f.raw),d=C.chipDraft(f.raw,rounds[0]);
  $('[name=cases]').value=d.cases.join('\n');$('[name=origin]').value=d.origin;$('#external').open=true;
  $('#metrics').innerHTML=d.metrics.map(metricLine).join('');$('#err').textContent='已从「'+rounds[0]+'」读取草案，请核对工况完整性和单位。';break}
 case 'import':importForm(m);break;
 case 'submit':dialog('提交复核 · '+m.plan.name,area('提交说明','comment','','说明改动与重点复核项'),'提交复核',()=>send({kind:'submit',id:m.id,comment:val('comment')}));break;
 case 'review':{
  const x=target(),r=C.last(x);
  dialog((team?'独立复核':'本地自检')+' · '+x.plan.name,hint('提交人 '+x.review.user+' · '+x.review.comment)+matrix(x,r,true)+select('处理决定','decision',[['approve',team?'复核通过':'完成自检（不构成独立复核）'],['reject','退回重测']])+area('判断依据','comment','','说明检查了哪些证据，结论适用于哪些条件'),'记录决定',()=>send({kind:val('decision'),id:x.id,comment:val('comment')}),true);break}
 case 'task':taskForm(target());break;
 case 'close':{
  const [id,n]=v.split(':');dialog('关闭复测任务',hint('仅在任务创建后重新导入且本版全部通过时可关闭。')+area('处理结果','note','','描述改动与复测结果'),'确认关闭',()=>send({kind:'close',id,n:+n,note:val('note')}));break}
 case 'note':dialog('归档可复用经验',area('方法与结论','rule')+area('适用条件和限制','scope'),'归档经验',()=>send({kind:'note',id:m.id,rule:val('rule'),scope:val('scope')}));break;
 case 'handoff':dialog('导出交接',`<p>当前项目　<b>${esc(p.name)}</b> · ${p.mods.length} 个模块</p><p>报告包含当前判定、缺项和任务，可用浏览器打开并打印。项目档案还含历次 CSV、下发工作流和回传 ZIP 原包，可能含网表、Skill 和附件。请在新的单机工作区打开。</p>${hint('含工程数据，外发前请核对授权。导出档案不包含账号或模型配置，离线打开时仅保留自检效力。')}<div class="actions">${btn('report','下载交接报告','download','primary')+btn('archive','导出项目档案','folder')}</div>`);break;
 case 'report':report(p.citations?.length?await libraryData():[]);break;
 case 'archive':dl('ChipRelay-'+current+'.json',JSON.stringify({format:'chiprelay-1',events},null,2));break;
 case 'promptdl':await checkPicked();dl(isDecision()?'设计请求.txt':'复核请求.txt',$('#prompt').value,'text/plain');break;
 case 'copy':await checkPicked();try{await navigator.clipboard.writeText($('#prompt').value);tip(isDecision()?'已复制设计请求':'已复制复核请求')}catch{$('#prompt').select();tip('已选中，请按 Ctrl+C')}break;
 case 'sample':{
  const r=C.last(m),c=r.cells.find(x=>x.error)||r.cells.filter(x=>x.margin!==null).sort((a,b)=>a.margin/Math.max(Math.abs(a.limit),1e-12)-b.margin/Math.max(Math.abs(b.limit),1e-12))[0];
  $('#answer').value=JSON.stringify({binding:K.binding(C.ticket(p,m),picked),...K.schema(picked),refs:[c.id],finding:'规则示例 · '+c.case+' 的 '+c.key+' '+(c.error||'裕量为 '+format(c.margin)+' '+c.unit)+'，需核对工况边界。',action:'核对 '+c.case+' 的测试条件和提取窗口，保持其他变量不变，复测并提交完整记录。'},null,2);break}
 case 'verifyai':{
  let a;try{a=JSON.parse($('#answer').value.trim().replace(/^\x60{3}(?:json)?\s*/i,x=>x.startsWith('\x60')?'':'').replace(/\x60{3}$/,''))}catch{throw Error('请粘贴完整的 JSON 对象')};taskForm(m,C.proposal(p,m,a,picked));break}
 case 'sampleplan':{
  const make=(name,deps,key,unit,limit)=>({name,deps,basis:'格式示例 · 门限与测试条件请替换为本项目定义',cases:['TT · 27 °C','SS · 85 °C'],metrics:[{key,unit,op:'<=',limit}]});
  $('#answer').value=JSON.stringify({binding:K.binding(p.id+'.p'+p.version,picked),...K.schema(picked),modules:[make('前置放大器',[],'功耗','µW',400),make('采样级',['前置放大器'],'建立误差','mV',1),make('顶层联调',['采样级'],'输出误差','mV',2)]},null,2);break}
 case 'outline':{
  let draft;try{draft=JSON.parse($('#answer').value.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}$/,''))}catch{throw Error('请检查规划的 JSON 格式')}
  const specs=C.outline(p,draft,user,picked);
  dialog('核对模块规划',citePreview(draft)+specs.map((x,i)=>`<article><div><b>M${i+1}　${esc(x.name)}</b><p>上游　${esc(x.deps.join('、')||'无')}　·　${esc(x.cases.join('、'))}</p><p>${esc(x.basis)}</p>${x.metrics.map(k=>`<small>${esc(k.key)} ${limit(k)}</small>`).join('　')}</div></article>`).join('')+check('verified','我已检查依赖关系、工况和判据。教学示例仅用于练习。'),'确认并建立模块',async()=>{
   C.ensure($('[name=verified]').checked,'请人工核对规划');await send({kind:'outline',draft,confirm:true,...(picked.length?{history:picked}:{})});selected='M1';page='home';draw();
  },true);break}
 case 'model':{
  const out=$('#answer'),b=$('[data-act=model]');b.disabled=true;b.textContent='分析中…';
  try{const j=await api('model',{pid:p.id,id:m?.id,version:p.version,mode:isDecision()?($('[name=askBatch]')?.checked?'batch':'decision'):'',history:picked,prompt:$('#prompt').value});if(out.isConnected)out.value=j.s}
  finally{b.disabled=false;b.textContent='调用本机模型'}break}
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-act]');if(!b)return;
 if(['probe','resetprobe','hardprobe'].includes(b.dataset.act)){probeBudget(b,b.dataset.act);return}
  if(b.dataset.act==='remove'){b.closest('.metric').remove();return}
 if(b.dataset.act==='management'){location.href=team?'/':'ChipRelay-研发管理.html';return}
 if(lock)return;act(b.dataset.act,b.dataset.v).catch(error)
});
root.addEventListener('input',e=>{if(e.target.id==='memSearch')paintLibrary()});
root.addEventListener('change',e=>{
 const n=e.target;
 if(n.name==='askBatch'){updatePrompt();if($('#answer').value.trim())tip('已切换提案数量，请核对回复格式');return}
  if(['memType','memRange'].includes(n.id)){paintLibrary();return}
 if(n.dataset.memory){
  try{
   const key=n.dataset.memory;
   if(n.checked){C.ensure(picked.length<3,'每次最多选择三条依据');picked.push(K.excerpt(library.find(x=>x.key===key)))}
   else picked=picked.filter(x=>x.key!==key);
   updatePrompt()
  }catch(err){error(err)}
  paintLibrary();return
 }
 if(e.target.name==='aimod'){selected=e.target.value;draw()}});
async function init(){
 if(!team&&typeof BUDGET_LAB!=='undefined'){
  events=BUDGET_LAB.events;p=replay(events);states=C.statuses(p);current=p.id;selected='M1';
  const m=mod(),j=C.orders(m).find(x=>x.budget);
  root.innerHTML=`<div class="labWrap"><div class="split">${logo}${btn('archive','下载练习档案','download','tint')}</div>
   <section class="panel pad"><h1>驱动电流预算会改变选型吗？</h1>
   <p>两个负载分别为 100 nF 和 200 nF。要求 1 V 阶跃后 100 µs 的输出不低于 0.60 V。比较六个电阻值，看看在电流受限时，哪个方案的最低输出电压更高。</p>
   ${hint('教学仿真 · ngspice 46 · 28 次分析。点击「只看原门限」或输入 2.5 mA 试算，再与 3 mA 的原决定比较。点击表中读数可核查网表和日志。')}
   ${batchView(m,j)}</section></div>`;
  return
 }
 if(team){const info=await api('info');federated=!!info.federated;
  session=federated?'gateway':sessionStorage.getItem('relay')||'';
  if(!session){login(info.setup,info.setup);return}}
 const deep=location.hash.slice(1).split(':'),requested=team&&deep[0].startsWith('project-')?deep[0].slice(8):'';
  if(!team&&(!location.hash||location.hash==='#hub'))page='hub';
  await load(requested);
  if(!team&&location.hash==='#drive')driveLab();
  if(team&&requested&&requested===current){
    if(deep[1]==='module'&&p.mods.some(m=>m.id===deep[2])){selected=deep[2];draw();$('.details')?.scrollIntoView()}
    if(['ai','notes'].includes(deep[1]))await act('go',deep[1]);
    if(deep[1]==='notes'&&deep[2])await showReference(Number(deep[2]));
    if(deep[1]==='round'&&p.mods.some(m=>m.id===deep[2])){selected=deep[2];draw();await openRound(deep[2],Number(deep[3]))}
    if(deep[1]==='study')await act('study')
  }
}
if(team){
 const syncAccess=()=>{if(!document.hidden&&session&&!lock)checkAccess().catch(error)};
 document.addEventListener('visibilitychange',syncAccess);
 window.addEventListener('focus',syncAccess);
 setInterval(syncAccess,8000);
}
init().catch(e=>{if(!root.innerHTML)root.innerHTML=empty('无法读取工作区。请用 Chrome 或 Edge 打开单机文件，或从团队服务访问。');error(e)});
})();
