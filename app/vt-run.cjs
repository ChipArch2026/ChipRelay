'use strict';
const fs=require('node:fs'),path=require('node:path');
const N=require('./native-record'),O=require('./optimizer.cjs'),V=require('./vt-record');
const script=O.bridge.replace(/bridge\.py$/,'vt.py');
async function select(source,ids){
 const sample=source==='sample';
 N.need(sample||/^opt_[a-f0-9]{12}$/.test(source),'请从本机已完成的优化任务选择');
 const rec=sample?require('./examples/native-run.json'):JSON.parse(fs.readFileSync(path.join(O.root(),source,'campaign.json'),'utf8'));
 N.need(sample||rec.run===source&&typeof rec.workspace==='string'&&/^\/[A-Za-z0-9_./-]+$/.test(rec.workspace)&&!rec.workspace.includes('..')&&rec.workspace.endsWith('/'+source),'原生工作区标识不匹配');
 const {rounds,cfg}=await N.unpack(rec);
 N.need(Array.isArray(ids)&&ids.length>=1&&ids.length<=30&&new Set(ids).size===ids.length,'请选择不同候选');
 const plan=rounds.filter(x=>ids.includes(x.id)).map(r=>({id:r.id,params:r.params,netlist:r.result.sha256.netlist}));
 N.need(plan.length===ids.length,'候选与来源不符');
 return {source,src:sample?null:rec.workspace,plan,config:cfg}
}
async function dispatch(args,job,cmd=O.command){
 try{return await cmd('python3',args,2700000)}
 catch(err){
  if(!/Wsl\/Service\/0x8007274c/i.test(err.message))throw err;
  // A WSL transport timeout is ambiguous. Check before sending another request.
  // vt.py also acquires the round directory exclusively before starting Spectre.
  const probe=['-B','-c','import os,sys;print("EXISTS" if os.path.lexists(sys.argv[1]) else "ABSENT")',job];
  const state=(await cmd('python3',probe,90000)).split(/\r?\n/).at(-1);
  N.need(state==='ABSENT','工作目录可能已有任务，已保留现场并停止重试。');
  return cmd('python3',args,2700000)
 }
}
async function run(input,hooks={}){
 const {source,src,plan,config}=input,run='vt_'+O.key(),workspace=hooks.workspace||await O.workspaceFor(run);
 const dir=path.join(O.root(),run);fs.mkdirSync(dir,{recursive:true});
 const rec={format:'chiprelay-vt/1',engine:'spectre',source,run,workspace,plan,config,planHash:await V.digest({plan,config}),history:[],finished:false};
 const save=(status,extra={})=>{Object.assign(rec,{status,updated:new Date().toISOString()},extra);O.write(path.join(dir,'campaign.json'),rec);hooks.progress?.(structuredClone(rec))};
 try{
  for(const item of plan){
   if(hooks.stop?.())break;
   save('正在运行 '+item.id+' · 每个候选 9 组电压与温度');
   const args=['-B',script,'run','--workspace',workspace,'--id',item.id,'--sha',item.netlist,...(src?['--source',src]:[])];
   const result=hooks.measure?await hooks.measure(item):JSON.parse((await dispatch(args,workspace+'/'+item.id)).split(/\r?\n/).at(-1));
   const checked=V.checkRound(result,item,config);
   rec.history.push({result,resultHash:await V.digest(result),passed:checked.passed,valid:checked.valid,ok:checked.ok});
   save('完成 '+rec.history.length+' / '+plan.length+' 个候选')
  }
  if(rec.history.length!==plan.length)save('已停止',{finished:true});
  else{
   const {best}=await V.review({...rec,finished:true,status:'完成'});
   save('完成',{finished:true,best:best?.id||null})
  }
 }catch(e){save('执行中断',{finished:true,error:e.message})}
 return rec
}
module.exports={select,run,dispatch};
