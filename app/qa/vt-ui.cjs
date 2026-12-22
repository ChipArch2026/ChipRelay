'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const root=path.resolve(process.env.RELAY_NATIVE_BUILD||'.'),out=process.env.RELAY_QA||'qa';
const file=s=>pathToFileURL(path.join(root,s)).href;
(async()=>{
 const br=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const p=await br.newPage({viewport:{width:1440,height:980},acceptDownloads:true});p.setDefaultTimeout(18000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 const dl=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),p.click(id)]);return fs.readFileSync(await d.path(),'utf8')};
 try{
  await p.goto(file('多工况验证.html'));await p.waitForSelector('.heat button');
  assert.equal(await p.locator('.heat button').count(),9);assert.match(await p.innerText('#view'),/8.95517/);
  assert.match(await p.innerText('.layout'),/1.62 V · 85 °C · 16 pF/);
  await p.screenshot({path:path.join(out,'vt.png'),fullPage:true});
  await p.click('[data-id=r01]');await p.selectOption('#metric','power_uw');assert.ok(await p.locator('.heat .fail').count()>0);
  await p.selectOption('#load','8');await p.locator('.heat button').first().click();assert.match(await p.innerText('.layout section:last-child'),/1.62 V · -40 °C · 8 pF/);
  await p.click('#ng');await p.waitForFunction(()=>document.querySelector('#origin').textContent.includes('ngspice'));assert.match(await p.innerText('#view'),/9.01093/);
  const data=await dl('#json');assert.equal(JSON.parse(data).history.length,3);
  assert.equal((await dl('#csv')).split('\n').length,568);
  const invalid=JSON.parse(data);invalid.history[1].result.groups[0].cases[0].gain_db=0;
  await p.setInputFiles('#file',{name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});
  await p.waitForFunction(()=>document.querySelector('#error').innerText.includes('摘要'));
  await p.click('#sample');await p.waitForFunction(()=>document.querySelector('#origin').innerText.includes('Spectre'));
  for(const width of [320,390,768,1440]){await p.setViewportSize({width,height:950});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)}
  if(process.argv.includes('--live')){
   await p.click('#run summary');await p.click('#start');
   await p.waitForFunction(()=>document.querySelector('#progress').innerText.includes('已复算')||document.querySelector('#error').innerText,null,{timeout:125000});
   assert.equal(await p.innerText('#error'),'');assert.match(await p.innerText('#view'),/189\/189/);
   assert.equal(JSON.parse(await dl('#json')).history.length,1);
  }
  await p.goto(file('ChipRelay.html')+'#hub');await p.click('[data-act=native]');await p.click('[data-act=vtsample]');
  await p.waitForFunction(()=>document.querySelector('h1').innerText.includes('多工况验证'));
  assert.match(await p.innerText('body'),/189 \/ 189/);
  await p.click('[data-act=native]');const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.click('[data-act=nativefile]')]);await fc.setFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(data)});
  await p.waitForSelector('dialog',{state:'hidden'});assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('chiprelay.workspace.v1')).projects.length),3);
  assert.deepEqual(errors,[]);console.log('PASS two engines, nine bins and loads, data checks, JSON, 567 CSV rows, matrix import and responsive offline page')
 }catch(e){console.error(e,errors,(await p.innerText('body')).slice(-700));process.exitCode=1}finally{await br.close()}
})();
