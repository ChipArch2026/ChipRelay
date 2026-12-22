'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
function render(a){
 const $=id=>document.getElementById(id),fmt=n=>typeof n==='number'?n.toLocaleString('zh-CN',{maximumFractionDigits:1}):'—';
 const el=(t,s)=>{const n=document.createElement(t);if(s!==undefined)n.textContent=s;return n};
 const set=(id,text)=>$(id).textContent=text;
 const {timeline:w,checks:c,mixed:m,total:t}=a,r=c.restore,h=c.recovery,z=c.collisions,rev=c.revocation;
 const short=a.mode==='smoke',shift=a.profile==='shift',long=shift&&a.plannedSeconds>=28800;
 set('cadence','目标间隔 '+fmt(a.intervalMs/1000)+' 秒。每轮 100 人同时发起操作，其中 10 人写入。每隔 6 轮再核对 10 份回执。拖动滑块或点选曲线可查看单轮数据。');
 set('ver','CHIPRELAY   /   '+a.version);
 set('mode',short?'短测通过 · 未验证自然到期':long?'连续 8 小时隔离验收通过':'隔离负载通过');
 set('date',new Date(a.started).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' 北京时间');
 set('intro',a.subjects+' 个模拟身份在 '+a.projects+' 个电路项目中轮流分派、提交和复核任务。'+fmt(w.length)+' 轮混合读写持续 '+fmt(a.measuredSeconds)+' 秒，恢复后逐条核对了 '+fmt(r.receiptsMatched)+' 份管理回执。');
 function tile(l,v,s){const d=el('div');d.append(el('small',l),el('strong',v),el('span',s));$('metrics').append(d)}
 tile('混合请求成功',fmt(m.ok)+' / '+fmt(m.requests),'包含核对回执的重复请求');
 tile('响应时间 P95',fmt(m.p95)+'\u00a0ms','P50 '+fmt(m.p50)+'\u00a0ms   ·   P99 '+fmt(m.p99)+'\u00a0ms');
 tile('独立复核完成',fmt(r.closed)+' 项','分派、交付、复核均已记录');
 tile('恢复后缺失',fmt(r.missing)+' 份',fmt(r.receiptsMatched)+' 份回执已逐条核对');
 const max=Math.max(1,...w.map(x=>x.p99)),top=Math.ceil(max/50)*50,x=i=>w.length<2?500:i*1000/(w.length-1),y=n=>196-n/top*182;
 function svg(tag,props){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(props))e.setAttribute(k,String(v));$('chart').append(e);return e}
 for(const n of [0,.25,.5,.75,1])svg('line',{x1:0,x2:1000,y1:y(top*n),y2:y(top*n),stroke:'#dfe8e5','stroke-dasharray':'4 4'});
 for(const [key,col] of [['p99','#a95f24'],['p95','#008064'],['p50','#5f7796']]){
  const pts=w.map((d,i)=>x(i)+','+y(d[key])).join(' ');
  if(key==='p95')svg('polygon',{points:'0,196 '+pts+' 1000,196',fill:'#14997718'});
  svg('polyline',{points:pts,fill:'none',stroke:col,'stroke-width':key==='p95'?2.8:1.7,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'})
 }
 const cursor=svg('line',{y1:2,y2:200,stroke:'#152f2b','stroke-width':2,'stroke-dasharray':'5 4'});
 set('cap',top+' ms');set('last','第 '+w.length+' 轮');
 const slider=$('wave');slider.max=w.length;slider.value=w.length;
 function update(){
  const i=Number(slider.value)-1,d=w[i];
  for(const k of ['x1','x2'])cursor.setAttribute(k,x(i));
  set('selected','第 '+d.wave+' 轮  ·  '+d.sec+' s');
  set('detail',d.ok+' 次成功，新增 '+d.writes+' 次写入。P50 / P95 / P99 为 '+[d.p50,d.p95,d.p99].map(fmt).join(' / ')+' ms。整轮耗时 '+fmt(d.durationMs)+' ms，主机可用内存 '+fmt(d.freeMiB)+' MiB。'+(a.connectionPolicy?'复用 '+fmt(d.reused)+' 次，新握手 '+fmt(d.handshakes)+' 次。':''))
 }
 slider.oninput=update;update();
 const slow=w.reduce((best,item)=>item.p95>best.p95?item:best);
 set('slow','查看最慢一轮 · 第 '+slow.wave+' 轮，P95 '+fmt(slow.p95)+' ms');
 $('slow').onclick=()=>{slider.value=slow.wave;update()};
 $('chart').onclick=e=>{const b=$('chart').getBoundingClientRect();slider.value=Math.round((e.clientX-b.left)/b.width*(w.length-1))+1;update()};
 function fact(title,detail,done=true){const li=el('li');if(!done)li.className='skip';li.append(el('b',title),el('div',detail));$('facts').append(li)}
 fact('同版本竞争',z.engineeringPairs+' 组工程计划、'+z.pairs+' 组管理任务同时提交。各组仅写入一次，另 '+(z.engineeringConflicts+z.conflict)+' 次返回版本冲突，'+z.changedPayloadRejected+' 次同编号换内容被拒绝。');
 fact('项目隔离与撤权',c.outOfScope+' 次跨项目读取被拒。临时撤回 '+rev.subjects+' 人权限后，旧回执失效，恢复只读权限后仍不可写入。');
 if(shift){
  const g=c.manager,j=c.history,d=c.duration;
  fact('一名负责人跨项目工作','查看 '+g.authorized+' 个授权项目，另 1 个项目保持不可见。识别共享验证席位占用 '+g.resourcePercent+'%，完成有权项目的独立复核，拒绝只读项目审批。撤权和重新授权后都拒绝旧记录页。');
  for(const f of c.inFlight)fact(f.when==='before'?'提交前中断，原请求补写':'提交后丢失回包，回读原回执','从断开连接到重建连接并确认结果用时 '+fmt(f.retryMs)+' ms。'+(f.servedBeforeReady?'替代进程就绪前已确认结果。':'替代进程就绪后确认结果。')+'对应事件 '+f.events+' 条，替代进程 '+fmt(f.replacementMs)+' ms 后就绪。');
  fact('管理历史与调度摘要',fmt(j.pages)+' 页共 '+fmt(j.events)+' 条记录，序号连续。最终调度摘要 '+fmt(j.compactBytes)+' 字节，全量项目响应 '+fmt(j.fullBytes)+' 字节。比较的是未压缩响应体。');
  fact('首尾时间对比','首尾各取 '+d.first.waves+' 轮，每轮 P95 的中位数分别为 '+fmt(d.first.medianWaveP95)+' 和 '+fmt(d.last.medianWaveP95)+' ms。最大轮次间隔 '+fmt(d.maxGapSec)+' 秒。主机可用内存最低采样值 '+fmt(d.minHostFreeMiB)+' MiB。');
  if(a.connectionPolicy)fact('混合负载的连接复用','复用已有连接 '+fmt(m.reused)+' 次，完成 '+fmt(m.handshakes)+' 次新握手。服务端与客户端的空闲时限分别为 '+fmt(a.connectionPolicy.serverIdleMs/1000)+' 和 '+fmt(a.connectionPolicy.clientIdleMs/1000)+' 秒。对意外传输失败不做自动重试。');
  const hours=new Map();
  for(const v of w){
   const hour=Math.min(Math.max(1,Math.ceil(a.plannedSeconds/3600)),Math.floor(v.sec/3600)+1);
   if(!hours.has(hour))hours.set(hour,[]);
   hours.get(hour).push(v)
  }
  $('segments').hidden=false;
  for(const [n,xs] of hours){
   const q=xs.map(x=>x.p95).sort((a,b)=>a-b),end=xs.at(-1);
   row('hours',[n,xs.length,xs.reduce((n,x)=>n+x.ok,0),q[Math.ceil(q.length/2)-1],q.at(-1),end.dbKiB,end.walKiB]);
  }
 }
 else fact('服务进程替换','在两轮之间停止一个测试副本，新副本就绪并核对原回执共用 '+fmt(c.replacement.replacementReadyMs)+' ms。未测试请求进行中的无损切换。');
 fact('计算任务接替',h.naturalLease?'首个样本保存后停止续约。约 '+fmt(h.detectedAfterSec)+' 秒后检查到执行权到期，发起续跑到复核用时 '+fmt(h.resumeMs)+' ms。两节点合计完成 '+h.samples+' 个样本，旧节点迟到回传被拒。':'短测在保存首个样本后取消任务，未验证自然到期及接替。',h.naturalLease);
 fact('运行中备份',c.online?'第 7 轮并行生成快照，核对 '+fmt(c.online.events)+' 条管理事件与 '+fmt(c.online.receipts)+' 份回执。':'本次运行未覆盖第 7 轮的并行快照。',!!c.online);
 fact('结束后恢复','备份、校验、恢复及摘要比对用时 '+fmt(r.elapsedMs)+' ms。恢复库的成员、设计变更和管理回执已对账。');
 if(c.transportPairs){
  $('connections').hidden=false;
  c.transportPairs.forEach(({cold,warm},i)=>row('pairs',[i+1,cold.p95,cold.handshakeP95,warm.p95,warm.reused+' / '+warm.requests]))
 }
 const labels={oversight:'跨项目调度',portfolio:'项目总览',manage:'管理写入及重试',read:'工程履历',permissions:'权限范围',access:'项目成员',circuitDetail:'电路详情',knowledge:'设计知识',memory:'工程经验',runList:'计算任务',list:'项目清单'};
 function row(id,items){const tr=el('tr');for(const s of items)tr.append(el('td',typeof s==='number'?fmt(s):s));$(id).append(tr)}
 function ops(){
  const k=$('opSort').value;$('ops').replaceChildren();
  for(const o of a.operations.slice().sort((v,b)=>b[k]-v[k]))row('ops',[labels[o.op]||o.op,o.requests,o.p50,o.p95,o.p99,o.max])
 }
 $('opSort').onchange=ops;ops();
 for(const d of a.teamSummary)row('project',[d.project,d.engineering,d.management,d.closed,d.replays]);
 set('stats','全程 '+fmt(t.requests)+' 次用户 API 请求中，'+fmt(t.ok)+' 次成功、'+fmt(t.denied)+' 次按预期拒绝访问、'+fmt(t.conflicts)+' 次按预期拒绝冲突。另有 '+fmt(a.injectedDisconnects||0)+' 次受控断连，单独记录。意外传输错误 '+fmt(a.transportErrors)+' 次。计算节点单独通信，未计入。');
 set('boundary','单机回环网络，TLS 1.3，两个服务进程共享 SQLite WAL。每个项目初始有 1 名负责人、5 名工程师、2 名复核人和 2 名只读成员。'+(shift?'其中一名负责人还获得另外 7 个项目的复核权限和 1 个项目的只读权限。两次在途故障注入均在混合轮次开始前完成。':'')+'测量表为构造数据，计算接替使用内置 RC 算例。未验证百人并行仿真、多机容灾、生产身份系统或真实流片工程。耗时受主机活动及连接建立影响。');
 set('env',a.platform+'  ·  Node '+a.node+'  ·  '+a.cpuSlots+' 个可用逻辑 CPU  ·  开始时主机可用内存 '+fmt(a.startFreeMiB)+' MiB。客户端同时在途请求峰值 '+fmt(a.peakClientRequests)+'。');
 set('id','运行编号 '+a.runId);set('digest','恢复快照 SHA-256  '+r.hash);
}
function report(a,target){
 assert(a.format==='chiprelay-enterprise-run/1'&&a.status==='passed'&&a.timeline.length&&a.checks.restore,'需要一份完成且通过校验的运行记录');
 const {mixed:m,checks:c,teamSummary:teams,timeline:w,total:t}=a;
 const sum=(arr,k)=>arr.reduce((total,v)=>total+v[k],0);
 assert(a.subjects===100&&a.projects===10&&teams.length===10&&new Set(teams.map(x=>x.project)).size===10&&c.outOfScope===100);
 assert(a.transportErrors===0&&t.requests===t.ok+t.denied+t.conflicts&&m.requests===m.ok&&m.ok===sum(w,'ok')&&m.ok===sum(a.operations,'ok'));
 assert(w.every((v,i)=>v.wave===i+1&&v.ok===v.requests&&v.ok===(i%6?100:110)&&v.writes===10&&[v.p50,v.p95,v.p99,v.max].every(n=>Number.isFinite(n)&&n>=0)&&v.p50<=v.p95&&v.p95<=v.p99&&v.p99<=v.max));
 assert(c.restore.missing===0&&c.restore.receiptsMatched===sum(teams,'management')&&c.restore.closed===sum(teams,'closed')&&c.restore.counts.managementReceipts===c.restore.receiptsMatched&&c.restore.counts.managementEvents===c.restore.receiptsMatched);
 assert(c.replacement.replay&&c.revocation.subjects===10&&c.collisions.engineeringConflicts===10&&c.collisions.conflict===10);
 assert(a.mode==='smoke'?!c.recovery.naturalLease:a.mode==='sustained'&&c.recovery.naturalLease&&c.recovery.lateRejected&&c.recovery.samples===4&&c.online&&c.online.events===c.online.receipts);
 if(a.connectionPolicy)assert(a.connectionPolicy.unexpectedRetries===0&&m.reused===sum(w,'reused')&&m.handshakes===sum(w,'handshakes')&&w.every(v=>v.reused>=0&&v.handshakes>=0&&v.reused+v.handshakes<=v.requests));
 if(c.transportPairs)assert(c.transportPairs.length===3&&c.transportPairs.every(({cold,warm})=>cold.handshakes===100&&cold.reused===0&&cold.ok===100&&warm.ok===100&&warm.reused+warm.handshakes===100&&cold.handshakeP95>=0));
 if(a.profile==='shift'){
  assert(a.injectedDisconnects===2&&c.inFlight.length===2&&c.inFlight.every((x,i)=>x.when===(i?'after':'before')&&x.replayed===!!i&&x.events===1&&x.retryMs>=0&&x.replacementMs>=0));
  assert(c.manager.authorized===9&&c.manager.hidden===1&&c.manager.extraGrants===8&&c.manager.independentReview===1&&c.manager.readOnlyRejected===1&&c.manager.oldCursorRejected===2&&c.manager.resourcePercent===120);
  const visible=teams.filter(x=>x.project!=='IC10');
  assert(c.history.events===sum(visible,'management')&&c.history.pages===visible.reduce((n,x)=>n+Math.ceil(x.management/50),0)&&c.history.compactBytes>0&&c.history.compactBytes<c.history.fullBytes);
  assert(a.intervalMs>=1000&&a.intervalMs<=30000&&a.measuredSeconds>=a.plannedSeconds&&w.every((x,i)=>x.sec>=0&&(!i||x.sec>=w[i-1].sec)&&x.sec<=a.measuredSeconds));
  const gap=Math.max(...w.slice(1).map((v,i)=>v.sec-w[i].sec));
  assert(c.duration.maxGapSec===gap);
  if(a.plannedSeconds>=28800)assert(w[0].sec<120&&w.at(-1).sec>=a.plannedSeconds-120&&gap<=120&&w.length>=Math.floor(a.plannedSeconds*1000/a.intervalMs*.95));
 }
 const data=JSON.stringify(a).replaceAll('<','\\u003c').replaceAll('&','\\u0026').replaceAll('>','\\u003e');
 const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ChipRelay · 百人多项目验收</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1f5f3;color:#143830;font:15px/1.65 "Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}main{max-width:1140px;margin:auto;padding:32px 28px 60px}header,section{border-radius:18px;background:white;margin-bottom:18px;padding:26px 32px;border:1px solid #dfe8e4}header{background:#0c3732;color:white;padding:32px 36px;border:0}.bar,.row,.legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.bar,.row{justify-content:space-between}.bar{font-size:13px;letter-spacing:1px;color:#a5e6d0}#mode{border:1px solid #47887b;border-radius:30px;padding:4px 13px;color:#bff9dd;font-weight:600}h1{margin:20px 0 6px;line-height:1.35;font-size:clamp(26px,3.4vw,40px);letter-spacing:.02em}p{margin:8px 0;color:#4c6760}header p{max-width:800px;color:#dcf0e9;font-size:16px}#metrics{display:grid;grid-template-columns:1.65fr 1fr 1fr 1fr;gap:20px;border-top:1px solid #35625c;margin-top:24px;padding-top:20px}#metrics small,#metrics span,#date{color:#a9cdc3;font-size:13px}strong{display:block;font-size:clamp(23px,2.25vw,31px);line-height:1.45;margin:4px 0}h2{font-size:21px;line-height:1.45;margin:0}h2 i{font:600 13px "Segoe UI";color:#00705b;margin-right:11px;vertical-align:3px}.legend{font-size:13px;gap:16px}.legend b{color:#00725b}.legend span:first-child{color:#5f7796}.legend span:last-child{color:#a95f24}.plot{margin:23px 6px 0 62px;position:relative}.plot small{position:absolute;right:calc(100% + 10px);top:0;white-space:nowrap;color:#59726b}.plot small+small{top:181px}svg{width:100%;height:202px;display:block;overflow:visible;cursor:crosshair}input{width:100%;margin:0;accent-color:#087661;cursor:pointer}.range{display:flex;justify-content:space-between;font-size:12px;color:#506962}button{border:none;color:#006955;border-bottom:1px solid #b4d7ce;padding:2px 0;margin-top:11px;background:transparent;font:inherit;font-size:14px;cursor:pointer}button:hover{color:#00382f}aside{display:flex;align-items:center;gap:18px;margin-top:16px;padding:14px 18px;border-radius:10px;background:#eaf6f1;color:#105546;font-size:14px}aside b{white-space:nowrap}ul{list-style:none;padding:0;display:grid;grid-template-columns:1fr 1fr;column-gap:32px;margin:6px 0 0}li{border-bottom:1px solid #e4ede9;padding:15px 0}li div{font-size:14px;color:#45625a;margin-top:4px}li b:before{content:'✓';color:#08765f;margin-right:9px}li.skip b:before{content:'—';color:#aa743a}select{font:inherit;font-size:14px;color:inherit;padding:6px 10px;border:1px solid #b5cfc3;border-radius:8px;background:white}.table{overflow:auto;margin-top:14px}table{width:100%;border-collapse:collapse;text-align:right;font-size:14px;white-space:nowrap}th,td{padding:9px 13px;border-bottom:1px solid #e5eeea}th{color:#385a51;background:#f1f6f4}td:first-child,th:first-child{text-align:left}#ops td:nth-child(4){color:#096552;font-weight:600}.foot{font-size:13px;color:#4d6962;overflow-wrap:anywhere}.foot p{margin-top:11px}.foot div{font-family:Consolas,monospace}a{color:#b7f9e2}nav{display:flex;flex-wrap:wrap;gap:20px;margin-top:18px;font-size:14px}
@media(max-width:820px){main{padding:14px}header,section{padding:20px}#metrics{grid-template-columns:1.35fr 1fr;gap:16px 9px}ul{grid-template-columns:1fr}aside{display:block}aside b{display:block;margin-bottom:5px}#metrics span{display:block;font-size:12px}.plot{margin-left:50px}.plot small{font-size:11px}svg{height:152px}.plot small+small{top:131px}th,td{padding:7px;font-size:13px}h2{font-size:19px}.bar{font-size:12px}header p{font-size:14px}}
@media(max-width:480px){main{padding:9px}header,section{padding:17px 15px;border-radius:14px;margin-bottom:12px}strong{font-size:clamp(15px,4.45vw,20px)}#metrics{grid-template-columns:1.35fr 1fr}#mode{padding:3px 9px}body{font-size:14px}.legend{gap:12px}.table table{font-size:12px}th,td{padding:7px 4px;font-size:12px}}
@media print{main{padding:0}body{background:white}header{print-color-adjust:exact}section,li,tr{break-inside:avoid}select,input,nav{display:none}}
</style><main>
<header><div class="bar"><b id="ver"></b><span id="mode"></span></div>
<h1>百人多项目验收</h1><small id="date"></small><p id="intro"></p><div id="metrics"></div><!--release-links--></header>
<section><div class="row"><h2><i>01</i>每轮响应时间</h2><div class="legend"><span>━ P50</span><b>━ P95</b><span>━ P99</span></div></div>
<p id="cadence"></p>
<div class="plot"><small id="cap"></small><small>0</small><svg id="chart" viewBox="0 0 1000 202" preserveAspectRatio="none" role="img" aria-label="各轮响应时间分位数折线图"></svg>
<input type="range" min="1" id="wave" aria-label="选择测试轮次"><div class="range"><span>第 1 轮</span><span id="last"></span></div></div>
<button id="slow" type="button"></button><aside aria-live="polite"><b id="selected"></b><span id="detail"></span></aside></section>
<section><h2><i>02</i>冲突、权限与恢复</h2><ul id="facts"></ul></section>
<section hidden id="segments"><h2>分时段观察</h2><p>以混合读写开始时间为零点，按小时分组。补齐任务周期的尾轮计入最后一组。中位和最高两列取各轮 P95，单位为毫秒。数据库和 WAL 列为该时段末的文件大小，单位为 KiB。</p><div class="table"><table><thead><tr><th>小时</th><th>轮次</th><th>成功</th><th>中位</th><th>最高</th><th>数据库</th><th>WAL</th></tr></thead><tbody id="hours"></tbody></table></div></section>
<section><div class="row"><h2><i>03</i>混合读写接口</h2><select id="opSort" aria-label="接口排序"><option value="requests">按请求量降序</option><option value="p95">按 P95 降序</option><option value="p99">按 P99 降序</option></select></div>
<p>单位为毫秒。P95 表示 95% 的成功请求在该时间内返回。分位数由全部相应请求计算，排除准备、故障演练和最终核对。</p>
<div class="table"><table><thead><tr><th>操作</th><th>次数</th><th>P50</th><th>P95</th><th>P99</th><th>最长</th></tr></thead><tbody id="ops"></tbody></table></div></section>
<section hidden id="connections"><h2>新建与复用连接</h2><p>每组使用相同的 100 个身份查询项目权限。先清空客户端连接池，再立即重复查询。耗时单位为毫秒。建连耗时从发起请求到 TLS 握手完成，包含客户端排队。该对照在混合负载开始前完成。</p><div class="table"><table><thead><tr><th>组</th><th>首轮 P95</th><th>建连 P95</th><th>重复 P95</th><th>复用数</th></tr></thead><tbody id="pairs"></tbody></table></div></section>
<section><h2><i>04</i>各项目交付记录</h2><p>包含预置阶段。重试列只统计混合读写期间的回执重放，不增加管理事件。</p>
<div class="table"><table><thead><tr><th>项目</th><th>工程事件</th><th>管理事件</th><th>已复核</th><th>重试</th></tr></thead><tbody id="project"></tbody></table></div></section>
<section class="foot"><h2><i>05</i>测试条件与适用范围</h2><p id="stats"></p><p id="env"></p>
<p id="boundary"></p>
<div id="id"></div><div id="digest"></div></section></main><script>(${render.toString()})(${data});</script></html>`;
 fs.writeFileSync(target,html);
}
module.exports=report;
if(require.main===module){
 const [src,dst]=process.argv.slice(2);
 assert(src&&dst&&require('node:path').resolve(src)!==require('node:path').resolve(dst),'使用 node qa/scale-report.cjs acceptance.json acceptance.html');
 report(JSON.parse(fs.readFileSync(src,'utf8')),dst);
}
