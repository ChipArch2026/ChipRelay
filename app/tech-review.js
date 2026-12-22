'use strict';
(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./circuit-policy'),require('./chip-budget'),require('./interface'));
 else root.TechReview=make(root.CircuitPolicy,root.ChipBudget,root.RelayInterface)
})(globalThis,function(E,B,I){
 const kinds=['techPublish','techDecision','techAssign','techProof','techClose'];
 const R=typeof module==='object'?require('./product'):globalThis.ProductReview;
 const labels={product:'产品规格',budget:'芯片预算',link:'接口协同',circuit:'电路验收',change:'变更评审',report:'签核报告',scope:'覆盖范围'};
 const fmt=B.fmt,levels=['P0 技术冲突','P1 待补证据','P2 评审提示'];
 const plans=s=>s.techReviews||[],jobs=s=>s.techJobs||[];
 const editable=(p,n)=>p.members.some(x=>x.name===n&&['owner','editor'].includes(x.role));
 const check=(c,msg,status=400)=>{if(!c)throw Object.assign(Error(msg),{status})};
 function str(v,n=500){check(typeof v==='string'&&v.trim()&&v.length<=n,'请补充处理依据，最多 '+n+' 字');return v.trim()}
 function basis(s,p){return [p.version,p.revision,s.baseline,s.profile?.stage??-1,s.contractRev||0,s.techEpoch||0,...(s.products?.length?[2]:[])]}
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const current=(s,p,r)=>!!r&&same(r.basis,basis(s,p));
 const clip=(s,n=240)=>s.length>n?s.slice(0,n-1)+'…':s;
 const id=(type,key)=>type+':'+key;
 function scan(s,p){
  const out=[],lead=s.profile?.lead||p.members.find(x=>x.role==='owner')?.name||'';
  const add=(type,key,level,title,detail,owner,action,source,signal,values=[])=>{
   out.push({key:id(type,key),type,level,title:clip(title,160),detail:clip(detail,650),owner:editable(p,owner)?owner:lead,action,source,signal,values})
  };
  const basisReport=(category)=>s.signoffs?.[category];
  const evaluations=R.evaluate(s,p);
  for(const v of evaluations){
   if(v.passed)continue;
   // A failing engineering limit belongs to the circuit review. Keep the product gate closed without inventing a second failure.
   if(v.approved&&v.moduleFailed&&!v.failed&&!v.missing)continue;
   const n=v.rows.find(r=>r.productFail)||v.rows.find(r=>r.value===undefined);
   const value=n?.value,mid=v.q.mid;
   const detail=v.module+' / '+v.q.key+' '+v.q.op+' '+v.q.limit+' '+v.q.unit+' · 缺测 '+v.missing+' · 产品超限 '+v.failed+' · '+(n?.case||v.label)+
    (value===undefined?'':' · 实测 '+value+' '+v.q.unit+'，产品裕量 '+fmt(n.margin)+' '+v.q.unit+'，模块裕量 '+fmt(n.moduleMargin)+' '+v.q.unit);
   const downstream=E.impacts(p.mods,[mid]).filter(id=>id!==mid);
   const previous=R.delta(R.list(s).find(t=>t.id===v.id));
   add('product',v.id,v.failed?0:1,v.q.name+' · '+v.label,detail,v.owner,
    !v.approved?'先独立审核产品要求，再核对工程计划。':v.failed?'核对原始波形和产品限值，复算相同激励下的裕量，再复验受影响模块。':n?.problem==='工况映射不唯一'?'先核对同名工况的电压与负载，明确唯一对应关系。':'核对缺项与复核状态，按冻结计划提交证据。',
    {id:v.id,rev:v.revision,mid,metric:v.q.key,document:v.q.source,case:n?.engineeringCase||n?.case,source:n?.source,measurement:v.measurement,downstream},v.failed?'产品限值超限':'产品要求待核对',[v.q.limit,v.missing,v.failed,v.rows.length]);
   const x=out.at(-1);
   const raw=n?.case||'',temp=raw.match(/(?:^|[\s/·,])([+-]?\d+(?:\.\d+)?)\s*(?:°\s*C|℃)(?![A-Za-z])/),corner=raw.match(/(?:^|[\s/·,])(SS|TT|FF|FS|SF)(?=$|[\s/·,])/);
   const unit=['周期','cyc','mW','μW','uW','W','V','mV','uV','μV','mA','μA','uA','ns','us','μs','ms','s','ps','MHz','GHz','kHz','Hz','dB','%','fF','pF','LSB','bit','ppm'].includes(v.q.unit)?v.q.unit:'同一工程单位';
   x.bounds={产品方向:v.q.op,产品上限或下限:v.q.limit,单位:unit,实测:value??null,产品裕量:n?.margin??null,模块方向:n?.moduleOp??null,模块限值:n?.moduleLimit??null,模块裕量:n?.moduleMargin??null,缺测:v.missing,产品超限:v.failed,必要读数:v.rows.length,下游模块数:downstream.length,工艺角:corner?.[1]||null,温度摄氏度:temp&&Number.isFinite(+temp[1])?+temp[1]:null,规格版本:v.revision,范围缩减或放宽:previous.restricted};
  }
  for(const b of s.chipBudgets||[]){
   const v=B.latest(b),q=v.plan,r=B.evaluate(s,p,b),w=r.worst;
   if(r.pass)continue;
   const over=r.parts.filter(x=>x.peak?.over).sort((a,b)=>(b.peak.value-b.cap)-(a.peak.value-a.cap));
   const part=over[0]||r.parts.find(x=>x.missing),physical=w?.over||over.length||B.exceeds(r.allocated,q.limit);
   const obs=w?(r.complete?'最坏':'已测最高')+'工况 '+w.name+'　'+fmt(w.value)+' / '+fmt(q.limit)+' '+q.unit+'，裕量 '+fmt(q.limit-w.value)+' '+q.unit:'暂无可汇总的完整工况';
   const reason=[obs,...r.gaps.filter(g=>!g.startsWith('整片超限 '))].join(' · ');
   add('budget',b.id,physical?0:1,q.name+(w?.over?'超出上限':over.length?'超出模块额度':physical?'分配超限':'待核对'),reason,part?.owner||lead,
    physical?'对照同一工况的支路贡献和分配额，修订设计或分配依据，复核整片裕量。':'补齐当前版本的分配审批、工况和模块复验记录。',
    {id:b.id,rev:v.rev,case:w?.name,mid:part?.mid,metric:part?.key,document:q.source,run:part?.runHash,source:part?.peak?.source,peakCase:part?.peak?.case,limit:q.limit,unit:q.unit,measured:w?.value},
    w?.over?'整片同工况汇总超限':over.length?'支路超过分配额':physical?'额度超配':'预算未闭合',[r.allocated,q.limit,w?.value??null,over.length,r.results.filter(x=>x.value===null).length]);
   if(w)out.at(-1).breakdown=r.parts.map(y=>{const c=y.values.find(k=>k.case===w.name);return {mid:y.mid,name:y.label,key:y.key,cap:y.cap,value:c?.value,source:c?.source,run:y.runHash,unit:q.unit,case:w.name}});
   const peak=part?.values.find(y=>y.case===w?.name);
   if(peak&&peak.value!==null&&B.exceeds(peak.value,part.cap)){
    out.at(-1).evidence={合成规则:B.modes[q.mode],计量类别:B.family(q.unit),同工况支路额度:part.cap,同工况支路读数:peak.value,支路超额:+fmt(peak.value-part.cap),整片预留:+fmt(q.limit-r.allocated)}
   }
  }
  for(const b of I.list(s)){
   const v=I.latest(b),q=v.plan,r=I.evaluate(s,p,b),bad=r.checks.filter(x=>x.state==='冲突');
   const hit=r.cases.find(c=>c.values.some(x=>x.ok===false)),x=hit?.values.find(x=>x.ok===false);
   const conflict=bad.length||r.failed,scope=s.profile?.stage>=3?r.gaps:r.gaps.slice(0,r.planCount);
   if(!scope.length&&!conflict)continue;
   const ref={id:b.id,rev:v.rev,document:q.source,case:hit?.name,mid:x?.mid,metric:x?.key,run:x?.hash,source:x?.source,report:basisReport('interface')?.digest};
   const desc=bad.map(t=>t.label+' '+fmt(t.margin)+' '+t.unit);
   if(x)desc.push(hit.name+' '+x.label+' '+fmt(x.value)+' '+x.unit+'，要求 '+x.op+' '+fmt(x.limit)+' '+x.unit);
   const extra=scope.filter(g=>!g.endsWith(' · 冲突'));
   add('link',b.id,conflict?0:1,q.name+(conflict?'存在接口冲突':'待补齐确认或证据'),[...desc,...extra].join(' · '),x?.mid===q.rx?q.rxOwner:q.txOwner,
    conflict?'核对发送端最坏保证值与接收端边界，逐工况核验实际动作，双方确认后再审。':'补齐两端确认、工程读数及关联报告的逐项引用。',ref,
    conflict?'跨域冲突 '+bad.map(t=>t.label).join('、')+(x?' '+x.label+'超限':''):'接口证据不完整',[bad.length,r.failed,r.missing])
  }
  for(const m of p.mods){
   const t=m.electrical,a=s.contracts?.[m.id],d=E.defects(s,m,3);
   const expired=!t||t.stale||!!E.captureGap(s,m,p)||E.outdated(s,m)||!a?.approved||!m.measurement||m.measurement<=Math.max(E.bound(s,m),a?.engineeringVersion||0);
   const failed=!expired&&t.failed>0;
   if(!d.length&&!failed&&!expired)continue;
   const k=failed?t.totals?.find(z=>z.failed&&z.worst):null;
   const raw=failed&&!k?m.rows?.find(z=>z.error==='超限'):null;
   const metric=k||B.metrics(m).find(z=>z.key===raw?.key),w=k?.worst||raw;
   const info=expired?'本版尚无可采用的测量结果':(t.valid+' / '+t.total+' 有效，'+t.pass+' 项符合');
   const note=w&&metric?w.case+' · '+metric.key+' '+fmt(w.value)+' '+metric.unit+'，限值 '+metric.op+' '+fmt(metric.limit)+' '+metric.unit+'，裕量 '+fmt(w.margin)+' '+metric.unit:'';
   add('circuit',m.id,failed?0:1,m.name+(failed?'工程指标超限':expired?'须核对计划或复验':'验收未完成'),[note,info,...d].filter(Boolean).join(' · '),m.owner,
    failed?'定位超限工况的原始测量与工作点，修复后重跑冻结矩阵并提交独立复核。':'核对规格和测量版本，补测缺项并完成独立复核。',
    {id:m.id,mid:m.id,metric:metric?.key,case:w?.case,run:t?.runHash,capture:t?.intake,source:w?.source,contract:a?.revision,expired,revision:t?.revision,measurement:m.measurement},
    failed?'工程读数超限':expired?'验收计划或证据无效':'工程待补证据或复核',expired?[]:[t.total,t.valid,t.failed])
  }
  for(const c of s.changes.filter(c=>!c.closed)){
   add('change',c.id,1,c.name+' 变更未关闭',c.from+' → '+c.to+' · '+c.reason+' · '+(c.ready?'已提交待复核':c.plan?'待补验证证据':'待决定处置方案')+' · 到期 '+c.due,c.owner,
    '逐条确认引用范围及受影响的下游，核对复验材料，交由独立成员决定。',{id:c.id,from:c.from,to:c.to,due:c.due,paths:c.paths.slice(0,12)},'未关闭的设计变更',[c.paths.length,c.tests.length])
  }
  for(const category of E.stages(s.profile?.stage)){
   const z=basisReport(category),valid=E.current(z,s,p);
   if(valid&&z.approved)continue;
   const why=!z?'未提交':!valid?'版本失效':z.returned?'已退回':'等待独立批准';
   add('report',category,1,E.labels[category]+' · '+why,'当前工程 V'+p.version+' / 基线 R'+s.baseline+(z?'，报告对应 V'+z.version+' / R'+z.baseline:'，尚无报告'),z?.author||lead,
    '提交与本版设计和计划一致的报告，核对适用范围和未关闭项后独立复核。',{id:category,report:z?.digest,captured:z?.captured,version:z?.version},E.labels[category]+'报告'+why)
  }
  for(const [key,missing,name] of [['budget',!s.chipBudgets?.length,'芯片预算'],['link',!I.list(s).length&&p.mods.some(m=>m.deps.length),'跨模块接口'],['module',!p.mods.length,'电路模块']]){
   if(missing)add('scope',key,2,name+'尚未登记','本次未覆盖该范围，不能据此推断符合规格。',lead,'确认本项目是否适用，必要时建立设计约束和责任人。',{id:key},name+'未登记')
  }
  for(const x of out.filter(i=>i.type==='circuit'&&i.level===0)){
   for(const v of evaluations.filter(v=>v.approved&&v.q.mid===x.source.mid&&v.q.key===x.source.metric)){
    const r=v.rows.find(r=>r.engineeringCase===x.source.case&&r.moduleFail&&!r.productFail);
    if(!r)continue;
    const limits={产品方向:v.q.op,产品上限或下限:v.q.limit,实测:r.value,产品裕量:r.margin,模块方向:r.moduleOp,模块限值:r.moduleLimit,模块裕量:r.moduleMargin,规格版本:v.revision,下游模块数:E.impacts(p.mods,[v.q.mid]).length-1};
    if(!x.bounds)x.bounds=limits;else (x.relatedBounds??=[]).push(limits);
    x.detail=clip(x.detail+' · '+v.id+' 产品限值满足，裕量 '+fmt(r.margin)+' '+v.q.unit,650)
   }
  }
  // Same engineering reading, one intervention with independent product/module margin checks.
  const products=out.filter(x=>x.type==='product'&&x.level===0);
  for(const x of products){
   const z=x.source;
   if(!z.case)continue;
   const at=out.findIndex(y=>y!==x&&y.level===0&&y.type==='circuit'&&y.source.mid===z.mid&&y.source.metric===z.metric&&y.source.case===z.case&&y.values[2]===1);
   if(at>=0){
    const [other]=out.splice(at,1);
    x.linked=[other.key];x.signal='产品与模块均超限';x.detail+=' · 同一读数同时违反模块约束';
    x.source.contract=other.source.contract;x.source.run=other.source.run
   }
  }
  for(const x of products){
   if(!out.includes(x)||!x.source.case)continue;
   const parallels=products.filter(y=>y!==x&&out.includes(y)&&y.source.mid===x.source.mid&&y.source.metric===x.source.metric&&y.source.case===x.source.case);
   for(const y of parallels){
    x.linked=[...x.linked||[],y.key];x.detail=clip(x.detail+'；同一读数还影响 '+y.source.id+' '+y.title,650);
    (x.relatedBounds??=[]).push(y.bounds);out.splice(out.indexOf(y),1)
   }
  }
  const last=plans(s).at(-1),frozen=current(s,p,last)&&!last.returned?new Map(last.items.map(x=>[x.key,x.trend])):null;
  const prior=plans(s).at(-1),past=new Set(plans(s).flatMap(r=>r.items.map(x=>x.key)));
  const previous=new Map((prior?.items||[]).map(x=>[x.key,x]));
  return out.sort((a,b)=>a.level-b.level||a.key.localeCompare(b.key,'en')).map((x,i)=>{
   const old=previous.get(x.key);
   return {...x,ref:'E'+String(i+1).padStart(2,'0'),trend:frozen?.get(x.key)??(old?(old.level===x.level&&old.detail===x.detail?'延续':'有变化'):past.has(x.key)?'再次出现':'新增')}
  })
 }
 const views=['影响范围','证据完整性'],checks=['边界核对','对照复验'];
 function explain(x,view){
  const e=x.evidence,z=x.source,u=z.unit||'';
  const focus={product:'核对产品规格相对于模块工程限值与计划的差异。',
   budget:x.signal==='整片同工况汇总超限'?'同一工况下整片合成值为 '+fmt(z.measured)+' '+u+'，超过上限 '+fmt(z.limit)+' '+u+'，各模块分别达标仍可能出现整片超限。':x.signal==='支路超过分配额'?'分配给局部模块的额度已被突破，需要核实整片剩余裕量及其他模块的需求。':x.signal==='额度超配'?'当前分配额超过芯片上限，需重新核对各模块可用的额度。':'预算尚未闭合，当前材料不足以确认芯片裕量。',
   link:x.level===0?'接口存在冲突，可能影响接收端及依赖其输出的下游。需核对'+x.signal.replace(/^跨域冲突 /,'')+'。':'发送端与接收端的共同约束尚未得到完整确认，集成条件仍待核实。',
   circuit:x.level===0?'当前模块有超限读数，需检查该工况下的下游依赖和系统指标。':'模块验收未完成，相关结论尚不能作为下游集成的充分依据。',
   change:'变更仍未关闭，受影响的实例及其下游需要逐一确认。',
   report:'当前阶段缺少有效的独立批准记录，无法据此确认对应的签核范围。',
   scope:'该范围尚未登记，评审清单无法说明其是否满足产品要求。'
  };
  const evidence={product:'确认产品条款、必要工况和本版有效读数一一对应。',budget:'需核对是否使用同一工况、计量边界和已批准的分配版本，保留每项读数的原始来源。',link:'需把接口约束、两端确认和实际动作读数对应到同一版设计。',circuit:'逐项核对冻结的验收计划与本版有效读数，缺失的工况不能按通过计。',change:'需将变更前后的实例清单与下游复验记录逐项对应。',report:'需确认报告所用工程版本、基线和独立批准记录与本次评审一致。',scope:'先确认适用范围，未登记的对象无法追溯到设计证据。'};
  const line=e?'同工况支路实测 '+fmt(e.同工况支路读数)+' '+u+'，额度 '+fmt(e.同工况支路额度)+' '+u+'。':'';
  return view===views[1]?line+evidence[x.type]:focus[x.type]+(e&&e.合成规则===B.modes.sum&&e.整片预留>=0&&B.exceeds(e.支路超额,e.整片预留)?'支路超额 '+fmt(e.支路超额)+' '+u+'，超过整片预留 '+fmt(e.整片预留)+' '+u+'。':'')
 }
 function method(x,code){
  const tests={product:['按冻结条款检查目标工况、单位、方向和限值。','增加遗漏工况，以相同口径复验并核对原始记录。'],
   budget:x.evidence?.计量类别==='power'?['固定电源、温度、负载和测量窗口，对各支路的瞬时功率积分后除以窗口时长。将同一工况下各支路的平均功耗之和与总电源平均功耗对照，检查重复计入的支路。','固定电源、温度、激励和负载，仅切换可独立控制的目标支路使能。比较切换前后整片与支路的平均功耗增量。若工作模式随之改变，改用同一模式下的分支电流分解。']:['按相同工况与统一单位，复算每个贡献项、合成规则和芯片上限，核实计量边界。','保持工况与测量口径一致，对照变更前后各模块贡献，定位导致裕量变化的指标。'],
   link:['用最坏发送保证值、链路损失和接收阈值重算裕量，核对扇出及寄生负载，并比较最早释放与最晚就绪时刻。','冻结其他条件，分别扫描供电、负载和隔离释放时间。同步观察接收引脚、接收域就绪和实际动作，记录首次失效的边界。'],
   circuit:['核对冻结计划、网表版本、测试台、观测窗口、工况记录和原始读数，排除缺测或提取口径变化。','固定同一工况和测试台，对照前后两个设计版本的原始波形与工作点。修复后执行冻结矩阵并独立复核。'],
   change:['逐项核对实例路径、来源版本、变更依据、下游依赖和补验清单。','对同一组激励分别运行旧版与候选版，对照受影响模块及下游响应，确认差异后补交证据。'],
   report:['核对工程版本、基线、计划、报告摘要及独立复核记录，逐条确认覆盖范围。','对照冻结计划与报告明细，列出漏项和失效项，按原条件补测并更新报告。'],
   scope:['核对项目阶段与覆盖范围，向负责人确认未登记的设计对象是否适用。','对照顶层设计清单与已登记对象，逐项补充适用范围和对应责任人。']
  };
  return tests[x.type][code==='对照复验'?1:0]
 }
 function packet(items){
  return items.slice(0,6).map(x=>({ref:x.ref,level:'P'+x.level,category:labels[x.type],issue:x.signal,trend:x.trend,numbers:x.values.map(v=>v===null?null:+fmt(v)),...(x.evidence?{evidence:x.evidence}:{}),...(x.bounds?{limits:x.bounds,additionalLimits:x.relatedBounds?.slice(0,5)||[],relatedCount:x.relatedBounds?.length||0}:{})}))
 }
 function validate(obj,items){
  const choices=packet(items),top=choices[0]?.level;
  const detailed=choices.some(x=>x.limits);
  check(obj&&Object.keys(obj).sort().join(',')===(detailed?'check,focus,hypothesis,nextCheck,why':'check,focus,why')&&choices.some(x=>x.ref===obj.focus&&x.level===top),'模型引用不存在或优先级不符，未采用建议',502);
  check(views.includes(obj.why),'未选择允许的评审视角，未采用建议',502);
  check(checks.includes(obj.check),'未选择允许的复验方法，未采用建议',502);
  const suggestion={focus:obj.focus,why:obj.why.trim(),check:obj.check};
  if(detailed){
   for(const k of ['hypothesis','nextCheck']){
    const t=obj[k];check(typeof t==='string'&&t.trim().length>=4&&t.length<=240&&!/[<>\x00-\x1f]|已批准|同意放行|已签核|无需复核|无需复验/.test(t),'模型未给出可核对的假设与复验步骤',502);
    suggestion[k]=t.trim()
   }
  }
  return suggestion
 }
 function blockers(s,p){
  const r=plans(s).at(-1),open=jobs(s).filter(x=>!x.closed);
  const a=open.length?['技术评审整改未关闭 '+open.length+' 项']:[];
  if(r&&r.basis[3]===s.profile?.stage){
   if(!current(s,p,r))a.push('技术评审依据已变更，请重新发布并复核');
   else if(!r.approved)a.push(r.returned?'技术评审已退回':'技术评审待独立复核')
  }
  return a
 }
 function apply(s,a,p){
  const {actor,role,time,version}=p,own=role==='owner',reason=str(a.reason);
  const permit=t=>check(t,'当前身份不能执行本次操作',403),active=t=>check(t,'评审或工程已变化，请刷新后处理',409);
  const reports=s.techReviews??=[],tasks=s.techJobs??=[],r=reports.at(-1),items=scan(s,p),currentBasis=basis(s,p);
  const job=tasks.find(j=>j.id===a.id&&!j.closed);
  const record={actor,time,reason,version,basis:currentBasis};
  if(a.kind==='techPublish'){
   permit(own);check(s.profile,'先登记项目计划');
   check(!r||!current(s,p,r)||r.returned,'本版已有评审，请先处理或更新依据',409);
   check(!a.receipt||p.techAdvice,'缺少当前版本的模型回执',409);
   const ai=p.techAdvice||null;
   if(ai)validate(ai.advice,items);
   const id='TR'+String(reports.length+1).padStart(3,'0');
   const disappeared=(r?.items||[]).filter(x=>!items.some(y=>x.key===y.key)).map(x=>({key:x.key,title:x.title,ref:x.ref}));
   reports.push({...record,id,items,ai,disappeared,previous:r?.id});
   return id+' 发布技术评审 · '+items.length+' 项 · '+(ai?'附本机模型建议':'规则核对')+' · '+reason
  }
  if(a.kind==='techDecision'){
   active(r&&r.id===a.id&&!r.approved&&!r.returned&&current(s,p,r));
   permit(['owner','reviewer'].includes(role)&&actor!==r.actor);check(typeof a.approve==='boolean','请选择决定');
   if(a.approve)check(!r.items.some(x=>x.level===0&&!tasks.some(j=>j.key===x.key&&!j.closed&&editable(p,j.owner))),'请先为所有 P0 风险指定整改责任人',409);
   Object.assign(r,{approved:a.approve,returned:!a.approve,decision:record});return r.id+(a.approve?' 独立复核完成':' 退回评审')+' · '+reason
  }
  if(a.kind==='techAssign'){
   permit(own);const source=r?.items.find(x=>x.ref===a.ref);
   check(editable(p,a.owner),'请选择当前项目设计成员');
   check(/^\d{4}-\d{2}-\d{2}$/.test(a.due)&&Number.isFinite(Date.parse(a.due))&&new Date(a.due).toISOString().slice(0,10)===a.due,'请填写有效日期');
   if(a.id){
    active(job&&!job.proof);Object.assign(job,{owner:a.owner,due:a.due,reason});job.events.push({...record,kind:'分派',owner:a.owner,due:a.due});
    return job.id+' 改派给 '+a.owner+' · '+reason
   }
   active(r&&r.id===a.report&&!r.returned&&source&&current(s,p,r));
   check(!tasks.some(t=>!t.closed&&t.key===source.key),'该风险已分派',409);
   const id='FIX'+String(tasks.length+1).padStart(3,'0');
   tasks.push({id,report:r.id,ref:source.ref,key:source.key,title:source.title,owner:a.owner,due:a.due,reason,events:[{...record,kind:'分派',owner:a.owner,due:a.due}]});
   return id+' · '+r.id+'/'+source.ref+' 分派给 '+a.owner+' · '+reason
  }
  active(job);
  if(a.kind==='techProof'){
   permit(actor===job.owner&&editable(p,actor));
   active(!job.proof||!current(s,p,job.proof));
   check(!items.some(x=>x.key===job.key||x.linked?.includes(job.key)),'风险仍在当前证据中，请先处理源问题',409);
   job.proof={...record,source:str(a.source,280)};job.events.push({...job.proof,kind:'提交复验'});
   return job.id+' 提交复验 · '+reason
  }
  active(a.kind==='techClose'&&job.proof);
  permit(['owner','reviewer'].includes(role)&&![job.owner,job.proof.actor].includes(actor));
  check(typeof a.approve==='boolean','请选择决定');
  if(a.approve){
   active(current(s,p,job.proof)&&!items.some(x=>x.key===job.key||x.linked?.includes(job.key)));job.closed=true
  }else job.proof=null;
  job.events.push({...record,kind:a.approve?'复核关闭':'退回复验'});return job.id+(a.approve?' 复核关闭':' 退回复验')+' · '+reason
 }
 return {scan,packet,validate,method,views,checks,explain,apply,labels,levels,kinds,basis,current,blockers,plans,jobs}
});
