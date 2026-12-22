'use strict';
// Build a portable ChipRelay design archive from measured, independently checked pilot data.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),C=require('../core');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const assert=(ok,why)=>{if(!ok)throw Error(why)};
const pid='IC251_RC',names=['输入滤波','接收端响应','独立参考通道'],limits=[3,4.5,1];
function read(root,rev){
 const dir=path.join(root,'r'+rev),meta=JSON.parse(fs.readFileSync(path.join(dir,'measurements.json'),'utf8'));
 assert(meta.format==='chiprelay-pilot-measurements/1'&&meta.revision===rev&&meta.cases.length===3,'实验编号或覆盖范围不一致');
 const files=Object.keys(meta.objects).sort();
 assert(files.join('|')==='bench/C100.cir|bench/C120.cir|bench/C80.cir|design/filter.inc|design/receiver.inc|design/reference.inc','实验文件清单不完整');
 for(const name of files)assert(sha(fs.readFileSync(path.join(root,'..','seed-r'+rev,name)))===meta.objects[name],'电路或测试台已变化');
 for(const [i,r] of meta.cases.entries()){
  assert(r.case===['C80','C100','C120'][i]&&r.ns.length===3,'工况顺序或实测数量不符');
  const raw=fs.readFileSync(path.join(dir,r.case+'.log'));
  assert(sha(raw)===r.logSHA256,'原始日志摘要不一致');
  for(const [j,t] of r.ns.entries()){
   const ms=[...raw.toString().matchAll(new RegExp('^td'+(j+1)+'\\s*=\\s*([0-9.eE+-]+)','gmi'))];
   assert(ms.length===1&&Number.isFinite(t)&&Math.abs(Number(ms[0][1])*1e9-t)<1e-6,'日志与测量结果不符')
  }
 }
 return meta
}
const plan=(i,user,r=1)=>({kind:'plan',plan:{name:names[i],owner:user,basis:['输入 R = '+(r===1?'1.0':'1.5')+' kΩ，C = 2 pF','单位增益隔离后接 1 kΩ / 1 pF','独立 1 kΩ / 1 pF'][i]+'。50% 输入至 50% 输出，负载系数 0.8、1、1.2。',cases:['C80','C100','C120'],deps:i===1?['M1']:[],metrics:[{key:'t50',op:'<=',unit:'ns',limit:limits[i]}]}});
function measurement(data,i,binding){
 const rows=data.cases.map(r=>[binding,r.case,'t50','ns',r.ns[i],'OK','ngspice/'+r.case+'.log#'+r.logSHA256].join(','));
 return {kind:'run',id:'M'+(i+1),binding,csv:['绑定版本,工况,指标,单位,实测,执行状态,来源',...rows].join('\n'),file:'R'+data.revision+'-M'+(i+1)+'.csv',revision:'ngspice · R'+data.revision+' · '+sha(JSON.stringify(data.objects)).slice(0,24)}
}
function build(root){
 const a=read(root,1),b=read(root,2),user='试点工程师',events=[];
 const changed=Object.keys(a.objects).filter(n=>a.objects[n]!==b.objects[n]);
 assert(changed.length===1&&changed[0]==='design/filter.inc','两版必须只改滤波电阻');
 assert(a.cases.every((r,i)=>b.cases[i].ns[0]>r.ns[0]&&b.cases[i].ns[1]>r.ns[1]&&r.ns[2]===b.cases[i].ns[2]),'实测变化与依赖关系不符');
 let p=C.blank();
 function add(action){
  const e={a:action,user,time:new Date().toISOString(),admin:true};
  p=C.apply(p,action,e);events.push(e)
 }
 add({kind:'create',pid,name:'IC251 · RC 前端试点',goal:'验证上游改版影响和测量证据。本档案来源为本地 ngspice，不代表 SOS 已签入或已获人工批准。'});
 for(let i=0;i<3;i++)add(plan(i,user));
 for(let i=0;i<3;i++)add(measurement(a,i,C.sig(p,p.mods[i])));
 add({...plan(0,user,2),id:'M1',reason:'输入滤波电阻由 1.0 kΩ 调整为 1.5 kΩ，其他输入保持一致'});
 const affected=p.mods.filter(m=>C.statuses(p)[m.id].stale).map(m=>m.id);
 assert(affected.join(',')==='M1,M2','复验范围异常');
 for(let i=0;i<2;i++)add(measurement(b,i,C.sig(p,p.mods[i])));
 assert(p.mods.every(m=>!C.statuses(p)[m.id].stale&&C.last(m).pass===3&&!m.review),'复验数据或评审状态异常');
 return {archive:{format:'chiprelay-1',events},affected,rounds:[a,b]}
}
module.exports={read,build,plan,measurement,pid};
if(require.main===module){
 const [root,out]=process.argv.slice(2);
 const r=build(path.resolve(root));
 fs.writeFileSync(out,JSON.stringify(r.archive,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('PASS 18 log measurements · changed M1 · retest '+r.affected.join(',')+' · M3 retained · 0 automatic approvals')
}
