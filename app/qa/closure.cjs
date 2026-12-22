'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),{EventEmitter}=require('events'),{PassThrough}=require('stream');
const R=require('../process/report.js'),V=require('../vt-record.js'),B=require('../linux-bridge.cjs'),F=require('../feedback.cjs');
const m=require('../process/reference/matchcraft-check.json');
const ref={pre:m.hashes['source.spice'],post:m.hashes['rc.spice']};
async function testBridge(mode){
 let starts=0,launched=0;
 const options={windows:true,delay:async()=>{},handshakeTimeout:30,spawn:(exe,argv)=>{
  const trial=++starts,nonce=argv.find(v=>/^relay_[a-f0-9]{32}$/.test(v));
  assert.equal(exe,'wsl.exe');assert.ok(nonce);assert.equal(argv.at(-1),'目录 with spaces');
  const p=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough(),stdin:new PassThrough(),kill(){p.emit('close',null,'SIGTERM')}});
  p.stdin.on('data',s=>{assert.equal(s.toString(),nonce+'\n');launched++;p.stdout.write('verified');if(mode!=='late')setImmediate(()=>p.emit('close',mode==='failed'?8:0))});
  if(mode!=='retry'||trial===3)setImmediate(()=>{p.stdout.write(nonce.slice(0,9));p.stdout.write(nonce.slice(9)+'\r\n')});
  return p
 }};
 const job=B.execute('test',['目录 with spaces'],50,options);
 if(mode==='retry')assert.equal(await job,'verified');else await assert.rejects(job);
 assert.equal(starts,mode==='retry'?3:1);assert.equal(launched,1)
}
(async()=>{
 for(const mode of ['retry','failed','late'])await testBridge(mode);
 for(const [name,valid,best] of [['feedback',[6,27,27],'r02'],['feedback-warm',[27,27,27],'r01']]){
  const x=require('../examples/'+name+'.json'),r=await V.review(x);assert.deepEqual(r.rows.map(q=>q.valid),valid);assert.equal(r.best.id,best);
  assert.equal(F.observations(r).length,3);
  for(const alter of [d=>d.basis.pop(),d=>d.measured[0].worst.gain_db++,d=>d.measured[0].locations.pm_deg='TT',d=>d.code='invalid',d=>d.promptHash='x']){
   const bad=structuredClone(x);alter(bad.history[2].decision);await assert.rejects(V.review(bad))
  }
 }
 const all={};
 for(const d of fs.readdirSync('process/data')){
  const r=await R.review(require('../process/data/'+d+'/summary.json'),ref);
  all[d]=r
 }
 for(const id of Object.keys(all).filter(d=>d.endsWith('-pre')))R.pair([all[id],all[id.replace('-pre','-post')]]);
 assert.equal(all['base-post'].passed,1);assert.equal(all['r68-post'].passed,12);assert.equal(all['r68-pre'].passed,10);
 for(const stage of ['pre','post']){
  const r=all['ib14-'+stage];assert.equal(r.rows.length,15);assert.equal(r.x.mode,'corners');
  assert.equal(r.rows.filter(q=>q.case[0]==='ss'&&!q.failed.length).length,3);
  assert.equal(all['r56-'+stage].passed,13)
 }
 assert.equal(all['ib14-pre'].passed,14);assert.equal(all['ib14-post'].passed,15);
 assert.equal(R.scheduled('full').length,45);assert.equal(R.scheduled('mm',1000).length,1000);
 assert.throws(()=>R.pair([all['base-pre'],all['r68-post']]));
 for(const change of [s=>s.jobs.pop(),s=>s.results.pop(),s=>s.loads[0]=7,s=>s.limits.pm_deg[1]=45,s=>s.core='x',s=>s.results[0].rows[0].power_uw=0,s=>delete s.results[0].files['t5.txt']]){
  const bad=structuredClone(all['r68-pre'].x);change(bad);bad.checksum=await R.checksum(bad);await assert.rejects(R.review(bad,ref))
 }
 const bad=structuredClone(all['base-post'].x);bad.results[0].rows[0].pm_deg++;await assert.rejects(R.review(bad,ref));
 console.log('PASS feedback, SKY matrices, tamper resistance, WSL retry / non-resubmission')
})().catch(e=>{console.error(e);process.exitCode=1})
