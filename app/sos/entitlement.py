"""Read-only FlexNet status for SOS. Never returns server, user, host ID or license text."""
from pathlib import Path
import os
import re
import subprocess
from datetime import datetime, timezone

FEATURE = 'clio_sos'

def classify(output, returncode):
    # A listing is evidence of advertised capacity only. It never authorizes an operation.
    matches = re.findall(r'(?im)^\s*Users of clio_sos:\s*\(\s*Total of (\d+) licenses? issued;'
                         r'\s*Total of (\d+) licenses? in use\s*\)', output)
    if len(matches) > 1:
        return 'ambiguous'
    if len(matches) == 1 and not returncode:
        total, used = map(int, matches[0])
        if total > 0:
            return 'busy' if used >= total else 'advertised'
        return 'no_feature'
    for state, pattern in (
        ('rejected', r'invalid license key|inconsistent authentication code|\(-8,'),
        ('expired', r'feature has expired|license has expired|\(-10,'),
        ('daemon_down', r'desired vendor daemon is down|cliolmd:\s*down\b|\(-97,'),
        ('unreachable', r'cannot connect to license server|license server machine is down|'
                        r'\(-(15|96),'),
        ('no_feature', r'no such feature exists|license server system does not support this feature|'
                       r'no features to serve|\(-(5|18),'),
    ):
        if re.search(pattern, output, re.I):
            return state
    return 'unknown'

def probe(exe, env):
    result = {'feature':FEATURE, 'checkedAt':datetime.now(timezone.utc).isoformat(timespec='seconds'),
              'checkoutVerified':False}
    def report(state):
        return dict(result, state=state)
    # Only the configured vendor-specific source is queried. Never scan hosts or ports.
    source = env.get('CLIOLMD_LICENSE_FILE','').strip()
    if not source:
        return report('not_configured')
    tool = Path(exe).with_name('lmutil')
    if not tool.is_file() or not os.access(tool, os.X_OK):
        return report('tool_missing')
    try:
        p = subprocess.run([str(tool), 'lmstat', '-c', source, '-f', FEATURE],
                           stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                           env=env, cwd=str(Path.home()), timeout=8)
        if len(p.stdout) > 1024*1024:
            return report('unknown')
        return report(classify(p.stdout.decode('utf8','replace'), p.returncode))
    except subprocess.TimeoutExpired:
        return report('timeout')
    except (ValueError, OSError):
        return report('unknown')
