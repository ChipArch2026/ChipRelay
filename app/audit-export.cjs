'use strict';
// Read-only adapter for existing measurements. No connection to a live database.
const fs=require('node:fs'),C=require('./core'),Q=require('./circuit.cjs');
function preflight(d,csv,round=''){
 const {plan,meta}=d;
 if(!plan||!meta?.binding||!Array.isArray(plan.metrics)||!Array.isArray(plan.cases)||!plan.metrics.length||!plan.cases.length||
    plan.metrics.length>40||plan.cases.length>4096||plan.cases.length*plan.metrics.length>50000||
    new Set(plan.cases).size!==plan.cases.length||new Set(plan.metrics.map(k=>k.key)).size!==plan.metrics.length||
    plan.metrics.some(k=>!['>=','<='].includes(k.op)||!Number.isFinite(k.limit)||!k.unit||!k.key))throw Error('请提供原始的电路验收明细 JSON');
 const rounds=C.rounds(csv);
 if(rounds.length>1&&!round)throw Error('文件中存在多个轮次，请指定要核对的轮次');
 if(round&&!rounds.includes(round))throw Error('找不到指定的轮次');
 const run=C.gradeBound(plan,meta.binding,csv,round||rounds[0]);
 const {meta:x,rows}=Q.summarize(plan,{...run,csv},meta.fingerprint,meta.binding);
 return {mode:'只读预检，不构成复核或签核',binding:meta.binding,round:run.round,hash:Q.digest(csv),total:x.total,valid:x.valid,pass:x.pass,failed:x.failed,issues:rows.filter(r=>r.error).map(({case:c,key,error,source})=>({case:c,key,error,source}))}
}
module.exports={preflight};
if(require.main===module){
 try{
  const [ref,file,round]=process.argv.slice(2);
  if(!ref||!file)throw Error('用法：node audit-export.cjs <验收明细.json 或 --example> <测量.csv> [轮次]');
  const input=ref==='--example'?Q.example():JSON.parse(fs.readFileSync(ref,'utf8'));
  const result=preflight(input,fs.readFileSync(file,'utf8'),round);
  console.log(JSON.stringify(result,null,2));if(result.issues.length)process.exitCode=2
 }catch(e){console.error(e.message);process.exitCode=1}
}
