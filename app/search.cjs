'use strict';
// Finite-domain, measured feedback. No command, path or device expression is chosen by the model.
const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
const {need,domain,limits,signature,params,config,grade,compare}=require('./native-record.js');
const space=domain.w.flatMap(w=>domain.ib.flatMap(ib=>domain.cc.map(cc=>({w,ib,cc}))));
function shortlist(history,cfg){
 const best=history.slice().sort(compare)[0],x=best.params,metrics=best.grade.worst,used=new Set(history.map(t=>signature(t.params)));
 const weak=metrics.pm_deg<60||metrics.overshoot_pct>6;
 const candidates=space.filter(t=>!used.has(signature(t))).map(t=>{
  // Local estimates only order the next measurements. They never count as evidence.
  const p=metrics.power_uw*t.ib/x.ib;
  const speed=metrics.ugbw_mhz*Math.sqrt(t.ib*t.w/(x.ib*x.w))*x.cc/t.cc;
  const pm=metrics.pm_deg+16*Math.log(t.cc/x.cc)-10*Math.log(t.w/x.w);
  const dist=Math.abs(t.w-x.w)/16+Math.abs(t.ib-x.ib)/24+Math.abs(t.cc-x.cc)/4;
  const near=history.filter(h=>h.params.w===t.w&&h.params.cc===t.cc&&h.grade.worst.pm_deg<60).length;
  const cost=4*Math.max(0,p/cfg.power-1)+5*Math.max(0,1-speed/cfg.speed)+Math.max(0,62-pm)*.12+near*.6+
   .10*dist-.01*speed+(weak&&t.w>=x.w&&t.cc<=x.cc?.5:0);
  return {params:t,cost}
 });
 return candidates.sort((a,b)=>a.cost-b.cost).slice(0,5).map((v,i)=>({code:String.fromCharCode(65+i),...v.params}))
}
function request(history,cfg,options){
 const seen=history.slice(-6).map(h=>({params:h.params,worst:Object.fromEntries(Object.entries(h.grade.worst).map(([k,v])=>[k,Number(v.toPrecision(6))])),failed:[...new Set(h.grade.bad.map(c=>c.key).concat(h.grade.goals))],...(h.grade.locations?{worst_cases:h.grade.locations,checks:[h.grade.passed,h.grade.total]}:{})}));
 return 'Choose one amplifier sizing experiment. Use measured worst cases. Each option is an untested joint setting of input width w (um), bias ib (uA), and compensation cc (pF). Lower ib cuts power. A smaller w or larger cc often improves phase margin at a bandwidth cost. Meet all limits before maximizing minimum unity gain frequency. Never invent results. Return JSON with only choice, a listed letter. Options are ordered by a local engineering estimate. Measurements override estimates.\n'+JSON.stringify({limits,power_max_uW:cfg.power,minimum_MHz:cfg.speed,measurements:seen,options});
}
async function choose(history,cfg,model={}){
 if(!history.length)return {method:'baseline',params:cfg.start};
 const options=shortlist(history,cfg);
 need(options.length,'允许域已用完');
 let code=options[0].code,trace={method:'rules',options};
 if(cfg.mode==='model'){
  const url=new URL(model.endpoint);
  need(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.search&&!url.hash&&!url.username&&!url.password&&url.pathname.endsWith('/chat/completions')&&model.name,'请先配置本机模型');
  const prompt=request(history,cfg,options),schema={type:'object',properties:{choice:{type:'string',enum:options.map(x=>x.code)}},required:['choice'],additionalProperties:false};
  const payload={model:model.name,temperature:0,max_tokens:64,messages:[{role:'user',content:prompt}],response_format:{type:'json_schema',json_schema:{name:'candidate',strict:true,schema}}};
  const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(120000),body:JSON.stringify(payload)});
  need(response.ok,'模型接口未成功返回 · HTTP '+response.status);
  const reply=await response.json(),str=reply.choices?.[0]?.message?.content;
  need(typeof str==='string'&&str.length<1000,'模型返回格式无效');
  const value=JSON.parse(str);need(value&&Object.keys(value).length===1&&options.some(t=>t.code===value.choice),'模型选点超出允许列表');
  code=value.choice;trace={method:'model',model:model.name,servedBy:reply.model||model.name,options,promptHash:hash(prompt),replyHash:hash(str),generated:reply.usage?.completion_tokens??null};
 }
 const {w,ib,cc}=options.find(t=>t.code===code);
 return {...trace,code,params:{w,ib,cc}}
}
module.exports={hash,need,domain,limits,signature,params,config,grade,compare,shortlist,request,choose};
