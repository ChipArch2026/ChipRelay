'use strict';
// Only the local role-playing exercise uses synthetic measurements. No server import.
(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./portfolio'),require('./circuit-policy'));
 else root.RelayDrill=make(root.Portfolio,root.CircuitPolicy);
})(globalThis,function(P,E){
 const check=P.check;
 const stamp=()=>new Date().toISOString();
 function fields(p,m){
  if(m.sampleContract)return m.sampleContract;
  const ip=p.state.ips[0],top=m.id==='M2';
  return {spec:p.name+' / 唤醒规范 §'+(top?'3.2':'3.1'),netlist:(top?'TOP':'CLKGEN')+' / '+ip.version,
   models:'40 nm LP / 演练模型 R1',bench:'低功耗回归 TB-3',stimulus:'深睡唤醒，参考时钟 20 MHz，负载与温度见各工况',
   window:top?'唤醒请求到首次有效采样':'从唤醒有效到锁定连续稳定 4 拍，按参考时钟计数；统计锁定后的最窄高脉宽',
   coverage:'只覆盖清单内的离散工况，不作区间外推',criterion:'每个工况按冻结限值分别验收'}
 }
 function seed(p,i){
  p.drill=true;
  for(const m of p.mods){
   const top=m.id==='M2',extra=i===0||i===2;
   m.name=top?p.state.profile.line+' / 顶层唤醒':'CLKGEN 时钟宏单元';m.owner='林清';m.basis=top?'系统唤醒延时':'锁定时长与时钟脉宽';
   const metrics=top?[{key:'唤醒延时',unit:'µs',op:'<=',limit:120}]:
     [{key:'锁定周期',unit:'周期',op:'<=',limit:i===0?28:32},{key:'最窄高脉宽',unit:'ns',op:'>=',limit:4}];
   const cases=['TT / 25°C / 50 fF','SS / 85°C / 50 fF',...(extra?['SS / 85°C / 80 fF']:[])];
   m.metrics=metrics.map(x=>x.key+' '+x.op+' '+x.limit+' '+x.unit);
   m.plan={cases,metrics,owner:m.owner,name:m.name,basis:m.basis,deps:m.deps};
   m.electrical={fingerprint:p.pid+'-'+m.id+'-v1',cases:cases.length,total:metrics.length*cases.length};
   for(const [actor,role,a] of [['林清','editor',{kind:'contract',mid:m.id,fields:fields(p,m),reason:'演练初版'}],
    ['唐言','reviewer',{kind:'contractDecision',mid:m.id,approve:true,reason:'演练初版已核对'}]]){
    p.state=P.apply(p.state,a,{...p,actor,role,time:stamp()})
   }
  }
  p.version=2;
  for(const m of p.mods){measure(p,m,'ok','林清');
   if(i===0){if(m.id==='M2'){m.code='wait';m.label='等待上游复验'}continue}
   m.code='done';m.label='已复核';m.electrical.reviewBy='唐言'}
  return p
 }
 function measure(p,m,variant,actor){
  const ip=p.state.ips[0],top=m.id==='M2',rows=[],t=m.electrical;
  const baseline=ip.version,revision=ip.name+' '+baseline+' / R'+p.state.baseline;
  const binding=p.pid+'/'+m.id+'/'+p.state.baseline+'/C'+p.state.contracts[m.id].revision;
  const path='演练样本/'+p.pid+'/'+m.id+'/V'+p.version;
  for(const k of m.plan.metrics)for(const [i,c] of m.plan.cases.entries()){
   const first=!rows.length;
   const value=m.sampleValues?m.sampleValues[k.key][i]:top?[85,101,113][i]:k.unit==='ns'?[5.3,4.6,4.2][i]:[22,baseline==='2.3'?30:26,27][i];
   const v=variant==='reduced'&&m.corrected?.[k.key]?m.corrected[k.key][i]:first&&variant==='fail'?(k.op==='>='?k.limit-1:k.limit+1):value;
   const invalid=first&&variant==='missing'?'缺测':first&&variant==='unit'?'单位不符':'';
   const margin=invalid?null:(k.op==='>='?1:-1)*(v-k.limit);
   rows.push({case:c,key:k.key,value:invalid?null:v,margin,error:invalid||(margin<0?'超限':''),source:invalid?'':path+'/row-'+(rows.length+1),status:invalid?'':'OK',id:'E'+(rows.length+1)})
  }
  m.rows=rows;m.measurement=p.version;m.code='pending';m.label='待复核';
  Object.assign(t,{binding,runBinding:binding,run:p.version,revision,source:path,runBy:actor,reviewBy:'',stale:false,
   valid:rows.filter(r=>r.margin!==null).length,pass:rows.filter(r=>!r.error).length,failed:rows.filter(r=>r.error==='超限').length});
  if(t.pass!==t.total){m.code='fail';m.label='复验异常'}
 }
 function sync(p){
  if(!p.drill)return;
  for(const m of p.mods)if(m.measurement<=E.bound(p.state,m)||E.outdated(p.state,m)){
   m.label='需复验';m.code='stale';m.electrical.stale=true;m.electrical.valid=0;m.electrical.pass=0;m.electrical.failed=0
  }
 }
 function detail(p,m){
  const expired=m.electrical.stale||E.outdated(p.state,m)||m.measurement<=(p.state.contracts[m.id]?.engineeringVersion??0);
  return {plan:m.plan,meta:{...m.electrical,stale:expired},rows:expired?m.rows.map(x=>({...x,value:null,margin:null,error:'版本失效'})):m.rows}
 }
 function run(before,id,variant,actor,reason){
  const p=structuredClone(before),m=p.mods.find(x=>x.id===id),s=p.state,a=s.contracts?.[id];
  check(p.drill&&m,'仅支持随包演练项目');
  check(a?.approved&&!E.outdated(s,m),'请先独立批准本版验收计划');
  check(m.deps.every(d=>!E.defects(s,p.mods.find(x=>x.id===d),3).length),'请先完成上游电路的复验与复核');
  check(typeof reason==='string'&&reason.trim()&&reason.length<=500,'请填写本次处理依据（不超过 500 字）');
  let msg;
  if(variant==='approve'||variant==='reject'){
   check(P.reviewable(p.role)&&![m.electrical.runBy,m.owner].includes(actor),'请由独立成员复核');
   check(m.code==='pending'&&m.measurement>a.engineeringVersion&&m.electrical.pass===m.electrical.total,'缺少本版达标的完整读数');
   m.code=variant==='approve'?'done':'rejected';m.label=variant==='approve'?'已复核':'已退回';
   m.electrical.reviewBy=actor;p.version++;msg=m.label
  }else{
   check(P.editable(p.role)&&(p.role==='owner'||actor===m.owner),'请由设计成员载入演练记录');
   check((variant==='reduced'&&m.corrected)||['ok','missing','unit','fail'].includes(variant),'旧版报告不适用，请使用本版记录');
   p.version++;measure(p,m,variant,actor);msg='载入演练记录 '+m.electrical.revision+'，通过 '+m.electrical.pass+'/'+m.electrical.total;
   for(const down of p.mods.filter(x=>x.id!==id&&E.impacts(p.mods,[id]).includes(x.id))){
    down.electrical.stale=true;down.code='stale';down.label='上游更新，需复验'
   }
  }
  s.rev++;s.gate=null;
  s.audit.push({seq:s.rev,time:stamp(),actor,version:p.version,baseline:s.baseline,message:m.name+' · '+msg+' · '+reason.trim()});
  return p
 }
 return {seed,sync,run,detail,fields,measure}
});
