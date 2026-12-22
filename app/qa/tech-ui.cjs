'use strict';
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),start=require('../server.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'review-browser-')),out=process.env.CR_QA||tmp;
const file=pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href;
let server,url,browser,page;
const errors=[];
const click=(a,v)=>a==='nav'?require('./navigate.cjs')(page,v):page.locator('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
const has=async(sel,text)=>assert((await page.locator(sel).innerText()).includes(text),sel+' missing '+text+': '+(await page.locator(sel).innerText()).slice(0,400));
const fill=(name,s)=>page.locator('#box [name="'+name+'"]').fill(s);
const submit=async()=>{await page.locator('#box footer button.prime').click();await page.locator('#box').waitFor({state:'hidden'})};
const role=async name=>{await page.selectOption('#actor',name);await page.locator('#actor').waitFor()};
const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflows');
async function shot(n){await noOverflow();await page.screenshot({path:path.join(out,n+'.png'),fullPage:true,style:"#toast{visibility:hidden}"})}
async function main(){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 browser=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 page=await browser.newPage({viewport:{width:1360,height:985},acceptDownloads:true});
 page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(file+'#review-demo');await page.locator('.tr-ai').waitFor();
 await has('.tr-page','本机模型实测回放');await has('.tr-page','10.2');await has('.tr-page','-0.02 V');
 assert.equal(await page.locator('.tr-item').count(),6);
 await shot('tech-1360');await page.setViewportSize({width:390,height:844});await shot('tech-390');
 await click('tr-filter','0');assert.equal(await page.locator('.tr-item').count(),2);
 await click('tr-detail','E01');await has('#box','S3 产品规格');await has('#box','5.4 / 4.5 mW');await has('#box','3.4 / 3.5 mW');await click('tr-trace','E01');await has('h1','芯片预算');
 const back=()=>click('nav','AI 技术评审');
 await back();await click('tr-detail','E02');await click('tr-trace','E02');await has('h1','接口协同');
 await click('if-edit');await click('if-fill');await has('.if-preview','13 项数值符合');await click('close');
 await back();await click('tr-filter','all');await role('徐晴');assert.equal(await page.locator('[data-a=tr-publish]').count(),0);
 await role('周宁');await page.setViewportSize({width:1360,height:985});
 await click('tr-publish');assert.equal(await page.locator('#box [name=source]').count(),0);await fill('reason','核对芯片功耗和跨域接口');await submit();
 await has('.tr-page','TR001');await has('.tr-page','待独立复核');
 for(const ref of ['E01','E02']){await click('tr-assign',ref);await submit()}
 await role('唐言');await click('tr-decide');await page.selectOption('#box [name=choice]','yes');await fill('reason','两项冲突已有明确责任人');await submit();
 await has('.tr-page','已独立复核');await has('.tr-page','FIX002');await shot('tech-assigned');
 await click('tr-report','TR001');await has('#box','唐言');await click('close');
 async function download(a,v){const [d]=await Promise.all([page.waitForEvent('download'),click(a,v)]);return fs.readFileSync(await d.path(),'utf8')}
 const doc=await download('tr-document','TR001');
 assert(doc.includes('演练数据')&&doc.includes('TR001')&&doc.includes('FIX002')&&!doc.includes('<script'));
 const report=JSON.parse(await download('tr-export'));assert(report.offline&&report.reports[0].approved&&report.jobs.length===2&&!report.reports[0].ai);
 assert.equal(report.jobs[0].owner,'林清');
 await role('林清');await click('tr-job','FIX001');await has('#box','仍有该风险');await click('close');
 await click('tr-detail','E01');await click('tr-reading','E01');await has('h1','电路验收');await has('article','采样功耗');
 const replay=async(mid,variant)=>{
  await click('drillLoad',mid);await page.selectOption('#box [name=variant]',variant);await submit();
  await role('唐言');await click('drillReview',mid);await page.selectOption('#box [name=choice]','approve');await fill('reason','核对全部工况');await submit()
 };
 await replay('M2','reduced');await back();await has('.tr-page','依据已变更');assert.equal(await page.locator('.tr-ai').count(),0);
 await click('tr-job','FIX001');await has('#box','仍有该风险');await click('close');
 await role('周宁');await click('nav','电路验收');await click('r-trace','M3');await replay('M3','ok');
 await back();await role('林清');await click('tr-job','FIX001');await fill('source','S3 / R2 / FF');await fill('reason','核对三个工况，支路及整片功耗均满足预算');await submit();
 await role('唐言');await click('tr-job','FIX001');await page.selectOption('#box [name=choice]','yes');await fill('reason','同工况复算一致');await submit();
 await page.reload();await has('.tr-page','已关闭');await has('.tr-page','1 项未关闭');await shot('tech-closed');
 const closed=await download('tr-document','TR001');assert(closed.includes('同工况贡献')&&closed.includes('复核关闭')&&closed.includes('S3 / R2 / FF')&&closed.includes('10.2 / 10 mW'));
 fs.writeFileSync(path.join(out,'tech-sample.html'),closed);
 const verify=await browser.newPage({viewport:{width:390,height:844}});await verify.goto(pathToFileURL(path.join(out,'tech-sample.html')).href);
 assert(await verify.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.body.innerText.includes('同工况复算一致')));await verify.close();
 await role('周宁');await click('tr-publish');await fill('reason','功耗复验后重新评审');await submit();await click('tr-report','TR002');await has('#box','上版出现、本版未检出');await has('#box','TR001 / E01');await click('close');
 await click('nav','首页');await has('article','技术评审与整改');await click('tr-open','REVIEW_RC');await has('h1','AI 技术评审');
 const shortcut=path.resolve(__dirname,'../技术评审演练.html');
 if(fs.existsSync(shortcut)){await page.goto(pathToFileURL(shortcut).href);await page.locator('.tr-page').waitFor();await has('h1','AI 技术评审')}
 assert.deepEqual(errors,[]);console.log('PASS review browser | 1360/390, constrained replay, evidence, interface edit, role changes, assignments, independent review, downloads, retest downstream, closure, history')
}
main().catch(async e=>{console.error(e,errors);if(page){console.error((await page.locator('body').innerText()).slice(-1100));await page.screenshot({path:path.join(out,'tech-failure.png')})}process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{force:true,recursive:true})});
