"""Linux side of ChipRelay's SOS connector. One request on stdin. No network listener."""
import os,sys,subprocess,tempfile,hashlib,json,re,base64,shutil,stat,fcntl,resource
from pathlib import Path as P
import manager,entitlement

class Stop(Exception): pass
def need(ok,msg):
    if not ok: raise Stop(msg)
def digest(b):return hashlib.sha256(b).hexdigest()
def valid_path(name):
    need(isinstance(name,str) and 0<len(name)<=350 and all(
        re.fullmatch(r'[\w.][\w .+@-]*',s) and s not in ('.','..') and not s.endswith(' ') for s in name.split('/')),'SOS 对象相对路径无效')
    return name
def revision(r):
    need(isinstance(r,str) and re.fullmatch(r'[0-9]+(?:\.[0-9]+)*',r) and len(r)<=80,'SOS 修订号无效')
    return r
def path_ok(root,name):
    p=root/valid_path(name)
    need(p.resolve()==p and p.exists() and (p.is_file() or p.is_dir()),'工作区对象缺失、未展开或存在链接')
    return p
def hash_object(path):
    need(not path.is_symlink(),'不接受符号链接')
    if path.is_file():
        need(path.stat().st_size<=512*1024**2,'单个对象超过 512 MB')
        h=hashlib.sha256()
        with path.open('rb') as s:
            for chunk in iter(lambda:s.read(1048576),b''):h.update(chunk)
        return h.hexdigest()
    need(path.is_dir(),'无法核对 SOS 对象')
    items=[]
    for f in sorted(path.rglob('*')):
        need(len(items)<20000 and not f.is_symlink() and (f.is_file() or f.is_dir()),'包内有不支持的对象')
        if f.is_file():items.append([f.relative_to(path).as_posix(),hash_object(f)])
    need(items,'SOS 包为空')
    return digest(json.dumps(items,separators=(',',':')).encode())
def parse_status(s,paths):
    found={}
    for line in s.splitlines():
        m=re.fullmatch(r'([fdpsFDPS][O\-WNXC?][PN\-][M!\-?][L\-?][N\-?][R\-?])\t([^\t]+)\t(?:\./)?([^\t]+)',line)
        if not m:continue
        flags,rev,name=m.groups()
        need(name in paths and name not in found,'SOS 返回重复或未配置的对象')
        safe=flags[0] in 'fpFP' and flags[1:]=='------' and rev!='?'
        found[name]={'path':name,'flags':flags,'rev':revision(rev) if rev!='?' else '?','clean':safe}
    need(len(found)==len(paths) and set(found)==set(paths),'SOS 状态缺项，检查路径、权限、语言和客户端版本')
    return found
def parse_history(s,name,cfg):
    def get(key):
        m=re.search('^'+re.escape(key)+r':[ \t]*(.*?)[ \t]*$',s,re.M)
        need(m,'SOS 历史缺少 '+key)
        return m.group(1).strip()
    need(get('History of') in (name,'./'+name) and get('Project Name')==cfg['project'],'SOS 项目或历史对象不匹配')
    repo=get('Repo Path').rstrip('/')
    if cfg.get('_managerPath'):
        need(repo==cfg['_managerPath'],'SOS 历史与管理服务登记的仓库路径不一致')
    else:
        need(repo.endswith('/'+cfg['server']+'.rep/'+cfg['project']),'SOS 仓库身份不匹配。非标准仓库请使用 Manager 校验')
    events=[]
    for block in re.split(r'(?m)^Action:[ \t]*',s)[1:]:
        line=block.splitlines()[0]
        if ' | ' in line:
            fields=('Action: '+line.split(' | Log: ',1)[0]).split(' | ')
        else:
            fields=('Action: '+re.split(r'(?m)^[_=-]{8,}|^Log:',block)[0]).splitlines()
        parts={k:v.strip() for k,sep,v in (x.partition(':') for x in fields) if sep}
        if not parts.get('Revision') or not re.fullmatch(r'\d+(?:\.\d+)*',parts['Revision']):continue
        events.append({k:parts.get(label,'')[:110] for k,label in [('action','Action'),('rev','Revision'),('id','Rev ID'),('label','Tag Name'),('by','By'),('at','At time')]})
    need(re.fullmatch(r'\d+',get('Item ID')) and len(events)>0,'SOS 项目身份或历史格式不支持')
    return {'item':get('Item ID'),'rso':get('Project RSO')[:200],'revision':get('Revision'),'events':events}
