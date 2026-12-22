"""Provision the fixed CR18LAB sample only. No site reset or project deletion operations."""
from pathlib import Path
import argparse,os,sys,shutil,json,subprocess,resource,fcntl
import agent,bench,manager
from bench import PROJECT,PID,SERVER,RECEIPT,DESIGN,check

def managed(exe,root):
    report,repo=manager.query(exe,os.environ,SERVER,PROJECT)
    check(repo==str(root/'repository'/PROJECT),'The registered pilot location is not the expected private project. No changes made.')
    return report['repoId']
def checked(exe,root,*args):
    p=subprocess.run([exe,*args],cwd=root,stdin=subprocess.DEVNULL,capture_output=True,timeout=90)
    if p.returncode:
        if manager.last_client_error(root):
            raise ValueError('Client:27018 · clio_sos checkout failed. Resolve the site license before continuing.')
        raise ValueError('soscmd '+args[0]+' failed. No forced retry. Check the client log and server state.')
    return p.stdout.decode('utf8','replace').strip()
def link(exe,wa):
    wa.mkdir(mode=0o700,exist_ok=True)
    check(wa.resolve()==wa,'Unexpected link in pilot path')
    # A failed first client launch can leave only its diagnostic file.
    if all(p.is_file() and not p.is_symlink() and p.name in ('sos.log','sos.log.1') for p in wa.iterdir()):
        checked(exe,wa,'newworkarea',SERVER,PROJECT,str(wa),'-LLOCAL')
    check(checked(exe,wa,'findwaroot').rstrip('/')==str(wa),'Incorrect workarea')
    checked(exe,wa,'populate','.')
def profile(wa,repo,owner,envfile):
    objects=[{'mid':'M'+str(i+1),'path':n} for i,n in enumerate(DESIGN)]
    objects.extend({'mid':'M1','path':'bench/'+name+'.cir'} for name,_ in bench.CASES)
    p={'server':SERVER,'project':PROJECT,'root':str(wa),'owner':owner,'verifyManager':True,'repoId':repo,
       'objects':objects,'allowDownload':False}
    if envfile:p['envFile']=envfile
    return p
def validate(p,rev):
    live=agent.run({'op':'inspect','profile':p.copy()})
    source=bench.source_files(rev)
    check(len(live['rows'])==len(source) and {r['path'] for r in live['rows']}==set(source) and all(r['clean'] and r['sha256']==bench.sha(source[r['path']].encode()) for r in live['rows']),'Pilot inputs are uncommitted or differ from the expected revision.')
    return live
def qualify(author,review,rev):
    # Identical content from a different object or RSO cannot qualify a pair of workareas.
    def identity(p):
        data=validate(p,rev)
        return sorted(tuple(r[k] for k in ('path','item','rev','revId','rso','sha256')) for r in data['rows'])
    left=identity(author)
    check(left==identity(review),'Design and review workareas do not agree on SOS item, RSO or revision.')
    return {'verified':True,'experiment':rev,'objects':len(left),
            'workareas':2,'approvalVerified':False,'receiptVerified':False}
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['diagnose','initialize','advance','qualify'])
    parser.add_argument('--owner',required=True)
    parser.add_argument('--experiment',type=int,choices=[1,2])
    parser.add_argument('--env-file')
    parser.add_argument('--confirm',choices=[PID])
    args=parser.parse_args()
    os.umask(0o077);resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    root=Path.home()/'ChipRelay_IC251_Pilot'
    check(root.is_dir() and root.resolve()==root and root.stat().st_uid==os.getuid() and (root/'.chiprelay-rc-pilot').read_text()==PID,'Run bench.py in the dedicated pilot directory first.')
    if args.env_file:
        env=agent.environment({'envFile':args.env_file})
        os.environ.clear()
        os.environ.update(env)
    exe=shutil.which('soscmd')
    check(exe and Path(exe).is_absolute(),'Source the approved SOS environment first.')
    author=root/'design-wa';review=root/'review-wa'
    if args.action=='qualify':
        check(args.experiment in (1,2),'Specify the expected experiment using --experiment 1 or 2.')
        repo=managed(exe,root)
        print(json.dumps(qualify(profile(author,repo,args.owner,None),profile(review,repo,args.owner,None),args.experiment),indent=2))
        return 0
    if args.action=='diagnose':
        h=agent.run({'op':'health','profile':profile(author,'',args.owner,None)})
        print(json.dumps(h,ensure_ascii=False,indent=2))
        return 0 if h['workarea']=='located' else 3
    check(args.confirm==PID,'Explicit --confirm IC251_RC is required to change the pilot.')
    with (root/'.pilot.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        repo=managed(exe,root)
        pa=profile(author,repo,args.owner,None);pr=profile(review,repo,args.owner,None)
        if args.action=='initialize':
            link(exe,author)
            expected={**bench.source_files(1),RECEIPT:'{}\n'}
            if not any((author/n).exists() for n in expected):
                check(not any((author/d).exists() for d in ['bench','design','review']),'Pilot has existing directories')
                for name,s in expected.items():bench.put(author/name,s.encode())
                checked(exe,author,'create','-aDescription=ChipRelay IC251 RC pilot R1','design','bench','review',*expected)
            validate(pa,1)
            link(exe,review)
            qualify(pa,pr,1)
            check((review/RECEIPT).read_bytes()==b'{}\n','Unexpected receipt file')
            if args.env_file:pr['envFile']=args.env_file
            config=root/'config'/'pilot.json'
            bench.put(config,(json.dumps({'transport':'local','timeoutMs':300000,'projects':{PID:pr}},indent=2)+'\n').encode())
            print('R1 verified in both workareas. Read-only config:',config)
        else:
            qualify(pa,pr,1)
            name=DESIGN[0];p=author/name
            check(p.resolve()==p and p.stat().st_nlink==1,'Invalid input object')
            checked(exe,author,'co','-Novr','-aLog=ChipRelay test change',name)
            check(p.read_bytes()==bench.design(1)[name].encode(),'File changed after checkout. Inspect workarea.')
            fd=os.open(p,os.O_WRONLY|os.O_NOFOLLOW)
            with os.fdopen(fd,'wb') as f:
                st=os.fstat(f.fileno())
                check(st.st_nlink==1 and st.st_ino==p.stat().st_ino,'Checkout target changed')
                f.truncate(0);f.write(bench.design(2)[name].encode());f.flush();os.fsync(f.fileno())
            checked(exe,author,'ci','-aLog=ChipRelay RC pilot 1k to 1.5k',name)
            validate(pa,2)
            before=agent.run({'op':'inspect','profile':pr.copy()})
            check(any(not r['clean'] for r in before['rows']),'Review workarea did not detect R2. Inspect manually.')
            checked(exe,review,'update',name)
            qualify(pa,pr,2)
            print('R2 verified. Review changes in ChipRelay before confirming the new baseline.')
    return 0
if __name__=='__main__':
    try:sys.exit(main())
    except (ValueError,OSError,agent.Stop,subprocess.TimeoutExpired) as e:
        print(str(e) if isinstance(e,(ValueError,agent.Stop)) else 'Pilot I/O, lock or timeout error. Check state before retrying.',file=sys.stderr)
        sys.exit(1)

