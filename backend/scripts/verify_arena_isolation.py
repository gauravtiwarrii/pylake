"""Executed defensive probe using the same learner container policy as grading."""
import json
import os
import subprocess
from uuid import uuid4

from app.arena.isolated_runtime import _command
from app.arena.isolated_sql_evaluator import _policy


def main():
    policy = _policy()
    command = _command(policy, 'arena-security-probe-' + uuid4().hex)
    command[-1:-1] = ['--entrypoint=python']
    probe = '''import json, os, socket
from pathlib import Path
status=Path('/proc/self/status').read_text()
assert os.getuid()==65532
assert 'NoNewPrivs:\\t1' in status and 'Seccomp:\\t2' in status
assert 'CapEff:\\t0000000000000000' in status
assert not Path('/var/run/docker.sock').exists()
assert not Path('/app/.env').exists()
assert not any(key in os.environ for key in ('DATABASE_URL','CLERK_SECRET_KEY','AUTH_SECRET','MINIO_SECRET_KEY'))
try:
 Path('/isolation-write-probe').write_text('must fail')
except OSError:
 pass
else:
 raise AssertionError('root filesystem writable')
sock=socket.socket(); sock.settimeout(1)
try:
 sock.connect(('1.1.1.1',443))
except OSError:
 pass
else:
 raise AssertionError('external network reachable')
finally:
 sock.close()
assert Path('/sys/fs/cgroup/memory.max').read_text().strip()=='268435456'
assert Path('/sys/fs/cgroup/pids.max').read_text().strip()=='64'
assert Path('/sys/fs/cgroup/cpu.max').read_text().split()==['50000','100000']
print(json.dumps({'non_root':True,'seccomp':True,'no_privileges':True,'no_secrets_or_socket':True,'read_only_root':True,'network_denied':True,'memory_cpu_pid_limits':True}))
'''
    environment = {key: os.environ[key] for key in ('PATH', 'DOCKER_CONFIG', 'SYSTEMROOT', 'WINDIR') if key in os.environ}
    result = subprocess.run(command + ['-I', '-c', probe], env=environment, capture_output=True, timeout=30)
    if result.returncode:
        raise RuntimeError('Learner isolation probe failed; exit=' + str(result.returncode))
    print(json.dumps(json.loads(result.stdout)))


if __name__ == '__main__':
    main()
