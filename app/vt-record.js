'use strict';
const RelayVT=(()=>{
const N=typeof module==='undefined'?RelayNative:require('./native-record.js');
const {need,limits}=N,keys=Object.keys(limits),loads=[5,8,16],temperatures=[-40,27,85],volts=[1620,1800,1980];
const grid=volts.flatMap(mv=>temperatures.map(temp=>({key:'v'+mv+'_t'+temp,mv,temp})));
const units=['dB','MHz','°','%','%','µW','mV'],names=['低频增益','交越频率','相位裕度','过冲','窗口误差','静态功耗','初始偏差'];
const metrics=keys.map((key,i)=>({key,unit:units[i],name:names[i],op:limits[key][0],limit:limits[key][1]}));
const label=c=>(c.mv/1000).toFixed(2)+' V · '+c.temp+' °C · '+c.load+' pF';
const sig=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
async function digest(x){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x)))),v=>v.toString(16).padStart(2,'0')).join('')}
function checkRound(x,plan,cfg){
 need(x?.format==='chiprelay-vt-round/1'&&x.id===plan.id&&/^r(0[1-9]|[12]\d|30)$/.test(x.id)&&sig(x.netlist)&&x.netlist===plan.netlist&&N.signature(N.params(x.params))===N.signature(N.params(plan.params)),'原理图版本、参数或网表不一致');
 need(x.model==='MOS1'&&JSON.stringify(x.loads)===JSON.stringify(loads)&&JSON.stringify(x.grid)===JSON.stringify(grid)&&JSON.stringify(x.limits)===JSON.stringify(limits),'工况或门限与固定计划不符');
 const ng=x.engine==='ngspice-46';
 need((ng?x.recipe==='browser-v1':['vt.py','measure.py','verify.py','recheck.py'].every(k=>sig(x.recipe?.[k])))&&x.finished&&Array.isArray(x.groups)&&x.groups.length===9,'仿真证据不全');
 const cases=[],worst={},bad=[];
 for(const [i,g] of x.groups.entries()){
  const z=grid[i];
  need(g.key===z.key&&g.mv===z.mv&&g.temp===z.temp&&Array.isArray(g.cases)&&g.cases.length===3,'电压、温度有重复、缺失或顺序错误');
  need((ng?['metrics.json','logs']:['harness.spectre','metrics.json','waveforms.csv','ac.csv','spectre.log']).every(k=>sig(g.sha256?.[k])),'波形或仿真摘要缺失');
  for(const load of loads){
   const raw=g.cases.find(v=>v.load_pf===load);
   need(raw,'负载缺失或重复');
   const c={...z,load,values:{},bad:[],sha:g.sha256},num=cases.length;
   for(const [i,k]of keys.entries()){
    const v=raw[k],m=metrics[i],margin=(m.op==='>='?1:-1)*(v-m.limit);
    need(Number.isFinite(v)&&Number.isFinite(margin)&&(![1,3,4,5,6].includes(i)||v>=0),'测量缺失或数值无效');
    c.values[k]=v;
    if(margin<0){c.bad.push(k);bad.push({num,k,margin})}
    if(!worst[k]||margin<worst[k].margin)worst[k]={num,margin,value:v}
   }
   c.goals=[...(raw.power_uw>cfg.power?['power_uw']:[]),...(raw.ugbw_mhz<cfg.speed?['ugbw_mhz']:[])];cases.push(c)
  }
 }
 const passed=189-bad.length,valid=cases.filter(c=>!c.bad.length).length;
 return {...plan,cases,worst,bad,passed,valid,ok:passed===189&&cases.every(c=>!c.goals.length)}
}
async function review(x){
 need(x?.format==='chiprelay-vt/1'&&x.finished===true&&x.status==='完成'&&/^[a-zA-Z0-9_-]{1,40}$/.test(x.run)&&Array.isArray(x.plan)&&x.plan.length>=1&&x.plan.length<=30&&x.history?.length===x.plan.length,'只接受全部完成的多工况记录');
 const cfg=N.config(x.config);
 need(new Set(x.plan.map(p=>p.id)).size===x.plan.length&&new Set(x.plan.map(p=>N.signature(p.params))).size===x.plan.length,'候选重复');
 need(await digest({plan:x.plan,config:x.config})===x.planHash,'计划摘要不匹配');
 const rows=[];
 for(const [i,p]of x.plan.entries()){
  const h=x.history[i];
  need(await digest(h.result)===h.resultHash,'实测摘要不匹配');
  need(JSON.stringify(h.result.recipe)===JSON.stringify(x.history[0].result.recipe),'测量程序版本不一致');
  need(['ngspice-46','spectre'].includes(x.engine)&&(h.result.engine??'spectre')===x.engine,'仿真器身份不一致');
  if(x.control){
   const d=h.decision;
   need(d&&N.signature(N.params(d.params))===N.signature(p.params)&&x.control.count===x.history.length,'选点与执行参数不同');
   if(i===0)need(d.method==='baseline'&&N.signature(p.params)===N.signature(cfg.start),'基线发生变化');
   else{
    need(d.method===cfg.mode&&d.options?.some(o=>o.code===d.code&&N.signature(o)===N.signature(p.params))&&JSON.stringify(d.basis)===JSON.stringify(x.history.slice(0,i).map(t=>t.resultHash)),'选点缺少对应测量');
    if(d.method==='model')need(sig(d.promptHash)&&sig(d.replyHash)&&d.model,'缺少模型回执');
    for(const [n,row] of rows.entries())for(const key of keys)need(d.measured?.[n]?.worst?.[key]===row.worst[key].value&&d.measured[n].locations[key]===label(row.cases[row.worst[key].num]),'反馈与最差工况不符')
   }
  }
  rows.push(checkRound(h.result,p,cfg));
  if(x.engine==='ngspice-46')await (typeof module==='undefined'?RelayBench:require('./vt-browser.js')).verify(h.result)
 }
 const best=rows.filter(r=>r.ok).sort((a,b)=>b.worst.ugbw_mhz.value-a.worst.ugbw_mhz.value||a.worst.power_uw.value-b.worst.power_uw.value)[0];
 return {rows,best,cfg}
}
async function project(C,x,pid,user){
 const {rows,best,cfg}=await review(x),events=[];let state=C.blank();
 const add=a=>{const e={a,user,time:new Date().toISOString()};state=C.apply(state,a,e);events.push(e)};
 add({kind:'create',pid,name:'多工况验证 · '+x.run,goal:'MOS1 教学放大器，目标 ≤ '+cfg.power+' µW、交越 ≥ '+cfg.speed+' MHz。'+(best?'达标方案中最低交越频率最高的是 '+best.id+'。':'本组没有满足全部要求的候选。')+'矩阵按实验顺序保留各候选的硬门限判定，末项不代表采用。'});
 add({kind:'plan',plan:{name:'放大器 · 电压与温度',owner:user,basis:x.engine+' · 固定 3 档电压、3 个温度与 3 档负载，按导入读数重新判定 189 项硬指标。模型固定，未验证工艺角。计划摘要 '+x.planHash,deps:[],cases:rows[0].cases.map(label),metrics}});
 for(const r of rows){
  const m=state.mods[0],v=keys.flatMap(k=>r.cases.map(c=>c.values[k]));let i=0;
  const csv=C.template(state,m,v).replaceAll('"教学数据"',()=>{const c=r.cases[i++%27];return '"'+x.run+'/'+r.id+'/'+c.key+' · '+c.load+' pF · netlist '+r.netlist+' · metrics '+c.sha['metrics.json']+'"'});
  add({kind:'run',id:'M1',binding:C.sig(state,m),csv,file:x.run+'/'+r.id+'/summary.json',revision:r.id+' · W / Ib / Cc = '+N.signature(r.params)+' · '+r.valid+'/27 工况 · '+(r.ok?'满足目标':'未满足目标')});
 }
 return {id:pid,events}
}
return {checkRound,review,project,metrics,keys,volts,temperatures,loads,grid,digest,label}
})();
if(typeof module!=='undefined')module.exports=RelayVT;
