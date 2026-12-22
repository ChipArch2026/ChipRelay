'use strict';
const https=require('node:https'),fs=require('node:fs');
const {simulate,expected,source}=require('./runtime-node.cjs');
function transport({url,cert,key,ca}){
 const address=new URL(url);
 if(address.protocol!=='https:'||address.username||address.password||address.search||address.hash||address.pathname!=='/')throw Error('请配置 HTTPS 调度服务根地址');
 const tls={cert:fs.readFileSync(cert),key:fs.readFileSync(key),ca:fs.readFileSync(ca),minVersion:'TLSv1.3',rejectUnauthorized:true};
 const send=async body=>new Promise((ok,no)=>{
  const r=https.request(new URL('/worker',address),{...tls,method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(30000)},res=>{
   let data='';res.setEncoding('utf8');res.on('error',no);
   res.on('data',x=>{data+=x;if(data.length>6000000)res.destroy(Error('调度响应过大'))});
   res.on('end',()=>{try{if(res.statusCode!==200)throw Error(body.op+' '+String(JSON.parse(data).error||'调度失败').slice(0,100)+' '+res.statusCode);ok(JSON.parse(data))}catch(e){no(e)}})
  });
  r.on('error',err=>no(Error(body.op+' '+err.message)));r.end(JSON.stringify({...body,engine:expected}))
 })
 return async body=>{
  for(let i=0;;i++)try{return await send(body)}catch(e){
   if(i>=2||!['result','next'].includes(body.op)||!/ECONNRESET|ETIMEDOUT|ECONNREFUSED|timeout|socket hang up/i.test(e.message))throw e;
   await new Promise(ok=>setTimeout(ok,600*(i+1)))
  }
 }
}
async function once(call,signal){
 let task=await call({op:'claim'});
 if(!task.id)return false;
 const {id,attempt}=task;
 while(task.id){
  const logs=[];
  try{
   for(const deck of task.decks)logs.push(await simulate(deck,signal))
  }catch(e){
   await call({op:'fail',id,attempt}).catch(()=>{});throw Error('仿真中止或超时')
  }
  let result;
  try{result=await call({op:'result',id,attempt,ticket:task.ticket,logs})}
  catch(e){if(/ 400$| 413$/.test(e.message))await call({op:'fail',id,attempt}).catch(()=>{});throw e}
  if(result.complete)return true;
  task=await call({op:'next',id,attempt})
 }
 throw Error('未收到完成回执')
}
async function main(){
 const cfg=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),call=transport(cfg);
 source();const controller=new AbortController();
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>controller.abort());
 while(!controller.signal.aborted){
  try{
   const ran=await once(call,controller.signal);
   if(process.argv.includes('--once')){console.log(ran?'completed':'empty');return}
   if(ran)continue
  }catch(e){if(process.argv.includes('--once'))throw e;console.error('Worker paused',e.message.slice(0,100))}
  await new Promise(done=>setTimeout(done,3000))
 }
}
module.exports={transport,once};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1})
