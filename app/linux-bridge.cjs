'use strict';
// The subprocess cannot start the application until the host acknowledges its handshake.
// A disconnect after that point is never automatically resubmitted.
const {spawn}=require('node:child_process'),{randomUUID}=require('node:crypto');
const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
const handshake='printf "%s\\n" "$1"; IFS= read -r reply || exit 110; [ "$reply" = "$1" ] || exit 111; shift; exec "$@" </dev/null';
async function execute(tool,args,timeout=600000,opt={}){
 const windows=opt.windows??process.platform==='win32',start=opt.spawn||spawn;
 // Wake the selected distribution without a login shell. Read no user configuration.
 if(windows&&!opt.spawn){
  const name=process.env.RELAY_WSL||'ROCKY9_WSL2';
  if(/^[\w.-]+$/.test(name))await require('node:fs/promises').stat('//wsl.localhost/'+name+'/etc/os-release').catch(()=>{});
 }
 for(let trial=0;trial<3;trial++){
  try{
   return await new Promise((yes,no)=>{
    const nonce='relay_'+randomUUID().replaceAll('-',''),argv=windows?['-d',process.env.RELAY_WSL||'ROCKY9_WSL2','--cd','/tmp','--exec','/bin/bash','-lc',handshake,'relay',nonce,tool,...args]:args;
    const p=start(windows?'wsl.exe':tool,argv,{stdio:[windows?'pipe':'ignore','pipe','pipe'],windowsHide:true});
    let ready=!windows,out='',err='',timer,done=false,large=false;
    function finish(error,value){
     if(done)return;done=true;clearTimeout(timer);
     if(error){error.beforeLaunch=windows&&!ready;no(error)}else yes(value)
    }
    function expired(){
     finish(Error(ready?'原生执行超过时限，状态待核对。请检查任务目录。':'WSL 握手超时，尚未提交任务。'));
     p.kill()
    }
    timer=setTimeout(expired,windows?(opt.handshakeTimeout??60000):timeout);
    p.once('error',e=>finish(e));p.stdin?.on('error',e=>finish(e));
    p.stderr.setEncoding('utf8');p.stdout.setEncoding('utf8');
    p.stderr.on('data',s=>err=(err+s).slice(-4000));
    p.stdout.on('data',s=>{
     if(done)return;
     if(out.length+s.length>4000000){large=true;return}
     out+=s;
     if(!ready&&out.split(/\r?\n/).slice(0,-1).includes(nonce)){
      ready=true;out=out.slice(out.indexOf(nonce)+nonce.length).trimStart();
      clearTimeout(timer);timer=setTimeout(expired,timeout);p.stdin.end(nonce+'\n')
     }
    });
    p.once('close',(code,signal)=>{
     if(ready&&code===0&&!signal&&!large)return finish(null,out.trim());
     const reason=(out||err||String(signal||code)).replaceAll('\0','').trim();
     finish(Error(!ready&&/0x8007274c/i.test(reason)?'WSL 服务连接超时，尚未提交作业。':'原生执行未完成。'+reason.slice(-520)))
    })
   })
  }catch(e){
   if(!e.beforeLaunch||trial===2||e.code==='ENOENT')throw e;
   await (opt.delay||delay)(1500*(trial+1))
  }
 }
}
module.exports={execute,handshake};
