'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process'),crypto=require('node:crypto');
const folder=process.env.RELAY_MODEL_DIR||'D:/ChipRelayRuntime/Qwen25-1.5B-b13335';
const exe=path.join(folder,'llama','llama-server.exe'),weight=path.join(folder,'qwen15.gguf');
const available=()=>fs.existsSync(exe)&&fs.existsSync(weight);
const digest='6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e';
async function sha(file){const h=crypto.createHash('sha256');for await(const a of fs.createReadStream(file))h.update(a);return h.digest('hex')}
async function launch(){
 if(!available())throw Error('本机模型未准备好。请先运行 node prepare-model.cjs 或使用已配置的本机接口。');
 if(await sha(weight)!==digest)throw Error('模型摘要不符，已停止');
 const port=await new Promise((ok,no)=>{const s=net.createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p))})});
 const url='http://127.0.0.1:'+port,name='Qwen2.5-1.5B-Instruct';
 const gpu=process.env.RELAY_CPU==='1'?['-ngl','0']:['-ngl','99','--device',process.env.RELAY_DEVICE||'Vulkan0'];
 const child=spawn(exe,['-m',weight,'-c','4096','-np','1',...gpu,'-t','3','--host','127.0.0.1','--port',String(port),'--alias',name,'--no-webui'],{windowsHide:true,stdio:'ignore'});
 let broken=false;child.once('error',()=>{broken=true});
 const close=()=>{if(child.exitCode===null&&!child.killed)child.kill()};
 process.once('exit',close);child.once('exit',()=>process.off('exit',close));
 try{
  for(let i=0;i<180;i++){
   if(broken||child.exitCode!==null)throw Error('模型启动失败。检查显存或设置 RELAY_CPU=1。');
   await new Promise(r=>setTimeout(r,1000));
   try{const r=await fetch(url+'/health',{redirect:'error',signal:AbortSignal.timeout(2000)});if(r.ok)return {name,endpoint:url+'/v1/chat/completions',close}}catch{}
  }
  throw Error('本机模型未在时限内就绪')
 }catch(e){close();throw e}
}
module.exports={launch,folder,weight,digest,available,sha};
