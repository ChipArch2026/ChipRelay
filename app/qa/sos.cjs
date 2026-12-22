'use strict';
// The executable and workarea are created inside this test. No company SOS profile is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto');
const start=require('../server.cjs'),snap=require('../snapshot.cjs'),{DatabaseSync}=require('node:sqlite');
const win=process.platform==='win32',distribution=process.env.RELAY_TEST_WSL;
if(win&&!distribution)throw Error('请指定 RELAY_TEST_WSL 测试发行版，或在 Linux 上运行此项测试');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-sos-qa-')),abs=n=>path.join(dir,n);
const linux=s=>win?'/mnt/'+s[0].toLowerCase()+s.slice(2).replaceAll('\\','/'):s;
const write=(n,v)=>fs.writeFileSync(abs(n),v),read=n=>fs.readFileSync(abs(n),'utf8');
const mark='.chiprelay-test-only',fixture=()=>JSON.parse(read(mark)),patch=fn=>{const d=fixture();fn(d);write(mark,JSON.stringify(d))};
const pid='CLK',file='design/clock.cir',receipt='review.chiprelay.json',pass=randomUUID();
const profile={root:linux(dir),executable:linux(abs('fixture')),server:'qa',project:'clock',owner:'lead',objects:[{mid:'M1',path:file}],allowDownload:true,receiptPath:receipt,dedicated:true};
const config={transport:win?'wsl':'local',distribution,projects:{[pid]:profile}};
let server,url,boss,eng,rev,reader,outsider,count=0;
const open=sosConfig=>new Promise(ok=>{server=start({port:0,dir:abs('data'),sosConfig,onReady:d=>{url=d.url;ok(d.setup)}})});
const close=()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()});
async function api(sid,op,data={},expected=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,pid,...data})});
 const d=await r.json();count++;assert.equal(r.status,expected,op+' / '+(data.action?.kind||data.a?.kind||'')+' '+(d.error||''));return d
}
const project=async(s=boss)=>(await api(s,'portfolio')).projects[0];
const apply=async(s,a,code=200)=>api(s,'apply',{version:(await project()).version,a},code);
async function manage(s,action,code=200){
 const p=await project(s);return api(s,'manage',{stamps:[[pid,p.version,p.revision,p.state.rev]],action},code)
}
async function sos(op,extra={},code=200,s=boss){return api(s,'sos'+op,{version:(await project()).version,...extra},code)}
async function run(i,old){
 const m=(await project()).mods[i-1],binding=old||m.electrical.binding;
 const csv='绑定版本,工况,指标,单位,实测,执行状态,来源\n'+binding+',TT,error,%,0.05,OK,fresh';
 await apply(eng,{kind:'run',id:m.id,binding,csv,file:'data.csv',revision:'r'+i},old?400:200);
 if(!old){await apply(eng,{kind:'submit',id:m.id,comment:'提交波形'});await apply(rev,{kind:'approve',id:m.id,comment:'独立核对'})}
}
const sync=digest=>({digest,reason:'确认设计变更，启动复验',confirm:true});
async function ui(){
 const {chromium}=require('playwright-core'),errors=[];
 const br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await br.newPage({viewport:{width:1420,height:900}});page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(v=>sessionStorage.setItem('relay',v),boss);
  await page.goto(url+'/#sos-CLK');
  const click=a=>page.locator('[data-a="'+a+'"]').first().click();
  await click('sos-read');await page.locator('[data-a="sos-bind"]').waitFor();
  assert.match(await page.locator('article').innerText(),/M2.*下游/);
  const capture=async n=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.CR_QA)await page.screenshot({path:path.join(process.env.CR_QA,n+'.png'),fullPage:true})};
  await capture('sos-wide');await click('sos-history');await page.locator('dialog').waitFor();
  const dl=page.waitForEvent('download');await click('sos-get');assert.equal((await dl).suggestedFilename(),'R2-clock.cir');
  await page.locator('dialog button[aria-label="关闭"]').click();
  await page.setViewportSize({width:390,height:844});await page.locator('#toast').waitFor({state:'hidden'});await capture('sos-mobile');
  await click('sos-bind');await page.locator('dialog textarea').fill('核对上游修订及下游影响');
  await page.locator('dialog footer .prime').click();await page.getByText('归档修订 · 未核对现场').waitFor();
  await page.reload();await click('sos-read');await page.getByText('核验时与归档一致').waitFor();
  await page.locator('nav [data-v="阶段质量"]').click();await page.locator('nav [data-v="SOS 版本库"]').click();
  assert.equal(await page.getByText('核验时与归档一致').count(),0);
  assert.deepEqual(errors,[]);console.log('PASS browser desktop/mobile, history, download, confirm, refresh and navigation')
 }finally{await br.close()}
}
async function main(){
 fs.mkdirSync(abs('design'));write('fixture',fs.readFileSync(path.join(__dirname,'sos-fixture.py'),'utf8').replaceAll('\r',''));fs.chmodSync(abs('fixture'),0o700);
 write(mark,JSON.stringify({design:{rev:2,id:4},receipt:{rev:1,id:8}}));
 for(const n of [1,2,3])write('.archive-clock.cir-'+n,'* clock design R'+n+'\n');
 write(file,read('.archive-clock.cir-2'));write(receipt,'{}\n');write('.archive-'+receipt+'-1',read(receipt));
 fs.copyFileSync(abs('fixture'),abs('soscmd'));fs.chmodSync(abs('soscmd'),0o700);
 write('setup.sh','export PATH="$(dirname "$1")"\n');
 const args=[...(win?['--wsl',distribution]:[]),'--env',linux(abs('setup.sh')),'--root',linux(dir),'--object','M1='+file,'--pid',pid,'--owner','lead','--save',abs('site.json')];
 const discover=require('../sos/site.cjs'),probe=await discover(args);
 assert(probe.workareaVerified&&probe.server==='qa'&&probe.project==='clock');
 assert.equal(JSON.parse(read('site.json')).projects.CLK.allowDownload,false);
 await assert.rejects(discover(args),/已存在/);
 const setup=await open(config),join=async(name,code)=>(await api('','register',{name,password:pass,code})).sid;
 boss=await join('lead',setup);
 const add=async n=>join(n,(await api(boss,'invite')).code);
 eng=await add('eng');rev=await add('review');reader=await add('reader');outsider=await add('other');
 await api(boss,'apply',{version:0,a:{kind:'create',pid,name:'时钟子系统 · 隔离测试',goal:'验证 SOS 变更范围'}});
 await api(boss,'grant',{revision:1,changes:[{name:'eng',role:'editor'},{name:'review',role:'reviewer'},{name:'reader',role:'viewer'}]});
 for(const [i,name] of ['参考时钟','下游分频','独立接口'].entries())await apply(boss,{kind:'plan',plan:{name,owner:'eng',basis:'版本验证',deps:i===1?['M1']:[],metrics:[{key:'error',unit:'%',op:'<=',limit:0.1}],cases:['TT']}});
 await api(outsider,'sosInfo',{},403);await apply(boss,{kind:'sosSync'},403);
 await manage(boss,{kind:'profile',lead:'lead',stage:1,team:'design',line:'IC',scope:'协议',due:'2027-02-03'});
 const submit={kind:'submitStage',reason:'核对计划'};
 await manage(boss,submit,409);
 const initial=(await sos('Inspect')).live;
 assert.equal(probe.digest,initial.digest);
 const fp=require('../sos/connector.cjs').fingerprint;
 const pair=[initial.rows[0],{...initial.rows[0],path:'a.cir'}];
 assert.equal(fp({...initial,rows:pair}),fp({...initial,rows:[...pair].reverse()}));
 assert.equal(initial.rows[0].rev,'2');assert.deepEqual(initial.impacted,['M1','M2']);
 await sos('Sync',sync(initial.digest),403,eng);await sos('Sync',sync('f'.repeat(64)),409);
 const pull={path:file,rev:'1',item:'4'};
 assert.equal(Buffer.from((await sos('Export',pull,200,eng)).data,'base64').toString(),read('.archive-clock.cir-1'));
 await sos('Export',pull,403,reader);await sos('Export',{...pull,path:'../unexpected'},400);await sos('Export',{...pull,item:'123'},409);
 if(process.env.RELAY_SOS_UI)await ui();else await sos('Sync',sync(initial.digest));
 assert((await sos('Sync',sync(initial.digest))).same);
 for(const idx of [1,2,3])await run(idx);
 const old=await project();assert.deepEqual(old.mods.map(m=>m.code),['done','done','done']);
 console.log('PASS binding, raw revision export, ACL, independent verification');
 for(const flag of ['f---L--','f----N-','f-----R','fO-----','f--M---']){
  patch(d=>d.design.flags=flag);assert.equal((await sos('Inspect')).live.clean,false)
 }
 await manage(boss,submit,409);patch(d=>delete d.design.flags);
 write(file,'* local edit');assert.equal((await sos('Inspect')).live.rows[0].changed,true);await sos('Sync',sync(initial.digest),409);
 write(file,read('.archive-clock.cir-2'));
 for(const k of ['offline','wrongRepo','wrongRoot']){patch(d=>d[k]=true);await sos('Inspect',{},503);patch(d=>delete d[k])}
 patch(d=>d.slow=true);
 const locked=api(reader,'sosInspect',{version:old.version},403);
 for(let i=0;i<300&&!fs.existsSync(abs('.status-started'));i++)await new Promise(resolve=>setTimeout(resolve,50));
 assert(fs.existsSync(abs('.status-started')));
 await api(boss,'grant',{revision:2,changes:[{name:'reader',role:'none'}]});
 await locked;patch(d=>delete d.slow);
 await manage(boss,submit);await manage(rev,{kind:'reviewStage',approve:true,reason:'独立复核'});
 const approved=await project(),payload={digest:initial.digest,management:approved.state.rev,confirm:true};
 await sos('Publish',payload,403,eng);await sos('Publish',{...payload,management:0},409);
 // Confirm a failure before checkout cannot authorize an automatic second write.
 patch(d=>d.failBeforeCheckout=true);await sos('Publish',payload,503);
 const pending=(await sos('Info')).publications[0];
 assert.equal(pending.state,'unknown');assert.equal(fixture().receipt.rev,1);
 const query={hash:pending.hash},retry={...payload,retryHash:pending.hash};
 patch(d=>delete d.failBeforeCheckout);
 await sos('Reconcile',query,403,eng);await sos('Reconcile',{hash:'0'.repeat(64)},409);
 await sos('Publish',payload,409);
 assert.equal((await sos('Reconcile',query)).reconciled.status,'unchanged');
 assert.equal(fixture().receipt.rev,1);assert.equal(read(receipt),'{}\n');
 patch(d=>d.receipt.id=99);await sos('Reconcile',query,409);await sos('Publish',retry,409);
 patch(d=>{d.receipt.id=8;d.receipt.flags='f---L--'});await sos('Reconcile',query,503);
 patch(d=>delete d.receipt.flags);
 // A clean third-party change cannot be overwritten, even with the original retry hash.
 const r2='.archive-'+receipt+'-2';
 write(r2,'{"other":true}\n');write(receipt,read(r2));patch(d=>d.receipt.rev=2);
 await sos('Publish',retry,409);await sos('Reconcile',query,409);assert.equal(read(receipt),'{"other":true}\n');
 patch(d=>{d.receipt.rev=1;d.lostReply=true});write(receipt,'{}\n');
 await sos('Publish',retry,503);
 assert.equal((await sos('Info')).publications[0].state,'unknown');
 assert.equal(fixture().receipt.rev,2);assert.equal(JSON.parse(read(receipt)).reviewer,'review');
 patch(d=>delete d.lostReply);
 await close();await open(config);
 const login=async name=>(await api('','login',{name,password:pass})).sid;
 boss=await login('lead');eng=await login('eng');rev=await login('review');
 const beforeRecovery=read(mark);
 if(process.env.RELAY_SOS_UI){
  const {chromium}=require('playwright-core');
  const br=await chromium.launch({headless:true,executablePath:process.env.RELAY_BROWSER||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
   const page=await br.newPage({viewport:{width:1360,height:900}});page.setDefaultTimeout(90000);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(v=>sessionStorage.setItem('relay',v),boss);
   await page.goto(url+'/#sos-CLK');
   await page.locator('[data-a="sos-info"]').click();
   await page.locator('[data-a="sos-reconcile"]').click();
   await page.getByText(/SOS 最新受控修订与审批摘要相符/).waitFor();
   for(const width of [1360,390]){
    await page.setViewportSize({width,height:900});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.CR_QA)await page.screenshot({path:path.join(process.env.CR_QA,'recovery-'+width+'.png'),fullPage:true})
   }
   assert.deepEqual(errors,[])
  }finally{await br.close()}
 }
 const audited=await sos('Reconcile',query);
 assert.equal(audited.reconciled.status,'matched');assert.equal(audited.reconciled.revision,'2');
 assert.equal(audited.publications[0].state,'verified');assert.equal(read(mark),beforeRecovery);
 assert.equal((await sos('Publish',payload)).revision,'2');assert((await sos('Publish',payload)).same);
 assert.equal(fixture().receipt.rev,2);assert.equal(read(file),read('.archive-clock.cir-2'));
 console.log('PASS origin pinning, explicit retry, foreign changes denied, restart and read-only receipt recovery');
 console.log('PASS lock, local modifications, offline, RSO, wrong source, lost acknowledgement and idempotent receipt');
 write(file,read('.archive-clock.cir-3'));patch(d=>d.design.rev=3);
 await manage(boss,{kind:'advance',due:'2027-04-01'},409);
 await sos('Sync',sync(initial.digest),409);
 const next=(await sos('Inspect')).live;assert.deepEqual(next.impacted,['M1','M2']);assert.notEqual(next.digest,initial.digest);
 await sos('Sync',sync(next.digest));const after=await project();
 assert.deepEqual(after.mods.map(m=>m.code),['stale','stale','done']);
 assert.notEqual(after.mods[1].electrical.fingerprint,old.mods[1].electrical.fingerprint);
 assert.equal(after.mods[2].electrical.fingerprint,old.mods[2].electrical.fingerprint);
 await sos('Publish',payload,409);await run(1,old.mods[0].electrical.binding);await run(1);await run(2);
 assert.deepEqual((await project()).mods.map(m=>m.code),['done','done','done']);
 const backup=abs('snapshot');await snap.snapshot(abs('data'),backup);await snap.verify(backup);
 const db=new DatabaseSync(path.join(backup,'relay.sqlite'));
 const anchor=db.prepare('SELECT raw FROM sos_receipt_origins').get().raw;
 db.exec("UPDATE sos_receipt_origins SET raw='{}'");await assert.rejects(snap.audit(path.join(backup,'relay.sqlite')),/SOS 回执来源/);
 db.prepare('UPDATE sos_receipt_origins SET raw=?').run(anchor);
 const original=db.prepare('SELECT receipt FROM sos_receipt_content').get().receipt;
 assert.equal(original,read(receipt));
 db.exec("UPDATE sos_receipt_content SET receipt='{}'");await assert.rejects(snap.audit(path.join(backup,'relay.sqlite')),/SOS 回执/);
 db.prepare('UPDATE sos_receipt_content SET receipt=?').run(original);
 db.exec("UPDATE journal SET entry=json_set(entry,'$.a.impacted',json_array('M1')) WHERE json_extract(entry,'$.a.kind')='sosSync'");db.close();
 await assert.rejects(snap.audit(path.join(backup,'relay.sqlite')),/SOS/);
 await close();await open(null);boss=(await api('','login',{name:'lead',password:pass})).sid;
 const saved=await sos('Info');assert.equal(saved.current.digest,next.digest);assert.equal(saved.flags.bound,true);
 assert.equal(saved.publications[0].state,'verified');assert.equal(saved.log.length,2);
 await manage(boss,submit,503);await apply(boss,{kind:'run',id:'M1'},503);
 console.log('PASS selective invalidation, old evidence denied, retest, backup audit, restart without configuration, '+count+' HTTP checks')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(server?.listening)await close();fs.rmSync(dir,{recursive:true,force:true})});
