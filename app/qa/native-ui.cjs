'use strict';
const {chromium}=require('playwright-core'),path=require('path'),fs=require('fs'),assert=require('node:assert/strict');
const root=path.resolve(process.env.RELAY_NATIVE_BUILD||'.'),start=require(path.join(root,'native-server.cjs')),sample=require(path.join(root,'examples/native-run.json'));
const live=process.argv.includes('--live'),out=process.env.RELAY_QA||'qa';
(async()=>{
 const br=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});let server,p;
 const errors=[];
 try{
  const url=await new Promise(ok=>{server=start({port:0,onReady:ok,...(live?{}:{runner:async()=>sample})})});
  p=await br.newPage({viewport:{width:1440,height:1050}});p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(30000);
  await p.goto(require('url').pathToFileURL(path.join(root,'console.html')).href);await p.waitForSelector('.stats');
  for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:1000});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
  }
  await p.screenshot({path:path.join(out,'native.png'),fullPage:true});
  assert.equal(await p.locator('.trace path[fill="none"]').count(),3);await p.click('[data-round="0"]');assert.match(await p.innerText('#results'),/16 pF/);
  if(!live){await p.goto(require('url').pathToFileURL(path.join(root,'原生优化实测.html')).href);await p.waitForSelector('.stats');assert.equal(await p.locator('[data-round]').count(),3)}
  await p.goto(url);await p.waitForSelector('#panel[open]');await p.selectOption('[name=op]','copy');
  assert.ok(await p.isVisible('[name=edits]'));await p.selectOption('[name=op]','run');
  await p.waitForFunction(()=>document.querySelector('#mode').textContent.includes('本机服务'));
  if(!live)await p.selectOption('[name=mode]','rules');
  await p.check('[name=confirm]');await p.click('#start');
  if(live){
   await p.waitForFunction(()=>!document.querySelector('#stop').hidden||document.querySelector('#error').textContent);
   await p.waitForFunction(()=>document.querySelector('#stop').hidden&&(!document.querySelector('#status').innerText.includes('随包实测')),null,{timeout:2400000});
   console.log('Live:',await p.innerText('#status'),await p.innerText('#error'));
   assert.match(await p.innerText('#status'),/目标已满足/);assert.equal(await p.locator('[data-round]').count(),3);
   await p.screenshot({path:path.join(out,'native-live.png'),fullPage:true})
  }else await p.waitForSelector('#panel:not([open])');
  assert.deepEqual(errors,[]);console.log('PASS local console, offline results, mobile, authorized browser run',live?'live':'UI fixture')
 }catch(e){console.error(e,errors,p?await p.innerText('#error').catch(()=>''):'');process.exitCode=1}
 finally{await br.close();if(server)await new Promise(ok=>{server.close(ok);server.closeAllConnections()})}
})();
