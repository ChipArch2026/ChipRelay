"""Local-only Virtuoso source snapshot, native copy and Spectre measurement."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import time
import subprocess
import sys

sys.dont_write_bytecode = True
import measure
from measure import need

HERE = Path(__file__).resolve().parent
DOMAIN = {'w': (6,8,10,12,16), 'ib': (12,16,20,24), 'cc': (2,3,4,5,6)}
NAME = r'[A-Za-z][A-Za-z0-9_]{0,63}'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, data):
    with path.open('x', encoding='utf-8') as fp:
        json.dump(data, fp, indent=2, allow_nan=False)
        fp.write('\n')


def arguments():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('command', choices=['snapshot','copy','run'])
    p.add_argument('--workspace', type=Path, required=True)
    p.add_argument('--id', required=True)
    p.add_argument('--lib')
    p.add_argument('--cell')
    p.add_argument('--cds-lib', type=Path)
    p.add_argument('--set', action='append', default=[], dest='changes', metavar='M1.w=10u')
    for key in DOMAIN:
        p.add_argument('--'+key, type=int, choices=DOMAIN[key])
    a = p.parse_args()
    need(re.fullmatch(r'[A-Za-z][A-Za-z0-9_]{0,23}', a.id), 'Invalid job id.')
    need(a.workspace.is_absolute(), 'Absolute Linux workspace required.')
    need(re.fullmatch(r'/[a-zA-Z0-9_./-]+', str(a.workspace.resolve())), 'Use an ASCII working directory.')
    need(not a.workspace.resolve().is_relative_to('/mnt'), 'Create OA data on a native Linux filesystem.')
    need(all((a.lib,a.cell,a.cds_lib)) or not any((a.lib,a.cell,a.cds_lib)), 'Specify --lib --cell --cds-lib together.')
    if a.lib:
        need(re.fullmatch(NAME,a.lib) and re.fullmatch(NAME,a.cell), 'Invalid library or cell name.')
        a.cds_lib = a.cds_lib.resolve(strict=True)
        need(a.cds_lib.is_file() and re.fullmatch(r'/[a-zA-Z0-9_./-]+',str(a.cds_lib)), 'Unsupported cds.lib path.')
    if a.command == 'run':
        need(not a.changes and all(getattr(a,k) in v for k,v in DOMAIN.items()), 'Use --w --ib --cc only.')
        a.changes=[f'M1.w={a.w}u',f'M2.w={a.w}u',f'Iref.idc={a.ib}u',f'CC.c={a.cc}p']
    else:
        need(not any(getattr(a,k) for k in DOMAIN), 'Use --set only with copy.')
        need((a.command == 'copy') == bool(a.changes), 'Only copy requires one or more --set assignments.')
    edits = []
    for item in a.changes:
        m=re.fullmatch('('+NAME+r')\.('+NAME+r')=([0-9]{1,12}(?:\.[0-9]{1,12})?[fpnumkMGT]?)',item)
        need(m and all(tuple(m.groups()[:2]) != x[:2] for x in edits), 'Invalid or duplicate --set assignment.')
        edits.append(m.groups())
    a.edits = edits
    return a


class TeardownFailure(RuntimeError):
    pass


def native(a, job, retry=False):
    dst = 'Relay_'+hashlib.sha256(str(job.parent).encode()).hexdigest()[:12]
    if retry:
        dst += '_redo'
    lib, cell = (a.lib, a.cell) if a.lib else (dst,'RelayAmp')
    name = 'CR_'+a.id if a.command!='snapshot' else None
    need(dst != a.lib, 'Use a new destination workspace for an external library.')
    local = job.parent / dst
    local.mkdir(exist_ok=True)
    need(not local.is_symlink(), 'Refusing linked destination.')
    if a.cds_lib:
        mapping = 'INCLUDE '+str(a.cds_lib)+'\n'
    else:
        root = Path(subprocess.check_output(['cds_root','virtuoso'],text=True,timeout=30).strip())
        base = root/'tools/dfII/etc/cdslib'
        need((base/'artist/analogLib').is_dir(), 'Cannot locate analogLib.')
        mapping = f'DEFINE analogLib {base}/artist/analogLib\nDEFINE basic {base}/basic\n'
    (job/'cds.lib').write_text(mapping+f'DEFINE {dst} {local}\n')
    for filename in ('amp.il','bridge.il'):
        shutil.copyfile(HERE/filename, job/filename)
    script = ['errset(progn(', 'load("bridge.il")', 'load("amp.il")']
    if not a.lib and not (local/cell).exists():
        script.append(f'crSeed("{lib}")')
    args = ' '.join(f'("{i}" "{p}" "{v}")' for i,p,v in a.edits)
    if name is None:
        script.extend([f'crRead("{lib}" "{cell}" "source.tsv")',f'crRead("{lib}" "{cell}" "source-after.tsv")',
                       'printf("CR_DONE\\n")', ') t)', 'exit()', ''])
    else:
        script.extend([f'crWork("{lib}" "{cell}" "{dst}" {json.dumps(name) if name else "nil"} \'({args}))',
                   ') t)', 'exit()', ''])
    (job/'run.il').write_text('\n'.join(script),encoding='ascii')
    env = dict(os.environ, LANG='C',LC_ALL='C',CDS_Netlisting_Mode='Analog')
    with (job/'virtuoso.console').open('xb') as fp:
        result=subprocess.Popen(['virtuoso','-nograph','-nocdsinit','-restore','run.il','-log','virtuoso.log'],
                cwd=job,stdout=fp,stderr=subprocess.STDOUT,env=env,start_new_session=True)
        try:
            deadline=time.monotonic()+360
            while result.poll() is None:
                try:
                    result.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    console=(job/'virtuoso.console').read_text(errors='replace')[-4096:]
                    if 'CR_DONE' in console and 'malloc_consolidate()' in console:
                        raise TeardownFailure('Virtuoso failed during teardown.')
                    if time.monotonic()>=deadline:
                        raise
        except (subprocess.TimeoutExpired,TeardownFailure):
            try:
                os.killpg(result.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            result.wait()
            raise
    console=(job/'virtuoso.console').read_text(errors='replace')[-4096:]
    if 'CR_DONE' in console and 'malloc_consolidate()' in console:
        raise TeardownFailure('Virtuoso failed during teardown.')
    log=(job/'virtuoso.log').read_text(errors='replace')
    need(result.returncode==0 and 'CR_DONE' in log and '*Error*' not in log,
         'Virtuoso failed. Inspect local virtuoso.log.')
    if not name:
        return lib,cell,dst,name
    path=Path((job/'export.path').read_text().strip()).resolve()
    need(path.is_relative_to(job) and path.is_file(), 'Native export was not isolated.')
    shutil.copyfile(path.parent/'netlist',job/'netlist')
    if name:
        need(f'CR_CHECK {name} (0 0)' in log,'Check & Save failed.')
    return lib,cell,dst,name


def main():
    job=None
    try:
        os.umask(0o077)
        a=arguments()
        root=a.workspace.resolve()
        root.mkdir(parents=True, exist_ok=True)
        marker=root/'.chiprelay'
        if not marker.exists():
            need(not any(root.iterdir()), 'Use a new or empty workspace.')
            marker.touch(exist_ok=False)
        need(marker.is_file() and not marker.is_symlink(), 'Invalid workspace marker.')
        target=root/a.id
        target.mkdir(exist_ok=False)
        job=target
        write(job/'request.json',dict(command=a.command,id=a.id,edits=a.edits))
        try:
            lib,cell,dst,name=native(a,job)
        except TeardownFailure:
            # Retain the complete original job. Start with a fresh OA destination.
            failed=root/('.failed-'+a.id)
            need(not failed.exists(),'Previous failed operation preserved.')
            job.rename(failed)
            job.mkdir()
            shutil.copyfile(failed/'request.json',job/'request.json')
            write(job/'retry.json',dict(reason='Virtuoso teardown failure', original=failed.name))
            lib,cell,dst,name=native(a,job,retry=True)
        from verify import finish
        res=finish(a,job,lib,cell,dst,name)
        if (job/'retry.json').is_file():
            res['retry']=json.loads((job/'retry.json').read_text())
        res['sha256']={p.name:digest(p) for p in job.iterdir() if p.is_file() and p.name in (
           'netlist','source.tsv','source-after.tsv','candidate.tsv','request.json','bridge.il','amp.il',
           'virtuoso.log','spectre.log','harness.spectre','ac.csv','waveforms.csv','metrics.json','evidence.json')}
        res['finishedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat()
    except Exception as exc:
        res=dict(ok=False,error=str(exc))
    if job:
        write(job/'result.json',res)
    print(json.dumps(res,allow_nan=False))
    return 0 if res['ok'] else 1


if __name__=='__main__':
    sys.exit(main())
