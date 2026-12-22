'use strict';
// All native-code simulation happens in isolated browser workers. No model or Skill is executed here.
const RelaySim=(()=>{
 const bytes=fflate.strToU8;
 function csv(experiments){
  const rows=[['轮次','工况','指标','条件','限值','实测','裕量','结论','日志','计划摘要']];
  for(const r of experiments)for(const t of r.tests)for(const c of t.checks)
   rows.push([r.name,t.label,c.name,c.op,c.bound,c.value,c.delta,c.delta>=0?'通过':'未过',t.sources.join(' / '),r.planHash]);
  return '\ufeff'+rows.map(row=>row.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n');
 }
 function encode(record){
  const files={'workflow.json':bytes(JSON.stringify(record.flow,null,2)),'record.json':bytes(JSON.stringify(record)),'checks.csv':bytes(csv(record.experiments))};
  record.raw.forEach((r,i)=>{files['raw/'+(i+1)+'.cir']=bytes(r.input);files['raw/'+(i+1)+'.log']=bytes(r.log)});
  if(Object.values(files).reduce((n,f)=>n+f.length,0)>16000000)throw Error('结果超出 16 MB，请缩小单次实验规模');
  const data=fflate.zipSync(files);if(data.length>3000000)throw Error('压缩结果超过 3 MB，请缩小单次实验规模');
  let s='';for(let i=0;i<data.length;i+=16384)s+=String.fromCharCode(...data.subarray(i,i+16384));
  return btoa(s)
 }
 function supported(j){return !j.flow.nodes.some(n=>n.type==='skill'||n.breakpoint)}
 async function run(j,signal,tick){
  if(!supported(j))throw Error('包含 Skill 或断点，请用完整 ChipSkills 执行');
  const {count}=RelayBridge.inspect(j.flow);
  const source=fflate.gunzipSync(Uint8Array.from(atob(RelayEngine.worker),x=>x.charCodeAt(0)));
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  let output=0;
  const simulate=deck=>new Promise((resolve,reject)=>{
   signal.throwIfAborted();
   const worker=new Worker(url),cancel=()=>end(Error('已停止，未写入结果')),timer=setTimeout(()=>end(Error('单次分析超过 45 秒')),45000);
   function end(e,value){
    clearTimeout(timer);signal.removeEventListener('abort',cancel);worker.terminate();
    if(e)reject(e);else resolve(value)
   }
   signal.addEventListener('abort',cancel,{once:true});
   worker.onerror=e=>end(Error(e.message||'无法启动本机仿真，请确认使用新版 Chrome 或 Edge'));
   worker.onmessage=({data})=>{
    if(data.error)return end(Error(data.error));
    output+=data.log.length+deck.length;
    if(output>6500000)return end(Error('原始记录过大，已停止'));
    end(null,data.log)
   };
   worker.postMessage(deck)
  });
  try{
   const flow=RelayBridge.outbound(j);
   const record=await RelayEngine.run(flow,{simulate,cancelled:()=>signal.aborted,tick:(i,_,label,name)=>tick(i,count,label,name)});
   signal.throwIfAborted();
   if(record.partial||record.raw.length!==count)throw Error('分析未完成，不写入结果');
   return encode({...record,flow,time:new Date().toISOString()})
  }finally{URL.revokeObjectURL(url)}
 }
 return {supported,run,encode};
})();
