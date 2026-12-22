"""Re-characterize an already verified OA export. One serial Spectre job per (V,T)."""
import sys
sys.dont_write_bytecode=True
import argparse, datetime, json, os, re, shutil
from pathlib import Path
import measure, verify, recheck
from measure import need
from bridge import write, digest, HERE

GRID=[dict(key=f'v{v}_t{t}',mv=v,temp=t) for v in (1620,1800,1980) for t in (-40,27,85)]
ARCHIVE=('harness.spectre','metrics.json','waveforms.csv','ac.csv')
LIMITS=dict(gain_db=['>=',50],ugbw_mhz=['>=',5],pm_deg=['>=',60],
            overshoot_pct=['<=',6],error_pct=['<=',0.1],power_uw=['<=',400],offset_mv=['<=',5])
def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def source(root,ident,sha):
    need(re.fullmatch(r'r(?:0[1-9]|[12][0-9]|30)',ident),'Invalid candidate.')
    src=root/ident
    recheck.main(src)
    res=recheck.read(src/'result.json')
    need(sha==res['sha256']['netlist']==digest(src/'netlist'),'Selected netlist changed.')
    raw=(src/'netlist').read_bytes()
    text=raw.decode('ascii')
    need(verify.exported(text)==verify.expected(**res['params']),'Invalid topology.')
    need(all(not s.strip().startswith('//') or re.fullmatch(r'// [A-Za-z ]+: [A-Za-z0-9_]+',s.strip()) for s in text.splitlines()),'Unsupported native comment.')
    return res['params'],raw

def simulate(src,ident,sha,dst):
    need(dst.is_absolute() and not dst.resolve().is_relative_to('/mnt') and
         re.fullmatch(r'/[a-zA-Z0-9_./-]+',str(dst.resolve())),'Choose a new native Linux workspace.')
    params,raw=source(src,ident,sha)
    root=dst/ident
    root.mkdir(mode=0o700,parents=True,exist_ok=False)
    (root/'netlist').write_bytes(raw)
    need(sha==digest(root/'netlist'),'Netlist copy failed.')
    manifest=dict(format='chiprelay-vt-round/1',id=ident,params=params,netlist=sha,
        grid=GRID,loads=list(measure.LOADS),limits=LIMITS,model='MOS1',created=now(),
        recipe={n:digest(HERE/n) for n in ('measure.py','verify.py','recheck.py','vt.py')},
        command=['spectre','harness.spectre','-format','psfascii','-raw','psf','+log','spectre.log'])
    write(root/'plan.json',manifest)
    groups=[]
    for case in GRID:
        job=root/case['key']
        job.mkdir()
        supply=case['mv']/1000
        shutil.copyfile(root/'netlist',job/'netlist')
        try:
            measure.launch(job,supply,case['temp'])
            rows=verify.cases(measure.collect(job,supply),supply)
            recheck.compare(recheck.recompute(job,True,supply),rows)
            log=(job/'spectre.log').read_text(errors='replace')
            version=re.search(r'(?im)^\s*Version\s+([0-9][\w.\-]+)',log)
            data=dict(**case,cases=rows,version=version.group(1) if version else 'Spectre',
                sha256={f:digest(job/f) for f in (*ARCHIVE,'spectre.log')})
            write(job/'receipt.json',data)
            groups.append(data)
        except Exception as exc:
            write(job/'failed.json',dict(error=str(exc),time=now()))
            raise
    output=dict(**manifest,groups=groups,finished=now())
    write(root/'summary.json',output)
    return output

def audit(root,public=False):
    x=recheck.read(root/'summary.json')
    plan=recheck.read(root/'plan.json')
    need(x==dict(**plan,groups=x['groups'],finished=x['finished']) and x['id']==root.name and
         x['format']=='chiprelay-vt-round/1' and x['model']=='MOS1' and x['grid']==GRID
         and x['loads']==list(measure.LOADS) and x['limits']==LIMITS and len(x['groups'])==9,'Plan mismatch.')
    need(digest(root/'netlist')==x['netlist'],'Source digest changed.')
    text=(root/'netlist').read_text(encoding='ascii')
    need(verify.exported(text)==verify.expected(**x['params']),'Source changed.')
    for case,g in zip(GRID,x['groups']):
        work=root/case['key']
        supply=case['mv']/1000
        need(all(g[k]==v for k,v in case.items()) and recheck.read(work/'receipt.json')==g,'Case mismatch.')
        for n in ARCHIVE:
            need(digest(work/n)==g['sha256'][n],'File changed '+n)
        if not public:
            need(digest(work/'spectre.log')==g['sha256']['spectre.log'],'Log changed.')
        need(measure.bench(text,supply,case['temp'])==(work/'harness.spectre').read_text(encoding='ascii'),'Harness changed.')
        recheck.compare(recheck.recompute(work,not public,supply),g['cases'])
    return dict(id=root.name,loads=27,passed=sum(c['pass'] for g in x['groups'] for c in g['cases']),mode='CSV' if public else 'PSF+CSV')

if __name__=='__main__':
    os.umask(0o077)
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['run','check','offline'])
    p.add_argument('--workspace',type=Path,required=True)
    p.add_argument('--id',required=True)
    p.add_argument('--source',type=Path,default=HERE/'sample')
    p.add_argument('--sha')
    a=p.parse_args()
    try:
        need(re.fullmatch(r'r(?:0[1-9]|[12][0-9]|30)',a.id),'Invalid id.')
        r=simulate(a.source,a.id,a.sha,a.workspace) if a.action=='run' else audit(a.workspace/a.id,a.action=='offline')
        print(json.dumps(r,allow_nan=False))
    except Exception as exc:
        print(json.dumps(dict(error=str(exc))))
        sys.exit(1)
