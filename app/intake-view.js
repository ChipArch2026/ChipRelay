'use strict';
(function(root){
 const I=root.EvidenceIntake,F=root.ChipBudget.fmt;
 function create(kit){
  const {cur,actor,offline,esc,tag,small,card,table,row,button,blank,modal,area,select,box,save,render,trace,api,token,toast,refresh,open}=kit;
  let revision=2,fault='',mid='',session='',pending=null,shown=null,focus='C120';
  const stamp=p=>JSON.stringify([actor(),...token(p)]);
  const active=(p,m)=>p&&p.mods.find(x=>x.id===m);
  const download=(name,data)=>{const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  const pill=(a,name,id,on)=>button(a,name,id,on?'ev-chosen':'');
  const sign=x=>x>0?'+'+F(x):F(x);
  const pre=t=>'<pre class="ev-raw">'+esc(t)+'</pre>';
  const short=h=>h?.slice(0,12)+'…';
  const readJSON=async f=>{if(!f?.size||f.size>46000000)throw Error('请选取有效大小的采集文件');try{return JSON.parse(await f.text())}catch{throw Error('文件无法解析，请使用采集工具生成的 JSON')}};
  const apiFor=(op,p,x={})=>api('capture'+op,{pid:p.pid,mid,stamp:token(p),...x});
  const files=(v)=>'<details class="ev-files"><summary>查看 '+Object.keys(v.inputs).length+' 份输入指纹与指标映射</summary>'+
   table(['源文件','SHA-256'],Object.entries(v.inputs).map(([k,h])=>[esc(k),'<code>'+esc(h)+'</code>']))+
   table(['工程指标','测量名','原始单位','工程判据'],v.metrics.map(k=>[esc(k.key),esc(k.alias),esc(k.rawUnit),esc(k.op+' '+k.limit+' '+k.unit)]))+
   table(['工况','测试台','原始输出'],v.jobs.map(j=>[esc(j.name),esc(j.bench),esc(j.log)]))+'</details>';
  function sample(){
   const z=root.IntakeSamples[revision-1],records=new Map(structuredClone(z.records));
   if(fault==='missing')records.delete('C120');
   if(fault==='mixed'){
    const alternate=new Map(root.IntakeSamples[2-revision].records).get('C120');
    if(alternate.hash!==records.get('C120').hash)records.set('C120',{error:'其他版本日志 · 摘要不符',hash:alternate.hash})
   }
   if(fault==='fail')records.get('C120').exit=1;
   const result=I.evaluate(z.spec,z.id,records);
   return {result,spec:z.spec,records,example:z}
  }
  function counter(label,value,den,note,bad){
   return '<div class="ev-count'+(bad?' ev-bad':'')+'"><span>'+esc(label)+'</span><strong>'+esc(value)+'<em> / '+esc(den)+'</em></strong>'+small(note)+'</div>'
  }
  function report(d){
   const r=d.result,spec=d.spec,logs=d.records,ok=r.complete&&!r.failed;
   const summary='<div class="ev-summary">'+counter('工况已执行',r.executed,r.cases.length,'日志与执行状态',r.executed!==r.cases.length)+counter('有效读数',r.valid,r.total,'已提取且单位可用',!r.complete)+counter('指标达标',r.pass,r.total,'有效读数中超限 '+r.failed+' 项',r.pass!==r.total)+counter('完整工况',r.cases.filter(c=>c.valid===c.total).length,r.cases.length,'按冻结矩阵核对',!r.complete)+'</div>';
   const k=r.cases.find(c=>c.name===focus)||r.cases[0];focus=k.name;
   const start=Math.floor(r.cases.indexOf(k)/10)*10;
   const selection='<div class="ev-actions">'+(start?button('ev-at','上一组',String(start-1)):'')+r.cases.slice(start,start+10).map(c=>pill('ev-case',c.name+(c.passed===c.total?'':' · 有异常'),c.name,c.name===focus)).join('')+(start+10<r.cases.length?button('ev-at','下一组',String(start+10)):'')+'</div>';
   const summaryRows=spec.metrics.map((m,i)=>{
    const x=r.worst[i],n=x?.margin==null?0:Math.min(100,Math.max(0,100*(1-x.margin/Math.max(Math.abs(x.limit),Math.abs(x.value),1e-18))));
    return [esc(m.key)+small(m.alias+' · '+m.rawUnit+' → '+m.unit),x?button('ev-case',x.case,x.case,'link'):'—',x?esc(F(x.value)+' '+m.unit):'—',esc(m.op+' '+F(m.limit)+' '+m.unit),x?'<b class="'+(x.margin<0?'ev-red':'')+'">'+esc(sign(x.margin)+' '+m.unit)+'</b><div class="ev-bar"><i class="'+(x.margin<0?'warn':'')+'" style="width:'+n+'%"></i></div>':'—']
   });
   const worst='<div class="ev-worst">'+card(r.complete?'各项最小裕量':'已有读数的最小裕量',tag(r.complete?ok?'已采集 · 仍需工程复核':'含超限 · 可留档':'证据不完整 · 禁止写入',ok?'ok':'warn'),table(['指标','对应工况','读数','冻结判据','裕量'],summaryRows))+'</div>';
   const log=logs.get(k.name),cells=r.rows.filter(y=>y.case===k.name);
   const lines=log?.text?.split(/\r?\n/)||[];
   const raw=cells.map(x=>'<div class="ev-source"><div><b>'+esc(x.key)+'</b>'+small(x.line?(spec.mode==='json'?'第 '+x.line+' 条':'第 '+x.line+' 行'):'未提取')+'</div><code>'+esc(x.line?spec.mode==='json'?x.alias+' = '+x.raw+' '+x.rawUnit:lines[x.line-1]:x.error)+'</code><div><b>'+esc(x.value===null?'—':F(x.value)+' '+x.unit)+'</b>'+small(x.error||'符合判据')+'</div></div>').join('');
   const sources=card('工况与原始记录',selection,'<div class="ev-strip"><b>'+esc(k.name)+'</b>　'+esc(k.bench+'　→　'+k.log)+'　'+(k.error?tag(k.error,'warn'):tag('已提取 '+k.valid+' / '+k.total,'blue'))+'</div>'+raw+
    (log?.text?'<div class="ev-foot">'+button('ev-log','打开原始文件',k.name,'link')+' '+esc('SHA-256  '+short(log.hash))+(offline?button('ev-deck','查看该工况测试台',k.name,'link'):'')+'</div>':'')+files(spec));
   return summary+worst+sources
  }
  function demo(){
   const d=sample();shown=d;
   const toggles=[['','完整记录'],['missing','缺少工况'],['mixed','混入旧版'],['fail','执行失败']].map(([v,l])=>pill('ev-fault',l,v,fault===v)).join('');
   const pair=root.IntakeSamples.map(z=>I.evaluate(z.spec,z.id,new Map(z.records)).worst[0]);
   return '<div class="ev-page"><div class="ev-header"><div><b>RC 前端 · 两版原始记录复算</b>'+small('IC251 历史归档　/　ngspice 瞬态分析　/　3 个工况 × 3 个指标')+'</div><div class="ev-actions">'+[1,2].map(n=>pill('ev-rev','R'+n,''+n,revision===n)).join('')+button('ev-export','导出核对结果','','prime')+'</div></div>'+
    '<div class="ev-lab"><div class="ev-actions"><b>采集演练</b>'+toggles+'</div><p>'+esc(fault?({missing:'移除 C120 后，余下 6 项读数达标，整批仍缺 3 项。',mixed:'模拟将另一版 C120 日志放进当前批次。结束记录的文件摘要不匹配，该工况不计入覆盖。',fail:'模拟 C120 仿真异常退出。即使文件里有数值，也不作为有效读数。'})[fault]:'按历史清单校验文件并重读日志。可模拟异常，原始文件保持不变。')+'</p></div>'+
    report(d)+'<div class="ev-comparison"><b>设计变化 · R1 → R2</b><p>输入滤波电阻从 1 kΩ 调至 1.5 kΩ。C120 的滤波延时从 '+F(pair[0].value)+' ns 增至 '+F(pair[1].value)+' ns，R2 距 3 ns 上限还剩 '+F(pair[1].margin)+' ns。</p>'+small('对照使用两版完整历史记录。故障选项仅改变本页演练，原样本没有现场进程退出码，执行状态根据历史记录和日志完成标志复原。')+'</div></div>'
  }
  function pane(p){
   if(offline)return demo();
   if(!p?.mods.length)return blank('请先在工程工作区添加模块。');
   if(session!==stamp(p)){pending=null;shown=null;session=stamp(p)}
   const m=active(p,mid)||p.mods[0];mid=m.id;
   const v=I.latest(p.state,mid),c=p.state.contracts?.[mid],editable=I.edit({...p,actor:actor()},m);
   const ready=c?.approved&&!root.CircuitPolicy.outdated(p.state,m),current=I.current(p.state,p,m,v);
   const can=current&&v.approved,judge=current&&!v.approved&&!v.returned&&['owner','reviewer'].includes(p.role)&&![v.actor,m.owner].includes(actor());
   const state=!ready?'先批准验收计划':!v?'待生成方案':!current?'版本已变化':v.returned?'已退回':can?'已批准':'待独立复核';
   const h='<div class="ev-header"><div><b>'+esc(m.name)+'</b>'+small('工程 V'+p.version+'　/　基线 R'+p.state.baseline+'　/　验收计划 '+(c?'C'+c.revision:'未登记'))+'</div><div class="ev-actions">'+p.mods.map(y=>pill('ev-open',y.name,y.id,y.id===mid)).join('')+'</div></div>';
   const tasks=(ready&&editable?button('ev-template','下载模板')+button('ev-prepare','提交采集方案'):'')+(judge?button('ev-decide','独立复核','','prime'):'')+(can&&editable?button('ev-ticket','下载采集单')+button('ev-preview','预览证据包','','prime'):'')+button('ev-trace','电路验收');
   const plan=card('采集方案',tag(state,can?'ok':'warn'),'<div class="ev-pad"><div class="ev-actions">'+tasks+'</div>'+
    (v?'<p>'+esc('F'+v.rev+'　·　'+v.spec.tool+'　·　'+v.actor+' 提交　·　'+(v.decision?v.decision.actor+' / '+v.decision.reason:v.reason))+'</p>'+small(v.spec.contract.spec+' · '+v.spec.contract.bench+' · '+v.spec.contract.window)+files(v.spec):'<p>从批准的验收计划下载模板。用采集工具计算网表、测试台和模型摘要，提交方案并交给独立成员复核。批准后可从仿真目录自动收集结果。</p>')+
    small('流程说明见软件包内《工程证据采集手册》。网表、模型和测试台保留在本地，证据包包含原始输出。')+'</div>');
   const batches=p.batches.filter(x=>x.mid===mid);
   const hist=card('已归档批次',tag(batches.length+' 批'),batches.length?batches.map(b=>row('<b>'+esc(b.batch)+'</b>'+small('工程 V'+b.seq+' · '+b.actor),button('ev-archive','复算原件',String(b.seq))+button('ev-download','下载原件',String(b.seq)))).join(''):blank('尚无归档批次。'));
   const r=shown?.result;
   const detail=r?'<div class="ev-lab"><div class="ev-actions"><b>'+esc((pending?'只读预览 · ':'归档复算 · ')+r.run)+'</b>'+button('ev-export','导出核对结果')+(pending&&r.complete?button('ev-commit','确认写入工程','','prime'):'')+'</div>'+small(pending?'写入将生成新的工程测量，影响依赖该模块的下游。完整的超限结果会保留为未达标。':'历史批次按当时的冻结判据复算，不代表当前版本通过。')+'</div>'+report(shown):'';
   return '<div class="ev-page">'+h+plan+detail+hist+'</div>'
  }
  function show(v,b,result){
   const records=new Map(b.records.map(x=>[x.case,{hash:x.hash,text:new TextDecoder().decode(Uint8Array.from(atob(x.data),c=>c.charCodeAt(0)))}]));
   shown={spec:v.spec,records,result};focus=result.worst.find(Boolean)?.case||result.cases[0].name
  }
  async function action(a,id){
   if(a==='ev-rev'){revision=Number(id);fault='';focus='C120';return render()}
   if(a==='ev-fault'){fault=id;focus='C120';return render()}
   if(a==='ev-open'){mid=id;pending=null;shown=null;return open()}
   if(a==='ev-at'||a==='ev-case'){focus=a==='ev-case'?id:shown.spec.jobs[+id].name;render();document.querySelector('.ev-strip')?.scrollIntoView({block:'center'});return}
   if(a==='ev-export')return download(shown.result.run+'-核对结果.json',{mode:offline?'历史演练':pending?'只读预览':'归档复算',scenario:offline?fault||'original':undefined,spec:shown.spec,result:shown.result});
   if(a==='ev-log'){
    const z=shown.records.get(id);return modal('原始文件 · '+id,small('SHA-256　'+z.hash)+pre(z.text))
   }
   if(a==='ev-deck'&&offline){const n=shown.spec.jobs.find(x=>x.name===id).bench;return modal(n,small(shown.spec.inputs[n])+pre(shown.example.files[n]))}
   const p=cur(),m=active(p,mid),v=I.latest(p.state,mid),key=stamp(p),mod=mid;
   const fresh=()=>{if(!cur()||key!==stamp(cur())||mid!==mod)throw Error('项目或版本已变更，请重新打开')};
   if(a==='ev-trace')return trace(mid);
   if(a==='ev-template'){const t=await apiFor('Template',p);fresh();return download('template.json',t)}
   if(a==='ev-ticket')return download('approved.json',v);
   const file='<label>选择 JSON 文件<input name="data" type="file" accept=".json" required></label>';
   if(a==='ev-prepare')return modal('提交采集方案',small('采集方案生效后，本模块需有同版原始日志才能完成阶段验收。提交新方案会使当前签核报告需要重审。')+file+area('冻结依据','reason'),'提交独立复核',async d=>{
    const spec=await readJSON(d.data);fresh();await save({kind:'capturePlan',mid,spec,reason:d.reason},p)
   });
   if(a==='ev-decide')return modal('复核采集方案 · F'+v.rev,small(v.actor+' · '+v.reason)+pre(JSON.stringify(v.spec,null,2))+select('复核决定','choice',[['no','退回修订'],['yes','批准采集']])+area('复核意见','reason'),'确认决定',d=>save({kind:'captureDecision',mid,hash:v.hash,rev:v.rev,reason:d.reason,approve:d.choice==='yes'},p));
   if(a==='ev-preview')return modal('只读预览',small('将上传到本团队服务核对，包含原始日志。预览不会写入工程。')+file,'解析原始文件',async d=>{
    const bundle=await readJSON(d.data);fresh();
    const x=await apiFor('Preview',p,{bundle});fresh();if(!box.open)return;
    show(v,bundle,x.result);pending={bundle,id:x.id};box.close();render()
   });
   if(a==='ev-commit'&&pending){
    const saved=pending;
    return modal('写入工程 · '+shown.result.run,small('有效 '+shown.result.valid+' 项，超限 '+shown.result.failed+' 项。写入后须在工程工作区提交独立复核。确认当前批次来自所选设计和冻结测试台。'),'确认写入',async()=>{
     fresh();const r=await apiFor('Commit',p,{...saved,confirm:true});box.close();shown=pending=null;await refresh();toast('已归档工程 V'+r.seq+'，等待工程复核')
    })
   }
   if(a==='ev-archive'||a==='ev-download'){
    const x=await apiFor('Archive',p,{seq:Number(id)});fresh();
    if(a==='ev-download')return download(x.bundle.run+'-原始档案.json',x);
    pending=null;show(x.plan,x.bundle,x.result);return render()
   }
  }
  return {pane,action}
 }
 root.EvidenceView={create}
})(globalThis);
