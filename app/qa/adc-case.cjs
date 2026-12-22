'use strict';
const {chromium}=require('playwright-core'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
async function main(){
 const out=process.env.CR_QA,dir=path.resolve(__dirname,'..');
 const br=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const p=await br.newPage({viewport:{width:1440,height:960}}),errors=[],requests=[];
 p.setDefaultTimeout(11000);
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
 const el=s=>p.locator(s),snap=async n=>{
  await p.waitForTimeout(130);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),n+' overflow');
  if(n==='case-products')for(const product of ['12 位通用数据采集芯片','14 位高精度数据采集芯片','低功耗传感器接口芯片','多通道电源管理芯片','低功耗时钟芯片'])assert((await el('article').innerText()).includes(product),product);
  if(out)await p.screenshot({path:path.join(out,n+'.png'),fullPage:true,animations:'disabled',style:'#toast{visibility:hidden}'})
 };
 const pick=async v=>{await el('[data-a=adc-step][data-v="'+v+'"]').first().click();await p.waitForTimeout(120)};
 const back=async()=>{await el('[data-a=adc-home]').first().click();await el('.adc-spec').waitFor()};
 try{
  await p.goto(process.env.CR_BUNDLE_CHECK==='1'?pathToFileURL(path.join(dir,'两代采集芯片演练.html')).href:pathToFileURL(path.join(dir,'ChipRelay-研发管理.html')).href+'#adc');
  await el('.adc-story').waitFor();
  assert.equal(await el('.dw-nav button').count(),4);assert.match(await el('.adc-story').innerText(),/3 个产品仍引用/);
  for(const width of [390,320,1440]){await p.setViewportSize({width,height:960});await snap('case-'+width)}
  for(const [t,s,reg] of [
   ['设计项目','products',/低功耗时钟芯片/],['复用评估','reuse',/新限值超限/],['IP 资产','ip',/CLKGEN/],['变更评审','change',/ECO-024/],
   ['电路验收','clock',/锁定周期/],['阶段质量','quality',/未关闭|未结|复核/],['设计知识库','library',/锁定计数/],['Skill','skill',/一代采集/],
   ['硅后验证','sample',/79\.5/],['跨项目调度','staff',/140/],['芯片预算','power',/10\.2/],['接口协同','pin',/EN_SAMPLE/]]){
    await pick(t);console.log('case',t);await p.waitForTimeout(180);assert.match(await el('article').innerText(),reg);
    await snap('case-'+s);await back();
    if(t==='芯片预算')assert.match(await el('.adc-story').innerText(),/10\.2 mW/)
  }
  await pick('AI 设计助手');await el('#sk-choice').waitFor();
  const opt=el('#sk-choice option').filter({hasText:'一代采集'});assert.equal(await opt.count(),1);
  await el('#sk-choice').selectOption(await opt.getAttribute('value'));await el('[data-a=sk-bind]').click();await el('#box footer .prime').click();
  await el('[data-a=sk-run]').click();await el('.sk-res').waitFor();assert.match(await el('.sk-res').innerText(),/超限 1/);
  await snap('case-result');await back();await el('.dw-nav button').nth(1).click();await back();await el('.adc-story').waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS two generations, five products, 3 IP users, role priorities, measurement, budget readback, skill authorization and runs, 320/390/1440, no network')
 }catch(e){console.error(errors,(await el('body').innerText()).slice(0,1000));throw e}finally{await br.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
