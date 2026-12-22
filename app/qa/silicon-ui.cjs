'use strict';
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const out=process.env.CR_QA||require('node:os').tmpdir();
async function test(fn){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 const page=await browser.newPage({viewport:{width:1360,height:1000},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12500);
 const click=(a,v)=>page.locator('[data-a="'+a+'"]'+(v!==undefined?'[data-v="'+v+'"]':'')).first().click();
 const has=async(sel,t)=>{const text=await page.locator(sel).first().innerText();assert(text.includes(t),sel+' missing '+t+' in '+text.slice(0,320))};
 const shot=async n=>{await page.evaluate(()=>scrollTo(0,0));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(out,'silicon-'+n+'.png'),fullPage:true,style:'#toast{visibility:hidden}'})};
 const download=async a=>{const [d]=await Promise.all([page.waitForEvent('download'),click(a)]);return JSON.parse(fs.readFileSync(await d.path(),'utf8'))};
 const submit=async()=>{await page.locator('#box footer button.prime').click();await page.locator('#box').waitFor({state:'hidden'})};
 try{await fn({page,click,has,shot,download,submit});assert.deepEqual(errors,[])}
 catch(e){console.error(errors,(await page.locator('body').innerText()).slice(-850));await page.screenshot({path:path.join(out,'silicon-fail.png')});throw e}
 finally{await browser.close()}
}
async function team({url,design,view,only,raw}){
 await test(async({page,click,has,shot,submit})=>{
  await page.addInitScript(s=>sessionStorage.setItem('relay',s),design);
  await page.goto(url+'/#silicon-base');await page.waitForSelector('.si-top');
  await click('si-new');await submitChoice(page);await has('dialog','芯片版次');await click('close');
  await click('si-upload');await page.setInputFiles('#box input[type=file]',{name:'first.csv',mimeType:'text/csv',buffer:Buffer.from(raw)});await submit();
  await page.waitForSelector('[data-a=si-commit]');await has('.si-page','预览');await has('.si-note','-2 cyc');await shot('team');
  await click('si-discard');await page.reload();await page.waitForSelector('.si-top');await has('.si-top','待测量');
  for(const [sid,ok] of [[view,true],[only,false]]){
   const other=await page.context().browser().newPage();other.setDefaultTimeout(8500);
   await other.addInitScript(s=>sessionStorage.setItem('relay',s),sid);await other.goto(url+'/#silicon-base');
   await other.waitForSelector(ok?'.si-top':'.si-page section');
   assert.equal(await other.locator('[data-a=si-upload]').count(),0);
   assert.equal((await other.locator('body').innerText()).includes('L17'),ok);await other.close()
  }
 })
 console.log('PASS silicon team UI | new plan, team CSV preview, read-only and project isolation')
}
async function submitChoice(page){await page.locator('#box footer button.prime').click();await page.waitForSelector('dialog [name=spin]')}
async function offline(){
 await test(async({page,click,has,shot,download,submit})=>{
  await page.goto(pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href+'#silicon-demo');
  await page.waitForSelector('.si-top');await has('.si-note','-2 µs');await has('.si-top','待整改');
  assert.deepEqual(await page.locator('.si-count b').allInnerTexts(),['12 / 12','1','1','3','3 / 4']);
  assert.equal(await page.locator('.si-dot').count(),12);assert.equal(await page.locator('.si-table tbody tr').count(),3);
  await shot('1360');await click('si-trace');await has('#box','capture-');await click('close');
  const a=await download('si-export');assert.equal(a.report.stats.open,3);assert.equal(a.report.max.delta,10);
  assert.equal(require('node:crypto').hash('sha256',a.raw),a.hash);
  await click('si-filter','drift');await has('.si-table','偏差超限');
  await page.fill('#si-query','W02/07');await page.press('#si-query','Enter');assert.equal(await page.locator('.si-table tr').count(),2);
  await page.fill('#si-query','');await page.press('#si-query','Enter');await page.setViewportSize({width:390,height:844});await shot('390');
  assert(await page.locator('.si-table .scroll').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await page.setViewportSize({width:1360,height:1000});await click('si-address');await submit();await page.waitForSelector('[data-a=si-wrong]');
  await click('si-wrong');await page.getByText(/第 3 行与冻结计划不符/).waitFor();await click('si-fault');await page.waitForSelector('[data-a=si-commit]');
  await has('.si-table','重复');await has('.si-table','缺测');await has('.si-table','执行异常');await shot('fault');await click('si-discard');
  await click('si-good');await page.waitForSelector('[data-a=si-commit]');await click('si-commit');await submit();
  await page.waitForSelector('.si-top');await has('.si-top','待独立复核');assert.equal(await page.locator('[data-a=si-close]').count(),0);
  await page.selectOption('#actor','唐言');await page.waitForSelector('[data-a=si-close]');await click('si-close');await submit();
  await page.waitForSelector('.si-top');await has('.si-top','已复核');await has('.si-page','已消除 3');await shot('closed');
  const b=await download('si-export');assert.equal(b.report.stats.open,0);assert.equal(b.campaign.rounds.length,2);assert.equal(b.changes.points.length,3);
  await click('si-round',a.round);await page.waitForSelector('.si-warn');await has('.si-note','-2 µs');
  await click('si-change');await page.getByText(/历史基准 ·/).waitFor();
  await page.selectOption('#actor','徐晴');await page.waitForSelector('.si-top');assert.equal(await page.locator('[data-a=si-address],[data-a=si-commit]').count(),0)
 })
 console.log('PASS silicon offline UI | 1360/390, trace, wrong spin, fault modes, independent review, archive, baseline change')
}
module.exports={team};
if(require.main===module)offline().catch(e=>{console.error(e);process.exitCode=1});
