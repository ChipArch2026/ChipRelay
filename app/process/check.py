"""Offline audit of the distribution. Requires only Python 3.9+."""
import sys,copy,subprocess,tempfile,shutil
from pathlib import Path
sys.dont_write_bytecode=True
import audit,sky,evidence
from sky import need
DATA=sky.HERE/'data'
def fail(fn):
    try:fn()
    except (ValueError,RuntimeError,KeyError):return
    raise AssertionError('Invalid input accepted')
def replay_pair(tmp):
    # Replay existing, measured data through the CLI without launching a simulator.
    from unittest.mock import patch
    from contextlib import redirect_stdout
    import io
    model=tmp/'kit'/'libs.tech'/'ngspice'/'sky130.lib.spice';model.parent.mkdir(parents=True)
    model.write_text('.lib tt\n.param mc_mm_switch=0\n.endl tt\n')
    def replay(args,**kw):
        if args[-1]=='--version':return subprocess.CompletedProcess(args,0,'ngspice-46\n')
        loc=kw['cwd'];src=DATA/('base-'+loc.parent.name)/loc.name
        for f in src.glob('*.txt'):shutil.copyfile(f,loc/f.name)
        kw['stdout'].write('RELAY_COMPLETE\n')
        return subprocess.CompletedProcess(args,0)
    out=tmp/'replay'
    with patch.object(sky.shutil,'which',return_value='offline-replay'),patch.object(sky.subprocess,'run',side_effect=replay),redirect_stdout(io.StringIO()):
        sky.main(['--pair','--mode','smoke','--out',str(out),'--pdk',str(tmp/'kit')])
    for side in ['pre','post']:
        data=evidence.check(out/('evidence-'+side))
        need(data['results'][0]['rows']==sky.read(DATA/('base-'+side)/'summary.json')['results'][0]['rows'],'Replay mismatch')
def tests():
    cases,loads=sky.matrix('full',32)
    need(len(set(cases))==45 and loads==[5,8,16],'PVT scheduling')
    for corner in ['tt','ff','ss','fs','sf']:
        for v in [1620,1800,1950]:
            for t in [-40,27,85]:
                need((corner,v,t,0) in cases,'Missing PVT case')
    for core in ('source.spice','rc.spice'):
        net=sky.prepare(audit.BASE/core)
        for case in cases:
            bench=sky.deck(net,'/usr/share/pdk/sky130A/libs.tech/ngspice/sky130.lib.spice',case,12,2,loads,5600)
            need(bench.count('ac dec ')==bench.count('tran 0.')==3 and 'Rzero vx cnode 5600' in bench,'Invalid full deck')
    need(sky.matrix('mm',1000)[0][-1][3]==42000,'MM seeds')
    with tempfile.TemporaryDirectory(prefix='chiprelay-test-') as name:
        tmp=Path(name)
        replay_pair(tmp)
        def dispatch(start):
            calls=[]
            def run(*a,**kw):
                calls.append(1)
                if start:(tmp/'.started').mkdir()
                if len(calls)<3:raise subprocess.TimeoutExpired('wsl',1)
                return subprocess.CompletedProcess([],0)
            fn=lambda:sky.dispatch([],tmp,1,run,lambda n:None)
            if start:fail(fn)
            else:fn()
            need(len(calls)==(1 if start else 3),'Unexpected WSL retry count')
        dispatch(False);dispatch(True)
        dest=tmp/'copy';shutil.copytree(DATA/'base-post',dest)
        plan=sky.read(dest/'summary.json')
        def changed(keys,new):
            bad=copy.deepcopy(plan)
            v=bad
            for k in keys[:-1]:v=v[k]
            v[keys[-1]]=new
            bad.pop('checksum')
            (dest/'summary.json').write_text(sky.json.dumps(sky.sealed(bad)))
            fail(lambda:evidence.check(dest))
        changed(['limits','pm_deg',1],42)
        changed(['results',0,'rows',0,'gain_db'],77)
        changed(['jobs',0,0],'ss')
        changed(['core'],'a'*64)
        changed(['rz'],5600)
        shutil.copyfile(DATA/'base-post'/'summary.json',dest/'summary.json')
        wave=dest/'job000'/'t16.txt'
        wave.write_bytes(wave.read_bytes()+b'\n')
        fail(lambda:evidence.check(dest))
        layout=tmp/'layout';shutil.copytree(audit.BASE,layout)
        with (layout/'rc.spice').open('ab') as f:f.write(b'\n* mutation')
        fail(lambda:audit.audit(layout))
def main():
    print(audit.audit())
    total=0;pairs={}
    for loc in sorted(DATA.iterdir()):
        if not loc.is_dir():continue
        x=evidence.check(loc);key,stage=loc.name.rsplit('-',1)
        need(stage==x['stage'],'Wrong stage')
        rows=[r for g in x['results'] for r in g['rows']]
        ok=sum(evidence.passed(r,x['limits']) for r in rows)
        print(f'{loc.name:<15} {ok:3}/{len(rows):3} conditions passed, waveforms verified')
        total+=len(rows)
        pairs.setdefault(key,{})[stage]=[x[k] for k in ['model','mode','jobs','loads','limits','ib','cc','simulator']]+[x.get('rz',0)]
    for key,p in pairs.items():need('pre' in p and p['pre']==p.get('post'),'Unpaired experiment '+key)
    need({'base','mm','r68','mm68','r56','ib14'}<=set(pairs),'Missing experiments')
    tests()
    print(f'PASS: {len(pairs)} paired experiments, {total} raw AC/TRAN pairs, {7*total} decisions. WSL and negative tests passed.')
if __name__=='__main__':main()
