'use strict';
(async()=>{
 const $=id=>document.getElementById(id),R=SkyReport,tags={pre:'前仿',post:'RC 后仿'},keys=R.metrics,fmt=v=>String(+v.toPrecision(6));
 const save=(name,data)=>{const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([data]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)};
 layoutViewer($,save);
 const groups={},names={base:'原方案',r68:'6.8 kΩ',r56:'5.6 kΩ',ib14:'14 µA / 5.3 kΩ',mm:'原方案 · 失配',mm68:'6.8 kΩ · 失配',mm56:'5.6 kΩ · 失配',ext:'已导入'};
 const parse=async list=>R.pair(await Promise.all(list.map(x=>R.review(x,SKY.ref))));
 for(const [k,list] of Object.entries(SKY.runs))groups[k]=await parse(list);
 let group,index,items,mm,rows,x;
 const pick=i=>items.map(([k,s])=>[k,s.rows[i]]);
 const failed=i=>pick(i).some(([,r])=>r.failed.length);
 function chart(sel){
  const traces=sel.map(([k,r])=>[k,SKY.waves[r.wave]]);
  if(!traces.every(([,p])=>p))return '<p>外部摘要未附原始轨迹，已隐藏波形图。</p>';
  const y=val=>+(174-(val-.89)*1060).toFixed(2),x=t=>+(46+t*1.89).toFixed(2);
  const colors={pre:'#1e6bb3',post:'#ce5b21'};
  return '<h3>单位增益闭环阶跃</h3><p>'+traces.map(([k])=>'<b style="color:'+colors[k]+'">━ '+tags[k]+'</b>').join('　　 ')+'　　浅色区为误差窗口</p>'+
   `<svg viewBox="0 0 650 206" role="img" aria-label="输出电压随时间变化"><rect x="${x(200)}" width="189" y="7" height="167" fill="#edf5ef"/>${[.9,.95,1,1.04].map(v=>`<path d="M46 ${y(v)}H632" stroke="#d2dfde"/><text x="3" y="${y(v)+4}" fill="#50655e">${v.toFixed(2)}</text>`).join('')}${[0,50,100,150,200,250,300].map(t=>`<text x="${x(t)}" text-anchor="middle" y="191" fill="#50655e">${t}</text>`).join('')}<text x="634" y="191">ns</text><text x="45" y="13">V</text>${traces.map(([k,p])=>`<polyline fill="none" stroke-width="2.3" stroke="${colors[k]}" points="${p.map(([t,v])=>[x(t),y(v)].join(',')).join(' ')}"/>`).join('')}</svg>`
 }
 function detail(){
  for(const el of $('matrix').children)el.classList.toggle('focus',el.dataset.i===String(index));
  const r=rows[index],[corner,mv,t,seed]=r.case,sel=pick(index);
  $('name').textContent=`${corner.toUpperCase()} · ${(mv/1000).toFixed(2)} V · ${t} °C · ${r.load} pF`+(seed?' · '+seed:'');
  $('status').textContent=sel.map(([k,z])=>tags[k]+' '+(7-z.failed.length)+'/7').join('　');
  const diff=sel.length===2&&!mm;
  $('metrics').innerHTML='<thead><tr><th>指标</th><th>门限</th>'+sel.map(([k])=>'<th>'+tags[k]+'</th>').join('')+(diff?'<th>后仿 − 前仿</th>':'')+'</tr></thead><tbody>'+
   keys.map((k,j)=>`<tr><td>${R.titles[j]} / ${R.units[j]}</td><td>${R.limits[k][0]==='>='?'≥':'≤'} ${R.limits[k][1]}</td>${sel.map(([,z])=>`<td class="${z.failed.includes(k)?'bad':''}">${fmt(z[k])}</td>`).join('')}${diff?'<td>'+fmt(sel[1][1][k]-sel[0][1][k])+'</td>':''}</tr>`).join('')+'</tbody>';
  $('stats').innerHTML=mm?items.map(([k,obj])=>{
   const a=obj.rows.map(v=>v.signed_mv),avg=a.reduce((s,v)=>s+v,0)/a.length,sd=Math.sqrt(a.reduce((s,v)=>s+(v-avg)**2,0)/(a.length-1));
   return `<div>${tags[k]}有符号初偏　当前 ${fmt(a[index])} mV　均值 ${fmt(avg)} mV　样本标准差 ${fmt(sd)} mV</div>`
  }).join(''):'';
  $('plot').innerHTML=chart(sel);
  $('hashes').innerHTML='<div>GDS　'+SKY.doc.gds+'</div><div>模型库入口　'+x.model+'</div>'+items.map(([k,s])=>'<div>'+tags[k]+'网表　'+s.x.core+'<br>记录摘要　'+s.x.checksum+'</div>').join('')
 }
 function grid(){
  const all=rows.map((r,i)=>i).filter(i=>!$('failed').checked||failed(i));
  if(!all.includes(index)&&all.length)index=all[0];
  $('matrix').innerHTML=all.map(i=>{
   const r=rows[i],[c,v,t,s]=r.case;
   return `<button data-i="${i}" class="${failed(i)?'bad':''}">${s?'种子 '+s:c.toUpperCase()+' · '+r.load+' pF'}<small>${x.mode==='full'?(v/1000)+' V / '+t+'°C<br>':''}${pick(i).map(([k,z])=>(k==='pre'?'前':'后')+(7-z.failed.length)+'/7').join('　')}</small></button>`
  }).join('')||'<span>全部通过</span>';
  $('matrix').querySelectorAll('button').forEach(el=>el.onclick=()=>{index=+el.dataset.i;detail()});
  detail()
 }
 function goto(g,i){
  if(g!==group)show(g);
  $('failed').checked=false;index=i;grid();
  $('name').scrollIntoView({block:'center'})
 }
 function worst(s,key){
  const low=R.limits[key][0]==='>=';
  return s.rows.reduce((p,r,i)=>(low?r[key]<s.rows[p][key]:r[key]>s.rows[p][key])?i:p,0)
 }
 function jump(){
  const key=$('worst').value;
  $('jump').replaceChildren();
  for(const [stage,s] of items){
   const n=worst(s,key),r=s.rows[n],btn=document.createElement('button');
   btn.textContent=tags[stage]+' · '+fmt(r[key])+' '+R.units[keys.indexOf(key)]+' ↗';
   btn.classList.toggle('bad',r.failed.includes(key));btn.onclick=()=>goto(group,n);
   $('jump').append(btn)
  }
 }
 $('worst').innerHTML=keys.map((k,i)=>`<option value="${k}">${R.titles[i]}</option>`).join('');
 $('worst').value='error_pct';$('worst').onchange=jump;
 function compare(){
  const cols=['ugbw_mhz','pm_deg','overshoot_pct','error_pct','power_uw'];
  const lines=[];
  for(const [id,plans] of Object.entries(groups)){
   for(const k of ['pre','post']){
    const s=plans[k];if(s?.x.mode!=='corners')continue;
    const buttons=cols.map(a=>{
     const i=worst(s,a),r=s.rows[i];
     return `<td><button data-plan="${id}" data-row="${i}" class="${r.failed.includes(a)?'bad':''}">${fmt(r[a])}<small>${r.case[0].toUpperCase()} · ${r.load} pF</small></button></td>`
    });
    lines.push(`<tr><td>${names[id]} · ${tags[k]}</td><td>${s.passed}/${s.rows.length}</td>${buttons.join('')}</tr>`)
   }
  }
  $('compareBody').innerHTML='<thead><tr><th>方案</th><th>通过</th>'+cols.map(k=>'<th>'+R.titles[keys.indexOf(k)]+' / '+R.units[keys.indexOf(k)]+'</th>').join('')+'</tr></thead><tbody>'+lines.join('')+'</tbody>';
  $('compareBody').querySelectorAll('button').forEach(el=>el.onclick=()=>goto(el.dataset.plan,+el.dataset.row))
 }
 compare();
 function show(k){
  $('error').textContent='';group=k;items=['pre','post'].filter(stage=>groups[k][stage]).map(s=>[s,groups[k][s]]);
  x=items[0][1].x;mm=x.mode==='mm';rows=items[0][1].rows;
  const prev=rows.findIndex(r=>r.case[0]==='tt'&&r.case[1]===1800&&r.case[2]===27&&r.load===16);
  index=x.mode==='ss'?2:prev<0?0:prev;$('failed').checked=false;
  $('tabs').innerHTML=Object.keys(names).filter(n=>groups[n]).map(n=>`<button data-key="${n}" class="${k===n?'on':''}">${names[n]}</button>`).join('');
  $('tabs').querySelectorAll('button').forEach(el=>el.onclick=()=>show(el.dataset.key));
  $('origin').textContent=(k==='ext'?'外部摘要':'随包实测')+' · '+x.simulator.split(' ')[0];
  $('facts').textContent=`Ib = ${x.ib} µA　Cc = ${x.cc} pF　Rz = ${x.rz||0} Ω　·　`+({smoke:'TT',ss:'仅 SS 角',corners:'五工艺角',mm:'TT 局部失配',full:'五角 × 三电压 × 三温度'})[x.mode]+(x.mode==='full'?'':'　1.80 V / 27 °C');
  $('counts').innerHTML=items.map(([k,a])=>`<div>${tags[k]} · ${a.rows.length} ${mm?'个样本':'个工况'}<b>${a.passed} 通过　${a.rows.length-a.passed} 未通过</b></div>`).join('');
  const peak=Math.max(...items.flatMap(([,s])=>s.rows.map(r=>r.power_uw)));
  $('budget').textContent='所选记录最高静态功耗 '+fmt(peak)+' µW。'+(peak>250?'超过':'满足')+'教学优化的 250 µW 目标，工艺表按 400 µW 硬门限判定。';
  $('hint').textContent=mm?'种子相同也可能因网表器件顺序不同而抽到不同的失配值。请分别解读两组样本，不能据此推断量产良率。':'每个工况检查七项硬门限。橙色表示至少一项未通过，点击色块查看具体读数。';
  grid();jump()
 }
 $('failed').onchange=grid;$('print').onclick=()=>print();
 $('open').onclick=()=>$('file').click();
 $('file').onchange=async e=>{
  try{
   const files=Array.from(e.target.files);if(!files.length)return;
   if(files.length>2||files.some(f=>f.size>16000000))throw Error('最多同时选两份，每份不超过 16 MB');
   const parsed=await parse(await Promise.all(files.map(async f=>JSON.parse(await f.text()))));groups.ext=parsed;show('ext')
  }catch(err){$('error').textContent='导入失败　'+err.message}finally{e.target.value=''}
 };
 $('csv').onclick=()=>{
  const table=[['stage','corner','mV','C','seed','pF','Ib_uA','Cc_pF','Rz_ohm',...keys,'signed_mv','failed','checksum']];
  for(const [k,s] of items)for(const r of s.rows)table.push([k,...r.case,r.load,x.ib,x.cc,x.rz||0,...keys.map(a=>r[a]),r.signed_mv,r.failed.join('|'),s.x.checksum]);
  save('RELAY8-'+group+'.csv','\ufeff'+table.map(row=>row.join(',')).join('\r\n'))
 };
 for(const [key,values,def] of [['ib',[8,10,12,14,16,20,24],12],['cc',[1,1.5,2,2.5,3,3.5,4,5,6,8],2]]){
  for(const val of values)$(key).add(new Option(val,val,false,val===def))
 }
 const runId=Date.now().toString(36);
 function generate(){
  const onWSL=$('system').value==='wsl',distro=$('distro').value.trim(),mode=$('mode').value,mm=mode==='mm',rz=+$('rz').value,n=+$('n').value;
  $('distroLabel').hidden=!onWSL;$('nLabel').hidden=!mm;$('copied').textContent='';
  const bad=(onWSL&&!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/.test(distro))||!$('rz').value||!Number.isInteger(rz)||rz<0||rz>20000||(mm&&(!Number.isInteger(n)||n<2||n>1000));
  $('copy').disabled=bad;
  if(bad){$('command').textContent='';$('estimate').textContent='请检查发行版名称、0–20000 Ω 的整数电阻或 2–1000 个失配样本。';return}
  const count=R.scheduled(mode,n).length*(mm?1:3);
  $('estimate').textContent='前仿和后仿各 '+count+' 个'+(mm?'样本':'工况')+'，共 '+count*4+' 次交流和瞬态分析。每次运行请使用新的输出目录。';
  $('command').textContent=(onWSL?'python':'python3')+' -B process/sky.py --pair --mode '+mode+' --ib '+$('ib').value+' --cc '+$('cc').value+' --rz '+rz+(mm?' --samples '+n:'')+(onWSL?' --wsl '+distro:'')+' --out runs/'+mode+'-'+runId
 }
 $('settings').oninput=generate;generate();
 $('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('command').textContent);$('copied').textContent='已复制'}
  catch{const r=document.createRange();r.selectNodeContents($('command'));getSelection().removeAllRanges();getSelection().addRange(r);$('copied').textContent='已选中，请手动复制'}
 };
 show(groups.ib14?'ib14':groups.r56?'r56':groups.r68?'r68':'base')
})().catch(e=>document.getElementById('error').textContent=e.message);
