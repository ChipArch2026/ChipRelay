'use strict';
// Exercise the actual transport handlers without starting WSL, SOS or the vendor tools.
const test=require('node:assert/strict'),{EventEmitter}=require('node:events');
const cp=require('node:child_process'),original=cp.spawn;
let fault;
cp.spawn=()=>{
 const child=new EventEmitter();child.stdout=new EventEmitter();child.stdin=new EventEmitter();
 child.stdin.end=()=>queueMicrotask(()=>{
  if(fault.data)child.stdout.emit('data',Buffer.from(fault.data));
  child.emit('close',fault.code??0,fault.signal||null)
 });
 return child
};
const mod=require.resolve('../sos/connector.cjs');
const {invoke}=require(mod);
cp.spawn=original;delete require.cache[mod];
(async()=>{
 for(const [f,pat] of [
  [{code:17},/异常退出 \(17\)/],[{signal:'SIGTERM'},/中止 \(SIGTERM\)/],
  [{data:''},/未返回内容/],[{data:'{"sensitive-path":'},/格式不完整/],
  [{data:'{}'},/必要字段/],[{data:'{"ok":true,"result":{}}',code:5},/异常退出/]
 ]){
  fault=f;
  await test.rejects(invoke({}, {},{op:'publish'}),e=>e.status===503&&pat.test(e.message)&&e.message.includes('先只读核对')&&!e.message.includes('sensitive-path'))
 }
 fault={data:'{"ok":true,"result":{"rev":"8"}}'};
 test.equal((await invoke({}, {},{op:'receipt'})).rev,'8');
 console.log('PASS six transport faults, redaction, no automatic write retry, valid response')
})().catch(e=>{console.error(e);process.exitCode=1});
