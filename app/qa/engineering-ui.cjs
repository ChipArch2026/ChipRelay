'use strict';
const {chromium}=require('playwright-core'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
async function main(){
 const out=process.env.CR_QA,dir=path.resolve(__dirname,'..');
 const br=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const p=await br.newPage({viewport:{width:1440,height:950}}),errors=[],requests=[];
 p.setDefaultTimeout(6800);
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
 const el=s=>p.locator(s),click=(a,v)=>el('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
 const has=async(s,r)=>assert.match(await el(s).first().innerText(),r);
 const role=v=>el('#actor').selectOption(v),input=n=>el('#box [name="'+n+'"]'),submit=()=>el('#box footer .prime').click();
 const snap=async(n,width=1440)=>{
  await p.setViewportSize({width,height:920});await p.waitForTimeout(80);
  const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],dialog[open] form,dialog[open] .form')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className||x.tagName));
  assert.deepEqual(overflow,[],n);
  if(out)await p.screenshot({path:path.join(out,n+'.png'),animations:'disabled',style:'#toast{visibility:hidden}'})
 };
 const ok=async()=>{await submit();await el('#box').waitFor({state:'hidden'})};
 const back=async t=>{await click('adc-home');await click('adc-step',t)};
 const dump=async()=>{const [dl]=await Promise.all([p.waitForEvent('download'),click('pr-export')]);return JSON.parse(fs.readFileSync(await dl.path(),'utf8'))};
 try{
  await p.goto(pathToFileURL(path.join(dir,'ChipRelay-研发管理.html')).href+'#adc');await click('adc-step','产品规格');
  const init=await dump();assert.deepEqual([init.original.required,init.original.measured,init.queue.length],[26,18,9]);
  await el('.pr-line>summary').first().click();await has('.pr-line',/产品裕量[\s\S]*模块裕量/);await snap('1-limits');
  await click('pr-plan');await el('.pr-pick input').nth(1).check();await input('percent').fill('70');
  await has('.pr-load',/已选 2 项/);await snap('2-schedule');await snap('2-schedule-320',320);
  await ok();await snap('3-scheduled-390',390);await snap('3-scheduled');const assigned=await dump();
  assert.equal(assigned.batches.length,1);assert.equal(assigned.batches[0].productRefs.length,2);assert.equal(assigned.queue.filter(t=>t.job).length,2);
  await back('跨项目调度');await has('.ov',/规格待办/);await has('.ov',/待排期/);await snap('4-board');await snap('4-board-320',320);
  await click('ov-batch');await has('#box',/安排复测/);await p.keyboard.press('Escape');
  await back('跨项目调度');await click('ov-spec','DEMO0');await has('.pr-head',/8 项/);await p.setViewportSize({width:1440,height:950});
  await role('林清');assert.equal(await el('[data-a=pr-plan]').count(),0);await role('周宁');
  await el('.pr-line>summary').first().click();await click('pr-edit','PR001');
  const conditions=(await input('conditions').inputValue()).split('\n').filter(c=>!c.includes('125'));
  await input('conditions').fill(conditions.join('\n'));await input('limit').fill('32');await input('reason').fill('测试商业温度范围');
  await has('#pr-diff',/移除[\s\S]*放宽限值/);await ok();
  await role('唐言');await el('.pr-line>summary').first().click();await click('pr-review');
  await input('decision').selectOption('yes');await input('reason').fill('独立确认缩小覆盖范围');await submit();
  await has('#box [role=alert]',/确认变更范围/);await input('confirmChange').check();await input('changeRef').fill('CR-TEST-07');await input('disposition').selectOption('waiver');await input('expires').waitFor();await input('disposition').selectOption('permanent');
  await snap('5-change-review');await ok();
  await has('.pr-base',/移除 2 项工况[\s\S]*CR-TEST-07/);
  const changed=await dump();assert.deepEqual([changed.original.required,changed.original.measured,changed.original.removed],[26,18,2]);await snap('6-scope');
  await role('周宁');await back('AI 设计助手');await el('.pr-advice .pr-context>summary').first().click();await has('.pr-plan',/最早期限/);await snap('7-assistant');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('PASS 1.2 UI | margins, batch schedule, roster, linked jobs, change review, first approved baseline, assistant, 320/390/1440, no network')
 }catch(e){console.error(errors,await el('#box [role=alert]').allTextContents(),(await el('body').innerText()).slice(0,690));throw e}finally{await br.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
