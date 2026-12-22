'use strict';
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),start=require('../server.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'chip-budget-browser-')),out=process.env.CR_QA||tmp;
const file=pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href;
let server,url,browser,page;
const errors=[];
const click=(a,v)=>a==='nav'?require('./navigate.cjs')(page,v):page.locator('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
const has=async(sel,text)=>assert((await page.locator(sel).innerText()).includes(text),sel+' missing '+text+': '+(await page.locator(sel).innerText()).slice(0,400));
const fill=(name,s)=>page.locator('#box [name="'+name+'"]').fill(s);
const submit=async()=>{await page.locator('#box footer button.prime').click();await page.locator('#box').waitFor({state:'hidden'})};
const role=async name=>{await page.selectOption('#actor',name);await page.locator('#actor').waitFor()};
const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflows');
async function shot(n){await noOverflow();await page.screenshot({path:path.join(out,n+'.png'),fullPage:true})}
async function main(){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 browser=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 page=await browser.newPage({viewport:{width:1360,height:985},acceptDownloads:true});
 page.setDefaultTimeout(5500);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(file);assert.equal(await page.locator('#pid option').count(),0);
 await click('nav','芯片预算');assert.equal(await page.locator('#pid option').count(),5);await click('budget-demo');
 await page.locator('.cb-note').waitFor();await page.goto(file+'#budget-demo');await page.reload();
 await has('.cb-kpis','10.2');await has('.cb-note','整片超限 0.2 mW');await has('.cb-page','5400 µW');
 await shot('budget-1360');await page.setViewportSize({width:390,height:844});await shot('budget-390');
 await click('budget-select','B002');await has('.cb-note','预算核对通过');await has('.cb-page','独立噪声');
 await click('budget-select','B001');await click('budget-case','TT · 25 °C · 1.80 V');await has('.cb-page','4100 µW');
 await page.setViewportSize({width:1360,height:985});
 const [dl]=await Promise.all([page.waitForEvent('download'),click('budget-export')]);
 const report=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));assert.equal(report.budget.id,'B001');assert(report.offline);assert.equal(report.evaluation.parts[1].peak.raw,5400);
 await click('budget-trace','M2');await has('h1','电路验收');await has('.readout','4100');await click('nav','首页');await has('article','芯片预算风险');
 await page.locator('[data-a=budget-jump][data-v*="BUDGET_RC"]').first().click();await has('h1','芯片预算');await click('budget-trace','M2');await has('.readout','5400');await click('drillLoad');
 await page.selectOption('#box [name=variant]','reduced');await submit();await role('唐言');await click('drillReview');
 await page.selectOption('#box [name=choice]','approve');await fill('reason','独立确认改版三工况');await submit();
 await click('nav','芯片预算');await has('.cb-note','预算核对通过');await has('.cb-kpis','9.1');await has('.cb-kpis','SS · 85');await shot('budget-rechecked');
 await role('徐晴');assert.equal(await page.locator('[data-a=budget-edit],[data-a=budget-new]').count(),0);
 await role('周宁');await click('budget-edit');await click('budget-auto');await has('.cb-preview','预留 0.5');
 await fill('cap0','3.6');await fill('cap1','4.5');await fill('cap2','1.5');await fill('reason','前端小幅增加额度');await has('.cb-preview','模拟前端、转换核心');
 await submit();await has('.cb-page','待独立复核');await role('唐言');await click('budget-review');
 await page.selectOption('#box [name=choice]','approve');await fill('reason','核对变更范围');await submit();
 await has('.cb-page','等待复验');await has('.cb-page','V2');await has('.cb-page','V1');await shot('budget-impact');
 await click('nav','阶段质量');await has('article','预算变更后需复验');await click('budget-select','B002');await has('h1','芯片预算');
 await page.reload();await has('.cb-page','V2');await has('.cb-page','待本版复验');
 const shortcut=path.resolve(__dirname,'../芯片预算演练.html');
 if(fs.existsSync(shortcut)){await page.goto(pathToFileURL(shortcut).href);await page.locator('.cb-kpis').waitFor();await has('h1','芯片预算')}
 const setup=await new Promise(ok=>{server=start({port:0,dir:tmp,onReady:x=>{url=x.url;ok(x.setup)}})});
 let sid='';
 async function send(op,body={}){
  const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...body})});
  const x=await r.json();assert.equal(r.status,200,x.error);return x
 }
 sid=(await send('register',{name:'ownerQA',code:setup,password:randomUUID()})).sid;
 const pid='browserqa';
 await send('apply',{pid,version:0,a:{kind:'create',pid,name:'QA',goal:'预算测试'}});
 await send('apply',{pid,version:1,a:{kind:'plan',plan:{name:'AFE',owner:'ownerQA',basis:'平均值',deps:[],cases:['TT'],metrics:[{key:'power',unit:'mW',op:'<=',limit:4}]}}});
 const p=(await send('portfolio')).projects[0];
 await send('manage',{pid,stamps:[[pid,p.version,p.revision,p.state.rev]],action:{kind:'profile',stage:1,line:'AFE',team:'QA',lead:'ownerQA',due:'2027-01-01',scope:'电路预算'}});
 await page.addInitScript(x=>{if(location.protocol==='http:')sessionStorage.setItem('relay',x)},sid);
 await page.goto(url+'/#budget-'+pid);await click('budget-new');
 await fill('name','总功耗');await fill('source','S1 §1');await fill('conditions','TT');await fill('limit','5');
 await page.selectOption('#box [name=key0]','power');await click('budget-auto');await fill('rationale','含余量');await fill('reason','团队初版');await submit();
 await has('.cb-page','待独立复核');assert.equal(await page.locator('[data-a=budget-demo]').count(),0);
 await page.reload();await has('.cb-kpis','4.75');await has('.cb-page','缺证据');
 assert.deepEqual(errors,[]);console.log('PASS chip budget browser | offline + HTTP, 1360/390, measurements, revision, roles, backup JSON, navigation, refresh')
}
main().catch(async e=>{console.error(e,errors);if(page){console.error((await page.locator('body').innerText()).slice(-1100));await page.screenshot({path:path.join(out,'budget-failure.png')})}process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{force:true,recursive:true})});
