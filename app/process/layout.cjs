'use strict';
// Eight functional devices, using parallel 1.8 V SKY130 unit cells. Bias and compensation are external.
const fs=require('node:fs'),path=require('node:path'),child=require('node:child_process');
function cell(w=8){
 if(![4,6,8,12,16].includes(w))throw Error('Input width outside domain');
 const rows=['.subckt RELAY8 VP VM OUT VDD VSS BIAS VX'];
 for(const [n,d,g,s,b,k,unit,nf] of [
  ['1','VD','VM','TAIL','VSS','n',w>8?w/2:w,w>8?2:1],
  ['2','VX','VP','TAIL','VSS','n',w>8?w/2:w,w>8?2:1],
  ['3','VD','VD','VDD','VDD','p',6,1],
  ['4','VX','VD','VDD','VDD','p',6,1],
  ['5','TAIL','BIAS','VSS','VSS','n',6,1],
  ['6','OUT','VX','VDD','VDD','p',6,16],
  ['7','OUT','BIAS','VSS','VSS','n',6,8],
  ['8','BIAS','BIAS','VSS','VSS','n',6,1]
 ])for(let i=0;i<nf;i++)rows.push('M'+n+'_'+(i+1)+' '+[d,g,s,b,k+'mos','w='+unit+'u','l=1u'].join(' '));
 return rows.join('\n')+'\n.ends RELAY8\n'
}
function build(out,engine,profile,w){
 const dir=path.resolve(out);fs.mkdirSync(dir,{recursive:false,mode:0o700});
 fs.writeFileSync(path.join(dir,'core.spice'),cell(w),{flag:'wx'});
 fs.writeFileSync(path.join(dir,'rules.json'),JSON.stringify({columns:8,order:'input',optimize:false}),{flag:'wx'});
 child.execFileSync(process.execPath,[path.resolve(engine,'scale.cjs'),'layout',path.resolve(profile),path.join(dir,'design'),path.join(dir,'core.spice'),path.join(dir,'rules.json'),'RELAY8','--flat'],{windowsHide:true,stdio:'inherit'})
}
module.exports={cell,build};
if(require.main===module)build(process.argv[2],process.argv[3],process.argv[4],Number(process.argv[5]||8));
