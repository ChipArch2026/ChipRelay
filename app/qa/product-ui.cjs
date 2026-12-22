'use strict';
const {chromium}=require('playwright-core'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
async function main(){
 const out=process.env.CR_QA,dir=path.resolve(__dirname,'..'),entry=pathToFileURL(path.join(dir,'ChipRelay-研发管理.html')).href;
 const br=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const p=await br.newPage({viewport:{width:1440,height:950}}),errors=[],requests=[];
 p.setDefaultTimeout(5900);
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
 const el=s=>p.locator(s),click=(a,v)=>el('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
 const has=async(s,r)=>assert.match(await el(s).first().innerText(),r);
 const role=v=>el('#actor').selectOption(v),input=n=>el('#box [name="'+n+'"]');
 const snap=async n=>{
  await p.waitForTimeout(100);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),n+' overflow');
  if(out)await p.screenshot({path:path.join(out,n+'.png'),animations:'disabled',style:'#toast{visibility:hidden}'})
 };
 const ok=async()=>{await el('#box footer .prime').click();await el('#box').waitFor({state:'hidden'})};
 const back=async t=>{await click('adc-home');await click('adc-step',t);assert.equal(await el('#pid').inputValue(),'DEMO0')};
 const dump=async()=>{const [download]=await Promise.all([p.waitForEvent('download'),click('pr-export')]);return JSON.parse(fs.readFileSync(await download.path(),'utf8'))};
 try{
  await p.goto(entry+'#adc');await click('adc-step','产品规格');await has('.pr-head',/还缺 8 项/);
  const report=await dump();assert.equal(report.project,'DEMO0');assert.equal(report.requirements.length,6);
  assert.equal(report.tasks.length,9);assert.equal(report.tasks.filter(t=>t.condition.includes('125')).length,8);
  assert.equal(report.tasks.filter(t=>t.reason.includes('超限')).length,1);
  console.log('Initial',await el('.pr-head').innerText());
  await el('.pr-line>summary').first().click();await has('.pr-line',/125°C/);
  for(const width of [320,390,1440]){await p.setViewportSize({width,height:950});await snap('product-'+width)}
  await click('pr-task');await has('#box',/依据/);await p.keyboard.press('Escape');
  await click('pr-edit','PR001');await input('limit').fill('27');await input('source').fill('工业采集 V2.1 §3.1');await input('reason').fill('核查版本更新');await ok();
  await has('.pr-line',/待独立审核/);assert.equal(await el('[data-a=pr-review]').count(),0);
  await role('唐言');await el('.pr-line>summary').first().click();await click('pr-review');await input('decision').selectOption('yes');await input('reason').fill('核对产品规格和测量口径');await ok();
  const updated=await dump();assert.equal(updated.history[0].versions.length,2);assert.equal(updated.history[0].versions[1].reviewer,'唐言');
  await role('周宁');await back('AI 技术评审');await has('.tr-page',/10\.2/);await has('.tr-page',/PR001|产品规格/);await snap('product-review');
  await back('接口协同');await click('if-edit');await click('if-fill');await has('.if-preview',/13 项数值符合/);await p.keyboard.press('Escape');
  await back('芯片预算');await click('budget-trace','M4');await has('.readout',/5400/);await click('drillLoad');await input('variant').selectOption('reduced');await ok();
  await role('唐言');await click('drillReview');await input('choice').selectOption('approve');await input('reason').fill('独立核对改版后三工况');await ok();
  await back('芯片预算');await has('.cb-kpis',/9\.1/);await has('.cb-kpis',/SS · 85/);await back('产品规格');
  assert.equal((await dump()).tasks.filter(t=>t.condition.includes('125')).length,8);
  await back('AI 技术评审');await has('.tr-page',/产品规格/);assert.doesNotMatch(await el('.tr-page').innerText(),/10\.2 mW/);
  await role('周宁');await back('AI 设计助手');await el('#sk-choice').waitFor();
  await has('.pr-advice',/PR001|PR002/);
  const opt=el('#sk-choice option').filter({hasText:'一代采集'});
  await el('#sk-choice').selectOption(await opt.getAttribute('value'));await click('sk-bind');await ok();await click('sk-run');await el('.sk-res').waitFor();
  await role('唐言');await click('sk-history');await el('.sk-hist summary').first().click();await click('sk-rate');await input('outcome').selectOption('wrong');
  for(const [key,val] of Object.entries({process:'演练工艺',topology:'采集时钟',reference:'波形 W5',reason:'快角结论不能替代慢角判定'}))await input(key).fill(val);
  await ok();await click('sk-history');await el('.sk-hist summary').first().click();await has('.pr-history',/建议有误/);await snap('product-feedback');await p.keyboard.press('Escape');
  await el('.dw-nav button').first().click();
  for(const user of ['徐晴','林清','周宁','唐言']){await role(user);await el('.pr-summary').waitFor();await snap('work-'+user)}
  await el('.pr-summary button').click();await has('.pr-head',/必要读数/);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS product coverage, JSON, revision and review, one project, correction 10.2 to 9.1, distinct missing cases, method feedback, 4 roles, 320/390/1440, offline')
 }catch(e){console.error(errors,await el('#box [role=alert]').allTextContents(),(await el('body').innerText()).slice(0,550));throw e}finally{await br.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
