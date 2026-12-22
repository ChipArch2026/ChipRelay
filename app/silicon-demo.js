'use strict';
// Embedded only in the offline guide. All values and die identities below are synthetic.
window.SiliconDemo=async function(){
 const S=RelaySilicon,R=RelayReuse,s=Portfolio.blank(),events=[],pid='PD26',mid='M1',key='release_us';
 const members=[['周宁','owner'],['林清','editor'],['唐言','reviewer'],['徐晴','viewer']].map(([name,role])=>({name,role}));
 const cases=['NOM_25','LV_85','LV_COLD'],values=[48,61,72],binding='PD26.M1.v3',fingerprint='SOC26-POR-DEMO';
 const metric={key,unit:'µs',limit:80,op:'<='},rows=cases.map((name,i)=>({case:name,key,value:values[i],source:'构造仿真 / '+name+'.log',id:'SIM'+i,margin:80-values[i],status:'OK',error:''}));
 const meta={binding,runBinding:binding,runHash:'DEMO-POR-A0-R3',run:7,stale:false,runBy:'林清',reviewBy:'唐言',revision:'A0 / R3',fingerprint,totals:[{...metric,expected:3,pass:3,worst:rows[2]}],total:3,pass:3,failed:0,valid:3};
 const m={id:mid,name:'上电复位电路',owner:'林清',v:3,measurement:7,electrical:meta,caseNames:cases,code:'done',deps:[]};
 s.baseline=3;s.ips=[{name:'POR',mid,version:'3.1',process:'180 nm'}];s.contracts={M1:{engineeringVersion:6,approved:true,after:0,fingerprint,revision:2,fields:{spec:'系统启动时序 §4.2',netlist:'POR-R3',bench:'POR_TB v4',models:'180 nm / A0',stimulus:'电源线性上升 100 µs，负载 10 pF',window:'VDD 达 90% 后至复位释放并维持 5 µs',coverage:'构造的三个参考条件',criterion:'延迟不超过 80 µs'}}};
 const p={pid,name:'12 位通用数据采集芯片',members,version:9,revision:1,state:s,mods:[m]};
 const project=actor=>{p.role=members.find(x=>x.name===actor).role;return p};
 const conditions=['1.80 V · 25 °C','1.62 V · 85 °C','1.62 V · −40 °C'].map((name,i)=>({name,ref:cases[i]}));
 const base={action:'plan',stamp:R.stamp(p),mid,key,spin:'A0',lot:'L026',program:'POR-FT-04',station:'BENCH-07',calibration:'CAL-26-08（演练）',
  method:'100 µs 电源斜坡，负载 10 pF。从 VDD 达到 90% 到复位释放，要求持续 5 µs。',mapping:'按电源与温度选用对应仿真参考，样片工艺角未知。',tolerance:5,uncertainty:1,conditions,
  dies:['W01/03','W01/11','W02/07','W02/12'].map(x=>{const [wafer,die]=x.split('/');return {wafer,die}})};
 const digests=new Map();
 async function ask(actor,d){
  const bytes=new TextEncoder().encode(d.raw??events.find(e=>e.id===d.round)?.raw??'');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
  if(d.raw!==undefined)digests.set(d.raw,digest);
  const res=S.operate({actor,p:project(actor),detail:()=>({rows,plan:{metrics:[metric]},meta}),events,uuid:()=>crypto.randomUUID(),hash:raw=>digests.get(raw),at:new Date().toISOString()},d);
  if(res.event)events.push(JSON.parse(JSON.stringify(res.event)));return res
 }
 const e=(await ask('林清',base)).event,plan=e.plan;
 const token={campaign:e.id,stamp:base.stamp};
 await ask('唐言',{...token,rev:1,action:'approve',accept:true,reason:'核对版次、参考工况及测量窗口'});
 function file(type,number=2){
  const v=type==='initial'?[49,60,73,55,64,75,48,62,82,49,60,79.5]:[49,60,73,50,64,75,48,62,74,49,60,73];
  const rows=S.expected(plan).map((r,i)=>[...r.fields,'FT'+number,v[i],'OK','FT'+number+'/capture-'+(i+1)+'.csv']);
  if(type==='missing'){rows.pop();rows[4][14]='ERROR';rows.push(rows[5])}
  if(type==='wrong')rows[1][2]='B1';
  return S.encode([S.header,...rows])
 }
 const raw=file('initial',1),pre=await ask('林清',{...token,rev:2,action:'preview',raw});
 await ask('林清',{...token,rev:2,action:'run',raw,hash:pre.hash,reason:'A0 首轮台架测量（构造数据）'});
 return {project,ask,file,change:()=>{s.rev++;s.contracts.M1.revision++;s.contracts.M1.approved=false}}
};
