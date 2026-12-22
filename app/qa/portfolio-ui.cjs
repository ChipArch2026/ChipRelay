'use strict';
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),{randomUUID}=require('node:crypto'),start=require('../server.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'relay-ui-')),faults=[];
const base=path.resolve(__dirname,'..');
async function go(){
 const br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 let server;
 try{
 const p=await br.newPage({viewport:{width:1440,height:900}});
 p.setDefaultTimeout(4500);p.on('pageerror',e=>faults.push(e.message));
 const click=a=>p.locator('[data-a="'+a+'"]').first().click(),nav=v=>require('./navigate.cjs')(p,v);
 const fill=(k,v)=>p.locator('[name="'+k+'"]').fill(v),select=(k,v)=>p.locator('[name="'+k+'"]').selectOption(v),submit=async()=>{await p.locator('dialog footer button.prime').click();await p.locator('dialog').waitFor({state:'hidden'})};
 try{
 await p.goto(pathToFileURL(path.join(base,'ChipRelay-研发管理.html')).href);
 await nav('首页');await p.getByText('140%',{exact:true}).waitFor();
 await p.screenshot({path:path.join(__dirname,'portfolio.png'),fullPage:true});
 for (const v of ['项目计划','设计架构','IP 资产','变更评审','资源排期','阶段质量','管理助手','决策记录']){await nav(v);await p.locator('h1').getByText(v,{exact:true}).waitFor()}
 await nav('变更评审');await click('decide');await select('owner','林清');await fill('reason','需要升级');await submit();
 await p.locator('#actor').selectOption('林清');await click('proof');await fill('p0','release-24');await fill('p1','regression-5');await fill('p2','sta-8');await submit();
 await p.locator('#actor').selectOption('唐言');await click('review');await select('decision','pass');await fill('reason','复核完成');await submit();
 await p.getByText('已升级',{exact:true}).first().waitFor();await p.reload();await nav('IP 资产');assert.match(await p.locator('tbody').innerText(),/2.4/);
 await p.setViewportSize({width:390,height:850});await nav('首页');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=390));
 await p.screenshot({path:path.join(__dirname,'portfolio-mobile.png')});
 await p.setViewportSize({width:1366,height:900});
 const {url,setup}=await new Promise(ok=>{server=start({dir:tmp,port:0,onReady:ok})});
 await p.goto(url);await fill('code',setup);await fill('name','管理负责人');await fill('password',randomUUID());await p.locator('form .primary').click();
 await click('create');await fill('name','边缘芯片');await fill('goal','建立交付计划');await p.locator('dialog footer button.prime').click();
 await fill('line','计算');await fill('team','设计组');await fill('scope','确认规格');await submit();await nav('IP 资产');await click('ip');await fill('name','DDR');await fill('process','P12');await fill('version','A1');await fill('path','TOP/DDR');await fill('source','交付记录');await submit();
 await click('issue');await fill('to','A2');await fill('reason','更改接口');await fill('tests','总线回归');await submit();
 await p.getByText('待决策',{exact:true}).first().waitFor();
 await p.locator('.dw-account summary').click();await click('design');await p.locator('[data-act=access]').waitFor();await p.locator('[data-act=management]').click();await p.locator('h1').getByText('我的工作台').waitFor();await nav('AI 设计驾驶舱');
 await p.locator('[data-hub=circuit]').click();await p.locator('h1').getByText('电路验收').waitFor();
 assert.deepEqual(faults,[]);console.log('PASS: offline browser, role changes, approval, mobile width, signup, portfolio, IP, ECO, engineering round trip')
 }catch(e){console.log(faults,(await p.locator('dialog [role=alert]').allTextContents()),(await p.locator('h1').allTextContents()));throw e}
 }finally{await br.close();if(server)await new Promise(ok=>server.close(ok));fs.rmSync(tmp,{force:true,recursive:true})}
}
go().catch(e=>{console.error(e.message.slice(0,520));process.exitCode=1})
