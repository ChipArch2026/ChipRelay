'use strict';
(()=>{
const $=s=>document.querySelector(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=n=>Number.isFinite(n)?String(+n.toPrecision(6)):'—';
const sample=window.RelaySample,live=location.protocol==='http:'&&location.hostname==='127.0.0.1'&&$('meta[name=relay]').content.length===48;
const names={gain_db:'增益 dB',ugbw_mhz:'交越 MHz',pm_deg:'相位裕度 °',overshoot_pct:'过冲 %',error_pct:'窗口误差 %',power_uw:'功耗 µW',offset_mv:'偏置误差 mV'};
const checks={sourceUnchanged:'源图保持',checkSave:'检查保存',reopened:'重开读回',netlistMatched:'网表一致',spectre:'Spectre'};
const axes=Object.keys(names),preset=sample.config.start,form=$('form'),field=k=>form.elements.namedItem(k);
let data=sample,focus='',current=true,last='',busy=false;
const fail=e=>$('#error').textContent=e.message;
const params=x=>[x.w,x.ib,x.cc].join(' / ');
const table=(headers,rows)=>`<div class="scroll"><table><thead><tr>${headers.map(x=>'<th>'+esc(x)+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const evidence=r=>Object.keys(checks).map(k=>`<span class="${r.checks[k]?'good':'bad'}">${checks[k]} ${r.checks[k]?'✓':r.checks[k]===false?'失败':'未验证'}</span>`).join('　');
function deviceTable(e){
 const src=e.source.instances,dst=e.candidate?.instances;
 return `<p>顶层端口　${esc(Object.keys(e.source.ports||{}).join('　'))}</p>`+table(['实例','器件','引脚与连接','源参数',...(dst?['重开后的候选参数']:[])],Object.entries(src).map(([k,v])=>{
  const other=dst?.[k]?.props;
  const prop=(obj,highlight)=>Object.entries(obj||{}).map(([n,val])=>`<span class="${highlight&&val!==v.props[n]?'tag':''}">${esc(n+'='+val)}</span>`).join('　');
  return `<tr><td>${esc(k)}</td><td>${esc(v.master?.slice(0,2).join('/'))}</td><td>${esc(Object.entries(v.nets||{}).map(([p,n])=>p+'='+n).join('　'))}</td><td>${prop(v.props,false)}</td>${dst?'<td>'+prop(other,true)+'</td>':''}</tr>`
 }))
}
function traceView(id){
 const item=window.RelayTraces[id],pts=item.points;
 const X=t=>54+760*t/300,Y=v=>20+185*(1.01-v)/.12;
 const colors=['#008464','#396abe','#b45b1a'];
 const paths=colors.map((color,i)=>`<path fill="none" stroke="${color}" stroke-width="2" d="M${pts.filter(a=>a[0]<=300).map(a=>X(a[0]).toFixed(2)+','+Y(a[i+1]).toFixed(3)).join(' L')}"/>`).join('');
 return `<section class="card"><div class="between"><h2>${esc(id)} · 单位增益跟随器的阶跃响应</h2><small>输入 0.9 → 1.0 V　·　10 至 11 ns</small></div>
 <div class="scroll"><svg class="trace" viewBox="0 0 840 242" role="img" aria-label="三档负载下的输出电压与时间，横轴 0 至 300 纳秒">
 ${[.90,.95,1.00,1.006].map(v=>`<path stroke="${v>1?'#c07553':'#dae7e2'}" stroke-dasharray="${v>1?'5 4':'none'}" d="M54 ${Y(v)}H814"/><text x="47" text-anchor="end" y="${Y(v)+4}">${v>1?'1.006':v.toFixed(2)}</text>`).join('')}
 ${[0,50,100,150,200,250,300].map(t=>`<text text-anchor="middle" x="${X(t)}" y="220">${t}</text>`).join('')}
 <text x="12" y="13">V</text><text x="815" y="238">ns</text>${paths}</svg></div>
 <div class="tracekey"><b>5 pF</b><b>8 pF</b><b>16 pF</b><small>虚线为 6% 过冲上限（1.006 V）</small></div></section>
 <details><summary>展开原理图实例、连接与副本参数</summary>${deviceTable(item.schematic)}</details>`
}
function render(x){
 data=x;
 $('#status').textContent=(x.run===sample.run?'随包实测　·　':'')+x.status+(x.next?'　'+params(x.next.params):'');
 $('#error').textContent=x.error||'';
 const root=$('#results');
 $('#vtLaunch').hidden=!live||x.format!=='chiprelay-native/1'||!x.finished||!x.history?.length;
 $('#vtAgree').checked=false;
 if(!$('#vtLaunch').hidden)$('#vtItems').innerHTML=x.history.map(r=>`<label class="confirm"><input type="checkbox" value="${esc(r.id)}" ${r.id===x.best?'checked':''}>${esc(r.id+'　W / Ib / Cc = '+params(r.params))}</label>`).join('');
 if(x.format==='chiprelay-vt/1'){
  root.innerHTML=`<div class="card"><h2>多工况验证 · ${x.history.length} / ${x.plan.length} 个候选</h2>
  ${table(['候选','合格工况','硬性检查','全部要求'],x.history.map(h=>`<tr><td>${esc(h.result.id)}</td><td>${h.valid}/27</td><td>${h.passed}/189</td><td>${h.ok?'满足':'未满足'}</td></tr>`))}
  <p>${x.status==='完成'?(x.best?'达标候选中最低交越频率最高的是 '+esc(x.best)+'。':'没有满足全部要求的候选。')+'导出 JSON 后在「多工况验证.html」中导入，查看每项读数。':'尚未完成全部验证。'}</p><small>${esc(x.workspace)}</small></div>`;return
 }
 if(x.evidence){
  const r=x.result;
  root.innerHTML=`<div class="card"><h2>${esc(r.sourceLib+' / '+r.source)} ${r.candidate?'→ '+esc(r.candidateLib+' / '+r.candidate):''}</h2><p>${evidence(r)}</p>
  ${deviceTable(x.evidence)}
  <small>${esc(x.workspace)}</small></div>`;return
 }
 if(!x.history?.length){root.innerHTML=`<aside>本机任务　${esc(x.workspace||'正在初始化')}。关闭页面不会取消已提交的原生作业，运行期间请保留服务窗口。</aside>`;return}
 const best=x.history.find(r=>r.id===x.best)||x.history.at(-1),g=best.grade;
 const selected=x.history.find(r=>r.id===focus)||best,r=selected.result;
 const stats=[[g.ok?'达标候选':'当前最接近目标',best.id],['最高功耗 · µW',fmt(g.worst.power_uw)],['最低交越 · MHz',fmt(g.worst.ugbw_mhz)],['最小相位裕度 · °',fmt(g.worst.pm_deg)]];
 const detail=selected.decision;
 root.innerHTML=`<div class="stats">${stats.map(([a,b])=>`<div><small>${a}</small><b>${esc(b)}</b></div>`).join('')}</div>
 <section class="card"><div class="between"><h2>设计轨迹</h2><small>功耗 ≤ ${x.config.power} µW　交越 ≥ ${x.config.speed} MHz　·　${x.history.length} 轮</small></div>
 ${table(['查看轮次','选点方式','W (µm) / Ib (µA) / Cc (pF)','最低交越 MHz','最小相位裕度 °','最高功耗 µW','硬性检查','优化目标'],x.history.map((t,i)=>{
  const m=t.grade,v=m.worst;
  return `<tr class="${t.id===x.best?'best':''}"><td><button data-round="${i}" class="${t===selected?'picked':''}">${esc(t.id)}</button></td><td>${t.decision.method==='model'?'模型 · '+esc(t.decision.code):i?'工程规则':'基线'}</td><td>${esc(params(t.params))}</td><td>${fmt(v.ugbw_mhz)}</td><td>${fmt(v.pm_deg)}</td><td>${fmt(v.power_uw)}</td><td>${m.passed}/${m.total}</td><td class="${m.ok?'good':'bad'}">${m.ok?'满足':'未满足'}</td></tr>`
 }))}<p>先筛出达标候选，再比较它们在最差负载下的交越频率。点击轮次查看读数及决策证据。</p></section>
 <section class="card"><div class="between"><h2>${esc(r.candidate)} · 三档负载实测</h2><small>${esc(r.candidateLib)} / schematic</small></div>
 <p>${evidence(r)}</p><div class="note">${detail.model?esc(detail.model)+'　·　从 '+detail.options.length+' 个允许候选中选出 '+esc(detail.code)+'。':''}${selected.grade.ok?'本轮满足全部已列条件。':'未满足　'+esc([...new Set(selected.grade.bad.map(z=>z.load+' pF '+names[z.key]).concat(selected.grade.goals.map(k=>'目标 '+names[k])))].join('、'))}</div>
 ${table(['负载',...Object.values(names)],r.cases.map(c=>`<tr><td>${c.load_pf} pF</td>${axes.map(k=>`<td class="${selected.grade.bad.some(d=>d.key===k&&d.load===c.load_pf)?'bad':''}">${fmt(c[k])}</td>`).join('')}</tr>`).concat(`<tr><td>硬门限</td>${axes.map(k=>'<td>'+esc(x.limits[k].join(' '))+'</td>').join('')}</tr>`))}
 <small>证据目录　${esc(x.workspace+'/'+selected.id)}　·　基于重新导出的原生网表</small></section>
 ${x===sample?traceView(selected.id):''}
 ${r.retry?'<p>本轮首次退出异常，已保留异常目录并在新副本重新完成全部检查。</p>':''}
 <details><summary>查看本轮候选列表、模型回执和证据摘要</summary><pre>${esc(JSON.stringify({decision:detail,sha256:r.sha256,resultHash:selected.resultHash},null,2))}</pre></details>`
}
$('#results').onclick=e=>{const b=e.target.closest('[data-round]');if(b){focus=data.history[Number(b.dataset.round)].id;render(data)}};
$('#print').onclick=()=>print();
$('#save').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=(data.run||'ChipRelay')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
render(sample);
if(!live)return;
$('#robust').hidden=false;$('#offline').hidden=true;$('#past').hidden=false;$('#panel').hidden=false;$('#panel').open=true;
for(const k of ['w','ib','cc']){field(k).innerHTML=sample.domain[k].map(n=>'<option>'+n+'</option>').join('');field(k).value=preset[k]}
form.onchange=()=>{$('#custom').hidden=!field('source').value;$('#copy').hidden=field('op').value!=='copy';$('#go').hidden=field('op').value!=='run'};
async function api(op,body={}){
 const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Relay':$('meta[name=relay]').content},body:JSON.stringify({op,...body})});
 const j=await res.json();if(!res.ok)throw Error(j.error);return j
}
async function refresh(){
 if(busy)return;busy=true;
 try{
 const j=await api('status');
 $('#mode').textContent='本机服务 · '+j.model;$('#start').disabled=j.active;$('#vtGo').disabled=j.active;$('#stop').hidden=!j.active||j.stop;
 const list=JSON.stringify(j.history.map(r=>r.id));
 if(list!==$('#past').dataset.list){const v=$('#past').value;$('#past').innerHTML='<option value="">当前任务</option><option value="sample">随包实测</option>'+j.history.map(x=>`<option value="${x.id}">${x.id}</option>`).join('');$('#past').value=v;$('#past').dataset.list=list}
 if(current&&j.state&&JSON.stringify(j.state)!==last){last=JSON.stringify(j.state);render(j.state)}
 }finally{busy=false}
}
$('#past').onchange=async e=>{try{const v=e.target.value;current=!v;focus='';last='';if(v)render(v==='sample'?sample:await api('history',{id:v}));else{render(sample);await refresh()}}catch(e){fail(e)}};
form.onsubmit=async e=>{
 e.preventDefault();const f=Object.fromEntries(new FormData(form)),op=f.op;
 const config={mode:f.mode,start:{w:+f.w,ib:+f.ib,cc:+f.cc},power:+f.power,speed:+f.speed,minimum:+f.minimum,rounds:+f.rounds};
 try{await api(op,{confirm:field('confirm').checked,source:f.source?{cds:f.cds,lib:f.lib,cell:f.cell}:null,edits:f.edits.trim().split(/\r?\n/).filter(Boolean),config});
  current=true;last='';focus='';$('#past').value='';$('#panel').open=false;field('confirm').checked=false;await refresh()
 }catch(e){fail(e)}
};
$('#vtGo').onclick=async()=>{
 try{
  const ids=[...document.querySelectorAll('#vtItems input:checked')].map(e=>e.value);
  if(!ids.length||!$('#vtAgree').checked)throw Error('请勾选候选并确认仿真授权');
  await api('vt',{source:data===sample?'sample':data.run,ids,confirm:true});
  current=true;last='';focus='';$('#past').value='';$('#panel').open=false;await refresh()
 }catch(e){fail(e)}
};
$('#stop').onclick=async()=>{try{await api('stop');$('#stop').hidden=true;$('#status').textContent='已申请停止，等待本轮原生操作安全结束'}catch(e){fail(e)}};
refresh().catch(fail);setInterval(()=>refresh().catch(fail),3500)
})();
