'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const S=require('./search.cjs'),{need}=S;
const windows=process.platform==='win32';
const script=path.join(__dirname,'native','bridge.py');
const bridge=windows?script.replaceAll('\\','/').replace(/^([a-z]):/i,(_,d)=>'/mnt/'+d.toLowerCase()):script;
const key=()=>crypto.randomUUID().replaceAll('-','').slice(0,12);
const write=(file,data)=>{const t=file+'.'+key()+'.tmp';fs.writeFileSync(t,JSON.stringify(data,null,2),{flag:'wx'});fs.renameSync(t,file)};
const root=()=>process.env.RELAY_RUNS||path.join(os.homedir(),'.chiprelay','optimization');
const model=()=>({name:process.env.RELAY_MODEL||'',endpoint:process.env.RELAY_ENDPOINT||''});
const command=require('./linux-bridge.cjs').execute;
async function workspaceFor(run){
 let root=process.env.RELAY_NATIVE_ROOT;
 if(!root){
  // Query only the login user's home. A cold WSL start may exceed 30 seconds.
  for(let attempt=0;attempt<2;attempt++){
   try{
    const home=(await command('printenv',['HOME'],90000)).split(/\r?\n/).at(-1);
    need(home&&home.startsWith('/'),'未取得 Linux 用户目录');root=home+'/.chiprelay/native';break
   }catch(e){if(attempt)throw Error('读取 Linux 工作目录失败，请检查 RELAY_WSL 或设置 RELAY_NATIVE_ROOT。'+e.message)}
  }
 }
 need(/^\/[a-zA-Z0-9_./-]+$/.test(root)&&!root.includes('..')&&!/^\/mnt(?:\/|$)/.test(root),'请设置 Linux 原生磁盘的英文绝对路径 RELAY_NATIVE_ROOT');
 return root.replace(/\/+$/,'')+'/'+run
}
function sourceArgs(src){
 if(!src)return [];
 need(/^\/[a-zA-Z0-9_./-]+$/.test(src.cds)&&/\/cds\.lib$/.test(src.cds)&&!src.cds.includes('..')&&[src.lib,src.cell].every(x=>/^[A-Za-z_][A-Za-z0-9_]{0,60}$/.test(x)),'请核对 Linux cds.lib 路径、库名与 cell 名');
 return ['--cds-lib',src.cds,'--lib',src.lib,'--cell',src.cell]
}
function joinArgs(op,workspace,id,opts){
 need(['run','snapshot','copy'].includes(op)&&/^\/[a-zA-Z0-9_./-]+$/.test(workspace)&&!workspace.includes('..')&&/^[a-zA-Z]\w{0,23}$/.test(id),'原生任务标识无效');
 const a=[bridge,op,'--workspace',workspace,'--id',id,...sourceArgs(opts.source)];
 if(op==='run'){const q=S.params(opts.params);a.push('--w',String(q.w),'--ib',String(q.ib),'--cc',String(q.cc))}
 if(op==='copy'){
  need(Array.isArray(opts.edits)&&opts.edits.length>0&&opts.edits.length<=32,'请指定要修改的参数');
  const seen=new Set();
  for(const v of opts.edits){
   need(typeof v==='string'&&/^[a-zA-Z_]\w*\.[a-zA-Z_]\w*=\d{1,12}(?:\.\d{1,12})?[fpnumkMGT]?$/.test(v)&&!seen.has(v.split('=')[0]),'参数应为独立数值，如 M1.w=10u');
   seen.add(v.split('=')[0]);a.push('--set',v)
  }
 }
 return a
}
async function invoke(op,workspace,id,opts){
 // Allow the bridge to isolate one failed Virtuoso teardown and repeat the full operation.
 const out=await command('python3',joinArgs(op,workspace,id,opts),1500000);
 const obj=JSON.parse(out.split(/\r?\n/).at(-1));need(obj.ok===true,obj.error||'原生工具未返回有效结果');return obj
}
function runId(i){return 'r'+String(i).padStart(2,'0')}
async function optimize(input={},hooks={}){
 const config=S.config(input),run='opt_'+key(),dir=path.join(root(),run);
 const workspace=hooks.workspace||await workspaceFor(run);
 const meta={format:'chiprelay-native/1',run,workspace,source:input.source||null,created:new Date().toISOString(),config,domain:S.domain,limits:S.limits,history:[],status:'准备',best:null};
 const file=path.join(dir,'campaign.json'),modelCfg=hooks.model||model();
 fs.mkdirSync(dir,{recursive:true});
 const progress=(status,extra={})=>{Object.assign(meta,extra,{status,updated:new Date().toISOString()});write(file,meta);hooks.progress?.(structuredClone(meta))};
 try{
  if(config.mode==='model')need(modelCfg.endpoint&&modelCfg.name,'未配置模型，设置 RELAY_ENDPOINT 与 RELAY_MODEL 或明确选择规则模式。');
  sourceArgs(input.source);
  for(let i=1;i<=config.rounds;i++){
   if(hooks.stop?.())break;
   const id=runId(i);
   progress(i===1?'建立基线':config.mode==='model'?'本机模型选点':'根据实测选点',{pending:id});
   const decision=await S.choose(meta.history,config,modelCfg);
   if(hooks.stop?.())break;
   const asked={id,params:decision.params},request={...asked,decision,workspace,source:meta.source,config};
   write(path.join(dir,id+'-proposal.json'),request);
   progress('原理图与 Spectre 验证',{next:decision});
   const raw=await (hooks.measure?hooks.measure(request):invoke('run',workspace,id,request));
   write(path.join(dir,id+'-result.json'),raw);
   const grade=S.grade(raw,asked,config);
   const round={...asked,decision,grade,result:raw,resultHash:S.hash(raw),time:new Date().toISOString()};
   meta.history.push(round);const best=meta.history.slice().sort(S.compare)[0];
   progress('本轮已核验',{next:null,pending:null,best:best.id});
   if(best.grade.ok&&i>=config.minimum)break;
  }
  const hit=meta.history.find(x=>x.id===meta.best)?.grade.ok;
  progress(hooks.stop?.()?'已停止':hit?'目标已满足':'已达轮数上限，目标未满足',{finished:true,pending:null,next:null});
 }catch(e){progress('执行中断',{error:e.message,finished:true});if(!hooks.capture)throw e}
 return meta
}
module.exports={optimize,workspaceFor,model,root,key,runId,invoke,joinArgs,command,write,bridge};
if(require.main===module){
 const cfg=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2],'utf8')):{};
 const hooks={progress:x=>console.log(x.status,x.pending||x.history.length,x.best||'',x.next?.params||'',x.workspace)};
 if(process.argv[3]==='--baseline-workspace'){
  const w=process.argv[4];need(/^\/[A-Za-z0-9_./-]+$/.test(w)&&!w.includes('..'),'路径不正确');hooks.workspace=w;
  hooks.measure=async q=>q.id==='r01'?JSON.parse(await command('cat',[w+'/r01/result.json'],60000)):invoke('run',w,q.id,q);
 }
 optimize(cfg,hooks).then(x=>{console.log(path.join(root(),x.run,'campaign.json'));if(!x.history.some(h=>h.grade.ok))process.exitCode=2}).catch(e=>{console.error(e);process.exitCode=1})
}
