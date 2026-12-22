"""Local SKY130A verification of the Relay8 core. Uses the installed open PDK and ngspice."""
import sys,os,json,hashlib,math,re,subprocess,shutil,argparse
from pathlib import Path
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
def need(v,msg):
    if not v:raise ValueError(msg)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def save(p,data):
    with p.open('x') as f: json.dump(data,f,allow_nan=False,indent=1)
def read(p):return json.loads(p.read_text())
CORNERS=['tt','ff','ss','fs','sf']
SUPPLY=[1620,1800,1950]
TEMP=[-40,27,85]
LOAD=[5,8,16]
LIMITS=dict(gain_db=['>=',50],ugbw_mhz=['>=',5],pm_deg=['>=',60],overshoot_pct=['<=',6],error_pct=['<=',.1],power_uw=['<=',400],offset_mv=['<=',5])
def digest(data):
    # Cross-language checksum. IEEE-754 avoids Python vs JS decimal text differences.
    import struct
    def normalize(x):
        if isinstance(x,(int,float)) and not isinstance(x,bool):return '#'+struct.pack('>d',x).hex()
        if isinstance(x,list) or isinstance(x,tuple):return [normalize(v) for v in x]
        if isinstance(x,dict):return {k:normalize(v) for k,v in sorted(x.items())}
        return x
    message=json.dumps(normalize(data),ensure_ascii=False,separators=(',',':'))
    return hashlib.sha256(message.encode()).hexdigest()
def sealed(data):
    return dict(**data,checksum=digest(data))
def validate_plan(plan):
    need(plan['format']=='chiprelay-sky/1' and all(re.fullmatch('[0-9a-f]{64}',plan[n]) for n in ['model','core','recipe']),'Invalid record identity')
    need(type(plan.get('rz',0)) is int and 0<=plan.get('rz',0)<=20000 and plan['ib'] in [8,10,12,14,16,20,24] and plan['cc'] in [1,1.5,2,2.5,3,3.5,4,5,6,8],'Unsupported bias or compensation')
def dispatch(cmd,dest,timeout,runner=subprocess.run,delay=None):
    import time
    for attempt in range(3):
        need(not (dest/'.started').exists(),'Already submitted. Inspect existing jobs and collect with evidence.py.')
        try:
            p=runner(cmd,stdin=subprocess.DEVNULL,capture_output=True,timeout=timeout)
            if p.returncode==0:return
            reason=p.stderr.decode('utf8','replace')[-220:]
        except subprocess.TimeoutExpired:
            reason='WSL timeout'
        if (dest/'.started').exists():
            raise RuntimeError('Submitted. No automatic resubmission. Inspect '+str(dest)+' and collect with evidence.py when complete. '+reason)
        if attempt<2:(delay or time.sleep)(attempt+1)
    raise RuntimeError('WSL did not start. '+reason)
def prepare(path):
    text=path.read_text()
    lines=[s.strip() for s in text.splitlines() if s.strip() and not s.strip().startswith('*') and s.lower().strip()!='.end']
    body=re.sub(r'\n\+\s*',' ','\n'.join(lines))
    # Magic exposes resistor extraction probes as additional subckt ports.
    # Leave all internal nodes and RC elements intact. No probe is tied to ground.
    lines=body.splitlines()
    header=lines[0].split()
    aux=[t for t in header if re.fullmatch('MC20AUX[0-9]+',t)]
    if aux:
        need(len(aux)==9 and set(aux)=={'MC20AUX'+str(i) for i in range(9)},'Unexpected probes')
        lines[0]=' '.join(t for t in header if t not in aux)
        body='\n'.join(lines)
    ports=body.splitlines()[0].lower().split()
    need(ports[:2]==['.subckt','relay8'] and sorted(ports[2:])==sorted('vp vm out vdd vss bias vx'.split()),'Unrecognized core or ports')
    need(body.lower().splitlines()[-1].startswith('.ends'),'Incomplete core')
    for s in body.splitlines()[1:-1]:
        need(s[0].lower() in 'xrc' and not any(k in s for k in [';','\x00','\x1a','\x60','"','{','}']),'Unsupported element: '+s[:50])
    need('sky130_fd_pr__nfet_01v8' in body and 'sky130_fd_pr__pfet_01v8' in body,'Unexpected library')
    mapping={'vp':'vp','vm':'vm','vdd':'rail','vss':'0','out':'out','bias':'bias','vx':'vx'}
    return body,' '.join(mapping[k] for k in ports[2:])
