'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),C=require('../core'),D=require('../decision'),K=require('../memory');
function read(name,origin){return JSON.parse(fs.readFileSync(fs.existsSync('examples/'+name)?'examples/'+name:'qa/'+origin,'utf8')).events}
const events=read('批量对照档案.json','batch-project.json'),rc=read('RC批量档案.json','RC-batch-project.json');
const states=[C.blank()];for(const e of events)states.push(C.apply(states.at(-1),e.a,e));
const at=events.findIndex(x=>x.a.kind==='batch'),[base,start,one,two,full,done]=states.slice(at),[a,first,second,third,pick]=events.slice(at).map(e=>e.a);
const m=p=>C.get(p,a.id),jobs=p=>C.orders(m(p)),next=p=>C.activeOrder(p,m(p)),owner=m(base).plan.owner;
const apply=(p,x,user=owner)=>C.apply(p,x,{user,team:true,admin:false,users:[owner,'执行','复核','他人']});
const proposal=a.ai.proposals[0],bad=patch=>apply(base,{...a,ai:{...a.ai,...patch}});
for(const patch of [{binding:'old'},{proposals:[proposal]},{proposals:Array(7).fill(proposal)},{proposals:[proposal,proposal]},{proposals:[proposal,{...a.ai.proposals[1],binding:'x'}]},{memoryRefs:['missing']},{plan:'edited'}])assert.throws(()=>bad(patch));
for(const patch of [{priority:'fake'},{owner:'gone'},{confirm:false},{uids:[a.uids[0],a.uids[0],a.uids[2]]}])assert.throws(()=>apply(base,{...a,...patch}));
assert.throws(()=>apply(base,a,'他人'),/负责人/);
const h=[K.excerpt(K.catalog(C,base).find(x=>!x.obsolete))];
const cited=apply(base,{...a,history:h,ai:{...a.ai,binding:D.token(C,base,m(base),h),memoryRefs:[h[0].key]}});
assert.equal(cited.citations.at(-1).items[0].key,h[0].key);
for(const p of [start,one,two,full]){
 assert.deepEqual(m(p).runs,m(base).runs);assert.deepEqual(m(p).review,m(base).review);
 assert.deepEqual(C.statuses(p),C.statuses(base));
 assert.throws(()=>apply(p,a));assert.throws(()=>apply(p,{kind:'approve',id:a.id,comment:'尚未决策'}));
 if(p!==full)for(const action of ['adopt','retain'])assert.throws(()=>apply(p,{...pick,action}),/尚未完成/);
}
assert.equal(next(start).n,first.n);assert.equal(next(one).n,second.n);assert.equal(next(two).n,third.n);
assert.throws(()=>apply(start,second),/过期/);
assert.throws(()=>apply(one,first),/过期/);
assert.throws(()=>apply(one,{...second,data:first.data}),/编号/);
assert.throws(()=>apply(full,{...pick,n:second.n}),/不能采用/);
assert.throws(()=>apply(full,{...pick,n:'missing'}),/过期/);
assert.throws(()=>apply(full,{...pick,confirm:false}),/确认/);
const cancelled=apply(one,{kind:'withdraw',id:a.id,n:second.n,reason:'结束整批'});
assert.ok(jobs(cancelled).every(x=>x.cancel));assert.equal(next(cancelled),undefined);
assert.ok(jobs(cancelled)[0].result);assert.throws(()=>apply(cancelled,second));
const stale=apply(one,{kind:'plan',id:a.id,plan:{...m(one).plan,basis:'换版'},reason:'核验'});
assert.throws(()=>apply(stale,second));assert.ok(jobs(stale).every(j=>C.orderStatus(stale,m(stale),j)==='版本过期'));
const kept=apply(full,{...pick,action:'retain'});assert.deepEqual(m(kept).runs,m(base).runs);
assert.deepEqual(m(kept).review,m(base).review);assert.equal(next(kept),undefined);
assert.deepEqual(jobs(done).map(j=>j.choice.action),['adopt','skip','skip']);
assert.deepEqual(D.ranking(jobs(full),'pm_deg').map(x=>x.j.n),[first.n,third.n]);
assert.equal(D.worst({cells:[{key:'power',value:2,margin:8},{key:'power',value:7,margin:3}]},'power').value,7);
assert.equal(C.last(m(done)).params.cc_pf,3);assert.equal(C.statuses(done).M3.code,'stale');
const alt=apply(full,{...pick,n:third.n});assert.equal(C.last(m(alt)).params.ib_ua,16);assert.equal(m(alt).runs.length,4);
assert.throws(()=>apply(alt,pick));assert.equal(C.last(m(alt)).measured,jobs(alt)[2].result.seq);
const r=rc.reduce((p,e)=>C.apply(p,e.a,e),C.blank()),orders=C.orders(r.mods[0]).filter(x=>x.group);
assert.equal(orders.length,2);assert.equal(orders[1].choice.action,'adopt');
for(const j of orders)for(const round of j.result.rounds)for(const [i,c] of round.cells.entries()){
 const reference=1-Math.exp(-100e-6/(round.params.r_ohm*[100e-9,200e-9][i]));
 assert.ok(Math.abs(reference-c.value)<5e-6,'RC step disagrees with analytical solution');
}
console.log('PASS batch: baseline isolation, gates, recovery, stale versions, alternate pick, 36 amplifier logs + 8 RC logs independently checked against step response');
