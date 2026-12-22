#!/usr/bin/python3
"""A disposable command double. Never invokes an installed client."""
from pathlib import Path as P
import sys,json,shutil,time
def demand(ok):
    if not ok:sys.exit(6)
state=P('.chiprelay-test-only')
demand(state.is_file() and not state.is_symlink() and P.cwd().name.startswith('relay-sos-qa-'))
d=json.loads(state.read_text())
op,*args=sys.argv[1:]
design='design/clock.cir'
receipt='review.chiprelay.json'
def obj(name):
    demand(name in [design,receipt])
    return d['design' if name==design else 'receipt']
def commit():
    state.write_text(json.dumps(d))
if op=='version':
    demand(args==['-f'])
    print('soscmd version TEST (8.1.1)')
elif op=='findwaroot':
    demand(not args and not d.get('offline'))
    print(P.cwd() if not d.get('wrongRoot') else '/unexpected')
elif op=='status':
    demand(args[:2]==['-Nhdr','-f%T%S%D%C%L%N%R\t%V\t%P'])
    if d.get('slow'):
        P('.status-started').write_text('waiting')
        time.sleep(0.55)
    for raw in args[2:]:
        demand(raw.startswith('./'))
        x=obj(raw[2:])
        print('%s\t%s\t%s'%(x.get('flags','f------'),x['rev'],raw))
elif op=='history':
    demand(args[0]=='-fs' and args[1].startswith('-out/') and args[2].startswith('./'))
    name=args[2][2:];x=obj(name)
    server='other' if d.get('wrongRepo') else 'qa'
    data='History of:    ./'+name+'\nRepo Path:     /tmp/'+server+'.rep/clock\nProject Name:  clock\nProject RSO:   main\nItem ID:       '+str(x['id'])+'\nRevision:      '+str(x['rev'])+'\n'
    for i in range(x['rev'],0,-1):
        data+='Action: checkin | Revision: %d | Rev ID: %d | By: ic | At time: 2026/12/01 10:00:00 | Log: fixture\n'%(i,100+i)
    P(args[1][4:]).write_text(data)
elif op=='exportrev':
    demand(args[0].startswith('-out/') and args[1].startswith('./'))
    name,rev=args[1][2:].rsplit('/',1)
    demand(int(rev)<=obj(name)['rev'])
    shutil.copyfile('.archive-'+P(name).name+'-'+rev,args[0][4:])
elif op in ('co','ci'):
    demand(args[-1]=='./'+receipt and args[-2].startswith('-aLog=ChipRelay '))
    x=obj(receipt)
    if op=='co' and d.get('failBeforeCheckout'):sys.exit(1)
    if op=='co':
        demand(args[0]=='-Novr' and not x.get('flags'))
        x['flags']='fO-----'
    else:
        demand(x.pop('flags')=='fO-----' and len(args)==2)
        x['rev']+=1
        shutil.copyfile(receipt,'.archive-'+receipt+'-'+str(x['rev']))
    commit()
    if op=='ci' and d.get('lostReply'):sys.exit(1)
else:sys.exit(4)