def deck(core,model,case,ib,cc,loads,rz=0):
    corner,mv,temp,seed=case
    body,pins=core
    comp=f'Rzero vx cnode {rz}\nCc cnode out {cc}p' if rz else f'Cc vx out {cc}p'
    code=f"""ChipRelay SKY130A fixed core
.lib "{model}" {corner}
{body}
Vdd rail 0 {mv/1000}
Vin vp 0 dc 0.9 ac 1 pwl(0 0.9 10n 0.9 11n 1.0 310n 1.0)
Iref rail bias {ib}u
{comp}
Xdut {pins} RELAY8
CL out 0 5p
Ebuf sense 0 out 0 1
Rfb sense vm 1meg
Cfb vm 0 10k
.temp {temp}
.option num_threads=1 reltol=1e-5 vntol=1e-9 abstol=1e-14
.control
set num_threads=1
set numdgt=12
set wr_singlescale
save v(out) v(vm) v(vp) i(Vdd)
"""
    for load in loads:
        code+=f"""alter cl={load}p
alter rfb=1meg
alter cfb=10k
ac dec 100 1 1G
wrdata a{load}.txt v(out) v(vm)
alter rfb=0.01
alter cfb=1e-18
tran 0.15n 310n 0 0.15n
wrdata t{load}.txt v(out) v(vp) i(Vdd)
destroy all
"""
    return code+'echo RELAY_COMPLETE\nquit\n.endc\n.end\n'
def table(f,n):
    a=[list(map(float,s.split())) for s in f.read_text().splitlines() if s.strip()]
    need(len(a)>100 and all(len(r)==n and all(math.isfinite(y) for y in r) for r in a),'Invalid '+f.name)
    need(all(t[0]>s[0] for s,t in zip(a,a[1:])),'Invalid axis')
    return a
def measure(job,c,mv):
    a=table(job/f'a{c}.txt',5);t=table(job/f't{c}.txt',4)
    need(len(a)==901 and abs(a[0][0]-1)<1e-6 and abs(a[-1][0]-1e9)<1,'AC coverage')
    need(max(math.hypot(r[3],r[4]) for r in a)<1e-3,'AC feedback leakage')
    gain=[20*math.log10(math.hypot(r[1],r[2])) for r in a]
    phase=[]
    for r in a:
        p=math.degrees(math.atan2(r[2],r[1]))
        if phase:p+=360*round((phase[-1]-p)/360)
        phase.append(p)
    cross=[i for i in range(1,len(a)) if (gain[i-1]>0)!=(gain[i]>0)]
    need(a[0][1]>0 and gain[0]>0>gain[-1] and len(cross)==1,'Ambiguous crossover')
    i=cross[0];p=gain[i-1]/(gain[i-1]-gain[i])
    f=a[i-1][0]+p*(a[i][0]-a[i-1][0])
    pm=180+phase[i-1]+p*(phase[i]-phase[i-1])
    need(t[0][0]<1e-15 and t[-1][0]>=309.99e-9 and max(b[0]-a[0] for a,b in zip(t,t[1:]))<.151e-9,'Transient coverage')
    need(max(abs(r[2]-(.9+.1*min(1,max(0,r[0]*1e9-10)))) for r in t)<1e-5,'Stimulus mismatch')
    def at(x):
        j=next(i for i,r in enumerate(t) if r[0]>=x)
        b=t[j-1];d=t[j]
        return [u+(v-u)*(x-b[0])/(d[0]-b[0]) for u,v in zip(b,d)]
    idle=at(5e-9);need(idle[3]<0,'Invalid power')
    def window(start):
        return [at(start)[1]]+[r[1] for r in t if start<r[0]<300e-9]+[at(300e-9)[1]]
    return dict(load=c,gain_db=gain[0],ugbw_mhz=f/1e6,pm_deg=pm,overshoot_pct=max(0,1000*(max(window(10e-9))-1)),error_pct=1000*max(abs(v-1) for v in window(200e-9)),power_uw=-idle[3]*mv*1000,offset_mv=1000*abs(idle[1]-.9),signed_mv=1000*(idle[1]-.9))
