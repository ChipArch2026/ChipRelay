'use strict';
// The temporary gateway delegates identity to the 100 test users. No service test routes.
const assert=require('node:assert/strict'),{DatabaseSync}=require('node:sqlite'),fs=require('node:fs');
module.exports=function({api,manage,teams,grant,packet,expected,agg,replicas,alive,until,probes,p,task,resetConnections}){
 const boss=teams[0].owner,visible=teams.slice(0,9).map(x=>x.pid);
 function checkScope(q,ids=visible){
  assert.equal(q.actor,boss);
  assert.deepEqual(q.rows.map(x=>x.pid).sort(),ids);
  assert(q.rows.every(x=>x.role===(x.pid===visible[0]?'owner':x.pid===visible.at(-1)?'viewer':'reviewer')));
  assert(!q.work.some(x=>!ids.includes(x.pid))&&!q.clashes.some(c=>c.jobs.some(x=>!ids.includes(x.pid))));
  assert(!JSON.stringify(q).includes('IC10'));
  assert(!q.rows.some(x=>x.role==='viewer'&&x.review))
 }
 async function faults(){
  const t=teams[0],result=[];
  for(const [when,id] of Object.entries(probes)){
   const data=packet(t,boss,{kind:'profile',lead:boss,stage:3,team:'T0',line:'低功耗时钟',scope:'唤醒与复位',due:when==='before'?'2027-07-02':'2027-07-03',reason:'治理试验 '+when});
   data.request=id;
   resetConnections();
   const count=replicas.size,now=performance.now();
   await assert.rejects(api(boss,'manage',data),/transport/);
   const lost=performance.now();
   // The stopped replica may also own idle sockets in the gateway pool. Reconnect before retry.
   resetConnections();
   const marker=JSON.parse(fs.readFileSync(p(when+'.json'),'utf8'));
   assert.equal(marker.id,id);assert(alive.delete(marker.pid));
   const db=new DatabaseSync(p('working/relay.sqlite'),{readOnly:true});
   try{
    assert.equal(db.prepare('SELECT COUNT(*) n FROM management_receipts WHERE request=?').get(id).n,Number(when==='after'));
    assert.equal(db.prepare('SELECT rev FROM management WHERE pid=?').get(t.pid).rev,t.rev+Number(when==='after'))
   }finally{db.close()}
   const reply=await api(boss,'manage',data);
   const ack=performance.now();
   assert.equal(reply.request,id);assert.equal(reply.replayed,when==='after');
   t.rev++;t.writes++;expected.set(id,[boss,t.pid,t.rev]);
   const servedBeforeReady=replicas.size===count;
   await until(()=>replicas.size===count+1);
   const replaced=performance.now();
   const q=await api(boss,'oversight');
   assert.equal(q.rows.find(x=>x.pid===t.pid).seq,t.rev);
   result.push({when,disconnectMs:Math.round(lost-now),retryMs:Math.round(ack-lost),replacementMs:Math.round(replaced-now),servedBeforeReady,replayed:reply.replayed,events:1});
   console.log('PASS interrupted request',when,JSON.stringify(result.at(-1)))
  }
  agg.checks.inFlight=result;
  agg.checks.replacement={replicas:2,replacementReadyMs:Math.max(...result.map(x=>x.replacementMs)),replay:true}
 }
 async function setup(){
  await faults();
  for(const t of teams.slice(1,9))await grant(t,[{name:boss,role:t.i===8?'viewer':'reviewer'}]);
  checkScope(await api(boss,'oversight'));
  await api(boss,'oversightHistory',{pid:'IC10',revision:teams[9].acl,seq:teams[9].rev},403);
  const t=teams[1],v=teams[8];
  const old={pid:t.pid,revision:t.acl,seq:t.rev};
  await grant(t,[{name:boss,role:'none'}]);
  checkScope(await api(boss,'oversight'),visible.filter(x=>x!==t.pid));
  await api(boss,'oversightHistory',old,403);
  await grant(t,[{name:boss,role:'reviewer'}]);await api(boss,'oversightHistory',old,403);
  for(const z of [t,v]){
   const a={...task(z,2),resource:'shared',percent:60};
   await manage(z,z.owner,a);z.work='T'+z.rev;
   await manage(z,a.owner,{kind:'deliver',id:z.work,reason:'核对低功耗唤醒时序'})
  }
  const q=await api(boss,'oversight');checkScope(q);
  assert.equal(q.clashes.length,1);assert.equal(q.clashes[0].sum,120);
  assert.deepEqual(q.work.filter(x=>x.review).map(x=>x.pid),[t.pid]);
  const approve=z=>({kind:'accept',id:z.work,approve:true,reason:'独立复核时序交付'});
  await api(boss,'manage',packet(v,boss,approve(v)),403);
  await manage(t,boss,approve(t));t.tasks++;
  await manage(v,v.reviewer,approve(v));v.tasks++;
  assert.equal((await api(boss,'oversight')).clashes.length,0);
  agg.checks.manager={authorized:9,hidden:1,independentReview:1,readOnlyRejected:1,oldCursorRejected:2,resourcePercent:120,extraGrants:8}
 }
 async function history(){
  const q=await api(boss,'oversight');checkScope(q);
  let pages=0,events=0;
  for(const r of q.rows){
   let before=0,next=r.seq;
   do{
    const view=await api(boss,'oversightHistory',{pid:r.pid,revision:r.revision,seq:r.seq,before,size:50});
    assert(view.items.length<=50&&view.items.length>0);
    for(const e of view.items){assert.equal(e.seq,next--);events++}
    before=view.before;pages++;
   }while(before);
   assert.equal(next,0)
  }
  const compact=Buffer.byteLength(JSON.stringify(q)),full=Buffer.byteLength(JSON.stringify(await api(boss,'portfolio')));
  assert(compact<full);
  agg.checks.history={pages,events,compactBytes:compact,fullBytes:full};
  console.log('PASS paged history',pages,events,compact,full)
 }
 return {boss,setup,history,checkScope}
};
