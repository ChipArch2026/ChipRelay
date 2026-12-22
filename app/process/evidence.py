"""Create/replay a small, portable SKY130A evidence bundle. No simulator is launched."""
import sys
sys.dont_write_bytecode=True
import json, re, hashlib, math, shutil, argparse
from pathlib import Path
import sky, audit
from sky import need, read, sha, save
def data(root,plan,copy=None):
    sky.validate_plan(plan)
    mode=plan['mode']; jobs=plan['jobs']; loads=plan['loads']
    need(plan['limits']==sky.LIMITS and mode in ('smoke','ss','corners','full','mm'),'Unknown criteria')
    expected={'ss':[['ss',1800,27,0]],'smoke':[['tt',1800,27,0]],'corners':[[k,1800,27,0] for k in sky.CORNERS],
              'full':[[k,v,t,0] for k in sky.CORNERS for v in sky.SUPPLY for t in sky.TEMP],
              'mm':[['tt_mm',1800,27,s+41001] for s in range(len(jobs))]}
    need(jobs==expected[mode] and (mode!='mm' or 2<=len(jobs)<=1000) and loads==([16] if mode=='mm' else sky.LOAD),'Incomplete matrix')
    physical=audit.audit()
    need(plan['core'] in [physical['pre'],physical['post']],'Core does not match the verified layout')
    stage=next(k for k in ['pre','post'] if physical[k]==plan['core'])
    raw=sky.prepare(audit.BASE/('source.spice' if stage=='pre' else 'rc.spice'))
    records=[]
    for idx,case in enumerate(jobs):
        loc=root/f'job{idx:03d}'
        net=(loc/'bench.cir').read_text('ascii')
        lib=re.search(r'(?m)^\.lib "([^"]+)"',net)[1]
        ref=sky.deck(raw,lib,case,plan['ib'],plan['cc'],loads,plan.get('rz',0))
        legacy=ref.replace('num_threads=1 reltol','reltol').replace('set num_threads=1\n','')
        need(net in (ref,legacy),'Testbench changed')
        need((loc/'.spiceinit').read_text().splitlines()==['set ngbehavior=hsa','set ng_nomodcheck','set seed='+str(case[3] or 17)],'Seed or startup changed')
        names=['bench.cir','.spiceinit']+[kind+str(c)+'.txt' for c in loads for kind in ['a','t']]
        files={n:sha(loc/n) for n in names}
        rows=[sky.measure(loc,c,case[1]) for c in loads]
        if copy:
            receipt=loc/'receipt.json'
            if receipt.is_file():
                original=read(receipt)
                need(original['case']==case and all(original['files'][n]==h for n,h in files.items()),'Receipt mismatch')
            log=(loc/'log').read_text(errors='replace')
            need('RELAY_COMPLETE' in log and not re.search(r'(?im)^\s*(?:error|fatal)\b|analysis aborted|timestep too small',log),'Invalid log')
            target=copy/loc.name;target.mkdir()
            for n in names:shutil.copyfile(loc/n,target/n)
        records.append(dict(case=case,rows=rows,files=files))
    if mode=='mm':need(len(set(round(x['rows'][0]['signed_mv'],7) for x in records))>1,'Missing statistical spread')
    return sky.sealed(dict(**plan,stage=stage,results=records))
def export(src,dst,ss_only=False):
    need(not dst.exists(),'Export location already exists. Choose an unused directory.')
    plan=read(src/'plan.json')
    if ss_only:
        need(plan['mode']=='corners' and plan['jobs']==[[k,1800,27,0] for k in sky.CORNERS],'SS selection requires an original five-corner plan')
        plan=dict(plan,mode='ss',jobs=[plan['jobs'][2]],selection={'from':'corners','job':'job002','plan_sha256':sha(src/'plan.json')})
    for i in ([2] if ss_only else range(len(plan['jobs']))):
        loc=src/f'job{i:03d}'
        need((loc/'receipt.json').is_file() or (loc/'.complete').is_file(),'Job not complete: '+str(loc))
    plan['simulator']=next(l.strip('* ') for l in (src/'version.txt').read_text().splitlines() if 'ngspice-' in l) if (src/'version.txt').exists() else read(src/'result.json')['simulator']
    import tempfile
    dst.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.relay-',dir=dst.parent) as temp:
        stage=Path(temp)/'evidence';stage.mkdir()
        if ss_only:
            selected=Path(temp)/'ss';selected.mkdir();shutil.copytree(src/'job002',selected/'job000')
            src=selected
        result=data(src,plan,stage);save(stage/'summary.json',result);check(stage)
        stage.rename(dst)
    return result
def check(folder):
    summary=read(folder/'summary.json')
    need(sky.digest({k:v for k,v in summary.items() if k!='checksum'})==summary['checksum'],'Corrupt summary')
    plan={k:v for k,v in summary.items() if k not in ('stage','results','checksum')}
    test=data(folder,plan)
    need(test['stage']==summary['stage'] and len(test['results'])==len(summary['results']),'Stage or count changed')
    for a,b in zip(summary['results'],test['results']):
        need(a['case']==b['case'] and a['files']==b['files'] and len(a['rows'])==len(b['rows']),'Waveforms or cases changed')
        for c,d in zip(a['rows'],b['rows']):
            need(c.keys()==d.keys() and all(math.isclose(c[k],v,rel_tol=1e-10,abs_tol=1e-11) for k,v in d.items()),'Measurements changed')
    return summary
def passed(row,limits):
    return all(row[k]>=b if op=='>=' else row[k]<=b for k,(op,b) in limits.items())
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('path',type=Path);p.add_argument('--export',type=Path)
    p.add_argument('--ss-only',action='store_true',help='Select only SS job002 from an original corners run')
    a=p.parse_args();need(not a.ss_only or a.export,'--ss-only needs --export')
    if a.export:export(a.path,a.export,a.ss_only)
    s=check(a.export or a.path)
    points=[c for g in s['results'] for c in g['rows']]
    print(s['stage'],s['mode'],sum(passed(c,s['limits']) for c in points),'/',len(points))
