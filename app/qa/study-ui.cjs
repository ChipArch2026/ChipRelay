'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{chromium}=require('playwright-core'),{pathToFileURL}=require('url');
const out=process.env.RELAY_QA||'qa',root=path.resolve(process.env.RELAY_NATIVE_BUILD||'.');
(async()=>{
 const br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const p=await br.newPage({viewport:{width:1360,height:940},acceptDownloads:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(18000);
 const go=async()=>{await p.goto(pathToFileURL(path.join(root,'ChipRelay.html')).href+'#hub');await p.click('[data-act=study]')};
 try{
  await go();
  await p.click('#stForm summary');
  await p.fill('[data-field="rounds"]','7');assert(await p.isDisabled('#stStart'));await p.click('#stCheck');
  assert.match(await p.innerText('#stError'),/轮数/);
  await p.fill('[data-field="rounds"]','5');await p.click('#stCheck');assert.equal(await p.innerText('#stError'),'');
  await p.click('#stForm summary');
  for(const key of ['rc','divider','amp']){
   await p.selectOption('#stPreset',key);await p.click('#stLoad');
   if(key==='amp'&&!process.argv.includes('--wide')){
    await p.click('#stEdit summary');
    const spec=JSON.parse(await p.inputValue('#stSpec'));spec.conditions={vdd:[1.8],temp_c:[27],cl_pf:[5,8,16]};spec.rounds=2;
    await p.fill('#stSpec',JSON.stringify(spec));await p.click('#stCheck');await p.click('#stEdit summary')
   }
   await p.click('#stStart');
   await p.waitForFunction(()=>document.querySelector('#stError').textContent||document.querySelector('#stStart').textContent==='已完成',null,{timeout:240000});
   const err=await p.innerText('#stError');assert.equal(err,'',key+' '+err);
   console.log(key,await p.innerText('#stState'));
   await p.locator('[data-log]').first().click();assert.match(await p.innerText('#stRaw'),/No\. of Data Rows/i);
   await p.locator('[data-round]').first().click();
   const [file]=await Promise.all([p.waitForEvent('download'),p.click('#stExport')]);
   const data=JSON.parse(fs.readFileSync(await file.path(),'utf8'));
   if(key!=='amp'||process.argv.includes('--wide'))fs.writeFileSync(path.join(out,'study-'+key+'-run.json'),JSON.stringify(data));
   if(key==='rc'){
    assert.equal(data.rounds.length,5);await p.screenshot({path:path.join(out,'study.png')});
    await p.setViewportSize({width:390,height:900});
    console.log('mobile width',await p.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('#modal .body').scrollWidth,document.querySelector('#modal .body').clientWidth]));
    await p.setViewportSize({width:1360,height:940})
   }
  }
  await p.fill('#stReason','比较最差交越频率并保留全部失败项');
  await p.click('#stSave');await p.waitForSelector('#modal',{state:'hidden'});await p.reload();
  await p.click('[data-act=study]');await p.click('[data-record="0"]');
  await p.waitForFunction(()=>document.querySelector('#stState').textContent.includes('历史记录'));
  assert.deepEqual(errors,[]);console.log('PASS study UI / archive replay')
 }catch(e){console.error(errors,await p.locator('#modal').innerText({timeout:1000}).catch(()=>''));throw e}finally{await br.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
