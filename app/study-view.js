'use strict';
async function RelayStudyView({host,dlg,esc,api,dl,team,model,version,pid,user,active,send,events,members,federated,mayEdit}){
 const S=RelayStudy,bind=pid+'@'+version,fmt=v=>Number(v.toPrecision(6)),q=n=>host.querySelector('#st'+n);
 let jobId=null,run=null,controller=null,last=null,old=false,draftRevision=0,checkpointData=null;
 const available=()=>active()&&host.isConnected;
 const colleagues=members.filter(m=>m.name!==user&&['owner','editor','legacy'].includes(m.role));
 const archive=events.filter(e=>e.a.kind==='study');
 const nativeSave=(name,content)=>dl(name,JSON.stringify(content,null,2));
 const storeKey='relay-study:'+bind;
 const safe=fn=>async e=>{try{q('Error').textContent='';await fn(e)}catch(err){if(available())q('Error').textContent=err.name==='AbortError'?'已停止，已保留完整工况。':err.message}};
 host.innerHTML=`<div class="study">
 <div class="line"><strong>项目版本 V${version}</strong><span>${team?'团队工作区':'本机工作区'}</span><span>ngspice 46</span></div>
 <p>填写参数与工况，先核对展开的计划。归档时将新建独立模块，原始日志随记录保存。</p>
 <div class="actions"><select id="stPreset" aria-label="电路模板">${Object.entries(RelayPresets).map(([k,x])=>'<option value="'+k+'">'+esc(x.name)+'</option>').join('')}</select><button id="stLoad">载入模板</button>
 <button id="stOpen">打开计划或记录</button><input id="stFile" type="file" accept=".json" hidden><button id="stPlan">导出计划</button></div>
 <details id="stForm"><summary>设置参数、工况与验收标准</summary><div id="stFields"></div></details>
 <details id="stEdit"><summary>编辑网表与完整 JSON</summary>
 <p>使用 {{变量名}} 绑定数值。variables 定义候选，conditions 定义工况。首个组合是基线。支持 .dc、.ac、.tran，使用 .meas 提取读数。</p>
 <textarea id="stSpec" aria-label="实验 JSON" rows="14" spellcheck="false"></textarea></details>
 <div class="actions"><button id="stCheck">核对计划</button><select id="stMode" aria-label="选点策略"><option value="rules">工程规则</option>${team&&model?'<option value="ai">本机 AI 选点</option>':''}</select>
 <button class="primary" id="stStart">开始实验</button><button id="stStop" hidden>停止</button>
 <button id="stResume" hidden>恢复上次进度</button></div>
 <details id="stQueue" hidden><summary>后台仿真与执行记录</summary><p>使用当前选点策略在后台执行，可关闭浏览器。项目更新后旧任务停止接收数据。已完成的结果需要人工核对再归档。</p>
 <div class="actions"><button id="stSubmit">提交后台</button><button id="stList">刷新队列</button></div>
 <div id="stJobs"></div><div id="stJobDetail"></div></details>
 <p id="stInfo"></p><p id="stError" role="alert"></p><div id="stState" role="status"></div>
 <div id="stReport"></div>
 <div id="stFiles" hidden><div class="actions"><button id="stExport">下载完整记录</button><button id="stCsv">指标明细 CSV</button></div></div>
 <div id="stPublish" hidden><label>归档理由及适用范围<input id="stReason" maxlength="500" placeholder="说明改动、代价和需要复验的范围"></label><button id="stSave" class="primary">归档为项目模块</button></div>
 <div id="stCollab" hidden><h3>实验交接</h3><p>发送当前已保存进度的副本。接收人可在本项目同一版本继续运行，双方分别保存。</p>
 <div class="actions" id="stOut"><select id="stTo" aria-label="交接给其他设计成员"></select><button id="stShare">发送进度副本</button></div>
 <div class="actions"><button id="stSync">查看收到的实验</button><span id="stNotice" role="status"></span></div><div id="stInbox" class="actions"></div></div>
 <h3>项目实验记录</h3><div id="stArchive" class="actions">${archive.map((e,i)=>`<button data-record="${i}">${esc(e.a.record.plan.name)} · V${e.a.record.binding.split('@').at(-1)} · ${esc(e.user)}</button>`).join('')||'尚无归档'}</div></div>`;
 const plan=()=>JSON.parse(q('Spec').value);
 const check=()=>{
  const c=S.compile(plan());q('Info').textContent=c.plan.name+' · '+c.options.length+' 组可选参数，计划 '+c.plan.rounds+' 轮 × '+c.cases.length+' 工况 × '+c.plan.analyses.length+' 分析，共 '+c.total*c.plan.rounds+' 次仿真。优先指标 '+c.plan.objective+'。'+(q('Mode').value==='ai'?'每轮会把候选、参数和最差工况摘要发送给已配置的本机模型。':'');
  return c
 };
 function form(x){
  const wrap=q('Fields');wrap.replaceChildren();
  const section=title=>{const h=document.createElement('h4');h.textContent=title;wrap.append(h);const d=document.createElement('div');d.className='stGrid';wrap.append(d);return d};
  const field=(parent,label,path,value,kind='text')=>{
   const line=document.createElement('label'),el=document.createElement('input');
   line.textContent=label;el.value=value??'';el.dataset.field=path.join('.');line.append(el);parent.append(line);
   el.oninput=()=>{
    const p=plan(),obj=path.slice(0,-1).reduce((v,k)=>v[k],p),key=path.at(-1);
    const n=v=>v.trim()&&Number.isFinite(+v)?Number(v):null;
    if(kind==='target'&&!el.value.trim())delete obj[key];
    else obj[key]=kind==='list'?el.value.trim().split(/[,，\s]+/).map(n):kind==='text'?el.value.trim():n(el.value);
    q('Spec').value=JSON.stringify(p,null,2);dirty()
   }
  };
  const meta=section('实验设置');field(meta,'实验名称',['name'],x.name);field(meta,'电路版本',['revision'],x.revision);
  field(meta,'轮数',['rounds'],x.rounds,'number');field(meta,'优先指标',['objective'],x.objective);
  for(const [k,title]of [['variables','候选值 · 首个组合为基线'],['conditions','工况 · 各轴交叉组合']]){
   const d=section(title);
   for(const [name,values]of Object.entries(x[k]))field(d,name,[k,name],values.join(', '),'list')
  }
  const thresholds=section('验收标准 · 目标留空时仅检查硬门限');
  x.metrics.forEach((m,i)=>{
   field(thresholds,m.key+' ('+m.unit+') '+m.op,['metrics',i,'limit'],m.limit,'number');
   field(thresholds,m.key+' 目标',['metrics',i,'target'],m.target,'target')
  });
  wrap.hidden=false
 }
 function dirty(){
  q('Start').disabled=true;q('Info').textContent='计划已编辑，核对后再运行。';q('Publish').hidden=q('Files').hidden=q('Out').hidden=true;
  q('Report').replaceChildren();q('State').textContent=''
 }
 function setPlan(x){
  form(x);q('Mode').hidden=false;
  const preset=Object.entries(RelayPresets).find(([,p])=>JSON.stringify(p)===JSON.stringify(x));
  const sel=q('Preset');sel.querySelector('[value="custom"]')?.remove();
  if(!preset){const opt=new Option('当前计划 · '+x.name,'custom');sel.add(opt)}
  sel.value=preset?.[0]||'custom';q('Load').disabled=!preset;
  sel.onchange=()=>{q('Load').disabled=sel.value==='custom'};
  q('Report').replaceChildren();
  jobId=null;q('Out').hidden=true;q('Spec').value=JSON.stringify(x,null,2);run=last=null;old=false;
  q('State').textContent='';q('Report').replaceChildren();q('Publish').hidden=q('Files').hidden=true;
  q('Reason').value='';q('Start').textContent='开始实验';q('Start').disabled=!mayEdit;check()
 }
 function render(report){
  last=report;const {c,done,best,finished}=report;q('Mode').hidden=!!(old||finished);
  const completed=run.rounds.reduce((n,x)=>n+x.samples.length,0),expected=c.cases.length*c.plan.rounds;
  q('Out').hidden=!team||old||!mayEdit||!colleagues.length||!checkpointData||JSON.stringify(checkpointData)!==JSON.stringify(run);
  q('Files').hidden=false;q('Csv').disabled=!done.length;q('Publish').hidden=!finished||old||!mayEdit;
  q('Start').disabled=!mayEdit||old||finished;q('Start').textContent=finished?'已完成':old?'历史记录':'继续未完成工况';
  q('State').classList.toggle('stWarn',finished&&!best);
  q('State').textContent=(old?'历史记录　':'')+(run.rounds.some(x=>x.via==='model')?'含模型选点 · 运行来源见末列　':'')+'已实测 '+completed+'/'+expected+' 个工况。'+(finished?(best?'推荐 R'+(1+done.indexOf(best))+'，该轮满足全部要求。':'没有满足全部要求的候选。只能归档诊断结果，不能提交通过。'):'等待继续，未形成推荐。');
  const table=(heads,rows)=>'<div class="studyScroll"><table><thead><tr>'+heads.map(k=>'<th>'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
  const cell=x=>'<td>'+esc(x)+'</td>';
  q('Report').innerHTML=table(['轮次','参数','硬门限通过工况','未达目标项','选点'],done.map((r,i)=>'<tr><td><button data-round="'+i+'">R'+(i+1)+(r===best?' 推荐':'')+'</button></td>'+cell(S.label(c.options[r.option]))+cell(r.passed+'/'+c.cases.length)+cell(r.misses)+cell(({baseline:'基线',model:'模型 · '+run.rounds[i].model,rules:'工程规则'})[r.via])+'</tr>'))+'<div id="stDetail"></div>';
  const detail=i=>{
   const r=done[i];q('Detail').innerHTML='<h3>R'+(i+1)+' 各项最差值</h3>'+table(['指标','最差值','硬门限','目标','工况及日志'],r.worst.map(w=>'<tr>'+cell(w.key)+'<td class="'+(w.failed||w.missed?'stBad':'')+'">'+fmt(w.value)+' '+esc(w.unit)+'</td>'+cell(w.op+w.limit)+cell(w.target??'—')+'<td><button data-log="'+w.index+'">'+esc(w.case)+'</button></td></tr>'))+'<pre id="stRaw" hidden></pre>';
   for(const b of q('Detail').querySelectorAll('[data-log]'))b.onclick=()=>{const n=+b.dataset.log;q('Raw').hidden=false;q('Raw').textContent=S.decks(c,r.option,n).map((d,j)=>d.text+'\n'+run.rounds[i].samples[n].logs[j]).join('\n')}
  };
  if(done.length)detail(best?done.indexOf(best):done.length-1);
  for(const b of q('Report').querySelectorAll('[data-round]'))b.onclick=()=>detail(+b.dataset.round)
 }
 async function restore(rec,history=false){
  const report=await S.review(rec,history?rec.binding:bind);
  if(!available()||controller)return;setPlan(rec.plan);run=rec;old=history;render(report)
 }
 function controls(busy){
  for(const el of host.querySelectorAll('button,input,select,textarea'))if(el!==q('Stop'))el.disabled=busy;
  q('Stop').hidden=!busy;q('Start').disabled=busy||!mayEdit||old||!!last?.finished
 }
 const store=async obj=>{
  if(!available())throw Error('项目或登录状态已变更');
  if(team){
   const saved=await api('studySave',{pid,version,record:obj,revision:draftRevision});
   draftRevision=saved.revision;checkpointData=structuredClone(obj);q('Resume').hidden=false
  }else try{localStorage.setItem(storeKey,JSON.stringify(obj));q('Resume').hidden=false}
  catch{q('Error').textContent='本地空间不足，请在关闭前下载完整记录。'}
 };
 q('Start').onclick=safe(async()=>{
  if(controller||!mayEdit||!active()||old)return;
  const c=check();
  if(team&&checkpointData&&JSON.stringify(checkpointData)!==JSON.stringify(run)&&!confirm('继续会替换你在本项目此版本的个人进度。请先下载需要保留的记录。'))return;
  q('Start').disabled=true;if(!run)run=await S.create(c.plan,bind);
  if(!available())return;
  S.need(JSON.stringify(run.plan)===JSON.stringify(c.plan),'请重新核对修改后的计划');
  const choose=q('Mode').value==='ai'?async(prompt,options)=>{
   const reply=await api('studyChoose',{pid,version,confirm:true,record:run});
   S.need(active()&&reply.basis===await S.id(prompt),'反馈版本不匹配');return reply
  }:null;
  controller=new AbortController();controls(true);q('Publish').hidden=true;
  try{await S.run(run,{simulate:S.simulate,choose,signal:controller.signal,save:store,tick:(n,i,j)=>{
   q('State').textContent='第 '+(n+1)+' 轮 / '+c.plan.rounds+'　工况 '+(i+1)+' / '+c.cases.length+'　分析 '+(j+1)+' / '+c.plan.analyses.length
  }})}finally{controller=null;if(available()){controls(false);render(await S.review(run,bind))}}
 });
 dlg.addEventListener('close',()=>controller?.abort(),{once:true});
 q('Stop').onclick=()=>controller?.abort();q('Load').onclick=safe(()=>{const x=RelayPresets[q('Preset').value];if(x)setPlan(x)});
 q('Check').onclick=safe(()=>{const x=check().plan;form(x);if(run&&JSON.stringify(run.plan)===JSON.stringify(plan()))render(last);else setPlan(plan())});
 q('Mode').onchange=safe(check);
 q('Spec').oninput=()=>{dirty();q('Fields').hidden=true};
 q('Plan').onclick=safe(()=>nativeSave('study-plan.json',check().plan));
 q('Open').onclick=()=>q('File').click();q('File').onchange=safe(async()=>{
  const f=q('File').files[0];q('File').value='';if(!f)return;
  S.need(f.size<=64000000,'记录超过 64 MB');const x=JSON.parse(await f.text());if(x.format==='relay-record/1')await restore(x,x.binding!==bind);else{S.compile(x);setPlan(x)}
 });
 q('Export').onclick=()=>nativeSave('study-'+run.digest.slice(0,12)+'.json',run);
 q('Csv').onclick=()=>{
  const lines=[['round','parameters','condition','metric','unit','value','limit','target','sha256']];
  for(const [i,r] of last.done.entries())for(const [n,v]of r.rows.entries())last.c.plan.metrics.forEach((m,j)=>lines.push([i+1,S.label(last.c.options[r.option]),S.label(last.c.cases[n]),m.key,m.unit,v[j],m.op+m.limit,m.target??'',run.rounds[i].samples[n].hash]));
  dl('study-metrics.csv','\ufeff'+lines.map(l=>l.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv')
 };
 q('Save').onclick=safe(async()=>{
  S.need(active()&&last.finished&&!old&&mayEdit&&q('Reason').value.trim(),'请填写归档理由');
  const record=structuredClone(run);q('Save').disabled=true;const button=q('Save');
  try{
   S.need((await S.review(record,bind)).finished&&active(),'项目状态已变化');
   await send({kind:'study',...(jobId?{jobId}:{}),record,reason:q('Reason').value.trim(),confirm:true});
   if(!team)try{localStorage.removeItem(storeKey)}catch{}
  }finally{button.disabled=false}
 });
 for(const b of q('Archive').querySelectorAll('[data-record]'))b.onclick=safe(()=>restore(archive[+b.dataset.record].a.record,true));
 q('Resume').onclick=safe(()=>restore(team?structuredClone(checkpointData):JSON.parse(localStorage.getItem(storeKey))));
 if(federated){
  const states={ready:'等待节点',leased:'运行中',interrupted:'节点失联',failed:'执行失败',done:'已完成',cancelled:'已撤销',stale:'版本或权限失效',choice:'模型选点'};
  let pending=null;
  q('Queue').hidden=false;q('Submit').hidden=!mayEdit;
  const list=async()=>{
   const {items}=await api('runList',{pid});
   if(!available())return;
   q('Jobs').replaceChildren();if(!items.length)q('Jobs').textContent='暂无后台任务';
   for(const r of items){
    const row=document.createElement('div');row.className='actions';
    const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=safe(fn);row.append(b)};
    button(r.name+(r.model?' · '+r.model:'')+' · V'+r.version+' · '+r.actor+' · '+(states[r.state]||r.state)+' '+r.progress+'/'+r.total,async()=>{
     const x=await api('runInspect',{pid,id:r.id});if(!available()||controller)return;
     await restore(x.record,r.version!==version||x.state!=='done'||!mayEdit);jobId=r.id;
     q('JobDetail').textContent=x.events.filter(e=>e.event!=='sample').map(e=>new Date(e.at).toLocaleString()+' '+e.actor+' '+states[e.event]+' '+e.reason).join(' · ');
    });
    if(mayEdit&&(r.actor===user||members.some(m=>m.name===user&&m.role==='owner'))){
     const act=async op=>{const reason=prompt('请说明操作原因。恢复前先核查原节点状态。');if(reason){await api(op,{pid,id:r.id,reason});await list()}};
     if(['ready','leased','interrupted','failed'].includes(r.state))button('撤销',()=>act('runCancel'));
     if(['interrupted','failed'].includes(r.state))button('恢复',()=>act('runResume'))
    }
    q('Jobs').append(row)
   }
  };
  q('List').onclick=safe(list);
  q('Submit').onclick=safe(async()=>{
   S.need(mayEdit&&!controller,'当前不能提交');
   const mode=q('Mode').value;
   if(mode==='ai'&&!confirm('后台持续运行时会把每轮最差值、候选与参数交给已配置的本机模型，直至实验结束。确认提交？'))return;
   const {plan}=check(),key=JSON.stringify([plan,mode]);q('Submit').disabled=true;
   if(pending?.key!==key)pending={key,request:crypto.randomUUID()};
   try{await api('runSubmit',{pid,version,plan,mode,confirm:mode==='ai',request:pending.request});pending=null;await list()}finally{q('Submit').disabled=false}
  });
  q('Queue').ontoggle=safe(async()=>{if(q('Queue').open)await list()})
 }
 if(team&&mayEdit){
  q('Start').disabled=true;
  const d=await api('studyDraft',{pid,version});
  if(!available())return;draftRevision=d.revision;checkpointData=d.record;
  q('Resume').hidden=!d.record;q('Collab').hidden=false;
  for(const m of colleagues)q('To').add(new Option(m.name,m.name));
  q('Share').onclick=safe(async()=>{
   S.need(run&&!old&&JSON.stringify(run)===JSON.stringify(checkpointData),'请先恢复自己已保存的进度');
   const recipient=q('To').value;
   const result=await api('studyShare',{pid,version,recipient,revision:draftRevision,digest:run.digest});
   if(available())q('Notice').textContent=(result.created?'已发送给 ':'本次进度已发送给 ')+recipient
  });
  q('Sync').onclick=safe(async()=>{
   const {items}=await api('studyInbox',{pid,version});
   if(!available())return;
   q('Notice').textContent=items.length?'点击记录查看，继续运行后保存到自己的进度。':'当前版本还没有收到实验。';q('Inbox').replaceChildren();
   for(const item of items){
    const b=document.createElement('button');b.textContent=item.sender+' · #'+item.revision+' · '+new Date(item.updated).toLocaleString();
    b.onclick=safe(async()=>{if(controller)return;const x=await api('studyPickup',{pid,version,id:item.id});if(available()&&!controller)await restore(x.record)});
    q('Inbox').append(b)
   }
  })
 }
 if(!team)try{q('Resume').hidden=!localStorage.getItem(storeKey)}catch{}
 setPlan(RelayPresets.rc)
}
