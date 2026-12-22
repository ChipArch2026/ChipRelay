"""Read native Spectre PSF ASCII. A fresh wrapper surrounds the unchanged OA export."""
import cmath, csv, json, math, os, re, shutil, subprocess
from pathlib import Path

LOADS = (5, 8, 16)


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def bench(body, supply=1.8, temperature=27):
    lines = ['* ChipRelay native amplifier', 'simulator lang=spectre',
             'model Tn mos1 type=n vto=0.45 kp=200u lambda=0.04',
             'model Tp mos1 type=p vto=-0.45 kp=100u lambda=0.04',
             'subckt RelayDut (vdd vss vp vm out)', body, 'ends RelayDut',
             'VAC (vp 0) vsource dc=0.9 mag=1',
             'VSTEP (vin 0) vsource type=pwl wave=[0 0.9 10n 0.9 11n 1 310n 1]']
    save=['vin']
    for c in LOADS:
        for letter in ('a','t'):
            k=letter+str(c)
            plus,minus=('vp','vm'+k) if letter=='a' else ('vin',k)
            lines += [
                f'Vdd{k} (r{k} 0) vsource dc={supply}',
                f'X{k} (r{k} 0 {plus} {minus} {k}) RelayDut',
                f'CL{k} ({k} 0) capacitor c={c}p']
            if letter=='a':
                lines += [f'Ebuf{k} (s{k} 0 {k} 0) vcvs gain=1',
                          f'Rfb{k} (s{k} vm{k}) resistor r=1M',
                          f'Cfb{k} (vm{k} 0) capacitor c=10k']
                save.append(f'vm{k}')
            else:
                save.append(f'Vdd{k}:p')
            save.append(k)
    lines+=[f'options1 options temp={temperature} tnom=27 reltol=1e-6 vabstol=1e-9 iabstol=1e-14 gmin=1e-12',
            'saveOptions options save=selected',
            'save '+' '.join(save),
            'ac ac start=1 stop=1G dec=200',
            'tran tran stop=310n maxstep=0.1n strobeperiod=0.1n errpreset=conservative']
    return '\n'.join(lines)+'\n'


def launch(out, supply=1.8, temperature=27):
    exe=shutil.which(os.environ.get('SPECTRE_BIN','spectre'))
    need(exe,'Set up a licensed Spectre shell or specify SPECTRE_BIN.')
    with (out/'harness.spectre').open('x',encoding='ascii') as fp:
        fp.write(bench((out/'netlist').read_text(encoding='ascii'), supply, temperature))
    with (out/'spectre.console').open('xb') as fp:
        p=subprocess.run([os.path.abspath(exe),'harness.spectre','-format','psfascii','-raw','psf','+log','spectre.log'],
            cwd=out,stdout=fp,stderr=subprocess.STDOUT,env={**os.environ,'LC_ALL':'C'},timeout=240)
    need(p.returncode==0,'Spectre failed, check local spectre.console and spectre.log')
    log=(out/'spectre.log').read_text(errors='replace')
    need(re.search('spectre completes with 0 errors?, 0 warnings?',log,re.I) and
         not re.search(r'(?im)^\s*(?:ERROR|FATAL)\b',log),'Check Spectre completion and warnings')



def psf(path, axis, names):
    axes = []
    traces = {n:[] for n in names}
    found,ended = False,False
    with path.open(encoding='ascii') as fp:
        for line in fp:
            line=line.strip()
            if not found:
                found = line=='VALUE'
                continue
            if line=='END':
                ended=True
                break
            if not line:
                continue
            name, body = line.split(None,1)
            name=name.strip('"')
            if name==axis:
                v=float(body)
                need(math.isfinite(v) and (not axes or v>axes[-1]), 'Invalid sweep')
                axes.append(v)
            elif name in traces:
                v=complex(*map(float, body.strip('()').split())) if axis=='freq' else float(body)
                need(math.isfinite(abs(v)) and len(traces[name])+1==len(axes), 'Invalid sample '+name)
                traces[name].append(v)
    need(ended and axes and all(len(t)==len(axes) for t in traces.values()),'Missing PSF data')
    return axes,traces


