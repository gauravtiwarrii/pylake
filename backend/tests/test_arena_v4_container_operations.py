"""Opt-in actual SQL boundary, concurrent load and orphan cleanup evidence."""
from concurrent.futures import ThreadPoolExecutor
import os
import subprocess
from time import time
from uuid import uuid4

import pytest

from app.arena.isolated_runtime import SandboxDeadline, _command, run_sql, sweep_expired
from app.arena.isolated_sql_evaluator import _policy

pytestmark = pytest.mark.skipif(not os.getenv('ARENA_SQL_SANDBOX_IMAGE'), reason='requires real SQL sandbox')


def payload(query='SELECT n FROM source'):
    return {'mission': {'table': 'source', 'columns': [{'name': 'n', 'type': 'INTEGER'}]},
            'rows': [[1]], 'sql': query}


def test_real_sql_interrupt_is_timeout_and_cleanup_finishes():
    events = []
    with pytest.raises(SandboxDeadline):
        run_sql(_policy(), payload('SELECT SUM(SIN(i)) FROM range(1000000000) t(i)'),
                audit=lambda event, name: events.append((event, name)))
    name = next(name for event, name in events if event == 'sandbox_start')
    remaining = subprocess.run(['docker', 'ps', '-aq', '--filter', f'name=^/{name}$'],
                               check=True, capture_output=True, timeout=10)
    assert not remaining.stdout.strip()


def test_two_real_containers_execute_concurrently_without_cross_fixture_data():
    policy = _policy()

    def execute(n):
        fixture = payload()
        fixture['rows'] = [[n]]
        return run_sql(policy, fixture)

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(execute, [13, 71]))
    assert results == [{'columns': ['n'], 'rows': [[13]]}, {'columns': ['n'], 'rows': [[71]]}]


def test_real_orphan_is_removed_without_removing_live_container():
    policy = _policy()
    names = ['pylake-arena-v4-test-' + uuid4().hex for _ in range(2)]
    try:
        for index, name in enumerate(names):
            command = _command(policy, name)
            command.remove('--interactive')
            command.insert(2, '--detach')
            expiry = next(i for i, arg in enumerate(command) if arg.startswith('--label=pylake.arena.expires='))
            command[expiry] = f'--label=pylake.arena.expires={int(time()) + (-1 if index == 0 else 120)}'
            command[-1:-1] = ['--entrypoint=python']
            command.extend(['-c', 'import time; time.sleep(120)'])
            subprocess.run(command, check=True, capture_output=True, timeout=20)
        assert sweep_expired(policy) >= 1
        for index, name in enumerate(names):
            result = subprocess.run(['docker', 'ps', '-aq', '--filter', f'name=^/{name}$'],
                                    check=True, capture_output=True, timeout=10)
            assert bool(result.stdout.strip()) == bool(index)
    finally:
        for name in names:
            subprocess.run(['docker', 'rm', '--force', name], capture_output=True, timeout=10)
