"""Cross-check the two fixed RC OCEAN netlists with Spectre and ngspice. No user netlist execution."""
from pathlib import Path
import hashlib, json, subprocess, re, sys, tempfile, shutil, math, os, datetime
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bench
def check(ok,reason):
    if not ok: raise ValueError(reason)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def export(source,rev):
    file=source/('R%d.scs'%rev)
    lines=[s.strip() for s in file.read_text().replace('\\\n',' ').splitlines() if s.strip() and not s.strip().startswith('//')]
    normal=[' '.join(s.split()) for s in lines]
    expected=['Vstep (in 0) vsource type=pulse val0=0 val1=1 period=55n delay=1n rise=1p fall=1p width=25n',
              'Rref (in ref) resistor r=1k','Rrecv (buf recv) resistor r=1k',
              'Rfilter (in filt) resistor r='+('1k' if rev==1 else '1.5k'),
              'Cref (ref 0) capacitor c=1p','Crecv (recv 0) capacitor c=1p','Cfilter (filt 0) capacitor c=2p',
              'Ebuf (buf 0 filt 0) vcvs gain=1']
    check(sorted(normal)==sorted(expected),'unexpected schematic export')
    return normal
def waveform(raw):
    text=raw.read_text()
    check('\nVALUE\n' in text and text.rstrip().endswith('END'),'incomplete PSF')
    nets=['in','filt','recv','ref']
    hits={n:[] for n in nets}; t=None; last=None; points=0
    for row in text.split('\nVALUE\n',1)[1].splitlines():
        m=re.fullmatch(r'\s*"([^"]+)"\s+([0-9.eE+-]+)\s*',row)
        if not m:continue
        name,value=m[1],float(m[2])
        check(math.isfinite(value),'PSF non-finite')
        if name=='time':
            if t is not None:
                check(set(current)==set(nets) and value>t,'incomplete or nonmonotone PSF')
                last=(t,current)
            t=value;current={};points+=1
        elif name in nets:
            check(t is not None and name not in current,'duplicate trace')
            current[name]=value
            if last and last[1][name]<.5<=value:
                x,y=last[0],last[1][name]
                hits[name].append((x+(t-x)*(.5-y)/(value-y))*1e9)
    check(points>9000 and set(current)==set(nets) and t>=19.999e-9 and all(len(v)==1 for v in hits.values()),'invalid time span/threshold')
    check(abs(hits['in'][0]-1.0005)<1e-5,'input edge differs')
    return [round(hits[n][0]-hits['in'][0],9) for n in nets[1:]],points
def main():
    os.umask(0o077)
    source=Path(sys.argv[1]).resolve()
    dest=Path(sys.argv[2]).resolve()
    dest.mkdir(exist_ok=False,parents=True)
    sim=shutil.which('spectre')
    check(sim,'spectre missing')
    version=subprocess.check_output([sim,'-W'],text=True,stderr=subprocess.STDOUT).strip()
    rows=[]
    for rev in [1,2]:
        base=export(source,rev)
        ng=bench.run(source.parent/('seed-r'+str(rev)),rev,dest/('ng-r'+str(rev)))
        for i,(case,factor) in enumerate(bench.CASES):
            run=dest/('R%d-'%rev+case);run.mkdir()
            lines=[s if ' capacitor c=' not in s else s.split('c=')[0]+'c='+format(float(s.split('c=')[1][:-1])*factor,'.4g')+'p' for s in base]
            deck=run/'input.scs'
            deck.write_text('simulator lang=spectre\nglobal 0\n'+'\n'.join(lines)+'\noptions1 options temp=27 tnom=27 reltol=1e-6\ntran tran stop=20n maxstep=2p errpreset=conservative\nsave in filt recv ref\n')
            log=run/'spectre.log'
            with log.open('wb') as out:
                p=subprocess.run([sim,'input.scs','-format','psfascii','-raw','psf'],cwd=run,stdin=subprocess.DEVNULL,stdout=out,stderr=subprocess.STDOUT,timeout=90)
            check(not p.returncode and re.search(r'with 0 errors?, 0 warnings?',log.read_text(errors='replace'),re.I),'Spectre did not finish cleanly: '+run.name)
            raw,=[p for p in (run/'psf').glob('tran.tran*') if p.name in ('tran.tran','tran.tran.tran')]
            ns,points=waveform(raw)
            ng_ns=ng['cases'][i]['ns']
            delta=max(abs(x-y)*1000 for x,y in zip(ns,ng_ns))
            analytic=max(abs(x-y)*1000 for x,y in zip(ns,bench.delays(factor,rev)))
            check(delta<.1 and analytic<.1,'timing outside 0.1 ps')
            rows.append(dict(revision=rev,case=case,points=points,spectreNs=ns,ngspiceNs=ng_ns,deltaPs=round(delta,6),analyticErrorPs=round(analytic,6),netlistSHA256=digest(source/('R%d.scs'%rev)),deckSHA256=digest(deck),waveSHA256=digest(raw),ngLogSHA256=ng['cases'][i]['logSHA256']))
            print(run.name,ns,'delta ps',round(delta,6),flush=True)
    for r,s in zip(rows[:3],rows[3:]):
        a,b=r['spectreNs'],s['spectreNs']
        check(a[0]<b[0] and a[1]<b[1] and abs(a[2]-b[2])<.0001,'unexpected impact')
    report=dict(format='chiprelay-ic251-comparison/1',created=datetime.datetime.now().astimezone().isoformat(),spectre=version,scope='Standalone OA experiment. No SOS revisions or signoff.',cases=rows)
    (dest/'comparison.json').write_text(json.dumps(report,indent=2)+'\n')
    print('PASS 18 measurements, worst delta ps',max(r['deltaPs'] for r in rows))
if __name__=='__main__':main()
