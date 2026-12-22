'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const read=n=>fs.readFileSync(path.join(__dirname,n)),json=n=>JSON.parse(read(n));
const h=b=>crypto.hash('sha256',b),m=json('reference/matchcraft-check.json'),doc=json('reference/readback.json');
const gds=read('reference/layout.gds'),ref={pre:m.hashes['source.spice'],post:m.hashes['rc.spice']};
if(m.drc!==0||!m.lvs||!m.pex_complete||h(gds)!==doc.gds||doc.opens||doc.shorts)throw Error('Physical evidence');
for(const n of ['source.spice','rc.spice','ext.spice','layout.gds','lvs.log'])if(h(read('reference/'+n))!==m.hashes[n])throw Error(n);
const runs={},waves={};
for(const dir of fs.readdirSync(path.join(__dirname,'data')).sort()){
 const prefix='data/'+dir+'/',s=json(prefix+'summary.json'),key=dir.replace(/-(post|pre)$/,'');
 if(ref[s.stage]!==s.core||!dir.endsWith('-'+s.stage))throw Error(dir);
 (runs[key]??=[]).push(s);
 for(const [i,g] of s.results.entries())for(const [name,hash] of Object.entries(g.files)){
  if(!/^(?:[at](?:5|8|16)\.txt|bench\.cir|\.spiceinit)$/.test(name))throw Error(name);
  const b=read(prefix+'job'+String(i).padStart(3,'0')+'/'+name);
  if(h(b)!==hash)throw Error('Invalid file '+dir+' '+name);
  if(name.startsWith('t')){
   const p=b.toString().trim().split(/\r?\n/).map(l=>l.trim().split(/\s+/).map(Number));
   waves[hash]=p.filter((r,j)=>j%5===0||j===p.length-1).map(r=>[+(r[0]*1e9).toFixed(4),+r[1].toFixed(8)])
  }
 }
}
const seed={ref,m,doc,runs,waves,gds:gds.toString('base64')};
const html=read('view.html').toString().replace('/*STYLE*/',()=>read('view.css').toString()).replace('/*DATA*/',()=>'const SKY='+JSON.stringify(seed).replaceAll('<','\\u003c')+';').replace('/*CODE*/',()=>['report.js','gds.js','view.js'].map(n=>read(n).toString()).join('\n').replace(/<\/script/gi,'<\\/script'));
fs.writeFileSync(path.join(__dirname,'../工艺与版图验证.html'),html);
console.log('SKY130A',Object.keys(runs),Object.keys(waves).length,'unique traces')
