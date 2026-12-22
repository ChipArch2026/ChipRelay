'use strict';
// Isolated portfolio fixture. All projects, identities, readings and model responses are test data.
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {fixture}=require('./oversight.cjs'),{prep}=require('./skills.cjs');
const P=require('../portfolio'),R=require('../product'),T=require('../tech-review'),E=require('../circuit-policy'),snap=require('../snapshot.cjs');
async function main(){
 let calls=0,wrong=false;
 const model=http.createServer(async(req,res)=>{
  let raw='';for await(const c of req)raw+=c;
  calls++;
  const msg=JSON.parse(raw),rows=JSON.parse(msg.messages[1].content).evidence;
  const content=JSON.stringify({focus:rows[0].ref,why:'影响范围',check:'对照复验',hypothesis:wrong?'同意放行':'锁定窗口可能使用了不同的计数起点',nextCheck:'核对基准沿，重测并分别对照产品和模块上限'});
  res.end(JSON.stringify({choices:[{message:{content}}]}))
 });
 await new Promise(ok=>model.listen(0,'127.0.0.1',ok));
 try{
  await fixture(async q=>{
   const {api,apply,manage,boss,designer,reviewer,root,restart,plan}=q;
   const project=async()=> (await api(boss,'portfolio')).projects.find(p=>p.pid==='A');
   const board=async()=> (await api(boss,'oversight')).rows.find(r=>r.pid==='A');
   const spec={kind:'productPlan',name:'产品锁定判据',mid:'M1',key:'lock',op:'<=',limit:40,stage:3,conditions:['Nom','Cold'],source:'QA-PRD PRIVATE KEEP LOCAL',reason:'工业版',due:P.add(P.today(),-2)};
   const decide=(id,revision)=>({kind:'productDecision',id,revision,approve:true,reason:'确认产品条款'});
   await prep(q,'A');
   await manage('A',boss,{...spec,conditions:['125°C','125 °C']},400);
   const initial=await board();
   await manage('A',boss,spec);await manage('A',reviewer,decide('PR001',1));
   const first=await project();
   const v=R.evaluate(first.state,first)[0],row=v.rows[1],items=T.scan(first.state,first);
   assert.deepEqual([row.value,row.margin,row.moduleMargin,v.productMet,v.failed,v.moduleFailed,v.passed],[35,5,-3,true,0,1,false]);
   assert.equal(items.filter(x=>x.level===0).length,1);
   assert.equal(items.find(x=>x.level===0).type,'circuit');
   assert(!T.packet(items).some(x=>x.issue==='产品限值超限'));
   for(const [value,limit,prod,mod] of [[25,40,false,false],[25,24,true,false],[35,40,false,true],[35,28,true,true],[32,32,false,false]]){
    const copy=structuredClone(first),m=copy.mods[0];
    m.productRows[1].value=value;m.productRows[1].error=mod?'超限':'';
    copy.state.products[0].versions[0].plan.limit=limit;
    const r=R.evaluate(copy.state,copy)[0].rows[1];
    assert.deepEqual([r.productFail,r.moduleFail],[prod,mod])
   }
   console.log('PASS independent limits | 35 vs 32 and 40, four combinations, equality, no false product P0');
   await manage('A',boss,{...spec,id:'PR001',revision:1,limit:28,conditions:['Nom','Cold','125°C']});
   await manage('A',reviewer,decide('PR001',2));
   const p=await project(),scanned=T.scan(p.state,p),high=scanned.filter(x=>x.level===0);
   assert.equal(high.length,1);assert.equal(high[0].signal,'产品与模块均超限');assert.equal(high[0].bounds.实测,35);
   assert.equal(high[0].bounds.产品裕量,-7);assert.equal(high[0].bounds.模块裕量,-3);
   const summary=await board();assert.equal(summary.open,initial.open+2);assert.equal(summary.late,initial.late+2);
   assert(P.brief([p]).some(t=>t.includes('PR001')&&t.includes('已超期')));
   const head={pid:'A',stamp:['A',p.version,p.revision,p.state.rev]};
   await api(designer,'techPreview',head,403);
   const preview=await api(boss,'techPreview',head),serial=JSON.stringify(preview.input);
   assert(!serial.includes('PRIVATE')&&!serial.includes('private-path')&&!serial.includes(designer));
   assert(serial.includes('产品裕量')&&serial.includes('模块裕量'));assert.equal(calls,0);
   const req={...head,binding:preview.binding,confirm:true};
   await api(boss,'techAdvice',{...req,confirm:false},409);assert.equal(calls,0);
   wrong=true;await api(boss,'techAdvice',req,502);
   wrong=false;const answer=await api(boss,'techAdvice',req);
   assert(answer.advice.nextCheck.includes('核对'));
   await manage('A',boss,{kind:'techPublish',receipt:answer.receipt,reason:'采用证据定位与待验证假设'});
   assert((await project()).state.techReviews[0].ai.advice.hypothesis.includes('窗口'));
   console.log('PASS deduplicated risk, anonymous preview, scoped authorization, explicit confirmation, rejected signoff text, cited hypothesis and check');
   await manage('A',boss,{...spec,name:'第二份要求',limit:29,conditions:['125 °C']});
   await manage('A',reviewer,decide('PR002',1));
   let current=await project(),pool=R.backlog(current.state,current);
   assert.equal(pool.length,2);assert.equal(pool.find(t=>t.condition==='125°C').ids.length,2);
   const task={kind:'task',productTasks:pool.map(t=>t.id),name:'锁定周期复验批次',resource:'验证席位 01',owner:designer,start:P.add(P.today(),-3),end:P.today(),percent:70,deliverable:'新读数'};
   await manage('A',designer,task,403);await manage('A',boss,task);
   const job=(await project()).state.work.at(-1),id=job.id;
   assert.equal(job.productRefs.length,3);assert.equal((await board()).open,initial.open+1);
   assert.equal((await board()).late,initial.late+1);
   assert((await api(boss,'oversight')).clashes.some(c=>c.jobs.some(j=>j.pid==='A'&&j.id===id)));
   await manage('A',boss,task,409);
   await manage('A',designer,{kind:'deliver',id,reason:'缺测时不能提交'},409);
   await restart();assert.equal((await project()).state.work.at(-1).productRefs.length,3);
   await apply('A',designer,{kind:'plan',id:'M1',plan:{...plan(2),cases:['Nom','Cold','125 °C']},reason:'工程计划补全'});
   await manage('A',designer,{kind:'contract',mid:'M1',fields:Object.fromEntries(Object.keys(E.fields).map(k=>[k,'QA2-'+k])),reason:'增加高温'});
   await manage('A',reviewer,{kind:'contractDecision',mid:'M1',approve:true,reason:'独立核对'});
   const b=(await project()).mods[0].electrical.binding;
   const csv=['绑定版本,工况,指标,单位,实测,执行状态,来源',...['Nom','Cold','125 °C'].map((c,i)=>[b,c,'lock','cyc',24+i,'OK','report-'+i].join(','))].join('\n');
   await apply('A',designer,{kind:'run',id:'M1',csv,binding:b,file:'full.csv',revision:'R2'});
   await apply('A',designer,{kind:'submit',id:'M1',comment:'已补测'});
   await manage('A',designer,{kind:'deliver',id,reason:'等待独立工程复核'},409);
   await apply('A',reviewer,{kind:'approve',id:'M1',comment:'复核工况和数值'});
   current=await project();
   const x=R.evaluate(current.state,current)[0];assert.equal(x.rows[2].value,26);assert.equal(x.rows[2].engineeringCase,'125 °C');
   assert.equal(R.tasks(current.state,current).length,0);
   const simulated=structuredClone(current);
   simulated.mods[0].caseNames.push('125°C');assert.match(R.evaluate(simulated.state,simulated)[0].rows[2].problem,/不唯一/);
   for(const [a,z] of [['SS 125°C / 1.8 V','SS 125°C / 1.6 V'],['SS 125°C / 50 fF','SS 125°C / 80 fF'],['SS 125°C','FF 125°C'],['-125°C','125°C'],['125°C slow','125°C fast']])assert.notEqual(R.caseKey(a),R.caseKey(z));
   await manage('A',designer,{kind:'deliver',id,reason:'提交 R2 三工况'});
   await manage('A',designer,{kind:'accept',id,approve:true,reason:'本人不可验收'},403);
   await manage('A',reviewer,{kind:'accept',id,approve:true,reason:'独立复核通过'});
   assert.equal((await board()).open,initial.open);
   console.log('PASS schedule, backlog, deadlines, resource collisions, 3 requirements / 2 readings / 1 batch, independent acceptance; 125 °C mapped, ambiguity and distinct corners preserved');
   assert.equal(R.evaluate(current.state,current)[0].outcome,'整改复测达标');
   let revision=2;
   for(const kind of ['waiver','temporary']){
    await manage('A',boss,{...spec,id:'PR001',revision,conditions:['Nom','Cold'],reason:'临时范围试验'});
    revision++;
    const proposal={...decide('PR001',revision),changeRef:'CR-TEST-'+revision,confirmChange:true,disposition:kind,safeguards:'只允许非生产评估，到期复验高温'};
    await manage('A',reviewer,{...proposal,expires:P.add(P.today(),-1)},400);
    await manage('A',reviewer,{...proposal,expires:P.add(P.today(),4)});
    const exception=await project(),r=R.evaluate(exception.state,exception)[0];
    assert(r.hold&&!r.passed&&r.q.conditions.length===3);assert(R.blockers(exception.state,exception).some(v=>v.includes('PR001')));
    assert.equal(R.baseline(exception.state,exception).removed,0);
    const old=structuredClone(exception);old.state.products[0].versions.at(-1).expires=P.add(P.today(),-1);
    assert.match(R.evaluate(old.state,old)[0].label,/已到期/)
   }
   await manage('A',boss,{...spec,id:'PR001',revision,limit:28,conditions:['Nom','Cold','125°C'],reason:'恢复原判据并解除临时决定'});
   await manage('A',reviewer,decide('PR001',++revision));
   const finish=await project();assert(R.evaluate(finish.state,finish)[0].passed);
   console.log('PASS both temporary decisions keep original criteria, expiration and reapproval required');
   const out=path.join(root,'copied');await snap.snapshot(root,out);await snap.verify(out);
   const corrupt=new DatabaseSync(path.join(out,'relay.sqlite'));
   try{
    const state=(await project()).state;state.work.at(-1).productRefs=[];
    corrupt.prepare('UPDATE management SET data=? WHERE pid=?').run(JSON.stringify(state),'A')
   }finally{corrupt.close()}
   await assert.rejects(snap.audit(path.join(out,'relay.sqlite')),/复测排期/);
   console.log('PASS restart, snapshot integrity including model input and batch links, altered batch rejected')
  },{model:'isolated-fixture',endpoint:'http://127.0.0.1:'+model.address().port+'/v1/chat/completions'})
 }finally{model.closeAllConnections();await new Promise(ok=>model.close(ok))}
}
main().catch(e=>{console.error(e);process.exitCode=1});
