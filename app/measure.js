'use strict';
// Pure, offline ChipSkills 1.0 parsers mirrored from engine.js, bench.js and search.js.
// No Skill invocation or circuit execution. Keep deck formatting and measurement semantics in sync.
const RelayMeasure=(()=>{
 const check=(x,m)=>{if(!x)throw Error(m)};
 const num=x=>typeof x==='number'&&Number.isFinite(x);
 const key=s=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(s)&&!(s in Object.prototype)&&s!=='label';
 const lines=s=>String(s).split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));
 function expression(text,row){
  const toks=String(text).match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?|[a-zA-Z][\w]*|[^\s]/g)||[];
  check(toks.length&&toks.length<=200,'公式为空或过长');let i=0;
  const need=t=>check(toks[i++]===t,'公式需要 '+t+'，请检查括号和参数');
  function term(min=0){
   const tok=toks[i++];let v;
   if(tok==='('){v=term();need(')')}
   else if(tok==='-'||tok==='+')v=(tok==='-'?-1:1)*term(3);
   else if(toks[i]==='('){
    const f={abs:Math.abs,sqrt:Math.sqrt,max:Math.max,min:Math.min,log10:Math.log10,exp:Math.exp,pow:Math.pow,round:Math.round,ln:Math.log};
    check(Object.hasOwn(f,tok),'未知函数 '+tok);
    i++;const a=[term()];while(toks[i]===','){i++;a.push(term())}need(')');
    check(['max','min'].includes(tok)||a.length===(tok==='pow'?2:1),'函数参数数量不对');v=f[tok](...a);
   }else if(/^[0-9.]/.test(tok))v=Number(tok);
   else {check(Object.hasOwn(row,tok)&&num(row[tok]),'未找到数值字段 '+tok);v=row[tok]}
   while(i<toks.length){
    const op=toks[i],rank=['+','-'].includes(op)?1:['*','/'].includes(op)?2:0;
    if(!rank||rank<=min)break;i++;
    const y=term(rank);v=op==='+'?v+y:op==='-'?v-y:op==='*'?v*y:v/y;
   }
   check(num(v),'公式结果非有限数，请检查数值、除数和定义域。');return v;
  }
  const value=term();check(i===toks.length,'无法识别公式片段 '+toks[i]);return value;
 }
 function rowsFrom(s){
  const body=s.trim();let a;
  if(body.startsWith('['))a=JSON.parse(body);
  else{
   const [head,...rows]=lines(body),split=v=>v.split(/[,\t]/).map(x=>x.trim());
   check(head,'需要输入数据');const h=split(head);
   check(new Set(h).size===h.length,'表头重复');
   a=rows.map(line=>{const cells=split(line);check(cells.length===h.length&&cells.every(Boolean),'表格列数不一致或有空白');return Object.fromEntries(h.map((x,i)=>[x,x==='label'?cells[i]:Number(cells[i])]))});
  }
  check(Array.isArray(a)&&a.length&&a.length<=200,'输入需要 1–200 行');
  const labels=new Set();
  return a.map((p,i)=>{
   check(p&&typeof p==='object'&&!Array.isArray(p),'每行必须是对象');
   const label=p.label??('case-'+(i+1));check(typeof label==='string'&&label.length&&label.length<=90&&!labels.has(label),'工况名为空、重复或超长');labels.add(label);
   const params={...p};delete params.label;
   for(const [k,v] of Object.entries(params))check(key(k)&&num(v),'字段名不合法或数值为空 '+k);
   return {label,params,data:{},loops:{},reason:[],path:[],verdict:null};
  });
 }
 function assignments(text,base,change=false){
  const added={},rules=lines(text);check(rules.length,'请填写至少一条赋值');
  for(const rule of rules){
   const m=rule.match(/^(\w+)\s*=\s*(.+)$/);check(m&&key(m[1]),'使用 name = 表达式 格式');
   check(change||!Object.hasOwn(base,m[1]),'禁止覆盖上游数值 '+m[1]);
   check(!Object.hasOwn(added,m[1]),'同名赋值重复 '+m[1]);
   added[m[1]]=expression(m[2],{...base,...added});
  }return added;
 }
 function deck(c,params){
  const fill=s=>String(s).replace(/\{\{(\w+)\}\}/g,(_,k)=>{check(key(k)&&num(params[k]),'缺工况参数 '+k);return String(params[k])});
  const circuit=fill(c.net).trim(),analysis=fill(c.analysis).trim(),meas=lines(fill(c.measures)),names=[];
  check(circuit&&circuit.length<200000,'网表为空或过长');
  for(const line of lines(circuit)){
   if(line.startsWith('*'))continue;
   check(/^(?:[a-zA-Z+]|[.](?:temp|options?|param|model|subckt|ends|ic|nodeset|global|func)\b)/i.test(line),'不支持外部文件、控制脚本或分析语句，请检查 '+line.slice(0,60));
  }
  check(/^\.(tran|dc|ac)\s+[^\r\n]+$/i.test(analysis),'分析栏仅填写一条 .tran、.ac 或 .dc');
  for(const l of meas){
   const m=l.match(/^[.]meas(?:ure)?\s+(tran|ac|dc)\s+(\w+)\s+.+$/i);
   check(m&&key(m[2])&&analysis.toLowerCase().startsWith('.'+m[1].toLowerCase()),'需填写与分析类型匹配的 .meas，检查 '+l);
   const name=m[2].toLowerCase();check(!names.includes(name)&&!Object.hasOwn(params,name),'测量名重复或与参数冲突 '+name);names.push(name);
  }
  check(names.length&&names.length<=64,'需要 1 至 64 个 .meas');
  const text=['ChipSkills | sandboxed run',circuit,analysis,...meas,'.end',''].join('\n');
  check(!/[;`\x00]|\{\{|\}\}|\\[\r\n]/.test(text),'禁止命令分隔符或未解析的占位符');return {text,names};
 }
 function extract(log,names){
  check(!/(?:^|\n)\s*(?:error\b|fatal\b|panic\b|warning:(?!\s*can't find the initialization file spinit))|measure(?:ment)?\s+\S+.*?failed|timestep too small|analysis aborted|simulation interrupted/im.test(log),'仿真异常，请展开日志查看');
  check(/No[.] of Data Rows\s*:\s*[1-9]/i.test(log),'未找到有效的分析数据');
  const part=log.split(/Measurements for [^\n]*Analysis/i).at(-1),result={};
  for(const name of names){
   const re=new RegExp('^\\s*'+name+'\\s*=\\s*([^\\s]+)','gmi'),matches=[...part.matchAll(re)];
   check(matches.length===1&&num(Number(matches[0][1])),'测量缺失、重复或无效 '+name);result[name]=Number(matches[0][1]);
  }return result;
 }
 const need=(v,msg)=>{if(!v)throw Error(msg)};
 function criteria(text){
  const rules=text.trim().split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&x[0]!=='#').map(line=>{
   const m=line.match(/^([a-zA-Z]\w*)\s*(>=|<=)\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i);
   need(m&&Number.isFinite(+m[3]),'寻优限值须写成 指标 >= 数值 或 指标 <= 数值，检查 '+line);
   return {name:m[1],op:m[2],bound:+m[3],line}
  });
  need(rules.length>0&&rules.length<=32,'请填写 1–32 条固定验收条件');return rules
 }
 const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
 function read(w,node,api){
  const c=node.config,source=c.source?w.nodes.find(x=>x.id===c.source&&x.type==='bench'):node;
  check(source&&!source.config.source,'请选择定义测试计划的基线节点');
  const plan=JSON.parse(source.config.plan),bind=JSON.parse(c.bind);
  check(obj(plan)&&obj(plan.domain)&&obj(bind)&&Object.keys(bind).length>0&&Object.keys(bind).length===Object.keys(plan.domain).length,'请为每个设计变量指定输入字段');
  for(const [k,a] of Object.entries(plan.domain)){
   check(key(k)&&Object.hasOwn(bind,k)&&key(bind[k])&&Array.isArray(a)&&a.length&&a.length<=128&&a.every(Number.isFinite)&&new Set(a).size===a.length,'设计变量或允许值无效 '+k)
  }
  check(Array.isArray(plan.cases)&&plan.cases.length&&plan.cases.length<=32&&plan.cases.every(x=>obj(x)&&typeof x.label==='string'),'请填写 1–32 个具名工况');
  const cases=api.rowsFrom(JSON.stringify(plan.cases));
  check(Array.isArray(plan.analyses)&&plan.analyses.length&&plan.analyses.length<=6&&plan.analyses.every(x=>obj(x)&&['net','analysis','measures'].every(k=>typeof x[k]==='string')),'请填写 1–6 个网表、分析语句和测量定义');
  check(typeof plan.formulas==='string'&&typeof plan.rules==='string','请检查计算式和验收条件');
  const rules=api.criteria(plan.rules);
  check(new Set(rules.map(r=>r.line)).size===rules.length,'验收条件重复');
  for(const k in plan.domain){
   check(!cases.some(r=>Object.hasOwn(r.params,k)),'工况不可覆盖设计变量 '+k);
   check(plan.analyses.some(a=>a.net.includes('{{'+k+'}}')),'网表没有引用设计变量 '+k)
  }
  return {source,plan,bind,cases,rules}
 }
 return {deck,extract,assignments,rowsFrom,criteria,read};
})();
if(typeof module!=='undefined')module.exports=RelayMeasure;
