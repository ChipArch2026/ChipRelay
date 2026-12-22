'use strict';
function tutorial(C,csv){
  const p0=C.blank(),events=[];let p=p0;
  function send(a,user='本地演示'){
    const time=new Date(Date.UTC(2026,11,15,1,12+events.length*5)).toISOString();
    p=C.apply(p,a,{time,user});events.push({a,user,time});
  }
  send({kind:'create',pid:'AFE05',name:'精密采集前端',goal:'核对前置放大器、基准与采样级的接口和验证结果，完成信号链联调。',demo:true});
  const draft=C.chipDraft(csv,'基线仿真');
  const make=(name,owner,basis,deps,cases,metrics)=>send({kind:'plan',plan:{name,owner,basis,deps,cases,metrics:metrics.map(([key,unit,op,limit])=>({key,unit,op,limit}))}},owner);
  make('基准源','林清','教学数据 · REF-A1，直流稳态，标称 1.20 V；温度点为独立工况。',[],['−40 °C','27 °C','85 °C'],[['误差绝对值','mV','<=',5],['静态电流','µA','<=',50]]);
  const manual=(id,revision,values)=>{
    const m=C.get(p,id);
    send({kind:'run',id,revision,confirm:true,file:'教学样例.csv',binding:C.sig(p,m),csv:C.template(p,m,values)},m.plan.owner);
  };
  const approve=(id,comment)=>{
    send({kind:'submit',id,comment},C.get(p,id).plan.owner);
    send({kind:'approve',id,comment:'教学自检 · '+comment});
  };
  manual('M1','REF-A1 · 合成示例',[2.6,0.4,2.9,41,38,47]);approve('M1','核对三档温度读数。');
  send({kind:'note',id:'M1',scope:'本例基准输出的直流温度扫描',rule:'把静态电流与输出误差放在同一温度点复核。直流稳态数据无法验证启动过冲。'},'林清');
  send({kind:'plan',plan:{name:'前置放大器',owner:'周明',basis:'ChipSkills 公开教学记录 · 两级运放，MOS1 模型。按 checks.csv 的三档负载和七项指标复核。补偿电容从 2 pF 改为 2.5 pF。',deps:[],...draft}},'周明');
  for (const [round,revision] of [['基线仿真','AMP-A · Cc = 2 pF'],['候选复测','AMP-B · Cc = 2.5 pF']]){
    send({kind:'run',id:'M2',round,revision,binding:C.sig(p,C.get(p,'M2')),confirm:true,file:'ChipSkills / checks.csv',csv},'周明');
  }
  send({kind:'submit',id:'M2',comment:'请重点检查 16 pF 的相位裕度，以及交越频率下降的代价。'},'周明');
  make('采样保持','唐宁','教学数据 · SHA-B，标称电源。在采样窗结束时读取输出与目标电压之差的绝对值。',['M1','M2'],['TT · 27 °C','SS · 85 °C','FF · −40 °C'],[['建立误差','mV','<=',1],['采样电流','µA','<=',200]]);
  manual('M3','SHA-B · 合成示例',[0.48,1.16,0.27,132,113,178]);
  send({kind:'task',id:'M3',owner:'唐宁',body:'SS · 85 °C 的建立误差超出 1 mV。核对采样窗口与驱动能力，复测全部工况。'},'林清');
  make('顶层联调','陈然','教学占位 · 需独立上传联合验证结果。模块通过不能替代系统级验证。',['M3'],['标称输入','满幅输入'],[['输出误差','mV','<=',2]]);
  return events;
}
if(typeof module!=='undefined')module.exports=tutorial;
