'use strict';
const fs=require('fs'),assert=require('node:assert/strict'),path=require('path'),{chromium}=require('playwright-core');
(async()=>{
 if(!process.argv[2]||!process.env.RELAY_RUNS)throw Error('Give a fresh output filename and isolated RELAY_RUNS.');
 const server=require('../native-server.cjs');
 const br=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});let srv;
 try{
  const url=await new Promise(ok=>srv=server({port:0,onReady:ok})),p=await br.newPage({acceptDownloads:true});
  p.on('pageerror',e=>console.log(e.message));p.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  await p.goto(url+'feedback');await p.waitForSelector('#begin');await p.waitForSelector('.heat');await p.click('#begin');
  await p.waitForFunction(()=>document.querySelector('#halt').hidden&&document.querySelector('#autoState').innerText,null,{timeout:1500000});
  console.log(await p.innerText('#autoState'),await p.innerText('#error'));assert.equal(await p.innerText('#error'),'');
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('#json')]);
  const data=JSON.parse(fs.readFileSync(await d.path()));const rep=await require('../vt-record').review(data);
  assert.ok(data.history.length>=3);assert.ok(data.history.slice(1).every(h=>h.decision.method==='model'));
  fs.writeFileSync(path.resolve(process.argv[2]),JSON.stringify(data),{flag:'wx'});
  console.log(rep.rows.map(x=>[x.id,x.params,x.valid,x.passed,x.worst.ugbw_mhz.value,x.worst.power_uw.value]),rep.best?.id)
 }finally{await br.close();if(srv){srv.closeAllConnections();srv.close()}}
})().catch(e=>{console.error(e);process.exitCode=1})
