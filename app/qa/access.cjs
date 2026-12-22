'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),{randomUUID}=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const C=require('../core'),K=require('../memory'),start=require('../server.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-access-')),file=path.join(dir,'relay.sqlite'),pw=randomUUID();
let server,url,release,mark;
const inModel=new Promise(ok=>mark=ok),waiting=new Promise(ok=>release=ok);
const mock=http.createServer(async(req,res)=>{for await(const _ of req){}mark();await waiting;res.end(JSON.stringify({choices:[{message:{content:'mock-private'}}]}))});
const open=()=>new Promise(ok=>{server=start({port:0,dir,model:'fixture',endpoint:'http://127.0.0.1:'+mock.address().port+'/v1/chat/completions',onReady:d=>{url=d.url;ok(d.setup)}})});
const close=s=>new Promise(ok=>{s.close(ok);s.closeAllConnections()});
async function api(op,sid,body={},status=200){
 const r=await fetch(url+'/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+sid},body:JSON.stringify({op,...body})});
 const v=await r.json();assert.equal(r.status,status,op+' '+(v.error||''));return v
}
(async()=>{
 await new Promise(ok=>mock.listen(0,'127.0.0.1',ok));const setup=await open();
 const register=async(name,code)=>(await api('register','',{name,password:pw,code})).sid;
 const login=async name=>(await api('login','',{name,password:pw})).sid;
 let boss=await register('团队管理员',setup);
 const join=async name=>register(name,(await api('invite',boss)).code);
 let a=await join('负责人'),b=await join('工程师'),c=await join('评审员'),v=await join('访客');
 const S='PrivateSource',T='Target',pid=S,make=(pid,name)=>({kind:'create',pid,name,goal:'电源精度'}),
 send=(sid,pid,version,a,status)=>api('apply',sid,{pid,version,a},status),
 grant=(sid,pid,revision,changes,status)=>api('grant',sid,{pid,revision,changes:changes.map(([name,role])=>({name,role}))},status);
 await send(a,S,0,make(S,'隐藏来源工程'));
 for(const sid of [boss,b,c,v]){
  assert.equal((await api('list',sid)).list.length,0);
  for(const op of ['read','memory','access','model'])await api(op,sid,{pid},403);
  await send(sid,S,1,{kind:'task'},403);
 }
 await grant(a,S,1,[['工程师','editor'],['评审员','reviewer'],['访客','viewer']]);
 await grant(a,S,1,[['访客','none']],409);await grant(b,S,2,[['工程师','owner']],403);
 await grant(a,S,2,[['访客','editor'],['负责人','none']],400);
 assert.equal((await api('access',v,{pid})).role,'viewer');
 const mod={name:'基准源',basis:'源测试',deps:[],metrics:[{key:'error',op:'<=',limit:5,unit:'mV'}],cases:['TT']};
 const plan={kind:'plan',plan:{...mod,owner:'工程师'}};
 await send(c,S,1,plan,403);await send(v,S,1,plan,403);await send(a,S,1,{...plan,plan:{...mod,owner:'访客'}},400);
 await send(b,S,1,plan);
 const id='M1',binding=S+'.M1.v1';
 await send(b,S,2,{kind:'run',id,file:'hidden-meas.csv',revision:'A1',binding,csv:C.template({id:S},{id,plan:mod,v:1},[3])});
 await send(b,S,3,{kind:'submit',id,comment:'检查'});
 const approve={kind:'approve',id,comment:'核对通过'};
 await send(b,S,4,approve,403);await send(v,S,4,approve,403);await send(c,S,4,approve);
 await send(a,S,5,{kind:'note',id,rule:'仅源项目可见的测量结论',scope:'温度范围'});
 const historical=K.excerpt((await api('memory',b,{pid})).cards[0]);
 await send(a,T,0,make(T,'目标项目'));await grant(a,T,1,[['工程师','editor'],['访客','viewer']]);
 const history=[historical],draft={binding:K.binding(T+'.p1',history),memoryRefs:[historical.key],modules:[{...mod,basis:'独立规格'}]};
 const outline={kind:'outline',draft,history,confirm:true};
 const target=make(T,'目标项目'),base=C.apply(C.blank(),target,{user:'负责人'});
 const args={pid:T,version:1,history,prompt:C.outlinePrompt(base,history)};
 await api('model',v,args,403);
 const pending=api('model',b,args,403);await inModel;
 await grant(a,S,2,[['工程师','none'],['访客','none']]);release();await pending;
 await api('read',b,{pid},403);await api('model',b,args,403);await send(b,T,1,outline,403);
 await send(a,T,1,outline);
 const testRead=async sid=>{
  const hidden=(await api('read',sid,{pid:T})).events;
  assert.equal(hidden[1].hiddenSources,1);assert(!/PrivateSource|隐藏来源工程|仅源项目可见/.test(JSON.stringify(hidden)));
  const p=hidden.reduce((p,e)=>C.apply(p,e.a,e),C.blank());assert.equal(p.mods.length,1);assert(!p.citations);
  assert(!(await api('memory',sid,{pid:T})).cards.some(x=>x.pid===S));
 };
 await testRead(b);await testRead(v);
 assert((await api('read',a,{pid:T})).events[1].a.history.length===1);
 await close(server);await open();a=await login('负责人');b=await login('工程师');await testRead(b);
 const log=await api('access',a,{pid});assert.equal(log.revision,3);assert.equal(log.history.length,3);
 console.log('PASS: five accounts, private projects, role changes, stale ACL, atomic rollback, assignment, independent review, revoked model and excerpts, restart');
 await close(server);
 // Synthetic pre-0.4 project journal in the disposable test database.
 const db=new DatabaseSync(file);const old={a:make('Legacy','旧项目'),user:'工程师',time:new Date().toISOString()};
 db.prepare('INSERT INTO journal VALUES(?,?,?)').run('Legacy',1,JSON.stringify(old));db.close();
 await open();boss=await login('团队管理员');b=await login('工程师');
 const legacy=await api('access',b,{pid:'Legacy'});assert.equal(legacy.role,'owner');assert.equal(legacy.members.length,5);
 assert.equal(legacy.members.filter(x=>x.role==='legacy').length,4);
 const later=await join('后来成员');await api('read',later,{pid:'Legacy'},403);
 await grant(b,'Legacy',1,[['访客','none']]);await close(server);await open();
 await api('read',await login('后来成员'),{pid:'Legacy'},403);
 await api('read',await login('访客'),{pid:'Legacy'},403);
 assert.deepEqual((await api('read',await login('工程师'),{pid:'Legacy'})).events,[old]);
 console.log('PASS: pre-0.4 journal unchanged, one-time access migration, later signups excluded, revocation survives reopen');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
 release();if(server?.listening)await close(server);if(mock.listening)await close(mock);
 for(const s of ['', '-wal','-shm'])if(fs.existsSync(file+s))fs.unlinkSync(file+s);fs.rmdirSync(dir);
});
