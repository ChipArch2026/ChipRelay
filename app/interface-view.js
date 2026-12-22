'use strict';
(function(root){
 const I=root.RelayInterface,B=root.ChipBudget,fmt=B.fmt;
 function demo(p,due){
  const put=(a,actor='周宁',role='owner')=>p.state=root.Portfolio.apply(p.state,a,{...p,actor,role,time:new Date().toISOString()});
  const plan={name:'采样使能 EN_SAMPLE',source:p.pid==='REVIEW_RC'?'14 位采集评审 接口规范 R3 · §4.2（演练）':'14 位采集 接口规范 R3 · §4.2（演练）',conditions:'电平转换器输出至采样开关。持续采样，负载含互连。信号有效至开关导通为端到端延时。',tx:'M1',rx:'M2',txOwner:'周宁',rxOwner:'林清',txDomain:'VDD_CTRL',rxDomain:'VDD_SAMP',txPort:'sample_en_o',rxPort:'en_i',
   keys:{high:'VOH',low:'VOL',width:'有效脉宽',delay:'开关导通延时'},
   values:{...{txMin:1.62,txMax:1.98,rxMin:1.08,rxMax:1.32,voh:1.02,vol:.12,vih:.88,vil:.3,loss:.04,peak:1.32,rating:1.4,drive:1.2,pin:.65,wire:.25,launch:2,cross:1.5,settle:4,limit:9,pulse:7,shrink:1.5,minimum:5,ready:12,release:14,backfeed:.3,leakLimit:.5},voh:.90,wire:.75,release:9},
   states:{on:'高有效，监测接收端采样开关实际导通，不以命令回读代替。',txOff:'接收端常供电下拉保持低，禁止采样。',rxOff:'接收域掉电前断开输出，检查反灌电流和引脚峰值。',off:'两路掉电后开关断开，复位状态不得依赖寄存器保持。',start:'从电源斜坡起点计时，先等待接收域就绪，再释放隔离。',fault:'欠压或丢钟时异步禁止采样，故障清除后重新握手。',model:'演练假定模型覆盖表内三组工况。实物项目须另附晶体管级对照报告。'}};
  const cases=['TT · 25 °C','SS · 85 °C','FF · −40 °C'];
  p.drill=true;p.goal='控制域到采样域的使能信号跨域交付';
  p.mods=[
   ['时序控制','周宁',[],[['VOH','mV','>=',900,[1100,1050,1120]],['VOL','V','<=',.18,[.08,.12,.09]]]],
   ['采样开关','林清',['M1'],[['有效脉宽','ps','>=',4000,[5600,5100,5900]],['开关导通延时','ns','<=',11,[7.2,8.6,6.7]]]],
   ['数据锁存','林清',['M2'],[['数据有效时间','ns','<=',18,[11,15,10]]]]
  ].map(([name,owner,deps,items],i)=>{
   const metrics=items.map(([key,unit,op,limit])=>({key,unit,op,limit})),id='M'+(i+1),basis='同一组工况与供电时序，采样动作以实际开关状态为准';
   const sampleContract={spec:plan.source,netlist:name+' R3',models:p.pid==='REVIEW_RC'?'14 位采集评审 演练模型':'14 位采集 演练模型',bench:'TB_LINK R1',stimulus:plan.conditions,window:basis,coverage:'三组虚构工况，仅供演练',criterion:'逐工况核对工程限值及接口约束'};
   return {id,v:1,name,owner,deps,basis,plan:{name,owner,deps,metrics,cases,basis},sampleContract,sampleValues:Object.fromEntries(items.map(t=>[t[0],t[4]])),metrics:metrics.map(t=>t.key+' '+t.op+' '+t.limit+' '+t.unit),electrical:{fingerprint:'LINK-'+id+'-v1',cases:3,total:3*metrics.length}}
  });
  put({kind:'profile',stage:3,line:'混合信号',team:'接口集成组',lead:'周宁',scope:p.pid==='REVIEW_RC'?'跨团队审查采样模式的稳态功耗与上电边界':p.goal,due});
  put({kind:'ip',mid:'M1',name:'CTRL',process:'演练工艺',version:'3.0',source:p.pid==='REVIEW_RC'?'14 位采集评审 规格清单':'14 位采集 规格清单',path:'TOP/CTRL',maturity:'评审'});
  for(const m of p.mods){
   put({kind:'contract',mid:m.id,fields:m.sampleContract,reason:'冻结演练口径'},m.owner,m.owner==='周宁'?'owner':'editor');
   put({kind:'contractDecision',mid:m.id,approve:true,reason:'演练计划已核对'},'唐言','reviewer')
  }
  p.version=2;
  for(const m of p.mods){root.RelayDrill.measure(p,m,'ok',m.owner);m.code='done';m.label='已复核';m.electrical.reviewBy='唐言'}
  put({kind:'interfacePlan',plan,reason:'首轮跨域核对，保留三处冲突供双方评审'});
  return p
 }
 function create(kit){
  const {cur,actor,offline,esc,tag,small,card,table,row,button,blank,options,modal,field,area,select,box,save,render,trace,loadLinkDemo}=kit;
  let focus='',offset=0,view='bad',last='';
  const name=(p,id)=>p.mods.find(m=>m.id===id)?.name||id;
  const pick=p=>I.list(p.state).find(b=>b.id===focus)||I.list(p.state)[0];
  const text=(n,u)=>n==null?'—':fmt(n)+' '+u;
  const state=v=>v.approved?'接口已批准':v.returned?'已退回':!v.acks.tx||!v.acks.rx?'待两端确认':'待独立复核';
  const result=(p,b)=>I.evaluate(p.state,p,b);
  const impact=(p,v)=>v.affected.map(mid=>name(p,mid)).join('、')||'无新增复验项';
  const stamp=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
  const pairs=p=>p.mods.flatMap(rx=>rx.deps.map(tx=>[tx,rx.id]));
  const reps=p=>p.members.filter(x=>['owner','editor'].includes(x.role)).map(x=>x.name);
  const link=(p,b)=>button('if-jump',I.latest(b).plan.name,JSON.stringify([p.pid,b.id]),'link');
  function overview(ps){
   const all=ps.flatMap(p=>I.list(p.state).map(b=>({p,b,r:result(p,b),v:I.latest(b)})));
   if(!all.length)return '';
   const alerts=all.filter(({r,p})=>p.state.profile.stage>=3?r.gaps.length:r.planCount);
   return card('跨模块接口风险',tag(alerts.length+' / '+all.length+' 项待处理',alerts.length?'warn':'ok'),alerts.length?
    table(['芯片 / 接口','发送端 → 接收端','处置进度','主要缺口'],alerts.map(({p,b,r,v})=>[esc(p.name)+small(b.id)+link(p,b),esc(v.plan.txOwner+' → '+v.plan.rxOwner),tag(state(v),v.approved?'ok':'blue'),esc(r.gaps.slice(0,3).join('，'))])):blank('当前阶段已登记接口均符合要求'))
  }
  function summary(p){
   const items=I.list(p.state);
   return items.length?card('跨模块接口',button('nav','接口协同','接口协同','link'),items.map(b=>{
    const v=I.latest(b),r=result(p,b);
    return row(link(p,b)+small(r.gaps.join(' · ')||'读数与顶层报告均已核对'),tag(state(v),r.pass?'ok':'warn'))
   }).join('')):''
  }
  function pane(p){
   const b=pick(p),list=I.list(p.state),own=p.role==='owner',can=p.state.profile&&pairs(p).length&&reps(p).length>=2;
   const sample=offline&&p.pid!=='LINK_RC'?button('if-demo','切换到独立接口演练'):'',add=own&&can?button('if-new','＋ 新建接口','','prime'):'';
   if(!b)return card('从已有设计依赖建立接口',sample+add,'<div class="pad"><b>发送端保证什么，接收端需要什么？</b><p>关联两端模块和四项工程指标，核对电平、负载、时限、脉宽、上电顺序与掉电反灌。两端分别确认后交给独立成员复核。</p>'+
    (!p.state.profile?button('nav','登记项目计划','项目计划'):!pairs(p).length?small('先在工程工作区为接收模块指定直接上游。')+(offline?'':button('design','工程工作区')):reps(p).length<2?small('需要两名有设计权限的责任人。'):!own?small('由项目负责人提交接口方案。'):small('可以保留缺项进行协商，补齐约束后方可批准。'))+'</div>');
   const v=I.latest(b),q=v.plan,r=result(p,b),key=[p.pid,b.id,v.rev].join('/');
   if(last!==key){last=key;view='bad';offset=0}
   const bad=r.checks.filter(t=>t.state!=='符合'),open=!v.returned&&!v.approved;
   const enabled=can&&own,review=open&&['reviewer','owner'].includes(p.role)&&![v.author,q.txOwner,q.rxOwner].includes(actor());
   const tools='<div class="if-tools"><div>'+list.map(x=>button('if-pick',I.latest(x).plan.name,x.id,x.id===b.id?'chosen':'')).join('')+'</div><div>'+sample+button('if-export','导出接口档案')+add+'</div></div>';
   const endpoint=side=>{
    const who=q[side+'Owner'],ack=v.acks[side],tx=side==='tx',unit=tx?'发送端':'接收端';
    const sign=open&&!ack&&!r.stale&&actor()===who&&['owner','editor'].includes(p.role);
    return '<div class="if-end"><span>'+unit+'　/　'+esc(q[side+'Domain'])+'</span><b>'+esc(name(p,q[side]))+' <code>'+esc(q[side+'Port'])+'</code></b>'+
     '<div>'+esc(text(q.values[side+'Min'],'V')+' – '+text(q.values[side+'Max'],'V'))+'</div><div class="if-owner">'+esc(who)+' '+(ack?tag(ack.accept?'已确认':'已退回',ack.accept?'ok':'warn'):sign?button('if-ack',unit+'确认',side):tag(v.returned?'等待修订':'待确认'))+'</div></div>'
   };
   const route='<div class="if-route">'+endpoint('tx')+'<div class="if-wire"><span>跨域信号</span><i></i><span>'+esc(b.id+' · V'+v.rev)+'</span></div>'+endpoint('rx')+'</div>';
   const head=card(q.name,tag(state(v),v.approved?'ok':'blue')+(review?button('if-review','独立复核','','prime'):'')+(enabled?button('if-edit','修订接口'):''),
    route+'<div class="if-basis">'+esc(q.source)+'　·　'+esc(q.conditions)+'</div>');
   const tips={'高电平裕量':'核对电平转换器的输出保证值与接收阈值','低电平裕量':'核对低电平驱动和地电位偏移','负载余量':'检查扇出、输入电容和布线寄生','端到端时限':'分别核对跨域延时与物理动作时间','上电释放顺序':'推迟解除隔离，或提前确认接收域就绪','掉电反灌':'核对掉电钳位与防反灌通路','接收端耐压':'检查过冲和接收端耐压','最短有效脉宽':'评估脉冲展宽或握手机制'};
   const visible=bad.length&&view==='bad'?bad:[...bad,...r.checks.filter(x=>x.state==='符合')];
   const checkRows=visible.map(t=>'<div class="if-check"><div><b>'+esc(t.label)+'</b>'+small(t.expr)+'</div><strong class="'+(t.state==='符合'?'if-green':'if-red')+'">'+esc(text(t.margin,t.unit))+'</strong><div>'+tag(t.state,t.state==='符合'?'ok':'warn')+'</div><div>'+esc(t.missing.length?'待补 '+t.missing.join('、'):t.state==='符合'?'':tips[t.label]||'核对两端参数和规格来源')+'</div></div>').join('');
   const params='<details><summary>查看全部约束参数</summary><div class="if-params">'+Object.entries(I.fields).map(([k,[l,u]])=>'<div>'+esc(l)+small(text(q.values[k],u))+'</div>').join('')+'</div></details>';
   const checks=card('规格核对　'+(13-bad.length)+' / 13 符合',tag(bad.length?bad.length+' 项冲突或缺参':'规格数值符合',bad.length?'warn':'ok')+(bad.length?button('if-filter',view==='bad'?'展开全部':'只看异常'):''),
    checkRows+params);
   const message=r.gaps.slice(bad.length).join('　·　');
   const demoGuide=offline&&['LINK_RC','DEMO0'].includes(p.pid)?'<details class="if-help"><summary>演练步骤 · 处理冲突并完成三方确认</summary><p>周宁点击「修订接口」，在演练方案中检查改动，填写原因并提交。周宁确认发送端，切换林清确认接收端，再切换唐言独立复核。虚构数据只用于演练，顶层报告仍需在团队版提交。</p></details>':'';
   const todo='<section class="if-todo"><div class="if-line"><b>当前待办</b>'+button('nav','查看阶段质量','阶段质量','link')+'</div>'+esc(message||(!bad.length?'接口及本版工程证据已核对。':'请先修订上方冲突。'))+demoGuide+'</section>';
   const power=card('电源状态与验证依据',tag('双方声明 · 须由报告佐证','blue'),'<div class="if-states">'+Object.entries(I.states).map(([k,label])=>row('<b>'+esc(label)+'</b>',q.states[k]?esc(q.states[k]):tag('待补充','warn'))).join('')+'</div>');
   const points=r.cases.slice(offset,offset+20).map(c=>[esc(c.name),...c.values.map(x=>button('if-trace',text(x.value,x.unit),JSON.stringify([x.mid,x.key,c.name]),'link')+small(x.ok===null?x.problem||'缺证据':x.rawUnit!==x.unit?text(x.raw,x.rawUnit):'')+(x.ok===false?tag('超限','warn'):'')),tag(c.pass?'符合':'待处理',c.pass?'ok':'warn')]);
   const nav=(offset?button('if-page','上一页',String(offset-20)):'')+(offset+20<r.cases.length?button('if-page','下一页',String(offset+20)):'');
   const report=p.state.signoffs?.interface,coverage=v.coverage?.at(-1);
   const verify=!offline&&r.reportOK&&!r.covered&&v.approved&&r.gaps.length===1&&['owner','reviewer'].includes(p.role)&&![v.author,q.txOwner,q.rxOwner,report.author].includes(actor());
   const assigned=v.approved&&v.affected.length?card('复验分派',tag('按工程依赖更新','blue'),table(['责任模块','负责人','工程检查','操作'],v.affected.map(id=>{
    const m=p.mods.find(x=>x.id===id),issues=m?root.CircuitPolicy.defects(p.state,m,3):['模块已移除'];
    return [esc(name(p,id)),esc(m?.owner||'—'),issues.length?esc(issues.join('，')):tag('本版已复核','ok'),m?button('if-retest','打开验收',id,'link'):'—']
   }))):'';
   const proof=card('同工况工程读数',tag(r.cases.filter(c=>c.pass).length+' / '+r.cases.length+' 工况符合',r.failed||r.missing?'warn':'blue')+nav,
    '<div class="if-reading">'+table(['工况','发送 VOH','发送 VOL','接收脉宽','实际动作延时','判定'],points)+'</div><div class="if-basis">点击数值查看该工况的工程来源。读数符合后，仍需核对负载、掉电、异常状态和模型对照报告。</div>'+
    row('顶层接口、时序与启动',r.reportOK?tag('已独立批准','ok')+button('reportFile','下载报告','interface'):tag('待本版报告','warn')+button('nav','阶段质量','阶段质量','link'))+
    (r.reportOK?row(r.covered?tag('本接口报告覆盖已核对','ok'):tag('待逐项核对报告覆盖','warn'),verify?button('if-verify','核对报告覆盖','','prime'):small(r.covered?coverage.actor+' · '+stamp(coverage.time):'由独立成员在读数与工程验收完成后核对')):'')+
    (coverage?'<details><summary>'+esc(r.covered?'本版覆盖记录':'历史覆盖记录 · 当前已失效')+'</summary>'+small(coverage.digest)+Object.keys(I.sections).map(k=>row(esc(I.sections[k]),esc(coverage.refs[k]))).join('')+small(coverage.reason)+'</details>':''));
   const history=card('确认、分派与修订记录',tag('工程 V'+p.version+' · 基线 R'+p.state.baseline),
    [...b.versions].reverse().map((z,i)=>'<details'+(i?'':' open')+'><summary>'+esc('V'+z.rev+'　'+state(z)+'　'+z.author+' · '+stamp(z.time)+'　'+z.reason)+'</summary>'+
     row(z.approved?'本版复验范围':'批准后预计复验',esc(impact(p,z)))+
     ['tx','rx'].map(k=>row(k==='tx'?'发送端':'接收端',esc(z.plan[k+'Owner']+' · '+(z.acks[k]?stamp(z.acks[k].time)+' · '+z.acks[k].reason:'未确认')))).join('')+
     (z.reviewer?row('独立复核',esc(z.reviewer+' · '+stamp(z.at)+' · '+z.decision)):'')+button('if-version','查看本版方案',String(z.rev),'link')+'</details>').join(''));
   return '<div class="if-page">'+tools+head+checks+todo+assigned+proof+power+history+'</div>'
  }
  function edit(p,b){
   const v=b&&I.latest(b),q=v?.plan||{},links=pairs(p),people=reps(p),demoPlan=offline&&b&&((['LINK_RC','DEMO0'].includes(p.pid)&&v.rev===1)||(p.pid==='REVIEW_RC'&&b.id==='IF001'&&v.rev===2));
   const current=links.find(([tx,rx])=>tx===q.tx&&rx===q.rx)||links[0];
   const pair=select('发送模块 → 接收模块（工程直接依赖）','pair',links.map(([tx,rx])=>[tx+'/'+rx,name(p,tx)+' → '+name(p,rx)]),current.join('/'));
   const side=k=>'<div class="if-edit-col"><b>'+(k==='tx'?'发送端':'接收端')+'</b>'+field('端口',k+'Port',q[k+'Port'])+field('电源域',k+'Domain',q[k+'Domain'])+select('确认责任人',k+'Owner',people,q[k+'Owner']||people[k==='tx'?0:1])+'</div>';
   const values=Object.entries(I.fields).map(([k,[label,u]])=>'<label>'+esc(label+' / '+u)+'<input type="number" step="any" min="0" name="'+k+'" value="'+esc(q.values?.[k])+'" placeholder="待定"></label>').join('');
   const states=Object.entries(I.states).map(([k,l])=>'<label>'+esc(l)+'<textarea name="state_'+k+'" rows="2" maxlength="500" placeholder="待补说明">'+esc(q.states?.[k])+'</textarea></label>').join('');
   const sample=demoPlan?'<div class="if-sample"><b>演练修订建议</b><p>选择保证 VOH 达 1.02 V 的驱动单元，布线寄生目标降至 0.25 pF，将释放时刻延至 14 µs。仅作用于本次演练表单。</p><button type="button" data-a="if-fill">填入演练修订值</button></div>':'';
   modal(b?'修订接口 · '+b.id+' V'+(v.rev+1):'新建跨模块接口',
    sample+field('信号或接口名称','name',q.name)+pair+'<div class="if-edit">'+side('tx')+side('rx')+'</div>'+field('规格来源、版本和条款','source',q.source)+area('测试边界、工作模式和测量口径','conditions',q.conditions)+
    '<div class="if-preview" aria-live="polite"></div><h3>电平、负载、时序和上电要求</h3>'+small('数值为经过电平转换后的链路边界。填写全工况保证值，未知参数留空。')+'<div class="if-edit">'+values+'</div><h3>工程读数映射</h3><div id="if-map"></div><h3>电源状态与验证依据</h3>'+states+area('本次提交原因','reason'),'提交双方确认',d=>{
     const plan=read(d);I.normalize(plan,p);
     focus=b?.id||'IF'+String(I.list(p.state).length+1).padStart(3,'0');
     return save({kind:'interfacePlan',id:b?.id,revision:v?.rev,reason:d.reason,plan},p)
    });
   const form=box.querySelector('form');
   function read(d){
    const [tx,rx]=d.pair.split('/');
    return {tx,rx,name:d.name,source:d.source,conditions:d.conditions,txPort:d.txPort,rxPort:d.rxPort,txDomain:d.txDomain,rxDomain:d.rxDomain,txOwner:d.txOwner,rxOwner:d.rxOwner,
     keys:Object.fromEntries(Object.keys(I.measure).map(k=>[k,d['map_'+k]])),values:Object.fromEntries(Object.keys(I.fields).map(k=>[k,d[k]])),states:Object.fromEntries(Object.keys(I.states).map(k=>[k,d['state_'+k]]))}
   }
   function mapping(){
    const [tx,rx]=form.elements.pair.value.split('/');
    form.querySelector('#if-map').innerHTML=Object.entries(I.measure).map(([k,[l,s,op,u]])=>{
     const m=p.mods.find(m=>m.id===(s==='tx'?tx:rx)),keys=B.metrics(m).filter(t=>t.op===op&&B.family(t.unit)===B.family(u));
     return '<label>'+esc(name(p,m.id)+' · '+l+' '+op+' / '+u)+'<select name="map_'+k+'">'+options([['','待关联'],...keys.map(t=>[t.key,t.key+' · '+t.unit])],q[s]===m.id?q.keys?.[k]:'')+'</select></label>'
    }).join('')
   }
   function preview(){
    const el=form.querySelector('.if-preview'),d=Object.fromEntries(new FormData(form)),plan=read(d);
    try{
     const model=I.normalize({...plan,name:d.name||'预览',source:d.source||'预览',conditions:d.conditions||'预览',txPort:d.txPort||'预览',rxPort:d.rxPort||'预览',txDomain:d.txDomain||'预览',rxDomain:d.rxDomain||'预览'},p);
     const r=I.inspect(model,p),issues=r.checks.filter(t=>t.state!=='符合');
     const prev=b&&[...b.versions].reverse().find(x=>x.approved),affected=I.scope(p.state,p,model,prev);
     el.textContent=(issues.length?issues.length+' 项冲突或缺参 · '+issues.slice(0,3).map(t=>t.label).join('、'):'13 项数值符合')+(r.gaps.length>issues.length?'　另有 '+(r.gaps.length-issues.length)+' 项待补':'')+(affected.length?'　批准后复验 '+affected.map(id=>name(p,id)).join('、'):'')
    }catch(e){el.textContent=e.message}
   }
   mapping();preview();form.oninput=e=>{if(e.target.name==='pair')mapping();preview()}
  }
  function action(a,id){
   const p=cur(),b=pick(p);
   if(a==='if-demo')return loadLinkDemo();
   if(a==='if-jump'){const [pid,bid]=JSON.parse(id);focus=bid;return kit.open(pid)}
   if(a==='if-pick'){focus=id;return kit.open()}
   if(a==='if-new'||a==='if-edit')return edit(p,a==='if-new'?null:b);
   if(!b)return;
   const v=I.latest(b),q=v.plan,r=result(p,b),ref={id:b.id,revision:v.rev};
   if(a==='if-filter'){view=view==='bad'?'all':'bad';return render()}
   if(a==='if-page'){offset=Number(id);return render()}
   if(a==='if-trace')return trace(...JSON.parse(id));
   if(a==='if-retest')return trace(id);
   if(a==='if-verify'){
    const report=p.state.signoffs.interface;
    return modal('核对报告覆盖 · '+b.id+' V'+v.rev,'<b>'+esc(report.name)+'</b>'+small('SHA-256 · '+report.digest)+small('按报告填写页码、波形编号或章节。若有缺项，请在阶段质量页补交报告。')+
     Object.entries(I.sections).map(([k,t])=>field(t,k,'','text','maxlength="240"')).join('')+area('逐项核对结论','reason'),'确认覆盖',d=>save({...ref,kind:'interfaceVerify',digest:report.digest,reason:d.reason,refs:Object.fromEntries(Object.keys(I.sections).map(k=>[k,d[k]]))},p))
   }
   if(a==='if-fill'&&offline&&['LINK_RC','REVIEW_RC','DEMO0'].includes(p.pid)){
    const f=box.querySelector('form');for(const [k,x] of Object.entries({voh:1.02,wire:.25,release:14}))f.elements[k].value=x;
    f.elements.voh.dispatchEvent(new Event('input',{bubbles:true}));return
   }
   if(a==='if-ack'||a==='if-review'){
    const ack=a==='if-ack',title=ack?(id==='tx'?'发送端确认':'接收端确认'):'独立复核';
    const labels=[['no','退回并说明原因'],['yes',ack?'确认本端约束':'批准接口方案']];
    if(!ack&&(!v.acks.tx?.accept||!v.acks.rx?.accept||r.planCount>1))labels.pop();
    return modal(title+' · '+b.id+' V'+v.rev,'<b>'+esc(q.name)+'</b>'+small(q.source+' · '+q.conditions)+row('两端责任人',esc(q.txOwner+' → '+q.rxOwner))+
     row('预计复验范围',esc(impact(p,v)))+small(r.gaps.slice(0,r.planCount).join(' · '))+
     select('决定','choice',labels)+area('核对依据或修改意见','reason'),'记录决定',d=>save({...ref,reason:d.reason,...(ack?{kind:'interfaceAck',side:id,accept:d.choice==='yes'}:{kind:'interfaceDecision',approve:d.choice==='yes'})},p))
   }
   if(a==='if-version'){
    const z=b.versions.find(x=>x.rev===Number(id)),old=z.plan,prior=b.versions[z.rev-2]?.plan;
    return modal('历史方案 · '+b.id+' V'+id,'<b>'+esc(old.name+' · '+old.source)+'</b>'+small(old.conditions)+
     row(esc(old.txDomain+' / '+old.txPort),esc(old.rxDomain+' / '+old.rxPort))+
     table(['约束参数','上一版','本版'],Object.entries(I.fields).map(([k,[label,u]])=>[esc(label),esc(text(prior?.values[k],u)),tag(text(old.values[k],u),prior&&prior.values[k]!==old.values[k]?'blue':'')]))+
     Object.entries(I.states).map(([k,l])=>row(esc(l),esc(old.states[k]||'待补充'))).join(''))
   }
   if(a==='if-export'){
    const report=p.state.signoffs?.interface,record={format:'chiprelay-interface/1',offline,at:new Date().toISOString(),project:{pid:p.pid,name:p.name,version:p.version,baseline:p.state.baseline,management:p.state.rev},record:b,evaluation:r,report:report&&{digest:report.digest,name:report.name,approved:report.approved,version:report.version}};
    const node=document.createElement('a');node.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));node.download=p.pid+'-'+b.id+'-V'+v.rev+'.json';node.click();setTimeout(()=>URL.revokeObjectURL(node.href),3000)
   }
  }
  return {pane,action,overview,summary}
 }
 root.RelayInterfaceView={create,demo}
})(globalThis);
