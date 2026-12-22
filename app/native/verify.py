"""Fail-closed comparison for the flat analogLib teaching cell and Spectre export."""
import copy
import json
import math
import re
import measure
from measure import need


def readback(path):
    d=dict(ports={},instances={})
    for line in path.read_text().splitlines():
        col=line.split('\t')
        tag=col.pop(0)
        if tag=='V':
            d['view']=col
        elif tag=='T':
            d['ports'][col[0]]=col[1:]
        elif tag=='I':
            need(col[0] not in d['instances'],'Duplicate instance.')
            d['instances'][col[0]]=dict(master=col[1:],nets={},props={})
        elif tag in ('P','N'):
            name,k,raw=col
            d['instances'][name]['props' if tag=='P' else 'nets'][k]=json.loads(raw) if raw.startswith('"') else raw
        else:
            raise ValueError('Unsupported read-back format.')
    return d


def exported(body):
    data={}
    for line in body.splitlines():
        if not line.strip() or line.lstrip().startswith('//'):
            continue
        hit=re.fullmatch(r'([A-Za-z]\w*) \(([\w ]+)\) (\w+)((?: \w+=[\w.+-]+)*)',line.strip(),re.ASCII)
        need(hit,'Unsupported native netlist syntax.')
        key,terms,device,props=hit.groups()
        fields=props.split()
        pairs=dict(item.split('=') for item in fields)
        need(len(pairs)==len(fields) and key not in data,'Duplicate native element or property.')
        data[key]=[terms.split(),device,pairs]
    return data


def expected(w,ib,cc):
    spec={}
    for name,terms,model,width in [
        ('M1','vd vm tail vss','Tn',w),('M2','vx vp tail vss','Tn',w),
        ('M3','vd vd vdd vdd','Tp',20),('M4','vx vd vdd vdd','Tp',20),
        ('M5','tail bias vss vss','Tn',10),('M6','out vx vdd vdd','Tp',320),
        ('M7','out bias vss vss','Tn',80),('M8','bias bias vss vss','Tn',10)]:
        spec[name]=[terms.split(),model,dict(w=f'{width}u',l='1u')]
    spec['Iref']=[['vdd','bias'],'isource',dict(dc=f'{ib}u',type='dc')]
    spec['CC']=[['vx','out'],'capacitor',dict(c=f'{cc}p')]
    return spec


def ordered(d):
    spec={}
    for name,inst in d['instances'].items():
        lib,cell,view=inst['master']
        need(lib=='analogLib' and view=='symbol','Unverified master.')
        props=inst['props'].copy()
        if cell in ('nmos4','pmos4'):
            model=props.pop('model')
            need(model==('Tn' if cell=='nmos4' else 'Tp'),'Model polarity mismatch.')
            pins='D G S B'.split()
        else:
            pins=['PLUS','MINUS']
            model={'idc':'isource','cap':'capacitor','res':'resistor'}[cell]
            if cell=='idc':
                props.update(dc=props.pop('idc'),type='dc')
        need(set(inst['nets'])==set(pins),'Native terminal set mismatch.')
        spec[name]=[[inst['nets'][k] for k in pins],model,props]
    return spec


def cases(rows, supply=1.8):
    result=[]
    for cl,a in zip(measure.LOADS,rows):
        row=dict(load_pf=cl,gain_db=a['gain_db'],ugbw_mhz=a['cross_hz']/1e6,
            pm_deg=180+math.degrees(a['phase_rad']),overshoot_pct=max(0,(a['peak_v']-1)*1000),
            error_pct=1000*max(abs(a['late_hi_v']-1),abs(a['late_lo_v']-1)),
            power_uw=abs(a['idle_a'])*(supply*1e6),offset_mv=abs(a['idle_v']-0.9)*1000)
        row['pass']=bool(row['gain_db']>=50 and row['ugbw_mhz']>=5 and row['pm_deg']>=60 and
                         row['overshoot_pct']<=6 and row['error_pct']<=0.1 and
                         row['power_uw']<=400 and row['offset_mv']<=5)
        result.append(row)
    need(len(result)==3,'Missing load.')
    return result


def finish(a,job,lib,cell,dst,name):
    source=readback(job/'source.tsv')
    need(source['view']==[lib,cell,'schematic'] and source==readback(job/'source-after.tsv'),
         'Source changed during export.')
    info=dict(source=source)
    checks=dict(sourceUnchanged=True,checkSave=None,reopened=None,netlistMatched=None,spectre=None)
    res=dict(ok=True,id=a.id,command=a.command,source=cell,sourceLib=lib,candidate=name,
             candidateLib=dst if name else None,checks=checks)
    if name:
        candidate=readback(job/'candidate.tsv')
        target=copy.deepcopy(source)
        target['view']=[dst,name,'schematic']
        for i,k,v in a.edits:
            target['instances'][i]['props'][k]=v
        need(target==candidate,'Read-back differs from requested copy.')
        info['candidate']=candidate
        checks.update(checkSave=True,reopened=True)
        if a.command=='run':
            need(candidate['ports']=={k:[d,k] for k,d in [('vdd','inputOutput'),('vss','inputOutput'),
                 ('vp','input'),('vm','input'),('out','output')]},'Port mismatch.')
            actual=exported((job/'netlist').read_text())
            need(ordered(candidate)==actual==expected(a.w,a.ib,a.cc),'Native terminal or parameter mismatch.')
            info['netlist']=actual
            checks['netlistMatched']=True
        else:
            try:
                actual=exported((job/'netlist').read_text())
                mapped=ordered(candidate)
            except (KeyError,ValueError):
                info['scope']='Unverified export outside the flat analogLib subset.'
            else:
                need(actual==mapped,'Native export mismatch.')
                checks['netlistMatched']=True
                info['netlist']=actual
    (job/'evidence.json').write_text(json.dumps(info,indent=2,allow_nan=False)+'\n')
    if a.command=='run':
        measure.launch(job)
        items=cases(measure.collect(job))
        checks['spectre']=True
        res.update(params=dict(w=a.w,ib=a.ib,cc=a.cc),cases=items,passed=sum(x['pass'] for x in items))
    return res
