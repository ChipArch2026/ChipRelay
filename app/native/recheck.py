"""Read-only ChipRelay checks. Python 3.9+ standard library, no EDA or network."""
import copy
import csv
import hashlib
import json
import math
from pathlib import Path
import sys

sys.dont_write_bytecode = True
import measure
from measure import LOADS, need
import verify
from bridge import DOMAIN

PUBLIC = {'request.json','evidence.json','metrics.json','source.tsv','source-after.tsv','candidate.tsv',
          'netlist','harness.spectre','ac.csv','waveforms.csv'}
LOCAL = {'amp.il','bridge.il','virtuoso.log','spectre.log'}


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def table(path, names, size):
    with path.open(encoding='ascii',newline='') as fp:
        rows=csv.reader(fp)
        need(next(rows)==names,'Unexpected columns in '+path.name)
        columns={k:[] for k in names}
        for row in rows:
            need(len(row)==len(names),'Missing column in '+path.name)
            for k,value in zip(names,row):
                v=float(value)
                need(math.isfinite(v),'Non-finite sample.')
                columns[k].append(v)
        need(len(columns[names[0]])==size,'Invalid sample count in '+path.name)
        return columns


def compare(rows,ref):
    need(len(rows)==len(ref),'Length mismatch.')
    for row,other in zip(rows,ref):
        need(row.keys()==other.keys(),'Metric names changed.')
        for k,v in row.items():
            b=other[k]
            ok=(type(b) in (float,int) and math.isclose(v,b,abs_tol=1e-13,rel_tol=1e-11)
                if type(v) in (float,int) else v==b and type(v)==type(b))
            need(ok,'Recomputed value differs for '+k)


def recompute(job,local,supply=1.8):
    ac_keys=[k for c in LOADS for k in (f'a{c}',f'vma{c}')]
    tr_keys=['vin']+[k for c in LOADS for k in (f'a{c}',f'vma{c}',f't{c}',f'Vddt{c}:p')]
    ac=table(job/'ac.csv',['freq_hz']+[k+'_'+p for k in ac_keys for p in ('re','im')],1801)
    tr=table(job/'waveforms.csv',['time_ns']+tr_keys,3101)
    t=tr.pop('time_ns')
    f=ac.pop('freq_hz')
    z={k:list(map(complex,ac[k+'_re'],ac[k+'_im'])) for k in ac_keys}
    need(all(abs(v-i/10)<1e-8 for i,v in enumerate(t)),'Invalid transient grid.')
    need(all(abs(v-(.9+min(1,max(0,x-10))*.1))<1e-7 for x,v in zip(t,tr['vin'])),'Invalid step.')
    if local:
        raw=job/'psf'
        freq,a=measure.psf(raw/'ac.ac','freq',ac_keys)
        tf=raw/'tran.tran.tran'
        tm,b=measure.psf(tf if tf.exists() else raw/'tran.tran','time',tr_keys)
        need(freq==f and a==z and b==tr and [v*1e9 for v in tm]==t,'CSV differs from PSF.')
    rows=[]
    for c in LOADS:
        out=tr[f't{c}']
        i0=tr[f'Vddt{c}:p'][50]
        need(i0<0 and 0<out[50]<supply and abs(out[50]-tr[f'a{c}'][0])<1e-5
             and abs(out[50]-tr[f'vma{c}'][0])<1e-5 and max(map(abs,z[f'vma{c}']))<1e-4,
             'DC or feedback isolation failed.')
        h=measure.ac_measure(f,z[f'a{c}'])
        rows.append(dict(label=f'CL-{c}pF',vlow=h['vlow'],gain_db=h['gain_db'],cross_hz=h['cross_hz'],
                  phase_rad=h['phase_rad'],peak_v=max(out[100:3001]),late_hi_v=max(out[2000:3001]),
                  late_lo_v=min(out[2000:3001]),idle_v=out[50],idle_a=i0))
    compare(rows,read(job/'metrics.json'))
    return verify.cases(rows,supply)


def check(job,manifest):
    res=read(job/'result.json')
    local=manifest is None
    if not local:
        need(sha(job/'result.json')==manifest[job.name],'Summary digest mismatch.')
    need(res['ok'] is True and res['command']=='run' and res['id']==job.name and
         res['candidate']=='CR_'+job.name,'Invalid run identity.')
    required=PUBLIC|LOCAL if local else PUBLIC
    for name in sorted(required):
        need(sha(job/name)==res['sha256'][name],'Digest mismatch for '+name)
    need(all(res['checks'][k] is True for k in
             ('sourceUnchanged','checkSave','reopened','netlistMatched','spectre')),'Incomplete native checks.')
    before=verify.readback(job/'source.tsv')
    after=verify.readback(job/'candidate.tsv')
    need(before==verify.readback(job/'source-after.tsv') and before['view']==[res['sourceLib'],res['source'],'schematic'],
         'Source mismatch.')
    p=res['params']
    need(set(p)==set(DOMAIN) and all(p[k] in v for k,v in DOMAIN.items()),'Invalid parameters.')
    edits=[['M1','w',str(p['w'])+'u'],['M2','w',str(p['w'])+'u'],['Iref','idc',str(p['ib'])+'u'],['CC','c',str(p['cc'])+'p']]
    need(read(job/'request.json')==dict(id=res['id'],command='run',edits=edits),'Request mismatch.')
    target=copy.deepcopy(before)
    target['view']=[res['candidateLib'],res['candidate'],'schematic']
    for i,k,v in edits:
        target['instances'][i]['props'][k]=v
    need(after==target,'Unexpected change in saved candidate.')
    body=(job/'netlist').read_text(encoding='ascii')
    native=verify.exported(body)
    need(native==verify.ordered(after)==verify.expected(**p),'Native topology or values changed.')
    need(read(job/'evidence.json')==dict(source=before,candidate=after,netlist=native),'Evidence mismatch.')
    need(measure.bench(body)==(job/'harness.spectre').read_text(encoding='ascii'),'Harness mismatch.')
    if local:
        deck=job/'ocean'/res['candidate']/'spectre/schematic/netlist/netlist'
        need(sha(deck)==sha(job/'netlist'),'Native export changed.')
    cases=recompute(job,local)
    compare(cases,res['cases'])
    count=sum(row['pass'] for row in cases)
    need(count==res['passed'],'Pass count differs.')
    return dict(id=job.name,passed=count,acSamples=1801,tranSamples=3101,mode='PSF+CSV' if local else 'CSV')


def main(path):
    single=(path/'result.json').is_file()
    base=path.parent if single else path
    file=base/'manifest.json'
    manifest=read(file) if file.is_file() else None
    if single:
        jobs=[path]
    elif manifest is not None:
        need(set(manifest)=={'r01','r02','r03'},'Incomplete public manifest.')
        jobs=[base/k for k in sorted(manifest)]
    else:
        jobs=sorted(p.parent for p in base.glob('*/request.json') if not p.parent.name.startswith('.') and read(p)['command']=='run')
    need(jobs,'No completed run found.')
    return dict(ok=True,rounds=[check(j,manifest) for j in jobs])


if __name__=='__main__':
    try:
        if len(sys.argv)!=2:
            raise ValueError('Usage: python3 -B recheck.py WORKSPACE_OR_ROUND')
        print(json.dumps(main(Path(sys.argv[1]).resolve()),allow_nan=False))
    except Exception as exc:
        print(json.dumps(dict(ok=False,error=str(exc))))
        sys.exit(1)
