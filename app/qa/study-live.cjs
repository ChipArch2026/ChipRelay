'use strict';
// Optional integration check against the locally prepared model. No network downloads.
const assert=require('node:assert/strict'),S=require('../study'),A=require('../study-api.cjs'),L=require('../local-model.cjs');
(async()=>{
 const runtime=await L.launch();
 try{
  const record=structuredClone(require('./study-rc-run.json'));record.rounds.length=1;
  const [pid,version]=record.binding.split('@');
  const r=await A.choose({record,pid,version,model:runtime.name,endpoint:runtime.endpoint,allowed:(ok,msg)=>assert(ok,msg),check:()=>{}});
  const {c,done}=await S.review(record,record.binding),allowed=S.shortlist(c,done);
  assert(allowed.includes(r.choice));assert.equal(await S.id(S.prompt(c,done,allowed)),r.basis);
  console.log('PASS local selection',r.model,JSON.stringify(c.options[r.choice]))
 }finally{runtime.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
