'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright-core'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {withModel,helper,prep}=require('./skills.cjs');
const out=process.env.CR_QA||os.tmpdir(),dir=path.resolve(__dirname,'..'),file=n=>pathToFileURL(path.join(dir,n)).href;
const errors=[],req=[];
const btn=(p,key)=>p.locator('[data-a="sk-'+key+'"]');
const ok=async p=>{await p.locator('#box footer .prime').click();await p.locator('#box').waitFor({state:'hidden'})};
const close=async p=>p.locator('#box footer [data-a=close]').click();
async function snap(p,n){
 const w=await p.evaluate(()=>({page:document.documentElement.scrollWidth,w:innerWidth,spill:[...document.querySelectorAll('.sk-panel,.sk-line,.sk-actions,.sk-dialog,dialog[open] form')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className)}));
 assert(w.page<=w.w+1&&w.spill.length===0,n+' '+JSON.stringify(w));
 await p.screenshot({path:path.join(out,n+'.png'),fullPage:true})
}
async function main(){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const br=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 async function page(){
  const p=await br.newPage({viewport:{width:1400,height:940}});
  p.on('pageerror',x=>errors.push(x.message));p.setDefaultTimeout(8000);
  return p
 }
 let active;
 try{
  const p=active=await page(),role=name=>p.locator('#actor').selectOption(name);
  p.on('request',r=>{if(/^https?:/.test(r.url()))req.push(r.url())});
  await p.goto(process.env.CR_BUNDLE_CHECK==='1'?file('Skill管理演练.html'):file('ChipRelay-研发管理.html')+'#skills');
  await btn(p,'share').first().waitFor();assert.equal(await p.locator('.dw-nav button').count(),4);
  await snap(p,'skills-library');
  await role('林清');await btn(p,'edit').first().click();
  await p.locator('#sk-file').setInputFiles(path.join(dir,'examples','clock-check','SKILL.md'));
  await p.waitForFunction(()=>document.querySelector('#box [name=name]').value==='锁定时序复验');
  await p.locator('#box [name=match]').fill('锁定周期');
  await p.locator('#box [name=body]').fill((await p.locator('#box [name=body]').inputValue())+'\n<script>window.xUnexpected=true</script>');
  await ok(p);await p.locator('.sk-line').filter({hasText:'待审核'}).waitFor();
  assert.equal(await btn(p,'review').count(),0);
  await role('唐言');await btn(p,'review').click();
  assert.equal(await p.evaluate(()=>!!window.xUnexpected),false);assert.match(await p.locator('.sk-copy').innerText(),/<script>/);
  await p.locator('[name=decision]').selectOption('yes');await p.locator('[name=reason]').fill('核对定义、条件和允许范围');await ok(p);
  await role('周宁');await btn(p,'publish').click();await ok(p);
  const line=p.locator('.sk-line').filter({hasText:'锁定时序复验'});
  await line.locator('[data-a=sk-share]').click();await p.locator('[name=target]').selectOption('+DEMO1');await ok(p);
  await p.locator('#pid').selectOption('DEMO1');await p.getByText(/其他项目授权/).waitFor();
  await p.locator('#pid').selectOption('DEMO0');
  await line.locator('[data-a=sk-share]').click();await p.locator('[name=target]').selectOption({index:1});await ok(p);
  await p.locator('#pid').selectOption('DEMO1');await p.getByText(/一代采集 · 唤醒时钟复查/).first().waitFor();assert.equal(await p.locator('.sk-line').filter({hasText:'锁定时序复验'}).count(),0);
  await p.locator('#pid').selectOption('DEMO0');await role('林清');
  await p.locator('.dw-nav button').nth(1).click();await p.locator('.dw-project button').first().click();
  await p.getByRole('button',{name:'模块 Skill'}).first().click();
  await btn(p,'bind').waitFor();assert.equal(await p.locator('#dw-module').inputValue(),'M1');
  await btn(p,'bind').click();await ok(p);await btn(p,'run').click();
  await p.locator('#sk-host .sk-res').waitFor();assert.match(await p.locator('#sk-host .sk-res').innerText(),/超限 1/);
  await snap(p,'skills-result');await btn(p,'history').click();await p.locator('.sk-hist summary').first().click();
  assert.match(await p.locator('.sk-hist').innerText(),/证据 E1[\s\S]*裕量 -2[\s\S]*原始行 E2/);await snap(p,'skills-history');await close(p);
  await p.reload();await btn(p,'assistant').click();await btn(p,'history').waitFor();
  await p.locator('#dw-module').selectOption('M2');await btn(p,'bind').waitFor();
  assert.doesNotMatch(await p.locator('#sk-choice').innerText(),/锁定/);
  await p.locator('#dw-module').selectOption('M1');await btn(p,'unbind').waitFor();
  for(const width of [390,320]){
   await p.setViewportSize({width,height:844});await snap(p,'skills-task-'+width);
   await btn(p,'manage').click();await btn(p,'edit').first().waitFor();await snap(p,'skills-library-'+width);
   await btn(p,'edit').first().click();await snap(p,'skills-import-'+width);await close(p);
   await btn(p,'assistant').click();await btn(p,'history').waitFor()
  }
  await role('徐晴');await btn(p,'history').waitFor();assert.equal(await btn(p,'run').count(),0);assert.equal(await btn(p,'unbind').count(),0);
  await role('林清');await btn(p,'unbind').click();await ok(p);await btn(p,'bind').waitFor();
  await p.locator('.dw-account summary').click();await p.locator('[data-a=reset]').click();await ok(p);
  await p.locator('.dw-nav button').nth(3).click();await btn(p,'bind').waitFor();assert.equal(await btn(p,'history').count(),0);
  assert.deepEqual(req,[]);await p.close();console.log('PASS skills offline | guided import, role review, publish, share and revoke, project links, evidence, persistent drill, reset, 1400/390/320, no external requests');
  await withModel(async q=>{
   const {designer,boss,fake,url,sessions}=q,{release,write,read}=helper(q);
   await prep(q,'A');const version=await release();
   const t=active=await page();await t.addInitScript(s=>sessionStorage.setItem('relay',s),sessions.get(designer));await t.goto(url+'#assistant');
   await t.locator('#pid').selectOption('A');await btn(t,'bind').click();await ok(t);
   await btn(t,'preview').click();await t.locator('.sk-copy').waitFor();assert.equal(fake.calls.length,0);
   assert.doesNotMatch(await t.locator('.sk-copy').innerText(),/private-path|星海|时钟设计/);await close(t);
   await btn(t,'preview').click();await ok(t);await t.locator('.sk-res').waitFor();assert.equal(fake.calls.length,1);
   assert.match(await t.locator('.sk-res').innerText(),/待验证假设/);await snap(t,'skills-loopback');
   await btn(t,'detail').click();await write(boss,'retire',{version,reason:'停用验证'});
   await t.evaluate(()=>window.dispatchEvent(new Event('focus')));await t.locator('#box').waitFor({state:'hidden'});
   await t.getByText(/原绑定已失效/).waitFor();assert.equal(await btn(t,'preview').count(),0);
   assert.equal((await read(designer,'A',true)).history.length,1);await t.close();
   console.log('PASS skills team | explicit local stub preview/cancel/confirm, advisory only, live invalidation')
  });assert.deepEqual(errors,[])
 }catch(err){if(active&&!active.isClosed())console.error(await active.locator('body').innerText(),errors);throw err}
 finally{await br.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
