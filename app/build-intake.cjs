'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const I=require('./intake'),L=require('./intake-lib.cjs');
const base=path.join(__dirname,'examples/ic251-rc');
function history(rev){
 const output=path.join(base,'measurements/r'+rev),root=path.join(base,'seed-r'+rev);
 const src=JSON.parse(fs.readFileSync(path.join(output,'measurements.json'),'utf8'));
 assert.equal(src.revision,rev);assert.equal(src.cases.length,3);
 const spec={mode:'ngspice',tool:'ngspice',stage:'pre',inputs:src.objects,
  jobs:src.cases.map(x=>({name:x.case,bench:'bench/'+x.case+'.cir',log:x.case+'.log'})),
  metrics:src.modules.map((m,i)=>({alias:'td'+(i+1),rawUnit:'s',unit:'ns',key:m.name,limit:m.limitNs,op:'<='}))};
 const files={};
 for(const [file,hash] of Object.entries(spec.inputs)){
  const data=fs.readFileSync(path.join(root,file));assert.equal(L.sha(data),hash);files[file]=data.toString('utf8')
 }
 const records=src.cases.map(c=>{
  const data=fs.readFileSync(path.join(output,c.case+'.log'));assert.equal(L.sha(data),c.logSHA256);
  return [c.case,{hash:c.logSHA256,text:data.toString('utf8'),exit:0}]
 });
 const r=I.evaluate(spec,'IC251-R'+rev,new Map(records));
 assert.equal(r.valid,9);
 for(const x of r.rows)assert(Math.abs(x.value-src.cases.find(c=>c.case===x.case).ns[+x.alias.slice(2)-1])<1e-10);
 return {spec,records,files,id:r.run,rev}
}
function build(){
 const samples=[history(1),history(2)];
 fs.writeFileSync(path.join(__dirname,'intake-sample.js'),'window.IntakeSamples='+JSON.stringify(samples).replaceAll('<','\\u003c')+';\n');
 console.log('Verified IC251 history | 12 input files, 6 original logs, 18 measurements')
}
module.exports={history,build};build();
