"""No real license server needed. Test parsing, redaction and the strict pilot checks."""
import sys, os, subprocess, tempfile, json
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'sos'))
import entitlement as ent, manager, pilot, agent, bench

rows = [
 ('lmgrd is not running: License server machine is down or not responding. (-96,7)', 'unreachable'),
 ('Error getting status: Cannot connect to license server system. (-15,570:115)', 'unreachable'),
 ('Invalid license key (inconsistent authentication code)', 'rejected'),
 ('License has expired. (-10,32)','expired'),
 ('No such feature exists. (-5,21)', 'no_feature'),
 ('cliolmd: DOWN (-97,0)', 'daemon_down'),
 ('Users of clio_sos:  (Total of 6 licenses issued;  Total of 6 licenses in use)', 'busy'),
 ('Users of clio_sos:  (Total of 1 license issued;  Total of 0 licenses in use)', 'advertised'),
 ('Users of clio_sos: (Total of 0 licenses issued; Total of 0 licenses in use)', 'no_feature'),
 ('Users of clio_sos_extra: (Total of 1 license issued; Total of 0 licenses in use)', 'unknown'),
 ('license server UP', 'unknown'),
]
for line, state in rows:
    assert ent.classify(line,0)==state, line
assert ent.classify(rows[7][0],1)=='unknown'
assert ent.classify(rows[7][0]+'\n'+rows[7][0],0)=='ambiguous'
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp); tool=root/'lmutil'; exe=root/'soscmd'
    env={'CLIOLMD_LICENSE_FILE':'27010@private-example.invalid'}
    assert ent.probe(exe, {})['state']=='not_configured'
    assert ent.probe(exe, env)['state']=='tool_missing'
    tool.touch(0o700)
    with patch('entitlement.subprocess.run',side_effect=subprocess.TimeoutExpired('cmd',8)):
        assert ent.probe(exe,env)['state']=='timeout'
    with patch('entitlement.subprocess.run',return_value=subprocess.CompletedProcess([],0,(rows[7][0]+'\nprivate-user private-host /private/path').encode())) as call:
        h=manager.health(exe,env,root,{'server':'CR18LAB','project':'rc_frontend'},'8.1.1')
        assert h['service']=='unavailable' and h['workarea']=='unchecked' and h['license']['state']=='advertised'
        assert not h['license']['checkoutVerified'] and 'private' not in json.dumps(h)
        assert call.call_args.args[0]==[str(tool),'lmstat','-c',env['CLIOLMD_LICENSE_FILE'],'-f','clio_sos']
    envfile=root/'env.sh'
    envfile.write_text('export CR_TEST_MARKER=loaded\necho hidden\n')
    assert agent.environment({'envFile':str(envfile)})['CR_TEST_MARKER']=='loaded'
    assert 'CR_TEST_MARKER' not in os.environ
    envfile.write_text('return 1\n')
    try:agent.environment({'envFile':str(envfile)})
    except agent.Stop:pass
    else:raise AssertionError('bad environment accepted')

    def sample(rev):
        return {'rows':[dict(path=name,clean=True,sha256=bench.sha(data.encode()),item=str(i),rev='1',revId=str(i+1),rso='main')
                        for i,(name,data) in enumerate(bench.source_files(rev).items())]}
    with patch('agent.run',side_effect=[sample(1),sample(1)]):
        assert pilot.qualify({}, {}, 1)['objects']==6
    for kind in ('changed','dirty','missing','relocated','repeated','different_rso'):
        b=sample(1)
        if kind=='changed':b=sample(2)
        elif kind=='dirty':b['rows'][0]['clean']=False
        elif kind=='missing':b['rows'].pop()
        elif kind=='relocated':b['rows'][0]['revId']='1234'
        elif kind=='repeated':b['rows'][0]=b['rows'][1]
        else:b['rows'][0]['rso']='unexpected'
        with patch('agent.run',side_effect=[sample(1),b]):
            try:pilot.qualify({}, {}, 1)
            except ValueError:pass
            else:raise AssertionError('incorrect second workarea accepted: '+kind)
print('PASS license states, timeout, redaction, environment selection, two-workarea revision and input consistency')
