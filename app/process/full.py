"""Run full corners in ten native processes. Export exact grouped decks, traces and logs."""
from pathlib import Path
import sys, re, subprocess, json, os, hashlib
sys.dont_write_bytecode=True
import sky, audit
from sky import need
def groups(side,corner,lib,ib=14,cc=2.0,rz=5300):
    core=sky.prepare(audit.BASE/('source.spice' if side=='pre' else 'rc.spice'))
    jobs=[c for c in sky.matrix('full',32)[0] if c[0]==corner]
    raw=sky.deck(core,lib,jobs[0],ib,cc,sky.LOAD,rz)
    start,body=raw.split('alter cl=5p',1)
    body='alter cl=5p'+body.split('echo RELAY_COMPLETE')[0]
    out=start
    for i,(_,mv,t,_) in enumerate(jobs):
        out+=f'echo RELAY_POINT_{i}\nset temp = {t}\nalter vdd = {mv/1000}\n'
        out+=body.replace('wrdata ',f'wrdata vt{i}/')
        out+='echo RELAY_END_'+str(i)+'\n'
    return out+'echo RELAY_COMPLETE\nquit\n.endc\n.end\n'
def prepare(root,lib):
    root.mkdir(parents=True,exist_ok=False)
    for side in ['pre','post']:
        for corner in sky.CORNERS:
            p=root/(side+'-'+corner);p.mkdir()
            for i in range(9):(p/f'vt{i}').mkdir()
            (p/'bench.cir').write_bytes(groups(side,corner,lib).encode('ascii'))
            (p/'.spiceinit').write_bytes(b'set ngbehavior=hsa\nset ng_nomodcheck\nset seed=17\n')
    sky.save(root/'inputs.json',{p.relative_to(root).as_posix():sky.sha(p) for p in root.glob('*/*') if p.is_file()})
def collect(p):
    side,corner=p.name.split('-')
    inputs=sky.read(p.parent/'inputs.json')
    for n in ['bench.cir','.spiceinit']:
        need(sky.sha(p/n)==inputs[p.name+'/'+n],'Changed input')
    raw=(p/'bench.cir').read_text()
    lib=re.search(r'(?m)^\.lib "([^"]+)"',raw)[1]
    need(raw==groups(side,corner,lib),'Grouped deck differs from recipe')
    log=(p/'log').read_text(errors='replace')
    need((p/'.complete').is_file() and 'RELAY_COMPLETE' in log and not re.search(r'(?im)^\s*(?:error|fatal)\b|analysis aborted|timestep too small|no such parameter|can.t find device',log),'Invalid run')
    rows=[]
    for i,(_,v,t,k) in enumerate(c for c in sky.matrix('full',32)[0] if c[0]==corner):
        part=log.split(f'RELAY_POINT_{i}\n',1)[1].split(f'RELAY_END_{i}\n',1)[0]
        temps=re.findall(r'Doing analysis at TEMP =\s*([-.0-9]+)',part)
        rails=re.findall(r'(?m)^rail\s+([-.0-9e+]+)\s*$',part)
        need(len(temps)==6 and all(float(x)==t for x in temps),'Wrong temperature '+str((i,temps)))
        need(len(rails)==3 and all(abs(float(x)-v/1000)<1e-8 for x in rails),'Wrong rail '+str((i,rails)))
        for c in sky.LOAD:
            rows.append(dict(side=side,corner=corner,mv=v,temp=t,**sky.measure(p/f'vt{i}',c,v)))
    return rows
