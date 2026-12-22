"""Validate the received layout, LVS and post-extraction connectivity. No EDA is run."""
from pathlib import Path
from collections import Counter
import hashlib, json, re
BASE=Path(__file__).resolve().parent/'reference'
def need(ok,msg):
    if not ok: raise ValueError(msg)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def collapsed(path):
    parent={}
    def find(n):
        p=parent.setdefault(n,n)
        if p!=n:parent[n]=find(p)
        return parent[n]
    devices=[];rc=Counter()
    text=re.sub(r'\n\+\s*',' ',path.read_text())
    for line in text.splitlines():
        args=line.split()
        if not args:continue
        if line[0]=='X':devices.append(args)
        elif line[0] in 'RC':
            rc[line[0]]+=1
            if line[0]=='R':parent[find(args[1])]=find(args[2])
    ports='VP VM VDD VSS OUT BIAS VX'.split()
    nets={find(k):k for k in ports}
    need(len(nets)==7,'Shorted port')
    internal=set(find(n) for d in devices for n in d[1:5])-set(nets)
    need(len(internal)==2,'Wrong internal net count')
    for d in devices:
        if find(d[2]) in (find('VP'),find('VM')):
            nets[find(d[3])]='TAIL'
            if find(d[2])==find('VM'):nets[find(d[1])]='VD'
    need(len(nets)==9,'Incorrect input pair')
    def key(d):
        args=dict(v.split('=') for v in d[6:])
        return (*[nets[find(n)] for n in d[1:5]],d[5],float(args['w']),float(args['l']))
    return Counter(map(key,devices)),rc
def audit(base=BASE):
    m=json.loads((base/'matchcraft-check.json').read_text())
    r=json.loads((base/'readback.json').read_text())
    for n in ['layout.gds','source.spice','ext.spice','rc.spice','lvs.log']:
        need(sha(base/n)==m['hashes'][n],n+' changed')
    need(r['gds']==m['hashes']['layout.gds'] and r['opens']==r['shorts']==0 and r['ports']==7 and r['pins']==120,'Access or port continuity')
    need(m['drc']==0 and all(m[k] is True for k in ('lvs','pins','dimensions','pex_complete')) and m['pex']['processed']==m['pex']['electrical_nets']==9,'Physical check mismatch')
    need('Final result: Circuits match uniquely.' in (base/'lvs.log').read_text(),'No final LVS match')
    src,_=collapsed(base/'source.spice');ext,_=collapsed(base/'ext.spice');post,counts=collapsed(base/'rc.spice')
    need(sum(src.values())==30 and src==ext==post and counts['R']==m['pex']['resistors'] and counts['C']==m['pex']['capacitors'],'Extracted terminals, dimensions or parasitics changed')
    return dict(drc=0,lvs=True,devices=30,nets=9,R=counts['R'],C=counts['C'],gds=r['gds'],pre=sha(base/'source.spice'),post=sha(base/'rc.spice'))
if __name__=='__main__':print(json.dumps(audit()))
