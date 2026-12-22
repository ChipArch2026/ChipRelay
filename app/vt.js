'use strict';
(()=>{
 const $=s=>document.querySelector(s),V=RelayVT,N=RelayNative;
 const fmt=n=>String(+n.toPrecision(6)),esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const table=(heads,body)=>`<div class="scroll"><table class="numbers"><thead><tr>${heads.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
 const opt=(v,t,on)=>`<option value="${v}" ${on?'selected':''}>${t}</option>`;
 const metric=k=>V.metrics.find(m=>m.key===k);
 const delta=(m,v)=>(m.op==='>='?1:-1)*(v-m.limit);
 const bound=m=>(m.op==='>='?'≥ ':'≤ ')+m.limit;
 let x,report,r,k='ugbw_mhz',load=0,focus,ctrl;
 const error=e=>$('#error').textContent=e?.message||'';
 async function show(data){
  const review=await V.review(data);
  report=review;x=data;r=review.best||review.rows[0];k='ugbw_mhz';load=0;focus=r.worst[k].num;
  $('#origin').textContent=(data===VT_WARM||data===VT_AI||data===VT_SAMPLE||data===VT_NG?'随包实测':'验证记录')+'　·　'+(x.engine==='spectre'?'Spectre':'ngspice 46')+'　/　'+x.run;
  error();draw()
 }
 function draw(){
  const {best,rows,cfg}=report,m=metric(k),w=r.worst[k],c=r.cases[focus];
  const cells=V.grid.map(g=>r.cases.filter(o=>o.key===g.key&&(!load||o.load===load)).sort((u,v)=>delta(m,u.values[k])-delta(m,v.values[k]))[0]);
  const values=cells.map(z=>delta(m,z.values[k])),min=Math.min(...values),max=Math.max(...values);
  $('#warmSample').classList.toggle('picked',x===VT_WARM);$('#aiSample').classList.toggle('picked',x===VT_AI);$('#ng').classList.toggle('picked',x===VT_NG);$('#sample').classList.toggle('picked',x===VT_SAMPLE);
  const goal=best?'在达标候选中，'+best.id+' 的最低交越频率最高，为 '+fmt(best.worst.ugbw_mhz.value)+' MHz。':'没有候选同时满足所有工况和优化目标。';
  const chosen=r.cases[w.num];
  const trace=x.control?`<section class="card"><h2>最差工况反馈</h2>${table(['轮次','选点方式','依据','复验后未达工况','最低交越位置'],rows.map((a,i)=>{const d=x.history[i].decision;return `<tr><td>${a.id}</td><td>${i?esc(d.model||'工程规则')+' · '+esc(d.code):'基线'}</td><td>${i?'前 '+i+' 轮最差值和位置':'初始参数'}</td><td>${a.cases.filter(c=>c.bad.length||c.goals.length).length}/27</td><td>${V.label(a.cases[a.worst.ugbw_mhz.num])}</td></tr>`}).join(''))}<p class="hint">推荐仅在本轮已测候选中产生。可切换到 ngspice 实测，比较上一版的三个固定候选。</p></section>`:'';
  $('#view').innerHTML=`<div class="readout ${best?'':'warn'}"><b>${goal}</b>　目标为功耗 ≤ ${cfg.power} µW、交越频率 ≥ ${cfg.speed} MHz。</div>
  <section class="card"><div class="between"><h2>候选对照</h2><small>点击候选编号切换下方工况。硬门限和优化目标分别判定。</small></div>
  ${table(['候选','W / Ib / Cc (µm / µA / pF)','达标工况','硬性检查','最低交越 MHz','最小相位裕度 °','最高功耗 µW','全部要求'],rows.map(z=>`<tr class="${r===z?'chosen':''}"><td><button data-id="${z.id}" class="${r===z?'picked':''}">${z.id}</button></td><td>${N.signature(z.params).replaceAll('/',' / ')}</td><td>${z.valid}/27</td><td>${z.passed}/189</td>${['ugbw_mhz','pm_deg','power_uw'].map(a=>`<td><button class="metric" data-pick="${a}" data-row="${z.id}">${fmt(z.worst[a].value)}</button></td>`).join('')}<td class="${z.ok?'good':'bad'}">${z.ok?'满足':z.valid===27?'目标未达':'硬指标未达'}</td></tr>`).join(''))}</section>
  ${trace}<div class="layout"><section class="card">
  <div class="between"><h2>${r.id} · 电压与温度</h2><small>${bound(m)} ${m.unit}</small></div>
  <div class="controls"><select id="metric" aria-label="查看指标">${V.metrics.map(a=>opt(a.key,a.name+' · '+a.unit,a.key===k)).join('')}</select>
  <select id="load" aria-label="查看负载">${opt(0,'各格取最差负载',!load)}${V.loads.map(v=>opt(v,v+' pF',v===load)).join('')}</select></div>
  <div class="heat"><small>V / °C</small>${V.temperatures.map(t=>'<small>'+t+' °C</small>').join('')}
  ${cells.map((z,i)=>{const v=z.values[k],n=r.cases.indexOf(z),l=values[i];return (i%3?'':'<small>'+(z.mv/1000).toFixed(2)+' V</small>')+`<button data-case="${n}" class="${l<0?'fail ':''}${focus===n?'focus':''}" data-level="${max===min?1:Math.round(2*(l-min)/(max-min))}">${fmt(v)}<small>${z.load} pF${l<0?' · 超限':''}</small></button>`}).join('')}</div>
  <p class="hint">颜色表示所选指标的裕量。绿色越深，裕量越大。橙色代表超限。</p>
  <p class="hint">全部负载最差值为 <b>${fmt(w.value)} ${m.unit}</b>，出现在 ${V.label(chosen)}。</p></section>
  <section class="card"><h2>${V.label(c)}</h2><p>${!c.bad.length?'7 项硬指标通过':c.bad.length+' 项硬指标超限'}${c.goals.length?'　·　优化目标未达':''}</p>
  ${table(['指标','门限','实测','裕量'],V.metrics.map(a=>{const d=delta(a,c.values[a.key]);return `<tr class="${a.key===k?'chosen':''}"><td>${a.name} · ${a.unit}</td><td>${bound(a)}</td><td>${fmt(c.values[a.key])}</td><td class="${d<0?'bad':'good'}">${d>0?'+':''}${fmt(d)}</td></tr>`}).join(''))}
  </section></div>
  ${x.control?`<details><summary>每轮反馈和候选依据 · ${esc(x.control.state)}</summary><pre>${esc(JSON.stringify(x.history.map(h=>h.decision),null,2))}</pre></details>`:''}
  <details><summary>查看每项指标的最差工况与超限次数</summary>
  ${table(['指标','最差读数','最差工况','裕量','超限工况'],V.metrics.map(a=>{const z=r.worst[a.key];return `<tr><td><button class="metric" data-pick="${a.key}" data-row="${r.id}">${a.name}</button></td><td>${fmt(z.value)} ${a.unit}</td><td>${V.label(r.cases[z.num])}</td><td>${fmt(z.margin)}</td><td>${r.bad.filter(b=>b.k===a.key).length} / 27</td></tr>`}).join(''))}</details>
  <details><summary>当前工况的${x.engine==='spectre'?'波形与网表摘要':'网表与原始仿真日志'}</summary><pre>${esc(proof(c))}</pre></details>`;
  $('#metric').onchange=e=>{k=e.target.value;selectWorst()};
  $('#load').onchange=e=>{load=+e.target.value;selectWorst()}
 }
 function selectWorst(){
  const m=metric(k),o=r.cases.filter(c=>!load||c.load===load).sort((a,b)=>delta(m,a.values[k])-delta(m,b.values[k]))[0];
  focus=r.cases.indexOf(o);draw()
 }
 function proof(c){
  const g=x.history[report.rows.indexOf(r)].result.groups.find(a=>a.key===c.key);
  if(x.engine==='spectre')return JSON.stringify({id:r.id,netlist:r.netlist,group:c.key,sha256:g.sha256},null,2);
  return RelayBench.decks(r.params,g,c.load).map((d,i)=>d.text+'\n'+g.logs[V.loads.indexOf(c.load)][i]).join('\n\n')
 }
 $('#view').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.case!==undefined){focus=+b.dataset.case;draw();return}
  r=report.rows.find(z=>z.id===(b.dataset.id||b.dataset.row));if(b.dataset.pick){k=b.dataset.pick;load=0}selectWorst()
 };
 const save=(name,s,mime)=>{const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([s],{type:mime}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
 $('#json').onclick=()=>save(x.run+'.json',JSON.stringify(x,null,2),'application/json');
 $('#csv').onclick=()=>{
  const data=[['候选','W_um','Ib_uA','Cc_pF','VDD_V','温度_C','负载_pF','指标','单位','条件','限值','实测','裕量','硬门限通过','优化目标通过']];
  for(const row of report.rows)for(const c of row.cases)for(const a of V.metrics){
   const d=delta(a,c.values[a.key]);data.push([row.id,row.params.w,row.params.ib,row.params.cc,c.mv/1000,c.temp,c.load,a.key,a.unit,a.op,a.limit,c.values[a.key],d,d>=0,!c.goals.length])
  }
  save(x.run+'.csv','\ufeff'+data.map(a=>a.join(',')).join('\r\n'),'text/csv')
 };
 $('#warmSample').onclick=()=>show(VT_WARM).catch(error);$('#aiSample').onclick=()=>show(VT_AI).catch(error);$('#ng').onclick=()=>show(VT_NG).catch(error);$('#sample').onclick=()=>show(VT_SAMPLE).catch(error);$('#print').onclick=()=>print();$('#open').onclick=()=>$('#file').click();
 $('#file').onchange=async e=>{try{const f=e.target.files[0];if(f){N.need(f.size<=16000000,'记录超过 16 MB');await show(JSON.parse(await f.text()))}}catch(err){error(err)}finally{e.target.value=''}};
 $('#proposals').innerHTML=VT_SAMPLE.plan.map((q,i)=>`<div class="rowopts"><label><input type="checkbox" ${i===2?'checked':''}>${q.id}</label>${Object.entries(N.domain).map(([key,opts],j)=>`<label>${['W (µm)','Ib (µA)','Cc (pF)'][j]}<select name="${key}">${opts.map(v=>opt(v,v,v===q.params[key])).join('')}</select></label>`).join('')}</div>`).join('');
 $('#cancel').onclick=()=>ctrl?.abort();
 $('#start').onclick=async()=>{
  if(ctrl)return;ctrl=new AbortController();error();$('#progress').textContent='';
  const rows=Array.from(document.querySelectorAll('.rowopts')).flatMap((el,i)=>el.querySelector('input').checked?[{id:VT_SAMPLE.plan[i].id,params:Object.fromEntries(Array.from(el.querySelectorAll('select')).map(t=>[t.name,+t.value]))}]:[]);
  const lock=value=>{for(const el of document.querySelectorAll('#proposals input,#proposals select,#start,#open,#sample,#ng,#aiSample,#warmSample'))el.disabled=value;$('#cancel').hidden=!value};
  lock(true);
  try{
   const next=await RelayBench.run(rows,{signal:ctrl.signal,tick:(i,total,txt)=>$('#progress').textContent=i+' / '+total+'　'+txt});
   await show(next);$('#progress').textContent='已复算 '+rows.length*54+' 次分析，请导出 JSON 留存。'
  }catch(e){error(e);$('#progress').textContent=''}finally{ctrl=null;lock(false)}
 };
 const nonce=$('meta[name=relay]').content;
 if(location.hostname==='127.0.0.1'&&nonce.length===48){
  $('#autoPanel').hidden=false;$('#localHint').hidden=true;$('#auto').open=true;
  $('#halt').onclick=()=>ctrl?.abort();
  $('#begin').onclick=async()=>{
   if(ctrl)return;ctrl=new AbortController();const signal=ctrl.signal;
   const status=s=>$('#autoState').textContent=s;
   const lock=v=>{for(const el of document.querySelectorAll('#autoPanel input,#autoPanel select,#begin,#proposals input,#proposals select,#start,#open,#ng,#sample,#aiSample,#warmSample'))el.disabled=v;$('#halt').hidden=!v};
   lock(true);error();let bundle;
   try{
    const start=$('#warm').checked?(await V.review(VT_NG)).best.params:Object.fromEntries(Array.from(document.querySelectorAll('.rowopts:first-child select')).map(s=>[s.name,+s.value]));
    const config=N.config({start,minimum:+$('#minimum').value,rounds:+$('#rounds').value,mode:$('#strategy').value,power:+$('#power').value,speed:+$('#speed').value});
    N.need(config.rounds<=10,'最多 10 轮');let decision={method:'baseline',params:start};
    for(let i=1;i<=config.rounds;i++){
     if(i>1){
      status('复算全部负载的测量记录并选择下一组…');
      const res=await fetch('/api',{method:'POST',headers:{'X-Relay':nonce,'Content-Type':'application/json'},body:JSON.stringify({op:'choose',mode:config.mode,confirm:true,record:bundle}),signal});
      decision=await res.json();N.need(res.ok,decision.error||'选点失败')
     }
     signal.throwIfAborted();
     const one=await RelayBench.run([{id:'r'+String(i).padStart(2,'0'),params:decision.params}],{signal,power:config.power,speed:config.speed,tick:(n,total,txt)=>status('第 '+i+' 轮 · '+n+'/'+total+' · '+txt)});
     one.history[0].decision=decision;
     if(!bundle)bundle={...one,config};
     else bundle={...bundle,plan:bundle.plan.concat(one.plan),history:bundle.history.concat(one.history)};
     bundle.planHash=await V.digest({plan:bundle.plan,config});
     bundle.control={state:'本轮已完成',count:i};await show(bundle);
     if(i>=config.minimum&&report.best)break
    }
    bundle.control.state=report.best?'已达到目标':'达到轮数上限，目标未满足';
    status(bundle.control.state+' · '+bundle.plan.length+' 轮，可导出记录。')
   }catch(e){if(bundle)bundle.control.state='提前中止，保留已完成轮次';status(bundle?.control?.state||'本轮未完成');error(e)}finally{lock(false);ctrl=null}
  }
 }
 show(VT_SAMPLE).catch(error)
})();
