'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('path'),fs=require('fs');
const root=path.resolve(process.env.RELAY_NATIVE_BUILD||'.'),start=require(path.join(root,'native-server.cjs')),V=require(path.join(root,'vt-record.js'));
(async()=>{
 if(!process.argv.includes('--live')||!process.env.RELAY_RUNS)throw Error('Specify --live and an isolated RELAY_RUNS directory for Spectre.');
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 let server;const p=await b.newPage({acceptDownloads:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
  const url=await new Promise(ok=>server=start({port:0,onReady:ok}));
  await p.goto(url);await p.click('#vtLaunch summary');await p.check('#vtAgree');await p.click('#vtGo');
  await p.waitForFunction(()=>document.querySelector('#error').innerText||document.querySelector('#results').innerText.includes('导出 JSON 后'),null,{timeout:2750000});
  assert.equal(await p.innerText('#error'),'');const [d]=await Promise.all([p.waitForEvent('download'),p.click('#save')]);
  const x=JSON.parse(fs.readFileSync(await d.path(),'utf8')),review=await V.review(x);
  assert.equal(review.best?.id,'r03');assert.equal(review.rows.length,1);assert.equal(review.best.valid,27);assert.deepEqual(errors,[]);
  console.log('PASS local Spectre page',x.run,x.workspace,review.best.passed,review.best.worst)
 }catch(e){console.error(e,await p.innerText('#error').catch(()=>''),errors);process.exitCode=1}
 finally{await b.close();if(server){server.closeAllConnections();server.close()}}
})();
