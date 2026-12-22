"""Read-only queries against the installed SOS Manager. Nothing here creates a project."""
import hashlib,json,os,re,subprocess
from pathlib import Path
import entitlement

def sha(name):
    return hashlib.sha256(name.encode('utf8')).hexdigest()

def query(exe,env,server,project):
    if not all(isinstance(n,str) and re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_.-]{0,95}',n) for n in (server,project)):
        raise ValueError('Invalid site query')
    mgr=Path(exe).with_name('sosmgr')
    result={'service':'unavailable','repository':'unchecked'}
    if not (mgr.is_file() and os.access(mgr,os.X_OK)):return result,None
    def invoke(args):
        try:
            p=subprocess.run([str(mgr),*args,'-o','json'],cwd=str(Path.home()),env=env,
                             stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=25)
            if p.returncode or len(p.stdout)>1048576:return None
            return json.loads(p.stdout)
        except (ValueError,OSError,subprocess.TimeoutExpired):return None
    data=invoke(['service','ping','-s',server])
    if not isinstance(data,dict) or not isinstance(data.get(server),dict):return result,None
    primary=data[server].get('primary')
    if not isinstance(primary,dict) or primary.get('status')!='running':return result,None
    result.update(service='running',release=str(primary.get('release',''))[:35],repository='unavailable')
    projects=invoke(['project','get','-s',server,'-p',project,'--repository_path'])
    if not isinstance(projects,dict) or not isinstance(projects.get(server),dict):return result,None
    entry=projects[server].get(project)
    if not isinstance(entry,dict) or entry.get('project_name')!=project:return result,None
    repo=entry.get('repository_path')
    if not isinstance(repo,str) or not repo.startswith('/') or repo.startswith('//') or '..' in Path(repo).parts:return result,None
    canonical=str(Path(repo)/project)
    result.update(repository='verified',repoId=sha(server+'\n'+canonical))
    return result,canonical

def last_client_error(root):
    # Read only a bounded tail of the local vendor log and return a known message ID.
    p=root/'sos.log'
    try:
        if not p.is_file() or p.is_symlink() or p.resolve()!=p:return None
        with p.open('rb') as f:
            f.seek(max(0,os.fstat(f.fileno()).st_size-16384))
            lines=f.read().decode('utf8','replace').splitlines()
        for line in reversed(lines):
            if 'Starting SOS' in line:break
            if 'Client:27018:' in line and 'clio_sos' in line:
                stamp=re.search(r'\d{4}/\d\d/\d\d \d\d:\d\d:\d\d',line)
                return {'code':27018,'feature':'clio_sos','at':stamp[0] if stamp else ''}
    except OSError:pass
    return None

def health(exe,env,root,cfg,version):
    data,_=query(exe,env,cfg['server'],cfg['project'])
    data['license']=entitlement.probe(exe,env)
    data.update(version=version,server=cfg['server'],project=cfg['project'],workarea='unchecked')
    if cfg.get('repoId') and data.get('repoId') and cfg['repoId']!=data['repoId']:
        data['repository']='mismatch'
    if data['repository']!='verified':return data
    if not root.is_absolute() or root==Path('/') or not root.is_dir() or root.resolve()!=root:
        data['workarea']='missing';return data
    try:
        p=subprocess.run([exe,'findwaroot'],cwd=str(root),env=env,stdin=subprocess.DEVNULL,
                         stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=25)
        data['workarea']='located' if p.returncode==0 and p.stdout.decode('utf8','replace').strip().rstrip('/')==str(root) else 'unavailable'
    except (OSError,subprocess.TimeoutExpired):data['workarea']='unavailable'
    if data['workarea']!='located':data['lastClientError']=last_client_error(root)
    return data

