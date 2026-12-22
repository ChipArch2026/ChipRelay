'use strict';
const RelayNative=(()=>{
const need=(v,m)=>{if(!v)throw Error(m)};
const domain={w:[6,8,10,12,16],ib:[12,16,20,24],cc:[2,3,4,5,6]};
const limits={gain_db:['>=',50],ugbw_mhz:['>=',5],pm_deg:['>=',60],overshoot_pct:['<=',6],error_pct:['<=',0.1],power_uw:['<=',400],offset_mv:['<=',5]};
const signature=x=>[x.w,x.ib,x.cc].join('/');
function params(x){
 need(x&&Object.keys(x).length===3&&Object.entries(domain).every(([k,a])=>a.includes(x[k])),'参数超出离散允许域');
 return {w:x.w,ib:x.ib,cc:x.cc}
}
function config(c={}){
 const q={start:params(c.start||{w:16,ib:24,cc:2}),power:c.power??250,speed:c.speed??5,rounds:c.rounds??6,minimum:c.minimum??3,mode:c.mode??'model'};
 need(['model','rules'].includes(q.mode)&&Number.isInteger(q.rounds)&&Number.isInteger(q.minimum)&&q.rounds>=q.minimum&&q.rounds<=30&&q.minimum>=1,'轮数或选点方式不正确');
 need(Number.isFinite(q.power)&&q.power>0&&q.power<=400&&Number.isFinite(q.speed)&&q.speed>=5,'目标不能放宽硬性指标');
 return q
}
function grade(r,asked,cfg){
 need(r?.ok===true&&r.id===asked.id&&signature(params(r.params))===signature(asked.params),'返回版本或参数不匹配');
 need(['sourceUnchanged','checkSave','reopened','netlistMatched','spectre'].every(k=>r.checks?.[k]===true),'原理图、网表或仿真证据不全');
 need(Array.isArray(r.cases)&&r.cases.length===3&&[5,8,16].every(v=>r.cases.filter(x=>x.load_pf===v).length===1),'负载缺失、重复或超出计划');
 const cells=[],bad=[],worst={},goals=[];
 for(const [key,[op,limit]] of Object.entries(limits)){
  let w;
  for(const row of r.cases){
   const value=row[key],margin=(op==='>='?1:-1)*(value-limit);
   need(Number.isFinite(value)&&Number.isFinite(margin)&&(!['power_uw','overshoot_pct','error_pct','offset_mv','ugbw_mhz'].includes(key)||value>=0),'缺测或无效读数 '+key);
   const cell={load:row.load_pf,key,op,limit,value,margin};cells.push(cell);
   if(!w||w.margin>margin)w=cell;
   if(margin<0)bad.push(cell)
  }
  worst[key]=w.value;
 }
 if(worst.power_uw>cfg.power)goals.push('power_uw');
 if(worst.ugbw_mhz<cfg.speed)goals.push('ugbw_mhz');
 const loss=bad.reduce((s,x)=>s-x.margin/x.limit,0)+Math.max(0,worst.power_uw/cfg.power-1)+Math.max(0,1-worst.ugbw_mhz/cfg.speed);
 return {ok:!bad.length&&!goals.length,passed:cells.length-bad.length,total:cells.length,worst,goals,bad,loss};
}
function compare(a,b){
 const x=a.grade,y=b.grade;
 return Number(y.ok)-Number(x.ok)||y.passed-x.passed||x.loss-y.loss||y.worst.ugbw_mhz-x.worst.ugbw_mhz||x.worst.power_uw-y.worst.power_uw
}

async function unpack(x){
 need(x?.format==='chiprelay-native/1'&&x.finished===true&&typeof x.run==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(x.run),'请使用已结束的原生多轮优化记录');
 const cfg=config(x.config);
 need(Array.isArray(x.history)&&x.history.length>0&&x.history.length<=cfg.rounds,'记录轮数无效');
 need(x.limits&&Object.keys(x.limits).length===7&&Object.entries(limits).every(([k,v])=>JSON.stringify(x.limits[k])===JSON.stringify(v)),'记录中的硬门限不匹配');
 const seen=new Set(),rounds=[];
 for(const [i,r] of x.history.entries()){
  const id='r'+String(i+1).padStart(2,'0'),args=params(r.params),sig=signature(args);
  need(r.id===id&&(i||signature(cfg.start)===sig)&&!seen.has(sig),'轮次、起点或候选参数不一致');seen.add(sig);
  const raw=r.result,g=grade(raw,{id,params:args},cfg);
  need(raw.command==='run'&&/^[0-9a-f]{64}$/.test(raw.sha256?.netlist)&&raw.sha256?.['source.tsv']===raw.sha256?.['source-after.tsv']&&/^[0-9a-f]{64}$/.test(raw.sha256?.['source.tsv']),'缺少网表或源图摘要');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(raw)));
  need(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')===r.resultHash,'第 '+(i+1)+' 轮结果摘要不匹配');
  rounds.push({id,params:args,result:raw,grade:g,hash:r.resultHash});
 }
 const best=rounds.slice().sort(compare)[0];
 return {run:x.run,cfg,rounds,best}
}
async function project(C,x,pid,user){
 const {run,cfg,rounds,best}=await unpack(x);
 let state=C.blank();const events=[];
 const add=a=>{const e={user,time:new Date().toISOString(),a};state=C.apply(state,a,e);events.push(e)};
 const units={gain_db:'dB',ugbw_mhz:'MHz',pm_deg:'°',overshoot_pct:'%',error_pct:'%',power_uw:'µW',offset_mv:'mV'};
 const metrics=Object.entries(limits).map(([key,[op,limit]])=>({key,op,limit,unit:units[key]})),loads=[5,8,16];
 add({kind:'create',pid,name:'原生优化 · '+run,goal:'八管放大器 · 1.8 V / 27 °C。优化目标为功耗 ≤ '+cfg.power+' µW、交越频率 ≥ '+cfg.speed+' MHz。'+(best.grade.ok?'达标轮次中最差交越频率最高的是 '+best.id+'。':'本次没有达到全部目标的轮次。')+'矩阵按测量顺序显示 21 项硬门限，末轮不代表已采用。'});
 add({kind:'plan',plan:{name:'放大器 · Spectre',owner:user,basis:'导入 '+run+' 的实测摘要。由三档负载下的原始读数重新判定，未在导入时重新运行 EDA 或复算波形。保留原任务目录用于复核。',deps:[],cases:loads.map(v=>v+' pF'),metrics}});
 for(const r of rounds){
  const m=state.mods[0],q=r.params;
  const cells=metrics.flatMap(k=>loads.map(v=>r.result.cases.find(c=>c.load_pf===v)[k.key]));
  let i=0;
  const csv=C.template(state,m,cells).replaceAll('"教学数据"',()=>'"'+run+'/'+r.id+' · '+loads[i++%3]+' pF · netlist '+r.result.sha256.netlist+' · result '+r.hash+'"');
  add({kind:'run',id:'M1',binding:C.sig(state,m),csv,file:run+'/'+r.id+'/result.json',revision:r.id+' · W '+q.w+' µm / Ib '+q.ib+' µA / Cc '+q.cc+' pF · '+(r.grade.ok?'目标满足':'目标未满足')});
 }
 return {id:pid,events}
}
return {need,domain,limits,signature,params,config,grade,compare,unpack,project};
})();
if(typeof module!=='undefined')module.exports=RelayNative;