def matrix(mode,samples):
    if mode=='smoke':return [('tt',1800,27,0)],LOAD
    if mode=='ss':return [('ss',1800,27,0)],LOAD
    if mode=='corners':return [(k,1800,27,0) for k in CORNERS],LOAD
    if mode=='full':return [(k,v,t,0) for k in CORNERS for v in SUPPLY for t in TEMP],LOAD
    need(mode=='mm' and 2<=samples<=1000,'Invalid matrix')
    return [('tt_mm',1800,27,i) for i in range(41001,41001+samples)],[16]
def run(opts):
    name=opts.pdk.as_posix()+'/libs.tech/ngspice/sky130.lib.spice'
    need(opts.wsl or not opts.prepare,'--prepare requires --wsl')
    need((name.startswith('/') or (not opts.wsl and opts.pdk.is_absolute())) and not any(c in name for c in '\r\n"\x00\x60'),'Invalid model path')
    if opts.wsl:need(re.fullmatch(r'[A-Za-z0-9_.-]+',opts.wsl) and name.startswith('/'),'Invalid WSL path')
    model=Path('//wsl.localhost/'+opts.wsl+name) if opts.wsl else Path(name)
    exe='ngspice' if opts.wsl else shutil.which('ngspice')
    need(exe and model.is_file() and '"' not in str(model),'ngspice / SKY130A not found')
    need(0<=opts.rz<=20000 and opts.ib in [8,10,12,14,16,20,24] and opts.cc in [1,1.5,2,2.5,3,3.5,4,5,6,8],'Unsupported bias or compensation')
    core=prepare(opts.core);dest=opts.out.resolve();dest.mkdir(mode=0o700,parents=True,exist_ok=False)
    jobs,loads=matrix(opts.mode,opts.samples)
    sections=model.read_text(errors='replace')
    for k in set(j[0] for j in jobs):
        m=re.search(r'(?ims)^\s*\.lib[ \t]+'+k+r'\s*$([\s\S]*?)^\s*\.endl',sections)
        need(m and re.search(r'(?i)mc_mm_switch\s*=\s*'+str(int(k.endswith('_mm')))+r'\b',m[1]),'Missing or incorrect model switch '+k)
    meta=dict(format='chiprelay-sky/1',model=sha(model),core=sha(opts.core),recipe=sha(HERE/'sky.py'),ib=opts.ib,cc=opts.cc,rz=opts.rz,mode=opts.mode,limits=LIMITS,jobs=jobs,loads=loads)
    validate_plan(meta);save(dest/'plan.json',meta)
    for idx,case in enumerate(jobs):
        job=dest/f'job{idx:03d}';job.mkdir()
        (job/'bench.cir').write_bytes(deck(core,name,case,opts.ib,opts.cc,loads,opts.rz).encode('ascii'))
        (job/'.spiceinit').write_bytes(('set ngbehavior=hsa\nset ng_nomodcheck\nset seed='+str(case[3] or 17)+'\n').encode())
    if opts.wsl:
        drive=dest.drive
        need(re.fullmatch('[A-Za-z]:',drive),'Use a local drive.')
        work='/mnt/'+drive[0].lower()+dest.as_posix()[2:]
        script='''set -eu
cd "$1"
mkdir .started
ngspice --version > version.txt
export LC_ALL=C OMP_NUM_THREADS=1
for job in job???; do
 (cd "$job" && export HOME="$PWD" && ngspice -b bench.cir >log 2>&1 && grep -q RELAY_COMPLETE log && touch .complete) || exit 9
done'''
        (dest/'launch.sh').write_bytes(script.encode('ascii'))
        if opts.prepare:return
        dispatch(['wsl.exe','-d',opts.wsl,'--cd','/tmp','--exec','/bin/sh',work+'/launch.sh',work],dest,max(360,len(jobs)*360))
        version=(dest/'version.txt').read_text()
    else:version=subprocess.run([exe,'--version'],capture_output=True,text=True,check=True).stdout
    meta['simulator']=next(l.strip('* ') for l in version.splitlines() if 'ngspice-' in l)
    results=[]
    for idx,case in enumerate(jobs):
        job=dest/f'job{idx:03d}';k,v,t,s=case
        if not opts.wsl:
            with (job/'log').open('w') as f:
                p=subprocess.run([exe,'-b','bench.cir'],cwd=job,stdout=f,stderr=subprocess.STDOUT,env={**os.environ,'HOME':str(job),'LC_ALL':'C','OMP_NUM_THREADS':'1'},timeout=360)
        log=(job/'log').read_text(errors='replace')
        need((opts.wsl or p.returncode==0) and 'RELAY_COMPLETE' in log and not re.search(r'(?im)^\s*(fatal|error)\b|timestep too small|analysis aborted',log),'Execution failed: '+str(job))
        data=dict(case=case,rows=[measure(job,c,v) for c in loads],files={p.name:sha(p) for p in job.iterdir() if p.is_file()})
        save(job/'receipt.json',data);results.append(data)
        if idx==0 or idx%10==9:print(idx+1,case,data['rows'][-1],flush=True)
    if opts.mode=='mm':
        need(len(set(round(x['rows'][0]['signed_mv'],7) for x in results))>1,'No mismatch spread')
    save(dest/'result.json',sealed(dict(**meta,results=results)))
    rows=[r for g in results for r in g['rows']]
    passed=sum(all(r[k]>=b if op=='>=' else r[k]<=b for k,(op,b) in LIMITS.items()) for r in rows)
    print(f'{passed}/{len(rows)} conditions passed. See {dest}/result.json')
