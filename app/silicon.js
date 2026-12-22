'use strict';
// A bench condition is mapped explicitly to a simulation reference. A die is never assigned a process corner.
(function(g,make){
 if(typeof module==='object'&&module.exports)module.exports=make(require('./portfolio'),require('./reuse'),require('./knowledge'));
 else g.RelaySilicon=make(g.Portfolio,g.RelayReuse,g.DesignKnowledge)
})(globalThis,function(P,R,K){
 const {check}=P;
 const labels={fail:'规格超限',guard:'临界待确认',drift:'偏差超限',pass:'两项满足',missing:'缺测',invalid:'无效',duplicate:'重复',error:'执行异常'};
 const header=['计划号','设计绑定','芯片版次','批次','晶圆','样片','测试条件','仿真工况','指标','单位','测试程序','仪器','运行号','实测值','状态','原始记录'];
 const text=(s,n=150)=>{check(typeof s==='string'&&s.trim()&&s.length<=n&&!/[\0\r\n]/.test(s),'请填写非空单行文本，最多 '+n+' 字');return s.trim()};
 const code=s=>{const v=text(s,60);check(/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(v),'标识请使用文字、数字、点、下划线或短横线');return v};
 const numeric=s=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d{1,3})?$/.test(String(s))&&String(s).length<=40&&Number.isFinite(+s)&&Math.abs(+s)<=1e100&&(+s!==0?Math.abs(+s)>=1e-100:!/[1-9]/.test(String(s).split(/e/i)[0]));
 // Subtract decimal inputs before converting to numbers for display. Equality is inclusive.
 function decimal(s){
  const [m,e='0']=String(s).toLowerCase().split('e'),dec=m.split('.')[1]||'';
  return [BigInt(m.replace('.','')),Number(e)-dec.length]
 }
 function calc(v,sim,limit,op,tol,unc){
  const d=[v,sim,limit,tol,unc].map(decimal),exp=Math.min(...d.map(x=>x[1]));
  const [a,b,l,t,u]=d.map(([n,k])=>n*10n**BigInt(k-exp));
  const delta=a-b,abs=delta<0n?-delta:delta,margin=op==='>='?a-l:l-a,fmt=n=>Number(n+'e'+exp);
  const spec=margin<0n?'fail':margin<u?'guard':'pass',drift=abs>t;
  return {value:fmt(a),delta:fmt(delta),margin:fmt(margin),spec,drift,kind:spec!=='pass'?spec:drift?'drift':'pass'}
 }
 function freeze(p,m,detail,d,id){
  const key=d.key,metric=detail.plan.metrics.find(x=>x.key===key),why=K.gaps(p,m,key);
  check(metric&&!why.length,why.join('，')||'指标无效',409);
  const dies=Array.isArray(d.dies)?d.dies:[],conditions=Array.isArray(d.conditions)?d.conditions:[];
  check(dies.length&&conditions.length&&conditions.length<=100&&dies.length*conditions.length<=5000,'每计划需 1 至 100 个条件，最多 5000 个测点');
  const devices=dies.map(x=>({wafer:code(x.wafer),die:code(x.die)}));
  check(new Set(devices.map(x=>JSON.stringify(x))).size===dies.length,'晶圆与样片编号重复');
  const refs=conditions.map(c=>{
   const name=text(c.name,180),r=detail.rows.find(z=>z.case===c.ref&&z.key===key);
   check(r&&!r.error&&r.status==='OK'&&r.source&&numeric(r.value),'缺少可核对的仿真基准');
   return {name,ref:r.case,simulation:r.value,source:r.source}
  });
  check(new Set(refs.map(c=>c.name)).size===refs.length,'测试条件名称重复');
  for(const v of [d.tolerance,d.uncertainty])check(numeric(v)&&+v>=0&&String(v).length<=16,'请填写非负偏差阈值和不确定度');
  const source=K.evidence(p,m,key);
  check(source.unit&&numeric(metric.limit),'来源单位或限值无效');
  return {id,source,lot:code(d.lot),spin:code(d.spin),program:text(d.program),station:text(d.station),calibration:text(d.calibration),
   method:text(d.method,500),mapping:text(d.mapping,500),devices,conditions:refs,tolerance:+d.tolerance,uncertainty:+d.uncertainty}
 }
 function expected(plan){
  const s=plan.source;
  return plan.devices.flatMap(({wafer,die})=>plan.conditions.map(c=>({
   wafer,die,...c,fields:[plan.id,s.binding,plan.spin,plan.lot,wafer,die,c.name,c.ref,s.key,s.unit,plan.program,plan.station]
  })))
 }
 const quote=v=>'"'+String(v).replace(/"/g,'""')+'"';
 const encode=rows=>rows.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
 function template(plan){return encode([header,...expected(plan).map(r=>[...r.fields,'','','',''])])}
 function parse(line){
  const a=[];let i=0;
  for(;;){
   let v='';
   if(line[i]==='"'){
    i++;for(;;){
     check(i<line.length,'CSV 引号没有闭合');
     const c=line[i++];if(c!=='"'){v+=c;continue}
     if(line[i]!=='"')break;
     v+='"';i++
    }
   }else{while(i<line.length&&line[i]!==','){check(line[i]!=='"','CSV 引号位置不正确');v+=line[i++]}}
   a.push(v);if(i===line.length)return a;check(line[i++]===',','请使用英文逗号分隔')
  }
 }
 function evaluate(plan,raw){
  check(typeof raw==='string'&&raw.length<=8000000&&!/[\u0000\uFFFD]/.test(raw),'请上传 UTF-8 CSV，最多 800 万字符');
  const lines=raw.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/);
  if(lines.at(-1)==='')lines.pop();
  check(lines.length>=2&&lines.length<=10001&&R.same(parse(lines[0]),header),'请使用本计划导出的 CSV 表头，最多 10000 条记录');
  const rows=expected(plan),lookup=new Map(rows.map((r,i)=>[JSON.stringify(r.fields),i])),seen=new Map();
  let run='';
  for(let i=1;i<lines.length;i++){
   check(lines[i].length<=4096,'CSV 单行过长');
   const parts=parse(lines[i]),index=lookup.get(JSON.stringify(parts.slice(0,12)));
   check(parts.length===header.length&&index!==undefined,'第 '+(i+1)+' 行与冻结计划不符，请核对版次、批次、工况、单位与设备');
   const [batch,v,status,trace]=parts.slice(12),id=code(batch);
   check(batch===id&&(!run||id===run),'文件须使用同一个运行号');run=id;
   const record={line:i+1,input:v,status,trace};
   if(!seen.has(index))seen.set(index,[]);seen.get(index).push(record)
  }
  const s=plan.source;
  const cells=rows.map(({fields,...r},i)=>{
   const samples=seen.get(i)||[],a=samples[0];
   let kind=!a?'missing':samples.length>1?'duplicate':a.status!=='OK'?'error':!numeric(a.input)||!a.trace.trim()||a.trace.length>250?'invalid':'';
   return {...r,samples,...(kind?{kind}:calc(a.input,r.simulation,s.limit,s.op,plan.tolerance,plan.uncertainty))}
  });
  const valid=cells.filter(r=>r.spec),abnormal=cells.filter(r=>r.kind!=='pass');
  const min=valid.reduce((a,b)=>!a||a.margin>b.margin?b:a,null);
  const max=valid.reduce((a,b)=>!a||Math.abs(a.delta)<Math.abs(b.delta)?b:a,null);
  const stats={expected:rows.length,records:lines.length-1,executed:cells.filter(c=>c.samples.length===1&&c.samples[0].status==='OK').length,
   valid:valid.length,failed:valid.filter(r=>r.spec==='fail').length,guard:valid.filter(r=>r.spec==='guard').length,
   drift:valid.filter(r=>r.drift).length,affected:new Set(abnormal.map(r=>JSON.stringify([r.wafer,r.die]))).size,open:abnormal.length};
  const groups=plan.conditions.map(c=>{
   const a=valid.filter(v=>v.name===c.name),d=a.map(v=>v.delta);
   return {name:c.name,ref:c.ref,n:a.length,bias:a.length?d.reduce((s,t)=>s+t,0)/d.length:null,peak:a.length?Math.max(...d.map(Math.abs)):null}
  });
  return {run,stats,groups,cells,min,max}
 }
 function changes(previous,next){
  if(!previous)return null;
  const points=[],counts={resolved:0,persistent:0,added:0,stable:0};
  check(previous.cells.length===next.cells.length,'两轮计划不一致',409);
  for(const [i,a] of previous.cells.entries()){
   const b=next.cells[i];
   check(a.wafer===b.wafer&&a.die===b.die&&a.name===b.name&&a.ref===b.ref,'样片或条件不一致',409);
   const state=a.kind==='pass'?(b.kind==='pass'?'stable':'added'):b.kind==='pass'?'resolved':'persistent';
   counts[state]++;
   if(state!=='stable')points.push({wafer:a.wafer,die:a.die,name:a.name,ref:a.ref,before:a.value??null,after:b.value??null,from:a.kind,to:b.kind,wasDrift:!!a.drift,isDrift:!!b.drift,state})
  }
  return {from:previous.run,to:next.run,counts,points}
 }
 function comparison(c,items){
  const a=c.plan,shape=z=>[z.source.mid,z.source.key,z.source.unit,z.source.limit,z.source.op,z.source.fingerprint,z.source.runHash,z.source.sos,z.source.baseline,z.source.contract,z.spin,z.tolerance,z.uncertainty,z.station,z.program,z.calibration,z.method,z.mapping,z.conditions];
  return items.filter(x=>x.id!==c.id&&x.plan.lot!==a.lot&&x.closed&&R.same(shape(x.plan),shape(a))).map(x=>{
   const r=x.rounds.at(-1);
   return {lot:x.plan.lot,run:r.run,groups:r.groups,id:x.id,hash:r.hash}
  })
 }
 function fold(events){
  const map=new Map();
  for(const e of events){
   if(e.kind==='plan'){map.set(e.id,{...e,status:'待审核',rounds:[],history:[],rev:0});}
   const c=map.get(e.campaign);check(c,'硅后计划引用无效',409);
   c.rev++;const {raw,plan,...log}=e;c.history.push(log);
   if(e.kind==='approve'){c.approval=e;c.status=e.accept?'待测量':'已退回'}
   if(e.kind==='run'){c.rounds.push(log);c.status=e.stats.open?'待整改':'待独立复核'}
   if(e.kind==='address'){c.status='待复测';c.address=e}
   if(e.kind==='close'){c.status=e.accept?'已复核':'待整改';if(e.accept)c.closed=e}
   if(e.kind==='cancel'){c.status='已终止';c.cancel=e}
  }
  return [...map.values()].reverse()
 }
 function stale(c,p){
  const s=c.plan.source,m=p.mods.find(m=>m.id===s.mid);
  return K.issues(p,m,s)
 }
 function rights(p,c,actor){
  const s=c.plan.source,editor=['owner','editor'].includes(p.role),review=['owner','reviewer'].includes(p.role);
  const independent=review&&![c.actor,s.owner,s.runBy,...c.history.filter(x=>['address','run'].includes(x.kind)).map(e=>e.actor)].includes(actor);
  return {approve:c.status==='待审核'&&independent,run:editor&&['待测量','待复测'].includes(c.status),
   address:c.status==='待整改'&&(p.role==='owner'||editor&&actor===s.owner),close:c.status==='待独立复核'&&independent,
   cancel:p.role==='owner'&&!['已终止','已复核','已退回'].includes(c.status)}
 }
 function ref(c){
  const s=c.plan.source,r=c.rounds.at(-1);
  check(c.closed&&r&&!r.stats.open,'仅可引用已独立复核的硅后结果',409);
  return {campaign:c.id,lot:c.plan.lot,spin:c.plan.spin,mid:s.mid,key:s.key,run:r.run,hash:r.hash,count:r.stats.valid,first:c.rounds[0].stats,
   reviewer:c.closed.actor,decision:c.closed.reason,action:c.address?.reason||'',date:c.closed.at}
 }
 function operate({p,actor,events,detail,uuid,hash,at},d){
  const cases=fold(events),c=cases.find(y=>y.id===d.campaign);
  const view=y=>({...y,stale:stale(y,p),rights:rights(p,y,actor)});
  if(d.action==='list')return {cases:cases.map(view),stamp:R.stamp(p)};
  const changed=ok=>check(ok,'工程或硅后记录已更新，请刷新',409);
  const auth=ok=>check(ok,'当前身份无权执行，独立复核须避开设计、提交与测量人员',403);
  changed(R.same(d.stamp,R.stamp(p)));
  const id=uuid(),kind=d.action,event={id,kind,pid:p.pid,actor,at,campaign:c?.id||id};
  if(kind==='plan'){
   const m=p.mods.find(z=>z.id===d.mid);auth(m&&K.writer(p,m,actor));
   const plan=freeze(p,m,detail(p,m),d,id);event.campaign=id;
   check(!cases.some(x=>!['已终止','已退回'].includes(x.status)&&x.plan.lot===plan.lot&&x.plan.spin===plan.spin&&x.plan.source.mid===m.id&&x.plan.source.key===d.key&&x.plan.program===plan.program),'同版次、批次、模块、指标与测试程序已有计划',409);
   return {event:{...event,plan}}
  }
  changed(c&&c.rev===d.rev);
  if(kind==='archive'){
   const r=events.find(z=>z.id===d.round&&z.campaign===c.id&&z.kind==='run');
   check(r&&hash(r.raw)===r.hash,'原始数据摘要异常',409);
   const i=c.rounds.findIndex(x=>x.id===r.id),old=i>0?events.find(e=>e.id===c.rounds[i-1].id):null,report=evaluate(c.plan,r.raw);
   if(old)check(hash(old.raw)===old.hash,'上轮原始测量摘要异常',409);
   return {format:'chiprelay-silicon/1',campaign:view(c),round:r.id,raw:r.raw,hash:r.hash,report,changes:changes(old?evaluate(c.plan,old.raw):null,report)}
  }
  const can=rights(p,c,actor);
  if(kind==='preview'||kind==='run'){
   auth(can.run);
   const r=evaluate(c.plan,d.raw),digest=hash(d.raw);
   check(!c.rounds.some(y=>y.hash===digest||y.run===r.run),'本计划已使用该运行号或文件',409);
   const paths=new Set(r.cells.flatMap(y=>y.samples.map(v=>v.trace.trim()).filter(Boolean)));
   let prior=null;
   for(const e of events)if(e.kind==='run'&&e.campaign===c.id){
    check(hash(e.raw)===e.hash,'先前测量文件摘要异常',409);
    const old=evaluate(c.plan,e.raw);prior=old;
    check(!old.cells.some(y=>y.samples.some(a=>a.trace.trim()&&paths.has(a.trace.trim()))),'复测须使用新的原始记录定位符，禁止重用上一轮数据',409)
   }
   if(kind==='preview')return {report:r,hash:digest,changes:changes(prior,r)};
   changed(d.hash===digest);
   return {event:{...event,raw:d.raw,hash:digest,run:r.run,stats:r.stats,groups:r.groups,min:r.min,max:r.max,reason:text(d.reason,500)}}
  }
  check(['approve','close','address','cancel'].includes(kind),'硅后操作无效');auth(can[kind]);
  if(kind==='approve'||kind==='close'){
   check(typeof d.accept==='boolean','请选择明确的审核决定');
   if(kind==='approve'&&d.accept)check(!stale(c,p).length,'基准已变化，请重新冻结计划',409);
   event.accept=d.accept
  }
  if(kind==='address'){
   event.cause=text(d.cause,500);event.proof=text(d.proof,250);
   check(['测试系统','模型关联','电路设计','样片差异','待查明'].includes(d.category),'请选择调查方向');event.category=d.category
  }
  return {event:{...event,reason:text(d.reason,500)}}
 }
 return {changes,comparison,operate,expected,template,encode,header,evaluate,labels,rights,fold,stale,ref,calc}
});