def environment(cfg):
    env=os.environ.copy()
    if cfg.get('envFile'):
        need(P(cfg['envFile']).is_absolute() and P(cfg['envFile']).is_file(),'SOS 环境脚本不存在')
        p=subprocess.run(['/bin/bash','--noprofile','--norc','-c','source "$1" >/dev/null && /usr/bin/env -0','chiprelay',cfg['envFile']],capture_output=True,timeout=15)
        need(p.returncode==0,'加载 SOS 环境失败')
        env=dict(v.split('=',1) for v in p.stdout.decode().split('\0') if '=' in v)
    return env

def run(req):
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    cfg=req['profile']
    env=environment(cfg)
    env['LC_ALL']=env['LANG']=cfg.get('locale','en_US.UTF-8')
    exe=cfg.get('executable') or shutil.which('soscmd',path=env.get('PATH'))
    need(exe and P(exe).is_absolute() and os.access(exe,os.X_OK),'未找到 soscmd，请核对服务端环境')
    root=P(cfg.get('root','/')).expanduser()
    def call(*args):
        p=subprocess.run([exe,*args],env=env,cwd=str(root) if root.is_dir() else '/',stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=40)
        need(len(p.stdout)<8388608,'SOS 输出过大，请缩小对象范围')
        out=p.stdout.decode('utf8','replace').replace('\r','')
        err=p.stderr.decode('utf8','replace')
        if re.search(r'license.*(?:fail|error|cannot|denied|unable|not available|refused)|(?:unable|failed|cannot).*license',out+err,re.I):raise Stop('SOS 许可不可用')
        need(p.returncode==0 and not re.search(r'^\s*(?:\*\*\s*)?(?:ERROR|FATAL)\b',out+'\n'+err,re.M|re.I),'SOS '+args[0]+' 失败，请在绑定主机核对工作区、服务与权限')
        return out.strip('\n')
    version=call('version','-f')
    need(len(version)<=220 and re.search(r'\b(?:8|9)\.\d+',version),'SOS 客户端需为已适配的 8.x 或 9.x')
    if req['op']=='version':return {'version':version}
    cfg.pop('_managerPath',None)
    if req['op']=='health':return manager.health(exe,env,root,cfg,version)
    if req['op']=='site':
        home=env.get('CLIOSOFT_DIR')
        admin=P(exe).with_name('sosadmin')
        info={'version':version,'license':entitlement.probe(exe,env),'virtuosoAdapter':bool(home and (P(home)/'scripts'/'cds_sosviadfII.il').is_file()),
              'serverList':'unavailable','workareaVerified':False}
        if home:
            folders=[P(home)/'SERVERS'/k for k in ('LOCAL','REMOTE','SERVICES')]
            try:
                if all(x.is_dir() for x in folders):info['registryEntries']=sum(1 for x in folders for _ in x.iterdir())
            except OSError:pass
        if admin.is_file() and os.access(admin,os.X_OK):
            try:
                p=subprocess.run([str(admin),'list'],env=env,stdin=subprocess.DEVNULL,cwd=str(P.home()),capture_output=True,timeout=15)
                if p.returncode==0 and not p.stderr.strip():
                    info['serverList']='nonempty' if p.stdout.strip() else 'empty'
            except subprocess.TimeoutExpired:pass
        return info
    need(root.is_absolute() and root.is_dir() and root.resolve()==root and root!=P('/'),'未找到已绑定的工作区根目录')
    if req['op']!='discover':
        need(re.fullmatch(r'[\w.-]{1,96}',cfg['project']) and re.fullmatch(r'[\w.-]{1,96}',cfg['server']),'未配置 SOS 项目和服务标识')
    verified={}
    if cfg.get('verifyManager') or cfg.get('repoId'):
        managed,canonical=manager.query(exe,env,cfg['server'],cfg['project'])
        need(canonical,'无法通过 SOS Manager 确认服务及工程')
        need(not cfg.get('repoId') or managed['repoId']==cfg['repoId'],'SOS 工程位置已变化，请重新确认绑定')
        cfg['_managerPath']=canonical
        verified={'repoId':managed['repoId']}
    paths=[valid_path(x['path']) for x in cfg['objects']]
    need(0<len(paths)<=128 and len(paths)==len(set(paths)),'请配置 1 至 128 个不同的 SOS 对象')
    cachedir=P(env.get('XDG_CACHE_HOME') or P.home()/'.cache')
    need(cachedir.is_absolute(),'请设置服务账号的缓存目录绝对路径')
    lockdir=cachedir/'chiprelay-sos'
    lockdir.mkdir(mode=0o700,parents=True,exist_ok=True)
    need(lockdir.is_dir() and not lockdir.is_symlink() and lockdir.stat().st_uid==os.getuid(),'工作区锁目录不可用')
    lock=(lockdir/(digest(str(root).encode())+'.lock')).open('a')
    try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:raise Stop('工作区正在同步，请稍后重试')
    try:wa=call('findwaroot').strip()
    except Stop:
        if manager.last_client_error(root):raise Stop('工作区未就绪。最近的 SOS 客户端错误 27018，无法签出 clio_sos 授权')
        raise
    need(wa.rstrip('/')==str(root),'实际 SOS 工作区与绑定根目录不一致')
    def status(names):return parse_status(call('status','-Nhdr','-f%T%S%D%C%L%N%R\t%V\t%P',*['./'+x for x in names]),names)
    with tempfile.TemporaryDirectory(prefix='relay-sos-') as tmp:
        def history(name):
            f=P(tmp)/('hist-'+digest(name.encode()))
            if f.exists():f.unlink()
            s=call('history','-fs','-out'+str(f),'./'+name)
            if f.is_file():
                need(not f.is_symlink() and f.stat().st_size<8388608,'历史记录过大')
                s=f.read_text('utf8',errors='replace')
            if req['op']=='discover' and not cfg.get('server'):
                repo=re.search(r'(?m)^Repo Path:[ \t]*[^\n]+?/([\w.-]{1,96})\.rep/([\w.-]{1,96})/?[ \t]*$',s)
                need(repo,'无法从 SOS 历史确认服务与项目')
                cfg.update(server=repo[1],project=repo[2])
            return parse_history(s,name,cfg)
        def export(name,rev):
            path=P(tmp)/('obj-'+digest((name+'/'+rev).encode()))
            need(not path.exists(),'临时导出冲突')
            call('exportrev','-out'+str(path),'./'+name+'/'+revision(rev))
            need(path.exists() and path.resolve()==path,'SOS 未导出指定修订')
            return path
        def receipt_snapshot():
            need(cfg.get('dedicated') is True,'签入回执需要专用工作区')
            name=valid_path(cfg['receiptPath'])
            need(name not in paths and name.endswith('.chiprelay.json') and not any(name.startswith(n+'/') or n.startswith(name+'/') for n in paths),'回执路径与设计对象冲突')
            path=path_ok(root,name)
            need(path.is_file() and path.stat().st_nlink==1 and path.stat().st_size<=1048576,'回执需要独立受管文件')
            old=status([name])[name]
            need(old['clean'] and old['flags'][0]=='f','回执存在锁定或未签入改动，请人工核对')
            h=history(name)
            need(h['revision']==old['rev'],'回执版本已变化')
            event=next((x for x in h['events'] if x['rev']==old['rev'] and x['action'].lower() in ('checkin','create','ci')),None)
            need(event and re.fullmatch(r'[0-9]+',event['id']),'回执缺少对应的签入身份')
            archived=export(name,old['rev'])
            need(archived.is_file() and archived.stat().st_size<=1048576,'导出的回执无效')
            before=hash_object(archived)
            need(hash_object(path)==before,'回执存在本地改动')
            need(status([name])[name]==old and hash_object(path_ok(root,name))==before,'读取期间回执已变化')
            target=digest(json.dumps([cfg['server'],cfg['project'],verified.get('repoId'),name],separators=(',',':')).encode())
            return {'target':target,'item':h['item'],'rso':h['rso'],'rev':old['rev'],'revId':event['id'],'sha256':before}
        if req['op']=='receipt':
            return receipt_snapshot()
        if req['op']=='export':
            name=req['path'];need(cfg.get('allowDownload') is True and name in paths,'未开放该对象的下载')
            h=history(name);rev=revision(req['rev'])
            need(any(e['rev']==rev and e['action'].lower() in ('checkin','create','ci') for e in h['events']),'历史中没有该签入修订')
            f=export(name,rev)
            need(f.is_file() and f.stat().st_size<=8388608,'仅支持下载 8 MB 内的单文件修订')
            data=f.read_bytes()
            return {'path':name,'rev':rev,'item':h['item'],'sha256':digest(data),'data':base64.b64encode(data).decode('ascii')}
        need(req['op'] in ('discover','inspect','publish'),'操作不支持')
        allrows=status(paths);rows=[]
        for rule in cfg['objects']:
            name=rule['path'];row=allrows[name].copy();row['mid']=rule['mid']
            if row['clean']:
                h=history(name)
                need(h['revision']==row['rev'],'历史与工作区修订不一致')
                event=next((x for x in h['events'] if x['rev']==row['rev'] and x['action'].lower() in ('checkin','create','ci')),None)
                need(event and event['id'].isascii() and event['id'].isdigit(),'未找到匹配的 SOS 签入身份')
                archived=hash_object(export(name,row['rev']))
                actual=hash_object(path_ok(root,name))
                row.update(item=h['item'],rso=h['rso'],revId=event['id'],history=h['events'][:40],sha256=archived)
                if archived!=actual:row.update(clean=False,changed=True)
            rows.append(row)
        need(status(paths)==allrows,'读取期间工作区已变化，请重新预览')
        for row in rows:
            if row['clean']:need(hash_object(path_ok(root,row['path']))==row['sha256'],'读取期间本地内容已变化')
        if req['op']=='discover':need(all(r['clean'] for r in rows),'请在无签出、无本地改动且符合 RSO 的工作区生成配置')
        if req['op'] in ('inspect','discover'):
            return {'version':version,'server':cfg['server'],'project':cfg['project'],'rows':rows,**verified}
        # Only a designated, already tracked receipt file in a dedicated workarea can be written.
        identity=[{k:r.get(k) for k in ('mid','path','item','rso','rev','revId','sha256')} for r in rows]
        need(all(r['clean'] for r in rows) and sorted(identity,key=lambda x:x['path'])==sorted(req['expected'],key=lambda x:x['path']),'回写前 SOS 基线已变化')
        current=receipt_snapshot()
        need(current==req['origin'],'签出前回执已变化，请先只读核对')
        name=cfg['receiptPath'];path=path_ok(root,name);old=current;before=current['sha256']
        data=req['receipt'].encode()
        need(0<len(data)<=1048576 and json.loads(data)['format']=='chiprelay-sos-receipt/1','回执无效')
        if digest(data)==before:return current
        call('co','-Novr','-aLog=ChipRelay review receipt','./'+name)
        co=status([name])[name]
        need(co['flags']=='fO-----' and co['rev']==old['rev'] and hash_object(path)==before,'签出状态不符，请检查回执工作区')
        fd=os.open(path,os.O_WRONLY|os.O_NOFOLLOW)
        with os.fdopen(fd,'wb') as out:
            st=os.fstat(out.fileno())
            need(stat.S_ISREG(st.st_mode) and st.st_nlink==1 and st.st_ino==path.stat().st_ino,'回执文件发生变化')
            out.truncate(0);out.write(data);out.flush();os.fsync(out.fileno())
        need(status(paths)==allrows and all(hash_object(path_ok(root,r['path']))==r['sha256'] for r in rows),'签入前设计状态已变化，请核对签出回执')
        call('ci','-aLog=ChipRelay approved baseline '+digest(data)[:16],'./'+name)
        after=receipt_snapshot()
        need(after['rev']!=old['rev'] and after['revId']!=old['revId'] and after['sha256']==digest(data)
             and all(after[k]==old[k] for k in ['target','item','rso']),'签入结果未确认，请先核对 SOS 历史')
        return after

if __name__=='__main__':
    try:
        request=json.load(sys.stdin)
        print(json.dumps({'ok':True,'result':run(request)},ensure_ascii=True))
    except Stop as e:print(json.dumps({'ok':False,'error':str(e)}))
    except subprocess.TimeoutExpired:print(json.dumps({'ok':False,'error':'SOS 客户端调用超时，请检查服务状态'}))
    except Exception:print(json.dumps({'ok':False,'error':'SOS 环境、返回格式或文件访问异常，请核对主机配置'}))
