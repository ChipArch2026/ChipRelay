'use strict';
const fs=require('node:fs'),path=require('node:path'),C=require('../core'),base=path.join(__dirname,'../examples/ic251-rc');
const {rounds,affected,archive}=require('./records.cjs').build(path.join(base,'measurements'));
const saved=JSON.parse(fs.readFileSync(path.join(base,'ChipRelay-IC251-RC.json'),'utf8'));
const p=saved.events.reduce((p,e)=>C.apply(p,e.a,e),C.blank());
if(!p.mods.every(m=>C.last(m).pass===3&&!C.statuses(p)[m.id].stale&&!m.review)||JSON.stringify(saved.events.map(e=>e.a))!==JSON.stringify(archive.events.map(e=>e.a)))throw Error('Measurement archive mismatch');
const data=JSON.stringify(rounds.map(r=>r.cases.map(c=>c.ns)));
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ChipRelay · IC251 工程联调记录</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f7f6;color:#173c38;font:15px/1.75 "Segoe UI","Microsoft YaHei",sans-serif}main{max-width:1050px;margin:auto;padding:30px 24px 62px}header,.line,.tabs,.legend,.links{display:flex;align-items:center;flex-wrap:wrap;gap:9px}header,.line{justify-content:space-between}header{padding-bottom:20px;border-bottom:1px solid #cfdedb;color:#496863}header b{font-size:20px;color:#0a594b}h1{font-size:clamp(25px,4.2vw,39px);line-height:1.3;margin:22px 0 7px;letter-spacing:-.03em}h2{font-size:20px;margin:0}p{margin:6px 0;color:#496863}section{background:white;border:1px solid #d9e5e1;border-radius:15px;margin:17px 0;padding:23px 26px}small{font-size:13px;color:#56716e}button,a{font:inherit;cursor:pointer;border-radius:7px;border:1px solid #cfdfdb;padding:6px 15px;background:white;color:#085947;text-decoration:none}button[aria-pressed=true],a.primary{background:#086451;border-color:#086451;color:white}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:17px}.fact{background:#edf7f3;padding:14px 16px;border-radius:10px;overflow-wrap:anywhere}.fact b{display:block;font-size:18px}.warn{color:#884510;background:#fff5e4}.legend{font-size:13px;margin:14px 0 5px}.mark{width:15px;height:9px;border-radius:4px;background:#8dada6;display:inline-block}.new{background:#08745e}.module{padding:16px 0;border-top:1px solid #e4ece9}.module b{font-size:16px}.barrow{display:grid;grid-template-columns:27px 1fr 86px;align-items:center;gap:9px;font-size:13px;font-variant-numeric:tabular-nums}.barrow span:last-child{text-align:right}.track{height:12px;background:#eef3f2;border-radius:4px}.bar{height:100%;border-radius:4px;transition:width .2s}.links{margin:16px 0 0}.delta{color:#05634f}footer{margin-top:16px;color:#53756f;font-size:13px}code{font:14px Consolas,monospace}a:hover,button:hover{outline:2px solid #8fd4bc}
@media(max-width:680px){main{padding:15px}section{padding:16px}.cards{grid-template-columns:1fr}.fact{padding:10px 14px}.tabs{margin-top:8px}button,a{padding:6px 11px}header b{font-size:17px}.module b{font-size:15px}.barrow{grid-template-columns:24px 1fr 74px}}
</style><main><header><b>芯构　/　ChipRelay 0.20.0</b><small>IC251　·　2026 年 12 月 20 日　·　实测归档</small></header>
<h1>RC 前端工程联调记录</h1><p>输入滤波电阻由 1.0 kΩ 调整为 1.5 kΩ。三条通道使用同一输入阶跃，统计从输入到输出的 50% 交越延时。</p>
<section><div class="line"><h2>SOS 工程库</h2><small>原厂 SOS 8.1.1 · 采集时状态</small></div>
<div class="cards"><div class="fact"><small>主服务 · 已响应</small><b>CR18LAB</b></div><div class="fact"><small>项目 · 已核对仓库路径</small><b>rc_frontend</b></div><div class="fact warn"><small>工作区 · 未完成注册</small><b>27018　授权不可用</b></div></div>
<p>ChipRelay 已经通过原厂 SOS Manager 读取站点和工程。客户端无法签出 <code>clio_sos</code>。以下 R1、R2 为本地实验编号，均未签入 SOS。本页只显示归档数据。</p></section>
<section><div class="line"><h2>改版影响与复验</h2><div class="tabs" aria-label="负载系数"><button data-i="0">80%</button><button data-i="1">100%</button><button data-i="2">120%</button></div></div>
<p>只改动 M1。M2 使用 M1 的输出，M3 走独立输入。两版各实测三个负载点，M3 用作对照。</p>
<div class="legend"><i class="mark"></i>R1　1.0 kΩ　<i class="mark new"></i>R2　1.5 kΩ　<span>统一量程 0–4 ns</span></div><div id="rows" aria-live="polite"></div>
<small>ngspice 41 · 27 °C · 共 18 个数值。与解析计算的最大差异小于 0.006 ps。采用理想器件，未使用工艺模型。</small></section>
<section><h2>工程证据</h2><p>工程档案保留首版三组测量和第二版 M1、M2 的复验，M3 的第二版对照数据留在原始日志中。未生成任何人工审批。</p>
<div class="links"><a class="primary" href="ChipRelay-IC251-RC.json" download>下载工程档案</a><a id="old" href="">R1 原始日志</a><a id="new" href="">R2 原始日志</a><a href="seed-r2/design/filter.inc">查看改版电路</a></div></section>
<footer>在 ChipRelay 单机工程工作区导入 JSON 可重放工程。工程库、工作区和审批回执的现场状态须从团队版重新核查。</footer>
</main><script>
const rounds=${data},ids=['C80','C100','C120'],names=['M1　输入滤波','M2　接收端响应','M3　独立参考通道'];
function draw(i){
 document.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.i===i)));
 document.querySelector('#rows').innerHTML=names.map((n,j)=>{
 const pair=rounds.map(r=>r[i][j]),diff=pair[1]-pair[0];
 return '<div class="module"><div class="line"><b>'+n+'</b><span class="delta">'+(j===2?'对照一致 · 保留原证据':(j?'下游复验':'直接变更')+'　+'+diff.toFixed(3)+' ns')+'</span></div>'+pair.map((v,k)=>'<div class="barrow"><span>R'+(k+1)+'</span><div class="track"><div class="bar mark '+(k?'new':'')+'" style="width:'+v*25+'%"></div></div><span>'+v.toFixed(4)+' ns</span></div>').join('')+'</div>'
 }).join('');
 ['old','new'].forEach((id,k)=>document.getElementById(id).href='measurements/r'+(k+1)+'/'+ids[i]+'.log')
}
document.querySelectorAll('button').forEach(b=>b.onclick=()=>draw(+b.dataset.i));draw(1);
</script></html>`;
fs.writeFileSync(path.join(base,'联调实测.html'),html);
console.log('Verified RC experiment, local archive, 18 measurements and selective retest:',affected);