def review(root):
    import evidence,csv
    physical=audit.audit()
    before=(root/'models.before').read_text().splitlines()
    after=(root/'models.after').read_text().splitlines()
    need(len(before)>10 and len(before)==len(after),'Incomplete PDK manifest')
    need(all(re.fullmatch('[0-9a-f]{64}  .+',s) and y==s[66:]+': OK' for s,y in zip(before,after)),'PDK changed during simulation')
    need(any(s.endswith('/sky130.lib.spice') for s in before),'No matching model library')
    need('ngspice-46' in (root/'version.txt').read_text(),'Unknown engine')
    rows=[];files={}
    def bind(f):
        name=f.relative_to(root).as_posix()
        need(name not in files,'Duplicate evidence');files[name]=sky.sha(f)
    for name in ('inputs.json','models.before','models.after','engine.sha256','version.txt'):bind(root/name)
    for side in ['pre','post']:
        for corner in sky.CORNERS:
            loc=root/(side+'-'+corner)
            rows.extend(collect(loc))
            for key in ['.spiceinit','.complete','bench.cir','log']:bind(loc/key)
            for i in range(9):
                for c in sky.LOAD:
                    for kind in 'at':bind(loc/f'vt{i}'/f'{kind}{c}.txt')
    need(len(rows)==len(set((r['side'],r['corner'],r['mv'],r['temp'],r['load']) for r in rows))==270,'Missing or repeated PVT point')
    target={**sky.LIMITS,'power_uw':['<=',250]}
    totals={}
    for side in ['pre','post']:
        vals=[r for r in rows if r['side']==side]
        failures={k:sum(not evidence.passed(r,{k:cond}) for r in vals) for k,cond in sky.LIMITS.items()}
        worst={k:(max if op=='<=' else min)(vals,key=lambda r:r[k]) for k,(op,lim) in sky.LIMITS.items()}
        totals[side]=dict(total=len(vals),hard=sum(evidence.passed(r,sky.LIMITS) for r in vals),targets=sum(evidence.passed(r,target) for r in vals),failed=failures,worst=worst)
    recipe=dict(version='relay-full/1',models=files['models.before'],engine=files['engine.sha256'],deck=files['inputs.json'],
                source=physical['pre'],extracted=physical['post'],limits=sky.LIMITS,power_goal=250)
    return sky.sealed(dict(criteria=sky.digest(recipe),recipe=recipe,totals=totals,rows=rows,files=files,eligible=all(v['targets']==135 for v in totals.values())))
def write(result,out):
    import csv
    out.mkdir(parents=True,exist_ok=False)
    sky.save(out/'review.json',result)
    with (out/'checks.csv').open('x',encoding='utf-8-sig',newline='') as f:
        w=csv.writer(f);w.writerow(['轮次','工况','指标','实测','条件','限值','计划摘要','执行状态','来源'])
        for r in result['rows']:
            label="{side} {corner} {mv}mV {temp}C {load}pF".format(**r)
            for k,(op,bound) in sky.LIMITS.items():
                w.writerow(['Ib14uA Cc2pF Rz5300ohm',label,k,r[k],op,bound,result['criteria'],'OK',result['checksum']])
def verify(root,report):
    result=review(root)
    need(result==sky.read(report/'review.json'),'Campaign record changed')
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as tmp:
        comparison=Path(tmp)/'verify'
        write(result,comparison)
        need(sky.sha(comparison/'checks.csv')==sky.sha(report/'checks.csv'),'CSV changed')
    return result
if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('directory',type=Path)
    parser.add_argument('--prepare',action='store_true')
    parser.add_argument('--lib',default='/usr/share/pdk/sky130A/libs.tech/ngspice/sky130.lib.spice')
    parser.add_argument('--out',type=Path)
    parser.add_argument('--verify',type=Path)
    opt=parser.parse_args()
    if opt.prepare:prepare(opt.directory,opt.lib)
    elif opt.out or opt.verify:
        result=review(opt.directory) if opt.out else verify(opt.directory,opt.verify)
        if opt.out:write(result,opt.out)
        for k,v in result['totals'].items():print(k,v['total'],v['hard'],v['targets'],v['failed'])
        print('Eligible',result['eligible'],'SHA256',result['checksum'])
    else:
        for p in sorted(opt.directory.glob('*-*')):
            if (p/'.complete').exists():print(p.name,len(collect(p)))
