'use strict';
(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./circuit-policy'),require('./chip-budget'));
 else root.RelayInterface=make(root.CircuitPolicy,root.ChipBudget)
})(globalThis,function(E,B){
 const fields={
  txMin:['发送域电源下限','V'],txMax:['发送域电源上限','V'],rxMin:['接收域电源下限','V'],rxMax:['接收域电源上限','V'],
  voh:['输出高电平下限 VOH','V'],vol:['输出低电平上限 VOL','V'],vih:['输入高阈值 VIH','V'],vil:['输入低阈值 VIL','V'],
  loss:['链路最坏电平损失','V'],peak:['接收端最高电压（含过冲）','V'],rating:['接收端允许的最高电压','V'],
  drive:['允许总负载','pF'],pin:['接收端输入电容合计','pF'],wire:['布线寄生电容','pF'],
  launch:['发起至输出有效','ns'],cross:['跨域和互连最坏延时','ns'],settle:['接收至物理动作完成','ns'],limit:['端到端时限','ns'],
  pulse:['发送最短脉宽','ns'],shrink:['链路最大脉宽损失','ns'],minimum:['接收最短脉宽要求','ns'],
  ready:['接收端最晚就绪','µs'],release:['最早解除隔离或驱动','µs'],backfeed:['接收掉电最坏反灌','µA'],leakLimit:['允许反灌上限','µA']
 };
 const states={on:'双端上电 · 有效极性、请求与应答',txOff:'发送端掉电 · 接收端默认态与上下拉',rxOff:'接收端掉电 · 隔离、反灌与耐压',off:'双端掉电 · 安全状态与残余供电',start:'上电与复位 · 时间零点及释放条件',fault:'欠压、丢钟、超时与恢复',model:'模型适用范围及与晶体管级对照依据'};
 const measure={high:['发送高电平','tx','>=','V'],low:['发送低电平','tx','<=','V'],width:['接收脉宽','rx','>=','ns'],delay:['实际动作延时','rx','<=','ns']};
 const sections={timing:'接收端波形、负载与动作时限',power:'上电顺序、隔离及掉电反灌',fault:'欠压、丢钟、应答超时与恢复',model:'模型适用范围及晶体管级对照'};
 const validReport=(it,s,p)=>E.current(it,s,p)&&it.approved===true;
 function linked(v,it){const z=v.coverage?.at(-1);return !!z&&z.submission===it.submission&&z.digest===it.digest&&z.reportAt===it.at&&z.uploadedAt===it.time&&z.version===it.version&&z.contractRev===it.contractRev&&z.baseline===it.baseline}
 const latest=b=>b.versions.at(-1),list=s=>s.interfaces||[],same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const lookup=(p,id)=>p.mods.find(m=>m.id===id);
 const canDesign=(p,n)=>p.members.some(m=>m.name===n&&['owner','editor'].includes(m.role));
 function check(t,msg,status=400){if(!t)throw Object.assign(Error(msg),{status})}
 function str(v,max=500,optional=false){if(optional&&(v==null||v===''))return '';check(typeof v==='string'&&v.trim()&&v.length<=max,'请填写完整且有效的接口信息，每项最多 '+max+' 字');return v.trim()}
 function num(v,label){
  if(v===undefined||v===null||typeof v==='string'&&!v.trim())return null;
  check((typeof v==='number'||typeof v==='string'&&/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim()))&&Number.isFinite(+v)&&+v>=0&&+v<=1e12,label+' 必须为有效的非负数');return +v
 }
 function normalize(raw,p){
  check(raw&&typeof raw==='object','接口方案无效');
  const tx=lookup(p,raw.tx),rx=lookup(p,raw.rx);
  check(tx&&rx&&rx.deps.includes(tx.id)&&tx.id!==rx.id,'接收模块须将发送模块列为直接上游');
  const plan={name:str(raw.name,72),source:str(raw.source,260),conditions:str(raw.conditions),tx:tx.id,rx:rx.id,keys:{},values:{},states:{}};
  for(const side of ['tx','rx']){
   const m=lookup(p,plan[side]);
   check(m.electrical?.fingerprint,'未找到模块规格');
   plan[side+'Port']=str(raw[side+'Port'],80);plan[side+'Domain']=str(raw[side+'Domain'],80);
   plan[side+'Owner']=str(raw[side+'Owner'],36);check(canDesign(p,plan[side+'Owner']),'请为两端指定当前项目的设计成员');
   plan[side+'FP']=m.electrical.fingerprint
  }
  check(plan.txOwner!==plan.rxOwner,'两端必须由不同成员确认');
  for(const [k,[label]] of Object.entries(fields))plan.values[k]=num(raw.values?.[k],label);
  for(const k of Object.keys(states))plan.states[k]=str(raw.states?.[k],500,true);
  for(const [k,[label,side,op,u]] of Object.entries(measure)){
   const key=str(raw.keys?.[k],54,true);
   if(key)check(B.metrics(lookup(p,plan[side])).some(t=>t.key===key&&t.op===op&&B.family(t.unit)===B.family(u)),label+' 的指标方向或单位不匹配');
   plan.keys[k]=key
  }
  return plan
 }
 function rules(q){
  const a=q.values,out=[];
  function test(label,unit,keys,formula,expr,strict=false){
   const missing=keys.filter(k=>!Number.isFinite(a[k])),n=missing.length?null:formula();
   const margin=n!==null&&Math.abs(n)<=16*Number.EPSILON*Math.max(...keys.map(k=>a[k]))?0:n;
   const state=margin===null?'缺参数':(strict?margin>0:margin>=0)?'符合':'冲突';
   out.push({label,unit,margin,state,expr,missing:missing.map(k=>fields[k][0])})
  }
  test('发送电源范围','V',['txMin','txMax'],()=>a.txMax-a.txMin,'最高电源 − 最低电源');
  test('接收电源范围','V',['rxMin','rxMax'],()=>a.rxMax-a.rxMin,'最高电源 − 最低电源');
  test('高电平裕量','V',['voh','loss','vih'],()=>a.voh-a.loss-a.vih,'VOH − 链路损失 − VIH');
  test('低电平裕量','V',['vil','vol','loss'],()=>a.vil-a.vol-a.loss,'VIL − VOL − 链路损失');
  test('接收端耐压','V',['rating','peak'],()=>a.rating-a.peak,'允许最高电压 − 最坏峰值');
  test('负载余量','pF',['drive','pin','wire'],()=>a.drive-a.pin-a.wire,'驱动额度 − 输入电容 − 布线寄生');
  test('端到端时限','ns',['limit','launch','cross','settle'],()=>a.limit-a.launch-a.cross-a.settle,'时限 − 发起 − 跨域 − 动作完成');
  test('最短有效脉宽','ns',['pulse','shrink','minimum'],()=>a.pulse-a.shrink-a.minimum,'发送脉宽 − 脉宽损失 − 接收要求');
  test('上电释放顺序','µs',['release','ready'],()=>a.release-a.ready,'最早解除隔离或驱动 − 最晚就绪');
  test('掉电反灌','µA',['leakLimit','backfeed'],()=>a.leakLimit-a.backfeed,'允许反灌 − 最坏反灌');
  test('输入阈值次序','V',['vih','vil'],()=>a.vih-a.vil,'VIH 必须高于 VIL',true);
  test('输出电平次序','V',['voh','vol'],()=>a.voh-a.vol,'VOH 必须高于 VOL',true);
  test('峰值包络','V',['peak','voh','loss'],()=>a.peak-a.voh+a.loss,'峰值不得低于保证到达的高电平');
  return out
 }
 function inspect(q,p){
  const checks=rules(q),gaps=checks.filter(x=>x.state!=='符合').map(x=>x.label+' · '+x.state);
  for(const k of ['txMin','rxMin','drive','limit','pulse','minimum'])if(q.values[k]===0)gaps.push(fields[k][0]+' 须大于零');
  for(const [k,t] of Object.entries(states))if(!q.states[k])gaps.push(t+' 待说明');
  const tx=lookup(p,q.tx),rx=lookup(p,q.rx);
  const stale=tx?.electrical?.fingerprint!==q.txFP||rx?.electrical?.fingerprint!==q.rxFP||!rx?.deps.includes(q.tx);
  if(stale)gaps.push('模块规格或依赖已变化，须修订接口');
  const names=[...B.cases(tx)].sort(),sameCases=names.length&&same(names,[...B.cases(rx)].sort());
  if(!sameCases)gaps.push('上下游工况集合不一致或为空');
  for(const [k,[label]] of Object.entries(measure))if(!q.keys[k])gaps.push(label+' 未关联工程指标');
  for(const side of ['tx','rx'])if(!canDesign(p,q[side+'Owner']))gaps.push(q[side+'Owner']+' 已无设计权限，请重新分派');
  return {checks,gaps,stale,names:sameCases?names:[]}
 }
 function scope(s,p,q,old){
  if(!old)return [];
  const strip=x=>{const {source,name,txOwner,rxOwner,...eng}=x;return eng};
  if(same(strip(old.plan),strip(q)))return [];
  return E.impacts(p.mods,[...new Set([old.plan.tx,old.plan.rx,q.tx,q.rx])])
 }
 function apply(s,a,p){
  const {actor,role,time,version}=p,reason=str(a.reason),items=s.interfaces??=[];
  const b=items.find(x=>x.id===a.id),v=b&&latest(b);
  const old=b&&[...b.versions].reverse().find(z=>z.approved);
  if(a.kind==='interfacePlan'){
   check(role==='owner','仅项目负责人可提交接口方案',403);
   check(s.profile,'请先登记项目计划');
   check(a.id?b&&v.rev===a.revision:items.length<128,'接口版本已变化或已达项目上限',409);
   const q=normalize(a.plan,p);
   check(!items.some(x=>x!==b&&(latest(x).plan.name===q.name||['tx','rx','txPort','rxPort'].every(k=>latest(x).plan[k]===q[k]))),'接口名称或端口连接已存在');
   check(!v||v.returned||!same(q,v.plan),'接口方案没有变化');
   const item=b||{id:'IF'+String(items.length+1).padStart(3,'0'),versions:[]};
   if(!b)items.push(item);
   const rev=item.versions.length+1;
   item.versions.push({rev,plan:q,author:actor,reason,time,version,acks:{},affected:scope(s,p,q,old)});
   return item.id+' · '+q.name+' V'+rev+' 提交接口 · '+reason
  }
  if(a.kind==='interfaceVerify'){
   const report=s.signoffs?.interface;
   check(v&&v.rev===a.revision&&v.approved&&validReport(report,s,p)&&a.digest===report.digest&&!linked(v,report),'缺少本版报告、报告已变化或本接口已经核对',409);
   check(['reviewer','owner'].includes(role)&&![v.author,v.plan.txOwner,v.plan.rxOwner,report.author].includes(actor),'请由与提交人、两端责任人和报告作者独立的成员核对',403);
   const r=evaluate(s,p,b);
   check(r.gaps.length===1&&r.reportOK,'请先解决规格、读数及工程验收缺口',409);
   const refs={};
   for(const k of Object.keys(sections))refs[k]=str(a.refs?.[k],240);
   (v.coverage??=[]).push({actor,reason,refs,time,submission:report.submission,digest:report.digest,reportAt:report.at,uploadedAt:report.time,version,contractRev:report.contractRev,baseline:report.baseline});
   return b.id+' · '+v.plan.name+' V'+v.rev+' 确认报告覆盖 · '+report.digest+' · '+reason
  }
  check(v&&v.rev===a.revision&&!v.returned&&!v.approved,'接口版本已变化或已处理',409);
  const q=v.plan,ref=b.id+' · '+q.name+' V'+v.rev,info=inspect(q,p);
  if(a.kind==='interfaceAck'){
   const side=a.side;
   check(['tx','rx'].includes(side)&&['editor','owner'].includes(role)&&q[side+'Owner']===actor,'须由指定的接口责任人确认',403);
   check(!v.acks[side]&&!info.stale,'已确认或规格已失效',409);
   check(typeof a.accept==='boolean','请选择确认或退回');
   v.acks[side]={actor,time,reason,accept:a.accept,version};
   if(!a.accept)v.returned=true;
   return ref+' · '+(side==='tx'?'发送端':'接收端')+(a.accept?'确认':'退回')+' · '+reason
  }
  check(a.kind==='interfaceDecision'&&['owner','reviewer'].includes(role)&&![v.author,q.txOwner,q.rxOwner].includes(actor),'须由提交者和两端责任人之外的复核人决定',403);
  check(typeof a.approve==='boolean','请选择批准或退回');
  if(a.approve){
   check(v.acks.tx?.accept&&v.acks.rx?.accept,'须由两端责任人分别确认',409);
   check(!info.gaps.length,info.gaps.join('，'),409);
   v.affected=scope(s,p,q,old);
   for(const mid of v.affected){(s.interfaceAfter??={})[mid]=version;(s.interfaceEpoch??={})[mid]=s.rev+1}
   s.contractRev=(s.contractRev||0)+1
  }
  Object.assign(v,{reviewer:actor,decision:reason,at:time,approved:a.approve,returned:!a.approve,decisionVersion:version});
  return ref+(v.approved?' 批准':' 退回')+' · '+reason+(v.approved&&v.affected.length?' · 复验 '+v.affected.join('、'):'')
 }
 function evaluate(s,p,b){
  const v=latest(b),q=v.plan,info=inspect(q,p),gaps=[...info.gaps];
  if(!v.approved){
   if(v.returned)gaps.push('退回修订');
   else{
    if(!v.acks.tx?.accept)gaps.push('待发送端 '+q.txOwner+' 确认');
    if(!v.acks.rx?.accept)gaps.push('待接收端 '+q.rxOwner+' 确认');
    if(v.acks.tx?.accept&&v.acks.rx?.accept)gaps.push('待独立复核')
   }
  }
  const planCount=gaps.length,bySide={};
  for(const side of ['tx','rx']){
   const m=lookup(p,q[side]),rows=new Map();
   const invalid=info.stale||!m||E.outdated(s,m)||!s.contracts?.[m.id]?.approved||m.electrical.stale||!m.measurement||m.measurement<=Math.max(E.bound(s,m),s.contracts[m.id].engineeringVersion||0);
   if(!invalid)for(const r of m.interfaceRows||m.rows||[]){
    const key=JSON.stringify([r.case,r.key]);rows.set(key,rows.has(key)?null:r)
   }
   if(invalid||E.defects(s,m,3).length)gaps.push((m?.name||q[side])+' 工程验收未完成');
   bySide[side]={m,rows,invalid}
  }
  const a=q.values,targets={high:a.voh,low:a.vol,width:a.minimum,delay:a.limit};
  let missing=0,failed=0;
  const cases=info.names.map(name=>{
   const values=Object.entries(measure).map(([k,[label,side,op,unit]])=>{
    const {m,rows,invalid}=bySide[side],key=q.keys[k],metric=B.metrics(m).find(x=>x.key===key),r=rows.get(JSON.stringify([name,key]));
    let value=null;
    if(!invalid&&metric&&r?.status==='OK'&&r.source&&(!r.error||r.error==='超限')&&Number.isFinite(r.value)&&r.value>=0){
     try{value=B.convert(r.value,metric.unit,unit)}catch{}
    }
    const limit=targets[k],ok=value===null||limit===null?null:op==='>='?!B.exceeds(limit,value):!B.exceeds(value,limit);
    if(ok===null)missing++;else if(!ok)failed++;
    return {k,label,mid:q[side],key,value,unit,limit,op,ok,raw:r?.value,rawUnit:metric?.unit,source:r?.source,hash:m?.electrical?.runHash,revision:m?.electrical?.revision,problem:invalid?'待本版复验':r?.error||''}
   });
   return {name,values,pass:values.every(x=>x.ok===true)}
  });
  if(missing)gaps.push(missing+' 项缺少有效读数或限值');
  if(failed)gaps.push(failed+' 项接口实测超限');
  const report=s.signoffs?.interface,reportOK=validReport(report,s,p),covered=reportOK&&linked(v,report);
  if(!reportOK)gaps.push('缺本版独立批准的顶层接口报告');
  else if(!covered)gaps.push('待逐项核对本接口的报告覆盖');
  return {...info,gaps,planCount,cases,missing,failed,reportOK,covered,pass:!gaps.length}
 }
 function blockers(s,p){
  if(!(s.profile?.stage>=1))return [];
  return list(s).flatMap(b=>{
   const r=evaluate(s,p,b),g=s.profile.stage>=3?r.gaps:r.gaps.slice(0,r.planCount);
   return g.length?[b.id+' '+latest(b).plan.name+' · '+g.join('，')]:[]
  })
 }
 return {list,latest,fields,states,measure,sections,normalize,rules,inspect,apply,evaluate,blockers,scope}
});
