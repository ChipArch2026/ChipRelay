'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const C=require('../core'),data=require('../examples/full/review.json');
(async()=>{
 const raw=fs.readFileSync(path.resolve(__dirname,'../examples/full/checks.csv'),'utf8'),round=C.rounds(raw)[0];
 const spec=C.chipDraft(raw,round),m={id:'M1',v:1,plan:{...spec,deps:[]}};
 const r=C.grade({id:'p',mods:[m]},m,raw,round);
 assert.equal(spec.cases.length,270);assert.equal(r.total,1890);
 assert.equal(r.total-r.pass,Object.values(data.totals).flatMap(t=>Object.values(t.failed)).reduce((a,b)=>a+b,0));
 const br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const p=await br.newPage({viewport:{width:1440,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(pathToFileURL(path.resolve(__dirname,'../全工况前后仿.html')).href);
  assert.equal(await p.locator('[data-point]').count(),45);assert.equal(await p.locator('#detail tbody tr').count(),135);
  await p.locator('[data-worst]').first().click();assert.equal(await p.locator('#detail tbody tr').count(),1);
  await p.locator('[data-point]').first().click();assert.equal(await p.locator('#detail tbody tr').count(),3);
  await p.click('#reset');await p.check('#failed');
  assert.equal(await p.locator('#detail tbody tr').count(),135-data.totals.pre.hard);
  for(const width of [360,768,1440]){await p.setViewportSize({width,height:900});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)}
  assert.deepEqual(errors,[]);console.log('PASS 270 cases, 1890 checks, worst case links, condition filters, mobile and desktop')
 }finally{await br.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
