'use strict';
window.SiliconView={create(ui){
 const {cur,actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,api,token,toast,refresh}=ui;
 const S=RelaySilicon,K=DesignKnowledge;
 let demo,epoch=0,host,p,c,cases=[],focus='',round='',archive=null,preview=null,mode='issues',search='';
 const clear=()=>{epoch++;host=null;cases=[];archive=preview=c=p=null};
 const reset=()=>{clear();demo=null;focus=round=search='';mode='issues'};
 const live=i=>i===epoch&&host?.isConnected;
 const ask=d=>offline?demo.ask(actor(),d):api('silicon',{pid:p.pid,...d});
 const btn=(a,t,v='',style='')=>button('si-'+a,t,v,style);
 const fmt=x=>Number.isFinite(x)?String(+x.toPrecision(7)):'—';
 const signed=x=>(x>0?'+':'')+fmt(x);
 const warn=t=>'<div class="si-warn">'+esc(t)+'</div>';
 const fact=(name,value)=>'<div><small>'+esc(name)+'</small><b>'+esc(value)+'</b></div>';
 const line=(a,b)=>'<div class="si-line"><b>'+esc(a)+'</b><span>'+esc(b)+'</span></div>';
 const status=x=>tag(x,x==='已复核'?'ok':['待审核','待测量','待独立复核'].includes(x)?'blue':'warn');
 const allowed=()=>p.mods.some(m=>K.writer(p,m,actor()));
 const context=()=>({campaign:c.id,rev:c.rev,stamp:token(p)});
 const decision=(a,v)=>({plan:'提交计划',approve:v?'批准基准':'退回计划',run:'归档测量',address:'提交整改',close:v?'复核完成':'退回复测',cancel:'终止计划'})[a];
 function pane(project){
  if(!offline&&!project)return blank('请先建立或加入团队项目');
  const id=epoch;
  Promise.resolve().then(async()=>{
   if(id!==epoch)return;
   host=document.querySelector('.si-page');
   try{
    if(offline&&!demo){const seed=await SiliconDemo();if(!live(id))return;demo=seed}
    p=offline?demo.project(actor()):project;
    const res=await ask({action:'list'});if(!live(id))return;
    if(!RelayReuse.same(res.stamp,token(p)))throw Error('工程已更新，请刷新');
    cases=res.cases;c=cases.find(x=>x.id===focus)||cases[0];focus=c?.id||'';
    if(c?.rounds.length){
     const r=c.rounds.find(x=>x.id===round)||c.rounds.at(-1);
     const a=await ask({...context(),action:'archive',round:r.id});
     if(!live(id))return;archive=a;round=r.id
    }
    paint()
   }catch(e){if(live(id))host.textContent='无法载入硅后验证。'+e.message}
  });
  return '<div class="si-page" aria-live="polite">正在核对设计基准与样片记录…</div>'
 }
 function paint(){
  const toolbar=`<div class="si-tools">${c?'<select id="si-pick" aria-label="硅后计划">'+options(cases.map(x=>[x.id,x.plan.spin+' / '+x.plan.lot+'　'+x.plan.source.module+' · '+x.plan.source.key+'　'+x.status]),c.id)+'</select>':''}
   ${!offline&&allowed()?btn('new','＋ 新建计划','','prime'):''}${offline?btn('reset','重新演练'):''}${c?btn('plan','基准与审批'):''}${c?.approval?.accept?btn('template','下载测量模板'):''}</div>`;
  if(!c){host.innerHTML=toolbar+card('从已复核的设计指标建立硅后计划','',`<div class="pad">先确认流片版次、样片清单、台架条件和仿真工况的对应关系。计划通过独立审核后即可下载 CSV 模板。${p.mods.map(m=>row(esc(m.name),esc((m.electrical?.totals?.length?K.gaps(p,m,m.electrical.totals[0].key):['无工程指标']).join('，')||'可建立计划'))).join('')}</div>`);return}
  const r=preview?.report||archive?.report,z=c.plan,s=z.source,last=c.rounds.at(-1),old=archive&&round!==last.id&&!preview;
  const progress=['待审核','待测量',...(c.address||c.rounds.some(r=>r.stats.open)||c.status==='待整改'?['待整改','待复测']:[]),'待独立复核','已复核'];
  const index=progress.indexOf(c.status);
  const flow=`<div class="si-flow">${progress.map((x,i)=>'<span class="'+(i===index?'si-now':i<index?'si-done':'')+'">'+(i+1)+'　'+x+'</span>').join('')}</div>`;
  const stats=r?.stats;
  const name=offline?'12 位通用数据采集芯片':p.name;
  const hero=`<section class="si-top"><div class="si-head"><div><div>${esc(name+' / '+s.module+'　·　'+z.spin+'　·　'+z.lot)}　${status(c.status)}</div>
   <h2>${esc(offline?'上电复位释放延迟':s.key)} <span>${esc(s.op+' '+s.limit+' '+s.unit)}</span></h2>
   <div>${esc(z.devices.length+' 颗样片 × '+z.conditions.length+' 个测试条件　·　偏差阈值 ±'+z.tolerance+' '+s.unit+'　·　测量不确定度 '+z.uncertainty+' '+s.unit)}</div></div>
   <div class="si-source">${esc('设计 V'+s.version+' / 基线 R'+s.baseline)}${small(s.revision+' · '+z.program)}${small('模块负责人 · '+s.owner)}</div></div>
   ${stats?'<div class="si-count">'+fact('有效测点',stats.valid+' / '+stats.expected)+fact('规格超限',stats.failed)+fact('临界待确认',stats.guard)+fact('偏差超限',stats.drift)+fact('涉及样片',stats.affected+' / '+z.devices.length)+'</div>':''}</section>`;
  const buttons=controls();
  const hints={待审核:'由独立人员核对参考条件、仪器、样片范围及阈值。',待测量:'下载本计划模板，填写数据后上传。',待整改:'模块负责人核对异常，记录调查方向、依据和复测措施。',待复测:'按原计划重新测量所有样片和条件，使用新的运行号与原始记录。',待独立复核:'核对全部复测样片和原始记录，由独立人员作出决定。',已复核:'本批次已完成复核。样片结果只覆盖登记范围。',已退回:'请根据退回意见建立新计划。',已终止:'本计划只供历史追溯。'};
  const hint=offline&&c.status==='待独立复核'&&actor()!=='唐言'?'请在右上角切换到「唐言 · 独立复核」，核对复测结果。':hints[c.status];
  const bar=`<div class="si-action"><div><b>${esc(preview?'预览 · 尚未归档':c.status)}</b>${small(preview?'归档时重新计算。未覆盖、异常和重复的测点均保留。':hint)}</div><div>${buttons}</div></div>`;
  const rounds=c.rounds.length?`<div class="si-rounds">${c.rounds.map((a,i)=>btn('round','第 '+(i+1)+' 轮 · '+a.run+'　'+a.stats.open+' 项异常',a.id,round===a.id&&!preview?'chosen':'')).join('')}${!preview?btn('export','导出证据包'):''}${!preview?btn('raw','原始 CSV'):''}</div>`:'';
  const stale=c.stale.length?warn('历史基准 · '+c.stale.join('，')+'。本批次仍按原计划复算，不可用于现版知识发布。'):'';
  host.innerHTML=toolbar+stale+(old?warn('正在查看历史轮次。下方计数对应所选记录，请返回最新轮次处理。'):'')+hero+(index>=0?flow:'')+(old?'':bar)+rounds+
   (r?graph(r)+movement()+matrix(r)+lots(r):'')+evidence()+(cases.length>1?overview():'')+(offline?'<div class="si-tools">'+btn('change','模拟设计换版')+small('构造演练，不连接测试设备。演练数据只在本页保存。')+'</div>':'');
  host.querySelector('#si-pick').onchange=e=>{focus=e.target.value;round='';mode='issues';search='';refresh().catch(e=>toast(e.message))};
  if(r){
   host.querySelector('#si-find').onsubmit=e=>{e.preventDefault();search=host.querySelector('#si-query').value.trim();paint()};
  }
 }
 function controls(){
  const a=c.rights;
  if(preview)return btn('commit','确认归档','','prime')+btn('discard','放弃预览');
  let html='';
  if(a.approve)html+=(!c.stale.length?btn('approve','批准计划','','prime'):'')+btn('reject','退回');
  if(a.address)html+=btn('address','登记整改','','prime');
  if(a.run)html+=(offline?btn('good','载入完整复测','','prime')+btn('fault','演示缺测与重复')+btn('wrong','演示错版'):'')+btn('upload','上传 CSV','',offline?'':'prime');
  if(a.close)html+=btn('close','独立复核通过','','prime')+btn('retry','退回复测');
  if(c.closed&&!offline&&!c.stale.length&&K.writer(p,p.mods.find(m=>m.id===c.plan.source.mid),actor()))html+=btn('knowledge','提交到设计知识库','','prime');
  if(a.cancel&&!offline)html+=btn('cancel','终止计划');
  return html
 }
 function movement(){
  const a=(preview||archive)?.changes;if(!a)return '';
  const t=a.counts,k={resolved:'已消除',added:'新增',persistent:'仍异常'};
  return card('复测变化 · '+a.from+' → '+a.to,tag('已消除 '+t.resolved+'　仍异常 '+t.persistent+'　新增 '+t.added,t.persistent+t.added?'warn':'ok'),
   '<div class="si-shift">'+a.points.slice(0,80).map(v=>'<div>'+tag(k[v.state],v.state==='resolved'?'ok':'warn')+'<div><b>'+esc(v.wafer+' / '+v.die)+'</b>'+small(v.name)+'</div><div>'+esc(fmt(v.before)+' → '+fmt(v.after)+' '+c.plan.source.unit)+small(S.labels[v.from]+(v.wasDrift&&v.from!=='drift'?'及偏差超限':'')+' → '+S.labels[v.to]+(v.isDrift&&v.to!=='drift'?'及偏差超限':''))+'</div></div>').join('')+'</div><div class="si-foot">'+small(t.stable+' 个测点两轮均满足判据。按同一晶圆、样片和条件配对。'+(a.points.length>80?'显示前 80 项变化，详见导出证据包。':''))+'</div>')
 }
 function lots(r){
  const others=S.comparison(c,cases);if(!others.length)return '';
  return card('同条件批次对比 · '+c.plan.source.unit,tag('仅对照已复核批次','blue'),
   table(['对照批次','测试条件','有效样片数','对照平均偏差','本轮平均偏差','均差变化'],others.flatMap(o=>r.groups.map((v,i)=>{
    const old=o.groups[i];return [btn('pick',o.lot,o.id,'link'),esc(v.name),esc(old.n+' → '+v.n),esc(signed(old.bias)),esc(signed(v.bias)),esc(Number.isFinite(v.bias)&&Number.isFinite(old.bias)?signed(v.bias-old.bias):'—')]
   })))+'<div class="si-foot">'+small('仅比较设计基准、版次、程序、设备、校准、方法和条件一致的不同批次。均差变化描述样本，不代表工艺归因或量产良率。')+'</div>')
 }
 function graph(r){
  const z=c.plan,s=z.source,unit=s.unit,f=r.cells.filter(y=>y.spec),values=[s.limit,...f.map(y=>y.value),...z.conditions.flatMap(t=>[t.simulation-z.tolerance,t.simulation+z.tolerance])];
  const a=Math.min(...values),b=Math.max(...values),span=b-a||1,x=v=>4+92*(v-a)/span;
  const point=(v,i)=>`<span class="si-dot ${v.kind}" style="left:${x(v.value)}%;top:${12+(i%4)*8}px" title="${esc(v.wafer+'/'+v.die+' · '+fmt(v.value)+' '+unit+' · '+S.labels[v.kind])}"></span>`;
  const lanes=z.conditions.slice(0,12).map((t,j)=>{
   const u=r.groups[j],xx=x(t.simulation);
   return `<div class="si-lane"><div>${esc(t.name)}${small(t.ref+' · 仿真 '+fmt(t.simulation))}</div><div class="si-plot"><div class="si-band" style="left:${x(t.simulation-z.tolerance)}%;width:${184*z.tolerance/span}%"></div><i style="left:${xx}%"></i><i class="si-line-limit" style="left:${x(s.limit)}%"></i>${f.filter(y=>y.name===t.name).map(point).join('')}</div><div>${esc(signed(u.bias))}${small('均差 / '+u.n+' 颗')}</div></div>`
  }).join('');
  const m=r.min;
  return card('仿真与样片对照 · '+unit,tag('运行 '+r.run,'blue'),`<div class="si-chart"><div class="si-key"><span>▰　仿真值 ± 偏差阈值</span><span>│　规格边界 ${esc(fmt(s.limit))}</span><span>●　满足</span><span>●　待查</span><span>●　超规格</span></div>
    ${lanes}<div class="si-axis"><span>${esc(fmt(a))}</span><span>${esc(fmt((a+b)/2))}</span><span>${esc(fmt(b))}</span></div>
    ${z.conditions.length>12?small('图中显示前 12 个条件，明细与统计包含全部条件。'):''}
    <div class="si-note">${m?'<b>最小裕量 '+esc(signed(m.margin)+' '+unit)+'</b>　'+esc(m.wafer+' / '+m.die+'　·　'+m.name+'　·　实测 '+fmt(m.value)+' '+unit):'没有可判定的读数。'}${small('同一测点可同时超出规格和偏差阈值。统计按各自判据计算，不能相加。点位重叠时请查看下方逐项记录。')}</div></div>`)
 }
 function matrix(r){
  const s=r.stats,w=c.plan.source,match={all:y=>true,issues:y=>y.kind!=='pass',spec:y=>y.spec==='fail',drift:y=>y.drift,missing:y=>!y.spec};
  const a=r.cells.filter(y=>match[mode](y)&&[y.name,y.wafer+'/'+y.die,y.ref].join(' ').toLowerCase().includes(search.toLowerCase()));
  const filters=[['issues','异常',s.open],['all','全部',s.expected],['spec','超规格',s.failed],['drift','偏差',s.drift],['missing','缺失或无效',s.expected-s.valid]];
  return card('逐项记录',small('原始行 '+s.records+'　执行成功 '+s.executed+'　有效 '+s.valid+'　预期 '+s.expected),
   `<div class="si-tools si-filters">${filters.map(([k,v,n])=>btn('filter',v+' '+n,k,mode===k?'chosen':'')).join('')}<form id="si-find"><input aria-label="查找样片" id="si-query" placeholder="晶圆 / 样片 / 条件" value="${esc(search)}"><button>查找</button></form></div>`+
   (a.length?'<div class="si-table">'+table(['晶圆 / 样片','条件 / 参考','仿真','实测','偏差','规格裕量','判定与原始记录'],a.slice(0,150).map(y=>[
    esc(y.wafer+' / '+y.die),esc(y.name)+small(y.ref),esc(fmt(y.simulation)),esc(fmt(y.value)),esc(signed(y.delta)),esc(signed(y.margin)),
    tag(S.labels[y.kind],y.kind==='pass'?'ok':'warn')+(y.drift&&y.kind!=='drift'?tag('偏差超限','warn'):'')+btn('trace','查看依据',r.cells.indexOf(y),'link')]))+'</div>':blank(mode==='issues'&&!s.open?'全部测点满足本计划判据。':'没有匹配的测点。'))+
    (a.length>150?small('显示前 150 项，共 '+a.length+' 项。可按样片筛选或下载完整证据包。'):''))
 }
 function history(){
  return c.history.slice().reverse().map(e=>row('<b>'+esc(decision(e.kind,e.accept))+'</b>'+small(e.actor+' · '+new Date(e.at).toLocaleString('zh-CN')),esc(e.reason||c.plan.mapping)+small([e.run,e.category,e.cause,e.proof].filter(Boolean).join(' · ')))).join('')
 }
 function evidence(){
  return card('批次记录与审核',btn('plan','查看冻结依据'),history())
 }
 function overview(){
  return card('本项目各批次','',table(['版次 / 批次','模块与指标','轮次','有效 / 应测','最小裕量','状态'],cases.map(y=>{
   const a=y.rounds.at(-1);
   return [btn('pick',y.plan.spin+' / '+y.plan.lot,y.id,'link'),esc(y.plan.source.module)+small(y.plan.source.key),esc(y.rounds.length),a?esc(a.stats.valid+' / '+a.stats.expected):'—',esc(signed(a?.min?.margin)+' '+y.plan.source.unit),status(y.status)+(y.stale.length?small('历史基准'):'')]
  })))
 }
 function showPlan(){
  const z=c.plan,s=z.source;
  modal('冻结基准 · '+z.lot,line('计划号',z.id)+line('设计',s.binding+' · '+z.spin+' · '+s.revision)+line('来源',s.runBy+' 执行 / '+s.reviewBy+' 复核')+line('仿真摘要',s.runHash)+line('验收依据',s.fields.spec)+
   line('网表与模型',s.fields.netlist+' / '+s.fields.models)+line('仿真测量方法',s.fields.window)+(s.sos?line('SOS 基线',s.sos):'')+
   line('程序与设备',z.program+' / '+z.station)+line('校准',z.calibration)+line('台架方法',z.method)+line('映射依据',z.mapping)+
   line('规格',s.key+' '+s.op+' '+s.limit+' '+s.unit)+line('偏差与不确定度','±'+z.tolerance+' / '+z.uncertainty+' '+s.unit)+line('晶圆 / 样片',z.devices.map(y=>y.wafer+'/'+y.die).join('、'))+
   z.conditions.map(y=>line(y.name,y.ref+' · '+y.simulation+' '+s.unit+' · '+y.source)).join('')+history(),'')
 }
 function planForm(m,k){
  const fields=field('芯片版次','spin')+field('晶圆批次','lot')+field('测试程序及版本','program')+field('测试设备与工位','station')+field('校准记录与有效期','calibration')+
   field('允许的绝对偏差 · '+k.unit,'tolerance','','number','step="any" min="0"')+field('测量不确定度 · '+k.unit,'uncertainty','','number','min="0" step="any"')+
   area('每行写一颗样片，格式为 晶圆号/样片号','samples')+
   area('每行写一项，格式为 测试条件 | 仿真工况。请替换左侧的测试条件','map',m.caseNames.slice(0,100).map(y=>'待填写 | '+y).join('\n'))+
   field('测量方法、激励、负载、观测窗口','method')+field('工况映射依据与适用边界','mapping');
  modal('冻结测量计划 · '+m.name,small(k.key+' '+k.op+' '+k.limit+' '+k.unit+' · '+m.electrical.revision)+fields+small('样片与测试条件将全组合。每计划最多 100 个条件、5000 个测点。可删除不适用的参考工况。'),'提交独立审核',({samples,map,...data})=>{
   function split(v,sep){return v.trim().split(/\r?\n/).map(x=>{const a=x.split(sep).map(s=>s.trim());if(a.length!==2||a.some(s=>!s||s==='待填写'))throw Error('请逐行填写完整的样片和工况对应关系');return a})}
   const dies=split(samples,'/').map(([wafer,die])=>({wafer,die})),conditions=split(map,'|').map(([name,ref])=>({name,ref}));
   return save({...data,stamp:token(p),action:'plan',mid:m.id,key:k.key,dies,conditions})
  })
 }
 async function save(d){
  const i=epoch,res=await ask(d);if(!live(i))return;
  focus=res.event.campaign;round='';search='';mode='issues';box.close();await refresh();toast('已保存。原始仿真与历史测量保持不变。')
 }
 async function reviewRaw(raw){
  const i=epoch,a=await ask({...context(),action:'preview',raw});if(!live(i))return;
  box.close();preview={...a,raw};search='';mode='issues';paint()
 }
 function file(data,name){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:name.endsWith('csv')?'text/csv;charset=utf-8':'application/json'}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
 }
 function insight(){
  const z=c.plan,s=z.source,r=c.rounds.at(-1),a=c.address;
  const seed={title:z.spin+' '+s.module+' · '+s.key+' 硅后复验',observed:'批次 '+z.lot+' 初测 '+c.rounds[0].stats.open+' 个异常点，末轮 '+r.run+' 共 '+r.stats.valid+' 个有效点。',cause:a?.cause||'',remedy:a?.reason||'',scope:z.mapping,exclude:'其他芯片版次、测试程序和未覆盖条件须重新评估。',method:z.method};
  modal('提交硅后经验供独立审核',small('自动绑定原始文件摘要、批次和复验人。机理以假设入库，需重新审核。')+
   Object.entries(K.labels).map(([k,v])=>k==='title'?field(v,k,seed[k]):area(v,k,seed[k])).join(''),'提交知识库',async note=>{
    const id=epoch;
    await api('knowledge',{action:'submit',src:p.pid,mid:s.mid,key:s.key,silicon:c.id,stamps:[token(p)],confidence:'hypothesis',note});
    if(live(id)){box.close();toast('已提交。请到设计知识库核对并独立审核。')}
   })
 }
 async function action(a,v){
  if(a==='si-reset'){reset();return refresh()}
  if(!host?.isConnected)return;
  if(a==='si-new'){
   const items=p.mods.filter(m=>K.writer(p,m,actor())).flatMap(m=>(m.electrical?.totals||[]).map(k=>({m,k,why:K.gaps(p,m,k.key)}))),valid=items.filter(x=>!x.why.length);
   return modal('选择已复核的设计指标',(valid.length?select('模块 / 指标','i',valid.map(({m,k},i)=>[i,m.name+' / '+k.key+' · '+k.unit]),0):blank('请先完成模块验收计划、工程测量和独立复核。'))+
    items.filter(x=>x.why.length).map(x=>line(x.m.name,x.why.join('，'))).join(''),valid.length?'建立计划':'',d=>{const {m,k}=valid[+d.i];planForm(m,k)})
  }
  if(!c)return;
  const ctx=context(),id=epoch,z=c.plan;
  if(a==='si-plan')return showPlan();
  if(a==='si-change'&&offline){demo.change();return refresh()}
  if(a==='si-filter'){mode=v;paint();return}
  if(a==='si-round'||a==='si-pick'){
   if(a==='si-pick'){focus=v;round=''}else round=v;
   search='';mode='issues';return refresh()
  }
  if(a==='si-trace'){
   const y=(preview||archive).report.cells[+v];
   return modal('逐点依据 · '+y.wafer+' / '+y.die,line('实测条件',y.name)+line('仿真工况',y.ref+' · '+y.source)+line('规格',z.source.key+' '+z.source.op+' '+z.source.limit+' '+z.source.unit)+line('偏差',signed(y.delta)+' · 阈值 ±'+z.tolerance)+line('规格裕量',signed(y.margin)+' · 不确定度 '+z.uncertainty)+line('判定',S.labels[y.kind]+(y.drift&&y.kind!=='drift'?'，偏差超限':''))+
    (y.samples.map(r=>line('CSV 第 '+r.line+' 行',r.input+' · '+r.status+' · '+r.trace)).join('')||small('本条件没有原始行。'))+line('CSV SHA-256',(preview||archive).hash),'')
  }
  if(a==='si-template')return file(S.template(z),'ChipRelay-'+z.lot+'-template.csv');
  if(a==='si-export'||a==='si-raw'){
   const y=await ask({...ctx,action:'archive',round});if(!live(id)||y.round!==round)return;
   return file(a==='si-export'?JSON.stringify(y,null,2):y.raw,'ChipRelay-'+z.lot+'-'+y.report.run+(a==='si-export'?'.json':'.csv'))
  }
  if(a==='si-upload')return modal('上传测试台 CSV','<label>使用该计划的 UTF-8 测量模板<input type="file" name="raw" required accept=".csv,text/csv"></label>'+small('前十二列保持不变。填入同一运行号、数值、执行状态 OK 和原始记录定位符。先预览，确认后归档。'),'只读预览',async d=>{
   if(d.raw.size>24000000)throw Error('文件过大');
   const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await d.raw.arrayBuffer());if(live(id))await reviewRaw(raw)
  });
  if(offline&&['si-good','si-fault','si-wrong'].includes(a))return reviewRaw(demo.file(a==='si-good'?'good':a==='si-fault'?'missing':'wrong',c.rounds.length+1));
  if(a==='si-discard'){preview=null;paint();return}
  if(a==='si-knowledge')return insight();
  if(a==='si-address')return modal('登记整改并安排全量复测',select('调查方向','category',['测试系统','模型关联','电路设计','样片差异','待查明'],'测试系统')+field('分析或待验证假设','cause',offline?'夹具引入的延迟需与测量窗口交叉检查':'')+field('整改或复测记录编号','proof',offline?'LAB-026':'')+field('措施与复测范围','reason',offline?'核对夹具与触发点，保持原判据复测全部 12 个点':'')+small('若芯片版次、设备或测试程序变化，请保留原计划并另建新计划。'),'提交整改',d=>save({...ctx,action:'address',...d}));
  const op=({'si-commit':'run','si-approve':'approve','si-reject':'approve','si-close':'close','si-retry':'close','si-cancel':'cancel'})[a];
  if(!op)return;
  const accept=['si-approve','si-close'].includes(a),title=decision(op,accept);
  return modal(title,small(z.spin+' / '+z.lot+' · '+z.source.key)+(op==='run'?line('文件摘要',preview.hash)+line('异常测点',preview.report.stats.open):'')+
   field('填写意见与依据','reason',offline?(op==='run'?'本轮构造复测，保留全量原始行':'已核对条件、测量依据与样片覆盖'):''),
   title,d=>save({...ctx,action:op,accept,...d,...(op==='run'?{raw:preview.raw,hash:preview.hash}:{})}))
 }
 return {pane,action,reset,clear}
}};
