'use strict';
const fs=require('node:fs'),path=require('node:path');
const data=require('./circuit.cjs').example();
const packed={...data,rows:data.rows.map(({case:name,key,id,value,margin,error})=>[name,key,id,value,margin,error])};
fs.writeFileSync(path.join(__dirname,'circuit-example.js'),'window.CircuitExample='+JSON.stringify(packed).replaceAll('<','\\u003c')+';\n');
console.log('Verified SKY130A paired dataset',data.meta.total,data.meta.failed);
