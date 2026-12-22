'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const root=path.resolve(process.env.RELAY_NATIVE_BUILD||'.'),out=process.env.RELAY_QA||'qa';
const file=s=>pathToFileURL(path.join(root,s)).href;
(async()=>{
 const br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const p=await br.newPage({viewport:{width:1440,height:980},acceptDownloads:true});p.setDefaultTimeout(24000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 const dl=async id=>{const [d]=await Promise.all([p.waitForEvent('download'),p.click(id)]);return fs.readFileSync(await d.path())};
 try{
  await p.goto(file('工艺与版图验证.html'));await p.waitForSelector('#matrix button');
  assert.equal(await p.innerText('#error'),'');
  assert.equal(await p.locator('#layers button').count(),9);
  await p.screenshot({path:path.join(out,'process.png'),fullPage:true});
  await p.click('[data-key=ib14]');assert.match(await p.innerText('#budget'),/超过教学优化/);await p.click('[data-i="8"]');assert.match(await p.innerText('#metrics'),/64\.2606/);
  await p.click('[data-key=base]');assert.match(await p.innerText('#metrics'),/44\.3067/);assert.equal(await p.locator('#plot polyline').count(),2);
  await p.click('[data-key=r68]');assert.equal(await p.locator('#matrix button').count(),15);assert.match(await p.innerText('#counts'),/12 通过/);
  assert.match(await p.innerText('#metrics'),/68\.6427/);
  await p.selectOption('#worst','error_pct');await p.locator('#jump button').last().click();assert.match(await p.innerText('#name'),/SS .*5 pF/);
  await p.locator('#compareBody button[data-plan=r68]').first().click();assert.match(await p.innerText('#name'),/16 pF/);
  await p.check('#failed');assert.equal(await p.locator('#matrix button').count(),5);
  await p.locator('#matrix button').nth(2).click();assert.match(await p.innerText('#name'),/SS .*5 pF/);
  const csv=(await dl('#csv')).toString();assert.equal(csv.split('\n').length,31);
  assert.deepEqual(await dl('#download'),fs.readFileSync(path.join(root,'process/reference/layout.gds')));
  const canvas=()=>p.locator('canvas').evaluate(c=>c.toDataURL());const original=await canvas();
  await p.click('#plus');assert.notEqual(await canvas(),original);await p.click('#reset');assert.equal(await canvas(),original);
  const layer=p.locator('#layers button').nth(4);await layer.click();assert.notEqual(await canvas(),original);await layer.click();
  await p.click('[data-key=mm68]');assert.match(await p.innerText('#stats'),/样本标准差/);assert.equal(await p.locator('#matrix button').count(),3);
  const files=names=>names.map(id=>path.join(root,'process/data',id,'summary.json'));
  await p.setInputFiles('#file',files(['base-pre','base-post']));await p.waitForSelector('[data-key=ext].on');assert.match(await p.innerText('#metrics'),/44\.3067/);
  await p.setInputFiles('#file',files(['r68-pre','base-post']));await p.waitForFunction(()=>document.querySelector('#error').textContent.includes('不同'));
  assert.match(await p.innerText('#metrics'),/44\.3067/);
  await p.click('[data-key=r68]');
  for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:950});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
   if(width===390)await p.screenshot({path:path.join(out,'process-mobile.png'),fullPage:true})
  }
  await p.click('#generate summary');await p.selectOption('#mode','full');assert.match(await p.innerText('#estimate'),/540/);
  await p.selectOption('#mode','mm');await p.fill('#n','11');await p.selectOption('#system','wsl');
  await p.fill('#distro','oops & invalid');assert.ok(await p.locator('#copy').isDisabled());
  await p.fill('#distro','Test-WSL');assert.match(await p.innerText('#command'),/--samples 11 --wsl Test-WSL/);
  await p.goto(file('多工况验证.html'));await p.waitForSelector('.heat button');
  for(const [btn,value] of [['#aiSample','7.92917'],['#warmSample','9.01093']]){
   await p.click(btn);await p.waitForSelector(btn+'.picked');assert.ok((await p.innerText('#view')).includes(value));
   assert.equal(JSON.parse(await dl('#json')).control.count,3)
  }
  await p.goto(file('ChipRelay.html')+'#hub');await p.click('[data-act=native]');
  assert.equal(await p.locator('a[href="工艺与版图验证.html"]').count(),1);
  assert.deepEqual(errors,[]);console.log('PASS process viewer, GDS, waveforms, filters, imports, CSV, responsive and AI archives')
 }finally{await br.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
