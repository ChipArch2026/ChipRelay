'use strict';
const S=require('./study');
async function choose({record,version,pid,model,endpoint,allowed,check}){
 const {done,c,partial,finished}=await S.review(record,pid+'@'+version);
 allowed(!partial&&!finished&&done.length>0,'候选必须基于完整的上一轮',409);
 const options=S.shortlist(c,done),prompt=S.prompt(c,done,options);
 allowed(!!endpoint&&!!model,'未配置本机模型，请使用工程规则',400);
 const schema={type:'object',properties:{choice:{type:'integer',enum:options}},required:['choice'],additionalProperties:false};
 check();
 const response=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),headers:{'Content-Type':'application/json'},
  body:JSON.stringify({model,temperature:0,max_tokens:64,messages:[{role:'user',content:prompt}],response_format:{type:'json_schema',json_schema:{name:'study',strict:true,schema}}})});
 allowed(response.ok,'本机模型未返回有效内容',502);
 const reply=await response.json(),raw=reply.choices?.[0]?.message?.content;
 allowed(typeof raw==='string'&&raw.length<512,'选点格式无效',502);
 let result;try{result=JSON.parse(raw)}catch{}
 allowed(result&&Object.keys(result).length===1&&options.includes(result.choice),'模型未从允许列表中选点',502);
 return {choice:result.choice,model,basis:await S.id(prompt)}
}
module.exports={choose};
