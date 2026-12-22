'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{pathToFileURL}=require('node:url');
const out=process.env.CR_QA||fs.mkdtempSync(path.join(os.tmpdir(),'relay-ui-'));
async function run(){
 const b=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const p=await b.newPage({viewport:{width:1440,height:960},acceptDownloads:true}),errors=[];
 p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
 const $=s=>p.locator(s),act=s=>$('[data-a="'+s+'"]').first().click(),nav=v=>require('./navigate.cjs')(p,v);
 const fill=(k,v)=>$('dialog [name="'+k+'"]').fill(v),sel=(k,v)=>$('dialog [name="'+k+'"]').selectOption(v);
 const send=async()=>{await $('dialog footer button.prime').click();await $('dialog').waitFor({state:'hidden'})};
 const role=v=>$('#actor').selectOption(v),shot=async(name,fullPage=true)=>p.screenshot({path:path.join(out,name+'.png'),fullPage,style:'#toast{visibility:hidden}'});
 const txt=()=>p.locator('article').innerText();
 const mobile=async()=>{await p.setViewportSize({width:390,height:844});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=390))};
 const desk=()=>p.setViewportSize({width:1440,height:960});
 try{
  await p.goto(pathToFileURL(path.resolve(__dirname,'..','ChipRelay-研发管理.html')).href);
  await nav('复用评估');assert.deepEqual(await $('.r-counters b').allInnerTexts(),['2','1','2','0','1']);
  await shot('01-reuse');
  await $('.r-summary').screenshot({path:path.join(out,'summary.png')});
  await $('.r-table').screenshot({path:path.join(out,'rows.png')});await mobile();await shot('mobile',false);await desk();
  await $('[data-a="r-filter"][data-v="test"]').click();assert.equal(await $('.r-table tbody tr').count(),2);
  await act('r-filter');await $('.r-pages button').click();
  for(const [k,s] of [['json','复用评估'],['csv','复用待办']]){
   const [file]=await Promise.all([p.waitForEvent('download'),act('r-'+k)]);
   assert(file.suggestedFilename().includes(s));await file.saveAs(path.join(out,'demo.'+k))
  }
  await act('r-submit');await fill('reason','先补两项，再检查锁定时序');await send();
  await role('唐言');await $('#pid').selectOption('DEMO2');await act('r-inbox');await act('r-open');
  assert.equal(await $('#pid').inputValue(),'DEMO0');
  await act('r-review');await sel('decision','yes');await fill('reason','同意补测范围，不能直接沿用');await send();
  assert.match(await txt(),/建议已确认/);
  await role('周宁');await act('r-trace');await shot('02-circuit');
  await nav('变更评审');await act('decide');await sel('owner','林清');await fill('reason','唤醒锁定标志修复');await send();
  await role('林清');await act('proof');await fill('p0','CLK24-MANIFEST');await fill('p1','WAKE-24');await fill('p2','TIMING-24');await send();
  await role('唐言');await act('review');await sel('decision','pass');await fill('reason','清单已核对，执行项目复验');await send();
  await act('r-trace');assert.match(await txt(),/需复验/);await shot('03-impact');await $('article section').first().screenshot({path:path.join(out,'impact.png')});
  await nav('复用评估');assert.match(await txt(),/旧版已失效/);
  assert.equal(await $('.r-counters b').first().innerText(),'0');
  await nav('电路验收');
  for(const id of ['M1','M2']){
   await $('#c-mid').selectOption(id);await role('林清');
   await act('freeze');await fill('reason','按升级后的 IP 复验');await send();
   await role('唐言');await act('decidePlan');await sel('choice','yes');await fill('reason','核对工况及版本');await send();
   await role('林清');
   if(id==='M1'){
    await act('drillLoad');await sel('variant','old');await $('dialog footer button.prime').click();
    assert.match(await $('dialog [role=alert]').innerText(),/旧版/);await $('dialog footer [data-a=close]').click();
    for(const [variant,text] of [['unit','单位不符'],['missing','缺测'],['fail','超限']]){
     await act('drillLoad');await sel('variant',variant);await send();
     assert.match(await txt(),new RegExp(text));assert.equal(await $('[data-a="drillReview"]').count(),0)
    }
   }
   await act('drillLoad');await send();
   assert.equal(await $('[data-a="drillReview"]').count(),0);
   await role('唐言');await act('drillReview');await sel('choice','approve');await fill('reason','检查本版读数与工况');await send();
   assert.match(await txt(),/本模块工程检查通过/)
  }
  await shot('04-recheck');await nav('阶段质量');await shot('05-gate');await $('article section').nth(1).screenshot({path:path.join(out,'gate.png')});assert.match(await txt(),/缺独立批准/);
  assert.doesNotMatch((await $('section').nth(1).innerText()),/IP 变更后需复验/);
  await p.reload();await nav('电路验收');assert.match(await txt(),/本模块工程检查通过/);
  await nav('历史仿真');assert.match(await txt(),/87 \/ 135/);await shot('06-history',false);
  await role('徐晴');await nav('复用评估');assert.equal(await $('[data-a="r-submit"]').count(),0);
  await mobile();for(const tab of ['电路验收','阶段质量','变更评审','复用评估']){await nav(tab);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=390),tab)}
  assert.deepEqual(errors,[]);console.log('PASS: desktop and mobile, downloads, independent review, change, expired evidence, four error files, module and downstream retest, persistent state and remaining blockers')
 }catch(e){console.error(e.message);console.log(errors,await $('dialog [role=alert]').allInnerTexts().catch(()=>[]),(await txt().catch(()=>'' )).slice(0,780));await shot('ui-error').catch(()=>{});throw e}
 finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
