"""Offline parser/pinning tests. No SOS binaries are invoked."""
from pathlib import Path
import sys,os,tempfile,json,subprocess
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'sos'))
import manager,agent

with tempfile.TemporaryDirectory() as td:
    root=Path(td)
    exe=root/'soscmd';mgr=root/'sosmgr'
    for f in (exe,mgr):f.touch(mode=0o700)
    cfg={'server':'CR18LAB','project':'rc_frontend','root':str(root),'executable':str(exe),'objects':[{'mid':'M1','path':'design/filter.inc'}]}
    def reply(*,data,code=0):
        return subprocess.CompletedProcess([],code,json.dumps(data).encode(),b'')
    running=reply(data={'CR18LAB':{'primary':{'status':'running','release':'8.1.1'}}})
    project=reply(data={'CR18LAB':{'rc_frontend':{'project_name':'rc_frontend','repository_path':'/private/repository'}}})
    with patch('manager.subprocess.run',side_effect=[running,project]):
        result,location=manager.query(exe,os.environ,'CR18LAB','rc_frontend')
    assert result['repository']=='verified' and location=='/private/repository/rc_frontend'
    assert '/private' not in json.dumps(result)
    with patch('manager.subprocess.run',side_effect=[running,project]):
        h=manager.health(exe,os.environ,root,{**cfg,'repoId':'0'*64},'8.1.1')
        assert h['repository']=='mismatch' and h['workarea']=='unchecked'
    with patch('manager.subprocess.run',side_effect=[running,reply(data={'other':{}})]):
        assert manager.query(exe,{},'CR18LAB','rc_frontend')[1] is None
    with patch('manager.subprocess.run',return_value=reply(data={},code=2)):
        assert manager.query(exe,{},'CR18LAB','rc_frontend')[0]['service']=='unavailable'
    log=root/'sos.log'
    log.write_text("2026/12/20 12:00:00 Client:27018: Could not checkout license 'clio_sos'.\n")
    assert manager.last_client_error(root)['code']==27018
    log.write_text(log.read_text()+'Starting SOS\n')
    assert manager.last_client_error(root) is None
    hist='History of: ./design/filter.inc\nProject Name: rc_frontend\nProject RSO: main\nItem ID: 4\nRevision: 1\nRepo Path: '+location+'\nAction: checkin | Revision: 1 | Rev ID: 8 | By: developer\n'
    matched={**cfg,'_managerPath':location}
    assert agent.parse_history(hist,'design/filter.inc',matched)['item']=='4'
    for c in (cfg,{**cfg,'_managerPath':'/other/rc_frontend'}):
        try:agent.parse_history(hist,'design/filter.inc',c)
        except agent.Stop:pass
        else:raise AssertionError('Wrong repository should not pass')
    assert agent.parse_history(hist.replace(location,'/private/CR18LAB.rep/rc_frontend'),'design/filter.inc',cfg)['item']=='4'
    print('PASS manager identity, repository relocation, missing projects, service outage, diagnostic age, canonical and custom paths')

