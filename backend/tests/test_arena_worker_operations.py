import json
import subprocess
from unittest.mock import patch

import pytest

from app.arena.isolated_runtime import SandboxPolicy, SandboxUnavailable, sweep_expired
from app.arena.worker_health import WorkerHealth


def test_health_is_not_ready_before_verified_worker_iteration():
    health = WorkerHealth()
    assert health.response('/healthz') == (200, {'live': True})
    assert health.response('/readyz')[0] == 503
    health.update(True)
    assert health.response('/readyz') == (200, {'ready': True, 'production_enabled': False})
    with patch('app.arena.worker_health.monotonic', return_value=health._tick + 181):
        assert health.response('/healthz')[0] == 503
        assert health.response('/readyz')[0] == 503
    health.update(False)
    assert health.response('/readyz')[0] == 503
    assert health.response('/unknown')[0] == 404


def test_orphan_sweep_only_removes_expired_labeled_containers(tmp_path):
    profile = tmp_path / 'seccomp.json'
    profile.write_text('{}')
    policy = SandboxPolicy(image='arena@sha256:' + 'a' * 64, seccomp_profile=profile)
    expired, live = 'a' * 12, 'b' * 12
    calls = []

    def docker(command, **kwargs):
        calls.append(command)
        assert set(kwargs['env']).issubset({'PATH', 'DOCKER_CONFIG', 'SYSTEMROOT', 'WINDIR'})
        if command[1:3] == ['ps', '-aq']:
            output = '' if any('id=' in arg for arg in command) else expired + '\n' + live
        elif command[1] == 'inspect':
            output = json.dumps({'pylake.arena.managed': 'v4',
                                 'pylake.arena.expires': '1' if command[-1] == expired else '9999999999'})
        else:
            output = ''
        return subprocess.CompletedProcess(command, 0, output.encode(), b'')

    with patch('app.arena.isolated_runtime.subprocess.run', side_effect=docker):
        assert sweep_expired(policy) == 1
    assert [call for call in calls if call[1] == 'rm'] == [['docker', 'rm', '--force', expired]]


def test_orphan_daemon_failure_fails_closed(tmp_path):
    profile = tmp_path / 'seccomp.json'
    profile.write_text('{}')
    policy = SandboxPolicy(image='arena@sha256:' + 'a' * 64, seccomp_profile=profile)
    with patch('app.arena.isolated_runtime.subprocess.run', return_value=subprocess.CompletedProcess([], 1, b'', b'secret')):
        with pytest.raises(SandboxUnavailable, match='unavailable') as error:
            sweep_expired(policy)
    assert 'secret' not in str(error.value)
