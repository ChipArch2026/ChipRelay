'use strict';
(function(root){
 const T=root.TechReview;
 function demo(p,due){
  root.RelayInterfaceView.demo(p,due);
  p.goal='跨团队审查采样模式的稳态功耗与上电边界';
  const put=(a,actor='周宁',role='owner')=>p.state=root.Portfolio.apply(p.state,a,{...p,actor,role,time:new Date().toISOString()});
  for(const [i,m] of p.mods.entries()){
   const key='采样功耗',limit=[4,6,2][i];m.plan.metrics.push({key,unit:'mW',op:'<=',limit});m.metrics.push(key+' ≤ '+limit+' mW');
   m.sampleValues[key]=[[2.7,3.2,3.4],[4.1,4.2,5.4],[1.1,1.3,1.4]][i];
   if(i===1)m.corrected={采样功耗:[4.1,4.2,4.3]};
   m.electrical.total+=m.plan.cases.length;m.electrical.fingerprint='REVIEW-'+m.id+'-v2';
   const fields={...m.sampleContract,window:'持续采样，稳定后 100–200 µs 求各独立供电支路平均功耗。另按命令到实际开关导通核对时限。'};
   m.sampleContract=fields;
   put({kind:'contract',mid:m.id,fields,reason:'增加采样支路读数'},m.owner,i===0?'owner':'editor');
   put({kind:'contractDecision',mid:m.id,approve:true,reason:'核对演练测量计划'},'唐言','reviewer')
  }
  p.version++;
  for(const m of p.mods){root.RelayDrill.measure(p,m,'ok',m.owner);m.code='done';m.label='已复核';m.electrical.reviewBy='唐言'}
  const original=root.RelayInterface.latest(p.state.interfaces[0]).plan;
  put({kind:'interfacePlan',id:'IF001',revision:1,reason:'关联新增测量后的工程版本',plan:original});
  put({kind:'budgetPlan',reason:'按同工况分解独立供电支路',plan:{name:'整片采样功耗',limit:10,unit:'mW',mode:'sum',source:'S3 产品规格 R2 · §3.1（演练）',conditions:'持续采样 1 MS/s，100–200 µs 平均',rationale:'三个不重叠支路，预留 0.5 mW',parts:p.mods.map((m,i)=>({mid:m.id,key:'采样功耗',cap:[3.5,4.5,1.5][i]}))}});
  put({kind:'budgetDecision',id:'B001',revision:1,approve:true,reason:'确认总额和支路边界'},'唐言','reviewer');
  put({kind:'issue',id:'ECO-031',name:'CTRL',process:'演练工艺',from:'3.0',to:'3.1',reason:'调整欠压后的采样使能释放顺序',tests:'核对最早释放时间\n复验接收域最晚就绪边界',allowHold:true,due});
  return p
 }
 function create(kit){
  const {cur,actor,model,offline,esc,tag,small,card,table,row,button,blank,modal,field,area,select,box,save,render,trace,loadReviewDemo,api,token,plus,toast,jump}=kit;
  let filter='all',project='',draft=null,index=0;
  const stamp=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
  const mine=(p,a)=>p.members.some(x=>x.name===a&&['editor','owner'].includes(x.role));
  const reviewer=p=>['owner','reviewer'].includes(p.role);
  const items=p=>T.scan(p.state,p);
  const latest=p=>T.plans(p.state).at(-1);
  const isCurrent=(p,r)=>T.current(p.state,p,r);
  const approved=(p,r)=>!r?'待发布':!isCurrent(p,r)?'依据已变更':r.returned?'已退回':r.approved?'已独立复核':'待独立复核';
  const open=p=>T.jobs(p.state).filter(x=>!x.closed);
  const header=p=>p.name+'　·　工程 V'+p.version+' / 基线 R'+p.state.baseline;
  const draftKey=p=>JSON.stringify([actor(),model(),token(p)]);
  const suggestion=(p,all)=>{
   if(draft&&draft.key===draftKey(p)&&draft.expires>Date.now())return draft;
   const e=root.TechExample;
   if(offline&&!latest(p)&&p.pid==='REVIEW_RC'&&e&&JSON.stringify(e.evidence)===JSON.stringify(T.packet(all))){try{T.validate(e.advice,all);return {...e,replay:true}}catch{return null}}
   const r=latest(p);
   return r&&isCurrent(p,r)&&r.ai?r.ai:null
  };
  const clarity=(p,r)=>tag(approved(p,r),r?.approved&&isCurrent(p,r)?'ok':r&&!isCurrent(p,r)?'warn':'blue');
  function summary(p){
   const r=latest(p),pending=open(p);
   return r?card('技术评审',button('tr-open','查看评审',p.pid,'link'),row(esc(r.id+' · '+r.items.length+' 项风险 · '+pending.length+' 项未结整改')+small(T.blockers(p.state,p).join(' · ')),clarity(p,r))):''
  }
  function overview(ps){
   const list=ps.filter(p=>latest(p));
   if(!list.length)return '';
   return card('技术评审与整改',tag('已发起 '+list.length+' 项目','blue'),table(['芯片项目','最新报告','状态','未关闭整改','逾期'],list.map(p=>[button('tr-open',p.name,p.pid,'link'),esc(latest(p).id),clarity(p,latest(p)),String(open(p).length),String(open(p).filter(x=>x.due<plus(0)).length)])))
  }
  function sourceText(x){
   const a=x.source;
   return [T.labels[x.type],a.id,a.rev?'V'+a.rev:'',a.contract?'计划 C'+a.contract:'',a.metric,a.peakCase||a.case].filter(Boolean).join(' · ')
  }
  function advice(ai,all){
   if(!ai)return '';
   const a=ai.advice,x=all.find(z=>z.ref===a.focus);
   if(!x)return '';
   return '<section class="tr-ai"><div class="tr-ai-title"><b>'+esc(ai.replay?'本机模型实测回放':ai.receipt?'本机模型建议 · 尚未采纳':'报告已采用的模型建议')+'</b>'+tag(ai.model,'blue')+'</div><div class="tr-call">'+button('tr-detail',x.ref+'　'+x.title,x.ref,'link')+'</div><p>'+esc(a.why+' · '+T.explain(x,a.why))+'</p><div class="tr-method"><b>'+esc(a.check)+'</b>　'+esc(T.method(x,a.check))+'</div>'+(a.hypothesis?'<p><b>模型假设 · 待验证</b>　'+esc(a.hypothesis)+'</p><p><b>建议复验</b>　'+esc(a.nextCheck)+'</p>':'')+small(stamp(ai.time)+' · '+(ai.replay?'虚构项目历史推理，仅供演练。':'')+ (a.hypothesis?'模型生成假设与复验建议，须人工核对。':'模型选择证据、视角和方法，解释与步骤来自工程规则。')+' 输入摘要 '+ai.input.slice(0,14)+'…')+'</section>'
  }
  function issue(p,x,r){
   const task=open(p).find(z=>z.key===x.key),can=p.role==='owner'&&isCurrent(p,r)&&!r.returned;
   return '<div class="tr-item"><div class="tr-ref">'+tag('P'+x.level,['warn','blue',''][x.level])+'<b>'+esc(x.ref)+'</b></div><div class="tr-subject">'+
    '<div class="tr-line"><strong>'+esc(x.title)+'</strong>'+tag(x.trend)+'</div><div class="tr-detail">'+esc(x.detail)+'</div>'+small(sourceText(x))+'</div>'+
    '<div class="tr-assignee"><b>'+esc(task?.owner||x.owner||'待分派')+'</b>'+small(task?task.id+' · '+task.due:'建议责任人')+'</div><div class="tr-ops">'+button('tr-detail','查看证据',x.ref,'link')+
    (task?button('tr-job',task.proof?'查看复验':'跟踪整改',task.id):can?button('tr-assign','分派整改',x.ref):'')+'</div></div>'
  }
  function jobs(p){
   const all=T.jobs(p.state);if(!all.length)return '';
   return card('整改与复验',tag(open(p).length+' 项未关闭',open(p).length?'warn':'ok'),[...all].reverse().map(j=>{
    const status=j.closed?'已关闭':j.proof?!isCurrent(p,j.proof)?'复验依据失效':'待独立复核':j.due<plus(0)?'已超期':'整改中';
    return row('<b>'+esc(j.id+' · '+j.title)+'</b>'+small(j.owner+' · '+j.due+' · 来源 '+j.report+' / '+j.ref),tag(status,j.closed?'ok':'warn')+' '+button('tr-job','查看进度',j.id))
   }).join(''))
  }
  function pane(p){
   if(project!==p.pid){filter='all';project=p.pid;index=0;draft=null}
   const s=p.state,all=items(p),r=latest(p),ai=suggestion(p,all),own=p.role==='owner',ready=s.profile&&own&&(!r||!isCurrent(p,r)||r.returned);
   const current=isCurrent(p,r),allow=current&&!r.approved&&!r.returned&&reviewer(p)&&actor()!==r.actor;
   const groups=[['all','全部风险',all.length],...T.levels.map((label,i)=>[String(i),label,all.filter(x=>x.level===i).length]),['mine','与我相关',all.filter(x=>x.owner===actor()||open(p).some(j=>j.key===x.key&&j.owner===actor())).length]];
   const list=all.filter(x=>filter==='all'||String(x.level)===filter||filter==='mine'&&(x.owner===actor()||open(p).some(j=>j.key===x.key&&j.owner===actor())));
   if(index>=list.length)index=0;
   const sample=offline&&p.pid!=='REVIEW_RC'?button('tr-demo','切换到独立评审演练'):'';
   const actions=sample+(!offline&&ready&&model()&&all.length?button('tr-preview','预览模型输入'):'')+button('tr-export','导出评审档案')+(ready?button('tr-publish','发布评审','','prime'):allow?button('tr-decide','独立复核','','prime'):'');
   const topline='<div class="tr-toolbar"><div>'+clarity(p,r)+' '+esc(r?.id||'工作草稿')+'</div><div>'+actions+'</div></div>';
   const stats='<section class="tr-summary"><div class="tr-facts"><b>本版技术风险</b>'+small('工程 V'+p.version+'　/　IP 基线 R'+s.baseline+'　/　'+(root.Portfolio.stages[s.profile?.stage]||'待登记阶段'))+'</div><div class="tr-groups">'+groups.map(([id,title,count])=>'<button data-a="tr-filter" data-v="'+id+'" aria-pressed="'+(filter===id)+'"><span>'+esc(title)+'</span><b>'+count+'</b></button>').join('')+'</div></section>';
   const guidance=!s.profile?'请先登记项目计划。':!r?'当前由工程规则生成。发布后可以分派整改，P0 风险须先明确责任人才能复核。':!current?'依据已变化。旧报告仍可查阅，请以当前数据重新发布评审。':r.returned?'上轮评审已退回，请处理意见后重新发布。':r.approved?'本版技术评审已复核。每项整改仍须通过复验，阶段质量另行审批。':'负责人分派 P0 整改，独立复核人确认评审范围。';
   const banner='<div class="tr-notice">'+esc(guidance)+' '+button('nav',!s.profile?'登记计划':'阶段质量',!s.profile?'项目计划':'阶段质量','link')+'</div>';
   const scope=small('核对 '+p.mods.length+' 个模块、'+(s.chipBudgets?.length||0)+' 项预算、'+(s.interfaces?.length||0)+' 条接口、'+s.changes.length+' 项变更。风险等级由工程规则确定。');
   const pager=(index?button('tr-page','上一页',String(index-20)):'')+(index+20<list.length?button('tr-page','下一页',String(index+20)):'');
   const panel=card('证据与处置',tag(list.length+' 项')+pager,(list.length?list.slice(index,index+20).map(x=>issue(p,x,r)).join(''):blank(all.length?'当前筛选下没有风险。':'已登记范围内未检出风险，请继续核对阶段要求。'))+'<div class="tr-foot">'+scope+'</div>');
   const help=offline&&p.pid==='REVIEW_RC'?'<details class="tr-guide"><summary>演练步骤 · 从证据到整改复核</summary><p>周宁发布评审，分别为两个 P0 项分派整改。切换唐言独立复核。在采样开关中载入改版复测，按依赖顺序复核采样开关和数据锁存。回到本页核对复验、重新发布。示例不生成现场签核结论。</p></details>':'';
   const aiInfo=ai?advice(ai,all):'<div class="tr-note">'+esc(offline?'离线演练仅运行工程规则。项目证据与预录样本一致时，可查看本机模型实测回放。':model()?'本机模型 '+model()+' · 仅在负责人预览并确认后发送匿名摘要。':'未连接本机模型，当前使用工程规则。')+'</div>';
   const archive=r?card('已发布报告',tag(T.plans(s).length+' 版'),[...T.plans(s)].reverse().map(t=>row('<b>'+esc(t.id+' · 工程 V'+t.version+' / R'+t.basis[2])+'</b>'+small(t.actor+' · '+stamp(t.time)+' · '+(t.ai?t.ai.model:'规则核对')+' · '+t.reason),clarity(p,t)+' '+button('tr-report','查看报告',t.id)+button('tr-document','下载报告',t.id))).join('')):'';
   return '<div class="tr-page">'+topline+stats+banner+aiInfo+help+panel+jobs(p)+archive+'</div>'
  }
  function download(name,data,mime='application/json'){
   const node=document.createElement('a');node.download=name;node.href=URL.createObjectURL(new Blob([data],{type:mime}));node.click();setTimeout(()=>URL.revokeObjectURL(node.href),5000)
  }
  function breakdown(x){
   if(!x.breakdown?.length)return '';
   return '<h3>同工况贡献 · '+esc(x.source.case)+'</h3>'+x.breakdown.map(b=>'<p><b>'+esc(b.name)+'</b>　'+esc(root.ChipBudget.fmt(b.value)+' / '+root.ChipBudget.fmt(b.cap)+' '+b.unit)+small([b.mid,b.key,b.source,b.run].filter(Boolean).join(' · '))+'</p>').join('')
  }
  function body(p,r){
   return '<h2>'+esc(p.name+' · '+r.id)+'</h2><p>'+esc('工程 V'+r.version+' / IP 基线 R'+r.basis[2]+' / '+root.Portfolio.stages[r.basis[3]]+' · '+r.actor+' · '+stamp(r.time))+'</p><p>'+esc(r.reason)+'</p>'+
    '<p>'+esc(r.approved?'已独立复核':r.returned?'已退回':'待复核')+'　'+esc(r.decision?r.decision.actor+' · '+stamp(r.decision.time)+' · '+r.decision.reason:'')+'</p>'+
    (r.ai?'<h3>采纳的本机模型建议</h3><p>'+esc(r.ai.model+' · '+r.ai.advice.focus+' · '+r.ai.advice.why)+'</p><p>'+esc('工程依据 · '+T.explain(r.items.find(x=>x.ref===r.ai.advice.focus),r.ai.advice.why))+'</p><p>'+esc('工程步骤 · '+r.ai.advice.check+' · '+T.method(r.items.find(x=>x.ref===r.ai.advice.focus),r.ai.advice.check))+'</p>'+(r.ai.advice.hypothesis?'<p>'+esc('模型假设 · 待验证　'+r.ai.advice.hypothesis)+'</p><p>'+esc('建议复验　'+r.ai.advice.nextCheck)+'</p>':'')+small('输入摘要 '+r.ai.input):'')+
    '<h3>本版风险 · '+r.items.length+' 项</h3>'+r.items.map(x=>'<div class="tr-print"><b>'+esc(x.ref+' / P'+x.level+' · '+x.title)+'</b>'+small('建议责任人 '+x.owner+' · '+x.trend+' · '+sourceText(x))+'<p>'+esc(x.detail)+'</p><p>'+esc(x.action)+'</p>'+breakdown(x)+small([x.source.document,x.source.source,x.source.run,x.source.capture?.digest,x.source.report].filter(Boolean).join(' · '))+'</div>').join('')+
    (r.disappeared.length?'<h3>上版出现、本版未检出</h3>'+r.disappeared.map(z=>'<p>'+esc(r.previous+' / '+z.ref+' · '+z.title)+'</p>').join('')+small('未检出不代表人工确认关闭。'):'')+
    '<h3>当前整改进度</h3>'+T.jobs(p.state).filter(j=>j.report===r.id||r.items.some(x=>x.key===j.key)).map(j=>'<p>'+esc(j.id+' · '+j.report+'/'+j.ref+' · '+j.owner+' · '+j.due+' · '+(j.closed?'已关闭':j.proof?isCurrent(p,j.proof)?'已提交复验':'复验依据失效':'整改中'))+'</p>'+small(j.reason)+j.events.map(e=>small(stamp(e.time)+' · '+e.actor+' · '+e.kind+' · '+(e.owner?e.owner+' / '+e.due+' · ':'')+e.reason+(e.source?' · '+e.source:''))).join('')).join('')+small('风险按发布时的源数据冻结，整改进度取自导出时。本报告不代替工程或流片签核。')
  }
  function assign(p,r,x,j){
   const people=p.members.filter(m=>['owner','editor'].includes(m.role)).map(m=>m.name);
   modal(j?'改派整改 · '+j.id:'分派整改 · '+r.id+'/'+x.ref,'<b>'+esc(j?.title||x.title)+'</b>'+select('责任人','owner',people,j?.owner||x.owner)+field('到期日期','due',j?.due||plus(5),'date')+area('整改要求及复验依据','reason',j?.reason||x.action),'确认分派',d=>save({kind:'techAssign',id:j?.id,report:r?.id,ref:x?.ref,...d},p))
  }
  function jobView(p,j){
   const all=items(p),exists=all.some(x=>x.key===j.key),valid=isCurrent(p,j.proof);
   const show=!j.closed,submit=show&&j.owner===actor()&&mine(p,actor())&&!valid&&!exists;
   const decide=show&&j.proof&&reviewer(p)&&![j.owner,j.proof.actor].includes(actor());
   const timeline=j.events.map(e=>row(esc(e.kind+' · '+e.actor+(e.owner?' → '+e.owner+' / '+e.due:''))+small(stamp(e.time)),esc(e.reason)+small(e.source||''))).join('');
   const note=j.closed?'已关闭':exists?'当前证据仍有该风险，请先处理源问题。':j.proof&&!valid?'提交后依据已变化，请重新提交或退回。':valid?'等待其他成员独立复核。':'本版未检出原风险，责任人可提交复验。';
   modal(j.id+' · '+j.title,small(j.report+'/'+j.ref+' · '+j.owner+' · '+j.due)+'<p>'+esc(note)+'</p>'+timeline+
    (show&&p.role==='owner'&&!j.proof?button('tr-reassign','改派整改',j.id):'')+
    (submit?field('复验报告、运行编号或证据位置','source')+area('整改结果与复验结论','reason'):decide?select('复核决定','choice',[['no','退回补证'],...(valid&&!exists?[['yes','独立复核并关闭']]:[])])+area('复核意见','reason'):''),
    submit?'提交复验':decide?'记录决定':'',d=>save({kind:submit?'techProof':'techClose',id:j.id,source:d.source,approve:d.choice==='yes',reason:d.reason},p))
  }
  async function action(a,id){
   const p=cur(),s=p.state,r=latest(p),all=items(p),x=all.find(x=>x.ref===id),j=T.jobs(s).find(t=>t.id===id);
   if(a==='tr-open')return jump('review',id);
   if(a==='tr-demo')return loadReviewDemo();
   if(a==='tr-filter'){filter=id;index=0;return render()}
   if(a==='tr-page'){index=Number(id);return render()}
   if(a==='tr-detail'){
    const z=x.source;
    return modal(x.ref+' · '+x.title,tag(T.levels[x.level],x.level===0?'warn':'blue')+' '+tag(x.trend)+
     '<p>'+esc(x.detail)+'</p>'+row('建议责任人',esc(x.owner||'待分派'))+row('证据定位',esc(sourceText(x)))+
     (z.downstream?.length?row('影响到的下游模块',esc(z.downstream.map(id=>p.mods.find(m=>m.id===id)?.name||id).join('、'))):'')+
     (x.linked?.length?row('合并核对',esc('同一工况关联 '+x.linked.join('、')+'，按一项风险分派')):'')+
     Object.entries({规格条款:z.document,汇总工况:z.case,支路峰值工况:z.peakCase,原始来源:z.source,工程版本:z.revision,测量摘要:z.run,采集批次:z.capture?.run,原始包摘要:z.capture?.digest,报告关联:z.captured?.map(c=>c.mid+' / '+c.run).join('、'),报告摘要:z.report,实例路径:z.paths?.join('、')}).filter(([,t])=>t).map(([k,t])=>row(k,esc(t))).join('')+
     breakdown(x)+'<p><b>建议处理</b></p><p>'+esc(x.action)+'</p>'+button('tr-trace','打开来源页',id,'prime')+
     (z.capture?button('ev-open','查看采集证据',z.mid):'')+(z.mid&&z.metric&&x.type!=='circuit'?button('tr-reading','查看工程读数',id):''))
   }
   if(a==='tr-trace'||a==='tr-reading'){
    box.close();const z=x.source;
    if(a==='tr-reading'||x.type==='circuit')return trace(z.mid,z.metric,x.type==='product'&&!ProductReview.names(p.mods.find(m=>m.id===z.mid)).includes(z.case)?'':z.peakCase||z.case);
    if(x.type==='scope')return jump(({budget:'budgetPage',link:'interfacePage',module:'module'})[z.id]);
    return jump(x.type,z.id)
   }
   if(a==='tr-preview'){
    const stamp=token(p),key=draftKey(p),d=await api('techPreview',{pid:p.pid,stamp});
    if(cur()!==p||key!==draftKey(p))throw Error('项目已切换，请重新预览');
    return modal('核对模型输入 · '+d.model,small('仅发送当前项目按严重度排序的前 '+Math.min(d.count,6)+' 项匿名摘要，共 '+d.count+' 项。不会发送人员、工程名称、原始路径或报告原件。')+'<pre>'+esc(JSON.stringify(JSON.parse(d.input.messages[1].content),null,2))+'</pre><details><summary>查看模型指令和输出限制</summary><pre>'+esc(d.input.messages[0].content+'\n'+JSON.stringify(d.input.response_format,null,2))+'</pre></details>','确认并调用本机模型',async()=>{
     box.querySelector('[role=alert]').textContent='正在核对本机模型输出…';
     const answer=await api('techAdvice',{pid:p.pid,stamp,binding:d.binding,confirm:true});
     if(cur()!==p||key!==draftKey(p)||!box.open)return;
     draft={...answer,key};box.close();render();toast('模型建议已返回，需发布时明确选择采纳')
    })
   }
   if(a==='tr-publish'){
    const ai=suggestion(p,all),can=ai?.receipt&&ai.expires>Date.now();
    return modal('发布技术评审',small(header(p))+'<p>冻结 '+all.length+' 项风险与证据编号，发布后由独立成员复核。原阶段提审或批准将失效。</p>'+
     (can?select('是否附上本轮模型建议','source',[['rule','仅发布规则结果'],['model','采纳 '+ai.model+' 对 '+ai.advice.focus+' 的建议']]):small('此次仅发布规则结果，演练回放不会作为当前模型结论。'))+area('评审范围和处理要求','reason'),'发布本版',async d=>{
      await save({kind:'techPublish',reason:d.reason,...(can&&d.source==='model'?{receipt:ai.receipt}:{})},p);draft=null
     })
   }
   if(a==='tr-decide')return modal('独立复核 · '+r.id,small(header(p))+'<p>'+esc(r.reason)+'</p>'+small('复核确认评审范围及责任分派，不会关闭整改或批准流片。')+
    select('决定','choice',[['no','退回补充'],['yes','确认评审与分派']])+area('复核意见','reason'),'记录决定',d=>save({kind:'techDecision',id:r.id,approve:d.choice==='yes',reason:d.reason},p));
   if(a==='tr-assign')return assign(p,r,x);
   if(a==='tr-reassign')return assign(p,r,null,j);
   if(a==='tr-job')return jobView(p,j);
   if(a==='tr-export')return download(p.pid+'-技术评审-V'+p.version+'.json',JSON.stringify({format:'chiprelay-review/1',offline,at:new Date().toISOString(),project:{pid:p.pid,name:p.name,version:p.version,baseline:s.baseline,revision:s.rev},current:all,reports:T.plans(s),jobs:T.jobs(s)},null,2));
   const doc=T.plans(s).find(t=>t.id===id);
   if(a==='tr-report')return modal('历史技术评审 · '+id,body(p,doc)+button('tr-document','下载报告',id));
   if(a==='tr-document')return download(p.pid+'-'+id+'-技术评审.html','<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(doc.id+' · '+p.name)+'</title><style>body{max-width:900px;margin:35px auto;padding:0 22px;color:#173830;font:16px/1.7 system-ui,sans-serif;overflow-wrap:anywhere}h1,h2,h3{color:#075f4e}small{display:block;color:#50665f}.tr-print{padding:15px 0;border-top:1px solid #c8ded6;break-inside:avoid}p{margin:8px 0}h3{margin-top:28px}</style></head><body><h1>ChipRelay · 技术评审'+(offline?'（演练数据）':'')+'</h1>'+body(p,doc)+'</body></html>','text/html;charset=utf-8')
  }
  function canPreview(p){
   if(offline||!p||!model()||!p.state.profile||p.role!=='owner')return false;
   const r=latest(p);
   return (!r||!isCurrent(p,r)||r.returned)&&items(p).length>0
  }
  return {pane,action,summary,overview,canPreview}
 }
 root.TechReviewView={create,demo}
})(globalThis);
