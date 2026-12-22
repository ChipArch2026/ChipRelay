'use strict';
(function(root,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./circuit-policy'));
 else root.EvidenceIntake=make(root.CircuitPolicy)
})(globalThis,function(E){
 const requireOK=(cond,message,status=400)=>{if(!cond)throw Object.assign(Error(message),{status})};
 const sig=(s,p,m)=>[p.pid,m.id,m.electrical.fingerprint,m.electrical.binding,s.contracts?.[m.id]?.revision,s.baseline,p.sos?.digest||''];
 const current=(s,p,m,v)=>!!(m?.electrical&&v&&s.contracts?.[m.id]?.approved&&!E.outdated(s,m)&&JSON.stringify(v.spec.binding)===JSON.stringify(sig(s,p,m)));
 const versions=(s,id)=>s.collectors?.[id]||[];
 const latest=(s,id)=>versions(s,id).at(-1);
 const edit=(p,m)=>p.role==='owner'||p.role==='editor'&&m.owner===p.actor;
 function apply(s,a,p){
  const m=p.mods.find(x=>x.id===a.mid),v=latest(s,a.mid),def=p.intakePlan;
  const reason=typeof a.reason==='string'&&a.reason.trim();
  requireOK(reason&&reason.length<=500&&m,'请确认目标模块并填写依据（最多 500 字）');
  const record={actor:p.actor,time:p.time,reason,engineering:p.version};
  if(a.kind==='capturePlan'){
   requireOK(edit(p,m),'仅模块设计人或项目负责人可提交采集方案',403);
   requireOK(def&&current(s,p,m,def),'验收计划或工程版本已变化',409);
   requireOK(!v||v.returned||def.hash!==v.hash,'方案未变化，无需重复提交',409);
   const list=(s.collectors??={})[m.id]??=[];
   list.push({...record,...def,rev:list.length+1});
   return m.name+' · 冻结采集方案 F'+list.length+' · '+reason
  }
  requireOK(v&&!v.approved&&!v.returned&&current(s,p,m,v)&&a.hash===v.hash&&a.rev===v.rev,'采集方案已更新或已处理',409);
  requireOK(['reviewer','owner'].includes(p.role)&&![v.actor,m.owner].includes(p.actor),'须由其他成员独立复核采集方案',403);
  requireOK(typeof a.approve==='boolean','请选择决定');
  Object.assign(v,{approved:a.approve,returned:!a.approve,decision:record});
  if(a.approve){requireOK(p.intakeTicket,'采集凭据未生成');v.ticket=p.intakeTicket}
  return m.name+' · 采集方案 F'+v.rev+(a.approve?' 批准':' 退回')+' · '+reason
 }
 const numPattern=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
 function parse(mode,raw,job,run,ticket){
  const fields=new Map();
  const push=(name,v,unit,line)=>{
   const k=name.toLowerCase();
   if(fields.has(k)){fields.set(k,{error:'重复读数'});return}
   fields.set(k,{v,unit,line})
  };
  if(mode==='json'){
   let a;
   try{a=JSON.parse(raw)}catch{return {error:'结果格式无效'}}
   if(a?.case!==job.name||a.run!==run||a.ticket!==ticket)return {error:'工况或批次不匹配'};
   if(a.status!=='OK'||!Array.isArray(a.readings))return {error:'执行异常'};
   for(const [i,z] of a.readings.entries()){
    if(!z||typeof z.name!=='string'||typeof z.unit!=='string'||!z.unit)return {error:'读数格式无效'};
    push(z.name,z.value,z.unit,i+1)
   }
  }else{
   if(!/^\s*Measurements for .+ Analysis\s*$/im.test(raw)||!/^\s*Total analysis time \(seconds\)\s*=\s*[\d.e+-]+\s*$/im.test(raw)||
      /^\s*(?:fatal|error|panic|simulation interrupted|.*doAnalyses:|.*timestep too small|.*simulation.*aborted|.*convergence failed|.*measurement.*failed)/im.test(raw))return {error:'执行异常或日志未完成'};
   let active=false;
   for(const [i,line] of raw.split(/\r?\n/).entries()){
    if(/^\s*Measurements for .+ Analysis\s*$/i.test(line)){active=true;continue}
    if(/^\s*Total analysis time/i.test(line))active=false;
    const r=active&&line.match(/^\s*([a-z_][\w.]*)\s*=\s*(\S+)\s*(.*)$/i);
    if(r)push(r[1],r[3]&&!/^(?:targ|trig|from|to|at|min|max|time|when)\s*=/i.test(r[3])&&!/^at\s+/i.test(r[3])?'invalid':r[2],null,i+1)
   }
  }
  return {fields}
 }
 const families=[['s','ms','us','ns','ps','fs'],['V','mV','uV','nV','pV'],['A','mA','uA','nA','pA'],['W','mW','uW','nW','pW'],['F','mF','uF','nF','pF','fF'],['GHz','MHz','kHz','Hz']];
 function factor(from,to){
  const clean=s=>s.replace(/[µμ]/g,'u');
  const a=clean(from),b=clean(to);if(a===b)return 1;
  const d=families.find(t=>t.includes(a)&&t.includes(b));
  requireOK(d,'源单位与工程单位不兼容');return 1000**(d.indexOf(b)-d.indexOf(a))
 }
 function evaluate(spec,run,records,ticket){
  const rows=[],cases=[];
  for(const job of spec.jobs){
   const item=records.get(job.name);
   const result=!item?{error:'缺少工况'}:item.error?{error:item.error}:item.exit!==0?{error:'执行失败'}:parse(spec.mode,item.text,job,run,ticket);
   let valid=0,passed=0;
   for(const k of spec.metrics){
    const point=result.fields?.get(k.alias.toLowerCase());
    let error=result.error||(!point?'缺测':point.error||''),value=null,margin=null;
    if(!error&&point.unit!==null&&point.unit!==k.rawUnit)error='单位不符';
    if(!error){
     const raw=point.v,r=Number(raw);
     if(!['number','string'].includes(typeof raw)||!numPattern.test(String(raw))||!Number.isFinite(r)||(r===0&&/[1-9]/.test(String(raw).split(/[eE]/)[0])))error='读数无效';
     else{
      value=r*factor(k.rawUnit,k.unit);
      margin=(k.op==='>='?1:-1)*(value-k.limit);
      if(!Number.isFinite(margin)||r!==0&&value===0){error='换算无效';value=margin=null}
      else{valid++;if(margin<0)error='超限';else passed++}
     }
    }
    rows.push({case:job.name,key:k.key,unit:k.unit,op:k.op,limit:k.limit,alias:k.alias,rawUnit:k.rawUnit,raw:point?.v==null?null:String(point.v).slice(0,70),line:point?.line,log:job.log,hash:item?.hash,value,margin,error})
   }
   cases.push({name:job.name,ran:!result.error,valid,passed,total:spec.metrics.length,error:result.error||'',bench:job.bench,log:job.log})
  }
  const sum=key=>cases.reduce((n,r)=>n+r[key],0),valid=sum('valid'),pass=sum('passed'),total=rows.length;
  const worst=spec.metrics.map(k=>rows.filter(r=>r.key===k.key&&r.margin!==null).reduce((a,x)=>!a||x.margin<a.margin?x:a,null));
  return {run,rows,cases,worst,total,executed:cases.filter(x=>x.ran).length,valid,pass,failed:valid-pass,complete:valid===total&&total>0}
 }
 return {requireOK,sig,current,versions,latest,edit,apply,evaluate,factor}
});
