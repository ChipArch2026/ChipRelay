'use strict';
// Process redundancy on a single host. No network filesystem for SQLite WAL.
const cluster=require('node:cluster'),os=require('node:os'),fs=require('node:fs');
if(!process.env.RELAY_ENTERPRISE||!process.env.RELAY_DATA)throw Error('Set RELAY_ENTERPRISE and RELAY_DATA before cluster startup');
const count=Number(process.env.RELAY_REPLICAS||2);
if(!Number.isInteger(count)||count<2||count>Math.min(os.availableParallelism(),8))throw Error('Unsupported replica count');
if(cluster.isPrimary){
 let draining=false,started=0,crashes=[];
 function launch(){
  const w=cluster.fork();
  w.once('listening',()=>{
   started++;console.log('replica-ready',w.process.pid);
   if(started===1)for(let i=1;i<count;i++)launch()
  })
 }
 function close(){
  if(draining)return;draining=true;
  cluster.disconnect(()=>process.exit(process.exitCode||0))
 }
 process.on('message',msg=>{if(msg==='shutdown')close()});
 for(const sig of ['SIGTERM','SIGINT'])process.on(sig,close);
 cluster.on('exit',(w,code)=>{
  if(draining)return;
  crashes=crashes.filter(n=>Date.now()-n<60000);crashes.push(Date.now());
  if(crashes.length>5){console.error('Service stopped after repeated startup failures');process.exitCode=1;close();return}
  console.error('replica-replacing',w.process.pid,code);
  setTimeout(()=>{if(!draining)launch()},500)
 });
 launch()
}else{
 const config=JSON.parse(fs.readFileSync(process.env.RELAY_ENTERPRISE,'utf8'));
 const app=require('./server.cjs')({port:Number(process.env.RELAY_PORT||15735),dir:process.env.RELAY_DATA,enterprise:config,model:process.env.RELAY_MODEL,endpoint:process.env.RELAY_ENDPOINT});
 process.on('disconnect',()=>{if(app.listening)app.close()})
}
