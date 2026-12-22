'use strict';
// QA-only cluster entry point. Never imported by the normal service. Only this throw-away
// worker can stop itself, on a unique test request, immediately before or after COMMIT.
const cluster=require('node:cluster'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dir=fs.realpathSync(path.dirname(process.env.RELAY_DATA));
if(path.dirname(dir)!==fs.realpathSync(os.tmpdir())||!path.basename(dir).startsWith('relay-scale-')||
   path.basename(process.env.RELAY_DATA)!=='working'||!fs.existsSync(path.join(dir,'shift-fixture.json')))throw Error('Temporary test cluster required');
if(cluster.isWorker){
 const {DatabaseSync}=require('node:sqlite'),base=DatabaseSync.prototype.exec;
 const probes=JSON.parse(fs.readFileSync(path.join(dir,'shift-fixture.json'),'utf8'));
 let armed=true;
 DatabaseSync.prototype.exec=function(sql,...args){
  if(armed&&sql==='COMMIT'&&this.prepare("SELECT 1 FROM sqlite_master WHERE name='management_receipts'").get()){
   for(const [when,id] of Object.entries(probes)){
    const file=path.join(dir,when+'.json');
    if(fs.existsSync(file)||!this.prepare("SELECT 1 FROM management_receipts WHERE request=? AND actor='u000'").get(id))continue;
    if(when==='after')base.call(this,sql,...args);
    fs.writeFileSync(file,JSON.stringify({pid:process.pid,when,id}),{flag:'wx'});
    process.exit(86)
   }
   if(['before','after'].every(k=>fs.existsSync(path.join(dir,k+'.json'))))armed=false
  }
  return base.call(this,sql,...args)
 }
}
require('../cluster.cjs');
