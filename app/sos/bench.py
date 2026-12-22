"""Reproducible IC front-end timing experiment for an isolated SOS pilot.
No PDK or proprietary circuit is used. Only the fixed decks defined here are executed.
"""
import argparse, hashlib, json, math, os, re, shutil, subprocess, tempfile
from pathlib import Path

PROJECT = 'rc_frontend'
PID = 'IC251_RC'
SERVER = 'CR18LAB'
DESIGN = ['design/filter.inc','design/receiver.inc','design/reference.inc']
RECEIPT = 'review/approval.chiprelay.json'
CASES = [('C80',.8),('C100',1.),('C120',1.2)]
MODULES = [('输入滤波',3.0),('接收端响应',4.5),('独立参考通道',1.0)]
def sha(b): return hashlib.sha256(b).hexdigest()
def check(ok,msg):
    if not ok:raise ValueError(msg)
def design(rev):
    check(rev in [1,2],'unknown revision')
    return {DESIGN[0]:'Rfilter in filt '+('1k' if rev==1 else '1.5k')+'\nCfilter filt 0 {2p*scale}\n',
            DESIGN[1]:'Ebuf buf 0 filt 0 1\nRrecv buf recv 1k\nCrecv recv 0 {1p*scale}\n',
            DESIGN[2]:'Rref in ref 1k\nCref ref 0 {1p*scale}\n'}
def deck(scale):
    return ('ChipRelay RC front end - test data only\n.param scale='+str(scale)+'\n'
            'Vstep in 0 PULSE(0 1 1n 1p 1p 25n 55n)\n'+
            ''.join('.include '+n+'\n' for n in DESIGN)+'.tran 2p 20n\n'+
            ''.join('.meas tran td%d TRIG v(in) VAL=0.5 RISE=1 TARG v(%s) VAL=0.5 RISE=1\n'%(i,node) for i,node in enumerate(('filt','recv','ref'),1))+'.end\n')
def source_files(rev):
    return {**design(rev),**{'bench/'+k+'.cir':deck(f) for k,f in CASES}}
def put(p,b):
    p.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    if p.exists():
        check(not p.is_symlink() and p.read_bytes()==b,'Refused to overwrite changed file '+p.name)
    else:
        with p.open('xb') as f:f.write(b)
def delays(scale,rev):
    a=(2 if rev==1 else 3)*scale;b=scale
    lo,hi=0.,30.
    for _ in range(70):
        t=(lo+hi)/2
        if (a*math.exp(-t/a)-b*math.exp(-t/b))/(a-b)>.5:lo=t
        else:hi=t
    return [a*math.log(2),(lo+hi)/2,b*math.log(2)]
def run(source,revision,out):
    exe=shutil.which('ngspice')
    check(exe,'ngspice not found')
    expected=source_files(revision)
    for n,content in expected.items():
        f=source/n
        check(f.is_file() and f.resolve()==f and f.read_bytes()==content.encode(),'Unexpected pilot input '+n)
    with tempfile.TemporaryDirectory(prefix='relay-bench-') as td:
        tmp=Path(td)
        for n,content in expected.items():put(tmp/n,content.encode())
        results=[];worst=0
        for k,scale in CASES:
            f=tmp/(k+'.log')
            cp=subprocess.run([exe,'-n','-b','-o',f.name,'bench/'+k+'.cir'],cwd=tmp,stdin=subprocess.DEVNULL,capture_output=True,timeout=60)
            check(cp.returncode==0 and f.is_file(),'ngspice failed: '+k)
            data=f.read_bytes();log=data.decode('utf8',errors='replace')
            check(not re.search(r'(?im)^\s*(?:fatal|error)|measurement.*failed',log),'ngspice measurement failed')
            ns=[]
            for i,ref in enumerate(delays(scale,revision),1):
                hits=re.findall(r'(?im)^td'+str(i)+r'\s*=\s*([0-9.eE+-]+)',log)
                check(len(hits)==1,'missing measurement')
                t=float(hits[0])*1e9
                check(math.isfinite(t) and abs(t-ref)<0.002,'analytic delay check failed')
                ns.append(round(t,7));worst=max(worst,abs(t-ref))
            put(out/(k+'.log'),data)
            results.append({'case':k,'ns':ns,'logSHA256':sha(data)})
        info={'format':'chiprelay-pilot-measurements/1','revision':revision,'cases':results,
              'maxErrorPs':round(worst*1000,6),'objects':{k:sha(v.encode()) for k,v in expected.items()},
              'modules':[{'name':n,'id':'M'+str(i+1),'limitNs':limit,'deps':['M1'] if i==1 else []} for i,(n,limit) in enumerate(MODULES)]}
        put(out/'measurements.json',(json.dumps(info,ensure_ascii=False,indent=2)+'\n').encode())
        return info
def prepare(root):
    check(root.is_absolute() and root.resolve()==root and root!=Path('/'),'use an absolute pilot directory')
    marker=root/'.chiprelay-rc-pilot'
    if root.exists():check(marker.is_file() and not marker.is_symlink() and marker.read_text()==PID,'not an existing pilot')
    else:
        root.mkdir(mode=0o700,parents=True)
        put(marker,PID.encode())
    for rev in (1,2):
        d=root/('seed-r'+str(rev))
        for name,data in source_files(rev).items():put(d/name,data.encode())
        put(d/RECEIPT,b'{}\n')
    return root
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root',type=Path)
    args=parser.parse_args()
    os.umask(0o077)
    root=prepare(args.root)
    batch=Path(tempfile.mkdtemp(prefix='bench-',dir=root))
    for rev in (1,2):
        record=run(root/('seed-r'+str(rev)),rev,batch/('r'+str(rev)))
        print('R'+str(rev),[r['ns'] for r in record['cases']],'max error ps',record['maxErrorPs'])
    print('Evidence:',batch)
if __name__=='__main__':main()

