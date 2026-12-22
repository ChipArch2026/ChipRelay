'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{randomUUID}=require('node:crypto');
const start=require('../server.cjs'),C=require('../core');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-qa-'));
const stub=http.createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;const a=JSON.parse(body);assert(a.messages[0].content.includes('E1'));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'fixture response'}}]}))});
const run=()=>new Promise(resolve=>{const server=start({dir,port:0,model:'QA-ONLY',endpoint:'http://127.0.0.1:'+stub.address().port+'/v1/chat/completions',onReady:info=>resolve({server,...info})})});
let srv;
async function req(op,sid='',body={},expected=200){
 const res=await fetch(srv.url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...body})});
 const val=await res.json();assert.equal(res.status,expected,op+': '+(val.error||''));return val
}
const shut=()=>new Promise(r=>{srv.server.close(r);srv.server.closeAllConnections()});
(async()=>{
 await new Promise(r=>stub.listen(0,'127.0.0.1',r));srv=await run();
 const password=randomUUID();const owner=(await req('register','',{name:'甲',password,code:srv.setup})).sid;
 const {code}=await req('invite',owner);
 const rev=(await req('register','',{name:'乙',password,code})).sid;
 await req('register','',{name:'丙',password,code},403);
 await req('invite',rev,{},403);
 await req('list','',{},401);
 assert.equal((await fetch(srv.url+'/relay.sqlite')).status,400);
 const pid='projA',users=['甲','乙'];
 let p=C.blank();
 async function send(a,sid=owner,status=200){
  const {entry}=await req('apply',sid,{pid,a,version:p.version},status);
  if(entry)p=C.apply(p,entry.a,{...entry,team:true,users})
 }
 await send({kind:'create',name:'test',goal:'测量与复核',pid});
 await req('apply',owner,{pid,a:{kind:'create',pid},version:0},409);
 await req('grant',owner,{pid,revision:1,changes:[{name:'乙',role:'reviewer'}]});
 const m0={name:'输入',deps:[],basis:'QA',cases:['TT'],metrics:[{key:'Vout',unit:'V',op:'<=',limit:1.5}]};
 const draft={binding:pid+'.p1',modules:[m0,{...m0,name:'顶层',deps:['输入']}]};
 assert.throws(()=>C.outline(p,{...draft,modules:[{...m0,deps:['自身']}]},'甲'));
 await send({kind:'outline',draft,confirm:true});
 assert.equal(p.mods.length,2);
 let m=p.mods[0];
 const record={kind:'run',id:'M1',revision:'A',file:'fixture.csv',binding:C.sig(p,m),csv:C.template(p,m,[1.2])};
 await send(record,rev,403);await send(record);await send(record,owner,400);
 const call={pid,id:'M1',version:p.version,prompt:C.reviewPrompt(p,p.mods[0])};
 assert.equal((await req('model',owner,call)).s,'fixture response');await req('model',owner,{...call,prompt:'other'},409);
 await send({kind:'submit',id:'M1',comment:'完成验证'});
 await send({kind:'approve',id:'M1',comment:'本人通过'},owner,400);
 await send({kind:'approve',id:'M1',comment:'独立复核'},rev);
 assert.equal(C.statuses(p).M1.label,'已复核');
 await send({kind:'note',id:'M1',scope:'TT only',rule:'确认负载'});
 await shut();srv=await run();assert(!srv.setup);
 const again=(await req('login','',{name:'乙',password})).sid;
 const es=(await req('read',again,{pid})).events;assert.deepEqual(es.reduce((s,e)=>C.apply(s,e.a,{...e,team:true,users}),C.blank()),p);
 await req('logout',again);await req('read',again,{pid},401);
 console.log('OK: setup, invite, authorization, stale edit, AI draft, loopback mock, replay protection, independent approval, SQLite restart, logout');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(srv?.server.listening)await shut();stub.close();stub.closeAllConnections();
 for(const f of ['relay.sqlite','relay.sqlite-shm','relay.sqlite-wal'])if(fs.existsSync(path.join(dir,f)))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir);
});
