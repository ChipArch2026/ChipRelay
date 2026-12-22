'use strict';
const fs=require('fs'),path=require('path'),{execFileSync:run}=require('child_process'),M=require('./local-model.cjs');
(async()=>{
 if(process.platform!=='win32')throw Error('此安装器适用于 Windows x64，其他平台请设置本机兼容接口。');
 if(M.available()){if(await M.sha(M.weight)!==M.digest)throw Error('已有文件摘要不符，未覆盖');console.log('Qwen 模型已就绪',M.folder);return}
 fs.mkdirSync(M.folder,{recursive:true});
 async function get(url,dest,hash){
  if(!fs.existsSync(dest)){
   const part=dest+'.part';
   run('curl.exe',['--fail','--location','--proto','=https','--proto-redir','=https','--retry','2','--output',part,url],{stdio:'inherit',windowsHide:true});
   if(await M.sha(part)!==hash)throw Error('校验未通过');fs.renameSync(part,dest)
  }
  if(await M.sha(dest)!==hash)throw Error('本地已有文件不匹配，未覆盖');
 }
 const zip=path.join(M.folder,'llama.zip'),dst=path.join(M.folder,'llama');
 await get('https://github.com/ggml-org/llama.cpp/releases/download/b13335/llama-b13335-bin-win-vulkan-x64.zip',zip,'fa8d292503cb37e6962828649550eeef45418c5ebb31a8503a1fef11199174cf');
 await get('https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf',M.weight,M.digest);
 if(!fs.existsSync(dst)){fs.mkdirSync(dst);run('tar.exe',['-xf',zip,'-C',dst],{windowsHide:true})}
 if(!M.available())throw Error('请确认 llama-server.exe 的位置');
 console.log('本机推理准备完成',M.folder);
})().catch(e=>{console.error(e.message);process.exitCode=1});
