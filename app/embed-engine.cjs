'use strict';
// Build from our local ChipSkills distribution. The generated engine is retained in the portable package.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const root=path.resolve(__dirname,'../chipskills-studio');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const licenses='ChipRelay 0.5.0 includes the offline ngspice 46 WebAssembly runtime from the local ChipSkills build. The reader-edition download instructions in the original notes below apply only to the separate reader edition.\n\n'+['component-notes.txt','wrapper-LICENSE.txt','ngspice-COPYING.txt'].map(f=>read('vendor/'+f)).join('\n');
const code=['search','skill-core','bench','engine'].map(f=>read(f+'.js')).join('\n');
const worker=z.gzipSync(Buffer.from(require(path.join(root,'runtime.cjs'))()),{level:9}).toString('base64');
fs.writeFileSync(path.join(__dirname,'engine.js'),"// ChipSkills 1.0 · offline test runner\nconst RelayEngine=(()=>{\n"+code+"\nreturn {run:StudioCore.run,worker:'"+worker+"',licenses:"+JSON.stringify(licenses)+"};\n})();\n");
fs.writeFileSync(path.join(__dirname,'engine-notices.txt'),licenses);
