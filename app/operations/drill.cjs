'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),https=require('node:https'),net=require('node:net'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),S=require('../study'),B=require('../snapshot.cjs'),run=require('../server.cjs'),W=require('../worker.cjs'),R=require('../runtime-node.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'relay-recovery-')),p=f=>path.join(root,f),read=f=>fs.readFileSync(p(f));
const openssl=process.env.RELAY_OPENSSL||'openssl';
const ssl=(...args)=>execFileSync(openssl,args,{cwd:root,stdio:'pipe',windowsHide:true});
function issue(name,server=false){
 ssl('req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',name+'.key','-out',name+'.csr','-subj','/CN='+name);
 fs.writeFileSync(p(name+'.ext'),'extendedKeyUsage='+(server?'serverAuth\nsubjectAltName=IP:127.0.0.1':'clientAuth')+'\n');
 ssl('x509','-req','-in',name+'.csr','-CA','ca.crt','-CAkey','ca.key','-CAcreateserial','-days','1','-out',name+'.crt','-extfile',name+'.ext');
 return new crypto.X509Certificate(read(name+'.crt')).fingerprint256.replaceAll(':','')
}
let server,port,url,cfg;
const stop=async()=>{https.globalAgent.destroy();if(server?.listening)await new Promise(ok=>{server.close(ok);server.closeAllConnections()})};
const boot=async dir=>{await new Promise((ok,no)=>{server=run({port,dir,enterprise:cfg,onReady:ok});server.once('error',no)})};
const pid='chipA';
function ask(op,subject,data={},expected=200,cert='gateway'){
 return new Promise((ok,no)=>{
  const req=https.request(url+(op==='ready'?'/ready':'/api'),{method:op==='ready'?'GET':'POST',ca:read('ca.crt'),cert:read(cert+'.crt'),key:read(cert+'.key'),headers:{'Content-Type':'application/json','x-relay-issuer':'test-idp','x-relay-subject':subject},signal:AbortSignal.timeout(30000)},res=>{
   let s='';res.on('data',x=>s+=x);res.on('end',()=>{try{assert.equal(res.statusCode,expected,op+' '+s.slice(0,115));ok(JSON.parse(s))}catch(e){no(e)}})
  });req.on('error',e=>no(Error(op+' '+e.message)));req.end(op==='ready'?'':JSON.stringify({op,pid,version:1,...data}))
 })
}
async function main(){
 ssl('req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout','ca.key','-out','ca.crt','-subj','/CN=relay-test-ca','-days','1','-addext','basicConstraints=critical,CA:TRUE');
 port=await new Promise(ok=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>ok(n))})});
 url='https://127.0.0.1:'+port;
 issue('service',true);
 const tls=n=>({url,cert:p(n+'.crt'),key:p(n+'.key'),ca:p('ca.crt')});
 cfg={...tls('service'),origin:url,issuer:'test-idp',gateways:[issue('gateway')],people:{dev:'设计',lead:'负责人',review:'复核'},workers:{[issue('sim1')]:{name:'sim1',projects:[pid]},[issue('sim2')]:{name:'sim2',projects:[pid]},[issue('other')]:{name:'other',projects:['teamB']}}};
 const a=W.transport(tls('sim1')),b=W.transport(tls('sim2')),other=W.transport(tls('other'));

 await boot(p('working'));
 await ask('apply','lead',{a:{kind:'create',pid,name:'恢复演练',goal:'验证恢复点'},version:0});
 const submit=()=>ask('runSubmit','lead',{plan:{...require('../examples/study-rc.json'),rounds:2},request:crypto.randomUUID()});
 const {id}=await submit(),running=await a({op:'claim'}),pending=await submit();
 assert.equal(running.id,id);
 const signal=new AbortController().signal;
 const logs=[await R.simulate(running.decks[0],signal)];
 await a({op:'result',id,attempt:running.attempt,ticket:running.ticket,logs});
 const old=await a({op:'next',id,attempt:running.attempt});
 await B.snapshot(p('working'),p('snapshot'));
 await stop();
 const restore=require('./restore.cjs');
 const report=await restore(p('snapshot'),p('restored'));
 assert.equal(report.held,2);assert.equal(report.counts.samples,1);
 await assert.rejects(restore(p('snapshot'),p('restored')),/新目录/);
 await boot(p('restored'));
 assert.equal((await ask('ready','lead')).queue.interrupted,2);
 assert.deepEqual(await b({op:'claim'}),{});
 await assert.rejects(a({op:'result',id,attempt:old.attempt,ticket:old.ticket,logs}),/409/);
 await ask('runResume','lead',{id,reason:'旧实例已隔离，确认恢复点'});
 assert(await W.once(b,signal));
 const d=await ask('runInspect','lead',{id});
 assert.equal(d.state,'done');assert.equal(d.events.filter(x=>x.event==='sample').length,4);
 assert.equal((await ask('runInspect','lead',{id:pending.id})).state,'interrupted');
 assert.equal((await S.review(d.record,pid+'@1')).done.length,2);
 assert.equal((await B.verify(p('snapshot'))).sha256,report.source);
 console.log('PASS clean restore, old lease rejected, 1+3 samples, pending task held, original snapshot retained',JSON.stringify(report.counts))
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{
 await stop();
 for(const d of ['working','snapshot','restored','restored.preparing'].map(p)){
  if(!fs.existsSync(d))continue;
  for(const n of fs.readdirSync(d)){const f=path.join(d,n);if(fs.lstatSync(f).isFile())fs.unlinkSync(f)}
  fs.rmdirSync(d)
 }
 for(const n of fs.readdirSync(root))if(fs.lstatSync(p(n)).isFile())fs.unlinkSync(p(n));
 fs.rmdirSync(root)
})
