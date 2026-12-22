'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-study-ui-')),password=crypto.randomUUID();
const pid='teamStudy',errors=[];let server,browser;
async function test(){
 const {url,setup}=await new Promise(ok=>{server=require('../server.cjs')({dir,port:0,onReady:ok})});
 const ask=async(op,sid,data={})=>{
  const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,pid,...data})});
  assert.equal(r.status,200,op);return r.json()
 };
 const team=await ask('register','',{name:'A',password,code:setup});
 for(const name of ['B','C'])await ask('register','',{name,password,code:(await ask('invite',team.sid)).code});
 await ask('apply',team.sid,{version:0,a:{kind:'create',pid,name:'实验交接',goal:'核实进度恢复与归档'}});
 await ask('grant',team.sid,{revision:1,changes:[{name:'B',role:'editor'},{name:'C',role:'reviewer'}]});
 browser=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const login=async name=>{
  const p=await browser.newPage({viewport:{width:1200,height:900}});p.setDefaultTimeout(30000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url+'/design');await p.fill('.login [name=name]',name);await p.fill('.login [name=password]',password);await p.click('.login button.primary');
  await p.click('[data-act=study]');await p.waitForFunction(()=>document.querySelector('#stInfo')?.textContent);
  return p
 };
 const a=await login('A');
 await a.click('#stForm summary');await a.fill('[data-field="rounds"]','2');await a.click('#stCheck');await a.click('#stForm summary');
 await a.click('#stStart');await a.waitForFunction(()=>document.querySelector('#stStart').textContent==='已完成'||document.querySelector('#stError').textContent,null,{timeout:90000});
 assert.equal(await a.innerText('#stError'),'');assert.equal(await a.locator('#stTo option').count(),1);
 await a.click('#stShare');await a.waitForFunction(()=>document.querySelector('#stNotice').textContent.includes('B'));
 await a.close();
 const b=await login('B');await b.click('#stSync');await b.click('#stInbox button');await b.waitForSelector('#stPublish',{state:'visible'});
 assert.match(await b.innerText('#stState'),/4\/4/);await b.fill('#stReason','复核 A 的两轮 RC 数据');await b.click('#stSave');
 await b.waitForSelector('#modal',{state:'hidden'});await b.close();
 const c=await login('C');assert(await c.isDisabled('#stStart'));assert(await c.isHidden('#stCollab'));await c.click('[data-record]');
 await c.waitForFunction(()=>document.querySelector('#stState').textContent.includes('历史记录'));assert(await c.isHidden('#stPublish'));
 await c.locator('[data-log]').first().click();assert.match(await c.innerText('#stRaw'),/No\. of Data Rows/);
 assert.deepEqual(errors,[]);console.log('PASS live team UI: 3 accounts, 4 simulations, handoff, archive and read-only inspection')
}
test().catch(e=>{console.error(errors,e);process.exitCode=1}).finally(async()=>{
 if(browser)await browser.close();
 if(server)await new Promise(r=>{server.close(r);server.closeAllConnections()});
 for(const file of ['relay.sqlite','relay.sqlite-wal','relay.sqlite-shm']){
  const f=path.join(dir,file);if(fs.existsSync(f))fs.unlinkSync(f)
 }
 fs.rmdirSync(dir)
})