def main(argv=None):
    p=argparse.ArgumentParser()
    p.add_argument('--wsl');p.add_argument('--prepare',action='store_true');p.add_argument('--rz',type=int,default=0)
    p.add_argument('--pdk',type=Path,default=Path('/usr/share/pdk/sky130A'))
    cores=p.add_mutually_exclusive_group(required=True)
    cores.add_argument('--core',type=Path)
    cores.add_argument('--pair',action='store_true',help='Run both reference netlists in new pre and post directories')
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--ib',type=int,default=12);p.add_argument('--cc',type=float,default=2)
    p.add_argument('--mode',choices=['smoke','ss','corners','full','mm'],default='smoke')
    p.add_argument('--samples',type=int,metavar="2..1000",default=32)
    opt=p.parse_args(argv);need(2<=opt.samples<=1000,'Sample count must be 2..1000')
    if opt.pair:
        import audit
        audit.audit()
        out=opt.out.resolve();out.mkdir(parents=True,exist_ok=False)
        for stage,filename in [('pre','source.spice'),('post','rc.spice')]:
            print(stage,filename,flush=True)
            opt.core=audit.BASE/filename;opt.out=out/stage
            run(opt)
        if not opt.prepare:
            import evidence
            for stage in ['pre','post']:
                evidence.export(out/stage,out/('evidence-'+stage))
                evidence.check(out/('evidence-'+stage))
            print('Verified both traces. Import evidence-pre/summary.json and evidence-post/summary.json.')
    else:run(opt)
if __name__=='__main__':main()
