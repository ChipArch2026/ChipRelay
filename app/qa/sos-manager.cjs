'use strict';
// Read-only test against a real, operator-selected pilot. No SOS writes. The team DB is disposable.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),start=require('../server.cjs'),{readConfig}=require('../sos/connector.cjs'),{pid,plan}=require('../sos/records.cjs');
const cfg=readConfig(process.argv[2]),p=cfg.projects[pid];
assert(p?.owner==='lead'&&p.server==='CR18LAB'&&p.project==='rc_frontend'&&p.verifyManager&&!p.receiptPath&&!p.allowDownload,'需要只读的 CR18LAB 试点配置');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-manager-')),password=randomUUID();
let server,url,br;
async function request(sid,op,extra={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,pid,...extra})});
 const d=await r.json();assert.equal(r.status,status,op+' '+(d.error||''));return d
}
async function main(){
 const code=await new Promise(resolve=>{server=start({port:0,dir,sosConfig:cfg,onReady:x=>{url=x.url;resolve(x.setup)}})});
 const lead=(await request('','register',{name:'lead',password,code})).sid;
 const other=(await request('','register',{name:'reader',password,code:(await request(lead,'invite')).code})).sid;
 const actions=[{kind:'create',pid,name:'IC251 · RC 前端试点',goal:'现场连接与版本诊断'},...[0,1,2].map(i=>plan(i,'lead'))];
 for(const [version,a] of actions.entries())await request(lead,'apply',{version,a});
 const version=actions.length;
 await request(other,'sosHealth',{version},403);
 const info=await request(lead,'sosHealth',{version}),h=info.health;
 assert.equal(h.repository,'verified');assert.equal(h.service,'running');assert.equal(h.repoId,p.repoId);
 assert.equal(info.current,null);assert.equal(info.publications.length,0);
 assert(!JSON.stringify(info).includes(p.root));
 if(h.workarea!=='located'){
  await request(lead,'sosInspect',{version},503);
  await request(lead,'apply',{version,a:{id:'M1',kind:'run'}},409);
  const saved=await request(lead,'sosInfo',{version});assert.equal(saved.current,null);assert.equal(saved.version,version)
 }
 if(process.env.RELAY_SOS_UI){
  const {chromium}=require('playwright-core'),errors=[];
  br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await br.newPage({viewport:{width:1360,height:900}});page.setDefaultTimeout(105000);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(v=>sessionStorage.setItem('relay',v),lead);
  await page.goto(url+'/#sos-'+pid);await page.locator('[data-a="sos-health"]').click();
  await page.getByText('已核对登记路径').waitFor();
  if(h.lastClientError)await page.getByText(/27018/).waitFor();
  assert.equal(await page.locator('[data-a="sos-bind"],[data-a="sos-publish"]').count(),0);
  for(const [width,n] of [[1360,'manager-wide'],[390,'manager-mobile']]){
   await page.setViewportSize({width,height:900});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   if(process.env.CR_QA)await page.screenshot({path:path.join(process.env.CR_QA,n+'.png'),fullPage:true})
  }
  assert.deepEqual(errors,[])
 }
 console.log('PASS real SOS Manager via authenticated ChipRelay HTTP',JSON.stringify(h))
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{
 if(br)await br.close();
 if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});
 fs.rmSync(dir,{recursive:true,force:true})
});
