'use strict';
// Local UI regression. After the test service commits, drop its first reply at the test browser.
const {chromium}=require('playwright-core'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),start=require('../server.cjs'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-browser-receipts-'));
async function inspectReport(browser,file){
 const p=await browser.newPage({viewport:{width:1360,height:940}}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
 await p.goto(pathToFileURL(path.resolve(file)).href);
 await p.waitForSelector('#selected');
 const output=process.env.CR_QA||os.tmpdir();
 for(const width of [1360,390]){
  await p.setViewportSize({width,height:940});
  await p.locator('#wave').focus();await p.keyboard.press('End');
  assert.equal(await p.locator('#wave').evaluate(e=>e.value),await p.locator('#wave').getAttribute('max'));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.evaluate(()=>scrollTo(0,0));
  await p.screenshot({path:path.join(output,'scale-'+width+'.png'),fullPage:true});
  await p.locator('#wave').focus();await p.keyboard.press('Home');
  assert.match(await p.locator('#selected').innerText(),/第 1 轮/);
  await p.locator('#slow').click();
  const chosen=await p.locator('#selected').innerText();
  assert((await p.locator('#slow').innerText()).includes(chosen.split('·')[0].trim()));
  await p.locator('#opSort').selectOption('p95');
  const times=await p.locator('#ops td:nth-child(4)').evaluateAll(es=>es.map(e=>Number(e.innerText.replaceAll(',',''))));
  assert(times.length>0&&times.every((n,i)=>Number.isFinite(n)&&(!i||times[i-1]>=n)));
  assert.equal(await p.locator('#project tr').count(),10);
  assert.match(await p.locator('#boundary').innerText(),/单机/);
  if(await p.locator('#segments').isVisible()){
   assert.match(await p.locator('#stats').innerText(),/2 次受控断连/);
   assert.match(await p.locator('#facts').innerText(),/提交前中断/);
   assert.match(await p.locator('#facts').innerText(),/提交后丢失回包/);
   assert(await p.locator('#hours tr').count()>0)
  }
 }
 assert.deepEqual(errors,[]);await p.close();console.log('PASS interactive report | 1360 and 390, timeline, operations and projects')
}
async function main(){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 let server;
 try{
  if(process.argv[2])return await inspectReport(browser,process.argv[2]);
  const init=await new Promise(ok=>{server=start({port:0,dir,sosConfig:null,onReady:ok})});
  let sid='';
  async function api(op,data={}){
   const r=await fetch(init.url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...data})});
   assert.equal(r.status,200);return r.json()
  }
  sid=(await api('register',{name:'lead',password:crypto.randomUUID(),code:init.setup})).sid;
  await api('apply',{pid:'R1',version:0,a:{kind:'create',pid:'R1',name:'回执测试',goal:'计划回读'}});
  const p=await browser.newPage(),errors=[],posts=[],replies=[];
  p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(key=>sessionStorage.setItem('relay',key),sid);
  await p.route('**/api',async route=>{
   const body=route.request().postDataJSON();if(body.op!=='manage')return route.continue();
   posts.push(body);
   const answer=await route.fetch();replies.push(await answer.json());
   if(posts.length===1)return route.abort('connectionreset');
   return route.fulfill({response:answer})
  });
  await p.goto(init.url);await require('./navigate.cjs')(p,'项目计划');await p.locator('[data-a=profile]').first().click();
  for(const [k,v] of Object.entries({line:'低功耗系统',team:'电路组',scope:'核对唤醒时序'}))await p.locator('#box [name='+k+']').fill(v);
  await p.locator('#box footer .prime').click();await p.locator('#box').waitFor({state:'hidden'});
  const q=(await api('portfolio')).projects[0];assert.equal(q.state.rev,1);assert.equal(q.state.audit.length,1);
  assert.equal(posts.length,2);assert.deepEqual(posts[0],posts[1]);assert.equal(replies[0].replayed,false);assert.equal(replies[1].replayed,true);
  await p.locator('[data-a=profile]').first().click();await p.locator('#box [name=reason]').fill('未变更');
  await p.locator('#box footer .prime').click();await p.locator('#box [role=alert]').getByText(/没有变化/).waitFor();
  assert.equal(posts.length,3);assert.notEqual(posts[2].request,posts[1].request);assert.deepEqual(errors,[]);
  console.log('PASS browser committed write with dropped reply | single retry, one event, no retry after validation error')
 }finally{
  await browser.close();if(server?.listening)await new Promise(ok=>{server.close(ok);server.closeAllConnections()})
 }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
