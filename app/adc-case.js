'use strict';
// Only embedded in the standalone file. No queries to the team service.
(function(g){
 const products=[
  ['14 位高精度数据采集芯片','工业测量','精密采集组',3,4,'采样时钟','第二代 · 2 MSPS，10 mW，−40 至 125 °C。先排查唤醒时钟，再核对功耗与高温覆盖。'],
  ['12 位通用数据采集芯片','通用采集','精密采集组',6,10,'采样时钟','第一代 · 1 MSPS，15 mW，−40 至 85 °C。复盘已归档数据，评估存量产品变更。'],
  ['低功耗传感器接口芯片','传感器接口','传感器组',3,17,'传感器唤醒','与两代采集芯片共用时钟 IP，复查低功耗模式。'],
  ['多通道电源管理芯片','电源管理','电源组',5,21,'上电时序','电源时序与复位释放，保留原时钟基线。'],
  ['低功耗时钟芯片','时钟产品','时钟组',2,26,'低功耗振荡器','独立时钟产品，跟踪锁定时间与高脉宽。']
 ];
 function render(ps,e,b){
  const pick=id=>ps.find(p=>p.pid===id),p=pick('DEMO0'),q=pick('DEMO1');
  if(!p||!q)return '<p>当前演练缺少一代或二代项目。请保留现有记录，在独立浏览器环境打开随包演练。</p>';
  const num=(x,unit)=>Number.isFinite(x)?Number(x.toPrecision(5))+' '+unit:'待核对';
  const clock=p.mods.find(x=>x.id==='M1'),top=p.mods.find(x=>x.id==='M2');
  const versions=ps.filter(x=>x.pid.startsWith('DEMO')&&x.state.ips.some(i=>i.name==='CLKGEN'&&i.version==='2.3'&&i.process==='40 nm LP'));
  const snapshot=p,budget=snapshot?.state.chipBudgets?.[0];
  const cost=budget&&g.ChipBudget.evaluate(snapshot.state,snapshot,budget);
  const limit=clock?.plan?.metrics.find(m=>m.key==='锁定周期')?.limit;
  const row=clock?.rows?.find(r=>r.key==='锁定周期'&&r.case==='SS / 85°C / 50 fF');
  const issue=clock?.electrical.stale||!clock?.electrical.valid?'时钟原数据失效，需补本版测量':('85 °C、50 fF 下测得 '+num(row?.value,'周期')+'，上限 '+num(limit,'周期'));
  const gaps=g.ProductReview.evaluate(p.state,p),missing=gaps.reduce((a,v)=>a+v.missing,0),failed=gaps.reduce((a,v)=>a+v.failed,0);
  const steps=[
   ['复用评估','上代报告还能用几项？','对照两代时钟，区分可引用、可复算、待补测和超限。',issue],
   ['芯片预算','模块达标，整片就达标吗？','对照模块上限与分配额，追踪三路功耗。可切换到输入参考噪声。',cost?'功耗最坏值 '+num(cost.worst?.value,'mW')+' · '+(cost.pass?'本项已通过':'仍需处理'):'打开第二代预算样例，检查 10 mW 上限'],
   ['IP 资产','改版会影响哪些产品？','公共 IP 团队发布时钟修订。先查引用，再按项目决定是否升级。',versions.length+' 个产品仍引用 2.3 版时钟'],
   ['AI 设计助手','让助手复查锁定周期','进入二代时钟任务，绑定授权的复查方法，运行规则核查。','离线使用规则，不向模型发送数据'],
   ['电路验收','复验做到哪一步了？','时钟先复测、独立复核，再核对顶层唤醒。','时钟 · '+(clock?.label||'待查')+'　顶层 · '+(top?.label||'待查')],
   ['硅后验证','第一代回片留下了什么？','对比复位释放延迟、仿真参考值和测量不确定度。','第一代样片演练 · 4 颗样片 × 3 种条件'],
   ['设计知识库','把检查方法交给下一代','查看第一代时钟问题的原因和复验建议，或进入 Skill 管理。','设计经验和方法版本分别保留']
  ];
  const spec=[['分辨率','12 位','14 位'],['采样率','1 MSPS','2 MSPS'],['功耗上限','15 mW','10 mW'],['工作温度','−40 至 85 °C','−40 至 125 °C']];
  const btn=(dest,title,cls='')=>b('adc-step',title,dest,cls);
  return '<div class="adc-story"><div class="adc-intro"><div><small>百人模拟芯片公司　/　产品换代演练</small><h2>下一代采集芯片，能沿用多少设计？</h2><p>从第一代通用采集芯片升级到工业测量产品。先判断旧数据是否适用，再把需要复查的任务交给具体的人。</p>'+btn('复用评估','比较两代时钟','prime')+btn('设计项目','查看产品线')+'</div><div class="adc-spec"><strong>产品目标</strong><strong>第一代</strong><strong>第二代</strong>'+spec.flatMap(row=>row.map(v=>'<span>'+e(v)+'</span>')).join('')+'</div></div>'+
   '<div class="adc-alert"><b>评审提醒</b>　二代产品目标 125 °C。登记规格 '+gaps.length+' 项，必要读数缺 '+missing+' 项，超限 '+failed+' 项。'+btn('产品规格','查看缺项与责任人','link')+btn('AI 技术评审','打开技术评审','link')+'</div>'+
   '<div class="adc-steps">'+steps.map(([a,t,d,r],i)=>'<section><div><small>0'+(i+1)+'　'+a+'</small><h3>'+t+'</h3><p>'+d+'</p><b>'+e(r)+'</b></div><footer>'+btn(a,'打开'+a,'link')+(i===1?btn('接口协同','看采样接口','link'):i===2?btn('变更评审','处理改版','link'):i===4?btn('阶段质量','查未结事项','link'):i===6?btn('Skill','管理一代 Skill','link'):'')+'</footer></section>').join('')+
   '<section><div><small>08　资源排期</small><h3>两个项目都要同一位工程师</h3><p>查看五款产品的排期、责任人和风险，核对重叠时段的投入。</p><b>公司负责人视角</b></div><footer>'+btn('跨项目调度','查看跨项目调度','link')+'</footer></section></div>'+
   '<p class="adc-note">构造数据，仅供操作演练。二代时钟、功耗、接口和技术评审共用一份工程记录。一代样片独立复盘。标称位数不等于动态性能，不能用演练代替签核。换代案例只读取当前离线数据，不影响团队项目。</p></div>'
 }
 g.ADCExercise={products,render};
})(globalThis);
