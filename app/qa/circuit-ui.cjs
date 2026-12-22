'use strict';
const {chromium}=require('playwright-core'),path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const p=await b.newPage({viewport:{width:1440,height:960}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5000);
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href);
  await require('./navigate.cjs')(p,'历史仿真');await p.locator('.electric').waitFor();assert.match(await p.locator('.numbers').innerText(),/87 \/ 135/);
  assert.equal(await p.locator('.cell.bad').count(),48);
  await p.screenshot({path:path.join(__dirname,'circuit.png')});
  await p.locator('[data-v=pre]').click();assert.equal(await p.locator('.cell.bad').count(),53);
  await p.locator('.cell').first().click();assert.match(await p.locator('.readout').innerText(),/0.798/);
  await p.locator('[data-v=pm_deg]').click();assert.equal(await p.locator('.cell.bad').count(),0);
  await p.locator('#c-mode').selectOption('bad');await p.locator('.blank').waitFor();
  await p.setViewportSize({width:390,height:844});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=390));assert.deepEqual(errors,[]);
  console.log('PASS: desktop and mobile, pre/post matrix, worst reading and filtered detail')
 }finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
