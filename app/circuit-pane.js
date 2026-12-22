(function(){
'use strict';
window.circuitPane=function(kit){
 const {drillRun,history,esc,tag,small,button,card,row,table,blank,api,modal,field,area,select,options,save,offline,cur,render,actor,edit,review,notify}=kit;
 const E=CircuitPolicy;
 let mid='',pick='post',metric='error_pct',mode='all',focus='',query='',seq=0;
 const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(6)).toString():'—';
 const file=(name,data,type='application/json')=>{const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)};
 const names={gain_db:'低频增益',ugbw_mhz:'交越频率',pm_deg:'相位裕度',overshoot_pct:'过冲',error_pct:'窗口误差',power_uw:'静态功耗',offset_mv:'初始偏差'};
 const label=k=>Object.hasOwn(names,k)?names[k]:k;
 const demo=window.CircuitExample;
 const rows=demo.rows.map(([name,key,id,value,margin,error])=>({case:name,key,id,value,margin,error,status:'OK',source:demo.checksum}));
 const point=x=>x.replace(/^(pre|post) /,'').replace(/([a-z]{2}) (\d+)mV (-?\d+)C (\d+)pF/,(a,c,v,t,l)=>c.toUpperCase()+' · '+(v/1000).toFixed(2)+' V · '+t+' °C · '+l+' pF');
 function inspect(data,isDemo){
  const {meta,plan}=data,all=data.rows;
  const sides=all.some(x=>x.case.startsWith('pre '))&&all.some(x=>x.case.startsWith('post '))&&all.every(x=>/^(pre|post) /.test(x.case));
  const current=sides?all.filter(x=>x.case.startsWith(pick+' ')):all;
  const byCase=new Map(),byKey=new Map(plan.metrics.map(k=>[k.key,[]]));
  for(const a of current){if(!byCase.has(a.case))byCase.set(a.case,[]);byCase.get(a.case).push(a);byKey.get(a.key)?.push(a)}
  const actual=plan.metrics.find(k=>k.key===metric)||plan.metrics[0];metric=actual.key;
  const good=[...byCase.values()].filter(a=>a.every(v=>!v.error)).length;
  const valid=current.filter(x=>x.margin!==null).length;
  const failures=current.filter(x=>x.error==='超限').length;
  const computed=plan.metrics.map(k=>{
   const list=byKey.get(k.key),worst=list.filter(x=>x.margin!==null).sort((a,b)=>a.margin-b.margin)[0];
   return {k,list,worst,failed:list.filter(x=>x.error==='超限').length,missing:list.filter(x=>x.margin===null).length}
  });
  const actualStat=computed.find(x=>x.k.key===metric);
  const chosen=byCase.get(focus)?.find(x=>x.key===metric)||actualStat.worst||actualStat.list[0];
  const limit=k=>k.op.replace('<=','≤').replace('>=','≥')+' '+fmt(k.limit)+' '+k.unit;
  const title=esc(plan.name)+(isDemo?'　'+tag('历史仿真案例','blue'):'');
  const tabs=(sides?['pre','post'].map(side=>button('side',side==='pre'?'前仿':'后仿',side,pick===side?'prime':'')).join(''):'')+button('download','导出验收明细');
  const stats=[['通过工况',good+' / '+byCase.size],['有效读数',valid+' / '+current.length],['超限判据',failures],['证据缺口',current.length-valid]];
  const header=`<section class="electric"><div class="cap"><div><h2>${title}</h2>${small(plan.basis)}</div><div>${tabs}</div></div><div class="numbers">${stats.map(([t,n],i)=>`<div>${t}<b class="${i>=2&&n?'yellow':''}">${n}</b></div>`).join('')}</div></section>`;
  const results=card('指标与最差裕量',tag(good<byCase.size?'未满足全部判据':'读数达标，仍须复核',good<byCase.size?'warn':'ok'),table(['指标','硬门限','最差读数','裕量','超限 / 缺证'],computed.map(({k,worst,failed,missing})=>[
   button('metric',label(k.key),k.key,k.key===metric?'chosen':'link'),esc(limit(k)),esc(fmt(worst?.value)),tag((worst?.margin>0?'+':'')+fmt(worst?.margin),worst?.margin<0?'warn':worst?'ok':''),failed+' / '+missing
  ])))+`<div class="c-note">${isDemo?'窗口误差取 200–300 ns 内相对 100 mV 阶跃的最大偏差。250 µW 为功耗优化目标，硬门限为 400 µW。':'裕量按指标原单位计算，负值表示未满足硬门限。'}</div>`;
  const other=sides?all.find(x=>x.key===metric&&x.case===(pick==='post'?'pre':'post')+chosen.case.slice(chosen.case.indexOf(' '))):null;
  const descriptor=chosen?`<div class="pad"><b>${esc(point(chosen.case))}</b>${small(label(metric)+'　'+limit(actual))}<div class="readout">${esc(fmt(chosen.value))} <small>${esc(actual.unit)}</small> ${tag(chosen.error||'通过',chosen.error?'warn':'ok')}</div>${other?row(pick==='post'?'同工况前仿':'同工况后仿',esc(fmt(other.value)+' '+actual.unit)):''}${row('裕量',esc(fmt(chosen.margin)+' '+(actual.unit==='%'?'个百分点':actual.unit)))}${row('执行状态',esc(chosen.status||'未提供'))}${small('证据 '+(chosen.id||'—')+' · '+(chosen.source||'无有效来源'))}</div>`:'';
  const detail=card(label(metric)+' · 工况详情','',descriptor);
  const list=actualStat.list.filter(x=>(mode==='all'||(mode==='bad'?x.error:x.margin===null))&&x.case.toLowerCase().includes(query.toLowerCase()));
  const show=table(['工况','实测','裕量','判定'],list.slice(0,200).map(x=>[button('point',point(x.case),x.case,'link'),esc(fmt(x.value)),esc(fmt(x.margin)),tag(x.error||'通过',x.error?'warn':'ok')]));
  const filter=`<div class="flex"><select id="c-mode" aria-label="筛选工况">${options([['all','全部工况'],['bad','所有异常'],['miss','缺失或无效']],mode)}</select><input id="c-query" aria-label="检索工况" placeholder="如 sf 1620mV" value="${esc(query)}">${button('find','搜索')}</div>`;
  const dataTable=card(label(metric)+' · '+list.length+' 条'+(list.length>200?'，显示前 200 条':''),filter,show);
  let heat='';
  if(isDemo){
   const map=new Map(actualStat.list.map(x=>[x.case,x]));
   heat=card('PVT 覆盖 · '+label(metric),small('每格依次为 5、8、16 pF。选择色块核对实测值。'),`<div class="heat">${[['电压 / 温度','TT','FF','SS','FS','SF'].map(esc),...[1620,1800,1950].flatMap(v=>[-40,27,85].map(t=>[(v/1000).toFixed(2)+' V / '+t+'°C',...['tt','ff','ss','fs','sf'].map(c=>[5,8,16].map(l=>{
    const id=pick+' '+c+' '+v+'mV '+t+'C '+l+'pF',x=map.get(id);
    return `<button data-a="point" title="${esc(point(id)+' · '+fmt(x.value)+' '+actual.unit)}" aria-label="${esc(point(id))}" class="cell ${x.error?'bad':''} ${chosen?.case===id?'mark':''}" data-v="${id}">${x.error?'×':'✓'}</button>`
   }).join(''))]))].map(r=>r.map(x=>'<div>'+x+'</div>').join('')).join('')}</div>`)
  }
  return header+`<div class="cg"><div>${results}</div><div>${detail}</div></div>`+heat+dataTable
 }
 let last=null;
 function loadReport(target,p,m){
  const tick=++seq;
  api('circuitDetail',{pid:p.pid,mid:m.id,version:p.version}).then(data=>{
   if(!target.isConnected||tick!==seq)return;
   const expired=E.bound(p.state,m)>0&&m.measurement<=E.bound(p.state,m);
   last=data;target.innerHTML=(expired?'<div class="r-alert pad">以下为基线、接口或预算调整前的历史测量，不计入本版验收。请修订计划并重新验证。</div>':'')+inspect(data,false)
  }).catch(e=>{if(target.isConnected)target.textContent=e.message})
 }
 function pane(){
  const p=cur();last=null;
  if(history()){last={...demo,rows};return inspect(last,true)}
  if(!p)return blank('创建项目后从工程工作区添加设计模块。');
  const m=p.mods.find(x=>x.id===mid)||p.mods[0],s=p.state;
  if(offline&&(!p.drill||!m))return blank('当前为自建离线项目。请切换到随包项目演练，实际工程请使用团队服务。');
  if(!m)return card('电路设计验收',button('design','进入工程工作区','','prime'),blank('先添加电路模块，登记负责人、上游、工况和判据。'));
  mid=m.id;
  const a=s.contracts?.[mid],expired=E.outdated(s,m),issues=E.defects(s,m,3);
  const actions=(edit(p)&&(m.owner===actor()||p.role==='owner')?button('freeze',a?'修订计划':'提交验收计划'):'')+
   (review(p)&&a&&!expired&&!a.approved&&!a.returned&&![m.owner,a.author].includes(actor())?button('decidePlan','独立审查计划','','prime'):'');
  const heading=card('电路模块',`<select id="c-mid" aria-label="选择模块">${options(p.mods.map(x=>[x.id,x.name+' · '+x.label]),mid)}</select>`+(offline?button('nav','历史仿真','历史仿真'):button('ev-open','采集证据',mid)+button('previewCSV','只读核对 CSV')+button('design','工程工作区')),row('<b>'+esc(m.name)+'</b>'+small(m.owner+' / 规格 V'+m.v+' / '+(issues.join('，')||'本模块工程检查通过')),actions)+
  `<details><summary>规格、测试依据及验收计划　${a?'C'+a.revision+' · '+(expired?'已失效':a.approved?'已批准':a.returned?'已退回':'待复核'):'待提交'}</summary>${row('测试依据',esc(m.basis))}${row('计划指纹',esc(m.electrical.fingerprint))}${a?Object.entries(E.fields).map(([k,t])=>row(t,esc(a.fields[k]))).join('')+row('提交及复核',esc(a.author+' · '+a.change+' / '+(a.reviewer||'待审')+' '+(a.decision||''))):''}</details>`);
  if(offline){
   last=RelayDrill.detail(p,m);
   const can=edit(p)&&(p.role==='owner'||actor()===m.owner),ready=a?.approved&&!expired;
   const reviewReady=ready&&m.code==='pending'&&m.measurement>a.engineeringVersion;
   const next=!ready?(expired?'修订失效计划，再由唐言独立审查。':'请唐言独立审查计划。'):m.code==='done'?'已完成模块复核。':reviewReady?'请切换到唐言，独立复核本轮读数。':'由林清或周宁载入本版演练回归，核对工况和门限。';
   const tools=(ready&&can?button('drillLoad','载入演练回归',mid,'prime'):'')+(reviewReady&&review(p)&&![m.owner,m.electrical.runBy].includes(actor())?button('drillReview','复核本轮读数',mid,'prime'):'');
   const route=p.mods.map(x=>button('r-trace',x.name+' · '+x.label,x.id,x.id===mid?'prime':'')).join(m.sampleValues?'　':'　→　');
   const guide=card(p.pid==='REVIEW_RC'?'技术评审演练':p.pid==='LINK_RC'?'接口复验演练':m.sampleValues?'芯片预算复验演练':'时钟 IP 复验演练',(p.pid==='REVIEW_RC'?button('nav','AI 技术评审','AI 技术评审'):p.pid==='LINK_RC'?button('nav','接口协同','接口协同'):m.sampleValues?button('nav','芯片预算','芯片预算'):button('nav','变更评审','变更评审'))+button('nav','阶段质量','阶段质量'),
    '<div class="pad"><div class="r-path">'+route+'</div>'+small('模拟数据 · '+p.state.ips[0].name+' '+p.state.ips[0].version+' / R'+p.state.baseline+' · '+(p.state.changes.at(-1)?.reason||'本项目无关联变更'))+
    row(esc(next)+small('本轮来源 '+m.electrical.source+' / '+m.electrical.revision),tools)+'</div>');
   return guide+heading+inspect(last,false)
  }
  setTimeout(()=>{const target=document.querySelector('#c-detail');if(target&&cur()===p)loadReport(target,p,m)},0);
  return heading+'<div id="c-detail">读取最新工程判据…</div>'
 }
 function reports(p){
  if(offline)return '';
  const s=p.state,groups=E.stages(s.profile?.stage);
  if(!groups.length)return '';
  return card('同版签核报告',small('按工程版本、IP 基线及验收计划核对。'),groups.map(k=>{
   const it=s.signoffs?.[k],current=E.current(it,s,p);
   const state=!it?'待提交':!current?'需更新':it.approved?'已复核':it.returned?'退回':'待复核';
   return row('<b>'+E.labels[k]+'</b> '+tag(state,current&&it.approved?'ok':'warn')+small(it?it.result+' / '+it.author+' · '+it.name+' '+(it.decision||'')+(it.captured?.length?' · 关联采集 '+it.captured.map(x=>x.mid+'/'+x.run).join('、'):''):''),(it?button('reportFile','下载报告',k):'')+(edit(p)?button('upload','提交报告',k):'')+(current&&!it.approved&&!it.returned&&it.author!==actor()&&review(p)?button('judge','复核',k,'prime'):''))
  }).join(''))
 }
 async function action(a,v){
  const p=cur(),s=p?.state,m=p?.mods.find(x=>x.id===mid),record=s?.contracts?.[mid],item=s?.signoffs?.[v];
  if(a==='previewCSV')return modal('只读核对 · '+m.name,small('按当前工程计划检查本地文件。发送到本团队服务核对，不写入工程或更新验收。')+'<label>测量 CSV<input type="file" name="csv" required accept=".csv"></label><label>ChipSkills 轮次（多轮必填）<input name="round"></label>','核对',async data=>{
   if(!data.csv?.size||data.csv.size>8000000)throw Error('请选择非空且不超过 8 MB 的 CSV');
   const out=await api('previewCSV',{pid:p.pid,mid,version:p.version,csv:await data.csv.text(),round:data.round.trim()});
   if(!document.querySelector('#box').open||cur()!==p)return;
   modal('只读结果 · '+m.name,tag('通过 '+out.pass+' / '+out.total,out.pass===out.total?'ok':'warn')+small('有效 '+out.valid+' · 超限 '+out.failed+' · 缺证 '+(out.total-out.valid)+' · 未写入工程。')+small('文件摘要 '+out.hash)+(out.issues.length?table(['工况','指标','问题'],out.issues.slice(0,80).map(x=>[esc(x.case),esc(x.key),esc(x.error)]))+small('显示前 80 项。'):''))
  });
  if(a==='drillLoad')return modal('载入演练回归 · '+m.name,small('以下为虚构演练数据，用于演练如何发现证据错误。真实工程在团队工作区导入。')+select('演练文件','variant',[['ok','本版完整记录'],...(m.corrected?[['reduced',p.pid==='REVIEW_RC'?'改版后复测 · 降低采样开关功耗':'改版后复测 · 降低转换核心功耗']]:[]),['old','旧版报告'],['missing','缺少首项测量'],['unit','首项单位错误'],['fail','首项超限']])+area('处理依据','reason','按已批准计划演练复验'),'载入并核对',d=>drillRun(mid,d.variant,d.reason));
  if(a==='drillReview')return modal('独立复核 · '+m.name,small('本轮 '+m.electrical.source+' · '+m.electrical.pass+'/'+m.electrical.total+' 项通过')+select('决定','choice',[['reject','退回'],['approve','确认本轮读数']])+area('复核意见','reason'),'记录决定',d=>drillRun(mid,d.choice,d.reason));
  if(a==='download'&&last)return file('ChipRelay-'+(history()?'RELAY8':p.pid+'-'+mid)+'-验收明细.json',JSON.stringify({context:history()?'随包案例':{exercise:offline,pid:p.pid,version:p.version,contract:record,baseline:s.baseline},...last},null,2));
  if(a==='freeze'){
   return modal('提交验收计划 · '+m.name,small('冻结当前 '+m.electrical.cases+' 个工况、'+m.electrical.total+' 项判据。批准后需提交新测量。')+Object.entries(E.fields).map(([k,t])=>area(t,k,offline&&E.outdated(s,m)?(m.sampleContract&&record?.fields[k]||RelayDrill.fields(p,m)[k]):record?.fields[k]||'')).join('')+area('提交或修订原因','reason'),'提交独立审查',d=>save({kind:'contract',mid,fields:d,reason:d.reason}))
  }
  if(a==='decidePlan'||a==='judge'){
   const isPlan=a==='decidePlan';
   const body=isPlan?Object.entries(E.fields).map(([k,t])=>row(t,esc(record.fields[k]))).join('')+row('指标',esc(m.metrics.join('，')))+row('工况',esc(last?.plan?.cases.join('、')||'')):row('报告',esc(item.name))+row('内容摘要',esc(item.digest))+row('适用范围',esc(item.scope))+row('工程结论',esc(item.result))+button('reportFile','下载原件',v);
   if(isPlan&&!last)throw Error('请等待工程明细加载完成');
   return modal('独立审查',body+select('决定','choice',[['reject','退回'],['yes','核对后批准']])+area('审查意见','reason'),'记录决定',d=>save({kind:isPlan?'contractDecision':'evidenceDecision',mid,category:v,digest:item?.digest,approve:d.choice==='yes',reason:d.reason}))
  }
  if(a==='upload')return modal(E.labels[v],'<label>报告文件（最大 8 MB）<input name="attachment" type="file" required accept=".pdf,.txt,.csv,.rpt,.log,.json"></label>'+field('报告结论及未关闭项','result')+area('覆盖范围、运行版本和依据','reason'),'提交报告',async d=>{
    const f=d.attachment;if(!f?.size||f.size>8388608)throw Error('请选择不超过 8 MB 的非空报告');
    const content=await new Promise((ok,fail)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=fail;r.readAsDataURL(f)});
    return save({kind:'evidence',category:v,content,filename:f.name,result:d.result,reason:d.reason},p)
  });
  if(a==='reportFile'){
   const r=await api('circuitFile',{pid:p.pid,digest:item.digest});
   return file(item.name,Uint8Array.from(atob(r.content),x=>x.charCodeAt(0)),'application/octet-stream')
  }
  if(!last)return;
  if(a==='metric'){metric=v;focus=''}else if(a==='point')focus=v;else if(a==='side'){pick=v;focus=''}else if(a==='find')query=document.querySelector('#c-query')?.value||'';
  const node=document.querySelector(offline?'article .electric':'#c-detail');
  if(offline)render();else if(node)node.innerHTML=inspect(last,false);
  if(a==='point')document.querySelector('.readout')?.scrollIntoView({block:'center',behavior:'smooth'})
 }
 function change(k,v){if(k==='c-mid'){mid=v;focus='';metric='';query='';mode='all';render()}else if(k==='c-mode'){mode=v;action('find','').catch(notify)}}
 return {pane,reports,action,change,focus(id,key,c){mid=id;metric=key||'error_pct';focus=c||'';mode='all';query='';pick=focus.startsWith('pre ')?'pre':'post';last=null;seq++}}
}
})();