def ac_measure(f,y):
    need(len(f)==1801 and all(math.isclose(x,10**(k/200),rel_tol=1e-8) for k,x in enumerate(f)),
         'Expected 1,801 AC samples')
    mags=[]; phases=[]
    for z in y:
        mags.append(20*math.log10(abs(z)))
        p=cmath.phase(z)
        if phases:
            p+=2*math.pi*round((phases[-1]-p)/(2*math.pi))
            need(abs(p-phases[-1])<math.pi/2,'Unresolved phase jump')
        phases.append(p)
    j=[i for i in range(1,len(f)) if (mags[i-1]>0)!=(mags[i]>0)]
    need(len(j)==1 and mags[0]>0>mags[-1] and y[0].real>0,'Unique downward crossing required')
    h=j[0];l=h-1
    k=mags[l]/(mags[l]-mags[h])
    cross=f[l]+k*(f[h]-f[l])
    angle=phases[l]+k*(phases[h]-phases[l])
    need(-math.pi<angle<0,'Unexpected phase at crossing')
    return dict(vlow=y[0].real,gain_db=mags[0],cross_hz=cross,phase_rad=angle,
                ugbw_mhz=cross/1e6,pm_deg=180+math.degrees(angle))


def collect(out, supply=1.8):
    ac_keys=[name for c in LOADS for name in (f'a{c}',f'vma{c}')]
    tr_keys=['vin']+[name for c in LOADS for name in (f'a{c}',f'vma{c}',f't{c}',f'Vddt{c}:p')]
    f,y=psf(out/'psf/ac.ac','freq',ac_keys)
    trfile=out/'psf/tran.tran.tran'
    if not trfile.exists():
        trfile=out/'psf/tran.tran'
    t,s=psf(trfile,'time',tr_keys)
    need(len(t)==3101 and all(abs(x-i*1e-10)<1e-17 for i,x in enumerate(t)),'Unexpected transient grid')
    need(max(abs(v-(.9+min(.1,max(0,(x-10e-9)*1e8)))) for x,v in zip(t,s['vin']))<1e-7,'Incorrect step')
    outrows=[]
    for cl in LOADS:
        label=f'CL-{cl}pF'
        z=s[f't{cl}'];v0=z[50];i0=s[f'Vddt{cl}:p'][50]
        need(0<v0<supply and i0<0 and abs(v0-s[f'a{cl}'][0])<1e-5 and
             abs(v0-s[f'vma{cl}'][0])<1e-5,'DC feedback inconsistent')
        need(max(map(abs,y[f'vma{cl}']))<.0001,'AC feedback isolation too weak')
        vals=ac_measure(f,y[f'a{cl}'])
        outrows.append(dict(label=label,vlow=vals['vlow'],gain_db=vals['gain_db'],
            cross_hz=vals['cross_hz'],phase_rad=vals['phase_rad'],
            peak_v=max(z[100:3001]),late_hi_v=max(z[2000:3001]),late_lo_v=min(z[2000:3001]),
            idle_v=v0,idle_a=i0))
    with (out/'waveforms.csv').open('w',newline='') as fp:
        writer=csv.writer(fp)
        writer.writerow(['time_ns']+tr_keys)
        writer.writerows(zip([x*1e9 for x in t],*s.values()))
    with (out/'ac.csv').open('w',newline='') as fp:
        writer=csv.writer(fp)
        writer.writerow(['freq_hz']+[nm+'_'+part for nm in ac_keys for part in ('re','im')])
        for i,x in enumerate(f):
            writer.writerow([x]+[v for trace in y.values() for v in (trace[i].real,trace[i].imag)])
    (out/'metrics.json').write_text(json.dumps(outrows,indent=2,allow_nan=False)+'\n',encoding='ascii')
    return outrows


