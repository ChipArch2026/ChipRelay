'use strict';
const SkyReport=(()=>{
 const limits={gain_db:['>=',50],ugbw_mhz:['>=',5],pm_deg:['>=',60],overshoot_pct:['<=',6],error_pct:['<=',.1],power_uw:['<=',400],offset_mv:['<=',5]};
 const metrics=Object.keys(limits), corners=['tt','ff','ss','fs','sf'];
 const units=['dB','MHz','°','%','%','µW','mV'], titles=['低频增益','交越频率','相位裕度','过冲','窗口误差','静态功耗','初始偏差'];
 const need=(x,s)=>{if(!x)throw Error(s)},same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
 function normalize(x){
  if(typeof x==='number'){const a=new DataView(new ArrayBuffer(8));a.setFloat64(0,x);return '#'+hex(a.buffer)}
  if(Array.isArray(x))return x.map(normalize);
  if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,normalize(x[k])]));
  return x
 }
 async function checksum(x){
  const {checksum,...rest}=x;
  return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(normalize(rest)))))
 }
 function fail(r){return metrics.filter(k=>limits[k][0]==='>='?r[k]<limits[k][1]:r[k]>limits[k][1])}
 function scheduled(mode,n){
  if(mode==='ss')return [['ss',1800,27,0]];
  if(mode==='smoke')return [['tt',1800,27,0]];
  if(mode==='corners')return corners.map(k=>[k,1800,27,0]);
  if(mode==='mm'&&n>=2&&n<=1000)return Array.from({length:n},(_,i)=>['tt_mm',1800,27,i+41001]);
  if(mode==='full')return corners.flatMap(k=>[1620,1800,1950].flatMap(v=>[-40,27,85].map(t=>[k,v,t,0])));
  throw Error('未知模式或失配样本数越界')
 }
 async function review(x,ref){
  const hash=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h);
  need(x?.format==='chiprelay-sky/1'&&hash(x.model)&&hash(x.recipe)&&typeof x.simulator==='string'&&/^ngspice-\d+/.test(x.simulator),'请导入 sky.py 的 result.json 或 evidence.py 的 summary.json');
  const stage=['pre','post'].find(k=>x.core===ref[k]);
  need(stage&&(!('stage' in x)||x.stage===stage),'网表与所示版图不匹配');
  need([8,10,12,14,16,20,24].includes(x.ib)&&[1,1.5,2,2.5,3,3.5,4,5,6,8].includes(x.cc)&&(!('rz' in x)||(Number.isInteger(x.rz)&&x.rz>=0&&x.rz<=20000)),'参数不在支持范围');
  const loads=x.mode==='mm'?[16]:[5,8,16],cases=scheduled(x.mode,x.jobs?.length);
  need(same(cases,x.jobs)&&same(loads,x.loads)&&x.results?.length===cases.length,'工况不全、重复或次序异常');
  need(Object.keys(x.limits).length===7&&metrics.every(k=>same(limits[k],x.limits[k])),'判据与原计划不同');
  const rows=[];
  for(const [n,c] of cases.entries()){
   const g=x.results[n];
   need(same(c,g.case)&&g.rows.length===loads.length&&['.spiceinit','bench.cir',...loads.flatMap(l=>['a'+l+'.txt','t'+l+'.txt'])].every(f=>hash(g.files[f])),'缺少原始记录摘要或工况不符');
   for(const [i,load] of loads.entries()){
    const r=g.rows[i];
    need(r.load===load&&[...metrics,'signed_mv'].every(k=>Number.isFinite(r[k]))&&r.ugbw_mhz>0&&r.power_uw>0&&r.error_pct>=0&&r.overshoot_pct>=0&&Math.abs(r.signed_mv)===r.offset_mv,'无效读数或负载不符');
    rows.push({...r,case:c,failed:fail(r),wave:g.files['t'+load+'.txt']})
   }
  }
  need(x.mode!=='mm'||new Set(rows.map(r=>r.signed_mv.toFixed(7))).size>1,'未观察到失配离散');
  need(await checksum(x)===x.checksum,'文件摘要不符，请从原始记录重新导出');
  return {x,stage,rows,passed:rows.filter(r=>!r.failed.length).length}
 }
 function pair(list){
  need(list.length===1||list.length===2,'请选择一份记录，或同一实验的一对前后仿');
  if(list.length===2){
   const [a,b]=list.map(r=>r.x);
   need(list[0].stage!==list[1].stage&&['model','simulator','mode','ib','cc','jobs','loads'].every(k=>same(a[k],b[k]))&&(a.rz||0)===(b.rz||0),'前后仿的模型、条件或补偿方案不同，无法并排对照')
  }
  return Object.fromEntries(list.map(r=>[r.stage,r]))
 }
 return {review,pair,checksum,fail,limits,titles,metrics,units,scheduled}
})();
if(typeof module!=='undefined')module.exports=SkyReport;
