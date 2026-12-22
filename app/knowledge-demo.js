'use strict';
// Bundled only in the offline workbook. No connection to any team's engineering journal.
window.KnowledgeDemo=function(){
 const K=DesignKnowledge,R=RelayReuse,P=Portfolio;
 const events=[],actors={'林清':'editor','周宁':'owner','唐言':'reviewer','徐晴':'viewer'};
 function make(target){
  const pid=target?'NX2':'WA1',name=target?'14 位高精度数据采集芯片':'12 位通用数据采集芯片',key='lock_cycles',unit='cyc';
  const cases=target?['TT','SS','FF']:['TT','SS'],metrics=[{key,unit,op:'<=',limit:target?28:32},{key:'pulse_width',unit:'ns',op:'>=',limit:4}];
  const s=P.blank(),plan={cases,metrics,basis:'WAKE-04 · 唤醒锁定时序'},m={id:'M1',name:'时钟唤醒控制',owner:'林清',v:1,deps:[],caseNames:cases,metrics:metrics.map(k=>k.key+' '+k.op+' '+k.limit+' '+k.unit)};
  const p={pid,name,version:2,revision:1,state:s,mods:[m],members:Object.entries(actors).map(([name,role])=>({name,role}))};
  const fingerprint=pid+'-DEMO-v1',binding=pid+'.M1.v1';
  s.baseline=1;s.ips=[{mid:'M1',name:'CLKGEN',process:'40 nm LP',version:'2.3'}];
  s.contracts={M1:{engineeringVersion:2,approved:true,after:0,fingerprint,revision:1,fields:{spec:target?'NX2 §3.1':'WA1 §2.4',netlist:'CLKGEN 2.3',models:'40 nm LP / A',bench:'WAKE_TB r4',stimulus:'深睡唤醒，参考时钟 20 MHz',window:'从唤醒有效到锁定持续 4 拍',coverage:'量产电压，规定温区',criterion:'全部工况满足限值'}}};
  function measure(values){
   const run=values?p.version+1:0;
   const rows=metrics.flatMap((k,j)=>cases.map((c,i)=>{
    const value=values?(j?[5.2,4.2,4.6][i]:values[i]):null;
    return {case:c,key:k.key,value,margin:values?Number(((value-k.limit)*(j?1:-1)).toFixed(2)):null,status:values?'OK':'',source:values?'演练 / '+pid+'-'+c+'.csv':'',id:pid+'-'+j+'-'+i}
   }));
   const totals=metrics.map(k=>({...k,expected:cases.length,valid:values?cases.length:0,failed:0,pass:values?cases.length:0,worst:values?rows.filter(r=>r.key===k.key).sort((a,b)=>a.margin-b.margin)[0]:null}));
   m.code=values?'done':'open';m.measurement=run;
   m.electrical={binding,fingerprint,totals,run,runBy:values?'林清':'',reviewBy:values?'唐言':'',revision:'演练 R'+run,runBinding:values?binding:'',runHash:values?'DEMO-'+pid+'-'+run:'',total:rows.length,pass:values?rows.length:0,valid:values?rows.length:0,failed:0};
   p.detail={meta:m.electrical,rows,plan};if(values)p.version+=3
  }
  p.measure=measure;measure(target?null:[22,30]);
  if(!target){
   s.techReviews=[{id:'TR001',items:[{key:'circuit:M1',ref:'E01',title:'锁定周期超限',detail:'SS 角需要 36 个周期，上限为 32 个周期。',source:{mid:'M1',metric:key,case:'SS',run:'DEMO-WA1-OLD'}}]}];
   s.techJobs=[{id:'FIX001',report:'TR001',ref:'E01',key:'circuit:M1',title:'锁定周期超限',closed:true,proof:{actor:'林清',reason:'同步后同时拉起计数使能，重跑 TT、SS。',source:'演练 / WA1-SS.csv'},events:[{kind:'复核关闭',actor:'唐言',time:'2026-12-17T09:30:00+08:00',reason:'SS 角为 30 周期，符合原规格。'}]}]
  }
  return p
 }
 const a=make(false),b=make(true),ps=[a,b];
 function projects(actor){for(const p of ps)p.role=actors[actor];return ps}
 function ask(actor,d){
  projects(actor);
  const res=K.apply({actor,get:id=>ps.find(p=>p.pid===id),events,detail:p=>p.detail,uuid:()=>crypto.randomUUID(),at:new Date().toISOString()},d);
  if(res.event)events.push(JSON.parse(JSON.stringify(res.event)));return res
 }
 const base={action:'submit',src:a.pid,mid:'M1',stamps:[R.stamp(a)]};
 const note={title:'深睡唤醒后，锁定计数晚启动',observed:'慢角下，唤醒到锁定用了 36 个参考时钟周期，超过 32 周期上限。',cause:'计数使能在同步完成后又等待了一次状态轮询，慢角下额外消耗 6 拍。',remedy:'保留两级同步器，将计数使能与同步完成对齐，保留连续 4 拍锁定判据。',scope:'CLKGEN 2.3，20 MHz 参考时钟，深睡唤醒，使用同一锁定判据。',exclude:'参考时钟可停振、异步旁路或锁定定义不同的模式，需另行评审。',method:'从唤醒有效开始计时，逐角检查锁定持续 4 拍，按目标规格计算最小裕量。'};
 const x=ask('林清',{...base,key:'lock_cycles',note,confidence:'confirmed',fix:'FIX001'}).event;
 ask('唐言',{action:'review',stamps:base.stamps,card:x.id,approve:true,reason:'核对了整改记录、锁定持续时间及两角计数。仅限登记条件。'});
 ask('林清',{...base,key:'pulse_width',confidence:'hypothesis',note:{title:'使能脉冲在慢角只剩 0.2 ns 裕量',observed:'SS 下脉冲宽度 4.2 ns，接近 4 ns 下限。',cause:'可能与时钟门控插入延迟和负载有关，尚缺波形对照。',remedy:'保留脉冲展宽逻辑，增加门控前后观测点。',scope:'同一接收端与负载，逐角测量。',exclude:'接收门限和采样时钟有变化的设计。',method:'核对两端波形及脉宽，检查快角、慢角和新负载。'}});
 return {projects,ask,advance:()=>b.measure([22,27,20]),change:()=>{a.state.contracts.M1.revision++;a.state.contracts.M1.approved=false;a.state.rev++},first:x.id}
};
