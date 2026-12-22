'use strict';
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),start=require('../server.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'interface-browser-')),out=process.env.CR_QA||tmp;
const file=pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href;
let server,url,browser,page;
const errors=[];
const click=(a,v)=>a==='nav'?require('./navigate.cjs')(page,v):page.locator('[data-a="'+a+'"]'+(v?'[data-v="'+v+'"]':'')).first().click();
const has=async(sel,text)=>assert((await page.locator(sel).innerText()).includes(text),sel+' missing '+text+': '+(await page.locator(sel).innerText()).slice(0,400));
const fill=(name,s)=>page.locator('#box [name="'+name+'"]').fill(s);
const submit=async()=>{await page.locator('#box footer button.prime').click();await page.locator('#box').waitFor({state:'hidden'})};
const role=async name=>{await page.selectOption('#actor',name);await page.locator('#actor').waitFor()};
const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflows');
async function shot(n){await noOverflow();await page.screenshot({path:path.join(out,n+'.png'),fullPage:true,style:"#toast{visibility:hidden}"})}
async function main(){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 browser=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 page=await browser.newPage({viewport:{width:1360,height:985},acceptDownloads:true});
 page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(file);await click('nav','接口协同');await click('if-demo');
 await page.locator('.if-route').waitFor();await page.goto(file+'#interface-demo');await page.reload();
 await has('.if-page','3 项冲突或缺参');await has('.if-page','-0.02 V');await has('.if-page','-0.2 pF');await has('.if-page','-3 µs');
 await shot('link-1360');await page.setViewportSize({width:390,height:844});await shot('link-390');
 await click('if-filter');assert.equal(await page.locator('.if-check').count(),13);await click('if-filter');
 await click('if-trace');await has('h1','电路验收');await has('.readout','1120');
 await click('nav','首页');await has('article','跨模块接口风险');await page.locator('[data-a=if-jump][data-v*="LINK_RC"]').first().click();await has('h1','接口协同');
 await role('徐晴');assert.equal(await page.locator('[data-a=if-ack],[data-a=if-edit],[data-a=if-review]').count(),0);
 await role('周宁');await click('if-edit');await click('if-fill');await has('.if-preview','13 项数值符合');await noOverflow();
 await fill('reason','重新分配互连电容与上电时序');await submit();
 await page.setViewportSize({width:1360,height:985});await has('.if-wire','V2');await has('.if-page','规格数值符合');
 const sign=async(a,v,reason)=>{await click(a,v);await page.selectOption('#box [name=choice]','yes');await fill('reason',reason);await submit()};
 await sign('if-ack','tx','驱动与时序已确认');await role('林清');await sign('if-ack','rx','接收端已确认');
 await role('唐言');await sign('if-review','','审查完成');await has('.if-page','接口已批准');await has('.if-page','缺本版独立批准的顶层接口报告');
 await shot('link-approved');await click('if-version','2');await has('#box','1.02 V');await click('close');
 const [dl]=await Promise.all([page.waitForEvent('download'),click('if-export')]);
 const report=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));assert(report.offline&&report.record.versions.length===2);assert.equal(report.evaluation.pass,false);
 await role('周宁');await click('if-edit');await fill('wire','.3');await has('.if-preview','时序控制、采样开关、数据锁存');
 await fill('reason','寄生变更');await submit();await sign('if-ack','tx','已确认发送');await role('林清');await sign('if-ack','rx','已确认接收');
 await role('唐言');await sign('if-review','','同意修订');await page.reload();await has('.if-page','待本版复验');await has('.if-page','V3');
 await shot('link-retest');await click('nav','阶段质量');await has('article','接口变更后需复验');
 const shortcut=path.resolve(__dirname,'../接口协同演练.html');
 if(fs.existsSync(shortcut)){await page.goto(pathToFileURL(shortcut).href);await page.locator('.if-route').waitFor();await has('h1','接口协同')}
 const setup=await new Promise(ok=>{server=start({port:0,dir:tmp,onReady:x=>{url=x.url;ok(x.setup)}})});
 let sid='';
 async function send(op,body={}){
  const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...body})});
  const x=await r.json();assert.equal(r.status,200,x.error);return x
 }
 sid=(await send('register',{name:'ownerQA',code:setup,password:randomUUID()})).sid;
 const pid='browserqa';
 await send('apply',{pid,version:0,a:{kind:'create',pid,name:'QA',goal:'预算测试'}});
 const lead=sid,code=(await send('invite')).code;
 await send('register',{name:'receiverQA',code,password:randomUUID()});sid=lead;
 await send('grant',{pid,revision:1,changes:[{name:'receiverQA',role:'editor'}]});
 for(const i of [0,1])await send('apply',{pid,version:i+1,a:{kind:'plan',plan:{name:i?'RX':'TX',owner:i?'receiverQA':'ownerQA',basis:'EN',deps:i?['M1']:[],cases:['TT'],metrics:i?[{key:'pw',op:'>=',limit:5,unit:'ns'},{key:'lat',op:'<=',limit:10,unit:'ns'}]:[{key:'VOH',op:'>=',limit:.9,unit:'V'},{key:'VOL',op:'<=',limit:.2,unit:'V'}]}}});
 const p=(await send('portfolio')).projects[0];
 await send('manage',{pid,stamps:[[pid,p.version,p.revision,p.state.rev]],action:{kind:'profile',stage:1,line:'AFE',team:'QA',lead:'ownerQA',due:'2027-01-01',scope:'模块接口'}});
 await page.addInitScript(x=>{if(location.protocol==='http:')sessionStorage.setItem('relay',x)},sid);
 await page.goto(url+'/#interface-'+pid);await click('if-new');
 for(const [k,s] of Object.entries({name:'LATCH',txPort:'D',rxPort:'IN',txDomain:'V1',rxDomain:'V2',source:'S1',conditions:'驱动至接收端',reason:'首版',voh:'1.2',vol:'.2'}))await fill(k,s);
 await page.selectOption('#box [name=txOwner]','ownerQA');await page.selectOption('#box [name=rxOwner]','receiverQA');
 await page.selectOption('#box [name=map_high]','VOH');await submit();await page.locator('.if-route').waitFor();await has('.if-page','缺参数');
 await page.reload();await has('.if-page','LATCH');assert.equal(await page.locator('[data-a=if-demo]').count(),0);
 assert.deepEqual(errors,[]);console.log('PASS browser | interface page, 1360/390, team draft, conflict preview, cross-project navigation, drill-down, 3-party approval, retest, export, refresh')
}
main().catch(async e=>{console.error(e,errors);if(page){console.error((await page.locator('body').innerText()).slice(-1100));await page.screenshot({path:path.join(out,'link-failure.png')})}process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{force:true,recursive:true})});
