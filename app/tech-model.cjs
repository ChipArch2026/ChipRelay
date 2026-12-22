'use strict';
const T=require('./tech-review'),crypto=require('node:crypto');
const digest=x=>crypto.hash('sha256',JSON.stringify(x));
const system='你是集成电路技术评审工程师。从最高风险等级的证据中，优先选出对芯片集成影响大、需要先查的一项。输出中文 JSON，仅选枚举。focus 为证据编号。why 为评审视角，跨域时序、整片裕量或下游风险选影响范围，缺测或版本不符选证据完整性。check 为复验方式，核对规格与测量口径选边界核对，比较不同版本、激励或支路贡献选对照复验。';
function request(items){
 const evidence=T.packet(items),refs=evidence.filter(x=>x.level===evidence[0].level).map(x=>x.ref);
 const data={legend:'预算数值为分配额、上限、已测最高值、超额度模块数、缺测工况数。接口为冲突项数、读数超限数、缺项数。工程为应测、有效、失败项数。变更为引用数、补验项数。空值未知。',evidence};
 const schema={type:'object',properties:{focus:{type:'string',enum:refs},why:{type:'string',enum:T.views},check:{type:'string',enum:T.checks}},required:['focus','why','check'],additionalProperties:false};
 let prompt=system;
 if(evidence.some(x=>x.limits)){
  data.legend+=' 产品数值依次为限值、缺测、产品超限、必要读数，limits 为产品与模块的独立判断。仅负裕量代表超限，空值不可判定。';
  prompt+=' 增填两项中文短句。hypothesis 只能根据所选证据提出待验证原因，nextCheck 给出可执行的对照复验及判据。不要捏造未提供的工作点、型号、实测或批准结论。';
  Object.assign(schema.properties,{hypothesis:{type:'string'},nextCheck:{type:'string'}});
  schema.required.push('hypothesis','nextCheck')
 }
 return {messages:[{role:'system',content:prompt},{role:'user',content:JSON.stringify(data)}],response_format:{type:'json_schema',json_schema:{name:'review',strict:true,schema}}}
}
async function ask(endpoint,model,items){
 const input=request(items);
 let raw;
 try{
  const response=await fetch(endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(90000),body:JSON.stringify({model,temperature:0,max_tokens:580,...input})});
  if(!response.ok)throw Error();
  const j=await response.json(),content=j.choices?.[0]?.message?.content;
  if(typeof content!=='string'||content.length>2400)throw Error();
  raw=JSON.parse(content)
 }catch{throw Object.assign(Error('本机模型未返回有效的结构化建议，仍可使用工程规则评审'),{status:502})}
 return {model,time:new Date().toISOString(),input:digest(input),advice:T.validate(raw,items)}
}
function create(db,board,allowed,model,endpoint){
 db.exec('CREATE TABLE IF NOT EXISTS tech_drafts(receipt TEXT PRIMARY KEY,pid TEXT,actor TEXT,stamp TEXT,expires INTEGER,payload TEXT)');
 return async function review(body,actor,again){
  const read=()=>{
   again();const p=board.atomic('portfolio',actor,{}).find(x=>x.pid===body.pid);
   allowed(p&&p.role==='owner','仅本项目负责人可预览和发起模型评审',403);
   const stamp=board.stamp(p);allowed(JSON.stringify(body.stamp)===JSON.stringify(stamp),'项目版本已变化，请重新预览',409);
   const items=T.scan(p.state,p);
   allowed(p.state.profile&&items.length,'请先登记项目并检查评审范围',409);
   const input=request(items),binding=digest([actor,stamp,model,input]);
   return {items,stamp,input,binding}
  };
  allowed(model&&endpoint,'未配置本机模型',400);
  const {items,stamp,input,binding}=read();
  if(body.op==='techPreview')return {model,input,binding,count:items.length};
  allowed(body.confirm===true&&body.binding===binding,'请重新预览并确认实际发送内容',409);
  const payload=await ask(endpoint,model,items);
  db.exec('BEGIN IMMEDIATE');
  try{
   again();
   const project=db.prepare('SELECT max(n) AS version FROM journal WHERE pid=?').get(body.pid);
   const record=db.prepare('SELECT rev FROM management WHERE pid=?').get(body.pid);
   allowed(project?.version===stamp[1]&&(record?.rev||0)===stamp[3],'项目在推理期间已变化，建议未交付',409);
   const receipt=crypto.randomUUID(),expires=Date.now()+15*60000;
   db.prepare('DELETE FROM tech_drafts WHERE expires<=? OR (pid=? AND actor=?)').run(Date.now(),body.pid,actor);
   db.prepare('INSERT INTO tech_drafts VALUES(?,?,?,?,?,?)').run(receipt,body.pid,actor,JSON.stringify(stamp),expires,JSON.stringify(payload));
   db.exec('COMMIT');return {receipt,expires,...payload}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
}
module.exports={create,request,ask,digest};
