'use strict';
// A separate local process. No team database or account data is touched.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path'),crypto=require('node:crypto');
const VT=require('./vt-run.cjs');
const O=require('./optimizer.cjs'),S=require('./search.cjs'),M=require('./local-model.cjs');
function create({port=15736,onReady,runner=O.optimize,invoke=O.invoke}={}){
 let active=false,stop=false,state=null,choosing=false;
 const base=O.root(),session=crypto.randomBytes(24).toString('hex');
 fs.mkdirSync(base,{recursive:true});
 function list(){
  return fs.readdirSync(base).filter(n=>/^(opt|oa|vt)_[a-f0-9]{12}$/.test(n)&&fs.existsSync(path.join(base,n,'campaign.json'))).map(n=>({id:n,t:fs.statSync(path.join(base,n,'campaign.json')).mtimeMs})).sort((a,b)=>b.t-a.t).slice(0,80)
 }
 async function launch(a){
  active=true;stop=false;state={status:'准备本机资源',history:[]};let local;
  try{
   if(a.op==='vt'){
    state=await VT.run(await VT.select(a.source,a.ids),{stop:()=>stop,progress:q=>state=q})
   }else if(a.op==='run'){
    const cfg=S.config(a.config);let model=O.model();
    if(cfg.mode==='model'&&!model.endpoint){state.status='校验模型并加载权重';local=await M.launch();model=local}
    state=await runner({...cfg,source:a.source||null},{model,capture:true,stop:()=>stop,progress:q=>state=q})
   }else{
    const run='oa_'+O.key(),workspace=await O.workspaceFor(run),dir=path.join(base,run);
    fs.mkdirSync(dir);state={run,status:'正在读取原理图',workspace,history:[]};
    const result=await invoke(a.op,workspace,'view01',{source:a.source,edits:a.edits});
    const content=await O.command('cat',[workspace+'/view01/evidence.json'],60000);
    const evidence=JSON.parse(content);
    state={...state,status:a.op==='copy'?'副本已重开':'已读取原理图',result,evidence,finished:true};
    O.write(path.join(dir,'campaign.json'),state)
   }
  }catch(e){state={...state,status:'执行中断',error:e.message,finished:true}}
  finally{local?.close();active=false}
 }
 const server=http.createServer(async(req,res)=>{
  const end=(code,v,t='application/json')=>{res.writeHead(code,{'Content-Type':t+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self';script-src 'self' 'wasm-unsafe-eval';worker-src 'self' blob:;img-src 'self' data:;object-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'"});res.end(t==='application/json'?JSON.stringify(v):v)};
  try{
   const host='127.0.0.1:'+server.address().port;
   if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host)return end(403,{error:'仅限本机页面'});
   const files={'/':['console.html','text/html'],'/console.js':['console.js','text/javascript'],'/console.css':['console.css','text/css'],'/sample.js':['sample.js','text/javascript']};
   files['/feedback']=['vt.html','text/html'];files['/vt.css']=['vt.css','text/css'];
   for(const n of ['fflate.js','measure.js','engine.js','native-record.js','vt-record.js','vt-browser.js','vt-seed.js','vt.js'])files['/'+n]=[n,'text/javascript'];
   if(req.method==='GET'&&Object.hasOwn(files,req.url)){
    const [file,mime]=files[req.url],s=fs.readFileSync(path.join(__dirname,file),'utf8');
    return end(200,mime==='text/html'?s.replace('RELAY_SESSION',session):s,mime)
   }
   if(req.url!=='/api'||req.method!=='POST'||req.headers['x-relay']!==session||req.headers['content-type']!=='application/json')return end(403,{error:'请从本机服务重新打开页面'});
   let size=0,data=[];for await(const b of req){size+=b.length;S.need(size<=(req.url==='/api'?2000000:24000),'请求过大');data.push(b)}
   const a=JSON.parse(Buffer.concat(data).toString());
   if(a.op==='choose'){
    S.need(!active&&!choosing&&a.confirm===true&&['model','rules'].includes(a.mode),'需在空闲时确认本次选点');
    choosing=true;let local;
    try{
     let model=O.model();
     if(a.mode==='model'&&!model.endpoint){local=await M.launch();model=local}
     return end(200,await require('./feedback.cjs').pick(a.record,a.mode,model))
    }finally{local?.close();choosing=false}
   }
   if(a.op==='status')return end(200,{active,stop,state,history:list(),model:O.model().endpoint?O.model().name:M.available()?'Qwen2.5-1.5B-Instruct':'未配置'});
   if(a.op==='history'){S.need(list().some(x=>x.id===a.id),'找不到记录');return end(200,JSON.parse(fs.readFileSync(path.join(base,a.id,'campaign.json'),'utf8')))}
   if(a.op==='stop'){stop=true;return end(200,{ok:true})}
   S.need(!active&&!choosing&&['copy','run','snapshot','vt'].includes(a.op)&&a.confirm===true,'已有任务或未确认');
   if(a.op==='run'){const cfg=S.config(a.config);O.joinArgs('run','/tmp/preflight','r01',{source:a.source,params:cfg.start})}
   else if(a.op!=='vt')O.joinArgs(a.op,'/tmp/preflight','view01',a);
   void launch(a);end(202,{ok:true})
  }catch(e){end(400,{error:e.message})}
 });
 server.listen(port,'127.0.0.1',()=>onReady?.('http://127.0.0.1:'+server.address().port+'/'));
 return server
}
module.exports=create;
if(require.main===module)create({port:Number(process.env.RELAY_NATIVE_PORT||15736),onReady:u=>console.log('ChipRelay · 原生优化　'+u+'\n请保持本窗口打开。任务结束后按 Ctrl+C 退出。')});
