'use strict';
const RelayBench=(()=>{
 const node=typeof module!=='undefined',M=node?require('./measure.js'):RelayMeasure;
 const N=node?require('./native-record.js'):RelayNative,V=node?require('./vt-record.js'):RelayVT;
 const fixed=node?JSON.parse(require('./examples/workflow.json').nodes.find(n=>n.type==='bench').config.plan).analyses:VT_ANALYSES;
 function decks(params,g,load){
  const p=N.params(params);
  return fixed.map(a=>M.deck({...a,net:a.net.replace('.temp 27','.temp '+g.temp).replace('VDD rail 0 1.8','VDD rail 0 '+g.mv/1000).replace('.options reltol=','.options tnom=27 reltol=')},
   {cl_pf:load,w_um:p.w,ib_ua:p.ib,cc_pf:p.cc}))
 }
 function compute(p,g,load,logs){
  const d=decks(p,g,load);
  N.need(Array.isArray(logs)&&logs.length===2&&logs.every(l=>typeof l==='string'&&l.length<100000),'缺失交流或瞬态日志');
  const [a,t]=d.map((b,i)=>M.extract(logs[i],b.names));
  N.need(a.vlow>0&&a.cross_hz>=1&&a.cross_hz<=1e9&&a.phase_rad<0&&a.phase_rad>-Math.PI&&t.idle_a<0&&t.idle_v>0&&t.idle_v<g.mv/1000&&t.late_hi_v>=t.late_lo_v,'工作点或交越无效');
  return {load_pf:load,gain_db:a.gain_db,ugbw_mhz:a.cross_hz/1e6,pm_deg:180+a.phase_rad*180/Math.PI,overshoot_pct:Math.max(0,(t.peak_v-1)*1000),error_pct:1000*Math.max(Math.abs(t.late_hi_v-1),Math.abs(t.late_lo_v-1)),power_uw:Math.abs(t.idle_a)*g.mv*1000,offset_mv:Math.abs(t.idle_v-.9)*1000}
 }
 const allDecks=params=>V.grid.flatMap(g=>V.loads.flatMap(load=>decks(params,g,load).map(x=>x.text)));
 async function verify(x){
  N.need(x.engine==='ngspice-46'&&x.netlist===await V.digest(allDecks(x.params)),'浏览器测试台或参数不一致');
  for(const [i,g] of x.groups.entries()){
   N.need(g.logs?.length===3&&await V.digest(g.logs)===g.sha256.logs,'原始日志摘要不一致');
   const rows=V.loads.map((load,j)=>compute(x.params,V.grid[i],load,g.logs[j]));
   N.need(JSON.stringify(rows)===JSON.stringify(g.cases)&&await V.digest(rows)===g.sha256['metrics.json'],'日志与读数不符')
  }
 }
 async function run(proposals,{power=250,speed=5,tick=()=>{},signal}={}){
  const config=N.config({power,speed,mode:'rules'}),plan=[];
  N.need(proposals.length&&proposals.length<=3&&new Set(proposals.map(q=>N.signature(q.params))).size===proposals.length,'请选择一至三组不同参数');
  for(const {id,params} of proposals)plan.push({id,params:N.params(params),netlist:await V.digest(allDecks(params))});
  const bundle={format:'chiprelay-vt/1',engine:'ngspice-46',run:'ng_'+crypto.randomUUID().slice(0,8),plan,config,planHash:await V.digest({plan,config}),history:[]};
  const workerCode=fflate.gunzipSync(Uint8Array.from(atob(RelayEngine.worker),x=>x.charCodeAt(0)));
  const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}));
  let count=0;
  async function simulate(deck){
   signal?.throwIfAborted();
   return new Promise((ok,no)=>{
    const w=new Worker(url),timer=setTimeout(()=>end(Error('单次仿真超时')),45000),abort=()=>end(Error('已停止，当前结果未覆盖原有记录'));
    function end(e,value){clearTimeout(timer);signal?.removeEventListener('abort',abort);w.terminate();if(e)no(e);else ok(value)}
    signal?.addEventListener('abort',abort,{once:true});w.onerror=e=>end(Error(e.message||'无法运行浏览器仿真器'));
    w.onmessage=e=>e.data.error?end(Error(e.data.error)):end(null,e.data.log);w.postMessage(deck)
   })
  }
  try{
   for(const item of plan){
    const result={...item,format:'chiprelay-vt-round/1',engine:bundle.engine,model:'MOS1',grid:V.grid,limits:N.limits,loads:V.loads,recipe:'browser-v1',groups:[]};
    for(const g of V.grid){
     const logs=[],cases=[];
     for(const load of V.loads){
      const pair=[];
      for(const d of decks(item.params,g,load)){
       tick(++count,plan.length*54,item.id+' · '+V.label({...g,load}));
       pair.push(await simulate(d.text))
      }
      logs.push(pair);cases.push(compute(item.params,g,load,pair))
     }
     result.groups.push({...g,logs,cases,sha256:{logs:await V.digest(logs),'metrics.json':await V.digest(cases)}})
    }
    result.finished=new Date().toISOString();bundle.history.push({result,resultHash:await V.digest(result)})
   }
   signal?.throwIfAborted();return {...bundle,finished:true,status:'完成'}
  }finally{URL.revokeObjectURL(url)}
 }
 return {run,decks,compute,verify}
})();
if(typeof module!=='undefined')module.exports=RelayBench;
