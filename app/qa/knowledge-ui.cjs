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
 const shot=async n=>{await page.evaluate(()=>scrollTo(0,0));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(out,'knowledge-'+n+'.png'),fullPage:true,style:'#toast{visibility:hidden}'})};
 const download=async a=>{const [d]=await Promise.all([page.waitForEvent('download'),click(a)]);return JSON.parse(fs.readFileSync(await d.path(),'utf8'))};
 const submit=async()=>{await page.locator('#box footer button.prime').click();await page.locator('#box').waitFor({state:'hidden'})};
 try{await fn({page,click,has,shot,download,submit});assert.deepEqual(errors,[])}
 catch(e){console.error(errors,(await page.locator('body').innerText()).slice(-850));await page.screenshot({path:path.join(out,'knowledge-fail.png')});throw e}
 finally{await browser.close()}
}
async function team({url,lead,rev,only}){
 await test(async({page,click,has,shot,download})=>{
  await page.addInitScript(s=>sessionStorage.setItem('relay',s),lead);
  await page.goto(url+'/#knowledge-base');await page.waitForSelector('.kb-story');
  await has('.kb-story','<clock>');assert.equal(await page.locator('.kb-story clock').count(),0);
  await has('.kb-evidence','FIX001');await click('kb-compare');await page.waitForSelector('#kb-report table');
  await has('#kb-report','-2');const r=await download('kb-export');assert.equal(r.rows.length,3);assert.equal(r.source.worst.margin,2);
  await shot('team');await click('kb-new');await page.locator('dialog footer .prime').click();await page.waitForSelector('dialog [name=confidence]');
  await has('dialog','FIX001');await click('close');
  const other=await page.context().browser().newPage();await other.addInitScript(s=>sessionStorage.setItem('relay',s),only);
  await other.goto(url+'/#knowledge-next');await other.getByText('从已复核的电路指标开始').waitFor();
  assert(!(await other.locator('body').innerText()).includes('FIX001'));await other.close()
 })
 console.log('PASS knowledge team UI: verified source, export, create, restricted account')
}
async function offline(){
 await test(async({page,click,has,shot,download,submit})=>{
  const href=pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href+'#knowledge-demo';
  await page.goto(href);await page.waitForSelector('.kb-story');
  await has('.kb-story','锁定计数');await has('.kb-evidence','36 个周期');
  await shot('1360');
  await click('kb-compare');await page.waitForSelector('#kb-report table');await has('#kb-report','新限值超限');
  const r=await download('kb-export');assert.deepEqual(r.rows.map(q=>q.margin),[6,-2,null]);await shot('compare');
  const reason=async(a,t)=>{await click(a);await page.fill('#box [name=reason]',t);await submit()};
  await reason('kb-trial','保留同步级，补测 FF');await page.waitForSelector('[data-a=kb-run]');
  assert.equal(await page.locator('[data-a=kb-verified]').count(),0);
  await click('kb-run');await page.waitForSelector('[data-a=kb-verified]');await reason('kb-verified','三角复验，新上限 28 周期');
  await page.waitForSelector('.kb-use');await has('.kb-use','复验通过');await has('.kb-use','+1 cyc');await shot('verified');
  await click('kb-change');await has('.kb-use','需复查');assert.equal(await page.locator('[data-a=kb-compare]').count(),0);
  await click('kb-filter','attention');await shot('changed');
  await click('kb-work');await has('#box','林清');await has('#box','需复查');
  const [file]=await Promise.all([page.waitForEvent('download'),submit()]);
  const info=JSON.parse(fs.readFileSync(await file.path(),'utf8'));assert.equal(info.items.length,1);assert.equal(info.items[0].owner,'林清');
  await click('kb-work');await click('kb-inspect');await reason('kb-retire','停止沿用');await has('.kb-use','已停止沿用');
  await click('kb-reset');await click('kb-filter','review');await has('.kb-story','脉冲');
  await reason('kb-approve','保留假设标识，仅供参考');await has('.kb-story','已发布');
  await page.selectOption('#actor','徐晴');await page.waitForSelector('.kb-story');
  assert.equal(await page.locator('[data-a=kb-new],[data-a=kb-revise],[data-a=kb-withdraw]').count(),0);
  await page.fill('#kb-query','40 nm FIX001');await page.press('#kb-query','Enter');await has('.kb-story','锁定计数');
  await page.setViewportSize({width:390,height:844});await click('kb-compare');await page.waitForSelector('#kb-report table');assert(await page.locator('#kb-report .scroll').evaluate(e=>e.scrollWidth<=e.clientWidth+1));await shot('390');
  await page.selectOption('#actor','林清');await click('kb-revise');await page.fill('#box [name=title]','修订版测试');await submit();
  await has('.kb-story','待审核');assert.equal(await page.locator('[data-a=kb-approve]').count(),0);
  await page.selectOption('#actor','唐言');await reason('kb-return','补充工况');await has('.kb-story','已退回');
  await page.selectOption('#actor','周宁');await reason('kb-withdraw','演练撤回');await has('.kb-story','已撤回')
 })
 console.log('PASS knowledge offline UI: 1360 / 390, review, search, trial, new evidence, reassessment, revision and withdrawal')
}
module.exports={team};
if(require.main===module)offline().catch(e=>{console.error(e);process.exitCode=1});
