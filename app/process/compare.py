"""Recompute paired SKY130A waveforms, check common coverage and export ChipRelay checks."""
import sys, argparse, csv, json, math
from pathlib import Path
sys.dont_write_bytecode=True
import sky, evidence
from sky import need
def pair(pre,post,budget):
    need(math.isfinite(budget) and 0<budget<=sky.LIMITS['power_uw'][1],'Power target must be in (0,400] uW')
    need(pre['stage']=='pre' and post['stage']=='post','Expected source then extracted core')
    shared=['format','model','recipe','simulator','mode','jobs','loads','ib','cc','limits']
    need(all(pre[k]==post[k] for k in shared) and pre.get('rz',0)==post.get('rz',0),'Mismatched source and extracted conditions')
    limits={**sky.LIMITS,'power_uw':['<=',budget]}
    checks=[];summary={};worst={}
    for d in (pre,post):
        stage=d['stage'];rows=[]
        for job in d['results']:
            corner,v,t,seed=job['case']
            for r in job['rows']:
                name=f"{stage} {corner} {v}mV {t}C {r['load']}pF seed{seed}"
                rows.append(r)
                for key,(op,bound) in limits.items():
                    val=r[key];margin=(val-bound)*(1 if op=='>=' else -1)
                    need(math.isfinite(margin),'Invalid measurement')
                    item=dict(stage=stage,case=name,key=key,op=op,limit=bound,value=val,margin=margin,source=d['checksum'])
                    checks.append(item)
                    if key not in worst or margin<worst[key]['margin']:worst[key]=item
        summary[stage]=dict(total=len(rows),hard=sum(evidence.passed(r,sky.LIMITS) for r in rows),target=sum(evidence.passed(r,limits) for r in rows),checksum=d['checksum'])
    need(len({(r['case'],r['key']) for r in checks})==len(checks),'Duplicate stage or case')
    config=dict(ib=pre['ib'],cc=pre['cc'],rz=pre.get('rz',0))
    return dict(parameters=config,stages=summary,meets=all(item['margin']>=0 for item in checks),worst=worst,
                failures=[r for r in checks if r['margin']<0],checks=checks,recipe=pre['recipe'])
def compare(sources,budget=250):
    need(0<len(sources)<=64,'Supply 1 to 64 pairs')
    rows=[];base=None;settings=set()
    for pre,post in sources:
        a=evidence.check(pre);b=evidence.check(post)
        common={k:a[k] for k in ['model','simulator','mode','jobs','loads','limits']}
        common.update(source_core=a['core'],extracted_core=b['core'],power_target_uw=budget)
        if base is None:base=common
        need(base==common,'Different PDK, model, scope or simulator')
        r=pair(a,b,budget);code=sky.digest(r['parameters'])
        need(code not in settings,'Duplicate design point');settings.add(code);rows.append(r)
    recipes=sorted(set(x['recipe'] for x in rows))
    eligible=[x for x in rows if x['meets']]
    eligible.sort(key=lambda r:(-r['worst']['ugbw_mhz']['value'],r['worst']['power_uw']['value']))
    # Smaller campaigns are diagnostic. Do not select across incompatible recipes.
    select=bool(eligible and len(recipes)==1 and base['mode']=='full')
    return sky.sealed(dict(format='relay-pair-review/1',scope=base,recipes=recipes,candidates=rows,
                           recommendation=eligible[0]['parameters'] if select else None,
                           criteria_id=sky.digest(dict(scope=base,recipes=recipes))))
def write(result,out):
    out.mkdir(parents=True,exist_ok=False)
    sky.save(out/'review.json',result)
    with (out/'checks.csv').open('x',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['轮次','工况','指标','实测','条件','限值','计划摘要','执行状态','来源'])
        for i,r in enumerate(result['candidates']):
            p=r['parameters'];name=f"R{i+1} Ib{p['ib']}uA Cc{p['cc']}pF Rz{p['rz']}ohm"
            for x in r['checks']:
                w.writerow([name,x['case'],x['key'],x['value'],x['op'],x['limit'],result['criteria_id'],'OK',x['source']])
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--pair',action='append',nargs=2,metavar=('PRE','POST'),type=Path)
    p.add_argument('--power',type=float,default=250)
    p.add_argument('--demo',action='store_true')
    args=p.parse_args()
    need(bool(args.pair)!=args.demo,'Choose either --demo or one or more --pair PRE POST')
    pairs=args.pair or [(sky.HERE/'data'/(k+'-pre'),sky.HERE/'data'/(k+'-post')) for k in ['r68','r56','ib14']]
    result=compare(pairs,args.power);write(result,args.out)
    for r in result['candidates']:
        print(r['parameters'],[(s,k['hard'],k['target'],k['total']) for s,k in r['stages'].items()],'failed checks',len(r['failures']))
    print('Mode',result['scope']['mode'],'recipe versions',len(result['recipes']),'recommendation',result['recommendation'])
if __name__=='__main__':main()
