const fs=require('fs'),path=require('path');
process.chdir(__dirname);
require('./build-portfolio.cjs');
require('./process/build.cjs');
const rd=p=>fs.readFileSync(p,'utf8');
fs.writeFileSync('seed.js','const SEED='+JSON.stringify(rd('examples/checks.csv')).replaceAll('<','\\u003c')+';\nconst TEACHING_FLOW='+JSON.stringify(JSON.parse(rd('examples/workflow.json'))).replaceAll('<','\\u003c')+';\n');
const sample=JSON.stringify(JSON.parse(rd('examples/native-run.json'))).replaceAll('<','\\u003c');
fs.writeFileSync('sample.js','window.RelaySample='+sample+';\n');
const traces={};
for(const row of JSON.parse(sample).history){
 const folder='native/sample/'+row.id+'/',read=name=>{
  const raw=fs.readFileSync(folder+name);
  if(require('node:crypto').hash('sha256',raw)!==row.result.sha256[name])throw Error('Evidence mismatch: '+folder+name);
  return raw.toString('utf8')
 };
 const lines=read('waveforms.csv').trim().split(/\r?\n/),fields=lines.shift().split(','),idx=['time_ns','t5','t8','t16'].map(k=>fields.indexOf(k));
 if(idx.includes(-1)||lines.length!==3101)throw Error('Missing transient data');
 const points=lines.map(line=>{const v=line.split(',');return idx.map(i=>+v[i])});
 traces[row.id]={points,schematic:JSON.parse(read('evidence.json'))};
}
fs.appendFileSync('sample.js','window.RelayTraces='+JSON.stringify(traces).replaceAll('<','\\u003c')+';\n');
fs.appendFileSync('seed.js',rd('native-record.js')+'\nconst NATIVE_SAMPLE='+sample+';\n');
const rc=JSON.parse(rd('examples/RC-drive.json'));
const rcOrigin=require('node:crypto').hash('sha256',JSON.stringify(JSON.parse(rc.nodes.find(x=>x.type==='bench').config.plan)));
fs.appendFileSync('seed.js','const DRIVE_FLOW='+JSON.stringify(rc).replaceAll('<','\\u003c')+',DRIVE_HASH='+JSON.stringify(rcOrigin)+';\n');
const detail=rd('console.html').replace('<link rel="stylesheet" href="console.css">',()=>'<style>'+rd('console.css')+'</style>').replace(/<script src="(console|sample)\.js"><\/script>/g,(_,n)=>'<script>'+rd(n+'.js').replace(/<\/script/gi,'<\\/script')+'</script>');
fs.writeFileSync('原生优化实测.html',detail);
const analyses=JSON.parse(JSON.parse(rd('examples/workflow.json')).nodes.find(n=>n.type==='bench').config.plan).analyses;
const vts='const VT_WARM='+JSON.stringify(JSON.parse(rd('examples/feedback-warm.json'))).replaceAll('<','\\u003c')+',VT_AI='+JSON.stringify(JSON.parse(rd('examples/feedback.json'))).replaceAll('<','\\u003c')+',VT_ANALYSES='+JSON.stringify(analyses).replaceAll('<','\\u003c')+',VT_SAMPLE='+JSON.stringify(JSON.parse(rd('examples/vt-spectre.json'))).replaceAll('<','\\u003c')+',VT_NG='+JSON.stringify(JSON.parse(rd('examples/vt-ng.json'))).replaceAll('<','\\u003c')+';\n';
fs.writeFileSync('vt-seed.js',vts);
fs.appendFileSync('seed.js',rd('vt-record.js')+'\n'+vts+'\n'+rd('vt-browser.js')+'\n');
const vt=rd('vt.html').replace('</head>',()=>'<!-- fflate\n'+rd('fflate-LICENSE.txt')+'-->\n</head>').replace(/<link rel="stylesheet" href="([\w.-]+)">/g,(_,n)=>'<style>'+rd(n)+'</style>').replace(/<script src="([\w.-]+)"><\/script>/g,(_,n)=>'<script>'+rd(n).replace(/<\/script/gi,'<\\/script')+'</script>');
fs.writeFileSync('多工况验证.html',vt);
const example=JSON.parse(rd('examples/rc-live.json')),proof=JSON.parse(rd('examples/rc-proof.json'));
require('./study').matrix(example,example.binding);
const h=rd('index.html').replace('<link rel="stylesheet" href="hub.css">',()=>'<style>'+rd('hub.css')+'</style>').replace('<body>',()=>'<body><script>globalThis.relayRC='+JSON.stringify({record:example,when:proof.when}).replaceAll('<','\\u003c')+'</script>').replace('</head>',()=>'<!-- fflate\n'+rd('fflate-LICENSE.txt')+'-->\n</head>').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+rd('style.css')+'</style>').replace(/<script src="([\w.-]+)"><\/script>/g,(s,n)=>'<script>'+rd(n).replace(/<\/script/gi,'<\\/script')+'</script>');
fs.writeFileSync('ChipRelay.html',h);console.log('ChipRelay.html',Buffer.byteLength(h));
