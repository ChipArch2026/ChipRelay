'use strict';
// Circuit acceptance is derived from the engineering journal, never from dashboard counters.
const C=require('./core'),{createHash}=require('node:crypto');
const digest=data=>createHash('sha256').update(data).digest('hex');
const fingerprint=(p,m)=>digest(JSON.stringify([p.id,m.id,m.v,m.plan,...(m.sosSeq?[m.sosSeq,m.sosKey]:[])]));
function matrix(p,m){
 return summarize(m.plan,C.last(m),fingerprint(p,m),C.sig(p,m),m.review?.user||'')
}
function summarize(plan,r,fp,binding,reviewBy=''){
 const source=r?.csv;
 const found=new Map(),raw=source?C.csv(source).filter(row=>!r.external||row['轮次']===r.round):[];
 for(const x of raw)found.set(JSON.stringify([x['工况'],x['指标']]),x);
 const cells=new Map((r?.cells||[]).map(c=>[JSON.stringify([c.case,c.key]),c]));
 const stale=!!r&&binding!==r.binding;
 const rows=[],totals=[],cases=new Map(plan.cases.map(k=>[k,{name:k,ok:true,complete:true,ran:true}]));
 const provenance=new Set(),missing=new Set();
 for(const k of plan.metrics){
  const stat={...k,expected:plan.cases.length,executed:0,valid:0,pass:0,failed:0,worst:null};
  for(const name of plan.cases){
   const key=JSON.stringify([name,k.key]),c=cells.get(key),row=found.get(key),point=cases.get(name);
   const reason=c?.error||'';
   const status=row?.['执行状态'],origin=row?.['来源']||row?.['日志']||c?.source||'';
   const ran=!!c&&status==='OK'&&!['重复','缺测','执行异常'].includes(reason);
   let error=stale?'版本失效':!c?'缺测':reason&&reason!=='超限'?reason:!status?'缺执行状态':status!=='OK'?'执行异常':
     !origin||origin==='教学数据'?'缺有效来源':row?.['单位']&&row['单位']!==k.unit?'单位不符':
     !Number.isFinite(c.value)||!Number.isFinite(c.margin)?'无效读数':reason;
   if(origin)provenance.add(origin);
   const valid=ran&&(!error||error==='超限');
   if(!valid&&!error)error='不可判定';
   const item={case:name,key:k.key,id:c?.id||'',value:valid?c.value:null,margin:valid?c.margin:null,source:origin,status:status||'',error};
   if(ran)stat.executed++;else point.ran=false;
   if(valid){
    stat.valid++;if(!stat.worst||item.margin<stat.worst.margin)stat.worst=item;
    if(error)stat.failed++;else stat.pass++
   }else{point.complete=false;missing.add(name)}
   if(error)point.ok=false;
   rows.push(item)
  }
  totals.push(stat)
 }
 const pts=[...cases.values()],sum=k=>totals.reduce((n,t)=>n+t[k],0);
 const meta={...(r?.intake?{intake:r.intake}:{}),fingerprint:fp,binding,run:r?.seq||0,runBinding:r?.binding||'',revision:r?.revision||'',source:r?.source||'',runBy:r?.user||'',reviewBy,runHash:source?digest(source):'',origin:plan.origin,
  stale,total:rows.length,valid:sum('valid'),failed:sum('failed'),pass:sum('pass'),executed:sum('executed'),cases:pts.length,full:pts.filter(c=>c.complete).length,passed:pts.filter(c=>c.ok).length,origins:provenance.size,totals};
 return {meta,rows,plan}
}
function example(){
 const check=require('node:assert/strict');
 const r=require('./examples/full/review.json'),csv=require('node:fs').readFileSync(require('node:path').join(__dirname,'examples/full/checks.csv'),'utf8');
 const cases=[];
 for(const side of ['pre','post'])for(const corner of ['tt','ff','ss','fs','sf'])for(const v of [1620,1800,1950])for(const t of [-40,27,85])for(const load of [5,8,16])cases.push(side+' '+corner+' '+v+'mV '+t+'C '+load+'pF');
 const units={gain_db:'dB',ugbw_mhz:'MHz',pm_deg:'°',overshoot_pct:'%',error_pct:'%',power_uw:'µW',offset_mv:'mV'};
 const p={id:'SKY130A',mods:[]},plan={name:'RELAY8 · 运算放大器',owner:'随包案例',basis:'SKY130A · ngspice 46 · 14 µA / 2 pF / 5.3 kΩ · 0.9 V 至 1.0 V 阶跃',deps:[],cases,origin:r.criteria,metrics:Object.entries(r.recipe.limits).map(([key,[op,limit]])=>({key,unit:units[key],op,limit}))};
 const m={id:'M1',v:1,plan,runs:[]};p.mods.push(m);
 const run=C.grade(p,m,csv,C.rounds(csv)[0]);
 m.runs.push({...run,csv,seq:1,revision:'RELAY8 / 14 µA / 2 pF / 5.3 kΩ',source:'examples/full/checks.csv'});
 const out=matrix(p,m);
 check.equal(out.meta.valid,1890);check.equal(out.meta.failed,101);
 check.equal(out.meta.passed,169);check(out.rows.every(x=>x.source===r.checksum));
 const map=new Map(r.rows.map(x=>[[x.side,x.corner,x.mv+'mV',x.temp+'C',x.load+'pF'].join(' '),x]));
 for(const row of out.rows)check.equal(row.value,map.get(row.case)[row.key]);
 return {...out,recipe:r.recipe,checksum:r.checksum}
}
module.exports={matrix,example,digest,summarize};
