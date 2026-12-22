'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const {fixture}=require('./oversight.cjs'),nav=require('./navigate.cjs');
const out=process.env.CR_QA||os.tmpdir(),file=pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href;
const errors=[],labels=['我的工作台','设计项目','企业知识库','AI 设计助手'];
const screen=async(p,n)=>{
 const w=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth,hasScroll:[...document.querySelectorAll('.dw-nav,.dw-row, .dw-focus,.dw-project,.dw-page .dw-actions')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className)}));
 assert(w.doc<=w.view+1,n+' page overflow '+JSON.stringify(w));assert.deepEqual(w.hasScroll,[],n+' cropped');
 await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(out,n+'.png'),fullPage:true})
};
async function main(){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const br=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 const page=async()=>{
  const p=await br.newPage({viewport:{width:1400,height:920}});p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(15000);
  return p
 };
 const jump=(p,n)=>p.locator('.dw-nav button').nth(n).click();
 const check=async p=>{
  await p.locator('.dw-nav').waitFor();
  assert.deepEqual(await p.locator('.dw-nav button span').allTextContents(),labels);
  assert.equal(await p.locator('h1').innerText(),labels[0]);
  assert.equal(await p.locator('.dw-tools,.ov').count(),0);
  assert.equal(await p.locator('.dw-focus .prime').count(),1);
  const bounds=await p.locator('.dw-focus .prime').boundingBox();
  assert(bounds&&bounds.y+bounds.height<=p.viewportSize().height,'first action below fold')
 };
 try{
  const p=await page(),network=[],views=[];
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
  if(process.env.CR_BUNDLE_CHECK==='1'){
   const packaged=path.resolve(__dirname,'../ChipRelay.html');
   const guide=pathToFileURL(path.resolve(__dirname,'../先读我.html')).href;
   await p.goto(guide);await p.getByRole('link',{name:'进入我的工作台'}).click();await check(p);
   await p.goto(pathToFileURL(packaged).href);await check(p);
   await p.locator('.dw-account summary').click();await p.locator('.dw-account [data-a=hub]').click();
   await p.locator('.hstats').waitFor();await p.locator('[data-act=management]').click();await check(p);
   console.log('PASS default bundle, guide, legacy cockpit and return')
  }
  await p.goto(file);await check(p);
  const role=name=>p.locator('#actor').selectOption(name);
  for(const [person,slug,pattern] of [['周宁','lead',/模块分工/],['徐晴','director',/140/],['唐言','verify',/待我复核/],['林清','design',/我的设计任务/]]){
   const began=Date.now();await role(person);await check(p);
   if(slug==='design')await p.locator('#dw-readings .dw-row').first().waitFor();
   if(slug!=='director')await p.locator('.dw-focus p').getByText(/30 周期/).waitFor();
   if(slug!=='director'){
    assert.match(await p.locator('.dw-kicker').innerText(),/14 位高精度数据采集芯片.*CLKGEN/);
    assert.equal(await p.locator('.dw-focus h2').innerText(),'复查锁定周期')
   }
   views.push({view:slug,renderAndCheckMs:Date.now()-began});
   assert.match(await p.locator('article').innerText(),pattern);
   for(const width of [1400,390]){await p.setViewportSize({width,height:width===390?844:920});await check(p);await screen(p,'desk-'+slug+'-'+width)}
   await p.setViewportSize({width:1400,height:920})
  }
  assert.match(await p.locator('#dw-readings').innerText(),/30 周期/);
  await p.locator('.dw-row [data-a=desk-task]').first().click();
  await p.locator('#box h2').getByText(/我的交付/).waitFor();assert.match(await p.locator('#box').innerText(),/回归报告/);
  await p.locator('#box footer [data-a=close]').click();
  await p.locator('.dw-focus .prime').click();await p.locator('#c-mid').waitFor();
  assert.equal(await p.locator('#c-mid').inputValue(),'M1');assert.equal(await p.locator('#pid').inputValue(),'DEMO0');
  await p.locator('[data-a=desk-current]').click();await p.locator('.dw-advice').waitFor();
  assert.match(await p.locator('.dw-advice').innerText(),/超出 2 周期/);
  assert.match(await p.locator('.dw-advice').innerText(),/85°C/);
  await screen(p,'desk-assistant-1400');
  for(const term of ['复验清单','评审要点','异常定位']){
   await p.locator('.dw-tabs button').getByText(term).click();await p.locator('.dw-advice h3').getByText(term).waitFor()
  }
  await p.setViewportSize({width:390,height:844});await screen(p,'desk-assistant-390');
  await p.locator('#dw-module').selectOption('M2');await p.locator('.dw-advice').waitFor();assert.doesNotMatch(await p.locator('.dw-advice').innerText(),/超出 2 周期/);
  await p.locator('[data-a=desk-open]').getByText('核对测量明细').click();assert.equal(await p.locator('#c-mid').inputValue(),'M2');
  await jump(p,1);await screen(p,'desk-projects-390');
  await p.locator('.dw-project button').first().click();await p.locator('.dw-flows').waitFor();await screen(p,'desk-project-390');
  await p.locator('.dw-tools summary').click();await screen(p,'desk-tools-390');await p.keyboard.press('Escape');
  await nav(p,'跨项目调度');await p.locator('.ov').waitFor();
  await jump(p,2);await p.locator('.kb-story').waitFor();await jump(p,3);await p.locator('.dw-advice').waitFor();
  await jump(p,0);await check(p);await p.setViewportSize({width:320,height:710});await screen(p,'desk-design-320');
  console.log('ROLE_CHECKS_MS',JSON.stringify(views));assert.deepEqual(network,[]);await p.close();
  console.log('PASS workbench offline | four entries and role priorities, first action above fold, selected module and measurement, local guidance, project tools, no network, 1400/390/320');
  await fixture(async({url,sessions,boss,designer,reviewer,grant,lead,api,state,apply,plan,manage})=>{
   const open=async user=>{
    const p=await page();await p.addInitScript(s=>sessionStorage.setItem('relay',s),sessions.get(user));await p.goto(url);await check(p);
    return p
   };
   for(const [user,roleNo] of [[boss,0],[lead,1],[reviewer,3],[designer,2]]){
    const t=await open(user);assert.equal(await t.locator('#dw-role').inputValue(),String(roleNo));
    if(user===reviewer){
     assert.match(await t.locator('article').innerText(),/复核交付/);
     const assigned=t.locator('.dw-row [data-a=desk-task]').first();
     const [pid]=JSON.parse(await assigned.getAttribute('data-v'));
     await assigned.click();await t.locator('#box h2').getByText('独立复核').waitFor();
     assert.match(await t.locator('#box').innerText(),/对照波形和验证记录/);
     await t.locator('#box footer [data-a=close]').click();
     await apply(pid,designer,{kind:'plan',id:'M1',plan:plan(3),reason:"计划调整后拦截旧交付"});
     await assigned.click();await t.locator('#toast').getByText(/已刷新工作台/).waitFor();
     assert.equal(await t.locator('#box').isVisible(),false);
     await assigned.click();await t.locator('#box h2').getByText('独立复核').waitFor();
     assert.equal(await t.locator('#box option[value="pass"]').count(),0)
    }
    if(user===boss){
     const calls=[];t.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api'))calls.push(r.postDataJSON().op)});
     assert.doesNotMatch(await t.locator('body').innerText(),/隐匿/);
     await t.locator('#dw-role').selectOption('2');await t.locator('#dw-role').selectOption('0');
     await jump(t,1);assert.equal(await t.locator('.dw-project').count(),3);await screen(t,'desk-team-projects');
     await t.locator('.dw-project button').last().click();await t.locator('#pid').selectOption('C');
     await jump(t,3);assert.equal(await t.locator('#pid').inputValue(),'C');
     assert.equal(await t.locator('#actor').count(),0);
     await grant('C',[{name:boss,role:'none'}]);await t.evaluate(()=>window.dispatchEvent(new Event('focus')));
     await t.waitForFunction(()=>document.querySelectorAll('#pid option').length===2);
     assert.doesNotMatch(await t.locator('body').textContent(),/传感项目|隐匿/);
     await jump(t,1);assert.equal(await t.locator('.dw-project').count(),2);
     assert(!calls.some(op=>['manage','apply','portfolioAdvice','techAdvice','grant'].includes(op)));
     await grant('C',[{name:boss,role:'viewer'}]);
    }
    await t.close()
   }
   const E=require('../circuit-policy');
   await manage('A',designer,{kind:'contract',mid:'M1',fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA-'+k])),reason:'冻结测试计划'});
   await manage('A',reviewer,{kind:'contractDecision',mid:'M1',approve:true,reason:'逐项确认'});
   const q=(await api(designer,'portfolio')).projects.find(p=>p.pid==='A'),binding=q.mods[0].electrical.binding;
   const csv=['绑定版本,工况,指标,单位,实测,执行状态,来源',binding+',Nom,lock,cyc,25,OK,nom',binding+',Cold,lock,cyc,35,OK,cold'].join('\n');
   await apply('A',designer,{kind:'run',id:'M1',csv,binding,file:'clock.csv',revision:'R1'});
   const test=await open(designer);await test.locator('.dw-focus p').getByText(/35 cyc/).waitFor();
   assert.match(await test.locator('#dw-readings').innerText(),/超限 3 cyc/);
   await test.locator('.dw-focus [data-a=desk-open]').last().click();await test.locator('.dw-advice').waitFor();
   assert.match(await test.locator('.dw-advice').innerText(),/Cold/);
   await apply('A',designer,{kind:'plan',id:'M1',plan:plan(5),reason:"确认旧读数失效"});
   await test.locator('.dw-account summary').click();await test.locator('.dw-account [data-a=refresh]').click();
   await test.locator('.dw-analysis .dw-gap').getByText(/版本已变更|未登记验收计划|待补本版测量/).waitFor();
   assert.doesNotMatch(await test.locator('.dw-analysis').innerText(),/35 cyc|超出 3 cyc/);await test.close();
   console.log('PASS workbench team | roles, authorised projects, no write or model invocation on view change, live revocation, direct task review, stale approval denied, changed plan drops old measurement')
  });
  assert.deepEqual(errors,[])
 }finally{await br.close()}
}
main().catch(e=>{console.error('Browser errors',errors,e);process.exitCode=1})
