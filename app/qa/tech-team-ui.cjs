'use strict';
const {chromium}=require('playwright-core'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async function team({url,pid,lead,model,dir}){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 const page=await browser.newPage({viewport:{width:1360,height:965},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 const click=a=>page.locator('[data-a="'+a+'"]').first().click();
 const submit=async()=>{await page.locator('#box footer button.prime').click();await page.locator('#box').waitFor({state:'hidden',timeout:96000})};
 const shot=async name=>page.screenshot({path:path.join(dir,(model==='QA-loopback'?'mock-':'tech-')+name+'.png'),fullPage:true,style:'#toast{visibility:hidden}'});
 try{
  await page.addInitScript(x=>{if(location.protocol==='http:')sessionStorage.setItem('relay',x)},lead);
  await page.goto(url+'/#review-'+pid);await click('tr-preview');
  await page.locator('#box[open]').waitFor();await page.locator('#box footer [data-a=close]').click();
  const requested=[];page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api'))requested.push(r.postDataJSON().op)});
  await page.locator('.dw-nav [data-v="AI 设计助手"]').click();
  await click('desk-preview');await page.locator('#box[open]').waitFor();
  assert(requested.includes('techPreview')&&!requested.includes('techAdvice'));
  console.log('PASS contextual AI preview, no model call before confirmation');
  await page.locator('#box[open]').waitFor();
  const preview=await page.locator('#box').innerText();
  assert(!/PRIVATE|CONFIDENTIAL|reviewqa/.test(preview));assert(preview.includes('E01')&&preview.includes(model));
  await submit();await page.locator('.tr-ai').waitFor();assert.match(await page.locator('.tr-ai').innerText(),/尚未采纳/);
  await shot('team');await click('tr-publish');
  assert.equal(await page.locator('#box [name=source]').inputValue(),'rule');
  await page.selectOption('#box [name=source]','model');await page.fill('#box [name=reason]','核对支路与整片限值，提交独立复核');await submit();
  await page.reload();await page.locator('.tr-ai').waitFor();assert.match(await page.locator('.tr-ai').innerText(),/报告已采用/);
  await click('tr-report');await page.locator('#box[open]').waitFor();assert.match(await page.locator('#box').innerText(),/工程依据/);
  const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#box [data-a=tr-document]').click()]);
  const html=fs.readFileSync(await d.path(),'utf8');assert(html.includes(model)&&html.includes('工程步骤')&&!html.includes('receipt'));
  assert.deepEqual(errors,[]);console.log('PASS team review browser | preview, explicit adoption, persistence and evidence report',model)
 }catch(e){console.error((await page.locator('#box [role=alert]').allTextContents()).join(' '),errors);throw e}finally{await browser.close()}
}
