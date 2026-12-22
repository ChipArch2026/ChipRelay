'use strict';
// Explicit engineering test of the sandboxed, fixed MOS1 browser runner.
const {chromium}=require('playwright-core'),path=require('path'),fs=require('fs');
const V=require('../vt-record.js'),sample=require('../examples/native-run.json');
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const p=await b.newPage();p.on('console',m=>console.log(m.text()));p.on('pageerror',e=>console.error(e));
  await p.goto(require('url').pathToFileURL(path.resolve('ChipRelay.html')).href+'#hub');
  const has=await p.evaluate(()=>typeof RelayBench!=='undefined');
  if(!has){
   const plan=JSON.parse(require('../examples/workflow.json').nodes.find(n=>n.type==='bench').config.plan);
   await p.addScriptTag({content:'const VT_ANALYSES='+JSON.stringify(plan.analyses)});
   for(const f of ['vt-record.js','vt-browser.js'])await p.addScriptTag({path:path.resolve(f)})
  }
  const rows=sample.history.map(({id,params})=>({id,params}));
  const record=await p.evaluate(async rows=>RelayBench.run(rows,{tick:(i,n,s)=>{if(i%18===0)console.log(i,n,s)}}),rows);
  const res=await V.review(record);
  console.log('VERIFIED',res.rows.map(r=>[r.id,r.passed,r.valid,r.worst.power_uw,r.worst.pm_deg,r.worst.ugbw_mhz]),res.best?.id);
  const dest=process.argv[2];if(dest)fs.writeFileSync(dest,JSON.stringify(record),{flag:'wx'})
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
