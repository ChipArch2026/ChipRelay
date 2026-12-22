'use strict';
const V=require('./vt-record'),N=require('./native-record'),S=require('./search.cjs');
function observations(report){
 return report.rows.map(r=>{
  const worst={},locations={},goals=[];
  for(const k of V.keys){worst[k]=r.worst[k].value;locations[k]=V.label(r.cases[r.worst[k].num])}
  if(worst.power_uw>report.cfg.power)goals.push('power_uw');
  if(worst.ugbw_mhz<report.cfg.speed)goals.push('ugbw_mhz');
  const loss=r.bad.reduce((total,b)=>total-b.margin/N.limits[b.k][1],0)+Math.max(0,worst.power_uw/report.cfg.power-1)+Math.max(0,1-worst.ugbw_mhz/report.cfg.speed);
  return {id:r.id,params:r.params,grade:{worst,locations,bad:r.bad.map(b=>({key:b.k})),passed:r.passed,total:189,loss,goals,ok:r.ok}}
 })
}
async function pick(record,mode,model){
 N.need(['model','rules'].includes(mode)&&record.engine==='ngspice-46'&&record.history?.length<=9,'请提供浏览器完整测量记录');
 const report=await V.review(record),history=observations(report),cfg={...report.cfg,mode};
 const result=await S.choose(history,cfg,model);
 return {...result,measured:history.map(h=>({id:h.id,passed:h.grade.passed,worst:h.grade.worst,locations:h.grade.locations})),basis:record.history.map(h=>h.resultHash)}
}
module.exports={pick,observations};
