'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core'),{fixture}=require('./oversight.cjs');
async function main(){
 const exe=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const br=await chromium.launch({headless:true,...(fs.existsSync(exe)?{executablePath:exe}:{channel:'chrome'})});
 const faults=[],out=process.env.CR_QA||os.tmpdir();
 const open=async()=>{
  const p=await br.newPage({viewport:{width:1400,height:960}});
  p.setDefaultTimeout(15000);p.on('pageerror',e=>faults.push(e.message));
  return p
 };
 const go=(p,a,id)=>p.locator('[data-a="ov-'+a+'"]'+(id?'[data-v="'+id+'"]':'')).first().click();
 const view=async(p,name,width)=>{
  await p.setViewportSize({width,height:960});
  await p.evaluate(()=>window.scrollTo(0,0));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.screenshot({path:path.join(out,name+'.png'),fullPage:true})
 };
 try{
  const p=await open();
  await p.goto(pathToFileURL(path.resolve(__dirname,'../ChipRelay-研发管理.html')).href+'#oversight');
  await p.locator('.ov').waitFor();assert.equal(await p.locator('.ov-project').count(),5);
  assert.match(await p.locator('.ov').innerText(),/140%/);
  await go(p,'filter','clashes');assert.equal(await p.locator('.ov-project').count(),2);
  await p.locator('#ov-line').selectOption({label:'工业测量'});
  assert.equal(await p.locator('.ov-project').count(),1);assert.match(await p.locator('.ov').innerText(),/140%/);
  await go(p,'reset');await go(p,'quality','DEMO0');await p.locator('h1').getByText('阶段质量').waitFor();
  await p.getByText('返回跨项目调度',{exact:true}).click();await p.locator('.ov').waitFor();
  await p.locator('#actor').selectOption('徐晴');assert.equal(await p.locator('[data-a="ov-task"]').count(),0);
  await p.locator('#actor').selectOption('林清');await p.locator('[data-a="ov-deliver"]').first().waitFor();
  await p.close();console.log('PASS oversight offline | filters, 140%, project link and role changes');
  await fixture(async({url,sessions,boss,api,state,grant,manage,designer,plan,apply})=>{
   const t=await open(),calls=[];
   await t.addInitScript(s=>sessionStorage.setItem('relay',s),sessions.get(boss));
   t.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api'))calls.push(r.postDataJSON().op)});
   let simulatedLoss=false,holdRefresh=null,failRefresh=0;
   await t.route('**/api',route=>{
    const request=route.request();
    if(request.method()==='POST'&&request.postDataJSON().op==='oversight'&&!simulatedLoss){
     simulatedLoss=true;return route.abort('connectionreset')
    }
    if(request.method()==='POST'&&request.postDataJSON().op==='portfolio'){
     if(holdRefresh)return holdRefresh.then(()=>route.continue());
     if(failRefresh>0){failRefresh--;return route.abort('connectionreset')}
    }
    return route.continue()
   });
   await t.goto(url+'/#oversight');await t.locator('.ov').waitFor();
   assert(simulatedLoss&&!calls.includes('portfolio')&&calls.filter(x=>x==='oversight').length===2);
   assert.equal(await t.locator('.ov-project').count(),3);assert.doesNotMatch(await t.locator('body').innerText(),/隐匿/);
   assert.equal(await t.locator('[data-a="ov-accept"]').count(),1);
   await view(t,'oversight-1400',1400);await view(t,'oversight-390',390);
   await t.setViewportSize({width:1360,height:940});
   await go(t,'history','A');await t.locator('.ov-event').first().waitFor();
   assert.equal(await t.locator('.ov-event').count(),20);
   await go(t,'older');await t.locator('[data-a="ov-newer"]').waitFor();assert.equal(await t.locator('.ov-event').count(),5);
   await go(t,'newer');await t.locator('[data-a="ov-older"]').waitFor();
   await manage('A',designer,{kind:'deliver',id:state.A.task,reason:'复测证据'});
   const priorCalls=calls.filter(v=>v==='oversightHistory').length;
   await go(t,'older');await t.locator('#toast').getByText(/记录已变化/).waitFor();
   assert.equal(calls.filter(v=>v==='oversightHistory').length,priorCalls+1);
   await t.locator('#box').waitFor({state:'hidden'});
   assert.equal(await t.locator('[data-a="ov-accept"]').count(),2);
   await t.locator('#ov-lead').selectOption('芯片主管');await go(t,'filter','review');
   assert.equal(await t.locator('.ov-project').count(),1);
   await apply('B',designer,{kind:'plan',id:'M1',plan:plan(2),reason:'切换新时钟基准'});
   await go(t,'accept');await t.locator('#toast').getByText(/版本已变化/).waitFor();assert(!await t.locator('#box').isVisible());
   await t.getByText('版本变化',{exact:true}).waitFor();
   await go(t,'accept');await t.locator('#box [name=reason]').fill('请按新时钟边界复测');
   assert.equal(await t.locator('#box [name=decision] option[value=pass]').count(),0);
   await t.locator('#box footer .prime').click();await t.locator('#box').waitFor({state:'hidden'});
   state.B.rev++;
   assert(!(await api(boss,'oversight')).work.find(w=>w.pid==='B').ready);
   await manage('B',designer,{kind:'deliver',id:state.B.task,reason:'新版复测完成'});
   await t.getByText('返回跨项目调度',{exact:true}).click();
   await t.locator('.ov').waitFor();await go(t,'accept');
   await t.locator('#box [name=decision]').selectOption('pass');
   await t.locator('#box [name=reason]').fill('已复核新版本');
   let resume;
   holdRefresh=new Promise(resolve=>{resume=resolve});
   const pending=t.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/api')&&r.postDataJSON().op==='portfolio');
   try{
    await t.locator('#box footer .prime').click();await pending;
    assert.equal(await t.getByText('返回跨项目调度',{exact:true}).count(),0,'stale navigation still available while refresh is pending');
    assert.match(await t.locator('#root').innerText(),/已保存.*正在刷新/);
   }finally{holdRefresh=null;resume()}
   await t.locator('#box').waitFor({state:'hidden'});
   assert(!(await api(boss,'oversight')).work.some(w=>w.pid==='B'));
   await t.getByText('返回跨项目调度',{exact:true}).click();await t.locator('.ov').waitFor();
   await go(t,'reset');await go(t,'history','C');await t.locator('#box').waitFor({state:'visible'});
   await grant('C',[{name:boss,role:'none'}]);
   await t.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await t.locator('#box').waitFor({state:'hidden'});
   await t.waitForFunction(()=>document.querySelectorAll('.ov-project').length===2);
   assert.doesNotMatch(await t.locator('body').textContent(),/传感项目|隐匿/);
   await go(t,'accept');await t.locator('#box [name=decision]').selectOption('return');
   await t.locator('#box [name=reason]').fill('请补交复测记录');
   const writes=calls.filter(op=>op==='manage').length,reads=calls.filter(op=>op==='portfolio').length;
   failRefresh=2;
   await t.locator('#box footer .prime').click();
   await t.locator('#root').getByText(/已保存.*未能刷新/).waitFor();
   assert.equal(calls.filter(op=>op==='manage').length,writes+1);
   assert.equal(calls.filter(op=>op==='portfolio').length,reads+2);
   assert.equal(await t.locator('#root [data-a]').count(),0);
   assert.equal(await t.locator('#box form').count(),0);
   await t.getByRole('button',{name:'重新加载'}).click();await t.locator('.ov').waitFor();
   assert.equal(await t.locator('[data-a="ov-accept"]').count(),0);
   assert.equal(calls.filter(op=>op==='manage').length,writes+1);
   await t.close();
   console.log('PASS oversight team | retry lost read once, no retry on stale status, compact entry, 1400/390, paused and failed post-save refresh without resubmission, history race, stale task, return, independent approval, ACL refresh')
  });
  assert.deepEqual(faults,[])
 }finally{await br.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
