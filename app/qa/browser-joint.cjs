'use strict';
const {chromium}=require('playwright-core'),path=require('node:path'),{pathToFileURL}=require('node:url'),fs=require('node:fs'),assert=require('node:assert/strict');
const errors=[],out=process.env.RELAY_QA||'qa',file=s=>pathToFileURL(path.resolve(s)).href;
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 let p,s;
 try{
  const open=async url=>{
   const t=await b.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
   t.on('pageerror',e=>errors.push(e.message));t.on('request',r=>{if(/^http/.test(r.url()))errors.push(r.url())});
   t.setDefaultTimeout(30000);await t.goto(file(url)+(url.endsWith('ChipRelay.html')?'#hub':''));return t;
  };
  const click=(a,v='')=>p.locator('[data-act="'+a+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
  const fill=(k,value)=>p.fill('dialog [name='+k+']',value);
  const download=async(tab,fn)=>{const [d]=await Promise.all([tab.waitForEvent('download'),fn()]);return fs.readFileSync(await d.path())};
  const upload=async(tab,fn,name,buffer)=>{
   const [fc]=await Promise.all([tab.waitForEvent('filechooser'),fn()]);await fc.setFiles({name,buffer,mimeType:name.endsWith('zip')?'application/zip':'application/json'});
  };
  const screen=name=>p.screenshot({path:path.join(out,name+'.png'),fullPage:true});
  p=await open(process.env.RELAY_FILE||'ChipRelay.html');
  const done=async()=>{await p.waitForFunction(()=>!document.querySelector('dialog[open]')||document.querySelector('dialog #err')?.textContent,null,{timeout:95000});if(await p.locator('dialog[open]').count())throw Error(await p.innerText('#err'))};
  const state=async()=>p.evaluate(()=>{const w=JSON.parse(localStorage.getItem('chiprelay.workspace.v1'));return {count:w.projects.length,project:w.projects.find(x=>x.id===w.current).events.reduce((s,e)=>Relay.apply(s,e.a,e),Relay.blank())}});
  await click('native');await click('ok');await done();const first=await state();
  assert.equal(first.count,2);assert.deepEqual(first.project.mods[0].runs.map(r=>r.pass),[16,21,21]);
  await click('tab','runs');await click('runview','0');await click('cell','E9');assert.match(await p.innerText('dialog'),/netlist/);await click('cancel');
  await click('tab','runs');await click('runview','2');await screen('native-matrix');
  const root=process.env.RELAY_NATIVE_BUILD||'.',record=JSON.parse(fs.readFileSync(path.join(root,'examples/native-run.json'))),bad=structuredClone(record);
  bad.history[2].result.cases[0].gain_db+=1;await click('native');
  const send=x=>upload(p,()=>click('nativefile'),'measured.json',Buffer.from(JSON.stringify(x)));
  await send(bad);await p.waitForFunction(()=>document.querySelector('#err').textContent.includes('摘要'));assert.equal((await state()).count,2);
  await send(record);await done();assert.equal((await state()).count,3);
  assert.deepEqual((await state()).project.mods[0].runs.map(r=>r.pass),[16,21,21]);
  for(const width of [320,390,768,1440]){await p.setViewportSize({width,height:970});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)}
  console.log('PASS native matrix, source trace, digest rejection, atomic import, mobile');
  if(process.argv.includes('--joint')){
   const wf=fs.readFileSync(path.join(root,'examples/AMP-joint.json'));
   await click('create');await fill('name','联合调参');await fill('goal','优化重载带宽');await click('ok');
   await click('add');await upload(p,()=>click('flowdraft'),'flow.json',wf);
   await p.waitForFunction(()=>document.querySelectorAll('.metric').length===7);
   await click('ok');await click('tab','orders');await click('dispatch');await upload(p,()=>click('chooseflow'),'flow.json',wf);await p.waitForSelector('#flowStatus .notice');
   await fill('revision','A1');await fill('body','联合改参基线');await p.check('[name=verified]');await download(p,()=>click('ok'));await done();
   const run=async()=>{await click('localrun');await click('startlocal');await done()};
   await run();await click('tab','decision');await click('manualtrial');
   await p.selectOption('[name=parameter]','w_um');await p.selectOption('[name=value]','8');
   await p.click('#jointForm summary');await p.selectOption('[name=joint_cc_pf]','2');
   await p.selectOption('[name=target]','E6');await fill('estimate','20');await fill('hypothesis','降低补偿以提高重载交越频率');await fill('risk','核对相位裕度和过冲');
   await click('ok');await p.waitForSelector('[name=verified]');assert.match(await p.innerText('dialog'),/联合实验/);
   await p.check('[name=verified]');await click('ok');await done();await run();
   const m=(await state()).project.mods[0],j=m.orders.at(-1);
   assert.deepEqual(j.decision.next,{w_um:8,ib_ua:12,cc_pf:2});assert.ok(j.result.score);assert.equal(m.runs.length,2);
   await screen('joint');console.log('PASS joint sizing, browser ngspice 24 analyses and preserved baseline',j.result.score.measured);
  }
  assert.deepEqual(errors,[]);
 }catch(e){console.error(e,errors);if(p)console.error((await p.innerText('body')).slice(-600));process.exitCode=1}finally{await b.close()}
})();
