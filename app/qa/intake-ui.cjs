'use strict';
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=process.env.CR_QA||require('node:os').tmpdir();
async function test(fn){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 const page=await browser.newPage({viewport:{width:1360,height:1000},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12500);
 const click=(a,v)=>a==='nav'?require('./navigate.cjs')(page,v):page.locator('[data-a="'+a+'"]'+(v!==undefined?'[data-v="'+v+'"]':'')).first().click();
 const has=async(sel,t)=>{const text=await page.locator(sel).first().innerText();assert(text.includes(t),sel+' missing '+t+' in '+text.slice(0,320))};
 const shot=async n=>{await page.evaluate(()=>scrollTo(0,0));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(out,'intake-'+n+'.png'),fullPage:true,style:'#toast{visibility:hidden}'})};
 const download=async a=>{const [d]=await Promise.all([page.waitForEvent('download'),click(a)]);return JSON.parse(fs.readFileSync(await d.path(),'utf8'))};
 const submit=async()=>{await page.locator('#box footer button.prime').click();await page.locator('#box').waitFor({state:'hidden'})};
 try{await fn({page,click,has,shot,download,submit});assert.deepEqual(errors,[])}
 catch(e){console.error(errors,(await page.locator('body').innerText()).slice(-850));await page.screenshot({path:path.join(out,'intake-fail.png')});throw e}
 finally{await browser.close()}
}
async function team({url,pid,eng,tmp}){
 await test(async({page,click,has,shot,download,submit})=>{
  await page.addInitScript(s=>sessionStorage.setItem('relay',s),eng);
  await page.goto(url+'/#capture-'+pid);await has('.ev-page','已批准');
  assert.equal((await download('ev-template')).jobs.length,3);
  assert.equal((await download('ev-ticket')).rev,2);
  await click('ev-preview');await page.setInputFiles('#box input[type=file]',path.join(tmp,'batch.json'));await submit();
  await has('.ev-page','只读预览');await shot('team');await click('ev-commit');await submit();
  await page.locator('[data-a=ev-archive]').first().waitFor();await page.reload();await click('ev-archive');
  await page.locator('.ev-summary').waitFor();await has('.ev-page','归档复算');await click('ev-log');await has('#box','td1');await click('close');
  assert.equal((await download('ev-download')).result.pass,9);
  await click('ev-trace');await has('h1','电路验收');await click('ev-open');await has('h1','工程证据');
  console.log('PASS team intake browser | approved plan, preview, raw commit, refresh, archive, download and circuit trace')
 })
}
module.exports={team};
if(require.main===module)test(async({page,click,has,shot,download})=>{
 const dir=path.resolve(__dirname,'..'),shortcut=path.join(dir,'工程证据采集演练.html');
 await page.goto(fs.existsSync(shortcut)?pathToFileURL(shortcut).href:pathToFileURL(path.join(dir,'ChipRelay-研发管理.html')).href+'#capture-demo');
 await has('h1','工程证据');await has('.ev-page','2.495325');await has('.ev-page','0.504675');
 await shot('1360');await click('ev-log');await has('#box','2.495325e-09');await click('close');
 await click('ev-deck');await has('#box','scale=1.2');await click('close');
 await click('ev-rev','1');await has('.ev-page','1.663548');await click('ev-rev','2');
 await click('ev-fault','missing');await has('.ev-page','禁止写入');await has('.ev-page','缺少工况');assert.equal((await download('ev-export')).result.valid,6);
 await shot('missing');await click('ev-fault','mixed');await has('.ev-page','摘要不符');await click('ev-fault','fail');await has('.ev-page','执行失败');
 await click('ev-fault','');await click('ev-case','C80');await has('.ev-strip','C80');await page.setViewportSize({width:390,height:850});await shot('390');
 const x=await download('ev-export');assert.equal(x.result.valid,9);assert.equal(x.result.pass,9);assert.equal(x.result.worst[1].case,'C120');
 await click('nav','AI 技术评审');await has('h1','AI 技术评审');
 console.log('PASS offline intake browser | 1360/390, R1/R2, original log, testbench, 3 fault modes, evidence export')
}).catch(e=>{console.error(e);process.exitCode=1});
