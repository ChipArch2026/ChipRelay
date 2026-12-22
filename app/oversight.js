'use strict';
// Shared, read-only projection. Only an already authorized portfolio may enter this function.
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./portfolio'));
 else root.RelayOversight=factory(root.Portfolio);
})(globalThis,function(P){
 function build(projects,actor,date=P.today()){
  const byId=new Map(),work=[],rows=[];
  for(const p of projects){
   const s=p.state,m=s.profile,open=s.work.filter(w=>!w.closed),changes=P.pending(s);
   const gaps=P.blockers(s,p),stage=P.stageLabel(s,p);
   const row={pid:p.pid,name:p.name,role:p.role,version:p.version,revision:p.revision,seq:s.rev,lead:m?.lead||'',line:m?.line||'',team:m?.team||'',due:m?.due||'',milestone:P.stages[m?.stage]||'待登记',stage,
    changes:changes.length,open:open.length,closed:s.work.length-open.length,review:0,late:0,collisions:0,gapCount:gaps.length,gaps:gaps.slice(0,3)};
   const missing=P.product.backlog(s,p).filter(t=>!t.job);
   row.pendingTests=missing.filter(t=>t.condition).length;
   row.pendingSpecs=missing.length-row.pendingTests;
   row.open+=missing.length;
   for(const t of missing){
    const late=t.due<date,mine=t.owner===actor&&P.editable(p.role);
    const v=P.product.last(P.product.list(s).find(i=>i.id===t.spec));
    const review=!v.approved&&!v.returned&&['owner','reviewer'].includes(p.role)&&![v.author,p.mods.find(m=>m.id===t.mid)?.owner].includes(actor);
    if(late)row.late++;if(review)row.review++;
    work.push({pid:p.pid,id:t.id,name:t.specs.join('/')+' · '+t.metric+(t.condition?' / '+t.condition:''),owner:t.owner,end:t.due,review,mine,late,product:true,ready:false,stale:false,status:t.condition?'待排期':t.reason})
   }
   for(const w of open){
    const stale=!!w.ready&&(w.version!==p.version||w.baseline!==s.baseline);
    const review=!!w.ready&&P.reviewable(p.role)&&![w.owner,w.submitter].includes(actor);
    const mine=!w.ready&&P.editable(p.role)&&w.owner===actor;
    const deadline=w.productRefs?.reduce((d,t)=>t.due<d?t.due:d,w.end)||w.end;
    const late=deadline<date;
    if(late)row.late++;
    if(review)row.review++;
    work.push({pid:p.pid,id:w.id,name:w.name,owner:w.owner,end:deadline,review,mine,stale,late,ready:!!w.ready,...(w.productRefs?{batch:w.productRefs.length,planned:w.end}: {})})
   }
   row.dueSoon=!!row.due&&row.due<=P.add(date,7)&&stage!=='阶段通过';
   rows.push(row);byId.set(p.pid,row)
  }
  const clashes=P.conflicts(projects).filter(c=>new Set(c.list.map(w=>w.pid)).size>1).map(c=>{
   for(const pid of new Set(c.list.map(w=>w.pid)))byId.get(pid).collisions++;
   return {key:c.key,date:c.date,end:c.end,sum:c.sum,jobs:c.list.map(w=>({pid:w.pid,id:w.id,name:w.name,percent:w.percent}))}
  });
  const score=r=>(r.review?16:0)+(r.late?8:0)+(r.collisions?4:0)+(r.dueSoon?2:0)+(r.gapCount?1:0);
  rows.sort((a,b)=>score(b)-score(a)||(a.due||'9999').localeCompare(b.due||'9999')||a.pid.localeCompare(b.pid));
  work.sort((a,b)=>Number(b.review)-Number(a.review)||Number(b.mine)-Number(a.mine)||a.end.localeCompare(b.end)||a.pid.localeCompare(b.pid));
  return {actor,date,rows,work,clashes}
 }
 function history(p,before=0,size=25){
  P.check(Number.isSafeInteger(size)&&size>0&&size<=50&&Number.isSafeInteger(before)&&before>=0&&before<=p.state.rev+1,'历史页码无效');
  const end=before?before-1:p.state.rev,lo=Math.max(0,end-size);
  return {pid:p.pid,revision:p.revision,seq:p.state.rev,items:p.state.audit.slice(lo,end).reverse(),before:lo?lo+1:0}
 }
 return {build,history}
});
