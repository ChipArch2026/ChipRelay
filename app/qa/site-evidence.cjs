'use strict';
const {verify,scopes}=require('../operations/site-evidence.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'chiprelay-site-check-')),input=path.join(root,'site.json'),sample=path.resolve(__dirname,'../operations/site-sample.json');
try{
 const fixture=JSON.parse(fs.readFileSync(sample,'utf8'));
 assert(!verify(sample).complete);
 const targets={rtoMinutes:120,rpoMinutes:15,p95Ms:1200,hours:8,users:100,projects:10};
 Object.assign(fixture,{site:'qa-site',project:'qa-chip',environment:'customer-site',simulated:false,roles:{sponsor:'qa-owner',lead:'qa-lead',designer:'qa-designer',verifier:'qa-reviewer'},targets,actual:{...targets,sourceHost:'qa-machine-a',restoreHost:'qa-machine-b',restoredDigestMatches:true}});
 fs.mkdirSync(path.join(root,'evidence'));
 for(const r of fixture.evidence){
  const buf=Buffer.from('SYNTHETIC UNIT TEST ONLY '+r.scope);
  fs.writeFileSync(path.join(root,r.file),buf);
  Object.assign(r,{site:fixture.site,project:fixture.project,by:'qa-lead',reviewedBy:'qa-reviewer',at:new Date(Date.now()-300000).toISOString(),expires:new Date(Date.now()+300000).toISOString(),pass:true,simulated:false,sha256:crypto.createHash('sha256').update(buf).digest('hex')})
 }
 const check=f=>{const v=structuredClone(fixture);f?.(v,v.evidence[0]);fs.writeFileSync(input,JSON.stringify(v));return verify(input)};
 assert.equal(check().complete,true);assert.equal(check().checkedFiles,scopes.length);
 const bad=[v=>v.roles.sponsor=v.roles.lead,v=>v.simulated=true,v=>v.evidence.pop(),v=>v.actual.hours=0,v=>v.actual.rtoMinutes=121,v=>v.actual.p95Ms=1201,v=>v.actual.restoreHost=v.actual.sourceHost,
  (v,a)=>a.by=a.reviewedBy,(v,a)=>a.site='other',(v,a)=>a.version='0.31.0',(v,a)=>a.file='evidence/../site.json',(v,a)=>a.expires=a.at,(v,a)=>a.simulated=true,(v,a)=>a.sha256='abc',(v,a)=>Object.assign(a,{file:v.evidence[1].file,sha256:v.evidence[1].sha256})];
 for(const f of bad)assert(!check(f).complete,String(f));
 fs.appendFileSync(path.join(root,fixture.evidence[0].file),'changed');assert(!check().complete);
 console.log('PASS offline evidence checks | blank template, synthetic complete fixture and '+(bad.length+1)+' disallowed cases, no site approval issued')
}finally{fs.rmSync(root,{recursive:true,force:true})}
