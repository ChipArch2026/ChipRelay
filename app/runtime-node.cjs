'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const fs=require('node:fs'),z=require('node:zlib'),crypto=require('node:crypto'),path=require('node:path');
const expected='2d3e486006d0d1792d1ea63a4ef664452ad6a988846f4181f09f58046db7064b';
function source(){
 const input=fs.readFileSync(path.join(__dirname,'engine.js'),'utf8').match(/worker:'([A-Za-z0-9+/=]+)'/);
 const src=z.gunzipSync(Buffer.from(input[1],'base64')).toString();
 if(crypto.hash('sha256',src)!==expected)throw Error('仿真运行库与发布版本不匹配');
 return src
}
if(!isMainThread){
 globalThis.self=globalThis;
 globalThis.WorkerGlobalScope=class {};
 globalThis.location={href:'file:///relay/runtime.js'};
 globalThis.postMessage=message=>parentPort.postMessage(message);
 const vm=require('node:vm');
 vm.runInThisContext(source(),{filename:'relay-ngspice.js'});
 self.onmessage({data:workerData})
}else{
 function simulate(text,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
   const worker=new Worker(__filename,{workerData:text,resourceLimits:{maxOldGenerationSizeMb:160}});
   let stopped=false;
   const stop=()=>finish(Error('任务已中止'));
   const timer=setTimeout(()=>finish(Error('单次分析超时')),45000);
   function finish(err,value){
    if(stopped)return;stopped=true;signal.removeEventListener('abort',stop);clearTimeout(timer);
    worker.terminate();
    err?reject(err):resolve(value)
   }
   signal.addEventListener('abort',stop,{once:true});
   worker.once('message',v=>finish(v.error?Error(v.error.slice(0,170)):null,v.log));
   worker.once('error',err=>finish(err));worker.once('exit',()=>finish(Error('仿真线程提前结束')))
  })
 }
 module.exports={simulate,expected,source}
}
