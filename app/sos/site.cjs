'use strict';
// Site-side setup only. Never exposed over the team's HTTP service.
const fs=require('node:fs'),{parseArgs}=require('node:util'),{invoke,readConfig,fingerprint}=require('./connector.cjs');
function check(value,message){if(!value)throw Error(message)}
async function setup(argv){
 const text={type:'string'};
 const {values:v}=parseArgs({args:argv,options:{
  wsl:text,env:text,server:text,project:text,root:text,object:{type:'string',multiple:true},pid:text,owner:text,save:text,help:{type:'boolean'}
 }});
 if(v.help)return {usage:'node sos/site.cjs [--wsl DISTRO] [--env /path/to/environment.sh] [--server SOS_SRV --project sos_project] [--root /path/to/workarea --object M1=design/core.cir --pid CHIP --owner lead --save /path/to/new.json]'};
 const config=v.wsl?{transport:'wsl',distribution:v.wsl}:{transport:'local'};
 const profile=v.env?{envFile:v.env}:{};
 check(!!v.server===!!v.project,'请同时提供 --server 与 --project');
 if(v.server){profile.server=v.server;profile.project=v.project;profile.verifyManager=true}
 if(!v.root){
  check(!v.object&&!v.pid&&!v.owner&&!v.save,'生成配置需要同时指定工作区根目录、对象、项目、负责人和新配置文件');
  return invoke(config,profile,{op:v.server?'health':'site'})
 }
 check(v.root.startsWith('/')&&v.object?.length&&v.pid&&/^[\w-]{1,48}$/.test(v.pid)&&v.owner?.trim()&&v.save,'需要 Linux 工作区绝对路径、对象、项目编号、负责人和新配置文件');
 check(!fs.existsSync(v.save),'配置文件已存在，请指定新的输出路径');
 const objects=v.object.map(pair=>{
  const match=/^(M[1-9]\d*)=(.+)$/.exec(pair);
  check(match,'对象格式应为 M1=design/core.cir');return {mid:match[1],path:match[2]}
 });
 const b={...profile,owner:v.owner.trim(),root:v.root,objects,allowDownload:false};
 const live=await invoke(config,b,{op:'discover'});
 check(live.server&&live.project&&live.rows.length===objects.length&&live.rows.every((r,i)=>r.clean&&r.mid===objects[i].mid&&r.path===objects[i].path),'工作区未通过核对，未写配置');
 b.server=live.server;b.project=live.project;if(live.repoId)b.repoId=live.repoId;
 config.projects={[v.pid]:b};readConfig(config);
 fs.writeFileSync(v.save,JSON.stringify(config,null,2)+'\n',{flag:'wx',mode:0o600});
 return {version:live.version,server:live.server,project:live.project,count:live.rows.length,digest:fingerprint(live),workareaVerified:true,download:false,publish:false}
}
module.exports=setup;
if(require.main===module)setup(process.argv.slice(2)).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1});

