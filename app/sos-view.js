'use strict';
window.sosPane=function({cur,api,esc,tag,row,small,table,card,button,modal,area,box,edit,offline,render,refresh,toast,P}){
 let result=null,busy=false,problem='',epoch=0;
 function reset(){epoch++;busy=false;result=null;problem=''}
 function flag(x){
  const f=x.flags;
  if(!f)return '已归档';
  if(x.clean)return '内容一致';
  return [x.changed?'本地内容不同':'',f[1]==='O'||f[1]==='W'?'已签出':f[1]!=='-'?'不可用':'',f[3]!=='-'?'存在改动':'',f[4]==='L'?'其他工作区已锁定':'',f[5]==='N'?'有更新修订':'',f[6]==='R'?'偏离 RSO':''].filter(Boolean).join(' · ')||'状态待核对'
 }
 function pane(){
  const p=cur(),f=p.sosFlags||{},v=result?.live,base=result?.current||p.sos;
  const name=id=>id+' '+(p.mods.find(m=>m.id===id)?.name||'');
  const changed=v?.clean&&base?.digest!==v.digest;
  const heading=offline?'离线示例 · 未连接':busy?'正在读取…':problem?'本次核验失败':v?!v.clean?'存在阻断项':changed?'等待确认':'核验时与归档一致':f.configured?'待现场核验':base?'原工作区离线':'尚未配置';
  const pad=s=>'<div class="pad">'+s+'</div>';
  const intro=card('SOS 设计基线',tag(heading,v?.clean&&!changed?'ok':'warn'),
   row('<b>'+esc(v?v.server+' / '+v.project:base?base.server+' / '+base.project:'Keysight SOS')+'</b>'+small('ChipRelay 项目 '+p.pid+' · 工程版本 '+p.version)+(v?small(v.version+' · '+result.checked):''),
     !offline&&!busy?(f.configured?button('sos-health','连接诊断')+button('sos-read','核对工作区','','prime'):'')+button('sos-info','查看存档'):'')+
   pad((base?small('当前基线 #'+base.seq+' · SHA-256 '+base.digest):small('尚未冻结 SOS 设计版本。'))+
   (problem?'<p role="alert">'+esc(problem)+'</p>':'')+
   (!f.configured?'<p>团队服务管理员需要将项目编号、模块和 SOS 工作区对象写入服务端配置。配置步骤见随包《SOS 接入与验收》。浏览器无需录入 SOS 密码。</p>':
    small('核对只读。确认基线后，受影响的模块需要重新验证。签出、锁定、本地变更及版本偏离均会阻止放行。'))));
  if(offline)return intro+card('团队版工作流程','',row('01　绑定设计对象',small('模块与受控文件或设计包一一登记'))+row('02　核对修订与内容',small('比对 SOS 签入版本、工作区和历史'))+row('03　按依赖复验',small('保留旧结果，重新检查受影响模块'))+row('04　回写审批回执',small('需独立评审与专用工作区授权')));
  const rows=v?.rows||result?.current?.rows||[];
  let html=intro;
  if(result?.health){
   const h=result.health,err=h.lastClientError,lic=h.license;
   const tips={
    advertised:'服务已列出可用席位，仍需实际签出',
    busy:'席位已占满，请等待释放',
    no_feature:'未提供 clio_sos，请核对许可范围',
    unreachable:'许可服务无法连接，请核对服务和地址',
    daemon_down:'cliolmd 未运行，请核对许可服务日志',
    expired:'授权已到期，请联系许可管理员',
    rejected:'授权校验失败，请由供应商核对授权',
    tool_missing:'未找到配套的 lmutil',
    not_configured:'未指定独立许可来源，请核对站点环境',
    ambiguous:'返回多个许可池，需在站点核对',
    timeout:'许可服务查询超时，请稍后复查'
   };
   html+=card('连接诊断 · '+h.server+' / '+h.project,tag('只读检查'),
    row('原厂客户端',esc(h.version))+
    row('clio_sos 许可',tag(tips[lic?.state]||'无法判定，请在站点核对',lic?.state==='advertised'?'blue':'warn'))+
    row('主服务',h.service==='running'?tag('运行中 · '+h.release,'ok'):tag('未确认可用','warn'))+
    row('工程库',h.repository==='verified'?tag('已核对登记路径','ok'):tag(h.repository==='mismatch'?'仓库位置已改变':'未确认','warn'))+
    row('工作区',h.workarea==='located'?tag('已定位，待核对修订','blue'):tag(h.workarea==='missing'?'目录不存在':h.workarea==='unchecked'?'尚未检查':'未就绪','warn'))+
    pad(small('许可查询仅查看服务状态，不占用席位。'+(err?'最近一次客户端日志 '+err.at+' · 27018 无法签出 clio_sos。请核对站点授权，再创建或重新打开工作区。':'诊断仅核对连接层级。确认基线前仍需读取修订并检查内容。'))))
  }
  if(rows.length)html+=card(v?'现场修订':'归档修订 · 未核对现场','',table(['工程模块','受控对象','修订 / Rev ID','状态','内容摘要',''],rows.map((x,i)=>[
   esc(name(x.mid)),esc(x.path)+small(x.rso||''),esc('R'+x.rev)+small(x.revId||'—'),tag(flag(x),x.clean?'ok':v?'warn':''),esc(x.sha256?.slice(0,12)||'—'),x.history?button('sos-history','查看历史',i,'link'):''
  ])));
  if(v?.clean&&changed){
   const list=v.impacted.map(name).join('、');
   html+=card('变更与复验范围',p.role==='owner'?button('sos-bind','确认新基线','','prime'):tag('等待负责人确认'),
    table(['对象','原修订','新修订','模块'],v.diff.map(x=>[esc(x.path),esc(x.before||'未绑定'),esc(x.after||'已移除'),esc(x.previous&&x.previous!==x.mid?x.previous+' → '+x.mid:x.mid)]))+
    pad('<p>需复验　<b>'+esc(list)+'</b></p>'+small('涉及上游依赖的下游也需复验。保留历次结果和评审记录，原阶段审批失效。')))
  }
  if(v&&!v.clean)html+=card('暂不能同步','',pad(small('请在 SOS 中检查签出、锁、修订和本地改动，处理后重新核对。平台不会自动覆盖文件或解除锁。')));
  if(v?.clean&&!changed){
   const ready=p.role==='owner'&&f.publish&&p.state.gate?.approved&&P.gateValid(p.state,p)&&!P.blockers(p.state,p).length;
   html+=card('阶段评审',ready?button('sos-publish','回写审批回执','','prime'):button('nav','查看阶段质量','阶段质量'),pad(small(!f.publish?'当前工作区未开放回写。':ready?'仅更新 SOS 中预先登记的回执文件。':'当前基线独立批准后，由项目负责人确认回写。')))
  }
  if(result?.log?.length)html+=card('基线变更记录','',result.log.map(x=>row(esc(x.summary)+' · '+esc(x.user)+small(x.info),small(x.time))).join(''));
  if(result?.reconciled){
   const r=result.reconciled,matched=r.status==='matched';
   html+=card('回执核对结果',tag(matched?'已核验 R'+r.revision:'尚未签入本次内容',matched?'ok':'warn'),
    pad(small(matched?'SOS 最新受控修订与审批摘要相符，未重复签入。':'回执仍为签入前的 R'+r.revision+'，本次核对没有写入 SOS。重试前将再次检查基线和审批。')+
    (!matched&&p.role==='owner'?button('sos-retry','重新确认签入',r.hash,'prime'):'')))
  }
  if(result?.publications?.length)html+=card('回执签入记录','',result.publications.map((x,i)=>row(esc(x.actor)+' · '+esc(x.hash.slice(0,12))+small(x.at),(p.role==='owner'&&f.publish?button('sos-reconcile','只读核对',i,'link'):'')+(x.receipt?button('sos-receipt','查看回执',i,'link'):'')+tag(x.state==='verified'?'已核验 R'+x.revision:x.state==='sending'?'回写中 · 超时请核对':'未确认 · 先核对 SOS 历史',x.state==='verified'?'ok':'warn'))).join(''));
  return html
 }
 async function action(a,value){
  if(offline||busy)return;
  const p=cur(),args={pid:p.pid,version:p.version},v=a==='sos-retry'?result?.current:result?.live;
  const id=++epoch,current=()=>id===epoch&&p===cur();
  async function request(op,extra={}){
   busy=true;problem='';result=null;render();
   try{
    const data=await api(op,{...args,...extra});
    if(!current())return;
    if(data.version!==p.version)throw Error('工程版本已变化，请刷新');
    result={...data,checked:new Date().toLocaleString('zh-CN')}
   }catch(e){if(current())problem=e.message}
   finally{if(current()){busy=false;render()}}
  }
  if(a==='sos-health')return request('sosHealth');
  if(a==='sos-read'||a==='sos-info')return request(a==='sos-read'?'sosInspect':'sosInfo');
  if(a==='sos-reconcile')return request('sosReconcile',{hash:result.publications[+value].hash});
  if(a==='sos-receipt'){
   const x=result.publications[+value];
   return modal('审批回执存档',small('SHA-256 '+x.hash)+'<pre>'+esc(x.receipt)+'</pre>')
  }
  if(a==='sos-history'){
   const x=v.rows[+value];
   return modal('SOS 历史 · '+x.path,small('Item '+x.item+' · '+x.rso+' · 最近 40 条有修订号的记录')+small('SHA-256 '+x.sha256)+
    table(['修订','动作 / 标签','操作人','时间',''],x.history.map(h=>[esc('R'+h.rev),esc(h.action)+small(h.label),esc(h.by),esc(h.at),
    p.sosFlags.download&&['owner','editor'].includes(p.role)&&/^[fF]/.test(x.flags)&&/^(checkin|create|ci)$/i.test(h.action)?button('sos-get','取回副本',value+':'+h.rev,'link'):''])))
  }
  if(a==='sos-get'){
   const [i,rev]=value.split(':'),x=v.rows[+i];
   const data=await api('sosExport',{...args,path:x.path,rev,item:x.item});
   if(!current()||!box.open)return;
   const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.data),c=>c.charCodeAt(0))]));
   link.download='R'+rev+'-'+x.path.split('/').at(-1);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000);toast('已取回副本 · SHA-256 '+data.sha256.slice(0,16));return
  }
  const retry=a==='sos-retry',publish=retry||a==='sos-publish';
  if(retry&&(!v||result?.reconciled?.hash!==value))return;
  if(!publish&&a!=='sos-bind')return;
  return modal(retry?'确认重试当前审批回执':publish?'确认签入审批回执':'确认基线与复验范围',small(v.server+' / '+v.project+' · '+v.digest)+
   (publish?'<p>将工程版本、审批人、时间和模块结果摘要写入专用 SOS 回执文件，并核对新修订。设计文件保持原样。</p>':
   '<p>以下模块原评审失效，需按新基线复验。'+esc(v.impacted.join('、'))+'</p>'+area('同步说明','reason')),publish?'确认签入':'确认并更新',async data=>{
    if(!current())throw Error('项目状态已更改，请重新核对');
    try{
     const saved=await api(publish?'sosPublish':'sosSync',{...args,confirm:true,digest:v.digest,management:p.state.rev,reason:data.reason,...(retry?{retryHash:value}:{})});
     if(!current())return;
     box.close();await refresh();toast(publish?'回执已核验 R'+saved.revision:saved.same?'基线未变化':'基线已更新，请按影响范围复验');
     await action('sos-info','')
    }catch(e){if(current()){box.close();reset();problem=e.message+(publish?'。打开「查看存档」可只读核对回执。':'');render()}else throw e}
   })
 }
 return {pane,action,reset}
};
