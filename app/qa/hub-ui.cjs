'use strict';
const {chromium}=require('playwright-core'),p=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const dir=p.resolve(process.env.CR_QA||require('node:os').tmpdir(),'hub-ui'),file=pathToFileURL(p.resolve(process.env.RELAY_FILE||'ChipRelay.html')).href+'#hub';
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'}),err=[];
 const t=await b.newPage({viewport:{width:1440,height:960},deviceScaleFactor:1.55});
 const visit=async t=>{
 t.setDefaultTimeout(4500);t.on('pageerror',e=>err.push(e.message));t.on('request',r=>{if(/^http/.test(r.url()))err.push(r.url())});await t.goto(file);
 await t.waitForSelector('.hstats');
 };
 const hub=v=>t.locator('[data-hub="'+v+'"]').first().click();
 const act=(k,v)=>t.locator('[data-act="'+k+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
 const fill=(k,s)=>t.fill('dialog [name='+k+']',s);
 const ok=async()=>{await act('ok');await t.waitForSelector('dialog',{state:'hidden'})};
 const shot=async (n,full=false)=>{await t.waitForSelector('#toast.on',{state:'hidden'});await t.screenshot({path:p.join(dir,n+'.png'),fullPage:full})};
 const stats=async n=>assert.deepEqual((await t.locator('.hstats b').allTextContents()).map(Number),n);
 try{
 await visit(t);await stats([1,4,3,1,0,0]);await shot('hub',true);
 for(let i=0;i<4;i++){await hub('role:'+i);assert.equal(await t.locator('.hroles .on').count(),1);await stats([1,4,3,1,0,0])}
 await hub('role:0');
 for(let i=0;i<6;i++)await hub('metric:'+i);
 await hub('metric:1');assert.match(await t.innerText('.rhub'),/4.5454/);
 for(const width of [320,390,768,1024,1440]){await t.setViewportSize({width,height:960});assert.equal(await t.evaluate(()=>document.documentElement.scrollWidth),width);if(width===390)await shot('mobile')}
 await hub('round:RelayRC:M1:3');await t.waitForSelector('#stDetail');assert.match(await t.innerText('#stDetail'),/4.5454/);await act('cancel');await act('go','hub');
 await hub('example');await t.waitForSelector('.hdecision');await shot('case');await hub('record:2');await t.click('[data-round="2"]');assert.match(await t.innerText('#stDetail'),/4.5454/);
 assert.equal(await t.locator('#stMode').isVisible(),false);await shot('live');await t.locator('[data-log]').last().click();await t.locator('#stRaw').scrollIntoViewIfNeeded();assert.match(await t.innerText('#stRaw'),/idrive_min\s+=\s+-4\.54540e-03/i);await shot('logs');await act('cancel');
 await act('submit');await fill('comment','核对 R2 两档负载的建立电压与峰值电流');await ok();await act('review');await fill('comment','已检查 100 nF 与 200 nF 原始读数及目标余量。');await ok();
 await hub('decide:M1');assert.equal(await t.inputValue('[name=choice]'),'adopt');await fill('reason','限本轮教学条件，变更负载后必须复验。');await shot('decide');await ok();await act('go','hub');await stats([1,4,3,1,1,1]);
 await act('create');await fill('name','传感器接口预研');await fill('goal','运放负载 16 pF 时核对相位裕度、交越频率。');await ok();
 await t.waitForSelector('#startHints .memRow');await shot('suggest');await act('go','notes');await t.waitForSelector('.memRow');
 await t.fill('#memSearch','16 pF');await shot('ref');await act('memproof');assert.match(await t.innerText('dialog'),/13.8343/);await shot('compare');await act('cancel');
 await act('cite');await fill('reason','核对 16 pF 负载下的相位裕度。采样时刻有变化，需重新验证建立误差。');await shot('cite');await ok();await t.waitForSelector('#cited details');await t.fill('#memSearch','16 pF');
 assert.match(await t.innerText('#matches'),/跨项目引用 1 次/);await t.click('#cited summary');assert.match(await t.innerText('#cited'),/重新验证建立误差/);await shot('used',true);
 await act('go','hub');assert.match(await t.innerText('.rhub'),/传感器接口预研/);await t.locator('[data-hub^="notes:"]').first().click();await t.waitForSelector('#cited details[open]');assert.match(await t.innerText('#cited'),/重新验证建立误差/);await act('management');await t.waitForURL(/ChipRelay-.*html/);await require('./navigate.cjs')(t,'历史仿真');await t.waitForFunction(()=>document.body.innerText.includes('135'));assert.match(await t.innerText('body'),/87/);
 const q=await b.newPage();await visit(q);await q.click('[data-hub=example]');await q.click('[data-hub="decide:M1"]');assert.equal(await q.inputValue('[name=choice]'),'decline');await q.fill('[name=reason]','暂不采纳，缺少温度扫描');await q.click('[data-act=ok]');await q.waitForSelector('dialog',{state:'hidden'});await q.click('[data-act=go][data-v=notes]');await q.waitForSelector('.memRow');assert.match(await q.innerText('#matches'),/暂不采纳，缺少温度扫描/);assert.deepEqual(err,[]);console.log('PASS offline roles, responsive widths, archive, raw logs, self-check, adoption and decline, suggested history, cross-project reuse and sibling management entry, no network');
 }catch(e){console.error(e,err);console.error((await t.innerText('body')).slice(-700));await t.screenshot({path:p.join(dir,'fail.png')});process.exitCode=1}finally{await b.close()}
})();
